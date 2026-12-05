# Decision Ledger — recording plan (one phone session, no English speaking)

Status: prepared 2026-11-19. Narration audio is ready (6 mp3s, ~91 s total,
`narration/`). Farhan only records the SCREEN, silently — Lana stitches the
clips and lays the narration over them. Total screen time: ~2–5 minutes.

## What to record on

Farhan's Redmi 12, using its built-in Screen Recorder (MIUI: swipe down
twice → Screen Recorder, or open the Screen Recorder app). Record in
landscape if possible; mute the microphone (we want silent video — the
narration is added later). If the built-in recorder is missing, any Play
Store screen recorder works the same way.

Record on the DEMO site https://one-atlas-onwu.atlassian.net — it has Rovo.
The main site farhan-dev.atlassian.net does NOT have Rovo. Log in before
recording; keep the DLD project open.

## Before pressing record (2 minutes of prep)

1. Open the demo site, Jira project "Decision Ledger Demo" (DLD).
2. Open issue DLD-1 in a tab — the "Use Kanban for the demo project"
   decision is already recorded there.
3. Open the Confluence page that has the Decision Ledger macro in another tab.
4. Open Rovo Chat in another tab (you will switch to the "Decision Ledger"
   agent — the GREEN icon — and ask "Why did we decide to use Kanban?").

## The 6 shots — one clip each, slow and steady

Record each shot as its own clip (stop/start the recorder between shots).
Do the clicks slowly; pauses are fine, Lana trims them. Approximate length
per clip = its narration file length.

1. **~12 s — installed app.** Show the demo site home / app installed
   (Jira + Confluence). Just open it and hold still.
2. **~18 s — record a decision.** On DLD-1, open the Decision Ledger panel,
   fill title / rationale / alternatives / owner, press save, show the
   decision appearing in the panel. (Or just show the existing Kanban
   decision in the panel — either is fine.)
3. **~21 s — the ledger.** Open the project page ledger: statuses
   (proposed / accepted / superseded / deprecated), review-due flags,
   and an outcome review being saved.
4. **~10 s — Confluence macro.** Open the Confluence page; show the macro
   listing the page's decisions.
5. **~17 s — Rovo answers "why?"** In Rovo Chat, switch to the "Decision
   Ledger" agent (green icon), type "Why did we decide to use Kanban?",
   wait for the answer, scroll so the DLD-1 citation is visible.
6. **~12 s — Teamwork Graph + close.** Search the Teamwork Graph for the
   decision, show it found, end on the ledger page.

## After recording

Send the clips to Lana (chat is fine). She stitches them in shot order,
lays each scene's narration mp3 over its clip, and returns a finished
video under 5 minutes. Then: upload, fill the Devpost form from
`SUBMISSION-DRAFT.md`, submit 20–21 Dec (deadline Wed 23 Dec 03:00 WIB).

## Why the QNX video is different

The QNX demo runs in a terminal inside this VM, which Farhan cannot record
from his phone — so Lana rendered that video herself from a real run:
`~/workspace/qnx/qnx-demo-video.mp4` (72.8 s, 5 scenes, narration muxed).
Farhan only needs to approve the voice and upload it to YouTube (public)
for the Devpost submission (deadline 16 Dec 02:00 WIB).
