import { cn } from "cn";

import { useImageUrl } from "#shared/hooks/use-image-url";
import { initials } from "#utils/initials";
import { isLightColor } from "#utils/is-light-color";
import type { Brand } from "@mora/core";

/** Logo of a brand, or its initial over its main color. */
export function BrandMark({
  brand,
  className,
}: {
  brand: Brand;
  className?: string;
}) {
  const logoUrl = useImageUrl(brand.logoId);
  const color = brand.colors[0]?.value ?? "#171717";
  const classes = cn("size-8 shrink-0 rounded-md", className);
  return logoUrl ? (
    <img
      src={logoUrl}
      alt=""
      draggable={false}
      className={cn(classes, "object-contain")}
    />
  ) : (
    <span
      aria-hidden="true"
      className={cn(
        classes,
        "flex items-center justify-center font-heading font-medium",
        isLightColor(color) ? "text-black" : "text-white",
      )}
      // The color belongs to the user's brand and not to the theme.
      style={{ backgroundColor: color }}
    >
      {initials(brand.name)}
    </span>
  );
}
