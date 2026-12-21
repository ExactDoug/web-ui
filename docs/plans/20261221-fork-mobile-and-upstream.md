# Fork plan: phone support and what goes upstream

This file covers work specific to the ExactDoug/web-ui fork. Each item's state (open, closed,
merged) is in its issue or PR; this file only says how the work is done and in what order.
`CLAUDE.md` belongs to upstream and stays unchanged here, so syncs keep merging cleanly.

## How the fork works

These are the owner's decisions; don't reopen them.

- **Stay close to upstream.** Bring upstream `main` in whenever it merges cleanly and passes the
  checks: merge it (never rebase) on a `chore/sync-upstream-<date>` branch with its own PR, and
  merge that PR with **Create a merge commit**. Before the PR, check: files changed on both
  sides, `yarn lint:ci`, `yarn test:unit`, `yarn build`, and the related
  `VITE_USE_MOCKS=true yarn test:e2e` specs.
- **`gh` picks upstream by default.** With the `upstream` remote present (its push is
  disabled), `gh` treats netxms/web-ui as the base repo. Pass `--repo` to every `gh` command
  that writes.
- **New work starts as a fork issue** (labels `upstream-candidate`, `mobile`). Build it and
  prove it in the fork first. Phone work follows the `mobile-ui-standards` skill.
- **Nothing goes upstream unless the owner asks at the time.** When asked, send one feature at
  a time: its issue first, then its PR saying "Fixes #N". Before filing, the branch passes its
  tests and its first automated review. For that review, push upstream `main` to the fork as a
  temporary `mirror/upstream-main` branch and open a draft review-copy PR against it, so the
  diff is exactly what upstream will see. Afterwards, close the copy and delete the mirror.
- **Our copy matches what we sent.** Each upstream branch is upstream `main` plus the feature,
  as one commit. Check with `git merge-tree` that merging the branch back into our `main`
  changes nothing. When a maintainer asks for a change, make it on that branch and bring the
  same change into our `main`.
- **Fork-only code stays clear of shared lines.** If it sits right next to lines that also go
  upstream, the next sync conflicts. Fork-only notes go in new files like this one, never in
  upstream's files.

## Where the work stands (2026-12-21)

**Sent upstream at the owner's request (netxms/web-ui issue / PR):**

| Feature | Issue | PR | Fork branch |
|---|---|---|---|
| Touch and zoom on phones and tablets | #13 | #14 | `feat/phone-touch-zoom` |
| Reload offer when a newer build is served | #15 | #16 | `feat/new-version-toast` |
| Home Screen icon and web app manifest | #17 | #18 | `feat/home-screen-icon-manifest` |
| Full-screen maps and dashboards | #19 | #20 | `feat/full-screen-maps-dashboards` |

Keep those four fork branches until their upstream PRs close. Their CI waits for a maintainer
to approve it, because this is a first-time contributor.

**Fork-only, not sent upstream:** the full map SVG export (fork #1, plan:
`20261214-full-map-svg-export.md`), Vue DevTools opt-in (#2), and extra host names for the dev
and preview servers (#3). Send any of them only if the owner asks.

**Zoom on phones, as it is now:** on iPhone and iPad, fields no longer zoom when tapped, and
the page itself no longer pinch-zooms, but maps and dashboards still zoom with a pinch. Android
still pinch-zooms the whole page. The owner checked this on an iPhone and accepted it
(2026-12-21).

## Next, in order

1. **Answer maintainer feedback** on upstream PRs #14, #16, #18 and #20 when it comes, keeping
   our copy identical (see above).
2. **Sync upstream** again when it has new commits.
3. **Remaining work, in fork issues** (a suggested order; the owner hasn't set one): phone-width
   layout (#9) first, since tap targets (#10) and long-press menus (#5) depend on what the
   layout keeps on screen. Interrupted drags (#11), request time limits (#12) and following the
   system light/dark setting (#13) don't depend on it.
4. **Known flaky test:** fork #14 (`e2e/dashboardWheelZoom.spec.js` on a busy machine, upstream
   code included).

Idea, not filed yet: a refresh button in full-screen dashboards.
