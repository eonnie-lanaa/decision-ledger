# Clean-Install Test Plan — Decision Ledger

The single biggest risk in this competition is the installation link: Stage
One is pass/fail, and judges install the app in **their own** test
environment. This plan must pass in full before the demo video is recorded
(the video must show the same install the judges get).

## 0. Prerequisites

- [ ] Farhan's Atlassian API token is in the Secure Vault; `forge login` works.
- [ ] `forge register` has written the real app id into `manifest.yml`.
- [ ] `forge lint` passes with no errors.
- [ ] A **fresh** Atlassian developer site (Standard/Premium trial, Rovo on) that has never had this app installed. Do NOT reuse the dev site used for iterative testing.

## 1. Production deploy + sharing link

- [ ] `forge deploy -e production` succeeds.
- [ ] In the Developer Console → Distribution → Sharing (NOT "Sharing within organization"): fill in app details, choose **Jira** as the install target, save, copy the installation link.
- [ ] Confirm the app has **no license** in its manifest (a licensed/Marketplace-submitted app cannot be shared via installation link).

## 2. Clean install (as the judge would)

- [ ] Open the installation link in a fresh browser session as the site admin.
- [ ] Install consents to exactly the 12 scopes in `manifest.yml` — no surprises, no missing-scope errors.
- [ ] App appears in Jira: issue panel on a work item, project page in a project.
- [ ] App appears in Confluence: macro available in the editor (`/Decision Ledger`).
- [ ] **No seeded data is required**: on a brand-new site the panel and project page render empty states (not errors), and "Load sample decisions" works.

## 3. End-to-end flows (on the clean install)

- [ ] Create a decision from the issue panel (linked to that issue) → it appears in the panel, the project page, and the macro when the page is linked.
- [ ] Edit status (supersede / deprecate), record an outcome review → health flag clears, next review date moves +30 days.
- [ ] Delete a decision → it disappears everywhere.
- [ ] Load sample decisions → 3 appear; remove them → ledger is empty again.

## 4. Teamwork Graph

- [ ] Admin → Connected apps → Decision Ledger → Connections → **Connect** succeeds.
- [ ] Creating a decision after connecting appears in Rovo Search within a few minutes (search the decision title).
- [ ] Disconnecting removes the connection cleanly (no errors in `forge logs`).

## 5. Rovo agent

- [ ] In Jira, open Rovo Chat → Browse agents → "Decision Ledger" is listed, with the 3 conversation starters.
- [ ] "Why did we decide to use Postgres?" (after loading samples) → correct answer with the BILL-42 citation.
- [ ] "What decisions affect this epic?" on an issue with a linked decision → correct answer.
- [ ] "Which decisions are due for review?" → correct list, overdue first.
- [ ] A question with no matching decision → agent says plainly there is none (does not invent one).

## 6. Failure checks

- [ ] `forge logs -e production` shows no errors during steps 2–5.
- [ ] Rovo actions complete in under ~20 s each.
- [ ] Uninstall (`forge uninstall`) then re-install from the same link works — the link survives a reinstall.

## 7. Video + submission

- [ ] Record the demo video (<5 min) against **this exact clean install** — show install → create → panel/project page/macro → Rovo answers → Teamwork Graph search.
- [ ] Devpost submission draft: category (Apps for Software Teams), bonus prizes (Best Teamwork Graph integration, Best Agents), installation link, video link, App ID from the Developer Console.
- [ ] Submit by **20–21 Dec 2026** (deadline 23 Dec 03:00 WIB).
