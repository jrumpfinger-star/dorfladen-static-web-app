# Feature-Flags nach Umgebung trennen — Implementation Plan

Spec: [spec.md](./spec.md)

## Constitution Check

- Spec-first workflow: Requirements and test cases are defined in `spec.md`.
- Scope is limited to feature flags; all other CMS configuration remains shared.
- Tests use mocked Dataverse responses; no real data is read or written.
- No Live/main deployment or Dataverse migration is part of this work.

## Technical Approach

1. Add server-side environment resolution to `api/cms-config/__init__.py`.
   Inspect Azure's `X-Forwarded-Host` (then `Host`/request URL) against the
   existing Dev/TEST host list. Never accept an environment selector from
   request parameters or body. Treat unknown hosts as Live.
2. Keep the existing public API contract. For ordinary and `full=true` GETs,
   expose the selected stored entry under the public key `feature_flags` and
   omit the internal `feature_flags_dev` key.
3. For POSTs named `feature_flags`, map Dev/TEST requests to the stored key
   `feature_flags_dev`; leave Live writes under `feature_flags`. Other names
   continue through the existing shared path.
4. On Dev/TEST GET, prefer `feature_flags_dev` when present. If absent, expose
   the existing `feature_flags` object as the initial Dev state. The first
   subsequent Dev save creates/updates only `feature_flags_dev`.
5. Add route-level unit tests that stub Dataverse HTTP calls and authentication.
   Cover host resolution, migration fallback, isolated writes and reads,
   full-response mapping, unchanged shared keys, and storage errors.

## Files

| File | Change |
| --- | --- |
| `api/cms-config/__init__.py` | Resolve request environment, map the public flag key to an environment-specific storage key, and normalize GET responses |
| `tests/test_cms_config_feature_flags.py` | Add isolated API contract tests with mocked Dataverse calls |
| `specs/feature-flags-umgebungen/spec.md` | Requirements and test contract |
| `specs/feature-flags-umgebungen/plan.md` | This implementation plan |
| `specs/feature-flags-umgebungen/tasks.md` | Ordered implementation and validation tasks |

## Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| API sees a proxy hostname instead of the SWA host | Prefer `X-Forwarded-Host`, following `api/shared/urls.py`; test a forwarded TEST host over an internal Functions URL |
| Dev accidentally writes the Live key | Resolve environment only server-side and assert Dataverse filters/payloads in route tests |
| Dev starts with different settings | Use the current Live flag object only as a read fallback until the first isolated Dev save |
| Internal Dev key leaks into existing CMS consumers | Normalize both normal and `full=true` GET responses to the stable `feature_flags` key |
| A Dataverse failure looks like a successful save | Preserve existing non-success HTTP status and response behavior; test failed update/create paths |

## Rollout

1. Implement and test in the existing `dev` worktree.
2. Commit/push to Dev after review, passing targeted tests, and user approval.
3. Verify TEST deployment and confirm that the API exposes `feature_flags`
   without exposing the internal Dev key.
4. Merge to `main` only after separate user approval; verify the Live workflow
   and deployed API/page assets. Do not perform a Dataverse migration.

## Deployment record

- TEST workflow `51132672621` completed successfully; TEST API returned the
  public `feature_flags` key and hid `feature_flags_dev`.
- Merge commit `cce2b7f3` was pushed to `main`; Live workflow `51133258972`
  completed successfully. Live API and settings assets returned successfully.
