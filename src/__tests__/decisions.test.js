// Unit tests for the Decision Ledger domain logic (src/decisions.js).
// Run with: node --test src/__tests__/

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDecision,
  newDecision,
  extractConfluencePageId,
  reviewHealth,
  nextReviewDate,
  daysSinceReview,
  searchDecisions,
  decisionsForIssue,
  decisionsForPage,
  sortByReviewUrgency,
  citation,
} from '../decisions.js';

const NOW = new Date('2026-11-18T10:00:00.000Z');

function makeDecision(overrides = {}) {
  return newDecision(
    {
      title: 'Use Postgres for billing',
      summary: 'Billing needs transactions.',
      decision: 'Use managed Postgres.',
      alternatives: ['MySQL', 'DynamoDB'],
      outcome: 'p99 under 50ms.',
      ownerName: 'Maya Chen',
      status: 'accepted',
      issueKeys: ['BILL-42'],
      decidedAt: '2026-10-02T09:00:00.000Z',
      ...overrides,
    },
    { id: 'd1', accountId: 'acc-1', now: NOW },
  );
}

test('validateDecision: accepts a complete valid decision', () => {
  assert.deepEqual(validateDecision(makeDecision()), []);
});

test('validateDecision: requires title and decision', () => {
  const errors = validateDecision({ title: '  ', decision: '' });
  assert.ok(errors.includes('Title is required.'));
  assert.ok(errors.includes('The decision itself is required.'));
});

test('validateDecision: rejects unknown status', () => {
  const errors = validateDecision({ title: 'T', decision: 'D', status: 'maybe' });
  assert.ok(errors.some((e) => e.startsWith('Status must be one of')));
});

test('validateDecision: rejects malformed issue keys', () => {
  const errors = validateDecision({ title: 'T', decision: 'D', issueKeys: ['not-a-key', 'PROJ-12'] });
  assert.ok(errors.some((e) => e.includes('work item key')));
});

test('validateDecision: rejects a future decided date', () => {
  const errors = validateDecision({ title: 'T', decision: 'D', decidedAt: '2027-01-01T00:00:00.000Z' });
  assert.ok(errors.some((e) => e.includes('cannot be in the future')));
});

test('validateDecision: caps alternatives at 10', () => {
  const errors = validateDecision({
    title: 'T',
    decision: 'D',
    alternatives: Array.from({ length: 11 }, (_, i) => `alt ${i}`),
  });
  assert.ok(errors.some((e) => e.includes('At most 10 alternatives')));
});

test('newDecision: normalises keys to upper case and sets the 30-day review date', () => {
  const d = makeDecision({ issueKeys: ['bill-42', ' mob-18 '] });
  assert.deepEqual(d.issueKeys, ['BILL-42', 'MOB-18']);
  assert.equal(d.status, 'accepted');
  assert.equal(d.reviewDueAt, '2026-11-01T09:00:00.000Z');
  assert.equal(d.lastReviewedAt, null);
});

test('reviewHealth: healthy, due-soon, overdue boundaries', () => {
  const fresh = makeDecision({ decidedAt: '2026-11-08T09:00:00.000Z' }); // 10 days ago
  assert.equal(reviewHealth(fresh, NOW), 'healthy');
  const dueSoon = makeDecision({ decidedAt: '2026-10-20T09:00:00.000Z' }); // 29 days ago
  assert.equal(reviewHealth(dueSoon, NOW), 'due-soon');
  const late = makeDecision({ decidedAt: '2026-09-20T09:00:00.000Z' }); // 59 days ago
  assert.equal(reviewHealth(late, NOW), 'due-soon');
  const stale = makeDecision({ decidedAt: '2026-08-01T09:00:00.000Z' }); // 109 days ago
  assert.equal(reviewHealth(stale, NOW), 'overdue');
});

test('reviewHealth: a recent outcome review resets the clock', () => {
  const reviewed = makeDecision({ decidedAt: '2026-08-01T09:00:00.000Z' });
  reviewed.lastReviewedAt = '2026-11-15T09:00:00.000Z'; // 3 days ago
  assert.equal(reviewHealth(reviewed, NOW), 'healthy');
  assert.equal(nextReviewDate(reviewed), '2026-12-15T09:00:00.000Z');
  assert.equal(daysSinceReview(reviewed, NOW), 3);
});

