# Decision Ledger — Build Log

Started 2026-11-18 ~10:02 WIB. Farhan chose Decision Ledger. Deadline Wed 23 Dec 2026 03:00 WIB.

## 2026-11-18 — Scaffold + offline verification (no login)

### Environment
- Node v24.22.1, npm 10.9.4 — satisfies Forge's Node 22/24 requirement.
- Forge CLI was missing; installed `@forge/cli@15.1.0` globally.
  - First install failed: the CLI's postinstall analytics step tried to `chown` a config file and hit `EPERM` in this sandbox. Fixed with `npm install -g @forge/cli --ignore-scripts`.
  - The same chown quirk breaks the CLI's own config writes under `~/.config/@forge`. Workaround that works: `export XDG_CONFIG_HOME=/tmp/forge-xdg` before running forge commands. The CLI then prompted for analytics consent (TTY-only); answered via `script -qec` pty. Analytics is currently set to `true` in the /tmp config — flip with `forge settings set usage-analytics false` when convenient (cosmetic only).
- `forge whoami` / `forge create` / `forge lint` all confirm the same thing: **login is required**. `forge create` (registers the app + writes `app.id`) and `forge lint` (CLI 15.x) both refuse without login. So the app was scaffolded by hand, and `forge lint` was replaced by a local validator (`scripts/validate-manifest.py`) until login works.

### Research applied (all read live 2026-11-18)
- Research file: `../RESEARCH-2026-11-18.md` (competition rules, prizes, judging, past winners).
- `rovo:agent` manifest reference (developer.atlassian.com) — prompt as resource, conversation starters, actions, skills.
- "Codegeist 2026 tutorial: build a Rovo agent on the Atlassian Teamwork Graph API in Forge" (dev.to) — full working pattern: curated GraphQL queries, operation-name rule `[company]_[operation]`, 25-row paging, retry/backoff, `requestTeamworkGraph` on `asUser()` only, Rovo action timeouts (~20 s) and response size (~1 MB). `src/twg.js` is adapted from this.
- `graph:connector` manifest reference + "Build a Teamwork Graph connector" tutorial — `graph.setObjects({ objects, connectionId })`, `atlassian:document` shape incl. `associations.set[{ associationType: 'issueIdOrKeys' }]`, `onConnectionChange` CREATED/UPDATED/DELETED, `kvs.setSecret` for connector config, scopes `read/write/delete:object:jira`. `src/graph-sync.js` maps decisions to this shape.
- Forge Connector skill notes (atlassian/forge-skills): use `@forge/kvs`, NOT `@forge/storage` (its `storage` export is undefined at runtime in connector functions); `function:` belongs under `modules:` in the manifest.

### What was built
- `manifest.yml` — 12 scopes; modules: `jira:issuePanel`, `jira:projectPage`, `confluence:macro`, `rovo:agent` + 3 `action`s, `graph:connector`, 5 `function`s; runtime `nodejs24.x`. `app.id` is a placeholder (`.../00000000-...`) — `forge register` fills it after login.
- `src/decisions.js` — pure domain logic: validation, 30/90-day review health, next-review date, ranked search (title > decision > summary > alternatives; exact issue-key lookup), issue/page filters, urgency sort, citations. No Forge imports.
- `src/twg.js` — TWG client: `twg()` (named operations, 3 retries, never throws), `twgAll()` (25-row paging), 5 curated queries.
- `src/graph-sync.js` — `decisionToDocument()`: decision → `atlassian:document` with `issueIdOrKeys` associations and full decision text in the document content.
- `src/index.js` — UI Kit resolver (list/get/create/update/review/delete, samples load/remove, `getSiteUrl` via Jira `serverInfo`); 3 Rovo actions (`findDecisions`, `whyDecision` with live TWG comments/goals for linked issues, `decisionsDueReview`); `onConnectionChange` (stores connection, backfills all decisions; Atlassian deletes graph data itself on DELETED). Graph sync is best-effort and never fails a user save.
- `src/frontend/` — UI Kit 2 (`@forge/react`): shared components (table, detail modal with review form + status actions, create form), issue panel, project page (health banner, sample-data loader/remover), Confluence macro (decisions for the current page, no parameters to configure).
- `prompts/prompt.md` — Rovo agent prompt: use actions, cite sources, say when data may be incomplete, never invent decisions.
- `static/icons/` — light/dark SVG icons for the connector.
- `src/__tests__/` — 21 unit tests (node:test).
- `scripts/validate-manifest.py` — offline manifest validator (handlers ↔ exports, resources exist, Rovo/connector wiring, scope sanity).
- Sample decisions (3, realistic, flagged `sample:true`, removable in one click) for the first-run demo.

### Verified (all without login)
- `npm install` — 558 packages, no errors.
- `npm test` — **21/21 pass** (validation, health boundaries, search ranking, graph mapping, TWG operation-name rule).
- `npm run validate` — **MANIFEST OK** (12 scopes, 5 resources, 5 functions, 3 actions; only warning is the placeholder app.id).
- `node --check` — all 4 backend JS files parse.
- `esbuild --bundle` — `src/index.js` and all 3 frontend entry files bundle cleanly (JSX syntax + import resolution verified).
- `forge lint` — **BLOCKED: requires login** (CLI 15.x). Re-run after login.

### Differentiation note (competitor check)
- "Decision Memory" (GitHub, created 2026-11-08) is a Codegeist 2026 Forge app doing decisions in Jira/Confluence/Rovo + TWG via `graph:connector`, and "Decision Drift Guard" is on Devpost. Decision Ledger differentiates on: decisions as deliberately-created first-class objects with alternatives + outcomes, and the **review loop** (30/90-day outcome-review health flags) as the core workflow — neither competitor centers that. The Devpost pitch must draw this line sharply.

### Blocked — needs Farhan (human steps)
1. **Atlassian account + free Cloud developer site** (Standard/Premium trial so Rovo is available — Rovo is paid-only). https://go.atlassian.com/cloud-dev
2. **API token with scopes** (app = Forge) at https://id.atlassian.com/manage-profile/security/api-tokens — hand to Lana via **Secure Vault**, never in chat. Then Lana runs `forge login` (via `FORGE_EMAIL` + `FORGE_API_TOKEN`), `forge register`, `forge lint`, `forge deploy`, `forge install` (Jira + Confluence), and the clean-install test in `CLEAN-INSTALL-TEST.md`.
3. After install: an **org admin must connect the Teamwork Graph** (Admin → Connected apps → Decision Ledger → Connect) — on a dev site Farhan is the admin.

## 2026-11-18 — Deploy + install (login working)

### Auth (resolved)
- `forge login` is interactive-only and refuses to store credentials without a keychain (no libsecret in this sandbox). **Do not use it.** Instead, export `FORGE_EMAIL` + `FORGE_API_TOKEN` from `~/.config/forge/email` and `~/.config/forge/api-token` (mode 600) and run forge commands directly — `forge whoami` confirms: "Logged in as gondaL (farhanstar89@gmail.com)". Token label "forge-codegeist", expires 18 Feb 2027, all 16 Forge scopes. Never print the token.
- All forge commands need `export XDG_CONFIG_HOME=/tmp/forge-xdg` (sandbox chown quirk).
- Usage analytics flipped off: `forge settings set usage-analytics false` ✔.

### Register
- `forge register` needs a Developer Space; it prompts for the name in a TTY only. Answered via a Python PTY driver (`/tmp/forge_register_pty.py`): space **"Farhan Dev"** created (id `3076b9cb-bdb4-4263-b622-ac5c5f8088eb`).
- **App registered: `ari:cloud:ecosystem::app/ceda16e8-8ab7-495c-b353-0f0c6121e550`** (written into `manifest.yml` by register). 3 environments: production, staging, development.

### Lint — 2 real errors found and fixed (2026-11-18)
1. `confluence:macro` is **not a valid module key** in current Forge. The Macro module is declared as `macro:` (per the current manifest reference: `modules: macro:`). Renamed `confluence:macro:` → `macro:` in `manifest.yml`.
2. `jira:issuePanel` requires an `icon` (linter wants `function, icon, title, key` or `icon, resource, title, key`). Added `icon: resource:ledger-icons;light.svg` to the issue panel (and to the macro for consistency).
- After fixes: `forge lint` → **No issues found**. `npm test` still 21/21 pass; `npm run validate` → MANIFEST OK.
- Note: `forge lint --fix` falsely reports "No issues found" while plain `forge lint` still shows errors — do not trust `--fix` output; always re-run plain `forge lint`.

### Deploy + install
- `forge deploy -e development` ✔ (v2.0.0). `forge deploy -e production` ✔ (v2.0.0). Both report **eligible for the Runs on Atlassian program**.
- `forge install -e production --site farhan-dev.atlassian.net --product jira --confirm-scopes` ✔ — **"Install in Jira complete!"** `forge install list --json` confirms: production, farhan-dev.atlassian.net, Jira, v2, status **Up-to-date** (install id `747e43c2-7a4c-4184-95c0-9e85607fad64`).
- `forge logs -e production` — empty (no errors, but also no invocations yet: nobody has opened the app UI).

### Confluence — NOT on the site (gap, needs browser/admin)
- `forge install -e production --site farhan-dev.atlassian.net --product confluence` fails: "Atlassian app is not activated on https://farhan-dev.atlassian.net/. Enable Confluence in your suite or contact your administrator."
- The `macro` module is in the manifest and lint passes, but it cannot be installed or tested until Confluence is added to the site via admin.atlassian.com (browser step). Do NOT create a second site without asking Farhan.
- Consequence: the Confluence macro, and any Confluence-linked demo content, are unverified. The Jira + Rovo + TWG parts are unaffected.

### Clean-install test — PARTIAL (headless limits)
What was verified without a browser:
- App registered, lint clean, deployed (dev + prod), installed in Jira (Up-to-date), no errors in logs.
- Jira site reachable (`/rest/api/3/serverInfo` OK, Cloud). Site has **zero projects** — no test project/issue exists yet.
What could NOT be verified headlessly (needs the browser):
- Issue panel / project page rendering, sample-data loader, create/edit/review/delete flows.
- Rovo agent listed in Rovo Chat + answers with citations.
- Teamwork Graph connect (Admin → Connected apps → Connect) + Rovo Search indexing.
- The Confluence macro (blocked by the Confluence gap above).
- **Test data could not be created via REST API**: the Forge-scoped token is rejected by Jira REST (`/rest/api/3/myself` → 401, project create → 401). It is valid for Forge CLI only. Test project + issue must be created in the Jira UI (browser).
- **Demo video cannot be recorded on this VM** (no browser/GUI recording). Per CLEAN-INSTALL-TEST.md §7 it must show: install → create a decision → panel/project page/macro → Rovo answers → Teamwork Graph search, <5 min, against the clean install.

### Trial-lapse risk (flagged)
- Jira Standard trial on farhan-dev.atlassian.net lapses ~2 Dec 2026; submission deadline is 23 Dec 03:00 WIB. The submission artifact itself is NOT threatened: judges install from the Developer Console installation link onto their own sites, and the app stays deployed in Forge. But the demo video + any further live testing need a working site — record the video well before 2 Dec, and expect Rovo to stop working on this site when the trial lapses (Rovo is paid-only). Options to discuss: trial extension, or a fresh dev site for the clean-install test (which resets the trial clock).

