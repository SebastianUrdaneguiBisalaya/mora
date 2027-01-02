# Mora

Local-first desktop app to visualize and communicate data, for macOS and Windows. Flint Chart generates the charts; Mora owns the visual identity, the editorial composition and the experience.

## Stack

- Desktop: Tauri 2, React, TypeScript, Vite, Tailwind CSS, shadcn on Base UI.
- Logic: TypeScript packages. Rust is a thin native layer: files, SQLite and rendering to PNG and PDF.
- Storage: SQLite, the only local database. It runs in Rust; `bun:sqlite` does not exist in the webview and is only for tests.
- Charts: `flint-chart` with the Vega-Lite backend, the only one that supports both themes and static SVG. Use its ECharts backend only for the charts Vega-Lite lacks: funnel, treemap, sunburst, tree, parallel coordinates, gauge, Sankey and network. Flint's themes do not work there, so Mora applies its own.
- Website: Next.js.
- Package manager, formatter, linter, type checker and test runner: Bun.

## Structure

```
apps/
  desktop/        # React interface and src-tauri, which only wires crates to Tauri commands
  www/            # website
packages/
  core/           # domain models; knows nothing about Flint, React or Tauri
  file-import/    # turns imported tables into datasets and recognizes places
  data-engine/    # queries, aggregations and transformations
  visualization/  # the only package that imports flint-chart
  chart-themes/   # Mora's visual tokens, presets and custom themes
  design-system/  # editorial composition: formats, text, annotations, branding
  chart-export/   # export to files
  database/       # SQLite schema, migrations and repositories
  ipc/            # the only package that calls Tauri's `invoke`
  mcp/            # tools offered to the user's agents; local, only while the app is open
  maps/           # reads and prepares the maps the user downloads or imports
  i18n/           # translations
  ui/             # shadcn components and theme
crates/           # native work in Rust; no crate knows about Tauri
  agent-server/   # local HTTP listener for the agents: checks the key and passes each message on
  map-files/      # downloads maps from their only source and reads the files of the user
  storage/        # opens SQLite, applies migrations, runs statements and adds SQL functions
  file-import/    # reads CSV, Excel and JSON, detects types and stores the rows; also reads images for the agents
  typefaces/      # reads the fonts of the user and turns them into plain ones
  values/         # reads numbers and dates written as text
benchmarks/       # measurements behind the decisions, with the scripts that repeat them
```

## Workflow

- For any issue, commit or pull request, always use the `github` skill (`.claude/skills/github/`). No exceptions.
- `make check` must pass before a pull request. `make help` lists every command; add a target when you add an everyday command.
- Git hooks stay light: pre-commit only formats and lints staged files. Types and tests run on pre-push.

## Reuse before building

Do not reinvent the wheel. Before creating a component or building something complex:

1. Look for an existing solution: first shadcn, then an open source npm package or crate.
2. Check its license, maintenance, size, accessibility, and that it works with the strict CSP.
3. Say what you found and what you recommend. Build your own only when nothing fits, and say why.

## Language

- Everything in the repository is in English: code, names, comments, JSDoc, documentation, issues, commits and pull requests.
- The interface is available in English and Spanish. No hardcoded user-facing strings: use `packages/i18n`. Show numbers, dates and times only with `useFormatter`.

## Dependencies

- npm versions live only in the catalog of the root `package.json`; packages use `catalog:`. Mora's packages use `workspace:*`.
- Versions are exact: no `^` or `~`, and `=x.y.z` in `Cargo.toml`.
- npm versions must be at least 7 days old (`minimumReleaseAge` in `bunfig.toml`). Never bypass it. After changing a crate, run `make lock-rust`: it applies the same rule to `Cargo.lock`.
- One `node_modules` and one `bun.lock`, both at the root.
- Every `package.json` has a `description` and the same `author` (`name` and `url`) as the root one.
- Every `tsconfig.json` extends `tsconfig.base.json`.
- Never install or use Playwright or Puppeteer.

## TypeScript

