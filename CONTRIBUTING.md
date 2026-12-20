# Contributing to Teams Archive

Thanks for your interest in improving Teams Archive.

## Setup

Requirements: Node.js 22+, pnpm 10+, Chrome 116+.

```bash
pnpm install
pnpm dev
```

Load `.output/chrome-mv3` as an unpacked extension in `chrome://extensions` (Developer mode), then open Teams on the web.

## Before you open a pull request

```bash
pnpm lint
pnpm format:check   # or `pnpm format` to fix
pnpm typecheck
pnpm test
pnpm build
```

All of these run in CI on every pull request. Add or update tests in `tests/` when you change search, normalization, threading or other pure logic.

- Keep pull requests small and focused on one change.
- Test against a real Teams web session (chat and, if relevant, channel).
- Update `README.md`, `README.vi.md` and `CHANGELOG.md` when user-facing behavior changes.
- Never commit real chat content, tokens, tenant IDs or screenshots with private data.

## Privacy rules for code

Teams Archive promises that data stays on the user's device. Changes must not:

- send archived data, tokens or telemetry to any server other than Microsoft's own Teams endpoints,
- load remote code,
- request permissions beyond what the feature needs.

## Reporting bugs

Use the issue templates. For security problems, see [SECURITY.md](SECURITY.md).