### Still to do (browser / parent-agent steps)
- Enable Confluence on farhan-dev.atlassian.net (admin.atlassian.com → Products) — or accept a Jira-only install for now.
- Create a test project + issue in Jira UI; run the full UI clean-install test (CLEAN-INSTALL-TEST.md §2–§6).
- Connect the Teamwork Graph (Admin → Connected apps → Decision Ledger → Connect).
- Developer Console → Distribution → Sharing: fill app details, choose Jira as install target, copy the installation link (needed for Devpost): https://developer.atlassian.com/console/myapps/ceda16e8-8ab7-495c-b353-0f0c6121e550/manage/distribution
- Record the demo video (<5 min) against the clean install; draft the Devpost submission (target 20–21 Dec).

### Cost
- $0 spent. No Forge LLM used. No paid services.

### Not yet done (needs login first)
- `forge lint`, `forge deploy`, `forge install`, `forge tunnel` live test.
- Clean-install test on a fresh demo site (see CLEAN-INSTALL-TEST.md).
- Demo video (<5 min, YouTube, English narration) + Devpost submission draft.
- Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB).

### Cost
- $0 spent. No Forge LLM used. No paid services. Forge CLI + npm packages only.

## 2026-11-18 — UI never renders: root cause found + fixed (fix agent)

### Symptom (verified in two browsers)
- Issue DLD-1 panel and project page show the "Decision Ledger" heading (from the manifest title) plus two grey loading skeleton bars forever, even after 30+ s and reloads. No list, no "Record decision" button, no sample-data loader. No test decision could be created.
- `forge logs` empty in both environments: the backend was never invoked.

### Diagnosis
- Manifest wiring is correct (resolver handlers ↔ function keys, resources ↔ UI modules, `render: native`).
- Backend is clean: `src/index.js`, `twg.js`, `graph-sync.js` have no top-level throws; esbuild bundles `src/index.js` and all frontend entries cleanly; `forge lint` clean.
- The deployed Forge-built bundle was the smoking gun. Loaded the real `issue-panel.js` from the deploy output in jsdom with a fake `__bridge`: it threw at evaluation time —
  `ReferenceError: React is not defined` at `ForgeReconciler.render(React.createElement(Panel, null))`.
- Why: Forge's NativeUI bundler compiles JSX with the **classic runtime** (`React.createElement`, 55 occurrences in the bundle, zero `jsx-runtime` references), but the frontend files only did `import { useState, useEffect } from 'react'` — named hook imports only. `React` itself was never imported, so it was an undefined free variable and the whole bundle died before `ForgeReconciler.render` ever ran. No mount → Jira keeps the skeleton forever → `invoke` never fires → empty logs. The offline checks (`node --check`, esbuild bundle, manifest validator, `forge lint`) all pass on code like this, which is why it slipped through. Lesson: a UI Kit frontend file with JSX must import React itself; verify with a real bundle execution, not just a bundle build.

### Fix (minimal, 4 files)
- Added the default React import to every frontend file that contains JSX:
  - `src/frontend/issue-panel.jsx`, `project-page.jsx`, `macro.jsx`: `import { useState, useEffect } from 'react'` → `import React, { useState, useEffect } from 'react'`
  - `src/frontend/components.jsx`: added `import React from 'react'` (it had no React import at all; its JSX would have thrown next, once the entries mounted)
- No backend, manifest, scope, or dependency changes.

### Verification (before redeploy to production)
- Re-ran the real Forge-built bundles (development deploy v2.3.0) in jsdom with a fake bridge — all three mount, call the resolver, and render, zero errors:
  - Issue panel: `reconcile` (loading text) → `getContext` → `invoke listForIssue` (first `""`, then `DLD-1` once context arrives) + `getSiteUrl` → renders "Decision Ledger" + "Decisions behind DLD-1: Test issue".
  - Project page: `invoke listDecisions` + `getSiteUrl` → renders "Decision Ledger" + intro text.
  - Macro: `invoke listForPage` + `getSiteUrl` → renders "Decisions on this page" + empty-state text.
- `npm test` — 21/21 pass. `forge lint` — No issues found.

### Redeploy
- `forge deploy -e production` ✔ v2.1.0 (Runs-on-Atlassian eligible).
- `forge install -e production --site farhan-dev.atlassian.net --product confluence` ✔ "Install in Confluence complete!" — the macro can now be installed/tested (Confluence was enabled on the site since the last deploy).
- `forge install list` confirms: production / farhan-dev.atlassian.net / Jira v2 Up-to-date AND Confluence v2 Up-to-date.
- `forge logs -e production` still empty — expected: nothing has invoked the backend since the redeploy. Log verification needs a browser to open the panel/page/macro (next step: browser re-test).

### Still to do (browser / parent-agent steps)
- Browser re-test: open DLD-1 (panel renders, create a test decision), the project page (sample-data loader), and a Confluence page with the macro.
- Connect the Teamwork Graph is done; installation link is in INSTALL-LINK.md.
- Record the demo video (<5 min) against the clean install; draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB). Video must be recorded before the Jira trial lapses ~2 Dec.

### Cost
- $0 spent. No Forge LLM used. No paid services. (Note: the Forge CLI global install did not persist between sessions; reinstalled `@forge/cli@15.1.0` with `--ignore-scripts`. Headless workaround that works: `FORGE_DISABLE_ANALYTICS=1 FORGE_NON_INTERACTIVE=true` plus `XDG_CONFIG_HOME=/tmp/forge-xdg`.)

## 2026-11-18 — Second fix round: every invoke fails "out_namespaceObject is not a constructor" (fix agent)

### Symptom (verified live in the browser, production v2.1.0)
- All three surfaces render their shell after ~15–20s, but every data operation shows the same red banner: "Something went wrong — There was an error invoking the function - out_namespaceObject is not a constructor".
- Issue panel DLD-1: "No decisions recorded yet." + "Record a decision" button. Clicking it blanks the entire panel (no form/modal) — reproduced twice. Project page: "Load sample decisions" does nothing, error banner reappears within 10s; "Record a decision" blanks the whole page. Confluence macro ("Decision Ledger Test" page): same error, "No decisions are recorded for this page yet."
- No decision could be recorded anywhere; nothing is saved.

### Diagnosis — root cause found in the deployed bundle (proven headlessly)
- `forge logs -e production` shows the real error with stack: `TypeError: out_namespaceObject is not a constructor` at `webpack://decision-ledger/src/index.js:172:18`, thrown at module load (`Object.<anonymous>`, line 496).
- Source line 172 is `const resolver = new Resolver();` — the ONLY `new` on a Forge import in the file.
- Inspected the deployed backend bundle (`/tmp/forge-dist-*/index.cjs`): Forge's webpack bundler (CLI 15.1.0) compiles `import Resolver from '@forge/resolver'` to `const resolver = new out_namespaceObject();` — it binds a DEFAULT import of a CJS package to the whole exports namespace object instead of to `.default`. The bundle contains ZERO `__webpack_require__.n` (default-import interop) calls.
- Why it "worked" for the other imports: `import api, { route } from '@forge/api'` also binds `api` to the namespace, but @forge/api re-exports the same methods as named exports, so `api.asApp()` accidentally works. Named imports bind correctly everywhere in the bundle (`kvs_out.kvs`, `teamwork_graph_out.JB`, `out.route`). Only @forge/resolver breaks, because the Resolver class is default-only (named export is `makeResolver`).
- Likely trigger: @forge/resolver 1.7.0 "Fix exports" changed the package from `module.exports = Resolver` (where the namespace IS the class) to `exports.default = Resolver`, exposing the bundler's latent miscompilation. (Installed version is 1.8.0; package.json asks ^1.6.0.)
- Reproduced headlessly: `node -e "require('/tmp/forge-dist-*/index.cjs')"` throws exactly `TypeError: out_namespaceObject is not a constructor` at the same line — the same error as production logs.

### Fix attempt 1 — FAILED (namespace import + `.default`)
- Changed to `import * as resolverModule from '@forge/resolver'` + `const Resolver = resolverModule.default;`.
- The bundler statically resolved `resolverModule.default` to the namespace object itself: the rebuilt bundle contains `const Resolver = out_namespaceObject;` and still throws (`Resolver is not a constructor`). The `.default` access was optimised away. Lesson: do not rely on ANY form of default-export access for @forge/resolver under this bundler.

### Fix attempt 2 — WORKS: named export `makeResolver`
- Changed the import to `import { makeResolver } from '@forge/resolver'` and restructured the 11 `resolver.define(...)` calls into `export const handler = makeResolver({ getSiteUrl, listDecisions, listForIssue, listForPage, getDecision, createDecision, updateDecision, recordReview, deleteDecision, loadSamples, removeSamples })`. No backend/manifest/scope changes; handler signatures unchanged (`({ payload, context })` — makeResolver uses Resolver.define internally with the same calling convention).
- Headless verification on the real rebuilt bundle (development deploy):
  - `require()` loads cleanly; exports: decisionsDueReview, findDecisions, handler, onConnectionChange, whyDecision.
  - Invoking `handler` with a fake `listDecisions` event dispatches to the real callback — it throws `TypeError: global.__forge_fetch__ is not a function` (the @forge/kvs module reaching for the Forge runtime, which does not exist in plain Node). That is a missing-runtime error, NOT a code error: it proves dispatch works.
  - Invoking an unknown key throws `Error: Resolver has no definition for 'noSuchKey'.` — the resolver registry is intact.
- `npm test` 21/21 pass; `forge lint` — No issues found.

### Redeploy
- `forge deploy -e production` ✔ **v2.2.0** (Runs-on-Atlassian eligible).
- `forge install list` confirms: production / farhan-dev.atlassian.net / Jira v2 **Up-to-date** AND Confluence v2 **Up-to-date**.
- `forge logs -e production` shows only the old v2.1.0 errors (from before the redeploy) — no new invocations yet. Log verification needs the browser re-test.

### Still open — "Record a decision" blanks the panel (unexplained headlessly)
- The form code itself looks correct (Form/TextField/Button/Stack all exist in @forge/react 11.17.0; the form renders from the same bundle that mounts fine). Static analysis found no render-time throw in CreateDecisionForm.
- A jsdom harness was started (fake `__bridge`, real NativeUI bundle) but full click simulation needs the post-robot event round-trip, which was not completed — the temp bundle dirs are also wiped between sessions, so the harness would need rebuilding each time.
- Most efficient next step: browser re-test NOW that the backend works. If the form still blanks with a working backend, capture the browser console error — it will pinpoint the cause immediately. If it works, the blanking was a side effect of the broken backend after all.

