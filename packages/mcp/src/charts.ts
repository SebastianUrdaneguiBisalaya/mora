import type { Chart, Column, Id } from "@mora/core";
import {
  type ChartProblem,
  chartSpec,
  checkChart,
  fillChart,
  invalidOptions,
  isDrawable,
  suggestChart,
} from "@mora/visualization";

import { AgentError } from "./errors";

/** What an agent says about a chart. What it leaves out, Mora chooses. */
export type ChartRequest = Partial<
  Pick<Chart, "type" | "encodings" | "options">
>;

const describeProblem = (problem: ChartProblem): string => {
  switch (problem.reason) {
    case "missing-channel":
      return `"${problem.channel}" needs a column of type ${problem.accepts.join(" or ")}`;
    case "missing-column":
      return `the column of "${problem.channel}" does not exist`;
    case "wrong-type":
      return `"${problem.channel}" only takes columns of type ${problem.accepts.join(" or ")}`;
    case "few-measures":
      return "it needs at least two more columns with numbers";
    case "no-data":
      return "no row has a value in every column it needs";
    case "missing-map":
      return "the user deleted its map: set the option region to another one";
    case "circular-flow":
      return "the flow goes back to where it came from";
    default:
      return "this type cannot be drawn";
  }
};

const describeColumns = (columns: readonly Column[]) =>
  columns.map(({ name, type }) => `"${name}" (${type})`).join(", ");

/**
 * The chart that an agent asked for, or an `AgentError` that says what is wrong
 * with it, so a chart that cannot be drawn is never stored.
 */
export const buildChart = (
  { type: wanted, encodings, options }: ChartRequest,
  datasetId: Id,
  columns: readonly Column[],
  previous?: Chart,
): Chart => {
  const type =
    wanted ?? previous?.type ?? suggestChart(datasetId, columns)?.type;
  if (!type || !isDrawable(type))
    throw new AgentError(
      "No chart fits this table. Say a type of list_chart_types.",
    );

  const unknown = invalidOptions(type, options ?? {}).filter(
    // The map of the user that the chart already has, sent back as it was read.
    (name) => name !== "region" || options?.region !== previous?.options.region,
  );
  if (unknown.length > 0)
    throw new AgentError(
      `These options are not valid for "${type}": ${unknown.join(", ")}. It takes: ${JSON.stringify(chartSpec(type).options)}`,
    );

  const filled = fillChart(type, datasetId, columns, previous);
  const isSame = previous?.type === type && previous.datasetId === datasetId;
  const chart: Chart = {
    ...filled,
    encodings: encodings ?? (isSame ? previous.encodings : filled.encodings),
    options: { ...filled.options, ...options },
  };

  const channels = new Set(
    chartSpec(type).channels.map(({ channel }) => channel),
  );
  const extra = Object.keys(chart.encodings).filter(
    (name) => ![...channels].some((channel) => channel === name),
  );
  if (extra.length > 0)
    throw new AgentError(
      `"${type}" does not have these channels: ${extra.join(", ")}. It has: ${[...channels].join(", ")}`,
    );
  const problems = checkChart(chart, columns);
  if (problems.length > 0)
    throw new AgentError(
      `A "${type}" chart cannot be drawn like this: ${problems.map(describeProblem).join("; ")}. Columns of the table: ${describeColumns(columns)}`,
    );
  return chart;
};
