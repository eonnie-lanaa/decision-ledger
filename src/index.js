// Decision Ledger — Forge backend.
//
// Surfaces:
//  - UI Kit resolver (issue panel, project page, Confluence macro)
//  - Rovo agent actions: findDecisions, whyDecision, decisionsDueReview
//  - Teamwork Graph connector: onConnectionChange (+ push on every write)
//
// Storage: @forge/kvs.
//   ledger:decision:<id>  -> one decision record
//   ledger:index          -> array of all decision ids (insertion order)
//   ledger:connections    -> array of Teamwork Graph connection ids
// Decisions never leave Atlassian: no external egress, no Forge LLM.

import { makeResolver } from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { graph } from '@forge/teamwork-graph';
import {
  validateDecision,
  newDecision,
  reviewHealth,
  nextReviewDate,
  daysSinceReview,
  searchDecisions,
  decisionsForIssue,
  sortByReviewUrgency,
  citation,
} from './decisions.js';
import { twgAll, Q, workItemAri } from './twg.js';
import { decisionToDocument } from './graph-sync.js';
import {
  readPageDecisions,
  syncDecisionToPage,
  removeDecisionFromPage,
  forgeApi,
} from './page-properties.js';

const INDEX_KEY = 'ledger:index';
const CONNECTIONS_KEY = 'ledger:connections';
const decisionKey = (id) => `ledger:decision:${id}`;

const log = (event, data) => console.log(JSON.stringify({ ledger: event, ...data }));

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------

async function loadIndex() {
  return (await kvs.get(INDEX_KEY)) || [];
}

async function loadAllDecisions() {
  const ids = await loadIndex();
  const decisions = [];
  for (const id of ids) {
    const d = await kvs.get(decisionKey(id));
    if (d) decisions.push(d);
  }
  return decisions;
}

async function saveDecision(decision) {
  await kvs.set(decisionKey(decision.id), decision);
  const ids = await loadIndex();
  if (!ids.includes(decision.id)) {
    await kvs.set(INDEX_KEY, [...ids, decision.id]);
  }
}

async function removeDecision(id) {
  await kvs.delete(decisionKey(id));
  const ids = await loadIndex();
  await kvs.set(INDEX_KEY, ids.filter((x) => x !== id));
}

async function loadConnections() {
  return (await kvs.get(CONNECTIONS_KEY)) || [];
}

// Site base URL (for links and graph documents), via Jira serverInfo.
let cachedSiteUrl = null;
async function getSiteUrl() {
  if (cachedSiteUrl) return cachedSiteUrl;
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
    if (res.ok) {
      const info = await res.json();
      cachedSiteUrl = info.baseUrl || null;
    }
  } catch (e) {
    log('site-url-failed', { error: String(e?.message || e) });
  }
  return cachedSiteUrl;
}

// Best-effort push of one decision into every connected Teamwork Graph.
// A sync failure must never fail the user's save — it is logged, and the
// next connection change re-backfills everything.
async function syncDecisionToGraph(decision) {
  const connections = await loadConnections();
  if (connections.length === 0) return { synced: 0 };
  const siteUrl = await getSiteUrl();
  const doc = decisionToDocument(decision, siteUrl);
  let synced = 0;
  for (const connectionId of connections) {
    try {
      const res = await graph.setObjects({ objects: [doc], connectionId });
      if (res?.success) synced += 1;
      else log('graph-sync-rejected', { connectionId, error: res?.error || 'unknown' });
    } catch (e) {
      log('graph-sync-failed', { connectionId, error: String(e?.message || e) });
    }
  }
  return { synced };
}

