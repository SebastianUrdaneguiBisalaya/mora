import { Channel } from "@tauri-apps/api/core";
import { z } from "zod";

import { call } from "./call";

const messageSchema = z.object({
  id: z.number().int().positive(),
  headers: z.array(z.tuple([z.string(), z.string()])),
  body: z.string(),
});

const connectionSchema = z.object({
  url: z.url(),
  token: z.string().min(1),
  tokenPath: z.string().min(1),
});

/** What an agent needs to connect: an address, a key and the file that has it. */
export type AgentConnection = z.infer<typeof connectionSchema>;

const portCheckSchema = z.object({
  isFree: z.boolean(),
  /** The next free one, if it is taken and there is one. */
  suggestion: z.number().int().nullable(),
});

/** Answers a message of an agent, as a web server would. */
export type AnswerAgent = (request: Request) => Promise<Response>;

const answerWith = async (
  answer: AnswerAgent,
  url: string,
  message: unknown,
) => {
  const { id, headers, body } = messageSchema.parse(message);
  const reply = await answer(
    new Request(url, { method: "POST", headers, body }),
  )
    .then(async (response) => ({
      status: response.status,
      contentType: response.headers.get("content-type"),
      body: await response.text(),
    }))
    .catch((error: unknown) => {
      console.error(error);
      return { status: 500, contentType: null, body: "" };
    });
  await call("agent_server_answer", { id, answer: reply }, z.null());
};

/** The address where agents connect, which Rust listens to. */
export const agentServer = {
  /** Starts to listen, or moves to another port. If it fails, nothing changes. */
  start: (port: number, answer: AnswerAgent): Promise<AgentConnection> => {
    const onMessage = new Channel<unknown>((message) => {
      // The address only has to be valid: there is a single one.
      answerWith(answer, "http://127.0.0.1/mcp", message).catch(console.error);
    });
    return call("agent_server_start", { port, onMessage }, connectionSchema);
  },
  /** Looks whether a port can be used. The one Mora already uses can. */
  checkPort: (port: number) =>
    call("agent_server_check_port", { port }, portCheckSchema),
  /** Stops listening. */
  stop: async () => {
    await call("agent_server_stop", {}, z.null());
  },
  /** Replaces the key and returns the new one. The earlier one stops working. */
  renewToken: () => call("agent_server_renew_token", {}, z.string().min(1)),
};
