import { cn } from "cn";

import shapes from "#shared/assets/squares.json";

const SIDE = 11;

// Each square keeps its identity in every shape, so it travels between them.
const charts = shapes.map((squares) =>
  squares.map(([x = 0, y = 0, highlighted = 0], id) => ({
    id,
    x,
    y,
    highlighted: highlighted === 1,
  })),
);

/**
 * The same 240 squares arranged as bars, lines or a map of South America.
 * `squares.json` has, for each shape, the position of every square and whether
 * it is highlighted.
 */
export function SquaresChart({
  shape,
  viewBox = "0 0 560 520",
  className,
}: {
  shape: number;
  /** Part of the picture to show, when the shape does not fill it. */
  viewBox?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      className={cn("overflow-visible", className)}
    >
      {charts[shape]?.map(({ id, x, y, highlighted }) => (
        <rect
          key={id}
          width={SIDE}
          height={SIDE}
          rx={2.5}
          className={cn(
            "transition-[transform,fill] duration-900 ease-[cubic-bezier(.65,0,.2,1)] motion-reduce:transition-none",
            highlighted ? "fill-brand" : "fill-square",
          )}
          style={{
            transform: `translate(${x}px, ${y}px)`,
            transitionDelay: `${(id * 7) % 260}ms`,
          }}
        />
      ))}
    </svg>
  );
}
