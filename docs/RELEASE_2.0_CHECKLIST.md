# Release 3.0.0 checklist (file name kept from the 2.0 plan)

Status as of 2026-12-10. Tick items as they are done; publish only when every **Blocker** is closed.

## Blockers

- [x] `npm run typecheck` passes (two stale `../../v2/...` imports fixed).
- [ ] `npm run build` (tsup) succeeds and the generated `dist/` exports resolve (`damba-v2`, `damba-v2/dao`, `damba-v2/errors`, ...).
- [ ] `npm test` passes.
- [ ] `npm test` and tests for the security fixes (CRUD off by default, `socket.authenticate`, CORS mapping, token expiry). The fixes below are in the code but untested.
- [x] Security audit findings 1 to 3 fixed ([`SECURITY_AUDIT.md`](./SECURITY_AUDIT.md)):
  - [x] CRUD routes opt-in
  - [x] Socket identity from `socket.authenticate`
  - [x] Hard-coded `secretKeyCommon` removed
- [ ] `CHANGELOG.md`: replace "Unreleased" with the release date and add the breaking changes found by the audit.

## Should do

- [x] Audit findings 4, 5, 7, 10 fixed; 6, 9 partly (see the audit). Still open: enforce docs `isSecure`, document the tenant header (8), headers / rate limiting guide.
- [ ] Add tests for errors, policies, route validation, auth middleware and CORS (today: `env`, `multi-instance`, `registry`).
- [x] Remove the personal e-mail and product-specific text from the mail module.
- [ ] Replace the stale `@Damba/v2` import paths in the subsystem READMEs (`service/`, `route/`, `policies/`, `io/`, `dao/`) with `damba-v2`.
- [ ] Add a "Production hardening" guide to the README (headers, rate limiting, session store, `synchronize: false`).

## Nice to have

- [ ] Benchmarks and load-test notes for multi-tenant queues and sockets.
- [ ] CI workflow running `npm run check` on every pull request.
- [ ] Move to Changesets or another changelog automation.

## Publishing

1. Update the version in `package.json` if it changes.
2. `npm run check`
3. `npm publish --dry-run` and inspect the file list (`dist`, `README.md`, `LICENSE`, `NOTICE`).
4. `npm publish`, then tag the release (`git tag v2.0.0 && git push --tags`).

## Already done

- [x] License changed to Apache-2.0 (`LICENSE`, `NOTICE`, `package.json`).
- [x] README rewritten (Quickstart with database setup, minimal `AppConfig`, production-readiness section).
- [x] Contributor guide for AI agents (`CLAUDE.md`).
- [x] Security audit written ([`SECURITY_AUDIT.md`](./SECURITY_AUDIT.md)).
