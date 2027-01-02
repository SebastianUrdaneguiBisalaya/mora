import type { Json } from "./words";

/** Whether a part of a specification colors a map with no places. */
const hasNoPlaces = (node: { [key: string]: Json }): boolean =>
  Array.isArray(node.transform) &&
  node.transform.some((step) => {
    if (step === null || typeof step !== "object" || Array.isArray(step))
      return false;
    return (
      "lookup" in step && JSON.stringify(step.from).includes('"values":[]')
    );
  });

/**
 * Centers a map that crosses the 180th meridian, like Russia's. Otherwise its
 * two ends would be at the two sides of an empty world.
 */
export const centerMap = (
  spec: { [key: string]: Json },
  center: number | null,
): { [key: string]: Json } =>
  center === null ||
  spec.projection === null ||
  typeof spec.projection !== "object" ||
  Array.isArray(spec.projection)
    ? spec
    : {
        ...spec,
        projection: { ...spec.projection, rotate: [-center, 0, 0] },
      };

/**
 * Removes the legend of a map where no place was recognized. Nothing has a
 * color, so its scale has no numbers and Vega would write `NaN`.
 */
export const withoutEmptyLegend = (node: Json): Json => {
  if (Array.isArray(node)) return node.map(withoutEmptyLegend);
  if (node === null || typeof node !== "object") return node;
  const { encoding } = node;
  if (
    hasNoPlaces(node) &&
    encoding !== null &&
    typeof encoding === "object" &&
    !Array.isArray(encoding)
  ) {
    const { color } = encoding;
    if (color !== null && typeof color === "object" && !Array.isArray(color))
      return {
        ...node,
        encoding: { ...encoding, color: { ...color, legend: null } },
      };
  }
  return Array.isArray(node.layer)
    ? { ...node, layer: node.layer.map(withoutEmptyLegend) }
    : node;
};
