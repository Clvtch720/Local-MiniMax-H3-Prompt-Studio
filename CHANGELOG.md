# Changelog

## v2.9.4 — Browser draft persistence hardening

- Store the active working draft in IndexedDB instead of relying only on localStorage.
- Keep a legacy localStorage restore path and best-effort backup for existing v2.9.3 users.
- Complete draft and image-bundle hydration before the workspace is considered ready.
- Display persistence state and visible save errors in the header.
- Add automated persistence regression checks.

## v2.9.3 — Workflow validation and gate hardening

- Shared workflow gate validation, approval fingerprinting, reference identity invalidation, and production handoff checks.
- Draft/stale prompt labeling and workflow integration tests.