// A graph sync that can never block or fail a user's save: the sync is
// raced against a timeout and every failure is logged, never thrown.
// (Round 4, 2026-11-18: live saves failed silently with NO log entry at
// all — no 'decision-created', no error, nothing. The only awaited call in
// createDecision that loadSamples never makes is graph.setObjects inside
// syncDecisionToGraph, so a sync that never settles would leave the save
// hanging forever with no error anywhere. The timeout bounds that wait;
// the save itself is already in storage by then.)
const SYNC_TIMEOUT_MS = 10000;
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ __timeout: true }), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function syncDecisionToGraphSafe(decision) {
  try {
    const result = await withTimeout(syncDecisionToGraph(decision), SYNC_TIMEOUT_MS);
    if (result?.__timeout) {
      log('graph-sync-timeout', { id: decision.id, timeoutMs: SYNC_TIMEOUT_MS });
      return { synced: 0, timedOut: true };
    }
    return result;
  } catch (e) {
    log('graph-sync-error', { id: decision.id, error: String(e?.message || e) });
    return { synced: 0 };
  }
}

// Best-effort mirror of one decision into its linked Confluence page's
// content property (Round 9: the cross-product store — see
// src/page-properties.js). Same contract as the graph sync: bounded by a
// timeout, never throws, and a failure is logged, never fails the save.
// A missing scope (before admin re-consent on the major version bump)
// just means the mirror is not written yet; the next update retries it.
async function syncDecisionToPageSafe(decision, previousPageId) {
  try {
    const result = await withTimeout(
      syncDecisionToPage(forgeApi, decision, previousPageId),
      SYNC_TIMEOUT_MS,
    );
    if (result?.__timeout) {
      log('page-sync-timeout', { id: decision.id, timeoutMs: SYNC_TIMEOUT_MS });
      return { synced: false, timedOut: true };
    }
    log('page-sync', {
      id: decision.id,
      pageId: decision.confluencePageId || null,
      written: result?.written || null,
      removedFrom: result?.removedFrom || null,
    });
    return { synced: true, ...result };
  } catch (e) {
    log('page-sync-failed', { id: decision.id, error: String(e?.message || e) });
    return { synced: false };
  }
}

// Best-effort removal of a decision from its linked page's property
// (delete flow). Same never-throws contract as the other syncs.
async function removeDecisionFromPageSafe(decision) {
  const pageId = String(decision?.confluencePageId || '').trim();
  if (!pageId) return { removed: false };
  try {
    const result = await withTimeout(
      removeDecisionFromPage(forgeApi, pageId, decision.id),
      SYNC_TIMEOUT_MS,
    );
    if (result?.__timeout) {
      log('page-sync-timeout', { id: decision.id, timeoutMs: SYNC_TIMEOUT_MS });
      return { removed: false, timedOut: true };
    }
    log('page-sync-removed', { id: decision.id, pageId, removed: result?.removed || false });
    return { removed: result?.removed || false };
  } catch (e) {
    log('page-sync-failed', { id: decision.id, error: String(e?.message || e) });
    return { removed: false };
  }
}

function withHealth(decision, now = new Date()) {
  return {
    ...decision,
    health: reviewHealth(decision, now),
    nextReviewAt: nextReviewDate(decision),
    daysSinceReview: daysSinceReview(decision, now),
  };
}

// ---------------------------------------------------------------------------
// Sample decisions (demo data — loaded only when the user clicks the button,
// flagged sample:true, removable with one click from the project page).
// ---------------------------------------------------------------------------