### Rovo agent — verdict: manifest is correct, the SITE has no Rovo
- Manifest declaration checked against the Forge hello-world Rovo agent tutorial: `rovo:agent` (key decision-ledger-agent, name, description, prompt `resource:agent-prompt;prompt.md` — prompts/prompt.md exists, conversationStarters, 3 actions) and the three `action` modules (function keys match the exported `findDecisions` / `whyDecision` / `decisionsDueReview` — confirmed present in the deployed bundle's exports). Nothing in the app needs changing for Rovo.
- The tenant genuinely has no Rovo: no Chat button in the top bar, Admin Agents page shows "No agents", /rovo and /rovo/chat 404, only Confluence's generic "Ask AI". Admin shows Rovo credits usage, but no Rovo Chat or agent picker anywhere.
- This is a KNOWN Codegeist-2026 issue: two Atlassian community threads from Nov 2026 (103668, 103783) report the identical symptom on free developer sites, including on a Premium trial. The accepted answer in both: **skip the dev site and test on a Forge demo site** — it ships enterprise editions of Jira, Confluence, JSM and Rovo; the agent then appears in Rovo Chat under "Change agent" by searching its name. Rovo is listed for Standard/Premium/Enterprise only, and dev/trial sites routinely lack the Chat surface even when credits are provisioned.
- Recommended next step (needs Farhan's go-ahead — it provisions a NEW site under his account): `forge site provision` (one demo site per developer, 90 days, free) + `forge deploy` + `forge install --demo-site` (both commands exist in CLI 15.1.0). The demo site is for TESTING only: the app stays deployed in Forge and the judges' installation link is unchanged. The demo site is what makes two things possible: (a) verifying the Rovo agent actually answers, and (b) recording the demo video showing Rovo — the video is required for Devpost and Rovo is half the pitch (Best Rovo Agents bonus shot).
- Fallback if no demo site: drop the Rovo bonus shot and lean on the Teamwork Graph bonus instead — but the Rovo agent code stays in the app (it costs nothing and judges install on their own Rovo-enabled sites).

### Still to do (browser / parent-agent steps)
- Browser re-test v2.2.0: open DLD-1 (panel renders, create a test decision through the form, confirm it saves), project page (Load sample decisions), Confluence macro page. Capture the browser console if the form still blanks.
- Ask Farhan about the demo site for Rovo testing + demo video.
- Record the demo video (<5 min) against the clean install; draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB). Video must be recorded before the Jira trial lapses ~2 Dec.

### Cost
- $0 spent. No Forge LLM used. No paid services. (Note: the Forge CLI global install does not persist between exec sessions; reinstall `@forge/cli@15.1.0` with `--ignore-scripts` each time. Headless flags that work: `FORGE_DISABLE_ANALYTICS=1 FORGE_NON_INTERACTIVE=true` plus `XDG_CONFIG_HOME=/tmp/forge-xdg`.)

## 2026-11-18 — Third fix round: record/detail navigation blanks the app (fix agent)

### Symptom (verified live in the browser, production v2.2.0)
- List views WORK: issue panel (DLD-1) renders, project page renders, "Load sample decisions" works — 3 sample decisions appear and persist after reload. Confluence macro renders with no error.
- The crash: clicking "Record a decision" (issue panel AND project page) blanks the entire app — only the "Decision Ledger" heading and the rest of Jira remain, no form, no error message. Clicking a sample decision row blanks the app the same way. Reloading restores the list. So ANY navigation away from the list view unmounts the app.
- No browser console error could be captured (DevTools would not open in that browser session).

### Diagnosis — root cause PROVEN headlessly: `TextField` does not exist in @forge/react 11.17.0
- The UI Kit 2 component is named **`Textfield`** (lowercase 'f'), not `TextField`. Direct proof, with the bridge stubbed so the package loads in plain Node:
  - `typeof require('@forge/react').TextField === 'undefined'`, while `Textfield === 'string'` (NativeUI components are string tags).
  - Every other component the app imports (Text, Button, Stack, Box, SectionMessage, DynamicTable, Lozenge, Modal*, Form, Link, Heading) is defined. `TextField` is the ONLY undefined import.
  - The type `TextFieldProps` DOES exist in the .d.ts — that is what misled the round-2 static check ("Form/TextField/Button/Stack all exist"). The component export is `Textfield`; the props type kept the old capital-F name.
- The deployed bundle confirms it: the react namespace sets `t.Textfield = "Textfield"` and has NO `t.TextField` assignment, while the app code calls `e.createElement(t.TextField, ...)` 9 times (8 in CreateDecisionForm, 1 in DecisionDetail's review form).
- Reproduced headlessly with a new jsdom click-simulation harness (`/tmp/harness/click-harness.js` — loads the REAL Forge-built bundles as file:// scripts with a fake `__bridge` that answers `invoke`/`getContext` and records `reconcile` trees + `onError`):
  - BEFORE the fix (fresh dev deploy v2.8.0 bundles): list mounts cleanly with 3 sample decisions, zero errors. Clicking "Record a decision" throws **Minified React error #130 — "Element type is invalid: expected a string ... but got: undefined"**; the reconciled tree goes EMPTY (treeIsBlank: true). Clicking a decision row throws the identical #130 and blanks the tree the same way. Exact match for the production symptom.
  - Why the list view survives: it never renders a `TextField`. Only the form and the detail modal do — which is exactly the two views that crash.
  - Why no error banner in production: the throw happens inside React's render, the NativeUI reconciler has no error boundary around the app root, so the whole app unmounts instead of showing an error.
  - Harness notes: bundle must load via a real `<script src="file://...">` — `window.eval` throws "Automatic publicPath is not supported in this browser". Clicks are simulated by calling the reconciled tree's `onClick` function reference directly (the same handler the host would invoke; it carries a `__id__` from `attachFunctionPropId`).

### Fix (minimal, 1 file)
- `src/frontend/components.jsx`: `TextField` → `Textfield` (import + all 9 usages). No prop changes needed — the props used (`name`, `label`, `isRequired`, `defaultValue`) all exist on `TextFieldProps`.
- No backend, manifest, scope, or dependency changes.

### Verification (fresh dev deploy v2.9.0 bundles, same jsdom harness)
- Issue panel "Record a decision": NO throw, no errors — the form renders ("Record decision" + "Cancel" buttons). Full submit flow: `createDecision` invoked with the correct payload (title, summary, decision, alternatives parsed from comma-separated, issueKeys parsed, decidedAt ISO) and the app returns to the list view.
- Issue panel row click: NO throw — the detail modal renders fully (title, summary, decision, alternatives, owner, dates, linked work, review form).
- Project page "Record a decision": NO throw, tree not blank.
- Macro row click: NO throw — the detail modal renders with the review form ("Record outcome review" button visible).
- `npm test` 21/21 pass; `forge lint` — No issues found.

### Redeploy
- `forge deploy -e production` ✔ **v2.3.0** (Runs-on-Atlassian eligible).
- `forge install list` confirms: production / farhan-dev.atlassian.net / Jira v2 **Up-to-date** AND Confluence v2 **Up-to-date**.
- `forge logs -e production` shows only pre-redeploy activity (e.g. the v2.2.0 samples-loaded event). Log verification needs the browser re-test.

### Still to do (browser / parent-agent steps)
- Browser re-test v2.3.0: open DLD-1, click "Record a decision", fill and submit the form, confirm the decision saves and appears; click a sample decision row, confirm the detail modal opens; project page + Confluence macro spot-check. No console error is expected this time.
- Ask Farhan about the demo site for Rovo testing + demo video (see Rovo verdict in the round-2 entry).
- Record the demo video (<5 min) against the clean install; draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB). Video must be recorded before the Jira trial lapses ~2 Dec.

### Cost
- $0 spent. No Forge LLM used. No paid services.

## 2026-11-18 — Fourth fix round: saving a new decision fails silently (fix agent)

### Symptom (verified live in the browser, production v2.3.0, ~14:53-14:57 WIB)
- The record form now opens and the detail view works (Textfield fix held).
- SAVE FAILS SILENTLY in both Jira surfaces (issue panel DLD-1 and project page): title "Use Kanban for the demo project" + a short rationale + owner "Farhan", "Record decision" clicked 4 times (once with date "2026-11-18", once with ISO "2026-11-18T07:54:00.000Z"), up to 20s waits. Every attempt: no confirmation, no error, form stays open with its values, panel still "No decisions recorded yet." Reload confirms nothing saved.
- Decision detail works; 3 sample decisions persist; Confluence macro renders with no error.
- Minor: the record form's fields show no visible labels (just empty input boxes).

### Diagnosis — what the production logs (didn't) say
- `forge logs -e production` (full window, 210 lines): the LAST entry is the v2.2.0 `samples-loaded` at 07:41:07Z. The 14:53-14:57 WIB (= 07:53-07:57Z) create attempts left NO trace at all: no `decision-created`, no ERROR, no `graph-sync-*`. Two failure modes fit that evidence, and both are real bugs in the code:
  1. **Client-side silent block.** The form's `label` prop alone does not render visibly in the live panel, so a tester cannot tell which box is the required "What was decided?" field. If that field is left empty, the platform's `isRequired` check blocks submit with only a small inline message — or, if the date is garbage, `new Date(x).toISOString()` throws RangeError inside `Form onSubmit` and vanishes without a trace. Either way: no invoke, no backend log, no banner — exactly the observed symptom.
  2. **Backend hang in the graph sync.** `createDecision` awaited `syncDecisionToGraph(decision)` BEFORE returning and BEFORE the `decision-created` log — and that is the ONLY awaited call `loadSamples` never makes (samples loaded fine at 07:41Z, proving kvs + dispatch work). The Teamwork Graph IS connected on this site, so every create calls `graph.setObjects`; if that call never settles in this tenant, the save hangs forever with no error anywhere. The code comment already said "a sync failure must never fail the user's save" — but a HANG still blocked it, because it was awaited.
- The jsdom harness's round-3 "submit works" claim only ever exercised the form logic against a FAKE bridge — it never proved the real backend accepts the save. Noted here so the next round doesn't over-trust it.

### Fix (backend + frontend, 4 files)
- `src/index.js`:
  - New `syncDecisionToGraphSafe()`: races the sync against a 10s timeout (`withTimeout` helper) and never throws — a timeout logs `graph-sync-timeout` and the save still succeeds. Used by `createDecision`, `updateDecision`, `recordReview`.
  - `createDecision` now logs every attempt: `create-decision` (title, hasDecisionText, issueKeys), `create-decision-rejected` (validation errors), `decision-saved` (before the sync), then `decision-created`. The next re-test will show in `forge logs` exactly where a save stops.
- `src/frontend/components.jsx`:
  - `CreateDecisionForm`: visible `<Text>` labels above EVERY field (in addition to the `label` prop), with "(required)" marked on Title and "What was decided?".
  - Client-side validation in `onSubmit` via a new `onError` prop (wired to the page error banner): missing title/decision and invalid dates now produce a clear banner message instead of a silent block. `isRequired` removed from the Textfields (replaced by this explicit validation). Date parsing is defensive — no more RangeError throw.
  - New exported `invokeWithTimeout(promise, ms = 20000)`: a hung backend call now surfaces "Saving timed out …" in the banner instead of leaving the form stuck.
- `src/frontend/issue-panel.jsx`, `src/frontend/project-page.jsx`: `handleCreate` uses `invokeWithTimeout(invoke('createDecision', fields), 20000)`; `CreateDecisionForm` gets `onError={setError}`.

### Verification (fresh dev deploy v2.10.0 bundles, jsdom harness — now persisted at `harness/click-harness.js` + `harness/backend-check.js`, jsdom installed in `harness/node_modules`)
- Backend bundle (real `index.cjs`): loads cleanly; exports intact. Invalid payload (empty decision) → returns `{error: "The decision itself is required."}` AND logs `create-decision-rejected`. Valid payload → gets past validation into `saveDecision` (throws only the expected missing-runtime `global.__forge_fetch__ is not a function` in plain Node — proves dispatch + validation). Unknown key → registry intact.
- Frontend issue panel, valid submit: labels visible (`Title (required)`, `What was decided? (required)` in the tree), `createDecision` invoked with the correct payload (title/summary/decision, alternatives + issueKeys parsed to arrays, decidedAt ISO), returns to list view, no errors.
- Frontend, empty decision: `createDecision` NOT invoked; error text "The decision itself is required — fill in "What was decided?"." renders in the tree (banner visible); form stays open for correction.
- Frontend, invalid date ("not-a-date"): `createDecision` NOT invoked; "Decided date must be a valid date, e.g. 2026-11-18." shown; no throw.
- `npm test` 21/21 pass; `forge lint` — No issues found.
- Note: the sync-timeout path itself is verified by code inspection only (no Forge runtime headlessly); its guarantee is structural — the save + `decision-saved` log now happen before the sync is awaited, and the race bounds the wait at 10s.
- Sandbox quirk re-hit: the global Forge CLI install does not persist between exec sessions (`forge: command not found`) — reinstalled `@forge/cli@15.1.0` with `--ignore-scripts`. `/tmp/forge-dist-*`, `/tmp/forge-native-ui-*` and `/tmp/harness` are wiped between exec sessions — the harness now lives in the workspace (`harness/`) so it survives; bundle-dependent checks must run in the SAME exec as the deploy that builds them.

### Redeploy
- `forge deploy -e production` ✔ **v2.4.0** (Runs-on-Atlassian eligible).
- `forge install list` confirms: production / farhan-dev.atlassian.net / Jira v2 **Up-to-date** AND Confluence v2 **Up-to-date**.

### Still to do (browser / parent-agent steps)
- Browser re-test v2.4.0: open DLD-1, click "Record a decision", fill ALL fields including "What was decided?" (labels are now visible), submit, confirm the decision saves and appears in the panel. Then check `forge logs -e production` for the new `create-decision` / `decision-saved` / `decision-created` entries — if the save still hangs, the logs will now show whether it stopped at validation, at save, or at the graph sync (look for `graph-sync-timeout`).
- Ask Farhan about the demo site for Rovo testing + demo video (see Rovo verdict in the round-2 entry).
- Record the demo video (<5 min) against the clean install; draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB). Video must be recorded before the Jira trial lapses ~2 Dec.

### Cost
- $0 spent. No Forge LLM used. No paid services.

## Round 5 — save STILL fails silently in production v2.4.0 (2026-11-18 ~15:10 WIB)

- RE-TEST v2.4.0 (browser, ~15:06–15:10 WIB): labels ARE fixed and live on every field. BUT saving STILL fails silently in BOTH Jira surfaces: all fields filled (title "Use Kanban for the demo project", owner "Farhan", date "2026-11-18"), "Record decision" clicked 3 times, 60s wait — no spinner, no success, no error, form stays open with values, reload confirms nothing saved. Empty required fields ALSO show no validation error — the round-4 validation/timeout/error behavior is not live either, even though the labels are. Detail view works, 3 sample decisions persist, Confluence macro fine.

### Diagnosis — the production logs prove the invoke never fired
- `forge logs -e production` (full window): LAST entry is still the v2.2.0 `samples-loaded` at 07:41:07Z (14:41 WIB). The 15:06–15:10 WIB (= 08:06–08:10Z) save attempts left ZERO trace: `create-decision` / `decision-saved` / `decision-created` count = 0. The invoke never reached the backend — the frontend submit handler never ran. The round-4 backend fixes (graph-sync timeout, step logging) were therefore never even exercised live.
- The labels being live proves the round-4 frontend bundle IS deployed — so this is not a stale-bundle problem. The failure is in the submit wiring itself.

### Root cause — the legacy <Form onSubmit> pattern never fires on @forge/react 11
- Installed `@forge/react` is **11.17.0** = UI Kit latest (v10+ API). In v10+, Atlassian removed the old Form behavior where a raw `onSubmit` receives collected formData from named fields: the upgrade guide states "The `submitButtonAppearance`, `submitButtonText` and `actionButtons` props have been removed. A `Button` component with the `type=\"submit\"` prop must be used within your `Form` component" and "The `Form` component should now be used with the useForm hook for state management" — i.e. fields registered via `register()` and `onSubmit` wrapped in `handleSubmit()`.
- Our code used the legacy pattern in both forms (`src/frontend/components.jsx`, the only two `<Form>`s in the app): raw `onSubmit={async (formData) => ...}`, plain `name` props, **no useForm, no register, no FormFooter**. The native renderer therefore never invoked our onSubmit when the submit button was clicked: no validation error, no invoke, no log — exactly the live symptom in v2.3.0 and v2.4.0. (The installed `.d.ts` still lists legacy `FormProps` with `submitButtonText`, which is how the legacy pattern got written; the Button docs do list `type="submit"`, so the button itself was legal — the missing piece was useForm.)
- Why the harness kept passing: rounds 3–4 called `form.props.onSubmit(payload)` DIRECTLY, bypassing the native renderer entirely. It validated handler logic, never the live submit path. That gap is what rounds 3→4→5 kept re-discovering.

### Fix — drop <Form> entirely; controlled state + Button onClick (1 file)
- `src/frontend/components.jsx` (only file changed; no backend/manifest/scope changes):
  - `CreateDecisionForm`: every field is now controlled React state (`Textfield value` + `onChange`, both supported per `TextInputProps`), and "Record decision" is a plain `Button` with `onClick={submit}` — the same mechanism every other working button in this app already uses live ("Record a decision", "Load sample decisions", table row buttons). Validation + defensive date parsing are unchanged from round 4, now inside the click handler so a failure always surfaces through `onError`. `Form` import removed.
  - `DecisionDetail` review form: same treatment — the outcome field is controlled state and "Record outcome review" submits via `onClick` (it had the identical dead `<Form onSubmit>` + `type="submit"` pattern).
- `harness/click-harness.js`: submit modes now simulate the REAL user path — type into each Textfield via its `onChange` prop, then click the submit button's `onClick` — instead of invoking `onSubmit` directly. Also asserts `hasFormNode: false` and records the typed `value` props after re-render.
- Deliberately NOT used: the documented `useForm` + `register` + `handleSubmit` + `FormFooter` pattern — it is the other correct fix, but the harness cannot simulate the native renderer's form-submission hop, so it would re-introduce the same unverifiable gap. The onClick path is verifiable end-to-end headlessly and depends only on Button/Textfield behavior already proven live.

### Verification — against the PRODUCTION v2.5.0 bundles (not dev)
- `npm test` 21/21 pass; `forge lint` — No issues found.
- `forge deploy -e production` ✔ **v2.5.0** (Runs-on-Atlassian eligible). `forge install list`: Jira AND Confluence, v2, **Up-to-date**.
- Structural check on the real production bundle (`/tmp/forge-native-ui-3066-ZDrjXkRfEZ0L/issue-panel.js`): zero `type:"submit"` occurrences; harness reports `hasFormNode: false`.
- Harness on the PRODUCTION bundles (real path: type via onChange → click submit onClick):
  - issue-panel valid submit: typed values all land in state; `createDecision` invoked with the correct payload (title/summary/decision, alternatives + issueKeys as arrays, decidedAt ISO `2026-11-01T00:00:00.000Z`); returns to list view; no errors.
  - issue-panel empty decision: `createDecision` NOT invoked; "The decision itself is required — fill in “What was decided?”." shown in the tree; form stays open.
  - issue-panel bad date ("not-a-date"): NOT invoked; "Decided date must be a valid date, e.g. 2026-11-18." shown; form stays open.
  - issue-panel record click: form renders with all labels, no blank, no errors. Row click: detail modal renders fully.
  - project-page valid submit: same as issue panel — `createDecision` invoked, back to list.
  - macro: renders the decision list, no errors (it has no record button, so the harness "button not found" there is expected).
- Residual risk, stated plainly: the harness still uses a fake `__bridge`, so it proves the React-side wiring on the real production bundle, not the native renderer's delivery of real keystrokes/clicks. What closes the gap this time is that the only platform behavior the fix depends on is Button `onClick` + Textfield `onChange` — both core, documented behaviors, and `onClick` is already proven live by every other button in the app. And if `onChange` somehow did not fire live, the failure would now be VISIBLE (the click handler runs regardless and shows "Title is required." in the banner) instead of silent.

### Still to do (browser / parent-agent steps)
- Browser re-test v2.5.0: open DLD-1, click "Record a decision", fill ALL fields, submit, confirm the decision saves and appears in the panel; then check `forge logs -e production` — this time a save MUST leave `create-decision` / `decision-saved` / `decision-created` entries. Also test the detail-view "Record outcome review" button.
- Ask Farhan about the demo site for Rovo testing + demo video (see Rovo verdict in the round-2 entry).
- Record the demo video (<5 min) against the clean install; draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB). Video must be recorded before the Jira trial lapses ~2 Dec.

