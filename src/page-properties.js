// Decision Ledger — Confluence content properties as the cross-product store.
//
// Round 9 (2026-11-19): the Confluence macro cannot read Jira decisions
// from Forge KVS — KVS is partitioned by Atlassian product (Atlassian docs:
// "data stored in Jira is not accessible from Confluence or vice versa"),
// and the demo site has two separate installations. The macro reads the
// Confluence partition, which is empty, so listForPage always returns [].
//
// Why NOT a Teamwork Graph-backed macro read (the preferred path, ruled
// out with evidence):
//  - No curated query returns ExternalDocument. The curated catalog
//    (developer.atlassian.com/platform/teamwork-graph/curated-queries/)
//    lists every field; none returns external documents. The closest are
//    user-centric broad fields (atlassianUserRecentlyViewed,
//    atlassianUserWorkQuery) that return what a user recently viewed or
//    worked on — not "documents linked to page X".
//  - A persisted Cypher query is therefore required, and registering one
//    needs the TWG Labs Query Builder (a browser) or the REST endpoint
//    POST <site>/gateway/api/twg/cypher-queries (site auth — the Forge
//    token is rejected by site REST, and a headless schema download with
//    it needed an approval that timed out). It cannot be completed
//    headlessly in this round.
//  - The Cypher itself needs the ExternalDocument content-text property
//    name, which is not in the accessible docs and requires the GraphQL
//    schema or the Query Builder to determine. The decision document only
//    links to the Confluence page in its content TEXT (its associations
//    carry issueIdOrKeys only), so there is no relationship to traverse.
//  - Even a working TWG read would leave the macro read-only: the TWG
//    API is read-only, and the Confluence install cannot write to the
//    Jira KVS partition, so the macro's review/supersede/delete actions
//    could never update the Jira record anyway.
//
// The store used instead: Confluence CONTENT PROPERTIES on the page.
// When a decision is linked to a Confluence page (or updated, reviewed,
// or deleted), the Jira-side backend mirrors a snapshot of the decision
// record into that page's `decision-ledger-decisions` content property.
// The macro's listForPage reads the property (via the Confluence REST
// API), so it works in the Confluence install. Jira KVS stays the source
// of truth; the property is a read mirror. The macro is read-only for
// actions (see DecisionDetail `readOnly`): edits happen in Jira, where
// the record lives. All property writes are best-effort — a failure is
// logged and never fails the user's save (same pattern as the graph sync).
//
// Round 11 (2026-11-19): the v1 content-property endpoints are GONE.
// The macro read (and the write's GET-first) failed with HTTP 410 on
// every load: "Read page property failed: HTTP 410". Root cause, proven:
// Atlassian removed the Confluence REST API v1 content-property
// endpoints — RFC-19 "Deprecation of Confluence Cloud REST API v1
// Endpoints" lists "All content properties endpoints" with public
// access removed Feb 1, 2024, and the endpoint now answers
// `GoneException: "This deprecated endpoint has been removed"` (HTTP
// 410). A 410 is therefore NOT "property doesn't exist" — it is the
// endpoint itself being gone, so it must stay a hard error (treating it
// as "not found" would silently hide that the mirror can never be
// written or read). The fix is to migrate to the Confluence REST API
// v2 page-properties endpoints (below). The v1 scopes
// (`read:confluence-props` / `write:confluence-props`) are retained in
// the manifest as legacy; the v2 endpoints need the granular
// `read:page:confluence` / `write:page:confluence` scopes (added in
// v4.0.0 — a major version bump, so admin re-consent is needed).
//
// Confluence REST API v2 page properties (base /wiki/api/v2/):
//   GET    /pages/{id}/properties?key={key}        -> {results: [{id, key, value?, version}]}
//   POST   /pages/{id}/properties                 -> body {key, value}
//   GET    /pages/{id}/properties/{property-id}    -> {id, key, value, version}
//   PUT    /pages/{id}/properties/{property-id}    -> body {key, value, version:{number}}
//   DELETE /pages/{id}/properties/{property-id}    -> 204
// Properties are addressed by numeric property id (not by key) for
// GET-by-id / PUT / DELETE, so reads resolve the id from the list
// first. The PUT needs the current version number + 1. The list
// response may omit `value`, so the read fetches the property by id
// when the value is absent. A 409 on PUT (concurrent edit) is a
// failure the caller logs; the next write retries.

