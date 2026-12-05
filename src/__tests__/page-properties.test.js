// Unit tests for the Confluence content-properties cross-product store
// (src/page-properties.js, Round 9 + Round 11 v2 migration). Run with:
// node --test src/__tests__/
//
// The REST helpers take an injectable client (the real Forge `api` is the
// default) so the Confluence calls are tested against a fake that records
// method/path/body and returns canned responses.
//
// Round 11: the v1 content-property endpoints
// (/rest/api/content/{id}/property/...) are REMOVED — they answer HTTP
// 410 Gone (GoneException: "This deprecated endpoint has been
// removed", RFC-19). The helpers now use the Confluence REST API v2
// page-properties endpoints (/wiki/api/v2/pages/{id}/properties...),
// which address properties by numeric property id (not by key) for
// GET-by-id / PUT / DELETE, and need the granular
// read:page:confluence / write:page:confluence scopes.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAGE_DECISIONS_PROPERTY_KEY,
  parsePageDecisions,
  serializePageDecisions,
  upsertDecisionInList,
  removeDecisionFromList,
  readPageDecisions,
  writePageDecisions,
  deletePageProperty,
  removeDecisionFromPage,
  syncDecisionToPage,
} from '../page-properties.js';

function makeDecision(overrides = {}) {
  return {
    id: 'd-1',
    title: 'Use Kanban for the demo project',
    summary: 'Keep WIP visible.',
    decision: 'Run the demo project on a Kanban board.',
    alternatives: ['Scrum'],
    outcome: '',
    ownerName: 'Ada Lovelace',
    status: 'accepted',
    issueKeys: ['DLD-1'],
    confluencePageId: '3375105',
    decidedAt: '2026-11-18T09:00:00.000Z',
    createdAt: '2026-11-18T09:00:00.000Z',
    updatedAt: '2026-11-18T09:00:00.000Z',
    ...overrides,
  };
}

// Fake Forge api client. `handler(method, path, body)` returns
// { status, json }. Every call is recorded in `calls`. The production
// code passes Route objects (built with `route` from '@forge/api') as
// the path; the fake unwraps them to the URL string when recording and
// when calling the handler, so existing assertions keep working, and
// records the raw value as `rawPath` for the route test below.
function makeFakeClient(handler) {
  const calls = [];
  const client = {
    calls,
    asApp: () => ({
      requestConfluence: async (path, opts = {}) => {
        const body = opts.body ? JSON.parse(opts.body) : undefined;
        const url = typeof path === 'object' && path !== null && typeof path.value_ === 'string' ? path.value_ : path;
        calls.push({ method: opts.method || 'GET', path: url, rawPath: path, body });
        const r = await handler(opts.method || 'GET', url, body);
        return {
          status: r.status,
          ok: r.status >= 200 && r.status < 300,
          json: async () => (r.json === undefined ? null : r.json),
        };
      },
    }),
  };
  return client;
}

// v2 page-properties paths for page 3375105 (property id 98765).
const LIST = `/wiki/api/v2/pages/3375105/properties?key=${PAGE_DECISIONS_PROPERTY_KEY}`;
const CREATE = '/wiki/api/v2/pages/3375105/properties';
const BY_ID = '/wiki/api/v2/pages/3375105/properties/98765';

function propResult(decisions, overrides = {}) {
  return {
    id: '98765',
    key: PAGE_DECISIONS_PROPERTY_KEY,
    value: { version: 1, decisions },
    version: { number: 4 },
    ...overrides,
  };
}

// --- Pure helpers -----------------------------------------------------------

test('parsePageDecisions: stored shape {version, decisions}', () => {
  const d = makeDecision();
  assert.deepEqual(parsePageDecisions({ version: 1, decisions: [d] }), [d]);
});

test('parsePageDecisions: bare array accepted (defensive)', () => {
  const d = makeDecision();
  assert.deepEqual(parsePageDecisions([d]), [d]);
});

test('parsePageDecisions: null / {} / garbage yield []', () => {
  assert.deepEqual(parsePageDecisions(null), []);
  assert.deepEqual(parsePageDecisions(undefined), []);
  assert.deepEqual(parsePageDecisions({}), []);
  assert.deepEqual(parsePageDecisions({ decisions: 'nope' }), []);
  assert.deepEqual(parsePageDecisions({ version: 1, decisions: [{ id: 'x' }] }), []);
});