- Use Bun, not Node.js, npm, pnpm, yarn or npx. Bun loads `.env` by itself.
- No `any` and no non-null assertions.
- Validate every external input with Zod: files, IPC responses, MCP calls, stored JSON and forms. Infer types from the schemas.
- Document exported functions and types with short JSDoc. Explain why, not what.
- Store dates in UTC. Convert to the user's time zone only when showing them.

## Frontend

- Forms: `react-hook-form` with a Zod schema.
- Screens: TanStack Router.
- Queries and mutations: TanStack Query. Creations, updates and deletions go through `useDataMutation`, which shows the toast.
- Search, filters, sorting and the open tab of a screen live in the URL, with TanStack Router's search params validated with Zod (not `nuqs`), so going back or reloading keeps them.
- State shared by components that is neither in the database nor in the URL: Zustand, in `store/` or in its feature. Never copy data from the database into it.
- Lists that can grow are read in pages, with the one pagination contract of `packages/core`. Repositories, the data engine and the MCP tools share it.
- Keyboard shortcuts: `@usehotkeys/react`. Never add `keydown` listeners by hand.
- Tables: TanStack Table. Large lists and tables: TanStack Virtual.
- Style with theme tokens, never hardcoded colors. Support light and dark.
- No business logic in the interface.
- Screens read and write data only through the repositories of `packages/database`, never with SQL.

### File structure

Every frontend in `apps/` organizes `src/` the same way. Create a folder only when it has content.

```
features/<name>/  # screens, components, hooks and queries of one feature; index.ts is its public part
providers/        # React providers that wrap the app
store/            # state shared by several features that is not data from the database
lib/              # configured instances and clients: database, query client, translator
utils/            # pure functions, without React or state
shared/           # components, hooks and assets used by several features
```

- A feature imports another only through its `index.ts`. `shared/`, `lib/` and `utils/` never import a feature.
- Import across folders with the aliases of `package.json` (`#features/*`, `#shared/*`, `#lib/*`), never with `../..`.
- Before writing a function, hook, component or service, check whether one already exists and whether another place uses it or will. If so, abstract it in `shared/`, `utils/` or `lib/`, or in a package when both apps or another package need it. Never duplicate code.

### Components

- Use only shadcn components, from `packages/ui`. Never create, copy or imitate one by hand.
- Before starting an issue, list the shadcn components it needs that are not installed, and wait until the user adds them with `make ui-add c="<names>"`.
- If shadcn does not have it, look for an open source library. If none fits either, say what you would create and wait for approval before creating it.

### Feedback

- Every creation, update and deletion shows a toast with its result.
- Every file import and export shows a toast with a progress bar and the real percentage of the work done. Never simulate progress.

## Rust

- Native code lives in `crates/`, one crate per responsibility, and can be tested without Tauri. `src-tauri` only exposes it as commands.
- Every new command goes in the list of `build.rs` and in a capability. Only `packages/ipc` calls it.
- Keep it thin: validate, do the native work, map the error. Logic that can live in TypeScript does.
- No `unwrap`, `expect` or `panic!` outside tests. Document every public item.
- Never block the async runtime. Use channels for progress and large data.
- Least-privilege capabilities and a strict CSP. Nothing is loaded from the internet, except two things that Rust downloads: new versions of the app, and the maps the user asks for, only from geoBoundaries (`crates/map-files`).

## Tests

- Only for functions of the logic or services that truly matter, with `bun test`.
- The frontend has no tests. The user does all visual testing.
- Use `claude-in-chrome` only when the user asks for it.

## Benchmarks

- Every measurement that justifies a decision, or that the website shows, is recorded in `benchmarks/` with the script that repeats it. Never publish a number that is not there.
- Measure again with `make bench` when the code it measures changes, and commit the results. Follow "Add one" in `benchmarks/README.md`.

## Distribution

- GitHub Releases for macOS and Windows, created as drafts that the maintainer publishes. See `docs/releasing.md`.
- Ad-hoc signing: no Apple notarization, no Microsoft signing, no app stores. Updates are signed with Mora's own key.
