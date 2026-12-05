// Decision Ledger → Teamwork Graph document mapping.
//
// The graph:connector publishes each decision as an `atlassian:document`
// object via `graph.setObjects({ objects, connectionId })` from
// @forge/teamwork-graph. The object shape follows Atlassian's "Build a
// Teamwork Graph connector" tutorial (verified 2026-11-18):
//   schemaVersion, id, updateSequenceNumber, displayName, url, createdAt,
//   permissions (EVERYONE — decisions are team knowledge, not secrets),
//   associations.set[{ associationType: 'issueIdOrKeys', values: [...] }]
//   which links the document to its Jira work items in the graph, and
//   'atlassian:document' { type, content }.
// The transform itself is pure and unit tested; the actual setObjects call
// lives in src/index.js (it needs the Forge runtime).
//
// Round 7 (2026-11-19): the document category was 'text', which is NOT a
// member of the SDK's DocumentCategory enum
// (@forge/teamwork-graph DocumentCategory = FOLDER | DOCUMENT | PRESENTATION
// | SPREADSHEET | IMAGE | AUDIO | VIDEO | PDF | SHORTCUT | CODE | ARCHIVE |
// FORM | WEB_PAGE | PAGE | BLOGPOST | OTHER). Every setObjects call was
// rejected by the platform, so nothing was ever ingested: the connection
// backfill reported pushed 0 / failed 1 and Rovo Search never found a
// decision document. The category is now 'DOCUMENT' (the SDK's own tests
// use it with mimeType 'text/plain').
//
// Round 8 (2026-11-19): the category fix exposed the NEXT rejection — the
// platform now rejects setObjects because TwgAssociations.lastUpdatedAt is
// REQUIRED (non-nullable) and was missing ("Instantiation of
// TwgAssociations value failed for JSON property lastUpdatedAt due to
// missing value for creator parameter lastUpdatedAt"). See forge logs
// 2026-11-19T04:51:47Z: graph-sync-rejected + decision-updated synced:0.
// The associations object now carries lastUpdatedAt (the decision's
// updatedAt), and the document content also names the linked Confluence
// page so the graph record is findable by page.

/**
 * Map one stored decision to a Teamwork Graph `atlassian:document` object.
 * `siteUrl` is the site base URL (e.g. https://example.atlassian.net) and
 * is used for the document URL; without it the URL falls back to the
 * decision id so the object is still well-formed.
 */
export function decisionToDocument(decision, siteUrl) {
  // Round 8: both the document and its associations carry lastUpdatedAt.
  // The top level already had it; the associations object did not, and
  // TwgAssociations.lastUpdatedAt is REQUIRED (non-nullable) — without it
  // the platform rejects every setObjects call. Fall back through
  // createdAt so a record without updatedAt still yields a valid document.
  const lastUpdated =
    decision.updatedAt || decision.createdAt || new Date().toISOString();
  const confluenceUrl = decision.confluencePageId
    ? siteUrl
      ? `${siteUrl}/wiki/pages/${decision.confluencePageId}`
      : `confluence-page:${decision.confluencePageId}`
    : null;
  const textParts = [
    `Decision: ${decision.decision}`,
    decision.summary ? `Context: ${decision.summary}` : null,
    decision.alternatives && decision.alternatives.length > 0
      ? `Alternatives considered: ${decision.alternatives.join('; ')}`
      : null,
    decision.outcome ? `Outcome: ${decision.outcome}` : null,
    `Status: ${decision.status}`,
    decision.ownerName ? `Owner: ${decision.ownerName}` : null,
    `Decided: ${decision.decidedAt}`,
    confluenceUrl ? `Confluence page: ${confluenceUrl}` : null,
  ].filter(Boolean);

  return {
    schemaVersion: '1.0',
    id: `decision-ledger:${decision.id}`,
    updateSequenceNumber: 1,
    displayName: `Decision: ${decision.title}`,
    url: siteUrl ? `${siteUrl}/browse/${(decision.issueKeys || [])[0] || ''}` : `decision-ledger:${decision.id}`,
    createdAt: decision.createdAt,
    lastUpdatedAt: lastUpdated,
    permissions: [
      {
        accessControls: [
          {
            principals: [{ type: 'EVERYONE' }],
          },
        ],
      },
    ],
    associations: {
      lastUpdatedAt: lastUpdated,
      set: [
        {
          associationType: 'issueIdOrKeys',
          values: [...(decision.issueKeys || [])],
        },
      ],
    },
    'atlassian:document': {
      type: {
        category: 'DOCUMENT',
        mimeType: 'text/plain',
      },
      content: {
        mimeType: 'text/plain',
        text: textParts.join('\n'),
      },
    },
  };
}
