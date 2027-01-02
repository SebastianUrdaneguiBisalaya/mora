import type { Json } from "./words";

type JsonObject = { [key: string]: Json };

const isObject = (node: Json | undefined): node is JsonObject =>
  typeof node === "object" && node !== null && !Array.isArray(node);

/** The field that colors the layer which joins the shapes with the data. */
const coloredField = (layer: JsonObject): string | null => {
  const { encoding, transform } = layer;
  if (!Array.isArray(transform) || !isObject(encoding)) return null;
  const color = encoding["color"];
  if (!isObject(color) || typeof color["field"] !== "string") return null;
  const { field } = color;
  const hasValues = transform.some((step) => {
    if (!isObject(step) || !isObject(step["from"])) return false;
    const data = step["from"]["data"];
    return (
      isObject(data) &&
      Array.isArray(data["values"]) &&
      data["values"].some(
        (row) => isObject(row) && (row[field] ?? null) !== null,
      )
    );
  });
  return hasValues ? field : null;
};

/** Shapes of the whole map, like its borders, that show no data. */
const isBackdrop = (layer: Json): boolean => {
  if (!isObject(layer) || coloredField(layer)) return false;
  const { mark } = layer;
  return isObject(mark) && mark["type"] === "geoshape";
};

const onlyColored = (layer: JsonObject, field: string): JsonObject => ({
  ...layer,
  transform: [
    ...(Array.isArray(layer["transform"]) ? layer["transform"] : []),
    { filter: `isValid(datum[${JSON.stringify(field)}])` },
  ],
});

/**
 * Keeps only the places with data in a map, which then fills the room of the
 * chart. Without any, the whole map stays.
 */
export const cropMap = (spec: JsonObject, shape: number): JsonObject => {
  const layers = Array.isArray(spec["layer"]) ? spec["layer"] : [spec];
  if (!layers.some((layer) => isObject(layer) && coloredField(layer)))
    return spec;
  const cropped = layers
    .filter((layer) => !isBackdrop(layer))
    .map((layer) => {
      const field = isObject(layer) ? coloredField(layer) : null;
      return isObject(layer) && field ? onlyColored(layer, field) : layer;
    });

  const result: JsonObject = Array.isArray(spec["layer"])
    ? { ...spec, layer: cropped }
    : isObject(cropped[0])
      ? cropped[0]
      : spec;
  if (isObject(result["projection"])) {
    // Without them, Vega fits the map to what is drawn.
    const { fit, center, scale, translate, ...projection } =
      result["projection"];
    result["projection"] = projection;
  }
  // The frame of a region has its shape, which its places may not have.
  const { width, height } = result;
  if (typeof width === "number" && typeof height === "number")
    result["width"] = Math.max(width, Math.round(height * shape));
  return result;
};
