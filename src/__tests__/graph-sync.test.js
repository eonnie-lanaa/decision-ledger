// Unit tests for the Teamwork Graph document mapping (src/graph-sync.js)
// and the Teamwork Graph operation-name rule (src/twg.js).
// Run with: node --test src/__tests__/

import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionToDocument } from '../graph-sync.js';
import { operationName, Q } from '../twg.js';

function makeDecision(overrides = {}) {
  return {
    id: 'd-123',
    title: 'Use Postgres for billing',
    summary: 'Billing needs transactions.',
    decision: 'Use managed Postgres.',
    alternatives: ['MySQL', 'DynamoDB'],
    outcome: 'p99 under 50ms.',
    ownerName: 'Maya Chen',
    status: 'accepted',
    issueKeys: ['BILL-42', 'BILL-43'],
    confluencePageId: null,
    decidedAt: '2026-10-02T09:00:00.000Z',
    createdAt: '2026-10-02T10:00:00.000Z',
    updatedAt: '2026-10-05T10:00:00.000Z',
    ...overrides,
  };
}

test('decisionToDocument: well-formed atlassian:document', () => {
  const doc = decisionToDocument(makeDecision(), 'https://example.atlassian.net');
  assert.equal(doc.schemaVersion, '1.0');
  assert.equal(doc.id, 'decision-ledger:d-123');
  assert.equal(doc.displayName, 'Decision: Use Postgres for billing');
  assert.equal(doc.url, 'https://example.atlassian.net/browse/BILL-42');
  assert.equal(doc.updateSequenceNumber, 1);
  assert.deepEqual(doc.permissions, [
    { accessControls: [{ principals: [{ type: 'EVERYONE' }] }] },
  ]);
  assert.deepEqual(doc.associations.set, [
    { associationType: 'issueIdOrKeys', values: ['BILL-42', 'BILL-43'] },
  ]);
  // Round 7: 'text' is not a member of the SDK's DocumentCategory enum —
  // every setObjects call was rejected by the platform. Must be 'DOCUMENT'.
  assert.equal(doc['atlassian:document'].type.category, 'DOCUMENT');
});

test('decisionToDocument: associations carries a lastUpdatedAt (Round 8)', () => {
  const doc = decisionToDocument(makeDecision(), 'https://example.atlassian.net');
  // TwgAssociations.lastUpdatedAt is REQUIRED (non-nullable) — the platform
  // rejected every setObjects call without it (2026-11-19, synced: 0).
  assert.equal(doc.associations.lastUpdatedAt, '2026-10-05T10:00:00.000Z');
  assert.equal(doc.lastUpdatedAt, '2026-10-05T10:00:00.000Z');
  assert.ok(!Number.isNaN(Date.parse(doc.associations.lastUpdatedAt)));
});

test('decisionToDocument: associations.lastUpdatedAt falls back when updatedAt is missing', () => {
  const doc = decisionToDocument(
    makeDecision({ updatedAt: undefined, createdAt: '2026-10-02T10:00:00.000Z' }),
    'https://example.atlassian.net',
  );
  assert.equal(doc.associations.lastUpdatedAt, '2026-10-02T10:00:00.000Z');
  assert.equal(doc.lastUpdatedAt, '2026-10-02T10:00:00.000Z');
});

test('decisionToDocument: content text carries the Confluence page link when linked', () => {
  const text = decisionToDocument(
    makeDecision({ confluencePageId: '3375105' }),
    'https://example.atlassian.net',
  )['atlassian:document'].content.text;
  assert.ok(text.includes('Confluence page: https://example.atlassian.net/wiki/pages/3375105'));
});

test('decisionToDocument: content text has no Confluence line when unlinked', () => {
  const text = decisionToDocument(makeDecision(), 'https://example.atlassian.net')['atlassian:document'].content.text;
  assert.ok(!text.includes('Confluence page:'));
});

test('decisionToDocument: content text carries decision, alternatives, outcome', () => {
  const text = decisionToDocument(makeDecision(), 'https://example.atlassian.net')['atlassian:document'].content.text;
  assert.ok(text.includes('Decision: Use managed Postgres.'));
  assert.ok(text.includes('Alternatives considered: MySQL; DynamoDB'));
  assert.ok(text.includes('Outcome: p99 under 50ms.'));
  assert.ok(text.includes('Status: accepted'));
  assert.ok(text.includes('Owner: Maya Chen'));
});

test('decisionToDocument: no issue keys still yields a valid document', () => {
  const doc = decisionToDocument(makeDecision({ issueKeys: [] }), 'https://example.atlassian.net');
  assert.deepEqual(doc.associations.set, [{ associationType: 'issueIdOrKeys', values: [] }]);
  assert.equal(doc.url, 'https://example.atlassian.net/browse/');
});

test('decisionToDocument: no site URL falls back to a stable id URL', () => {
  const doc = decisionToDocument(makeDecision(), null);
  assert.equal(doc.url, 'decision-ledger:d-123');
});

test('operationName: follows the [company]_[operation] rule', () => {
  for (const op of ['userTeams', 'teamMembers', 'assignedWork', 'workItemComments', 'workItemGoals']) {
    const name = operationName(op);
    assert.match(name, /^[a-z]{3,}_[a-zA-Z]{4,}$/);
    assert.ok(name.startsWith('ledger_'));
  }
  assert.equal(operationName('userTeams'), 'ledger_userTeams');
});

test('Q: every curated query uses the OP placeholder the client swaps in', () => {
  for (const [name, query] of Object.entries(Q)) {
    assert.ok(query.startsWith('query OP('), `${name} must start with "query OP("`);
    assert.ok(query.includes('pageInfo { hasNextPage endCursor }'), `${name} must page`);
  }
});
