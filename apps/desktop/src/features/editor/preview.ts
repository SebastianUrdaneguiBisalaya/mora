import { readOwnMap } from "#features/maps";
import { getDatabase } from "#lib/database";
import { displaySvg } from "#utils/display-svg";
import { imageUrl } from "#utils/read-photo";
import { applyBrand, resolveTheme } from "@mora/chart-themes";
import type { Chart, Dataset, Piece, Project, ThemeTokens } from "@mora/core";
import { readAllPages } from "@mora/core";
import type { DataEngine } from "@mora/data-engine";
import { keepValidSteps } from "@mora/data-engine";
import {
  composePiece,
  pieceBounds,
  type PieceContext,
  type PieceImage,
} from "@mora/design-system";
import { chartSteps, libraryThemes, ownMapId } from "@mora/visualization";

/** Refuse an oversized plot instead of presenting an incomplete one. */
export const maxRows = 20000;
/** Distinguish a large result from missing or incompatible data. */
export class TooManyRows extends Error {}

const stepsFor = (project: Project, dataset: Dataset) =>
  keepValidSteps(dataset, project.steps[dataset.id] ?? []);

/** Choose encodings from the same transformed columns the data dock shows. */
export function columnsFor(
  engine: DataEngine,
  project: Project,
  dataset?: Dataset,
) {
  return dataset ? engine.columnsOf(dataset, stepsFor(project, dataset)) : [];
}

async function readImage(id: string): Promise<PieceImage> {
  const image = await (await getDatabase()).images.get(id);
  if (!image) throw new Error("Missing image");
  const picture = new Image();
  picture.src = imageUrl(image);
  await picture.decode();
  return {
    url: picture.src,
    size: { width: picture.naturalWidth, height: picture.naturalHeight },
  };
}

/** Resolve the project's own references without listing unrelated themes or brands. */
export async function identity({ brandId, theme }: Project) {
  const db = await getDatabase();
  const custom =
    theme.origin === "custom" ? await db.themes.get(theme.id) : null;
  const brand = brandId ? await db.brands.get(brandId) : null;
  const resolved = resolveTheme(theme, {
    library: libraryThemes,
    custom: custom ? [custom] : [],
  });
  return {
    theme: applyBrand(resolved, theme, brand),
    brand: brand
      ? {
          name: brand.name,
          logo: brand.logoId ? await readImage(brand.logoId) : null,
        }
      : null,
    /** What a new chart says about its data. */
    source: brand?.sourceText ?? "",
  };
}

type Style = Awaited<ReturnType<typeof identity>>;

/** The same with the changes to the theme that are not saved yet, if there are. */
export const withDraft = (style: Style, tokens?: ThemeTokens): Style =>
  tokens ? { ...style, theme: { ...style.theme, tokens } } : style;

/** What a piece is drawn with, on the canvas and in a file. */
export async function contextOf(
  piece: Piece,
  project: Project,
  datasets: Dataset[],
  engine: DataEngine,
  preferences: PieceContext["preferences"],
  style: Style,
): Promise<PieceContext> {
  const images: Record<string, PieceImage> = {};
  if (piece.content.kind === "composition")
    await Promise.all(
      piece.content.elements.map(async (item) => {
        if (item.kind === "image")
          images[item.imageId] = await readImage(item.imageId);
      }),
    );
  async function dataOf(chart: Chart) {
    const dataset = datasets.find((d) => d.id === chart.datasetId);
    if (!dataset) throw new Error("Missing dataset");
    const steps = [...stepsFor(project, dataset), ...chartSteps(chart)];
    const columns = engine.columnsOf(dataset, steps);
    const rows = await readAllPages(async (request) => {
      const page = await engine.readRows(dataset, steps, request);
      if (page.total > maxRows) throw new TooManyRows();
      return page;
    });
    const mapId = ownMapId(chart);
    return { columns, rows, map: mapId ? await readOwnMap(mapId) : null };
  }
  return { ...style, images, preferences, dataOf };
}

/** Render only when the piece's content or its dependencies change. */
export async function preview(piece: Piece, context: Promise<PieceContext>) {
  const { svg, charts, size, scale } = await composePiece(piece, await context);
  return {
    url: displaySvg(svg),
    charts,
    size,
    scale,
    failed: charts.some((c) => c.problems.length),
    isMapMissing: charts.some((c) =>
      c.problems.some(({ reason }) => reason === "missing-map"),
    ),
    warning: charts.some((c) => c.warnings.length || c.missingNotes.length),
  };
}

/** Keep project lists small even with embedded photographs and fonts. */
export async function thumbnail(pieces: Piece[], urls: string[]) {
  const { x: left, y: top, width, height } = pieceBounds(pieces);
  const scale = 512 / Math.max(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const images = await Promise.all(
    urls.map(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    }),
  );
  pieces.forEach(({ frame }, i) => {
    const image = images[i];
    if (image)
      ctx.drawImage(
        image,
        (frame.x - left) * scale,
        (frame.y - top) * scale,
        frame.width * scale,
        frame.height * scale,
      );
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvas.width} ${canvas.height}"><image width="100%" height="100%" href="${canvas.toDataURL()}"/></svg>`;
}