test('serializePageDecisions: wraps with version 1, drops invalid entries', () => {
  const d = makeDecision();
  assert.deepEqual(serializePageDecisions([d, null, { id: 'x' }]), {
    version: 1,
    decisions: [d],
  });
});

test('upsertDecisionInList: adds new, replaces by id', () => {
  const d1 = makeDecision({ id: 'd-1', title: 'One' });
  const d2 = makeDecision({ id: 'd-2', title: 'Two' });
  assert.deepEqual(upsertDecisionInList([], d1), [d1]);
  assert.deepEqual(upsertDecisionInList([d1], d2), [d1, d2]);
  const replaced = upsertDecisionInList([d1, d2], makeDecision({ id: 'd-1', title: 'One v2' }));
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0].title, 'One v2');
});

test('removeDecisionFromList: removes by id, no-op when absent', () => {
  const d1 = makeDecision({ id: 'd-1' });
  const d2 = makeDecision({ id: 'd-2' });
  assert.deepEqual(removeDecisionFromList([d1, d2], 'd-1'), [d2]);
  assert.deepEqual(removeDecisionFromList([d1], 'd-9'), [d1]);
  assert.deepEqual(removeDecisionFromList(null, 'd-1'), []);
});

// --- readPageDecisions ------------------------------------------------------

test('readPageDecisions: property exists -> decisions + version + propertyId', async () => {
  const d = makeDecision();
  const client = makeFakeClient((method, path) => {
    assert.equal(method, 'GET');
    assert.equal(path, LIST);
    return { status: 200, json: { results: [propResult([d])] } };
  });
  const r = await readPageDecisions(client, '3375105');
  assert.deepEqual(r.decisions, [d]);
  assert.equal(r.exists, true);
  assert.equal(r.version, 4);
  assert.equal(r.propertyId, '98765');
});

