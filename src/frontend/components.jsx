// Decision Ledger — shared UI Kit 2 components.
// Used by the Jira issue panel, the Jira project page, and the Confluence macro.
// Note: UI Kit 2 renders to native components, so only @forge/react
// components are used here — no raw HTML tags.
// NOTE: Forge's NativeUI bundler compiles JSX with the classic runtime
// (React.createElement), so React must be imported in every file that
// contains JSX — named hook imports alone leave `React` undefined and
// the whole bundle dies with "ReferenceError: React is not defined"
// before ForgeReconciler.render ever runs (skeleton forever, no logs).

import React, { useState } from 'react';
import { extractConfluencePageId } from '../decisions.js';
import {
  Text,
  Button,
  Stack,
  Box,
  SectionMessage,
  DynamicTable,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  Textfield,
  Link,
} from '@forge/react';

const HEALTH_LABEL = { healthy: 'On track', 'due-soon': 'Review due', overdue: 'Overdue review' };
const HEALTH_APPEARANCE = { healthy: 'success', 'due-soon': 'inprogress', overdue: 'removed' };
const STATUS_LABEL = { proposed: 'Proposed', accepted: 'Accepted', superseded: 'Superseded', deprecated: 'Deprecated' };
const STATUS_APPEARANCE = { proposed: 'inprogress', accepted: 'success', superseded: 'moved', deprecated: 'default' };

/** Extract the typed string from a Forge Textfield onChange argument.
 *
 * Round 6 (2026-11-18): @forge/react 11.17.0's Textfield.onChange is
 * `(event: InputEvent) => void` — InputEvent is a SerialisableEvent whose
 * value lives at event.target.value (see
 * node_modules/@atlaskit/forge-react-types/src/components/__generated__/types.codegen.ts:
 * `onChange?: (event: InputEvent) => void`, `InputEvent = SerialisableEvent`,
 * `target: { value?: any; checked?: boolean; name?: string; ... }`).
 * Round 5 wrote `onChange={setX}` — the state setter received the WHOLE
 * event object, so every field rendered "[object Object]" live, and
 * `title.trim()` inside submit threw `TypeError: title.trim is not a
 * function` inside the async handler (unhandled rejection: no banner, no
 * invoke — production logs showed zero create-decision entries for the
 * 15:18–15:22 WIB attempts). The round-5 harness missed it because it
 * called onChange with a PLAIN STRING — the same simulation gap as
 * rounds 3–4. A plain string is still accepted here so the handler is
 * correct for both shapes. */
export function fieldValue(e) {
  if (typeof e === 'string') return e;
  if (e && e.target && typeof e.target.value === 'string') return e.target.value;
  return '';
}

export function HealthLozenge({ health }) {
  return <Lozenge appearance={HEALTH_APPEARANCE[health] || 'default'}>{HEALTH_LABEL[health] || health}</Lozenge>;
}

export function StatusLozenge({ status }) {
  return <Lozenge appearance={STATUS_APPEARANCE[status] || 'default'}>{STATUS_LABEL[status] || status}</Lozenge>;
}

export function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
}

export function issueLink(siteUrl, key) {
  return siteUrl ? `${siteUrl}/browse/${key}` : `/browse/${key}`;
}

/** Table of decisions; clicking a title opens the detail modal. */
export function DecisionTable({ decisions, onSelect }) {
  if (!decisions || decisions.length === 0) {
    return <Text>No decisions recorded yet.</Text>;
  }
  return (
    <DynamicTable
      head={{
        cells: [
          { key: 'title', content: 'Decision' },
          { key: 'status', content: 'Status' },
          { key: 'health', content: 'Review' },
          { key: 'owner', content: 'Owner' },
          { key: 'decided', content: 'Decided' },
        ],
      }}
      rows={decisions.map((d) => ({
        key: d.id,
        cells: [
          {
            content: (
              <Button appearance="subtle-link" onClick={() => onSelect(d)}>
                {d.title}
              </Button>
            ),
          },
          { content: <StatusLozenge status={d.status} /> },
          { content: <HealthLozenge health={d.health} /> },
          { content: d.ownerName || '—' },
          { content: formatDate(d.decidedAt) },
        ],
      }))}
    />
  );
}

