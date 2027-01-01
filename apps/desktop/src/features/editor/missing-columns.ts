import type { ColumnType } from "@mora/core";
import type { ChartProblem } from "@mora/visualization";

const isFigure = (type: ColumnType) =>
  type === "number" || type === "percentage";

/** The kinds of columns that a chart needs and the data does not have. */
export const missingColumns = (problems: readonly ChartProblem[]) => [
  ...new Set(
    problems.map((problem) => {
      if (problem.reason === "few-measures") return "figures" as const;
      if (!("accepts" in problem)) return "any" as const;
      const { accepts } = problem;
      if (accepts.every(isFigure)) return "figure" as const;
      if (accepts.every((type) => type === "date")) return "date" as const;
      if (accepts.every((type) => type === "text" || type === "place"))
        return "text" as const;
      return accepts.includes("text") ? ("any" as const) : ("scale" as const);
    }),
  ),
];
