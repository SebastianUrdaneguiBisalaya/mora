import {
  Instagram,
  LinkedIn,
  XDark,
  XLight,
} from "@ridemountainpig/svgl-react";

import type { Format } from "@mora/core";
import { layoutOf } from "@mora/design-system";

/** The logo of the network of a format, or a rectangle with its shape. */
export function FormatIcon({ format }: { format: Format }) {
  // The sizes beat those that menus and buttons give to their icons.
  if (format.kind === "x")
    return (
      <>
        <XLight aria-hidden className="size-3.5! dark:hidden" />
        <XDark aria-hidden className="hidden size-3.5! dark:block" />
      </>
    );
  if (format.kind === "linkedin")
    return <LinkedIn aria-hidden className="size-4!" />;
  if (format.kind === "instagram")
    return <Instagram aria-hidden className="size-4!" />;
  const { width, height } = layoutOf(format).size;
  const longest = Math.max(width, height);
  return (
    <span
      aria-hidden
      className="border border-current"
      style={{
        width: (18 * width) / longest,
        height: (18 * height) / longest,
      }}
    />
  );
}
