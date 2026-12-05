// Decision Ledger — Jira issue panel.
// Shows the decisions linked to this work item and lets the team record
// a new one without leaving the issue.

import React, { useState, useEffect, useRef } from 'react';
import ForgeReconciler, { Text, Button, Stack, Heading, useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionTable, DecisionDetail, CreateDecisionForm, ErrorBanner, invokeWithTimeout } from './components.jsx';

function Panel() {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key || '';
  // Round 8: useProductContext arrives asynchronously, so the effect fires
  // once with an empty key and again with the real one. latestKeyRef tracks
  // the newest key so a stale (empty-key) response can never overwrite the
  // real list — that blanked the panel on two loads (2026-11-19 11:54 WIB).
  const latestKeyRef = useRef('');
  latestKeyRef.current = issueKey;
  const [decisions, setDecisions] = useState([]);
  const [issue, setIssue] = useState(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    const key = issueKey;
    if (!key) return; // context not arrived yet; the effect re-runs when it does
    setError('');
    try {
      const [list, site] = await Promise.all([
        invoke('listForIssue', { issueKey: key }),
        invoke('getSiteUrl', {}),
      ]);
      if (latestKeyRef.current !== key) return; // a newer refresh owns the state
      if (list.error) setError(list.error);
      else {
        setDecisions(list.decisions || []);
        setIssue(list.issue || null);
      }
      if (site.siteUrl) setSiteUrl(site.siteUrl);
    } catch (e) {
      if (latestKeyRef.current !== key) return;
      setError(String(e?.message || e));
    } finally {
      if (latestKeyRef.current === key) setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [issueKey]);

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

  const handleCreate = async (fields) => {
    setError('');
    try {
      const res = await invokeWithTimeout(invoke('createDecision', fields), 20000);
      if (res?.error) setError(res.error);
      else {
        setCreating(false);
        await refresh();
      }
    } catch (e) {
      setError(String(e?.message || e));
    }
  };

  if (loading) return <Text>Loading decisions…</Text>;

  return (
    <Stack space="space.200">
      <Heading as="h3">Decision Ledger</Heading>
      {issue && (
        <Text>
          Decisions behind {issue.key}: {issue.summary}
        </Text>
      )}
      <ErrorBanner message={error} />
      <DecisionTable decisions={decisions} onSelect={setSelected} />
      {creating ? (
        <CreateDecisionForm
          defaultIssueKeys={issueKey}
          onCreated={handleCreate}
          onCancel={() => setCreating(false)}
          onError={setError}
        />
      ) : (
        <Button appearance="primary" onClick={() => setCreating(true)}>
          Record a decision
        </Button>
      )}
      {selected && (
        <DecisionDetail decision={selected} siteUrl={siteUrl} onClose={() => setSelected(null)} onAction={handleAction} onError={setError} />
      )}
    </Stack>
  );
}

ForgeReconciler.render(<Panel />);
