// Decision Ledger — pure domain logic.
// No Forge imports here on purpose: every function in this file is unit
// tested with plain `node --test` (see src/__tests__/decisions.test.js).

export const STATUSES = ['proposed', 'accepted', 'superseded', 'deprecated'];

export const STATUS_LABELS = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  superseded: 'Superseded',
  deprecated: 'Deprecated',
};

// Review cadence: a decision is healthy until 7 days before its 30-day
// review date, due for review from 23 days until 90 days after it was
// decided (or last reviewed), and overdue after 90 days without a review.
export const HEALTHY_DAYS = 30;
export const OVERDUE_DAYS = 90;
export const DUE_SOON_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

const isISODate = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

/**
 * Extract a Confluence page id from a bare id or a Confluence page URL.
 * Accepts '3375105', 'https://site.atlassian.net/wiki/spaces/MSD/pages/3375105/Decision+Ledger'
 * and 'https://site.atlassian.net/wiki/pages/3375105'. Returns the numeric id
 * string, or '' when the input cannot be parsed as a page id.
 *
 * Round 7 (2026-11-19): the Confluence macro lists decisions whose
 * confluencePageId matches the page it sits on, but the record form had no
 * way to set one — so no decision could ever appear in a macro. The form
 * and the decision detail now accept a page id or a pasted page link, and
 * this is the single parser both use.
 */
