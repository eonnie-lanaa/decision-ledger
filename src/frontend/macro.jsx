// Decision Ledger — Confluence macro.
// Embeds a live card of the decisions recorded for the page this macro
// sits on. No parameters to configure: the macro reads the current page
// from its context and lists the decisions linked to it.
//
// Round 9: the list comes from the page's Confluence content property
// (src/page-properties.js), NOT from KVS — KVS is partitioned by product,
// so the Confluence install's partition is empty and the macro always
// showed "No decisions are recorded for this page yet." The Jira side
// mirrors each linked decision into the page's property; listForPage
// reads that mirror. The macro is read-only for actions (DecisionDetail
// `readOnly`): the Confluence install cannot write to the Jira KVS
// partition, so review / status / delete / link actions live in Jira.

import React, { useState, useEffect, useRef } from 'react';
import ForgeReconciler, { Text, Stack, Heading, useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionTable, DecisionDetail, ErrorBanner } from './components.jsx';

function Macro() {
  const context = useProductContext();
  const pageId = context?.extension?.content?.id || '';
  // Round 8: same empty-key race as the issue panel (see issue-panel.jsx) —
  // useProductContext arrives asynchronously, so the effect fires once with
  // an empty page id and again with the real one. Never query with an empty
  // id, and never let a stale response overwrite the real list.
  const latestPageRef = useRef('');
  latestPageRef.current = pageId;
  const [decisions, setDecisions] = useState([]);
  const [siteUrl, setSiteUrl] = useState('');
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    const id = pageId;
    if (!id) return; // context not arrived yet; the effect re-runs when it does
    setError('');
    try {
      const [list, site] = await Promise.all([
        invoke('listForPage', { pageId: id }),
        invoke('getSiteUrl', {}),
      ]);
      if (latestPageRef.current !== id) return; // a newer refresh owns the state
      if (list.error) setError(list.error);
      else setDecisions(list.decisions || []);
      if (site.siteUrl) setSiteUrl(site.siteUrl);
    } catch (e) {
      if (latestPageRef.current !== id) return;
      setError(String(e?.message || e));
    } finally {
      if (latestPageRef.current === id) setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [pageId]);

  const handleAction = async (kind, decision, extra = {}) => {
    setError('');
    try {
      let res;
      if (kind === 'review') res = await invoke('recordReview', { id: decision.id, outcome: extra.outcome });
      else if (kind === 'supersede') res = await invoke('updateDecision', { id: decision.id, patch: { status: 'superseded' } });
      else if (kind === 'deprecate') res = await invoke('updateDecision', { id: decision.id, patch: { status: 'deprecated' } });
      else if (kind === 'linkPage') res = await invoke('updateDecision', { id: decision.id, patch: { confluencePageId: extra.confluencePageId } });
      else if (kind === 'delete') res = await invoke('deleteDecision', { id: decision.id });
      if (res?.error) setError(res.error);
      else {
        setSelected(null);
        await refresh();
      }
    } catch (e) {
      setError(String(e?.message || e));
    }
  };

  if (loading) return <Text>Loading decisions…</Text>;

  return (
    <Stack space="space.200">
      <Heading as="h3">Decisions on this page</Heading>
      <ErrorBanner message={error} />
      {decisions.length === 0 ? (
        <Text>
          No decisions are recorded for this page yet. Record one from the Decision Ledger panel on
          a Jira work item and link this page to it.
        </Text>
      ) : (
        <DecisionTable decisions={decisions} onSelect={setSelected} />
      )}
      {selected && (
        <DecisionDetail decision={selected} siteUrl={siteUrl} onClose={() => setSelected(null)} onAction={handleAction} onError={setError} readOnly />
      )}
    </Stack>
  );
}

ForgeReconciler.render(<Macro />);
