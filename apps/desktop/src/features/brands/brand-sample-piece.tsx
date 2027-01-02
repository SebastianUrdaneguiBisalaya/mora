import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { usePreferences } from "#providers/preferences-provider";
import { useDebounced } from "#shared/hooks/use-debounced";
import { useImageUrl } from "#shared/hooks/use-image-url";
import { displaySvg } from "#utils/display-svg";
import { applyBrand, resolveTheme } from "@mora/chart-themes";
import { type Brand, defaultTheme, type Piece } from "@mora/core";
import { composePiece, type PieceImage } from "@mora/design-system";
import { Skeleton } from "@mora/ui/components/skeleton";

const SAMPLE_ID = "00000000-0000-4000-8000-000000000000";
const SAMPLE_DATE = "2026-01-01T00:00:00.000Z";

async function decodeLogo(url: string): Promise<PieceImage> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return {
    url,
    size: { width: image.naturalWidth, height: image.naturalHeight },
  };
}

/** Live sample piece rendered with the brand's current draft identity. */
export function BrandSamplePiece({ brand }: { brand: Brand }) {
  const { t } = useTranslation();
  const preferences = usePreferences();
  const logoUrl = useImageUrl(brand.showLogoOnExport ? brand.logoId : null);

  // Brief debounce keeps color-picker dragging smooth while still feeling live.
  const settledColors = useDebounced(brand.colors, 80);
  const settledSource = useDebounced(brand.sourceText, 120);

  const { data: url } = useQuery({
    queryKey: [
      "brand-sample",
      brand.name,
      settledColors,
      brand.titleFont,
      brand.textFont,
      settledSource,
      brand.showLogoOnExport,
      logoUrl,
      preferences.language,
      preferences.numberFormat,
      preferences.timeFormat,
    ],
    queryFn: async () => {
      const seen = new Map<string, number>();
      const uniqueName = (raw: string) => {
        const count = seen.get(raw) ?? 0;
        seen.set(raw, count + 1);
        return count === 0 ? raw : `${raw} (${count + 1})`;
      };
      const series = [
        settledColors[0]?.name || t("brands.defaultColorNames.primary"),
        settledColors[1]?.name || t("brands.defaultColorNames.secondary"),
        settledColors[2]?.name || t("brands.defaultColorNames.accent"),
      ]
        .slice(0, Math.min(3, Math.max(1, settledColors.length)))
        .map(uniqueName);
      const values = [
        [24, 31, 29, 38],
        [18, 22, 26, 25],
        [10, 14, 17, 21],
      ];
      const rows = series.flatMap((name, seriesIndex) =>
        (values[seriesIndex] ?? []).map((value, quarter) => [
          `2025-${String(quarter * 3 + 1).padStart(2, "0")}-01`,
          name,
          value,
        ]),
      );

      const piece: Piece = {
        id: SAMPLE_ID,
        projectId: SAMPLE_ID,
        name: null,
        format: { kind: "instagram" },
        frame: { x: 0, y: 0, width: 1080, height: 1350 },
        content: {
          kind: "chart",
          title: t("brands.sampleTitle"),
          subtitle: t("brands.sampleSubtitle"),
          source: settledSource || t("brands.sampleSource"),
          showLogo: brand.showLogoOnExport,
          chart: {
            type: "line",
            datasetId: SAMPLE_ID,
            encodings: {
              x: { column: "Period", aggregation: null },
              y: { column: "Value", aggregation: null },
              color: { column: "Series", aggregation: null },
            },
            options: {},
          },
          notes: [],
          style: {},
        },
        createdAt: SAMPLE_DATE,
        updatedAt: SAMPLE_DATE,
      };

      const base = resolveTheme(defaultTheme, { library: {}, custom: [] });
      const theme = applyBrand(base, defaultTheme, {
        colors: settledColors,
        titleFont: brand.titleFont,
        textFont: brand.textFont,
      });
      const logo =
        brand.showLogoOnExport && logoUrl ? await decodeLogo(logoUrl) : null;
      const { svg } = await composePiece(piece, {
        theme,
        preferences,
        brand: { name: brand.name, logo },
        images: {},
        dataOf: () => ({
          columns: [
            { name: "Period", type: "date" },
            { name: "Series", type: "text" },
            { name: "Value", type: "number" },
          ],
          rows,
        }),
      });
      return displaySvg(svg);
    },
    staleTime: 0,
    placeholderData: (previous) => previous,
    throwOnError: false,
  });

  return (
    <section
      aria-label={t("brands.sample")}
      className="flex min-h-88 items-center justify-center overflow-hidden rounded-xl border bg-paper @[720px]:col-span-5 @[720px]:row-span-2 @[720px]:min-h-0"
    >
      {url ? (
        <img
          src={url}
          alt={t("brands.sample")}
          draggable={false}
          className="size-full object-contain"
        />
      ) : (
        <Skeleton className="size-full rounded-none" />
      )}
    </section>
  );
}