const SAMPLE_DECISIONS = [
  {
    title: 'Use Postgres for the new billing service',
    summary:
      'The billing service needs strong transactional guarantees for invoices and refunds. The team evaluated options in the Oct 2 architecture review.',
    decision:
      'Use managed Postgres as the primary store for the billing service. All money movements go through a single outbox table so retries are idempotent.',
    alternatives: ['MySQL with row-level locking', 'DynamoDB with single-table design'],
    outcome: 'Migrations run in CI; p99 invoice query time under 50ms after 3 months.',
    ownerName: 'Maya Chen',
    status: 'accepted',
    issueKeys: ['BILL-42'],
    decidedAt: '2026-10-02T09:00:00.000Z',
  },
  {
    title: 'Migrate the mobile app to the new design system',
    summary:
      'The mobile app still ships legacy components that do not match the web experience. Support tickets about inconsistent UI keep coming in.',
    decision:
      'Migrate screen by screen to the new design system, starting with checkout. Keep the legacy components behind a feature flag until the migration is done.',
    alternatives: ['Keep legacy components and patch them', 'Adopt a third-party UI kit'],
    outcome: '',
    ownerName: 'Theo Varnell',
    status: 'accepted',
    issueKeys: ['MOB-18', 'MOB-21'],
    decidedAt: '2026-09-14T09:00:00.000Z',
  },
  {
    title: 'Deprecate the v1 public API on 1 March 2027',
    summary:
      'Maintaining two public API versions doubles the test matrix. Only 4% of traffic still uses v1, all of it from two enterprise customers.',
    decision:
      'Deprecate v1 on 1 March 2027. Notify the two remaining enterprise customers by 1 December 2026 and offer a migration window with support.',
    alternatives: ['Keep v1 indefinitely', 'Sunset v1 in June 2027 instead'],
    outcome: '',
    ownerName: 'Iris Calder',
    status: 'proposed',
    issueKeys: ['API-7'],
    decidedAt: '2026-11-10T09:00:00.000Z',
  },
];

// ---------------------------------------------------------------------------
// UI Kit resolver
// ---------------------------------------------------------------------------

