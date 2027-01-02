import { z } from "zod";

import { agentSettingsSchema, DEFAULT_AGENT_PORT } from "./agents";
import { brandSchema } from "./brand";
import { datasetSchema } from "./dataset";
import { imageSchema } from "./image";
import { mapSchema } from "./map";
import { pieceSchema } from "./piece";
import { profileSchema } from "./profile";
import { projectSchema } from "./project";
import { defineStored } from "./stored";
import { themeSchema } from "./theme";
import { typefaceSchema } from "./typeface";
import { updateSettingsSchema } from "./updates";

const datasetV1Schema = z.looseObject({
  source: z.looseObject({ sheet: z.string().nullish() }),
});

/** Files remember every sheet they have, to choose another. */
const addSheets = (data: unknown) => {
  const { source, ...dataset } = datasetV1Schema.parse(data);
  const sheets = source.sheet ? [source.sheet] : [];
  return {
    ...dataset,
    source: source.kind === "file" ? { ...source, sheets } : source,
  };
};

/** How each model is stored. Use these, and never `JSON.parse`, to read saved data. */
export const stored = {
  agentSettings: defineStored(agentSettingsSchema, [
    (data) => ({ ...z.looseObject({}).parse(data), port: DEFAULT_AGENT_PORT }),
  ]),
  brand: defineStored(brandSchema),
  dataset: defineStored(datasetSchema, [addSheets]),
  image: defineStored(imageSchema),
  map: defineStored(mapSchema),
  typeface: defineStored(typefaceSchema),
  piece: defineStored(pieceSchema, [
    (data) => ({ ...z.looseObject({}).parse(data), name: null }),
  ]),
  profile: defineStored(profileSchema),
  project: defineStored(projectSchema, [
    (data) => ({ ...z.looseObject({}).parse(data), steps: {} }),
    (data) => ({ ...z.looseObject({}).parse(data), themeDraft: null }),
  ]),
  theme: defineStored(themeSchema, [
    (data) => ({ ...z.looseObject({}).parse(data), library: null }),
  ]),
  updateSettings: defineStored(updateSettingsSchema),
};
