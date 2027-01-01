import {
  type Aggregate,
  type Column,
  type ColumnType,
  type Dataset,
  type FilterStep,
  type GroupKey,
  type GroupStep,
  idSchema,
  type SortStep,
  type Step,
} from "@mora/core";
import type { SqlValue } from "@mora/database";

/** Why a step cannot run on the table it receives. */
export type StepErrorReason = "missing-column" | "wrong-type";

/** A step does not fit the data, for example because the file lost a column. */
export class StepError extends Error {
  override name = "StepError";

  constructor(
    readonly reason: StepErrorReason,
    readonly column: string,
    /** Position of the step in the list. */
    readonly step: number,
  ) {
    super(`Step ${step} failed on column "${column}": ${reason}`);
  }
}

/** A query for the result of some steps. Its columns are `c0`, `c1` and so on. */
export interface Query {
  columns: Column[];
  /** Goes after `FROM`. */
  from: string;
  params: SqlValue[];
  /** Never leaves two rows tied, so reading twice gives the same pages. */
  orderBy: string;
  /** Column of `from` that identifies each row, if they are not in the order of the file. */
  key?: string;
}

/** A column of the table a step receives, with its name in SQL. */
interface Source {
  sql: string;
  type: ColumnType;
}
type Find = (name: string) => Source;
type Fail = (reason: StepErrorReason, column: string) => never;

/** Whether the values of a column are stored as numbers. */
export const isNumeric = (type: ColumnType) =>
  type === "number" || type === "percentage";

const isText = (type: ColumnType) => type === "text" || type === "place";

const COMPARISONS = {
  less: "<",
  "at-most": "<=",
  greater: ">",
  "at-least": ">=",
} as const;

const DAY_LENGTH = "2026-01-31".length;

/** A day without time means the whole day, also in a column with times. */
const isDay = (type: ColumnType, value: string | number) =>
  type === "date" && String(value).length === DAY_LENGTH;

const dayOf = (sql: string) => `substr(${sql}, 1, ${DAY_LENGTH})`;

/** Condition of a filter. Empty values only meet the negative ones. */
const compileFilter = (
  step: FilterStep,
  find: Find,
  fail: Fail,
): { condition: string; params: SqlValue[] } => {
  const { sql, type } = find(step.column);
  const check = (value: string | number) => {
    if ((typeof value === "number") !== isNumeric(type))
      fail("wrong-type", step.column);
  };
  switch (step.operator) {
    case "is-empty":
      return { condition: `${sql} IS NULL`, params: [] };
    case "is-not-empty":
      return { condition: `${sql} IS NOT NULL`, params: [] };
    case "is":
    case "is-not": {
      step.values.forEach(check);
      const days = step.values.filter((value) => isDay(type, value));
      const exact = step.values.filter((value) => !isDay(type, value));
      // As JSON, because SQLite limits the number of parameters.
      const isAny = `(${sql} IN (SELECT value FROM json_each(?))
        OR ${dayOf(sql)} IN (SELECT value FROM json_each(?)))`;
      const condition =
        days.length > 0 ? isAny : `${sql} IN (SELECT value FROM json_each(?))`;
      return {
        condition: `(${condition}) IS ${step.operator === "is" ? "" : "NOT "}TRUE`,
        params: [exact, ...(days.length > 0 ? [days] : [])].map((values) =>
          JSON.stringify(values),
        ),
      };
    }
    case "contains":
    case "does-not-contain":
      if (!isText(type)) fail("wrong-type", step.column);
      return {
        condition: `(instr(comparable(${sql}), comparable(?)) > 0) IS ${step.operator === "contains" ? "" : "NOT "}TRUE`,
        params: [step.text],
      };
    default: {
      check(step.value);
      if (isText(type)) fail("wrong-type", step.column);
      const compared = isDay(type, step.value) ? dayOf(sql) : sql;
      return {
        condition: `${compared} ${COMPARISONS[step.operator]} ?`,
        params: [step.value],
      };
    }
  }
};

const compileAggregate = (
  { column, aggregation }: Aggregate,
  find: Find,
  fail: Fail,
): Source => {
  if (column === null) return { sql: "count(*)", type: "number" };
  const { sql, type } = find(column);
  if (aggregation === "count") return { sql: `count(${sql})`, type: "number" };
  const isOrder = aggregation === "min" || aggregation === "max";
  if (!isNumeric(type) && !(isOrder && type === "date"))
    fail("wrong-type", column);
  const name = aggregation === "average" ? "avg" : aggregation;
  return { sql: `${name}(${sql})`, type };
};

