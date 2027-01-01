import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";

const failureSchema = z.object({ code: z.string(), message: z.string() });

/** A native command failed. `code` is stable; `message` is technical and not for the user. */
export class IpcError extends Error {
  override name = "IpcError";

  constructor(
    readonly command: string,
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(`${command}: ${message}`, options);
  }
}

/** Calls a Tauri command and validates its response. */
export const call = async <Schema extends z.ZodType>(
  command: string,
  args: Record<string, unknown>,
  response: Schema,
): Promise<z.output<Schema>> => {
  const result = await invoke<unknown>(command, args).catch(
    (cause: unknown) => {
      const failure = failureSchema.safeParse(cause);
      throw failure.success
        ? new IpcError(command, failure.data.code, failure.data.message, {
            cause,
          })
        : new IpcError(command, "unknown", String(cause), { cause });
    },
  );
  const parsed = response.safeParse(result);
  if (!parsed.success)
    throw new IpcError(command, "invalid-response", parsed.error.message, {
      cause: parsed.error,
    });
  return parsed.data;
};
