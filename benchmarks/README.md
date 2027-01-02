# Benchmarks

Measurements behind the decisions of Mora. Each folder has a script and its `results.json`, which the website can read with the schema of [`shared/results.ts`](shared/results.ts).

```sh
make bench               # all of them, about 3 minutes
make bench only="maps"   # only one
```

It measures again, saves the results and rewrites the tables below. Close other programs first and plug in the computer. The data is invented, always the same, and stays in `target/benchmarks`, out of Git.

## Results

<!-- results -->

### Import a file in Rust and in TypeScript

Each import runs in its own process, by turns. Both read the file twice, find the type of each column and store the rows in SQLite, and the stored rows are checked to be the same. Memory is the most the process used.

| Task                 | What   |  Rust | TypeScript |
| -------------------- | ------ | ----: | ---------: |
| Import a CSV file    | Time   |   3 s |      2.4 s |
| Import a CSV file    | Memory | 13 MB |      96 MB |
| Import an Excel file | Time   |  11 s |       14 s |
| Import an Excel file | Memory | 13 MB |   1,364 MB |

Median of 5 runs on 2027-01-01. Apple M2, 16 GB, macOS 27.0.1. Data: rows 1,000,000, columns 14, csvInMegabytes 159, excelInMegabytes 80. Versions: bun 1.5.0, rust 1.100.1, papaparse 5.7.2, hucre 1.4.0. [Every run](import/results.json).

### Queries with 1 million rows

The data engine of Mora on its SQLite crate. The time is the one of SQLite, which in the app is outside the thread of the interface. It does not include sending the rows to the interface or drawing them. A first round fills the cache and does not count.

| Task                               | What |   Mora |
| ---------------------------------- | ---- | -----: |
| Show the first rows                | Time |  32 ms |
| Sort by text                       | Time | 170 ms |
| Sort by text and go to row 900,000 | Time | 938 ms |
| Search a text                      | Time | 362 ms |
| Group by city with a sum           | Time | 717 ms |
| Group by month with a median       | Time | 955 ms |
| Summarize a column of numbers      | Time | 354 ms |

Median of 5 runs on 2027-01-01. Apple M2, 16 GB, macOS 27.0.1. Data: rows 1,000,000, columns 14. Versions: bun 1.5.0, rust 1.100.1. [Every run](queries/results.json).

### Weight of the maps

Each map is drawn as an SVG of 640 x 400 pixels, with the borders simplified by 0.15 pixels and without simplifying them. The time is the whole drawing, in Bun.

| Task                           | What   | Simplified, as in Mora | Every detail |
| ------------------------------ | ------ | ---------------------: | -----------: |
| Four countries                 | Weight |                 364 KB |     1,628 KB |
| Four countries                 | Time   |                 108 ms |        73 ms |
| Peru by department             | Weight |                  38 KB |       144 KB |
| Peru by department             | Time   |                  19 ms |        14 ms |
| US by state                    | Weight |                 113 KB |       217 KB |
| US by state                    | Time   |                  18 ms |        10 ms |
| US by county                   | Weight |               1,258 KB |     1,800 KB |
| US by county                   | Time   |                  89 ms |        50 ms |
| Three cities of South America  | Weight |                 277 KB |     1,742 KB |
| Three cities of South America  | Time   |                  98 ms |        74 ms |
| The largest map a user can add | Weight |               4,568 KB |    26,569 KB |
| The largest map a user can add | Time   |                    2 s |        1.5 s |

Median of 5 runs on 2027-01-02. Apple M2, 16 GB, macOS 27.0.1. Data: width 640, height 400. Versions: bun 1.5.0, flint-chart 1.2.2, vega 6.4.4. [Every run](maps/results.json).

### Export a piece with three typefaces

Each process renders the same twelve labels and bars at four weights. Times include SVG parsing and encoding. PNG runs first and includes font loading. PDF variants differ in whether text remains selectable.

| Task                     | What   |   Mora |
| ------------------------ | ------ | -----: |
| PNG at 3x                | Time   |  33 ms |
| PNG at 3x                | Weight | 789 KB |
| PDF with selectable text | Time   | 1.8 ms |
| PDF with selectable text | Weight |  46 KB |
| PDF with outlines        | Time   |  10 ms |
| PDF with outlines        | Weight |  80 KB |

Median of 5 runs on 2027-01-01. Apple M2, 16 GB, macOS 27.0.1. Data: width 1,600, height 900, fontsInBytes 488,048. Versions: rust 1.100.1, resvg 0.45.1, svg2pdf 0.13.0. [Every run](export/results.json).

<!-- /results -->

## What they do not prove

- **They are from one computer.** Compare the variants of a table, not its times with those of other programs.
- **Import**: the TypeScript version does less work. It only knows the formats of this file, while the crate also recognizes encodings, separators, other ways to write numbers and dates, and damaged files. It also runs in Bun and not inside the app, where the rows would have to travel to SQLite. Other libraries would give other times: `papaparse` and `hucre` were chosen because they are fast.
- **Queries**: they have nothing to compare with. They say how long Mora takes, not that it is faster than another program.
- **Maps**: simplifying saves weight, not time. Drawing takes a little longer.

- **Export** measures a typography sample, not map complexity, file I/O or visual fidelity in design programs.

## Add one

1. Create a folder with a `bench.ts` that ends with `save`, and add its name to `run.ts`.
2. Measure the real code of Mora, and compare it with the best alternative, not with an easy one.
3. Check that every variant gives the same result before comparing their times.
4. Write here what it does not prove.