import api, { route } from '@forge/api';

export const PAGE_DECISIONS_PROPERTY_KEY = 'decision-ledger-decisions';

// ---------------------------------------------------------------------------
// Pure helpers — the property value shape. Unit tested in plain Node.
// ---------------------------------------------------------------------------

/** Parse a stored property value into an array of decision records.
 *  Accepts the stored shape {version, decisions: [...]} or a bare array
 *  (defensive — an older or hand-written value). Anything else yields []. */
export function parsePageDecisions(value) {
  if (!value) return [];
  const arr = Array.isArray(value) ? value : value?.decisions;
  if (!Array.isArray(arr)) return [];
  return arr.filter((d) => d && typeof d === 'object' && typeof d.id === 'string' && typeof d.title === 'string');
}

/** Serialise a decision list into the property value shape. */
export function serializePageDecisions(decisions) {
  const list = (Array.isArray(decisions) ? decisions : []).filter(
    (d) => d && typeof d === 'object' && typeof d.id === 'string' && typeof d.title === 'string',
  );
  return { version: 1, decisions: list };
}

/** Add a decision to a page's list, or replace the entry with the same id. */
export function upsertDecisionInList(list, decision) {
  const arr = Array.isArray(list) ? [...list] : [];
  const i = arr.findIndex((d) => d && d.id === decision.id);
  if (i >= 0) arr[i] = decision;
  else arr.push(decision);
  return arr;
}

/** Remove a decision from a page's list by id. */
export function removeDecisionFromList(list, id) {
  return (Array.isArray(list) ? list : []).filter((d) => d && d.id !== id);
}

// ---------------------------------------------------------------------------
// Confluence REST calls (v2 page properties). `client` defaults to the
// real Forge `api` and is injectable in unit tests (a fake with
// asApp().requestConfluence). Every path passed to requestConfluence
// MUST be a Route built with the `route` export (see propertyListPath /
// propertyByIdPath); a plain string is rejected by the Forge runtime.
// `confluenceCall` receives the Route as-is.
// ---------------------------------------------------------------------------

async function confluenceCall(client, method, path, body) {
  const res = await client.asApp().requestConfluence(path, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, json };
}

// Forge requires product REST URLs to be built with the `route` export
// from '@forge/api' — a plain string is rejected at runtime with "You
// must create your route using the 'route' export from '@forge/api'".
// `route` returns a Route object ({ value_: '<url>' }) which
// requestConfluence accepts. Round 10: the v1 read path (listForPage)
// and the v1 write path (syncDecisionToPageSafe) both failed on this —
// the macro showed "Could not read this page's decisions" on every
// load. Round 11 moves the same `route` usage to the v2 endpoints
// (the v1 content-property endpoints are removed — HTTP 410 Gone).
function propertyListPath(pageId) {
  return route`/wiki/api/v2/pages/${pageId}/properties?key=${PAGE_DECISIONS_PROPERTY_KEY}`;
}

function propertyCreatePath(pageId) {
  return route`/wiki/api/v2/pages/${pageId}/properties`;
}

function propertyByIdPath(pageId, propertyId) {
  return route`/wiki/api/v2/pages/${pageId}/properties/${propertyId}`;
}

/** Read a page's decision list. A missing property is not an error — it
 *  means no decisions are linked to the page yet. Other failures throw.
 *  NOTE: HTTP 410 is NOT treated as "missing" — 410 is the v1 endpoint
 *  being removed (GoneException), not a missing property; a missing
 *  property surfaces as an empty results list (or 404), never as 410.
 *  The list response may omit `value`, so the property is fetched by id
 *  when the value is absent. Returns the property id too, so callers
 *  can address the property for PUT/DELETE (v2 addresses properties by
 *  id, not by key). */