/** Full decision record in a modal, with review + status actions.
 *
 * Round 7 (2026-11-19): the Confluence macro lists decisions whose
 * confluencePageId matches the page it sits on, but there was no way to set
 * one — the macro's empty-state text ("Record one from the Decision Ledger
 * panel on a Jira work item and link this page to it") promised a link step
 * the UI never offered. This modal now has it: paste a Confluence page ID
 * or link and click "Link page" (calls onAction('linkPage', ...), which the
 * callers route to updateDecision). defaultPageId pre-fills the field —
 * the macro passes the page it sits on, so linking there is one click.
 *
 * Round 9 (2026-11-19): `readOnly` is for the Confluence macro. The macro
 * reads decisions from the page's content property (see
 * src/page-properties.js), but the Confluence install cannot write to the
 * Jira KVS partition — and the Teamwork Graph API is read-only — so the
 * macro's review / supersede / deprecate / delete / link actions could
 * never update the Jira record; they would always fail with "Decision not
 * found." The macro is therefore a read view: with readOnly, the write
 * controls are hidden and the modal links to Jira, where the decision is
 * managed. The Jira issue panel and project page keep the full actions. */
export function DecisionDetail({ decision, siteUrl, onClose, onAction, defaultPageId, onError, readOnly }) {
  const [outcome, setOutcome] = useState('');
  const [linkPage, setLinkPage] = useState(defaultPageId || '');
  if (!decision) return null;
  const firstIssue = (decision.issueKeys && decision.issueKeys[0]) || null;
  return (
    <Modal onClose={onClose}>
      <ModalHeader>
        <ModalTitle>{decision.title}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <Box>
            <StatusLozenge status={decision.status} /> <HealthLozenge health={decision.health} />
          </Box>
          {decision.summary && <Text>{decision.summary}</Text>}
          <Text>Decision: {decision.decision}</Text>
          {decision.alternatives && decision.alternatives.length > 0 && (
            <Text>Alternatives considered: {decision.alternatives.join('; ')}</Text>
          )}
          {decision.outcome && <Text>Outcome: {decision.outcome}</Text>}
          <Text>
            Owner: {decision.ownerName || '—'} · Decided: {formatDate(decision.decidedAt)} · Next review:{' '}
            {formatDate(decision.nextReviewAt)}
          </Text>
          {decision.issueKeys && decision.issueKeys.length > 0 && (
            <Stack space="space.050">
              <Text>Linked work:</Text>
              {decision.issueKeys.map((k) => (
                <Link key={k} href={issueLink(siteUrl, k)}>
                  {k}
                </Link>
              ))}
            </Stack>
          )}
          {decision.confluencePageId && (
            <Text>
              Confluence page:{' '}
              {siteUrl ? (
                <Link href={`${siteUrl}/wiki/pages/${decision.confluencePageId}`}>
                  {decision.confluencePageTitle || decision.confluencePageId}
                </Link>
              ) : (
                decision.confluencePageTitle || decision.confluencePageId
              )}
            </Text>
          )}
          {readOnly ? (
            <Stack space="space.050">
              <Text>
                This decision is managed in Jira — review it, change its status, or link pages there.
              </Text>
              {firstIssue && (
                <Link href={issueLink(siteUrl, firstIssue)}>Manage in Jira ({firstIssue})</Link>
              )}
            </Stack>
          ) : (
            <>
              <Stack space="space.050">
                <Text>Link Confluence page (page ID or link, e.g. 3375105)</Text>
                <Textfield name="linkPage" label="Link Confluence page" value={linkPage} onChange={(e) => setLinkPage(fieldValue(e))} />
                <Button
                  appearance="default"
                  onClick={async () => {
                    const id = extractConfluencePageId(linkPage);
                    if (!id) {
                      if (onError) onError('Enter a Confluence page ID or a Confluence page link, e.g. 3375105.');
                      return;
                    }
                    await onAction('linkPage', decision, { confluencePageId: id });
                  }}
                >
                  Link page
                </Button>
              </Stack>
              {/* Round 5: the review form used <Form onSubmit> with a nested
                  <Button type="submit"> — the same dead-button pattern as the
                  create form (see CreateDecisionForm). The outcome field is now
                  controlled state and the button submits via onClick. */}
              <Textfield name="outcome" label="Outcome of this review (optional)" value={outcome} onChange={(e) => setOutcome(fieldValue(e))} />
              <Button
                appearance="primary"
                onClick={async () => {
                  await onAction('review', decision, { outcome: outcome || '' });
                }}
              >
                Record outcome review
              </Button>
            </>
          )}
        </Stack>
      </ModalBody>
      <ModalFooter>
        {!readOnly && (
          <>
            <Button appearance="subtle" onClick={() => onAction('supersede', decision)}>
              Mark superseded
            </Button>
            <Button appearance="subtle" onClick={() => onAction('deprecate', decision)}>
              Mark deprecated
            </Button>
            <Button appearance="danger" onClick={() => onAction('delete', decision)}>
              Delete
            </Button>
          </>
        )}
        <Button onClick={onClose}>Close</Button>
      </ModalFooter>
    </Modal>
  );
}