// NOTE (2026-11-18, second fix round): Forge's webpack bundler binds a
// DEFAULT import of a CJS package to the whole exports namespace object,
// not to `.default` — so `import Resolver from '@forge/resolver'` compiled
// to `new out_namespaceObject()` and every invoke died at module load with
// "out_namespaceObject is not a constructor" (see forge logs). The same
// miscompilation ate a namespace import's `.default` access too, so the
// resolver is built with the NAMED export `makeResolver` instead — named
// imports bind correctly in this bundler (proven by kvs/graph/route).
// Do NOT go back to `new Resolver()` in any form.
export const handler = makeResolver({
  getSiteUrl: async () => ({ siteUrl: await getSiteUrl() }),

  listDecisions: async () => {
  const all = await loadAllDecisions();
  all.sort((a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt));
  return { decisions: all.map((d) => withHealth(d)) };
  },

  listForIssue: async ({ payload }) => {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  const all = await loadAllDecisions();
  const decisions = decisionsForIssue(all, issueKey).sort(
    (a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt),
  );
  // Round 8: log the ledger size + match count. A 0-match answer is
  // ambiguous without it (empty ledger vs. no match), and the 2026-11-19
  // panel flakiness (empty list on two loads) needs this trace.
  log('list-for-issue', { issueKey, total: all.length, matched: decisions.length });
  let issue = null;
  if (issueKey) {
    try {
      const res = await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,status`);
      if (res.ok) {
        const j = await res.json();
        issue = { key: j.key, summary: j.fields?.summary, status: j.fields?.status?.name };
      }
    } catch (e) {
      log('issue-read-failed', { issueKey, error: String(e?.message || e) });
    }
  }
  return { issueKey, issue, decisions: decisions.map((d) => withHealth(d)) };
  },

  // Round 9: the macro reads the page's Confluence content property, NOT
  // KVS. KVS is partitioned by product, so the Confluence install's KVS
  // partition is empty and listForPage always returned [] (total: 0).
  // The Jira side mirrors each linked decision into the page's property
  // (see syncDecisionToPageSafe); this resolver reads that mirror, so it
  // returns the same decisions in either install. A missing property is
  // the empty state, not an error; a failed REST call is surfaced so the
  // macro shows a banner instead of a misleading empty state.
  listForPage: async ({ payload }) => {
  const pageId = String(payload?.pageId || '').trim();
  if (!pageId) return { pageId, decisions: [] };
  try {
    const { decisions, exists } = await readPageDecisions(forgeApi, pageId);
    const sorted = [...decisions].sort(
      (a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt),
    );
    log('list-for-page', { pageId, source: 'page-property', exists, count: sorted.length });
    return { pageId, decisions: sorted.map((d) => withHealth(d)) };
  } catch (e) {
    log('list-for-page-failed', { pageId, error: String(e?.message || e) });
    return {
      pageId,
      decisions: [],
      error: `Could not read this page's decisions: ${String(e?.message || e)}`,
    };
  }
  },

  getDecision: async ({ payload }) => {
  const d = await kvs.get(decisionKey(String(payload?.id || '')));
  if (!d) return { error: 'Decision not found.' };
  return { decision: withHealth(d) };
  },

  createDecision: async ({ payload, context }) => {
  // Log every attempt: round 4's silent failure left no trace at all, so
  // the next re-test must show in `forge logs` exactly where a save stops.
  log('create-decision', {
    title: typeof payload?.title === 'string' ? payload.title.slice(0, 80) : null,
    hasDecisionText: typeof payload?.decision === 'string' && payload.decision.trim().length > 0,
    issueKeys: Array.isArray(payload?.issueKeys) ? payload.issueKeys : null,
  });
  const errors = validateDecision(payload || {});
  if (errors.length > 0) {
    log('create-decision-rejected', { errors });
    return { error: errors.join(' ') };
  }
  const decision = newDecision(payload, {
    id: crypto.randomUUID(),
    accountId: context?.accountId,
    now: new Date(),
  });
  await saveDecision(decision);
  log('decision-saved', { id: decision.id });
  const sync = await syncDecisionToGraphSafe(decision);
  log('decision-created', { id: decision.id, synced: sync.synced });
  // Round 9: mirror into the linked Confluence page's content property
  // (best-effort — the macro reads that mirror, not KVS).
  await syncDecisionToPageSafe(decision);
  return { decision: withHealth(decision) };
  },

  updateDecision: async ({ payload }) => {
  const id = String(payload?.id || '');
  const existing = await kvs.get(decisionKey(id));
  if (!existing) return { error: 'Decision not found.' };
  const prevPageId = existing.confluencePageId || null;
  const merged = { ...existing, ...(payload?.patch || {}), id: existing.id };
  const errors = validateDecision(merged);
  if (errors.length > 0) return { error: errors.join(' ') };
  merged.updatedAt = new Date().toISOString();
  merged.reviewDueAt = nextReviewDate(merged);
  await saveDecision(merged);
  const sync = await syncDecisionToGraphSafe(merged);
  log('decision-updated', { id, synced: sync.synced });
  // Round 9: mirror into the (possibly new) linked page's property, and
  // remove from the previous page when the link moved or was cleared.
  await syncDecisionToPageSafe(merged, prevPageId);
  return { decision: withHealth(merged) };
  },

  recordReview: async ({ payload }) => {
  const id = String(payload?.id || '');
  const existing = await kvs.get(decisionKey(id));
  if (!existing) return { error: 'Decision not found.' };
  const now = new Date();
  const updated = {
    ...existing,
    lastReviewedAt: now.toISOString(),
    outcome: typeof payload?.outcome === 'string' ? payload.outcome : existing.outcome,
    updatedAt: now.toISOString(),
  };
  updated.reviewDueAt = nextReviewDate(updated);
  await saveDecision(updated);
  await syncDecisionToGraphSafe(updated);
  // Round 9: re-mirror the reviewed snapshot into the linked page.
  await syncDecisionToPageSafe(updated);
  log('decision-reviewed', { id });
  return { decision: withHealth(updated) };
  },

  deleteDecision: async ({ payload }) => {
  const id = String(payload?.id || '');
  const existing = await kvs.get(decisionKey(id));
  if (!existing) return { error: 'Decision not found.' };
  await removeDecision(id);
  // Round 9: drop the decision from its linked page's property too.
  await removeDecisionFromPageSafe(existing);
  log('decision-deleted', { id });
  return { ok: true };
  },

  loadSamples: async ({ context }) => {
  const existing = await loadAllDecisions();
  if (existing.length > 0) return { error: 'Sample decisions can only be loaded into an empty ledger.' };
  const now = new Date();
  const created = [];
  for (const s of SAMPLE_DECISIONS) {
    const d = newDecision(s, { id: crypto.randomUUID(), accountId: context?.accountId, now });
    d.sample = true;
    await saveDecision(d);
    created.push(d);
  }
  log('samples-loaded', { count: created.length });
  return { decisions: created.map((d) => withHealth(d)) };
  },

  removeSamples: async () => {
  const all = await loadAllDecisions();
  let removed = 0;
  for (const d of all.filter((x) => x.sample)) {
    await removeDecision(d.id);
    removed += 1;
  }
  log('samples-removed', { count: removed });
  return { removed };
  },
});

