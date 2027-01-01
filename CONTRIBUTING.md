# Contributing to Mora

Please open an issue before working on a change. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

You need [Bun](https://bun.sh) 1.5.0, [Rust](https://rustup.rs) 1.100 and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) of your system.

```sh
make install   # JavaScript and Rust dependencies
make dev       # the desktop app, with hot reload
make web       # only the interface, in the browser
make www       # the website
make check     # every check required before a pull request
```

`make dev` runs as "Mora Dev", with its own data folder.

## Workflow

1. Branch from an updated `main`: `type/<issue-number>-short-title`, for example `feat/12-import-csv`.
2. Make the change and run `make check`.
3. Commit with [Conventional Commits](https://www.conventionalcommits.org).
4. Open a pull request whose description ends with `Closes #<issue-number>`.

## Dependencies and components

- Versions are exact and live in the catalog of the root `package.json`. They must be at least 7 days old.
- Interface components come from shadcn: `make ui-add c="dialog sonner"`.

[AGENTS.md](AGENTS.md) holds every convention.
