import { z } from "zod";

import { colorSchema, idSchema, nameSchema, utcDateSchema } from "./primitives";

/** Identity the user applies to projects. */
export const brandSchema = z.object({
  id: idSchema,
  name: nameSchema,
  logoId: idSchema.nullable(),
  colors: z.array(z.object({ name: nameSchema, value: colorSchema })).min(1),
  titleFont: z.string().min(1),
  textFont: z.string().min(1),
  /** Default source line of its pieces. Empty when the user does not want one. */
  sourceText: z.string(),
  showLogoOnExport: z.boolean(),
  useInNewProjects: z.boolean(),
  createdAt: utcDateSchema,
  updatedAt: utcDateSchema,
});
export type Brand = z.infer<typeof brandSchema>;