export function extractConfluencePageId(input) {
  const v = String(input || '').trim();
  if (!v) return '';
  if (/^\d+$/.test(v)) return v;
  const m = v.match(/\/pages\/(\d+)(?:\/|$|\?|#)/);
  return m ? m[1] : '';
}

/**
 * Validate a decision payload (create or update).
 * Returns an array of human-readable error strings; empty means valid.
 */
export function validateDecision(input) {
  const errors = [];
  if (!input || typeof input !== 'object') return ['Decision must be an object.'];
  if (!isNonEmptyString(input.title)) errors.push('Title is required.');
  if (input.title && input.title.length > 200) errors.push('Title must be at most 200 characters.');
  if (!isNonEmptyString(input.decision)) errors.push('The decision itself is required.');
  if (input.summary && input.summary.length > 2000) errors.push('Summary must be at most 2000 characters.');
  if (input.status && !STATUSES.includes(input.status)) {
    errors.push(`Status must be one of: ${STATUSES.join(', ')}.`);
  }
  if (input.alternatives !== undefined) {
    if (!Array.isArray(input.alternatives)) {
      errors.push('Alternatives must be a list.');
    } else if (input.alternatives.some((a) => !isNonEmptyString(a))) {
      errors.push('Every alternative must be non-empty text.');
    } else if (input.alternatives.length > 10) {
      errors.push('At most 10 alternatives.');
    }
  }
  if (input.issueKeys !== undefined) {
    if (!Array.isArray(input.issueKeys)) {
      errors.push('Linked issues must be a list of work item keys.');
    } else if (input.issueKeys.some((k) => !/^[A-Z][A-Z0-9]+-\d+$/.test(String(k).trim().toUpperCase()))) {
      errors.push('Every linked issue must look like a Jira work item key, e.g. PROJ-12.');
    }
  }
  if (input.confluencePageId !== undefined && input.confluencePageId !== null && input.confluencePageId !== '') {
    if (!/^\d+$/.test(String(input.confluencePageId).trim())) {
      errors.push('Confluence page must be a page ID or a Confluence page link.');
    }
  }
  if (input.decidedAt !== undefined && input.decidedAt !== null && !isISODate(input.decidedAt)) {
    errors.push('Decided date must be an ISO date.');
  }
  if (input.decidedAt && Date.parse(input.decidedAt) > Date.now() + DAY_MS) {
    errors.push('Decided date cannot be in the future.');
  }
  return errors;
}

/** Normalise a validated payload into a stored decision record. */
export function newDecision(input, { id, accountId, now = new Date() }) {
  const decidedAt = input.decidedAt || now.toISOString();
  return {
    id,
    title: input.title.trim(),
    summary: (input.summary || '').trim(),
    decision: input.decision.trim(),
    alternatives: (input.alternatives || []).map((a) => a.trim()).filter(Boolean),
    outcome: (input.outcome || '').trim(),
    ownerAccountId: input.ownerAccountId || accountId || null,
    ownerName: input.ownerName || null,
    status: input.status || 'accepted',
    issueKeys: (input.issueKeys || []).map((k) => String(k).trim().toUpperCase()).filter(Boolean),
    confluencePageId: input.confluencePageId || null,
    confluencePageTitle: input.confluencePageTitle || null,
    decidedAt,
    reviewDueAt: new Date(Date.parse(decidedAt) + HEALTHY_DAYS * DAY_MS).toISOString(),
    lastReviewedAt: null,
    createdBy: accountId || null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

/**
 * Review health of a decision at a given moment.
 * Returns 'healthy' | 'due-soon' | 'overdue'.
 * The clock runs from the last outcome review when there is one,
 * otherwise from the date the decision was made.
 */
export function reviewHealth(decision, now = new Date()) {
  const anchor = decision.lastReviewedAt || decision.decidedAt;
  const days = (new Date(now).getTime() - Date.parse(anchor)) / DAY_MS;
  if (days > OVERDUE_DAYS) return 'overdue';
  if (days > HEALTHY_DAYS - DUE_SOON_DAYS && days <= OVERDUE_DAYS) return 'due-soon';
  return 'healthy';
}

/** ISO date of the next scheduled outcome review. */
export function nextReviewDate(decision) {
  const anchor = decision.lastReviewedAt || decision.decidedAt;
  return new Date(Date.parse(anchor) + HEALTHY_DAYS * DAY_MS).toISOString();
}

/** Whole days since the decision (or its last review) — for display. */
export function daysSinceReview(decision, now = new Date()) {
  const anchor = decision.lastReviewedAt || decision.decidedAt;
  return Math.max(0, Math.floor((new Date(now).getTime() - Date.parse(anchor)) / DAY_MS));
}

const tokenize = (text) =>
  String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);

/**
 * Rank decisions against a free-text query.
 * Scores title matches highest, then the decision text, then summary,
 * alternatives and linked issue keys. Returns [{ decision, score }] with
 * score > 0, best first. An empty query returns everything, unranked
 * (score 0), newest first.
 */
export function searchDecisions(decisions, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return [...decisions]
      .sort((a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt))
      .map((decision) => ({ decision, score: 0 }));
  }
  const terms = tokenize(q);
  // An issue key in the query is an exact lookup, not a fuzzy match.
  const keyMatch = q.toUpperCase().match(/^[A-Z][A-Z0-9]+-\d+$/);
  const scored = decisions
    .map((decision) => {
      let score = 0;
      if (keyMatch && decision.issueKeys.includes(keyMatch[0])) score += 100;
      const fields = [
        { text: decision.title, weight: 10 },
        { text: decision.decision, weight: 5 },
        { text: decision.summary, weight: 3 },
        { text: (decision.alternatives || []).join(' '), weight: 2 },
        { text: (decision.issueKeys || []).join(' '), weight: 4 },
        { text: decision.outcome || '', weight: 2 },
      ];
      for (const { text, weight } of fields) {
        const hay = tokenize(text);
        for (const term of terms) {
          if (hay.includes(term)) score += weight;
          else if (hay.some((w) => w.startsWith(term))) score += weight / 2;
        }
      }
      return { decision, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || Date.parse(b.decision.decidedAt) - Date.parse(a.decision.decidedAt));
  return scored;
}

/** Decisions linked to one Jira work item key. */
export function decisionsForIssue(decisions, issueKey) {
  const key = String(issueKey || '').trim().toUpperCase();
  if (!key) return [];
  return decisions.filter((d) => (d.issueKeys || []).includes(key));
}

/** Decisions recorded for one Confluence page id. */
export function decisionsForPage(decisions, pageId) {
  const id = String(pageId || '').trim();
  if (!id) return [];
  return decisions.filter((d) => String(d.confluencePageId || '') === id);
}

/** Sort helper: overdue reviews first, then due-soon, then by age. */
export function sortByReviewUrgency(decisions, now = new Date()) {
  const rank = { overdue: 0, 'due-soon': 1, healthy: 2 };
  return [...decisions].sort((a, b) => {
    const ha = reviewHealth(a, now);
    const hb = reviewHealth(b, now);
    if (rank[ha] !== rank[hb]) return rank[ha] - rank[hb];
    return Date.parse(a.decidedAt) - Date.parse(b.decidedAt);
  });
}

/** One-line citation string for the Rovo agent: title + where it lives. */
export function citation(decision, siteUrl) {
  const bits = [`"${decision.title}" (${STATUS_LABELS[decision.status] || decision.status})`];
  if (siteUrl && decision.issueKeys.length > 0) {
    bits.push(`Jira: ${decision.issueKeys.map((k) => `${siteUrl}/browse/${k}`).join(', ')}`);
  } else if (decision.issueKeys.length > 0) {
    bits.push(`Jira: ${decision.issueKeys.join(', ')}`);
  }
  if (siteUrl && decision.confluencePageId) {
    bits.push(`Confluence: ${siteUrl}/wiki/pages/${decision.confluencePageId}`);
  }
  return bits.join(' — ');
}
