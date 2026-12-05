# Decision Ledger — demo video narration script (Codegeist 2026)

Status: DRAFT — prepared 2026-11-19. Pairs with the shot list in `SUBMISSION-DRAFT.md`.
Target length: under 5 minutes. Record on the DEMO site https://one-atlas-onwu.atlassian.net
(it has Rovo; the main site farhan-dev.atlassian.net does not).
Narration is in English — Farhan does not need to record it; the audio files
in `narration/` are ready (2026-11-19, 6 files, ~91 s total, one per shot).
Drop each file over its shot while screen-recording.
Still open: the screen-recording route (cannot be recorded on the VM).

## Shot 1 — (0:00–0:30) Open on the installed app

> "Teams make hundreds of decisions — and then forget why they made them.
> Decision Ledger turns every decision into a first-class record, right inside Jira.
> Here it is, installed on our demo site, ready to go."

On screen: open the demo site, show the app installed (Jira + Confluence).

## Shot 2 — (0:30–1:30) Record a decision from a Jira issue

> "Let's record one. From issue DLD-1, I open the Decision Ledger panel and write
> the decision down: what we decided, why, and what else we considered.
> I add an owner and link the Jira work behind it. One click — and the decision
> is saved as a real record, not a comment that gets buried."

On screen: DLD-1 panel, fill title / rationale / alternatives / owner, save, decision appears in the panel.
Use the existing decision "Use Kanban for the demo project" or record a fresh one on camera.

## Shot 3 — (1:30–2:30) Project page: the ledger

> "The project page is the ledger itself. Every decision in one place, with its status —
> proposed, accepted, superseded, or deprecated — and a review date.
> Decisions due for review are flagged, so nothing quietly goes stale.
> And when we revisit one, we record what actually happened — the outcome review —
> so the team learns whether the decision held up."

On screen: project page ledger, statuses, review-due flags, an outcome review being saved.

## Shot 4 — (2:30–3:15) Confluence macro

> "Decisions live where the team writes, too. In Confluence, the macro shows the
> decisions recorded for this page — live from the same ledger. No copy-paste, no drift."

On screen: Confluence page with the Decision Ledger macro listing its decisions.

## Shot 5 — (3:15–4:30) Rovo answers "why?"

> "And this is the part teams actually ask for. In Rovo Chat, I switch to the
> Decision Ledger agent — the green one — and ask: 'Why did we decide to use Kanban?'
> It answers in plain language, and every claim cites the Jira issue and the
> Confluence page behind it. The reasoning is traceable."

On screen: Rovo Chat, switch agent (green icon), ask "Why did we decide to use Kanban?",
show the answer with its DLD-1 citation.

## Shot 6 — (4:30–5:00) Teamwork Graph + close

> "Because every decision is published to the Teamwork Graph, it's searchable
> across Jira and Confluence. Decision Ledger: record once, link the work,
> review on schedule — and always be able to answer why."

On screen: Teamwork Graph search finding the decision, closing frame on the ledger.

## Facts used (all verified live 2026-11-18)

- App: Decision Ledger, v2.6.0, app id `ari:cloud:ecosystem::app/ceda16e8-8ab7-495c-b353-0f0c6121e550`
- Demo site: https://one-atlas-onwu.atlassian.net — test project DLD, issue DLD-1, decision "Use Kanban for the demo project"
- Rovo agent "Decision Ledger" (green icon) answers with DLD-1 citation; 3 actions: find-decisions, why-decision, decisions-due-review
- Review loop: review due at 30 days, overdue at 90 days without an outcome review
- Competitor contrast (for the pitch, not the video): "Decision Memory" treats decisions as searchable notes; Decision Ledger follows up on whether they worked

## Remaining before submit

- [ ] Screen-record this script (< 5 min) — recording route still to be decided
- [ ] Upload video, fill the Devpost form from SUBMISSION-DRAFT.md, paste the installation link
- [ ] Submit 20–21 Dec 2026 (deadline Wed 23 Dec 2026 03:00 WIB)
