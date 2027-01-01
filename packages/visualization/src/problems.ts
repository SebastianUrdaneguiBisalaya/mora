import type { ChartProblem } from "./encodings";

/** The chart does not have the columns it needs. Ask `checkChart` first to avoid it. */
export class ChartError extends Error {
  override name = "ChartError";

  constructor(readonly problems: readonly ChartProblem[]) {
    super(
      `The chart cannot be drawn: ${problems
        .map((problem) =>
          "channel" in problem
            ? `${problem.reason} in ${problem.channel}`
            : problem.reason,
        )
        .join(", ")}`,
    );
  }
}
