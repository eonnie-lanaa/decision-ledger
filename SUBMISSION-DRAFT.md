# Decision Ledger — Devpost submission draft (Codegeist 2026)

Status: DRAFT — prepared 2026-11-18, updated 2026-11-19 15:20 WIB. Target submit: 20–21 Dec 2026. Deadline: **Wed 23 Dec 2026 03:00 WIB**.
Demo video DONE 2026-11-19 13:53 WIB — `demo-video.mp4`, 97 s, 4.9 MB, 1280x720, all 6 shots real with narration; Farhan APPROVED it 2026-11-19 ~15:16 WIB ("Gapapa, itu udah bagus kok") and uploaded it to public YouTube 2026-11-19 15:19 WIB — link pasted below. Ready to fill the Devpost form.

## Submission fields

- **App name:** Decision Ledger
- **Category:** Apps for Software Teams
- **Theme:** Teamwork Graph
- **Bonus shots:** Best Teamwork Graph integration · Best Rovo Agents
- **Installation link:** see `INSTALL-LINK.md` in this folder (do not paste it in chat)
- **App id:** `ari:cloud:ecosystem::app/ceda16e8-8ab7-495c-b353-0f0c6121e550`
- **Production version:** v4.0.0 (deployed 2026-11-19; all 4 installs Up-to-date — Jira + Confluence on both sites; macro moved to the new Confluence API after the old one returned HTTP 410)
- **Demo video (public YouTube, < 5 min):** https://youtu.be/ZICuSw0v0Oc (channel gondaL / @9ondaL, uploaded 2026-11-19 15:19 WIB)
  Source file: `demo-video.mp4` in this folder — 97 s, 4.9 MB, 1280x720, H.264 + AAC narration, verified with ffprobe + full decode 2026-11-19. Shows all 6 real shots (installed v4.0.0, DLD-1 panel, project ledger, macro listing the decision, Rovo answer with DLD-1 citation, Rovo Search top result). One known limitation: in Shot 2 the Review badge reads "On t…" (narrow panel) — title + Accepted status fully legible.

## One-line pitch

Decisions are first-class objects — recorded once, linked to the work behind them, reviewed on a schedule, and answerable by Rovo with citations.

## What it does (verified live, not just claimed)

- **Record a decision** from a Jira issue panel or the project page: title, context/rationale, what was decided, alternatives considered, outcome so far, owner, linked Jira work items, decided date.
- **Decisions are first-class records**, not comments or page text — they have status (Proposed / Accepted / Superseded / Deprecated), an owner, and a review loop: review due at 30 days, overdue at 90 days without an outcome review.
- **Outcome reviews:** record what actually happened, so the team learns whether the decision held up.
- **Confluence macro:** shows the decisions recorded for a page, live from the ledger.
- **Rovo agent "Decision Ledger":** answers "why did we decide X?" with citations to the Jira issues and Confluence pages behind each decision. Three actions: find-decisions, why-decision, decisions-due-review.
- **Teamwork Graph:** every decision is published as an `atlassian:document` linked to its Jira issues, so decisions are searchable in the graph.
- **Live verification (2026-11-18):** record / detail / review all pass on farhan-dev.atlassian.net and on the demo site; Rovo answers with a DLD-1 citation on the demo site (the main site has no Rovo — see below).

## Why it is different

Similar apps (e.g. "Decision Memory") treat decisions as searchable notes. Decision Ledger treats a decision as a **deliberate record with an outcome-review loop**: the app does not just remember what was decided, it follows up on whether it worked and flags what is overdue for review. That loop — record → link → review → learn — is the pitch to stress.

## Demo sites

- **Main site (install + Jira/Confluence demo):** https://farhan-dev.atlassian.net — Jira Standard trial lapses ~2 Dec 2026. No Rovo on this site.
- **Demo site (Rovo demo + video):** https://one-atlas-onwu.atlassian.net — Forge demo site, 90 days free, enterprise tier with Rovo. Test project "Decision Ledger Demo" (DLD) + issue DLD-1 exist there, with the "Use Kanban for the demo project" decision recorded.

## Demo video (< 5 min) — shot list

Record on the DEMO site (it has Rovo). Cannot be recorded on the VM — needs a screen recording.

1. (0:00–0:30) Install from the installation link / open the installed app on the demo site.
2. (0:30–1:30) Record a decision from a Jira issue (DLD-1): fill title, rationale, alternatives, owner — show it appear in the panel.
3. (1:30–2:30) Project page: the ledger with all decisions, sample data, review-due flags.
4. (2:30–3:15) Confluence: the macro on a page showing its decisions.
5. (3:15–4:30) Rovo Chat: switch to the "Decision Ledger" agent (green icon), ask "Why did we decide to use Kanban?" — show the answer with its DLD-1 citation.
6. (4:30–5:00) Teamwork Graph search finding the decision + closing line.

## Remaining before submit

- [x] Record the demo video (< 5 min) — DONE 2026-11-19, 97 s, all 6 shots real
- [x] Farhan watches the video and approves it — APPROVED 2026-11-19 ~15:16 WIB
- [x] Upload video to public YouTube and paste the link above — DONE 2026-11-19 15:19 WIB, https://youtu.be/ZICuSw0v0Oc
- [ ] Fill the Devpost form with the draft above, paste the installation link
- [ ] Submit 20–21 Dec (deadline 23 Dec 03:00 WIB); Devpost submissions can be edited until the deadline
- [ ] Judging runs 5 Jan – 3 Feb 2027; winners ~15 Feb 2027. No live ranking after submission.
- Note: judges install via the installation link on their own Atlassian site, so the main site's Standard trial lapsing ~2 Dec 2026 does not block judging; the demo site (90 days free from 18 Nov) covers the judging window.