### Cost
- $0 spent. No Forge LLM used. No paid services.


## Round 6 — typing shows "[object Object]" and saving STILL does nothing in production v2.5.0 (2026-11-18 ~15:18–15:22 WIB)

- RE-TEST v2.5.0 (browser, ~15:18–15:22 WIB): NEW BUG — typing into ANY form field (title, summary, decision, alternatives) shows the literal text "[object Object]" instead of the typed text (normal fill, key-by-key typing, and paste all produced it; keyboard input itself works — control test typed "XY" correctly into Jira's native search box). SAVE STILL DOES NOTHING: "Record decision" clicked twice — no save, no success, no error, panel still "No decisions recorded yet." No garbage record was created; DLD-1 left clean. "Record outcome review" with an empty outcome closed the dialog; with real text it could not be tested because of the same input bug. 3 sample decisions persist; Confluence macro renders fine.

### Diagnosis — the production logs prove the invoke never fired, again
- `forge logs -e production`: only TWO entries in the window — `samples-loaded` 07:41:07Z (14:41 WIB, the earlier re-test) and `decision-reviewed` 08:21:52Z (15:21:52 WIB — the empty-outcome review click DID reach the backend; the re-tester's "recorded nothing" was because the outcome was empty so nothing visible changed — the review itself worked). **Zero `create-decision` entries for the 15:18–15:22 WIB save attempts.** The invoke never fired.

### Root cause — Textfield.onChange passes an EVENT, not a string (read from the installed package, not assumed)
- Installed `@forge/react` 11.17.0's `TextfieldProps.onChange` comes from `@atlaskit/forge-react-types` (`src/components/__generated__/types.codegen.ts`):
  - `onChange?: (event: InputEvent) => void;`
  - `InputEvent = SerialisableEvent`, with `target: { value?: any; checked?: boolean; name?: string; id?: string; tagName?: string; type?: string; ... }`.
- Round 5 wrote `onChange={setTitle}` etc. (9 Textfields: 8 in CreateDecisionForm, 1 in DecisionDetail). The state setter received the WHOLE event object, so every field rendered "[object Object]", and `title.trim()` inside `submit` threw `TypeError: title.trim is not a function` inside the async handler — an unhandled rejected promise, so no banner, no invoke, no log. Exactly the live symptom.
- Why round 5's "residual risk" note came true: it said "if `onChange` somehow did not fire live, the failure would now be VISIBLE (the click handler runs regardless and shows 'Title is required.')". The missed third case was that onChange DOES fire — with an event object, not a string — so the title was a truthy object, validation passed, and the throw happened AFTER validation, before any invoke. And the round-5 harness called `onChange(value)` with a PLAIN STRING — the same simulation gap as rounds 3–4, for the third time.
- Button `onClick` checked the same way (ButtonProps codegen picks `onClick` from the platform Button): it receives a click event the handlers ignore, and all Buttons use `() => ...` wrappers or a no-arg handler — no bug there.
- Backend safety net: `validateDecision` already rejects non-string titles/decisions (`isNonEmptyString` = `typeof v === 'string' && v.trim().length > 0`), so an object payload could never have been stored by createDecision. The one hole was `recordReview`, which did `String(payload.outcome)` — an object outcome would have been stored as the literal string "[object Object]".

### Fix (frontend 1 file + backend 1 line + harness)
- `src/frontend/components.jsx`:
  - New exported `fieldValue(e)`: returns the string as-is if given a string, else `e.target.value` if it is a string, else `''`. All 9 `onChange={setX}` are now `onChange={(e) => setX(fieldValue(e))}`.
  - `submit` is now wrapped in try/catch — ANY throw inside the async handler funnels through `fail()` into the error banner instead of vanishing as an unhandled rejection. (The throw happened before `onCreated` was ever called, which is why `handleCreate`'s own try/catch in issue-panel.jsx/project-page.jsx never saw it.)
- `src/index.js`: `recordReview` now only accepts a string outcome (`typeof payload?.outcome === 'string' ? payload.outcome : existing.outcome`) — a non-string can never be stored as "[object Object]".
- `harness/click-harness.js`:
  - New `makeInputEvent(value, name)` building a REAL SerialisableEvent (`{ bubbles, cancelable, defaultPrevented, eventPhase, isTrusted, target: { value, name, id, tagName: 'INPUT', type: 'text', selectionStart/End }, timeStamp, type: 'change' }`).
  - Typing is now KEY BY KEY with real events, re-finding the Textfield node before every keystroke (each reconcile replaces the tree).
  - New `typedValuesMatch` assertion (typed `value` props must equal the typed strings exactly) and a new `review` mode (click a decision row, type an outcome via real events, click "Record outcome review", assert recordReview invoked with the STRING outcome).
  - The harness now FAILS LOUDLY (exit 3) when typed values don't match or a valid submit/review doesn't reach the backend — a silent pass here is what let this bug ship.
  - No unit test for `fieldValue`: plain node cannot import `.jsx` (`Unknown file extension ".jsx"`), and the existing suite only covers pure `.js` modules. The jsdom harness on the real production bundle is the authoritative verification for this.

### Verification — against the PRODUCTION v2.6.0 bundles (not dev)
- `npm test` 21/21 pass; `forge lint` — No issues found.
- `forge deploy -e production` ✔ **v2.6.0** (Runs-on-Atlassian eligible). `forge install list`: Jira AND Confluence, v2, **Up-to-date**.
- Harness on the real production bundles (all exit 0):
  - issue-panel `record`: mounts, form opens, no blank, no throw.
  - issue-panel `submit`: `typedMatch=True`, `createDecision` invoked with title "Use Kanban for the demo project", back to list, no error banner.
  - issue-panel `submit-invalid`: `typedMatch=True`, create NOT invoked, "The decision itself is required — fill in “What was decided?”." shown.
  - issue-panel `submit-bad-date`: `typedMatch=True`, create NOT invoked, "must be a valid date, e.g. 2026-11-18." shown.
  - issue-panel `row`: detail modal renders, no blank.
  - issue-panel `review`: `reviewTypedMatch=True`, `recordReview` invoked with outcome "Shipped to prod; adoption up 20% in week one." (string), modal closes.
  - project-page `submit`: same as issue panel — typed values land, create invoked, back to list.
  - macro `row` + `review`: both pass (detail modal + review invoke with string outcome).
- Harness-run note: my first verification attempt hung — not the harness, but my own inline python summarizer (`i=j` instead of `i+=j` when re-parsing concatenated JSON objects, an infinite loop at 98% CPU). Killed it and re-ran with output to files + a fixed parser. The node harness itself finished in seconds each run.
- Structural check on the production bundle: `fieldValue` identifier is minified away (expected); `.target.value` occurs in the bundle. The harness results above are the real verification.
- `forge logs -e production` still shows only pre-redeploy activity — no live save attempts since v2.6.0. The browser re-test is the step that must now produce `create-decision` / `decision-saved` / `decision-created` entries.

### Still to do (browser / parent-agent steps)
- Browser re-test v2.6.0: open DLD-1, click "Record a decision", type into the fields (they must show the TYPED TEXT, not "[object Object]"), submit, confirm the decision saves and appears in the panel. Then check `forge logs -e production` for the new `create-decision` / `decision-saved` / `decision-created` entries. Also test "Record outcome review" with real text.
- Ask Farhan about the demo site for Rovo testing + demo video (see Rovo verdict in the round-2 entry).
- Record the demo video (<5 min) against the clean install; draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB). Video must be recorded before the Jira trial lapses ~2 Dec.

### Cost
- $0 spent. No Forge LLM used. No paid services.

---

## Demo site for Rovo testing — provisioned 2026-11-18 (~16:20 WIB)

Farhan approved the demo site 2026-11-18 ~16:15 WIB ("Gas aja").

### Provisioning
- `forge site provision` (CLI 15.1.0, no options — site name is auto-assigned). The CLI watch timed out after ~3 min ("Provisioning timed out. You can close this window — the job will continue in the background."), but provisioning continued on Atlassian's side and completed.
- **Demo site URL: https://one-atlas-onwu.atlassian.net** (auto-assigned name `one-atlas-onwu`; no choices were offered or made). 90 days, free, enterprise Jira/Confluence/JSM/Rovo.
- Reachability check: `https://one-atlas-onwu.atlassian.net/` → HTTP 202; `/jira` → HTTP 302 (login redirect). Site exists and responds.
- Note: there is no `forge site list` / `forge site status` command — the only way to confirm readiness was to attempt the install, which succeeded.

### Install (production v2.6.0 — no fresh deploy needed)
- The app was already deployed to production v2.6.0, and `forge install` pulls the latest production deployment, so no redeploy was run.
- `forge install --demo-site --product Jira -e production --non-interactive --confirm-scopes` ✔ Install in Jira complete. (Note: `--non-interactive` requires `--product` as well as `--demo-site`.)
- `forge install -p Confluence -s one-atlas-onwu.atlassian.net -e production --non-interactive --confirm-scopes` ✔ Install in Confluence complete.
- `forge install list --json` confirms all four installs Up-to-date, major version 2 (Latest):
  - one-atlas-onwu.atlassian.net — Jira — Up-to-date
  - one-atlas-onwu.atlassian.net — Confluence — Up-to-date
  - farhan-dev.atlassian.net — Jira — Up-to-date (unchanged)
  - farhan-dev.atlassian.net — Confluence — Up-to-date (unchanged)

### Rovo agent status — NOT verifiable from the CLI
- The manifest `rovo:agent` declaration is correct (key `decision-ledger-agent`, name "Decision Ledger", prompt `prompts/prompt.md`, 3 conversation starters, actions find-decisions / why-decision / decisions-due-review) and is in the deployed bundle.
- `forge assistant` is only the CLI's error-analysis AI (Rovo/Gemini) — it cannot list or verify Rovo agents on a site. There is no CLI command to check agent registration.
- **Browser test still needed:** sign in to https://one-atlas-onwu.atlassian.net as farhanstar89@gmail.com, open Rovo Chat, use "Change agent" and look for "Decision Ledger". Then ask it e.g. "Why did we decide to use Postgres?" (conversation starter) and confirm it answers with citations. Also verify the Jira panel / project page / Confluence macro work on the demo site (a test project + issue will need creating there — the demo site starts empty).

### Constraints honored
- Demo site is for TESTING ONLY. Distribution settings and the judges' installation link (INSTALL-LINK.md) were not touched. Main site farhan-dev.atlassian.net unchanged.
- $0 spent. No Forge LLM used. No payment details entered.

### Still to do (browser / parent-agent steps)
- Browser test on the demo site: Rovo Chat → "Change agent" → "Decision Ledger" agent → ask a question; confirm it answers. Also create a test project/issue on the demo site and verify record/detail/review work there.
- Record the demo video (<5 min) — the demo site is the place to show Rovo, since the main site has none. Video must be recorded before the Jira trial lapses ~2 Dec (the demo site itself lasts 90 days, so it is not the constraint).
- Draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB).

## Round 7 — demo-video screenshots expose two real gaps (fix agent, 2026-11-19 ~11:37–12:00 WIB)

### What the screenshot session found (browser, demo site, 2026-11-19 11:13–11:37 WIB)
- Shots 1–3 GOOD: installed v2.6.0, DLD-1 panel with the Kanban decision, project ledger with 1 decision.
- Shot 4 BLOCKED: Confluence page "Decision Ledger" (MSD space, page 3375105) created with the macro, but the macro shows "No decisions are recorded for this page yet" — no decision can be linked to a page.
- Shot 5 BLOCKED: Rovo Chat (green-icon agent) asked "Why did we decide to use Kanban?" twice — both times "could not find any decisions about using Kanban / no decision recorded for DLD-1", no citation.
- Shot 6 BLOCKED: Rovo Search finds DLD-1 but no decision record — generic Kanban AI Overview only.
- Setup fixes applied by the browser (approved): Teamwork Graph connector connected (was NOT CONNECTED, now CONNECTED); "Decision Ledger" added to DLD project navigation; Confluence page created. No decision data created/edited/deleted — ledger still exactly 1 decision.

### Diagnosis — from `forge logs -e production` (15 lines in the window, 04:18–04:27Z)
- `find-decisions`: 14 calls, ALL `hits: 0` — for "Kanban", "DLD-1", "Decision Ledger Demo", "DLD" (queries that must match) as well as "methodology"/"process" (correctly 0). No `why-decision` calls at all (the agent never got a hit to explain).
- `graph-connection-backfilled` (04:25:49Z): `pushed: 0, failed: 1, total: 1` — the backfill FOUND the decision in KVS but `graph.setObjects` rejected it.
- `searchDecisions` verified headlessly against the real decision: "Kanban" → 1 hit, "DLD-1" → 1 hit. So the live 0-hits mean the Rovo action ran against an EMPTY ledger in its context — not a search bug. The backfill (same site/env, minutes later) found total:1, so the two calls ran against different KVS scopes: the Rovo session was almost certainly on the wrong site (main site farhan-dev, whose ledger state is unknown) rather than the demo site. The demo-site agent worked on 2026-11-18 16:26 WIB, so this is a test-site question, not a code bug — but it was undiagnosable from the logs, because find-decisions logged only hits, not the ledger size.
- Graph rejection root cause — PROVEN from the installed SDK: `decisionToDocument` used `category: 'text'`, which is NOT a member of the SDK's `DocumentCategory` enum (`@forge/teamwork-graph` DocumentCategory = FOLDER | DOCUMENT | PRESENTATION | SPREADSHEET | IMAGE | AUDIO | VIDEO | PDF | SHORTCUT | CODE | ARCHIVE | FORM | WEB_PAGE | PAGE | BLOGPOST | OTHER). The platform rejected every setObjects call, so no decision document was ever ingested — that is why Rovo Search (Shot 6) finds nothing. The tutorial's own examples use lowercase categories ('image', 'folder') for Drive files, which is what misled the original mapping; the SDK type is authoritative and its tests use 'DOCUMENT' with mimeType 'text/plain'.
- Macro gap root cause: `newDecision` accepts `confluencePageId` and `decisionsForPage` matches on it, but the create form had NO field for it — the backend supported a page link the UI never set. The macro's empty-state text ("Record one from the Decision Ledger panel on a Jira work item and link this page to it") promised a link step that did not exist. Recording a second decision would NOT have fixed Shot 4 (it would also have confluencePageId null) — only duplicated the ledger.

### Fix (v2.7.0)
- `src/decisions.js`: new `extractConfluencePageId()` (bare id, `/wiki/spaces/<key>/pages/<id>/<title>` URL, `/wiki/pages/<id>` URL; '' otherwise) + `validateDecision` rejects a non-numeric confluencePageId.
- `src/graph-sync.js`: `category: 'text'` → `'DOCUMENT'` (the setObjects rejection fix).
- `src/index.js`: `find-decisions` / `why-decision` logs now include `total: all.length` (ledger size, so a future 0-hit answer is diagnosable); the backfill now logs `graph-backfill-rejected` with the platform's `res.error` instead of counting the failure silently.
- `src/frontend/components.jsx`: `CreateDecisionForm` gains a "Confluence page (optional — page ID or link)" field (parsed via `extractConfluencePageId`, included in the create payload only when set); `DecisionDetail` gains a linked-page display + a "Link Confluence page" section (Textfield + "Link page" button → `onAction('linkPage', ...)`; `defaultPageId` prop pre-fills it, `onError` prop surfaces parse errors).
- `src/frontend/issue-panel.jsx`, `project-page.jsx`, `macro.jsx`: `handleAction` gains the `linkPage` kind → `updateDecision` with patch `{ confluencePageId }` (which also re-syncs the decision to the graph — a fresh sync attempt now that the connector is connected and the category is fixed). Macro passes `defaultPageId={pageId}` so linking there is one click. All three pass `onError={setError}` to DecisionDetail.
- Tests: 24/24 pass (was 21; + extractConfluencePageId cases, confluencePageId validation, newDecision stores the id). Graph-sync test category assertion updated to 'DOCUMENT'.
- Harness: valid-submit flow now types `confluencePage: '3375105'` so the field is exercised end to end.

### Verification — against the PRODUCTION v2.7.0 bundles (not dev)
- `npm test` 24/24 pass; `forge lint` — No issues found; `npm run validate` — MANIFEST OK.
- `forge deploy -e production` ✔ **v2.7.0** (Runs-on-Atlassian eligible). `forge install list`: Jira AND Confluence on BOTH sites (farhan-dev + one-atlas-onwu), **Up-to-date**.
- Harness on the real production bundles (all exit 0):
  - issue-panel `record`: mounts, no errors; form renders with the new "Confluence page (optional — page ID or link, e.g. 3375105)" field.
  - issue-panel `submit`: valid submit invokes `createDecision` with `confluencePageId: "3375105"` in the payload; back to list, no errors.
  - issue-panel `submit-invalid` / `submit-bad-date`: createDecision NOT invoked, correct error text — validation intact.
  - issue-panel `row` + macro `row`: detail modal renders (link section present; all three bundles contain the "Link Confluence page" UI).
  - issue-panel `review`: review flow still works.
- What is NOT yet verified live (needs the browser): (1) link the existing Kanban decision to page 3375105 from the DLD-1 panel (open the decision → paste 3375105 → "Link page") — then the macro on that page must list it (Shot 4); that update also triggers a graph sync, so check `forge logs` for `decision-updated` with `synced: 1` (proves setObjects now accepts the document) — if it still rejects, the log now carries the platform's error. (2) Rovo Chat EXPLICITLY on the demo site (one-atlas-onwu.atlassian.net, green-icon agent) asking "Why did we decide to use Kanban?" — must answer with a DLD-1 citation (Shot 5); check the `find-decisions` log for `total: 1`. (3) Rovo Search for the decision title — must find the decision document (Shot 6); allow time for graph indexing after the first successful sync. Then re-capture Shots 4–6 and assemble the video.

### Cost
- $0 spent. No Forge LLM used. No paid services.

---

## Round 8 — macro still empty, Rovo Search still empty, panel flaky (fix agent, 2026-11-19 ~12:03–12:20 WIB)

### What the re-test found (browser, demo site, 2026-11-19 11:51 AM–12:02 PM WIB)
- Step 1 DONE: link saves and persists — DLD-1 decision dialog shows "Confluence page: 3375105" (verified twice, 11:52 AM and 12:00 PM). Ledger still exactly 1 decision.
- Shot 4 STILL BLOCKED: macro on page 3375105 shows "No decisions are recorded for this page yet", checked 4 times (11:52, 11:53, 11:55, 11:59 AM), including once while Jira simultaneously showed the decision with the link.
- Shot 5 GOOD on re-ask: Rovo Chat (green-icon agent, demo site) first answered "couldn't find any decisions" (11:56 AM), then on re-ask (12:01 PM) answered correctly with a DLD-1 citation AND the Confluence page link.
- Shot 6 STILL BLOCKED: Rovo Search finds DLD-1 + the Confluence page, but no standalone decision record (checked 11:58 AM and 12:01 PM).
- Panel flakiness: Jira panel showed "No decisions recorded yet." on two loads (11:54 AM), then showed the decision again.

### Diagnosis — from `forge logs -e production` (log pipeline lags ~15 min; entries below appeared only after 05:07Z)
- **Graph sync — root cause PROVEN, new rejection.** `decision-updated` at 04:51:47Z (the 11:52 link) reports `synced: 0`, and the preceding `graph-sync-rejected` carries the platform's error: `TwgAssociations` instantiation failed for JSON property `lastUpdatedAt` — "missing (therefore NULL) value for creator parameter lastUpdatedAt which is a non-nullable type". The Round 7 category fix ('text' → 'DOCUMENT') got past the category check, but `decisionToDocument` never set `associations.lastUpdatedAt`. The SDK types confirm it: `Associations = { updateSequenceNumber?, lastUpdatedAt: string (REQUIRED), set: AssociationObject[] }` (`@forge/teamwork-graph/out/types/objects/common.d.ts`). The top-level `lastUpdatedAt` was present; only the nested one was missing. So NO decision document has ever been ingested — that is why Rovo Search (Shot 6) finds nothing.
- **Rovo first ask — root cause PROVEN, wrong site.** `find-decisions` at 04:55:59Z (11:56 AM) logs `hits: 0, total: 0` — the ledger was EMPTY in that action's context. `why-decision` at 05:01:20Z (12:01 PM, the re-ask) logs `total: 1, id: 05e72f4c-e25c-40c7-b083-36eb34bc4b8e` — the demo-site ledger with the Kanban decision. The first ask ran on the main site (farhan-dev, empty ledger), the re-ask on the demo site. NOT a search bug, NOT panel flakiness. The Round 7 `total` logging made this diagnosable. Rovo Chat itself works (Shot 5 good).
- **Macro (Shot 4) — root cause PROVEN, platform limitation (KVS partitioning).** Forge KVS is partitioned by Atlassian product. Atlassian's KVS docs ("Partitioning"): "Data stored by your Forge app for one Atlassian app is not accessible from other Atlassian apps. For example, data stored in Jira is not accessible from Confluence or vice versa." And: "Forge's hosted storage lets you store data partitioned by Atlassian product and site." `forge install list --json` confirms the demo site has TWO separate installations (Jira `c704b4e2-…`, Confluence `6970e59c-…`). The decision lives in the Jira partition; the macro (Confluence install) reads the Confluence partition, which is empty — so `listForPage` returns [] no matter what pageId is sent, and no pageId tweak can fix it. The link itself works (confluencePageId persists in the Jira partition, proven by the 12:01 Rovo citation naming the page). The fix requires a cross-product store: either a Teamwork Graph-backed macro read (needs a persisted Cypher query registered via the Query Builder + the `read:graph:document:external` scope — both manual steps, no verified document-search curated query exists in twg.js) or entity properties via product REST APIs (needs new write scopes → major version bump + admin re-consent). NEITHER is achievable cleanly in this headless round. The macro, as architected (KVS-backed), cannot show Jira decisions. This is the honest status; see "Still to do" for the path forward.
- **Panel flakiness (11:54 AM, two empty loads) — plausible code cause fixed, residual uncertainty.** The panel (and macro) fire `refresh()` twice: once with an empty key (useProductContext arrives asynchronously) and again with the real key, with NO guard against the empty-key response arriving last and overwriting the good list with []. That race is real in the code and matches "intermittently empty". It is ALSO possible those two loads were on the main site (empty ledger, proven by the 11:56 `total: 0`). The two causes cannot be distinguished retroactively (v2.7.0 did not log listForIssue). The race is fixed below; the new `list-for-issue` log makes any future occurrence diagnosable.

### Fix (v2.8.0)
- `src/graph-sync.js`: `decisionToDocument` now sets `associations.lastUpdatedAt` (the decision's `updatedAt`, falling back through `createdAt` to now) and the top-level `lastUpdatedAt` uses the same fallback. The document content text now also names the linked Confluence page (`Confluence page: <siteUrl>/wiki/pages/<id>`) when one is linked, so the graph record is findable by page. Header comment documents both the Round 7 category fix and this Round 8 rejection.
- `src/index.js`: `listForPage` now logs `list-for-page` `{ pageId, total, storedPageIds, matched }` and `listForIssue` logs `list-for-issue` `{ issueKey, total, matched }` — so the next browser test proves the partition (macro: total:0) vs. a page-id mismatch (total:1, matched:0) directly from the logs.
- `src/frontend/issue-panel.jsx`, `src/frontend/macro.jsx`: `refresh()` now skips the list invoke when the key/pageId is empty (context not arrived yet; the effect re-runs when it does) and ignores a response whose key no longer matches the latest (`latestKeyRef` / `latestPageRef` guard), so a stale empty-key response can never blank the list. `useRef` import added to both.
- No manifest/scope changes (still 12 scopes) — no major version bump, no admin re-consent needed.
- Tests: 28/28 pass (was 24; + associations.lastUpdatedAt present + equals updatedAt, fallback to createdAt, content carries the Confluence page link when linked, no Confluence line when unlinked).

### Verification — against the PRODUCTION v2.8.0 bundles (not dev)
- `npm test` 28/28 pass; `forge lint` — No issues found; `npm run validate` — MANIFEST OK.
- `forge deploy -e production` ✔ **v2.8.0** (Runs-on-Atlassian eligible). `forge install list`: Jira AND Confluence on BOTH sites (farhan-dev + one-atlas-onwu), **Up-to-date**.
- Harness on the real production bundles (all exit 0):
  - issue-panel `record` / `submit` / `row` / `review`: all pass. `submit` invokes `createDecision` with `confluencePageId: "3375105"` in the payload, `typedValuesMatch: true`.
  - macro `row` / `review`: both pass; `listForPage` invoked (the empty-key guard does not block the list call — the harness context provides the page id).
  - project-page `submit`: passes, `createDecision` invoked, `typedValuesMatch: true`.
- What is NOT yet verified live (needs the browser): (1) the graph sync — trigger ANY decision update after v2.8.0 (cleanest: re-link the same page 3375105 from DLD-1, which changes nothing but runs updateDecision → sync) and check `forge logs` for `decision-updated` with `synced: 1` and NO `graph-sync-rejected`. That is the proof setObjects now accepts the document. Only then will Rovo Search (Shot 6) have a document to find — allow time for graph indexing after the first successful sync, then re-check. (2) Reload the Confluence macro page and check `forge logs` for `list-for-page` — it will show `total: 0` (Confluence partition, proving the partition gap) or `total: 1` (a page-id issue). (3) Reload DLD-1 and check `list-for-issue` shows `total: 1, matched: 1` consistently (panel flakiness check). Then re-capture Shots 4–6 and assemble the video. Shot 5 (Rovo Chat) is already good (screenshot i46, 12:01 PM).

### Still to do (browser / parent-agent steps)
- Trigger a decision update (re-link page 3375105) → confirm `decision-updated synced: 1` in forge logs → wait for graph indexing → re-check Rovo Search (Shot 6) and re-capture.
- Reload the Confluence macro page → confirm `list-for-page` log (partition proof) → decide the macro's architectural path: (a) Teamwork Graph-backed macro read — needs a persisted Cypher query registered in the Query Builder + `read:graph:document:external` scope (major version bump + admin re-consent), no verified document-search curated query exists yet; or (b) Confluence/Jira entity properties as the shared store — needs new write scopes (major bump + re-consent); or (c) accept the macro as Confluence-native (it can only show decisions recorded in Confluence) and adjust the video's Shot 4 / the pitch accordingly. Until one of these lands, the macro CANNOT show the Jira Kanban decision — do not re-capture Shot 4 expecting it to appear.
- Record the demo video (<5 min) — Shot 5 is good; Shots 4 and 6 depend on the steps above. Video must be recorded before the Jira trial lapses ~2 Dec (demo site lasts 90 days).
- Draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB).

### Cost
- $0 spent. No Forge LLM used. No paid services. No new scopes.

---

## Round 9 — macro fix: TWG read ruled out, entity-properties store implemented (fix agent, 2026-11-19 ~12:22–13:00 WIB)

### What the re-test found (browser task 99dcd6ca, demo site, 2026-11-19 ~12:17–12:20 WIB)
- **Graph sync PROVEN working.** After re-linking page 3375105 (v2.8.0), Rovo Search returns the decision document as the TOP result ("Decision: Use Kanban for the demo project", Document, "Updated 3 minutes ago", with the rationale snippet). Shot 6 GOOD.
- **Panel CONSISTENT** across reloads (flakiness fixed). **Rovo Chat** answers with a DLD-1 citation. Shot 5 GOOD.
- **Macro STILL BROKEN (Shot 4, the only broken surface).** Forge KVS is partitioned by product (Round 8 proof) — the decision lives in the Jira partition, the macro reads the empty Confluence partition. No pageId tweak can fix it.

### Approach investigated first: Teamwork Graph-backed macro read — ruled out as genuinely infeasible headlessly
- **Scope confirmed** from the Atlassian scopes doc: `ExternalDocument` → **`read:graph:document:external`**; scope pattern `read:graph:<object>:<product>`; a missing scope silently omits rows (no error).
- **No curated query returns ExternalDocument** — proven from the curated-queries catalog (developer.atlassian.com/platform/teamwork-graph/curated-queries/): fields cover users, teams, Jira work items, Confluence pages, goals, comments, PRs/designs/deployments linked to a work item, recently-viewed/work-query unions — none returns external documents, and there is no `jiraWorkItemLinkedExternalDocuments` field. The broad user-centric fields return what a user recently viewed/worked on, not "documents linked to page X".
- A persisted Cypher query is therefore required. Registration is via TWG Labs Query Builder (a browser — subagents cannot use it) or REST `POST https://<site>.atlassian.net/gateway/api/twg/cypher-queries` with `{appId, name, cypher, paramsSchema}` (returns a `queryKey`; execute via the GraphQL `customQuery` field; ~1 min propagation; only a contributor can submit; only the owning app can execute). The Forge token is rejected by site REST (proven 401 in Round 1), so registration cannot be completed headlessly.
- The Cypher needs the ExternalDocument content-text property name, which is not in the accessible docs and requires the GraphQL schema or the Query Builder. The decision document only links to the Confluence page in its content TEXT (its associations carry `issueIdOrKeys` only), so there is no graph relationship to traverse.
- Even a working TWG read would leave the macro read-only: the TWG API is read-only, and the Confluence install cannot write to the Jira KVS partition.
- **Schema-download attempt (2026-11-19 ~12:23–12:33 WIB):** a curl of `https://one-atlas-onwu.atlassian.net/gateway/api/graphql/twg/schema` with the Forge token via basic auth required an approval that **timed out** (userConfirmationStatus: timed_out, ~600 s) and was **NOT performed** (HTTP 000, 0 bytes). **Do not retry it unless the user asks; the parent must be told it still needs approval if it is wanted.**
- Research notes: `~/workspace/codegeist/decision-ledger/twg-research.md` (curated-queries catalog, GraphQL operation list, `ExternalDocument` fields, Cypher registration + execution flow, why TWG is not feasible headlessly).

### Fallback implemented: Confluence content properties as the cross-product store
- Design: Jira KVS stays the source of truth. Jira-side writes (create/update/review/delete) mirror a snapshot of the decision record into the linked Confluence page's content property (best-effort, never fails the save — same pattern as the graph sync). The macro's `listForPage` reads the page property via the Confluence REST API v1, so it works in the Confluence install. The macro is **read-only for actions** (Confluence cannot write to the Jira KVS partition; TWG is read-only): DecisionDetail gains a `readOnly` prop hiding review/linkPage/supersede/deprecate/delete controls and showing a "Manage in Jira" link; the Jira issue panel and project page keep full actions.
- Property: key **`decision-ledger-decisions`**, value `{ version: 1, decisions: [<full decision records>] }`, one property per page. v1 API: `GET /rest/api/content/{id}/property/{key}` (404 = no decisions), `POST /rest/api/content/{id}/property` body `{key, value}`, `PUT /rest/api/content/{id}/property/{key}` body `{value, version: {number}}` (PUT needs current version + 1 from a prior GET; if version is missing, delete + recreate; 409 on PUT is logged, next write retries), `DELETE /rest/api/content/{id}/property/{key}` (204; empty list → delete the property).
- Scopes added (classic, per the Confluence scopes doc): **`read:confluence-props`** (read content properties) and **`write:confluence-props`** (write content properties). This is a **major version bump (v3.0.0)** + **admin re-consent needed on both installs** — the parent does re-consent via the browser afterwards. Before re-consent, property writes fail gracefully (logged, save still succeeds); after re-consent, re-link page 3375105 from DLD-1 to write the property for the existing decision, then re-capture Shot 4.

### Fix (v3.0.0)
- `src/page-properties.js` (new): `PAGE_DECISIONS_PROPERTY_KEY`, pure helpers `parsePageDecisions` / `serializePageDecisions` / `upsertDecisionInList` / `removeDecisionFromList`, REST helpers `readPageDecisions` / `writePageDecisions` / `deletePageProperty` / `removeDecisionFromPage` / `syncDecisionToPage` (all take an injectable `apiClient` defaulting to the real `api`; `forgeApi` exported for callers).
- `src/index.js`: imports page-properties helpers; new `syncDecisionToPageSafe` (10 s timeout, never throws, logs `page-sync` / `page-sync-failed` / `page-sync-timeout`) and `removeDecisionFromPageSafe`; wired into `createDecision`, `updateDecision` (captures `prevPageId` first; handles unlink/page-move), `recordReview`, `deleteDecision`; `listForPage` rewritten to read the page property (returns `{pageId, decisions}` with health; REST failure returns `[]` + `error` so the macro shows a banner; logs `list-for-page` with `{pageId, source: 'page-property', exists, count}`); removed the now-unused `decisionsForPage` import.
- `src/frontend/components.jsx`: `DecisionDetail` gains a `readOnly` prop — when true, hides the "Link Confluence page" section, the outcome-review field + "Record outcome review" button, and the ModalFooter write buttons (supersede/deprecate/delete); shows a "This decision is managed in Jira" note + "Manage in Jira (DLD-1)" link. When false, unchanged.
- `src/frontend/macro.jsx`: passes `readOnly` to DecisionDetail (drops the now-unused `defaultPageId`); header comment updated to explain the property-backed read.
- `manifest.yml`: added `read:confluence-props` and `write:confluence-props` (now 14 scopes).
- Tests: 49/49 pass (was 28; + `src/__tests__/page-properties.test.js` — 21 tests: pure helpers, read found/404/error, write POST-on-404 / PUT-with-version+1 / recreate-when-no-version, remove incl. property-delete-when-empty, sync incl. page-move/unlink/no-page).
- Harness: macro `row`-mode assertion added — the detail modal must NOT contain "Record outcome review" / "Mark superseded" / "Delete" / "Link page" and MUST contain "Manage in Jira" (fails loudly otherwise).

### Verification — against the PRODUCTION v3.0.0 bundles (not dev)
- `npm test` 49/49 pass; `forge lint` — 0 errors, 0 warnings, 1 approval (MAJOR_VERSION_RULE, expected — scope change); `npm run validate` — MANIFEST OK (14 scopes incl. the 2 new property scopes).
- `forge deploy -e production --approve MAJOR_VERSION_RULE` ✔ **v3.0.0** (Runs-on-Atlassian eligible). `forge install list`: all 4 installs (Jira + Confluence on both sites) now show **Version 2, "Outdated app"** — they need the upgrade to v3.0.0, which is the admin re-consent step (parent, via browser). Do NOT run `forge install --upgrade` headlessly; the parent does re-consent.
- Harness on the real production v3.0.0 bundles (all exit 0):
  - macro `row`: detail modal renders the Kanban decision with the "Manage in Jira" note/link; `hasReviewButton: false, hasSupersedeButton: false, hasDeleteButton: false, hasLinkPageButton: false, hasManageInJira: true`.
  - macro `record`: mounts (`mountedListView: true`).
  - issue-panel `submit`: valid submit invokes `createDecision`, `typedValuesMatch: true`.
  - issue-panel `review`: review flow still works (`typedOutcomeMatches: true`, `recordReviewInvoked: true`).
  - project-page `submit`: passes, `createDecision` invoked, `typedValuesMatch: true`.
  - backend-check on the real backend bundle: invalid payload → `{error: "The decision itself is required."}`; valid payload → `global.__forge_fetch__ is not a function` (expected missing-runtime error — dispatch + validation pass); unknown key → "Resolver has no definition for 'noSuchKey'".
- What is NOT yet verified live (needs the browser, after re-consent): (1) re-consent the app on both installs (admin approval for the new `read:confluence-props` / `write:confluence-props` scopes — the installs show "Outdated app" until upgraded). (2) Re-link page 3375105 from DLD-1 (open the Kanban decision → paste 3375105 → "Link page") — this runs updateDecision → `syncDecisionToPageSafe`, which writes the decision into the page's `decision-ledger-decisions` property; check `forge logs` for `page-sync` with `written: '3375105'` and NO `page-sync-failed` (a `page-sync-failed` means the scopes are not yet consented). (3) Reload the Confluence macro on page 3375105 — it must now list the Kanban decision (Shot 4); check `forge logs` for `list-for-page` with `source: 'page-property', exists: true, count: 1`. Then re-capture Shot 4 and assemble the video. The ledger still holds exactly 1 decision; the decision's content was not changed.

### Still to do (browser / parent-agent steps)
- **Re-consent** the app on both sites (Jira + Confluence, farhan-dev + one-atlas-onwu) — approve the new `read:confluence-props` and `write:confluence-props` scopes so the installs upgrade from v2 to v3.0.0 ("Up-to-date"). This is the MAJOR_VERSION_RULE approval; it cannot be done headlessly.
- Re-link page 3375105 from DLD-1 → confirm `page-sync` in forge logs → reload the macro → confirm Shot 4 lists the Kanban decision → re-capture Shot 4.
- Record the demo video (<5 min) — Shots 5 and 6 are good; Shot 4 depends on the steps above. Video must be recorded before the Jira trial lapses ~2 Dec (demo site lasts 90 days).
- Draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB).
- Open item: the TWG schema-download curl (Forge token via basic auth) still needs user approval if it is ever wanted — its approval timed out on 2026-11-19 ~12:33 WIB and it was not performed. Not needed for the property-backed fix.

