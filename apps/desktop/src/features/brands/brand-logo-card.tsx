import { cn } from "cn";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useImageUrl } from "#shared/hooks/use-image-url";
import { isLightColor } from "#utils/is-light-color";
import type { Brand } from "@mora/core";
import type { NewImage } from "@mora/database";
import { Button } from "@mora/ui/components/button";

import { LogoError, readLogo } from "./read-logo";

/** Hero card displaying the brand's logo and name over its main color. */
export function BrandLogoCard({
  brand,
  onLogo,
  busy = false,
}: {
  brand: Brand;
  onLogo: (logo: NewImage) => void;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const logoUrl = useImageUrl(brand.logoId);
  const background = brand.colors[0]?.value ?? "#171717";
  const isLight = isLightColor(background);

  const handleFile = async (file: File) => {
    try {
      onLogo(await readLogo(file));
    } catch (error) {
      if (error instanceof LogoError) {
        if (error.code === "too-large-raster")
          toast.error(t("brands.logoTooLarge", { size: "5 MB" }));
        else if (error.code === "too-large-svg")
          toast.error(t("brands.logoTooLarge", { size: "512 KB" }));
        else if (error.code === "invalid-svg")
          toast.error(t("brands.logoInvalidSvg"));
        else toast.error(t("brands.logoError"));
      } else {
        toast.error(t("brands.logoError"));
      }
    }
  };

  return (
    <section
      className={cn(
        "relative flex min-h-56 items-center justify-center overflow-hidden rounded-xl p-6 @[720px]:col-span-7 @[720px]:min-h-0",
        isLight ? "text-black" : "text-white",
      )}
      // The background color belongs to the user's brand, not the app theme.
      style={{ backgroundColor: background }}
    >
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => input.current?.click()}
        className="absolute top-3 right-3 h-7 border-border/50 bg-background/90 text-foreground hover:bg-background"
      >
        {t("brands.changeLogo")}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,.png,.jpg,.jpeg,.svg"
        hidden
        onChange={({ currentTarget }) => {
          const file = currentTarget.files?.[0];
          if (file) void handleFile(file);
          currentTarget.value = "";
        }}
      />
      <div className="flex max-w-full flex-wrap items-center justify-center gap-4">
        {logoUrl && (
          <img
            src={logoUrl}
            alt=""
            draggable={false}
            className="max-h-20 max-w-60 shrink-0 object-contain"
          />
        )}
        <span className="truncate font-heading text-[44px] leading-tight font-medium tracking-tight">
          {brand.name}
        </span>
      </div>
    </section>
  );
}
