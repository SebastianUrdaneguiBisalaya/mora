# Contributing to Mora

Thank you for your interest in Mora. This guide explains how to propose a change and get it merged. By taking part you accept the [Code of Conduct](CODE_OF_CONDUCT.md).

- **Found a bug or have an idea?** Open an [issue](https://github.com/SebastianUrdaneguiBisalaya/mora/issues).
- **Found a vulnerability?** Do not open an issue. Follow [SECURITY.md](SECURITY.md).
- **Want to write code?** Keep reading.

## Set up the project

Install the [requirements](README.md#requirements), and then:

```sh
make install   # dependencies and Git hooks
make dev       # the desktop app
```

The development app keeps its own data, apart from the one of an installed Mora. Use invented data when you attach files or screenshots to an issue.

## Workflow

```mermaid
flowchart LR
  issue["Issue"] --> branch["Branch<br/>from main"] --> code["Change<br/>and tests"] --> check["make check"] --> pr["Pull request"] --> review["Review"] --> merge["Merge by the<br/>maintainer"]
  review -->|changes| code
```

1. **Start from an issue.** For anything larger than a small fix, agree on the approach there before writing code.
2. **Create a branch** from an updated `main`, named `type/<issue>-short-title`, like `fix/7-handle-empty-input`. Use one branch for each issue.
3. **Make the change**, with tests if it touches logic that matters.
4. **Run `make check`.** It must pass.
5. **Open a pull request** to `main`. Only the maintainer merges.

### Commits and pull requests

Titles follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): subject`, in the imperative, in lowercase, without a final period and with at most 72 characters.

```
feat(maps): download, import and delete maps
```

The types are `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore` and `revert`.

The body of a pull request has these sections, and ends by closing its issue:

- `## Summary`: what changed and why.
- `## Checklist`: the steps of the issue, with the completed ones marked.
- `## Testing`: how you checked it, and what you could not check.
- `Closes #<issue>`

### Git hooks

`make install` sets them up. They run by themselves:

| Hook         | What it runs                        |
| ------------ | ----------------------------------- |
| `pre-commit` | Format and lint of the staged files |
| `pre-push`   | Types and TypeScript tests          |

They are lighter than `make check`, so they do not replace it.

## Commands

Every command is a target of the [Makefile](Makefile). `make help` lists them.

### Run

| Command           | What it does                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `make install`    | Installs the JavaScript and Rust dependencies, with the locked Rust versions                                      |
| `make dev`        | Runs the desktop app and reloads it when the code changes                                                         |
| `make web`        | Runs only the interface in a browser. What depends on native code, like the database, does not work there         |
| `make www`        | Runs the website in development mode                                                                              |
| `make build`      | Builds the app and its installers for your system                                                                 |
| `make try-update` | Runs the app with a made-up new version, to see the update dialog. `make try-update bad=1` offers an unsigned one |

### Check

| Command             | What it does                                                             |
| ------------------- | ------------------------------------------------------------------------ |
| `make check`        | Runs all the checks below. Required before a pull request                |
| `make format-check` | Checks the format of TypeScript and Rust without writing                 |
| `make lint`         | Lints TypeScript. Warnings also fail                                     |
| `make typecheck`    | Checks the types of every package                                        |
| `make test`         | Runs the TypeScript and Rust tests                                       |
| `make clippy`       | Lints Rust. Warnings also fail                                           |
| `make format`       | Formats every file. It is the one that writes, so run it before checking |

To run only some tests while you work:

```sh
bun test packages/data-engine     # one TypeScript package
cargo test -p mora-file-import    # one crate
```

### Maintain

| Command                  | What it does                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `make ui-add c="dialog"` | Adds shadcn components to `packages/ui`, **replacing** the ones already there                            |
| `make lock-rust`         | Writes `Cargo.lock` again, only with crates published at least 7 days ago. Run it after changing a crate |
| `make bench`             | Measures again and saves the results, in about 3 minutes. `make bench only="maps"` runs one              |
| `make icons`             | Generates the app icons from their SVG sources                                                           |
| `make peru-boundaries`   | Builds the included map of Peru again                                                                    |
| `make clean`             | Deletes the build output, including `target/`. The next build starts from zero                           |

## Code guidelines

[AGENTS.md](AGENTS.md) has the full rules, for people and for coding agents. These are the ones that shape most reviews.

**Design**

- Look for an existing solution before building one, and say in the pull request what you found.
- Respect the [boundaries between packages](README.md#architecture). Business logic never goes in the interface.
- Write Rust only for what TypeScript cannot do, or what a benchmark justifies.

**TypeScript**

- No `any` and no non-null assertions.
- Validate every external input with Zod, and infer the types from the schemas.

**Interface**

- Use the shadcn components of `packages/ui` and the theme tokens. Never write colors by hand.
- No text in the code: it goes in `packages/i18n`, in English **and** Spanish.
- Every creation, update and deletion shows its result. Progress is always real.

**Rust**

- No `unwrap`, `expect` or `panic!` outside tests. Document every public item.
- A new command goes in `build.rs`, in `lib.rs` and in a capability, and only `packages/ipc` calls it.

**Language**

- Code, comments, documentation, issues and commits are in English.

## Dependencies

- Versions are exact. Those of npm live only in the catalog of the root [`package.json`](package.json), and those of Rust in the root [`Cargo.toml`](Cargo.toml).
- A version must have been published at least 7 days ago. This gives time to discover a compromised one, so do not bypass it.
- Check the license, the maintenance, the size and the accessibility of a library, and that it works with the strict content security policy.

## Tests

- Test the logic that matters, next to its code: `bun test` for TypeScript and `cargo test` for Rust.
- The interface has no automated tests. Say in the pull request how you tried it, with screenshots if it changes, in light and dark.
- A number that justifies a decision goes in [`benchmarks/`](benchmarks/README.md), with the script that repeats it.

## Releases

Only the maintainer publishes versions. [docs/releasing.md](docs/releasing.md) explains how.

## License of contributions

Contributions are accepted under the same [license](LICENSE) as the project: Apache 2.0 with the Commons Clause.
