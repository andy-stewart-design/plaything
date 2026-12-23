## When working in TypeScript

- Never manually edit lockfiles. Generate dependency and resolution changes with package-manager commands.
- When adding a package to a project, add it with an install command instead of manually editing `package.json` directly.
- Run check/format/lint commands when you’re done making a change. If they don't exist, suggest making them for the project you're in.
- Avoid explicit return types unless absolutely needed.
- Casting with `as any` should be a last resort. Always use real type safety. Lean on type inference instead of manually writing new types.
- Avoid running the `dev` command. If you really need to, ask first.

## Architecture decisions

Before making architectural changes, read [the architecture overview](docs/architecture.md) and the relevant records in `docs/decisions/`. Follow accepted decisions; treat proposals as open questions, not implementation requirements. When a decision changes, update its record and the index.

## Research

Check the [research index](docs/research/README.md) before investigating or implementing a feature. Research records what we learned, not what we decided. Distinguish source inspection, measured results and untested ideas. Include the revision and test conditions where relevant. Link decisions to their evidence; don't treat a standalone experiment as a package feature or build dependency.