/**
 * A month or a year is its first day, so it is still a date. Instants are
 * already in the time zone of the user, so cutting the text is enough.
 */
const compileKey = (
  { column, unit }: GroupKey,
  find: Find,
  fail: Fail,
): Source => {
  const { sql, type } = find(column);
  if (unit === null) return { sql, type };
  if (type !== "date") fail("wrong-type", column);
  return {
    sql:
      unit === "month"
        ? `substr(${sql}, 1, 7) || '-01'`
        : `substr(${sql}, 1, 4) || '-01-01'`,
    type,
  };
};

/** Groups keep the order in which they first appear in the file. */
const compileGroup = (
  { by, aggregates }: GroupStep,
  previous: string,
  find: Find,
  fail: Fail,
): { sql: string; columns: Column[] } => {
  const keys = by.map((key) => ({
    name: key.column,
    ...compileKey(key, find, fail),
  }));
  const outputs = [
    ...keys,
    ...aggregates.map((aggregate) => ({
      name: aggregate.name,
      ...compileAggregate(aggregate, find, fail),
    })),
  ];
  const selected = outputs.map(({ sql }, index) => `${sql} AS c${index}`);
  const grouping =
    keys.length > 0 ? `GROUP BY ${keys.map(({ sql }) => sql).join(", ")}` : "";
  return {
    sql: `SELECT min(position) AS position, ${selected.join(", ")} FROM ${previous} ${grouping}`,
    columns: outputs.map(({ name, type }) => ({ name, type })),
  };
};

const compileSort = (step: SortStep, find: Find): string[] =>
  step.by.map(({ column, direction }) => {
    const { sql, type } = find(column);
    const key = isText(type) ? `sort_key(${sql})` : sql;
    return `${key} ${direction === "ascending" ? "ASC" : "DESC"} NULLS LAST`;
  });

/** Table with the rows of a dataset. `crates/storage` creates it with this name. */
export const rowsTable = ({ rowsId }: Dataset) =>
  `rows_${idSchema.parse(rowsId).replaceAll("-", "").toLowerCase()}`;

/**
 * Translates steps to a single query, where each one reads the previous one.
 * Values are always parameters, and columns go by position, never by name.
 *
 * Exact instants are stored in UTC. Here they become the time in `timeZone`, so a
 * sale at 20:00 in Lima belongs to that day and not to the next one.
 *
 * Throws a `StepError` if a step does not fit the columns it receives.
 */
export const compile = (
  dataset: Dataset,
  steps: readonly Step[],
  timeZone: string,
): Query => {
  let { columns } = dataset;
  const params: SqlValue[] = [];
  const cells = columns.map(({ type, readAs }, index) => {
    const name = `c${index}`;
    const cell = readAs ? `read_as(${name}, '${readAs}')` : name;
    if (type !== "date") return `${cell} AS ${name}`;
    params.push(timeZone);
    // Most dates have no time zone, and calling a function for each is slow.
    return `CASE WHEN ${cell} GLOB '*Z' THEN local_time(${cell}, ?) ELSE ${cell} END AS ${name}`;
  });
  const tables = [
    `SELECT rowid AS position, ${cells.join(", ")} FROM ${rowsTable(dataset)}`,
  ];
  let order: string[] = [];

  for (const [index, step] of steps.entries()) {
    const previous = `s${tables.length - 1}`;
    const received = columns;
    const fail: Fail = (reason, column) => {
      throw new StepError(reason, column, index);
    };
    const find: Find = (name) => {
      const position = received.findIndex((column) => column.name === name);
      const column = received[position];
      return column
        ? { sql: `c${position}`, type: column.type }
        : fail("missing-column", name);
    };
    if (step.kind === "filter") {
      const filter = compileFilter(step, find, fail);
      tables.push(`SELECT * FROM ${previous} WHERE ${filter.condition}`);
      params.push(...filter.params);
    } else if (step.kind === "group") {
      const group = compileGroup(step, previous, find, fail);
      tables.push(group.sql);
      ({ columns } = group);
      order = [];
    } else {
      // The last sort rules, and the earlier ones break its ties.
      order = [...compileSort(step, find), ...order];
    }
  }

  const chain = tables.map((sql, index) => `s${index} AS (${sql})`);
  return {
    columns,
    from: `(WITH ${chain.join(", ")} SELECT * FROM s${tables.length - 1})`,
    params,
    orderBy: [...order, "position"].join(", "),
    key: order.length > 0 ? "position" : undefined,
  };
};
