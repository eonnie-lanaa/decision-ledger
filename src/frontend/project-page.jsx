// Decision Ledger — Jira project page.
// The full ledger for the project: every decision, its review health,
// and the sample-data loader for a first-run demo.

import React, { useState, useEffect } from 'react';
import ForgeReconciler, { Text, Button, Stack, Heading, SectionMessage } from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionTable, DecisionDetail, CreateDecisionForm, ErrorBanner, invokeWithTimeout } from './components.jsx';

function ProjectPage() {
  const [decisions, setDecisions] = useState([]);
  const [siteUrl, setSiteUrl] = useState('');
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setError('');
    try {
      const [list, site] = await Promise.all([invoke('listDecisions', {}), invoke('getSiteUrl', {})]);
      if (list.error) setError(list.error);
      else setDecisions(list.decisions || []);
      if (site.siteUrl) setSiteUrl(site.siteUrl);
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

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

  const handleSamples = async (load) => {
    setError('');
    try {
      const res = await invoke(load ? 'loadSamples' : 'removeSamples', {});
      if (res?.error) setError(res.error);
      else await refresh();
    } catch (e) {
      setError(String(e?.message || e));
    }
  };

  if (loading) return <Text>Loading the ledger…</Text>;

  const overdue = decisions.filter((d) => d.health === 'overdue').length;
  const dueSoon = decisions.filter((d) => d.health === 'due-soon').length;
  const hasSamples = decisions.some((d) => d.sample);

  return (
    <Stack space="space.200">
      <Heading as="h2">Decision Ledger</Heading>
      <Text>
        Every decision this project has made — what was decided, why, what else was considered, and
        whether the outcome has been reviewed. Decisions are also written into the Teamwork Graph, so
        Rovo can answer “why did we decide X?” with citations.
      </Text>
      <ErrorBanner message={error} />
      {overdue > 0 && (
        <SectionMessage appearance="warning" title="Decisions need review">
          <Text>
            {overdue} decision{overdue === 1 ? ' is' : 's are'} overdue for an outcome review
            {dueSoon > 0 ? `, and ${dueSoon} more ${dueSoon === 1 ? 'is' : 'are'} due soon` : ''}. Open a
            decision and record its outcome to clear it.
          </Text>
        </SectionMessage>
      )}
      <DecisionTable decisions={decisions} onSelect={setSelected} />
      {creating ? (
        <CreateDecisionForm onCreated={handleCreate} onCancel={() => setCreating(false)} onError={setError} />
      ) : (
        <Button appearance="primary" onClick={() => setCreating(true)}>
          Record a decision
        </Button>
      )}
      {decisions.length === 0 && (
        <SectionMessage appearance="information" title="Start with sample decisions">
          <Text>
            Your ledger is empty. Load three realistic sample decisions to see the ledger, the review
            health flags, and the Rovo agent in action — then remove them with one click.
          </Text>
          <Button appearance="default" onClick={() => handleSamples(true)}>
            Load sample decisions
          </Button>
        </SectionMessage>
      )}
      {hasSamples && (
        <Button appearance="subtle" onClick={() => handleSamples(false)}>
          Remove sample decisions
        </Button>
      )}
      {selected && (
        <DecisionDetail decision={selected} siteUrl={siteUrl} onClose={() => setSelected(null)} onAction={handleAction} onError={setError} />
      )}
    </Stack>
  );
}

ForgeReconciler.render(<ProjectPage />);
