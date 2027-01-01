import { z } from "zod";

import { brandSchema } from "./brand";
import { datasetSchema } from "./dataset";
import { imageSchema } from "./image";
import { pieceSchema } from "./piece";
import { profileSchema } from "./profile";
import { projectSchema } from "./project";
import { defineStored } from "./stored";
import { themeSchema } from "./theme";

/** How each model is stored. Use these, and never `JSON.parse`, to read saved data. */
export const stored = {
  brand: defineStored(brandSchema),
  dataset: defineStored(datasetSchema),
  image: defineStored(imageSchema),
  piece: defineStored(pieceSchema),
  profile: defineStored(profileSchema),
  project: defineStored(projectSchema, [
    (data) => ({ ...z.looseObject({}).parse(data), steps: {} }),
  ]),
  theme: defineStored(themeSchema),
};