test('readPageDecisions: list without value -> fetched by property id', async () => {
  const d = makeDecision();
  const client = makeFakeClient((method, path) => {
    if (method === 'GET' && path === LIST) {
      // v2 list responses may omit `value`.
      return { status: 200, json: { results: [{ id: '98765', key: PAGE_DECISIONS_PROPERTY_KEY, version: { number: 4 } }] } };
    }
    if (method === 'GET' && path === BY_ID) {
      return { status: 200, json: propResult([d]) };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  const r = await readPageDecisions(client, '3375105');
  assert.deepEqual(r.decisions, [d]);
  assert.equal(r.exists, true);
  assert.equal(r.version, 4);
  assert.equal(r.propertyId, '98765');
  assert.equal(client.calls.length, 2);
});

test('readPageDecisions: path is a Route built with route() (Round 10)', async () => {
  // Regression test for the v3.0.0 macro bug: a plain string path is
  // rejected by the Forge runtime ("You must create your route using
  // the 'route' export"). The path must be a Route object whose
  // value_ is the expected URL (here the v2 list URL).
  const client = makeFakeClient(() => ({ status: 404, json: null }));
  await readPageDecisions(client, '3375105');
  assert.equal(client.calls.length, 1);
  const raw = client.calls[0].rawPath;
  assert.equal(typeof raw, 'object');
  assert.equal(raw.value_, LIST);
});

test('readPageDecisions: 404 -> empty, not an error', async () => {
  const client = makeFakeClient(() => ({ status: 404, json: null }));
  const r = await readPageDecisions(client, '3375105');
  assert.deepEqual(r, { decisions: [], exists: false, version: null, propertyId: null });
});

test('readPageDecisions: empty results -> empty, not an error', async () => {
  const client = makeFakeClient(() => ({ status: 200, json: { results: [] } }));
  const r = await readPageDecisions(client, '3375105');
  assert.deepEqual(r, { decisions: [], exists: false, version: null, propertyId: null });
});

test('readPageDecisions: 500 throws', async () => {
  const client = makeFakeClient(() => ({ status: 500, json: null }));
  await assert.rejects(() => readPageDecisions(client, '3375105'), /HTTP 500/);
});

test('readPageDecisions: 410 throws (Round 11 — v1 endpoint removed)', async () => {
  // 410 is the v1 content-property endpoint being removed
  // (GoneException: "This deprecated endpoint has been removed"), NOT
  // a missing property. It must stay a hard error so the failure is
  // visible; treating it as "not found" would silently hide that the
  // mirror can never be written or read.
  const client = makeFakeClient(() => ({ status: 410, json: null }));
  await assert.rejects(() => readPageDecisions(client, '3375105'), /HTTP 410/);
});

test('readPageDecisions: empty pageId short-circuits without a call', async () => {
  const client = makeFakeClient(() => ({ status: 200, json: {} }));
  const r = await readPageDecisions(client, '');
  assert.deepEqual(r, { decisions: [], exists: false, version: null, propertyId: null });
  assert.equal(client.calls.length, 0);
});

// --- writePageDecisions -----------------------------------------------------

test('writePageDecisions: missing property -> POST create', async () => {
  const d = makeDecision();
  const client = makeFakeClient((method) => {
    if (method === 'GET') return { status: 404, json: null };
    if (method === 'POST') return { status: 200, json: propResult([d]) };
    throw new Error(`unexpected ${method}`);
  });
  const r = await writePageDecisions(client, '3375105', [d]);
  assert.deepEqual(r, { created: true });
  assert.equal(client.calls.length, 2);
  assert.equal(client.calls[1].method, 'POST');
  assert.equal(client.calls[1].path, CREATE);
  assert.equal(client.calls[1].body.key, PAGE_DECISIONS_PROPERTY_KEY);
  assert.deepEqual(client.calls[1].body.value, { version: 1, decisions: [d] });
});

test('writePageDecisions: existing property -> PUT by id with version + 1', async () => {
  const d = makeDecision();
  const client = makeFakeClient((method, path) => {
    if (method === 'GET') {
      assert.equal(path, LIST);
      return { status: 200, json: { results: [propResult([], { version: { number: 3 } })] } };
    }
    if (method === 'PUT') {
      assert.equal(path, BY_ID);
      return { status: 200, json: {} };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  const r = await writePageDecisions(client, '3375105', [d]);
  assert.deepEqual(r, { created: false });
  assert.equal(client.calls[1].method, 'PUT');
  assert.equal(client.calls[1].path, BY_ID);
  assert.equal(client.calls[1].body.key, PAGE_DECISIONS_PROPERTY_KEY);
  assert.equal(client.calls[1].body.version.number, 4);
  assert.deepEqual(client.calls[1].body.value.decisions, [d]);
});

test('writePageDecisions: existing property without a version -> recreate', async () => {
  const d = makeDecision();
  const client = makeFakeClient((method) => {
    if (method === 'GET') {
      return { status: 200, json: { results: [propResult([], { version: undefined })] } };
    }
    if (method === 'DELETE') return { status: 204, json: null };
    if (method === 'POST') return { status: 200, json: {} };
    throw new Error(`unexpected ${method}`);
  });
  const r = await writePageDecisions(client, '3375105', [d]);
  assert.equal(r.created, true);
  assert.equal(r.recreated, true);
  // write's read, delete's read, DELETE by id, POST create.
  assert.deepEqual(client.calls.map((c) => c.method), ['GET', 'GET', 'DELETE', 'POST']);
  assert.equal(client.calls[2].path, BY_ID);
});

test('writePageDecisions: POST failure throws', async () => {
  const client = makeFakeClient((method) => {
    if (method === 'GET') return { status: 404, json: null };
    return { status: 403, json: null };
  });
  await assert.rejects(() => writePageDecisions(client, '3375105', [makeDecision()]), /HTTP 403/);
});

// --- deletePageProperty -----------------------------------------------------

test('deletePageProperty: existing property -> DELETE by id', async () => {
  const client = makeFakeClient((method, path) => {
    if (method === 'GET') return { status: 200, json: { results: [propResult([])] } };
    if (method === 'DELETE') {
      assert.equal(path, BY_ID);
      return { status: 204, json: null };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  const r = await deletePageProperty(client, '3375105');
  assert.deepEqual(r, { deleted: true });
});

test('deletePageProperty: no property -> no-op, no DELETE', async () => {
  const client = makeFakeClient(() => ({ status: 404, json: null }));
  const r = await deletePageProperty(client, '3375105');
  assert.deepEqual(r, { deleted: false });
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].method, 'GET');
});

// --- removeDecisionFromPage -------------------------------------------------

test('removeDecisionFromPage: removes one of two, writes the rest back', async () => {
  const d1 = makeDecision({ id: 'd-1' });
  const d2 = makeDecision({ id: 'd-2' });
  const client = makeFakeClient((method) => {
    if (method === 'GET') {
      return { status: 200, json: { results: [propResult([d1, d2], { version: { number: 2 } })] } };
    }
    if (method === 'PUT') return { status: 200, json: {} };
    throw new Error(`unexpected ${method}`);
  });
  const r = await removeDecisionFromPage(client, '3375105', 'd-1');
  assert.deepEqual(r, { removed: true, reason: 'updated' });
  const put = client.calls.find((c) => c.method === 'PUT');
  assert.equal(put.path, BY_ID);
  assert.deepEqual(put.body.value.decisions, [d2]);
});

test('removeDecisionFromPage: removing the last decision deletes the property', async () => {
  const d1 = makeDecision({ id: 'd-1' });
  const client = makeFakeClient((method, path) => {
    if (method === 'GET') {
      return { status: 200, json: { results: [propResult([d1], { version: { number: 1 } })] } };
    }
    if (method === 'DELETE') {
      assert.equal(path, BY_ID);
      return { status: 204, json: null };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  const r = await removeDecisionFromPage(client, '3375105', 'd-1');
  assert.deepEqual(r, { removed: true, reason: 'property-deleted' });
  assert.ok(client.calls.some((c) => c.method === 'DELETE' && c.path === BY_ID));
});

test('removeDecisionFromPage: no property -> nothing written', async () => {
  const client = makeFakeClient(() => ({ status: 404, json: null }));
  const r = await removeDecisionFromPage(client, '3375105', 'd-1');
  assert.deepEqual(r, { removed: false, reason: 'no-property' });
  assert.equal(client.calls.length, 1);
});

// --- syncDecisionToPage -----------------------------------------------------

test('syncDecisionToPage: writes to the linked page', async () => {
  const d = makeDecision();
  const client = makeFakeClient((method) => {
    if (method === 'GET') return { status: 404, json: null };
    if (method === 'POST') return { status: 200, json: {} };
    throw new Error(`unexpected ${method}`);
  });
  const r = await syncDecisionToPage(client, d, null);
  assert.deepEqual(r, { written: '3375105', removedFrom: null });
});

test('syncDecisionToPage: page move removes from the old page first', async () => {
  const d = makeDecision({ confluencePageId: '999' });
  const old = makeDecision({ id: 'd-1' });
  const client = makeFakeClient((method, path) => {
    if (method === 'GET' && path.includes('/111/properties')) {
      return { status: 200, json: { results: [propResult([old], { id: '1111', version: { number: 1 } })] } };
    }
    if (method === 'DELETE') return { status: 204, json: null };
    if (method === 'GET') return { status: 404, json: null };
    if (method === 'POST') return { status: 200, json: {} };
    throw new Error(`unexpected ${method} ${path}`);
  });
  const r = await syncDecisionToPage(client, d, '111');
  assert.deepEqual(r, { written: '999', removedFrom: '111' });
  // Old page: the decision was removed (last one -> property deleted).
  assert.ok(client.calls.some((c) => c.method === 'DELETE' && c.path.includes('/111/properties/')));
  // New page: the decision was written (property created).
  assert.ok(client.calls.some((c) => c.method === 'POST' && c.path.includes('/999/properties')));
});

test('syncDecisionToPage: unlink removes from the old page, writes nowhere', async () => {
  const d = makeDecision({ confluencePageId: null });
  const old = makeDecision({ id: 'd-1' });
  const client = makeFakeClient((method, path) => {
    if (method === 'GET' && path.includes('/111/properties')) {
      return { status: 200, json: { results: [propResult([old], { id: '1111', version: { number: 1 } })] } };
    }
    if (method === 'DELETE') return { status: 204, json: null };
    throw new Error(`unexpected ${method} ${path}`);
  });
  const r = await syncDecisionToPage(client, d, '111');
  assert.deepEqual(r, { written: null, removedFrom: '111' });
  assert.ok(client.calls.some((c) => c.method === 'DELETE'));
});

test('syncDecisionToPage: no page anywhere -> no calls', async () => {
  const d = makeDecision({ confluencePageId: null });
  const client = makeFakeClient(() => {
    throw new Error('should not be called');
  });
  const r = await syncDecisionToPage(client, d, null);
  assert.deepEqual(r, { written: null, removedFrom: null });
  assert.equal(client.calls.length, 0);
});
