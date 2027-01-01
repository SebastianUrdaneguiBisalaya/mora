import { z } from "zod";

const envelopeSchema = z.object({
  version: z.number().int().positive(),
  data: z.unknown(),
});

/** Turns data of one version into data of the next one. */
export type Migration = (data: unknown) => unknown;

/** Reads and writes one model as versioned JSON. */
export interface StoredFormat<T> {
  /** Version written by this release. */
  version: number;
  /** Checks a value that may not be valid yet. Throws if it is not. */
  validate: (value: unknown) => T;
  /** Validates a value and returns its JSON. */
  serialize: (value: T) => string;
  /** Reads JSON of this version or an older one. Throws if it is not valid. */
  parse: (json: string) => T;
}

/** The data was written by a later release of Mora, so reading it could lose information. */
export class NewerVersionError extends Error {
  override name = "NewerVersionError";

  constructor(
    readonly found: number,
    readonly supported: number,
  ) {
    super(`Stored version ${found} is newer than ${supported}`);
  }
}

/**
 * Defines how a model is stored. The first migration goes from version 1 to 2,
 * and so on, so the current version is always one more than their number.
 *
 * To change a stored model, edit its schema and append a migration. Never edit
 * or remove an existing one: there is data out there that still needs it.
 */
export const defineStored = <Schema extends z.ZodType>(
  schema: Schema,
  migrations: readonly Migration[] = [],
): StoredFormat<z.output<Schema>> => {
  const version = migrations.length + 1;
  return {
    version,
    validate: (value) => schema.parse(value),
    serialize: (value) =>
      JSON.stringify({ version, data: schema.parse(value) }),
    parse: (json) => {
      const stored = envelopeSchema.parse(JSON.parse(json));
      if (stored.version > version)
        throw new NewerVersionError(stored.version, version);
      const data = migrations
        .slice(stored.version - 1)
        .reduce((previous, migrate) => migrate(previous), stored.data);
      return schema.parse(data);
    },
  };
};