export async function readPageDecisions(client, pageId) {
  const id = String(pageId || '').trim();
  if (!id) return { decisions: [], exists: false, version: null, propertyId: null };
  const { status, ok, json } = await confluenceCall(client, 'GET', propertyListPath(id));
  if (status === 404) return { decisions: [], exists: false, version: null, propertyId: null };
  if (!ok) throw new Error(`Read page property failed: HTTP ${status}`);
  const results = Array.isArray(json?.results) ? json.results : [];
  const prop = results.find((p) => p && p.key === PAGE_DECISIONS_PROPERTY_KEY) || null;
  if (!prop) return { decisions: [], exists: false, version: null, propertyId: null };
  const propertyId = prop.id != null ? String(prop.id) : null;
  const version = typeof prop?.version?.number === 'number' ? prop.version.number : null;
  let value = prop?.value;
  if (value === undefined && propertyId) {
    const full = await confluenceCall(client, 'GET', propertyByIdPath(id, propertyId));
    if (!full.ok) throw new Error(`Read page property failed: HTTP ${full.status}`);
    value = full.json?.value;
  }
  return {
    decisions: parsePageDecisions(value),
    exists: true,
    version,
    propertyId,
  };
}

/** Write a page's decision list (create the property if it does not exist).
 *  Always reads first: the PUT needs the property id and the current
 *  version number + 1. */
export async function writePageDecisions(client, pageId, decisions) {
  const id = String(pageId || '').trim();
  if (!id) throw new Error('pageId is required');
  const value = serializePageDecisions(decisions);
  const current = await readPageDecisions(client, id);
  if (!current.exists) {
    const { status, ok } = await confluenceCall(client, 'POST', propertyCreatePath(id), {
      key: PAGE_DECISIONS_PROPERTY_KEY,
      value,
    });
    if (!ok) throw new Error(`Create page property failed: HTTP ${status}`);
    return { created: true };
  }
  if (current.version === null || !current.propertyId) {
    // The property exists but carries no usable version/id — recreate it
    // rather than guessing a version number and risking a 409.
    await deletePageProperty(client, id);
    const { status, ok } = await confluenceCall(client, 'POST', propertyCreatePath(id), {
      key: PAGE_DECISIONS_PROPERTY_KEY,
      value,
    });
    if (!ok) throw new Error(`Recreate page property failed: HTTP ${status}`);
    return { created: true, recreated: true };
  }
  const { status, ok } = await confluenceCall(client, 'PUT', propertyByIdPath(id, current.propertyId), {
    key: PAGE_DECISIONS_PROPERTY_KEY,
    value,
    version: { number: current.version + 1 },
  });
  if (!ok) throw new Error(`Update page property failed: HTTP ${status}`);
  return { created: false };
}

/** Delete a page's decision property. A missing property is a no-op. */
export async function deletePageProperty(client, pageId) {
  const id = String(pageId || '').trim();
  if (!id) return { deleted: false };
  const current = await readPageDecisions(client, id);
  if (!current.exists || !current.propertyId) return { deleted: false };
  const { status, ok } = await confluenceCall(client, 'DELETE', propertyByIdPath(id, current.propertyId));
  if (status === 404) return { deleted: false };
  if (!ok) throw new Error(`Delete page property failed: HTTP ${status}`);
  return { deleted: true };
}

/** Remove one decision from a page's property. Deletes the property
 *  entirely when the list becomes empty. */
export async function removeDecisionFromPage(client, pageId, decisionId) {
  const { decisions, exists } = await readPageDecisions(client, pageId);
  if (!exists) return { removed: false, reason: 'no-property' };
  const updated = removeDecisionFromList(decisions, decisionId);
  if (updated.length === decisions.length) return { removed: false, reason: 'not-found' };
  if (updated.length === 0) {
    await deletePageProperty(client, pageId);
    return { removed: true, reason: 'property-deleted' };
  }
  await writePageDecisions(client, pageId, updated);
  return { removed: true, reason: 'updated' };
}

/** Mirror one decision into its linked Confluence page's property.
 *  `previousPageId` is the page the decision was linked to before this
 *  change (for unlinks / page moves): the decision is removed from the
 *  old page first, then written to the new one. A decision with no linked
 *  page only removes itself from the previous page. */
export async function syncDecisionToPage(client, decision, previousPageId) {
  const prev = String(previousPageId || '').trim();
  const next = String(decision?.confluencePageId || '').trim();
  let removedFrom = null;
  let written = null;
  if (prev && prev !== next) {
    const r = await removeDecisionFromPage(client, prev, decision.id);
    if (r.removed) removedFrom = prev;
  }
  if (next) {
    const { decisions } = await readPageDecisions(client, next);
    await writePageDecisions(client, next, upsertDecisionInList(decisions, decision));
    written = next;
  }
  return { written, removedFrom };
}

// The real Forge api, for callers that do not inject a test client.
export const forgeApi = api;