### Cost
- $0 spent. No Forge LLM used. No paid services. New scopes: `read:confluence-props`, `write:confluence-props` (major version bump to v3.0.0).

## Round 10 — macro REST bug: `route` missing from page-properties calls (fix agent, 2026-11-19 ~13:06–13:20 WIB)

### Defect (browser re-test after v3.0.0 re-consent)
- v3.0.0 deployed, all 4 installs upgraded to v3.0.0 / Up-to-date (new scopes approved). Decision re-linked to Confluence page 3375105.
- But the macro on page 3375105 showed an error on every load instead of the decision: "Something went wrong — Could not read this page's decisions: You must create your route using the 'route' export from '@forge/api'. See https://go.atlassian.com/forge-fetch-route for more information."
- Root cause: `src/page-properties.js` called `client.asApp().requestConfluence(path, ...)` with a PLAIN STRING path. Forge requires product REST URLs to be built with the `route` export from '@forge/api'. `src/index.js` already did this correctly for Jira (`import api, { route }` + `route\`/rest/api/3/...\``); page-properties.js imported only the default `api` and never used `route`. Both the read path (GET, used by listForPage) and the write path (POST/PUT/DELETE, used by syncDecisionToPageSafe) share the helper, so both were broken.

### Fix (v3.1.0)
- `src/page-properties.js`: `import api, { route } from '@forge/api'`; `propertyPath()` now returns `route\`/rest/api/content/${pageId}/property/${PAGE_DECISIONS_PROPERTY_KEY}\``; both POST sites in `writePageDecisions` (create + recreate) now use `route\`/rest/api/content/${id}/property\``. GET/PUT/DELETE go through `propertyPath`, so all paths are covered. No other behaviour changed (timeouts, best-effort logging, version handling untouched).
- `src/__tests__/page-properties.test.js`: the fake client now unwraps Route objects to their URL string when recording/calling the handler (existing assertions unchanged) and records the raw value as `rawPath`; new regression test asserts the path passed to `requestConfluence` is a Route object with `value_` equal to the expected URL (fails if the code reverts to a plain string). Tests: 50/50 pass (was 49; +1 route test).
- Version note: the Forge CLI auto-increments the MINOR version on deploy (no flag forces a patch), so this deployed as **v3.1.0**, not v3.0.1. Same major version (3), no scope changes, so NO admin re-consent is needed.