// ---------------------------------------------------------------------------
// Rovo agent actions
// ---------------------------------------------------------------------------

async function loadAllForAgent() {
  const all = await loadAllDecisions();
  return { all, siteUrl: await getSiteUrl() };
}

// Action 1: what did we decide about X?
export async function findDecisions(payload) {
  const t0 = Date.now();
  const query = String(payload?.query || '').trim();
  if (!query) return { error: 'What topic should I search decisions for?' };
  const { all, siteUrl } = await loadAllForAgent();
  const results = searchDecisions(all, query).slice(0, 10);
  // Round 7: log the ledger size too — a 0-hit answer is ambiguous without
  // it (empty ledger vs. no match). The 2026-11-19 Rovo test returned 0
  // hits for queries that must match, which means the action ran against
  // an empty ledger, not that the search failed.
  log('find-decisions', { ms: Date.now() - t0, query, hits: results.length, total: all.length });
  return {
    results: results.map(({ decision, score }) => ({
      id: decision.id,
      title: decision.title,
      decision: decision.decision,
      summary: decision.summary,
      status: decision.status,
      health: reviewHealth(decision),
      owner: decision.ownerName,
      decidedAt: decision.decidedAt,
      issueKeys: decision.issueKeys,
      citation: citation(decision, siteUrl),
      score,
    })),
    total: results.length,
  };
}