test('searchDecisions: title match beats summary match; issue key is exact', () => {
  const a = makeDecision({ title: 'Postgres for billing', summary: 'nothing here', decidedAt: '2026-10-02T09:00:00.000Z' });
  const b = makeDecision({ title: 'Unrelated', summary: 'we talked about postgres a lot', decidedAt: '2026-10-03T09:00:00.000Z' });
  const ranked = searchDecisions([a, b], 'postgres');
  assert.equal(ranked[0].decision.title, 'Postgres for billing');
  assert.equal(ranked[1].decision.title, 'Unrelated');

  const byKey = searchDecisions([a, b], 'BILL-42');
  assert.equal(byKey.length, 2); // both link BILL-42 in this fixture
  assert.ok(byKey[0].score >= 100); // exact key bonus dominates the ranking
  assert.equal(byKey[0].decision.title, 'Postgres for billing');
});

test('searchDecisions: empty query returns everything newest first', () => {
  const a = makeDecision({ decidedAt: '2026-10-02T09:00:00.000Z' });
  const b = makeDecision({ decidedAt: '2026-11-01T09:00:00.000Z' });
  const all = searchDecisions([a, b], '   ');
  assert.equal(all.length, 2);
  assert.equal(all[0].decision.decidedAt, '2026-11-01T09:00:00.000Z');
});

test('searchDecisions: no match returns an empty list', () => {
  assert.deepEqual(searchDecisions([makeDecision()], 'zebra'), []);
});

test('extractConfluencePageId: bare id, page URLs, and garbage', () => {
  assert.equal(extractConfluencePageId('3375105'), '3375105');
  assert.equal(
    extractConfluencePageId('https://one-atlas-onwu.atlassian.net/wiki/spaces/MSD/pages/3375105/Decision+Ledger'),
    '3375105',
  );
  assert.equal(extractConfluencePageId('https://example.atlassian.net/wiki/pages/3375105'), '3375105');
  assert.equal(extractConfluencePageId('https://example.atlassian.net/wiki/pages/3375105?foo=bar'), '3375105');
  assert.equal(extractConfluencePageId('  3375105  '), '3375105');
  assert.equal(extractConfluencePageId('not-a-page'), '');
  assert.equal(extractConfluencePageId('https://example.atlassian.net/wiki/spaces/MSD'), '');
  assert.equal(extractConfluencePageId(''), '');
  assert.equal(extractConfluencePageId(null), '');
});

test('validateDecision: rejects a non-numeric Confluence page id', () => {
  const errors = validateDecision({ title: 'T', decision: 'D', confluencePageId: 'abc' });
  assert.ok(errors.some((e) => e.includes('Confluence page')));
  assert.deepEqual(validateDecision({ title: 'T', decision: 'D', confluencePageId: '3375105' }), []);
  assert.deepEqual(validateDecision({ title: 'T', decision: 'D', confluencePageId: null }), []);
});

test('newDecision: stores confluencePageId when given', () => {
  const d = makeDecision({ confluencePageId: '3375105' });
  assert.equal(d.confluencePageId, '3375105');
  assert.equal(makeDecision().confluencePageId, null);
});

test('decisionsForIssue / decisionsForPage filter correctly', () => {
  const a = makeDecision({ issueKeys: ['BILL-42'] });
  const b = makeDecision({ issueKeys: ['MOB-18'], confluencePageId: '123' });
  assert.equal(decisionsForIssue([a, b], 'bill-42').length, 1);
  assert.equal(decisionsForIssue([a, b], 'MOB-18').length, 1);
  assert.equal(decisionsForIssue([a, b], 'NOPE-1').length, 0);
  assert.equal(decisionsForPage([a, b], '123').length, 1);
  assert.equal(decisionsForPage([a, b], '999').length, 0);
});

test('sortByReviewUrgency: overdue first, then due-soon, then healthy', () => {
  const healthy = makeDecision({ decidedAt: '2026-11-08T09:00:00.000Z' });
  const dueSoon = makeDecision({ decidedAt: '2026-10-20T09:00:00.000Z' });
  const overdue = makeDecision({ decidedAt: '2026-08-01T09:00:00.000Z' });
  const sorted = sortByReviewUrgency([healthy, overdue, dueSoon], NOW);
  assert.deepEqual(
    sorted.map((d) => d.decidedAt),
    ['2026-08-01T09:00:00.000Z', '2026-10-20T09:00:00.000Z', '2026-11-08T09:00:00.000Z'],
  );
});

test('citation: includes title, status and links', () => {
  const d = makeDecision();
  const c = citation(d, 'https://example.atlassian.net');
  assert.ok(c.includes('"Use Postgres for billing"'));
  assert.ok(c.includes('Accepted'));
  assert.ok(c.includes('https://example.atlassian.net/browse/BILL-42'));
});
