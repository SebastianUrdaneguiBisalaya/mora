import { NotFoundError } from "@mora/database";

/** Something the agent can solve, or tell the user. Its message is for the agent. */
export class AgentError extends Error {
  override name = "AgentError";
}

/** What an agent is told about a failure. Unexpected ones do not give details. */
export const explain = (error: unknown): string => {
  if (error instanceof AgentError) return error.message;
  if (error instanceof NotFoundError)
    return `There is nothing with the id ${error.id} in ${error.table}. It may have been deleted.`;
  console.error(error);
  return "Mora could not do it because of an unexpected error.";
};