// Action 2: why did we decide X? (full record + live context from TWG)
export async function whyDecision(payload) {
  const t0 = Date.now();
  const notes = [];
  const { all, siteUrl } = await loadAllForAgent();
  const wantedId = String(payload?.decisionId || '').trim();
  const keyFromPayload = String(payload?.issueKey || '').trim().toUpperCase();
  const keyFromContext = String(payload?.context?.jira?.issueKey || '').trim().toUpperCase();
  const issueKey = keyFromPayload || keyFromContext;

  let decision = null;
  if (wantedId) {
    decision =
      all.find((d) => d.id === wantedId) ||
      searchDecisions(all, wantedId)[0]?.decision ||
      null;
  }
  if (!decision && issueKey) {
    const linked = decisionsForIssue(all, issueKey);
    decision = linked.sort((a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt))[0] || null;
    if (!decision) {
      return { error: `No decision is recorded for ${issueKey} yet.`, notes };
    }
  }
  if (!decision) return { error: 'Which decision? Give me a title or a work item key such as PROJ-12.' };

  // Live context from the Teamwork Graph for the linked work items:
  // recent comments and linked goals, as the person asking can see them.
  const linkedWork = [];
  const cloudId = payload?.context?.cloudId;
  for (const key of (decision.issueKeys || []).slice(0, 3)) {
    try {
      const issueRes = await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${key}?fields=summary,status`);
      if (!issueRes.ok) {
        notes.push(`${key} could not be read (${issueRes.status}).`);
        continue;
      }
      const issue = await issueRes.json();
      const ari = workItemAri(cloudId, issue.id);
      const [comments, goals] = await Promise.all([
        twgAll('workItemComments', Q.workItemComments, { id: ari, since: 'P90D' }, 'jiraWorkItemComments'),
        twgAll('workItemGoals', Q.workItemGoals, { id: ari }, 'jiraWorkItemGoals'),
      ]);
      if (!comments.ok) notes.push(`comments on ${key} could not be read: ${comments.error}`);
      if (!goals.ok) notes.push(`goals for ${key} could not be read: ${goals.error}`);
      linkedWork.push({
        key,
        summary: issue.fields?.summary,
        status: issue.fields?.status?.name,
        commentsLast90Days: comments.nodes.length,
        goals: goals.nodes.map((g) => ({ name: g.name, url: g.url })),
      });
    } catch (e) {
      notes.push(`${key} could not be read: ${String(e?.message || e)}`);
    }
  }

  log('why-decision', { ms: Date.now() - t0, id: decision.id, notes: notes.length, total: all.length });
  return {
    decision: {
      id: decision.id,
      title: decision.title,
      summary: decision.summary,
      decision: decision.decision,
      alternatives: decision.alternatives,
      outcome: decision.outcome,
      status: decision.status,
      health: reviewHealth(decision),
      owner: decision.ownerName,
      decidedAt: decision.decidedAt,
      lastReviewedAt: decision.lastReviewedAt,
      nextReviewAt: nextReviewDate(decision),
      issueKeys: decision.issueKeys,
      citation: citation(decision, siteUrl),
    },
    linkedWork,
    notes,
  };
}

// Action 3: which decisions need revisiting?
export async function decisionsDueReview() {
  const t0 = Date.now();
  const { all } = await loadAllForAgent();
  const now = new Date();
  const ranked = sortByReviewUrgency(all, now);
  const due = ranked.filter((d) => reviewHealth(d, now) !== 'healthy').slice(0, 10);
  log('decisions-due-review', { ms: Date.now() - t0, due: due.length, total: all.length });
  return {
    decisions: due.map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      health: reviewHealth(d, now),
      daysSinceReview: daysSinceReview(d, now),
      nextReviewAt: nextReviewDate(d),
      owner: d.ownerName,
      issueKeys: d.issueKeys,
    })),
    counts: {
      total: all.length,
      overdue: all.filter((d) => reviewHealth(d, now) === 'overdue').length,
      dueSoon: all.filter((d) => reviewHealth(d, now) === 'due-soon').length,
    },
  };
}

// ---------------------------------------------------------------------------
// Teamwork Graph connector
// ---------------------------------------------------------------------------

export async function onConnectionChange(request) {
  try {
    const action = request?.action;
    const connectionId = request?.connectionId;
    if (!connectionId) return { success: false, message: 'Missing connectionId.' };

    if (action === 'DELETED') {
      const connections = (await loadConnections()).filter((c) => c !== connectionId);
      await kvs.set(CONNECTIONS_KEY, connections);
      log('graph-connection-deleted', { connectionId });
      // Atlassian deletes the ingested graph data itself; nothing to clean up.
      return { success: true, message: 'Connection removed.' };
    }

    if (action === 'CREATED' || action === 'UPDATED') {
      const connections = await loadConnections();
      if (!connections.includes(connectionId)) {
        await kvs.set(CONNECTIONS_KEY, [...connections, connectionId]);
      }
      // Backfill: push every decision into the graph for this connection.
      const all = await loadAllDecisions();
      const siteUrl = await getSiteUrl();
      const objects = all.map((d) => decisionToDocument(d, siteUrl));
      let pushed = 0;
      let failed = 0;
      for (const doc of objects) {
        try {
          const res = await graph.setObjects({ objects: [doc], connectionId });
          if (res?.success) pushed += 1;
          else {
            // Round 7: a rejection used to be counted silently — the only
            // trace of the 2026-11-19 backfill failure (pushed 0 / failed 1)
            // was the summary line, with no reason attached. Log the
            // platform's error so the next failure is diagnosable.
            failed += 1;
            log('graph-backfill-rejected', { id: doc.id, error: res?.error || 'unknown' });
          }
        } catch (e) {
          failed += 1;
          log('graph-backfill-failed', { id: doc.id, error: String(e?.message || e) });
        }
      }
      log('graph-connection-backfilled', { connectionId, pushed, failed, total: objects.length });
      return { success: true, message: `Backfilled ${pushed} decision(s) into the Teamwork Graph.` };
    }

    return { success: false, message: `Unknown connection action: ${action}` };
  } catch (e) {
    console.error('onConnectionChange failed:', e);
    return { success: false, message: 'Connection change failed.' };
  }
}