### Verification
- `npm test` 50/50 pass; `npm run validate` — MANIFEST OK (14 scopes, unchanged); `forge lint` — 0 errors, 0 warnings, 1 approval (MAJOR_VERSION_RULE — stale flag; the deploy's own lint reported "No issues found" and the deploy did NOT create a new major version).
- `forge deploy -e production` ✔ **v3.1.0** (Runs-on-Atlassian eligible). `forge install list`: all 4 installs (Jira + Confluence on both sites) Version 3, Up-to-date.
- Production-bundle check (`forge build --inspect`, `.forge/inspect/index.cjs`): `propertyPath` compiles to `(0,out.route)\`/rest/api/content/${pageId}/property/${PAGE_DECISIONS_PROPERTY_KEY}\``, and both POST sites compile to `(0,out.route)\`/rest/api/content/${id}/property\`` — the fix is in the deployed bundle, read and write paths.

### Still to do (browser / parent-agent steps)
- Re-link page 3375105 from DLD-1 (open the Kanban decision → paste 3375105 → "Link page") — this runs updateDecision → `syncDecisionToPageSafe`, which writes the decision into the page's `decision-ledger-decisions` property; check `forge logs` for `page-sync` with `written: '3375105'` and NO `page-sync-failed`. Then reload the Confluence macro on page 3375105 — it must now list the Kanban decision (Shot 4); check `forge logs` for `list-for-page` with `source: 'page-property', exists: true, count: 1`. Then re-capture Shot 4 and assemble the video. The ledger still holds exactly 1 decision; the decision's content was not changed.

### Cost
- $0 spent. No Forge LLM used. No paid services. No new scopes (still 14); no re-consent needed.

---

## Round 11 — macro read fails HTTP 410: the v1 content-property endpoints are REMOVED (fix agent, 2026-11-19 ~13:15–13:30 WIB)

### Defect (browser re-test after v3.1.0)
- v3.1.0 deployed, all 4 installs Version 3 Up-to-date. Decision re-linked to Confluence page 3375105 at ~13:13 WIB.
- But the macro on page 3375105 showed a NEW error on every load (confirmed twice, first load + full reload, ~13:13–13:14 WIB): "Something went wrong — Could not read this page's decisions: Read page property failed: HTTP 410" followed by "No decisions are recorded for this page yet."
- The Round 10 `route` fix worked — the old error ("You must create your route using the 'route' export") is GONE. This is a different, new failure.

### Diagnosis — root cause PROVEN: the v1 endpoint is gone, not the property
- The 410 comes from `readPageDecisions`'s throw (`Read page property failed: HTTP ${status}`) on the GET to `/rest/api/content/3375105/property/decision-ledger-decisions`.
- **Atlassian removed the Confluence REST API v1 content-property endpoints.** Evidence:
  - RFC-19 "Deprecation of Confluence Cloud REST API v1 Endpoints": the affected endpoints include **"All content properties endpoints"**, with public access removed Feb 1, 2024.
  - Atlassian Developer Community (Jul 2025): calling `getContentProperty` returns `com.atlassian.confluence.api.service.exceptions.GoneException: This deprecated endpoint has been removed` (ticket CONFCLOUD-81854).
  - Atlassian Developer Community (Sep 2025, outage): `AP.confluence.getContentProperty` failing with nested 410 GONE; "Atlassian has acknowledged that the Javascript API failure is due to the v1 rest api deprecation."
- A 410 is therefore NOT "property doesn't exist" — it is the endpoint itself being removed. A missing property would surface as 404 (or an empty list), never 410. Treating 410 as "not found" would silently hide that the mirror can never be written or read, so the read helper keeps throwing on 410 (with a regression test asserting it).
- **Write side, same root cause (code-proven):** the write (`syncDecisionToPage` → `writePageDecisions`) GETs first via the same `readPageDecisions` helper and the same v1 endpoint, so the 13:13 re-link necessarily failed the same way (`page-sync-failed` with the 410) and the property was never created. The `forge logs` pipeline did not deliver the 06:13Z entries in the window checked (logs were empty from 06:19Z through 06:29:29Z, ~16 min after the re-link — the 05:17–05:18Z entries had aged out and the new ones had not yet been ingested), so no `page-sync-failed` line could be cited; the write failure follows from the shared GET-first helper, not from a log line.
- **Not a pageId problem:** the Round 8 log showed the macro sends `pageId: "3375105"` correctly, and a wrong pageId would give 404, not 410. The endpoint is gone.
- Consequence: BOTH the read and the write paths were broken (both used v1 `/rest/api/content/.../property`). The v1 scopes (`read:confluence-props` / `write:confluence-props`) are now dead weight for this endpoint.

### Fix — migrate to the Confluence REST API v2 page-properties endpoints (v4.0.0)
- `src/page-properties.js` (REST layer rewritten; pure helpers unchanged):
  - v2 base `/wiki/api/v2/pages/{id}/properties`: `GET ?key={key}` (list), `POST` (create, body `{key, value}`), `GET /{property-id}` (by id), `PUT /{property-id}` (body `{key, value, version:{number}}`), `DELETE /{property-id}`. Properties are addressed by numeric property id (not key) for GET-by-id / PUT / DELETE, so reads resolve the id from the list first.
  - `readPageDecisions` returns `{decisions, exists, version, propertyId}` (propertyId added so callers can PUT/DELETE by id). List filtered client-side by key (defensive — works whether or not the server honours the `?key=` filter). The list response may omit `value`, so the property is fetched by id when the value is absent.
  - `writePageDecisions`: POST create when missing; PUT by property id with version + 1 when present; delete + recreate when no usable version/id. `deletePageProperty` now resolves the property id via a read first, then DELETEs by id.
  - 410 stays a hard error (see Diagnosis); 404 / empty results stay "not found".
  - `listForPage` in `src/index.js` needs no change (it destructures `{decisions, exists}`; `propertyId` is additive).
- `manifest.yml`: added **`read:page:confluence`** and **`write:page:confluence`** (the granular scopes the v2 page-properties endpoints require). The legacy v1 props scopes are retained (harmless). Net 16 scopes.
- **Version / re-consent — this IS a major bump, contrary to the round brief's assumption.** The v2 migration needs the new granular scopes, so this deployed as **v4.0.0** (not v3.2.0) and **admin re-consent IS needed**: all 4 installs show Version 3, "Outdated app" until upgraded. The parent does re-consent via the browser (as with v3.0.0); do NOT run `forge install --upgrade` headlessly.
- Tests: 55/55 pass (was 50; + list-without-value → fetch-by-id, empty-results, 410-throws, delete-by-id ×2). New regression test asserts 410 throws (it must never be silently treated as "not found").
- `forge lint` — 0 errors, 0 warnings, 1 approval (MAJOR_VERSION_RULE, expected — scope change). `npm run validate` — MANIFEST OK (16 scopes).

### Verification — against the PRODUCTION v4.0.0 bundles (not dev)
- `npm test` 55/55 pass; `forge lint` clean apart from the expected major-version approval.
- `forge deploy -e production --approve MAJOR_VERSION_RULE` ✔ **v4.0.0** (Runs-on-Atlassian eligible).
- Production-bundle check (`forge build --inspect`, `.forge/inspect/index.cjs`): the bundle contains exactly the three v2 paths (`/wiki/api/v2/pages/${pageId}/properties`, `.../properties/${propertyId}`, `.../properties?key=${PAGE_DECISIONS_PROPERTY_KEY}`) and **zero** v1 `/rest/api/content/.../property` references. The backend bundle loads in plain Node with all expected exports (`decisionsDueReview, findDecisions, handler, onConnectionChange, whyDecision`).
- `forge install list`: all 4 installs (Jira + Confluence on both sites) Version 3, **"Outdated app"** — awaiting the admin re-consent upgrade to v4.0.0.
- What is NOT yet verified live (needs the browser, after re-consent): (1) re-consent the app on both installs (approve the new `read:page:confluence` / `write:page:confluence` scopes — the installs upgrade from v3 to v4.0.0, "Up-to-date"). (2) Re-link page 3375105 from DLD-1 — this runs updateDecision → `syncDecisionToPageSafe`, which writes the decision into the page's `decision-ledger-decisions` property via v2; check `forge logs` for `page-sync` with `written: '3375105'` and NO `page-sync-failed`. (3) Reload the Confluence macro on page 3375105 — it must now list the Kanban decision (Shot 4); check `forge logs` for `list-for-page` with `source: 'page-property', exists: true, count: 1`. Then re-capture Shot 4 and assemble the video. The ledger still holds exactly 1 decision; the decision's content was not changed.

### Still to do (browser / parent-agent steps)
- **Re-consent** the app on both sites (Jira + Confluence, farhan-dev + one-atlas-onwu) — approve the new `read:page:confluence` and `write:page:confluence` scopes so the installs upgrade from v3 to v4.0.0 ("Up-to-date"). This is the MAJOR_VERSION_RULE approval; it cannot be done headlessly.
- Re-link page 3375105 from DLD-1 → confirm `page-sync` in forge logs → reload the macro → confirm Shot 4 lists the Kanban decision → re-capture Shot 4.
- Record the demo video (<5 min) — Shots 5 and 6 are good; Shot 4 depends on the steps above. Video must be recorded before the Jira trial lapses ~2 Dec (demo site lasts 90 days).
- Draft the Devpost submission (target 20–21 Dec, deadline 23 Dec 03:00 WIB).

### Cost
- $0 spent. No Forge LLM used. No paid services. New scopes: `read:page:confluence`, `write:page:confluence` (major version bump to v4.0.0; admin re-consent needed).