/** Race a backend call against a timeout so a call that never settles
 *  surfaces an error in the UI instead of leaving the form stuck with no
 *  feedback. (Round 4: the save invoke appeared to never return, and the
 *  form just sat there.) */
export function invokeWithTimeout(promise, ms = 20000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `Saving timed out after ${Math.round(ms / 1000)}s — the decision may not have been recorded. Please reload the page and try again.`,
          ),
        ),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Create-decision form. issueKeys are pre-filled by the caller.
 *
 * Round 5 rewrite (2026-11-18): the form NO LONGER uses <Form onSubmit>.
 * Root cause of the silent save failure: @forge/react 11.17.0 is UI Kit
 * latest (v10+), where the legacy Form pattern — a raw onSubmit that
 * receives collected formData from named Textfields, with no useForm —
 * never fires. The native renderer only submits a Form wired through the
 * useForm hook (register + handleSubmit), and our code used neither, so
 * clicking the submit button did nothing at all: no validation error, no
 * invoke, no backend log — exactly the live symptom in v2.3.0 and v2.4.0
 * (production logs: zero create-decision entries). The round-4 harness
 * passed only because it called form.props.onSubmit(payload) directly,
 * bypassing the native renderer entirely.
 *
 * The fix removes the dependency on the platform's form machinery: every
 * field is controlled React state (Textfield value + onChange, both
 * supported by @forge/react), and the "Record decision" button is a plain
 * Button with onClick — the same mechanism every other working button in
 * this app already uses live ("Record a decision", "Load sample
 * decisions", table row buttons). Validation and date parsing are the
 * same as round 4, now running inside the click handler so a failure
 * always surfaces through onError. The jsdom harness now simulates the
 * REAL path (type via onChange, click the submit button's onClick) instead
 * of invoking onSubmit directly.
 *
 * Round 6 (2026-11-18): the onChange wiring above was STILL wrong — it
 * passed the state setter directly (`onChange={setTitle}`), but
 * Textfield.onChange delivers a SerialisableEvent, not a string (value at
 * event.target.value). Every field showed "[object Object]" live and
 * `title.trim()` threw inside async submit, killing saves silently.
 * All onChange handlers now go through `fieldValue(e)` (see top of this
 * file), and submit is wrapped in try/catch so no throw can ever vanish
 * again. The harness now types with REAL input events, key by key.
 */
export function CreateDecisionForm({ defaultIssueKeys = '', onCreated, onCancel, onError }) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [decision, setDecision] = useState('');
  const [alternatives, setAlternatives] = useState('');
  const [outcome, setOutcome] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [issueKeys, setIssueKeys] = useState(defaultIssueKeys);
  const [confluencePage, setConfluencePage] = useState('');
  const [decidedAt, setDecidedAt] = useState('');

  const fail = (message) => {
    if (onError) onError(message);
  };

  const submit = async () => {
    // Round 6: ANY throw inside this async handler used to vanish — the
    // rejected promise was unhandled and nothing surfaced in the UI. That
    // is exactly how the "[object Object]" bug killed saves silently in
    // v2.5.0 (title.trim() on the event object). Everything now funnels
    // through fail() so a failure always shows in the error banner.
    try {
      const t = title.trim();
      const d = decision.trim();
      if (!t) {
        fail('Title is required.');
        return;
      }
      if (!d) {
        fail('The decision itself is required — fill in “What was decided?”.');
        return;
      }
      let decidedAtIso;
      if (decidedAt.trim()) {
        const parsed = Date.parse(decidedAt.trim());
        if (Number.isNaN(parsed)) {
          fail('Decided date must be a valid date, e.g. 2026-11-18.');
          return;
        }
        decidedAtIso = new Date(parsed).toISOString();
      }
      // Round 7: a decision can be linked to a Confluence page at record
      // time, so the macro on that page lists it. A pasted page link is
      // accepted as well as a bare page ID.
      const pageId = extractConfluencePageId(confluencePage);
      if (confluencePage.trim() && !pageId) {
        fail('Confluence page must be a page ID or a Confluence page link, e.g. 3375105.');
        return;
      }
      const fields = {
        title: t,
        summary: summary.trim(),
        decision: d,
        alternatives: alternatives
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        outcome: outcome.trim(),
        ownerName: ownerName.trim(),
        issueKeys: issueKeys
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        decidedAt: decidedAtIso,
      };
      if (pageId) fields.confluencePageId = pageId;
      await onCreated(fields);
    } catch (e) {
      fail(String(e?.message || e));
    }
  };

  return (
    <Stack space="space.100">
      <Stack space="space.050">
        <Text>Title (required)</Text>
        <Textfield name="title" label="Title" value={title} onChange={(e) => setTitle(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>Context — why does this decision matter?</Text>
        <Textfield name="summary" label="Context — why does this decision matter?" value={summary} onChange={(e) => setSummary(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>What was decided? (required)</Text>
        <Textfield name="decision" label="What was decided?" value={decision} onChange={(e) => setDecision(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>Alternatives considered (comma-separated)</Text>
        <Textfield name="alternatives" label="Alternatives considered (comma-separated)" value={alternatives} onChange={(e) => setAlternatives(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>Outcome so far (optional)</Text>
        <Textfield name="outcome" label="Outcome so far (optional)" value={outcome} onChange={(e) => setOutcome(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>Owner (name)</Text>
        <Textfield name="ownerName" label="Owner (name)" value={ownerName} onChange={(e) => setOwnerName(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>Linked Jira work items (comma-separated, e.g. PROJ-12)</Text>
        <Textfield name="issueKeys" label="Linked Jira work items (comma-separated, e.g. PROJ-12)" value={issueKeys} onChange={(e) => setIssueKeys(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>Confluence page (optional — page ID or link, e.g. 3375105)</Text>
        <Textfield name="confluencePage" label="Confluence page (optional)" value={confluencePage} onChange={(e) => setConfluencePage(fieldValue(e))} />
      </Stack>
      <Stack space="space.050">
        <Text>Decided on (YYYY-MM-DD, blank for today)</Text>
        <Textfield name="decidedAt" label="Decided on (YYYY-MM-DD, blank for today)" value={decidedAt} onChange={(e) => setDecidedAt(fieldValue(e))} />
      </Stack>
      <Stack space="space.100">
        <Button appearance="primary" onClick={submit}>
          Record decision
        </Button>
        <Button appearance="subtle" onClick={onCancel}>
          Cancel
        </Button>
      </Stack>
    </Stack>
  );
}

export function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <SectionMessage appearance="error" title="Something went wrong">
      <Text>{message}</Text>
    </SectionMessage>
  );
}
