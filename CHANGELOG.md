# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- ESLint and Prettier, with `pnpm lint` and `pnpm format`.
- Vitest unit tests for search, message normalization, channel threading, file names, URL guards and reaction emoji.
- CI now runs lint, format check and tests on every pull request.

## [1.0.1] - 2026-12-20

### Added
- English README with a Vietnamese version (`README.vi.md`).
- CI (typecheck and build) and a release workflow that attaches the packaged zip.
- Contributing guide, security policy, and issue and pull request templates.

### Fixed
- The viewer shows the real extension version instead of a hardcoded one.
- PDF export: conversation header lines no longer get an invalid indent.

## 1.0.0

### Added
- Save 1:1, group, meeting chats and team channels from Teams web into a local archive.
- Channel posts saved with replies and shown as threads.
- Incremental sync.
- Teams-like search viewer.
- JSONL and PDF export.
- Published on the [Chrome Web Store](https://chromewebstore.google.com/detail/teams-archive/ohommobhipidoobgjdegehjjjeacpogi).

[Unreleased]: https://github.com/buihuynhhung/teams-archive/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/buihuynhhung/teams-archive/releases/tag/v1.0.1
