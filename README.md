# Plaything

Plaything is a programmable music environment for the browser. See the [architecture overview and decision records](docs/architecture.md) for how it works today and what’s proposed.

## SLOOP browser firmware

Both demos import `Sloop` from `@plaything/sloop`. The package includes the WASM, AudioWorklet and factory sound catalog. Normal app builds don't need the firmware checkout or compiler.

To rebuild them, install Python 3, a native C compiler (`clang` by default, override with `CC`) and Emscripten (`brew install emscripten` on macOS). From the repository root:

```sh
git submodule update --init --recursive
pnpm firmware:build
pnpm firmware:sync
```

The first command checks out the pinned [SLOOP fork](https://github.com/andy-stewart-design/sloop-fm1) under `vendor/sloop-fm1`. After editing firmware, repeat only the two pnpm commands. The build writes to `vendor/sloop-fm1/build/preview/`; sync copies `sloop-preview.wasm` and `preview-worklet.js` to `packages/sloop/assets/` and generates `factory.json` using the firmware’s host preset loader. Run `pnpm --filter @plaything/sloop test` to render all factory sounds with those assets.

When updating the pin, push the firmware commit to the fork first, then commit the submodule pointer and all three generated files together in Plaything. See [SLOOP licensing](vendor/sloop-fm1/LICENSING.md) before distributing a build.

## What's inside?

This Turborepo includes the following packages/apps:

### Apps and Packages

- `sloop-poc`: the [sound check demo](apps/sloop-poc/README.md) built with [Vite](https://vite.dev/)
- `sloop-sequencer`: the [four-track sequencer demo](apps/sloop-sequencer/README.md)
- `@plaything/sloop`: [browser audio API](packages/sloop/README.md) and firmware assets in `packages/sloop`
- `@repo/typescript-config`: `tsconfig.json`s used throughout the monorepo

### Utilities

This Turborepo has some additional tools already setup for you:

- [TypeScript](https://www.typescriptlang.org/) for static type checking
- [Oxlint](https://oxc.rs/docs/guide/usage/linter.html) for code linting
- [Prettier](https://prettier.io) for code formatting

### Lint

Run `pnpm lint` from the repository root to run workspace lint scripts through
`turbo run lint`. To lint just one workspace, run `pnpm lint` from its directory
(for example, `apps/sloop-poc` or `packages/sloop`). Both use the root
`.oxlintrc.json`, and warnings fail the check. The JSON-only
`@repo/typescript-config` package has no Oxlint task.

### Build

To build all apps and packages, run the following command:

With [global `turbo`](https://turborepo.dev/docs/getting-started/installation#global-installation) installed (recommended):

```sh
cd my-turborepo
turbo build
```

Without global `turbo`, use your package manager:

```sh
cd my-turborepo
npx turbo build
pnpm exec turbo build
pnpm exec turbo build
```

You can build a specific package by using a [filter](https://turborepo.dev/docs/crafting-your-repository/running-tasks#using-filters):

With [global `turbo`](https://turborepo.dev/docs/getting-started/installation#global-installation) installed:

```sh
turbo build --filter=sloop-poc
```

Without global `turbo`:

```sh
pnpm exec turbo build --filter=sloop-poc
```

### Develop

To develop all apps and packages, run the following command:

With [global `turbo`](https://turborepo.dev/docs/getting-started/installation#global-installation) installed (recommended):

```sh
cd my-turborepo
turbo dev
```

Without global `turbo`, use your package manager:

```sh
cd my-turborepo
npx turbo dev
pnpm exec turbo dev
pnpm exec turbo dev
```

You can develop a specific package by using a [filter](https://turborepo.dev/docs/crafting-your-repository/running-tasks#using-filters):

With [global `turbo`](https://turborepo.dev/docs/getting-started/installation#global-installation) installed:

```sh
turbo dev --filter=sloop-poc
```

Without global `turbo`:

```sh
pnpm exec turbo dev --filter=sloop-poc
```

### Remote Caching

> [!TIP]
> Vercel Remote Cache is free for all plans. Get started today at [vercel.com](https://vercel.com/signup?utm_source=remote-cache-sdk&utm_campaign=free_remote_cache).

Turborepo can use a technique known as [Remote Caching](https://turborepo.dev/docs/core-concepts/remote-caching) to share cache artifacts across machines, enabling you to share build caches with your team and CI/CD pipelines.

By default, Turborepo will cache locally. To enable Remote Caching you will need an account with Vercel. If you don't have an account you can [create one](https://vercel.com/signup?utm_source=turborepo-examples), then enter the following commands:

With [global `turbo`](https://turborepo.dev/docs/getting-started/installation#global-installation) installed (recommended):

```sh
cd my-turborepo
turbo login
```

Without global `turbo`, use your package manager:

```sh
cd my-turborepo
npx turbo login
pnpm exec turbo login
pnpm exec turbo login
```

This will authenticate the Turborepo CLI with your [Vercel account](https://vercel.com/docs/concepts/personal-accounts/overview).

Next, you can link your Turborepo to your Remote Cache by running the following command from the root of your Turborepo:

With [global `turbo`](https://turborepo.dev/docs/getting-started/installation#global-installation) installed:

```sh
turbo link
```

Without global `turbo`:

```sh
npx turbo link
pnpm exec turbo link
pnpm exec turbo link
```

## Useful Links

Learn more about the power of Turborepo:

- [Tasks](https://turborepo.dev/docs/crafting-your-repository/running-tasks)
- [Caching](https://turborepo.dev/docs/crafting-your-repository/caching)
- [Remote Caching](https://turborepo.dev/docs/core-concepts/remote-caching)
- [Filtering](https://turborepo.dev/docs/crafting-your-repository/running-tasks#using-filters)
- [Configuration Options](https://turborepo.dev/docs/reference/configuration)
- [CLI Usage](https://turborepo.dev/docs/reference/command-line-reference)
