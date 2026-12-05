# Decision Ledger — a Forge app for Codegeist 2026

**Category:** Apps for Software Teams
**Bonus shots:** Best Teamwork Graph integration · Best Agents (Rovo)
**Deadline:** Wed 23 Dec 2026, 03:00 WIB

## The problem

Teams re-litigate decisions constantly. The "why" behind a Jira epic lives
in a Slack thread, a meeting, or someone's head. New joiners — and
future-you — can't reconstruct it.

## What it does

Decisions become **first-class objects**: title, context, the decision
itself, alternatives considered, outcome, owner, status, linked Jira issues
and Confluence pages, and a **review cadence** (healthy → review due at
30 days → overdue at 90 days without an outcome review).

- **Jira issue panel** — the decisions behind the work item on screen; record a new one without leaving the issue.
- **Jira project page** — the full ledger for the project, with review-health flags and a one-click sample-data loader for demos.
- **Confluence macro** — a live card of the decisions recorded for the page it sits on.
- **Teamwork Graph** — every decision is published into the graph as an `atlassian:document` (via `graph:connector`), linked to its Jira issues, so it is searchable in Rovo Search and visible to Rovo Chat.
- **Rovo agent "Decision Ledger"** — answers *"Why did we decide X?"*, *"What decisions affect this epic?"* and *"Which decisions are due for review?"* with citations to the Jira issues and Confluence pages behind each decision. It reads live context from the Teamwork Graph API (recent comments, linked goals) for the linked work items.

## How it is different

Other Codegeist 2026 decision apps (e.g. Decision Memory, Decision Drift
Guard) capture decisions from comments/ADRs or watch for changes. Decision
Ledger is the **ledger of record**: decisions are created deliberately with
alternatives and outcomes, and the **review loop** — flagging decisions
whose outcome was never revisited — is the core workflow, not an add-on.

## Tech

- Forge, runtime `nodejs24.x`, UI Kit 2 (`@forge/react`) on all three surfaces.
- Storage: `@forge/kvs` (index + one key per decision). No external egress.
- Teamwork Graph: `graph:connector` (write, `@forge/teamwork-graph` SDK) + curated GraphQL queries via `requestTeamworkGraph` as the user (read).
- AI: **Rovo agent only. No Forge LLM** (billed, no free credits).
- 12 scopes, all minimal and justified in `manifest.yml`. No `write:jira-work` — decisions live in Forge storage, not in Jira entities.

## Project layout

```
manifest.yml                  modules, resources, scopes (12)
package.json                  @forge/api, @forge/react, @forge/kvs, @forge/teamwork-graph
prompts/prompt.md             Rovo agent prompt
static/icons/                 light/dark icons for the graph:connector
src/
  index.js                    UI resolver + 3 Rovo actions + onConnectionChange
  decisions.js                pure domain logic (validation, review health, search)
  twg.js                      Teamwork Graph client (curated queries, paging, retries)
  graph-sync.js               decision -> atlassian:document mapping
  frontend/
    components.jsx            shared UI Kit 2 components
    issue-panel.jsx           Jira issue panel
    project-page.jsx          Jira project page
    macro.jsx                 Confluence macro
  __tests__/                  node:test unit tests (21 tests)
scripts/validate-manifest.py  offline manifest validator (forge lint needs login)
```

## Finish the setup (needs Farhan — human step)

1. **Create an Atlassian account** (if needed) and a **free Cloud developer site** at https://go.atlassian.com/cloud-dev (pick a Standard/Premium trial so Rovo is available — Rovo is paid-only).
2. **Create an API token with scopes** at https://id.atlassian.com/manage-profile/security/api-tokens → "Create API token with scopes", app = Forge. Hand the token to Lana via Secure Vault (never in chat).
3. Lana then runs:
   ```
   export XDG_CONFIG_HOME=/tmp/forge-xdg   # works around a sandbox chown quirk
   forge login                             # uses FORGE_EMAIL + FORGE_API_TOKEN
   forge register                          # writes the real app id into manifest.yml
   npm install
   forge lint                              # needs login in CLI 15.x
   forge deploy -e development
   forge install -e development --site <site>.atlassian.net --product jira
   forge install -e development --site <site>.atlassian.net --product confluence
   ```
4. **Connect the Teamwork Graph**: Atlassian Administration → Apps → Site → Connected apps → Decision Ledger → Connections → Connect. Decisions backfill automatically.
5. See [CLEAN-INSTALL-TEST.md](CLEAN-INSTALL-TEST.md) for the clean-install test plan before the video is recorded.

## Verify without login (what works today)

```
npm test            # 21 unit tests — domain logic, graph mapping, TWG query rules
npm run validate    # manifest validator: handlers, resources, scopes, wiring
npx esbuild src/index.js --bundle --platform=node --format=esm --outfile=/dev/null
npx esbuild src/frontend/issue-panel.jsx --bundle --platform=browser --format=esm --outfile=/dev/null
# (same for project-page.jsx and macro.jsx)
```

`forge lint`, `forge deploy`, `forge install` and `forge tunnel` all require
login and are blocked until the API token step above is done.
