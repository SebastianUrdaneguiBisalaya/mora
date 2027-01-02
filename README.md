<div align="center">
  <img src="apps/desktop/src-tauri/icons/128x128@2x.png" alt="" width="96" height="96" />
  <h1>Mora</h1>
  <p><strong>Turn data into charts and reports that are ready to publish, without your data leaving your computer.</strong></p>
  <p>A local-first desktop app for macOS and Windows, in English and Spanish.</p>
  <p>
    <a href="#why-mora">Why Mora</a> ·
    <a href="#how-it-works">How it works</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#getting-started">Getting started</a> ·
    <a href="CONTRIBUTING.md">Contributing</a> ·
    <a href="SECURITY.md">Security</a>
  </p>
</div>

> [!NOTE]
> Mora has no published release yet. Until the first one, [build it from source](#getting-started).

## Why Mora

Making a chart is easy. Making one that is fit to publish is not: it needs a headline, a source, the right size for where it will be shared, and the identity of who signs it. That work usually happens in a second program, by hand, and starts again when the data changes.

Mora covers the whole way, from the file to the finished piece.

| What you need                  | What Mora does                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| **Communicate, not only plot** | Every chart is a finished piece, with its title, subtitle, notes, source and logo.                                       |
| **Keep your data private**     | Projects, tables and images stay in a database on your computer. There is no account and no server of Mora.              |
| **Look like yourself**         | A brand keeps your logo, colors and typefaces, and applies them to every project that uses it.                           |
| **Publish anywhere**           | Pieces have the size of X, LinkedIn, Instagram, an A4 page or your own, and are exported to PNG, SVG, PDF or HTML.       |
| **Work with your AI agent**    | Your agent can make charts and reports in Mora through the Model Context Protocol, with the permissions that you choose. |

It is made for people who explain things with data: analysts, journalists, researchers, consultants and communication teams.

## How it works

```mermaid
flowchart LR
  source["CSV, Excel, JSON<br/>or a pasted table"] --> dataset["Dataset<br/>typed columns"]
  dataset --> steps["Steps<br/>filter, group, sort"]
  steps --> chart["Chart<br/>type, columns, options"]
  chart --> piece["Piece<br/>texts, notes, format"]
  identity["Brand and theme"] --> piece
  piece --> files["PNG, SVG, PDF<br/>or HTML"]
```

1. **Import.** Mora finds the header and the type of each column: text, number, percentage, date or place. A table can have up to 1,000,000 rows, and a file up to 200 MB.
2. **Prepare.** Filters, groups and sorting are steps that run in order. They never change the imported rows, so any of them can be edited or removed.
3. **Draw.** There are 48 chart types. Mora suggests one that fits the table, and only draws it with columns that make sense for it.
4. **Compose.** A piece is a single chart, or a composition of charts, texts, images and shapes, like a one-page report.
5. **Export.** PNG at up to three times its size, PDF and SVG for print and design, and HTML that shows each value on hover.

### Business concepts

```mermaid
erDiagram
  PROJECT ||--o{ PIECE : contains
  PROJECT }o--o{ DATASET : lists
  PROJECT }o--o| BRAND : "may use"
  PROJECT }o--|| THEME : "looks like"
  PROJECT ||--o{ STEP : "prepares data with"
  DATASET ||--o{ STEP : "is transformed by"
  PIECE ||--o{ CHART : draws
  CHART }o--|| DATASET : "reads from"
  BRAND |o--o| IMAGE : "has as logo"
```

| Concept     | What it is                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Project** | Groups the pieces that share data, a brand and a theme.                                                                              |
| **Dataset** | The description of an imported table. Its rows are stored apart, and it remembers its file to notice when it changes.                |
| **Step**    | One transformation of a dataset inside a project. Two projects can prepare the same data in different ways.                          |
| **Piece**   | What gets published: a chart or a composition, with a format that decides its size.                                                  |
| **Chart**   | What to draw and from which columns. It does not name any charting library, so the library can change without touching the projects. |
| **Theme**   | Colors, typefaces, grid and lines. It can be one of Mora's, one of Flint Chart's or your own.                                        |
| **Brand**   | Your name, logo, colors, typefaces and source line.                                                                                  |

Some rules hold everywhere:

- **Imported data is never modified.** Changing the type of a column only changes how it is read.
- **Changes to pieces can be undone**, whether you or your agent made them.
- **A chart that cannot be drawn is explained**, never replaced by a wrong one.

### Chart types

| Purpose      | Charts                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| Evolution    | Line, area, stream, range area, sparkline, bump, slope, candlestick, calendar, Gantt                               |
| Comparison   | Bar, grouped bar, lollipop, ranged dot, bullet, radar, combined                                                    |
| Composition  | Stacked bar, pie, donut, rose, waterfall, pyramid, funnel                                                          |
| Distribution | Histogram, density, ridgeline, violin, box, strip, cumulative                                                      |
| Relationship | Scatter, regression, connected scatter, marginal, heatmap, parallel coordinates                                    |
| Flow         | Treemap, sunburst, tree, Sankey, network                                                                           |
| Maps         | Choropleth and points. More maps can be downloaded from [geoBoundaries](https://www.geoboundaries.org) or imported |
| Tables       | Table, table with bars, indicator, gauge                                                                           |

## Working with agents

Mora includes a local server of the [Model Context Protocol](https://modelcontextprotocol.io) (MCP). It works with any client that supports MCP over HTTP with an authorization header. It is off until you turn it on in **Settings > Agents**, where you also copy the instructions to connect yours.

```mermaid
sequenceDiagram
  actor User
  participant Agent
  participant Server as Local server (Rust)
  participant Tools as MCP tools (TypeScript)
  participant Project
  User->>Agent: "Make a report with these sales"
  Agent->>Server: Calls a tool, with the key
  Server->>Server: Checks the origin and the key
  Server->>Tools: Passes the message
  Tools->>Tools: Checks permissions and input
  Tools->>Project: Applies the change
  Project-->>User: Shows it at once, and it can be undone
  Tools-->>Agent: Returns the result
```

| Permission              | Default | Tools                                                                                         |
| ----------------------- | ------- | --------------------------------------------------------------------------------------------- |
| Connect                 | Off     | `list_projects`, `list_datasets`, `read_rows`, `list_pieces`, `get_piece`, `list_chart_types` |
| Create and edit pieces  | On      | `create_project`, `add_table`, `create_chart`, `edit_piece`, `create_report`, `edit_elements` |
| Read files you point to | On      | `import_file`, `replace_image` (both also need the permission to edit)                        |
| Export                  | On      | `export_pieces`                                                                               |
| Delete pieces           | Off     | `delete_piece`                                                                                |

Without the first permission nobody can connect, whatever the others say. What an agent reads is sent to its provider, under the terms you have with it. See [SECURITY.md](SECURITY.md#agents).

## Architecture

The logic is in TypeScript packages that know nothing about the interface. Rust is a thin native layer for what a web view cannot do, or what needs to be fast with little memory.

```mermaid
flowchart TB
  subgraph interface["Interface"]
    desktop["apps/desktop<br/>React"]
  end
  subgraph logic["Logic · packages/"]
    mcp["mcp"]
    design["design-system"]
    visualization["visualization"]
    themes["chart-themes"]
    engine["data-engine"]
    database["database"]
    core["core"]
    ipc["ipc"]
  end
  subgraph native["Native · Rust"]
    tauri["src-tauri<br/>commands"]
    crates["crates/<br/>storage, file-import, chart-export,<br/>map-files, typefaces, agent-server"]
  end
  sqlite[("SQLite")]

  desktop --> mcp & design & engine & ipc
  mcp --> design & engine
  design --> visualization --> themes --> core
  engine --> database --> core
  ipc -->|invoke| tauri --> crates --> sqlite
```

The diagram shows the main dependencies. These boundaries keep each part replaceable:

- `core` has the domain models and depends on no library of charts, interface or desktop.
- `visualization` is the only package that imports Flint Chart.
- `ipc` is the only package that calls native commands.
- `database` is the only way to the stored data. Screens never write SQL.
- No crate knows about Tauri, so each can be tested alone.

### Stack

| Layer             | Technology                                                                                                                        | Why                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Desktop           | [Tauri 2](https://tauri.app)                                                                                                      | Native windows and permissions for each command, without bundling a browser    |
| Interface         | [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com) | Accessible components, with light and dark themes                              |
| State and screens | [TanStack](https://tanstack.com) Router, Query, Table and Virtual, [Zustand](https://zustand.docs.pmnd.rs)                        | The URL and the database are the sources of truth                              |
| Charts            | [Flint Chart](https://www.npmjs.com/package/flint-chart), on Vega-Lite and ECharts                                                | Static SVG with themes. ECharts only draws what Vega-Lite lacks                |
| Validation        | [Zod](https://zod.dev)                                                                                                            | Files, native answers, agents and stored data are checked before they are used |
| Storage           | [SQLite](https://sqlite.org)                                                                                                      | One local file, without a server                                               |
| Native            | [Rust](https://www.rust-lang.org)                                                                                                 | Imports, rendering and the agent server                                        |
| Website           | [Next.js](https://nextjs.org)                                                                                                     | In `apps/www`, at an early stage                                               |
| Tooling           | [Bun](https://bun.sh)                                                                                                             | Package manager, formatter, linter, type checker and test runner               |

### Repository

```
apps/
  desktop/      React interface and the Tauri app
  www/          website
packages/       domain, data, charts, composition, agents, translations and components
crates/         native work in Rust
benchmarks/     measurements behind the decisions, with the scripts that repeat them
docs/           guides for maintainers
```

[AGENTS.md](AGENTS.md) describes each package and crate, with the rules of the code.

### Performance

Decisions about performance are measured, and every result can be repeated. For example, with a table of 1,000,000 rows and 14 columns on an Apple M2 with 16 GB:

| Task                     | Result                      |
| ------------------------ | --------------------------- |
| Import a CSV of 159 MB   | 3 s, using 13 MB of memory  |
| Import an Excel of 80 MB | 11 s, using 13 MB of memory |
| Group by city with a sum | 717 ms                      |

See [benchmarks](benchmarks/README.md) for the method, every result and what they do not prove.

## Getting started

### Requirements

- [Bun](https://bun.sh) 1.5.0
- [Rust](https://rustup.rs) 1.100.1
- The [system dependencies of Tauri](https://v2.tauri.app/start/prerequisites/): the Xcode Command Line Tools on macOS, or the Microsoft C++ Build Tools and WebView2 on Windows
- `make`, which Windows does not include

Those are the versions that build the releases. The app needs macOS 13.3 or later.

### Run it

```sh
git clone https://github.com/SebastianUrdaneguiBisalaya/mora.git
cd mora
make install
make dev
```

The first run compiles the native code, so it takes longer than the next ones.

### Commands

| Command        | What it does                                              |
| -------------- | --------------------------------------------------------- |
| `make install` | Installs the JavaScript and Rust dependencies             |
| `make dev`     | Runs the desktop app and reloads it when the code changes |
| `make build`   | Builds the app and its installers for your system         |
| `make check`   | Runs every check: format, lint, types, tests and Clippy   |
| `make www`     | Runs the website in development mode                      |
| `make help`    | Lists every command                                       |

[CONTRIBUTING.md](CONTRIBUTING.md#commands) explains the rest.

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities in private, as [SECURITY.md](SECURITY.md) explains.

## License

Mora is source-available under the [Apache License 2.0 with the Commons Clause](LICENSE). You can use, study, change and share it, also at work, but you cannot sell it or a product or service whose value comes substantially from it. The [license](LICENSE) is the text that applies.

Created by [Sebastian Marat Urdanegui Bisalaya](https://sebastianurdanegui.com).
