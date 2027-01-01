import { rm } from "node:fs/promises";

const ROOT = `${import.meta.dir}/../..`;

/** Where the data goes. It is out of Git, and `make clean` deletes it. */
const DATA = `${ROOT}/target/benchmarks`;

/** Program of `native/`, compiled as the app is for its users. */
export const NATIVE = `${ROOT}/target/release/mora-benchmarks`;

export const SALES = {
  csv: `${DATA}/sales.csv`,
  excel: `${DATA}/sales.xlsx`,
} as const;
export type SalesFormat = keyof typeof SALES;

/** Name of the table with the imported rows, which `native/` also uses. */
export const ROWS_ID = "00000000-0000-4000-8000-000000000000";
export const ROWS_TABLE = `rows_${ROWS_ID.replaceAll("-", "")}`;

const run = async (command: string[]) => {
  const child = Bun.spawn(command, { cwd: ROOT, stdout: "inherit" });
  if ((await child.exited) !== 0)
    throw new Error(`Failed: ${command.join(" ")}`);
};

/** Compiles the native program and generates the data that is missing. */
export const prepare = async (): Promise<void> => {
  await run([
    "cargo",
    "build",
    "--release",
    "--locked",
    "-p",
    "mora-benchmarks",
  ]);
  await run([NATIVE, "generate", DATA]);
};

/** Path for a new database. Deletes the one of the previous run. */
export const newDatabase = async (name: string): Promise<string> => {
  const path = `${DATA}/${name}.db`;
  await Promise.all(
    ["", "-wal", "-shm"].map((suffix) => rm(path + suffix, { force: true })),
  );
  return path;
};
