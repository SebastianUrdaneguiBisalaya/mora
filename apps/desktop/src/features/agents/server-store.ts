import { createStore } from "zustand";

import { type AgentConnection, agentServer, IpcError } from "@mora/ipc";

type AnswerAgent = Parameters<typeof agentServer.start>[1];

/** Whether agents can connect now. It is not in the database: it ends with the app. */
type ServerState =
  | { status: "off" }
  | { status: "on"; connection: AgentConnection }
  | { status: "failed"; isPortInUse: boolean };

export const serverStore = createStore<{
  server: ServerState;
  /** Goes up to start again after a failure. */
  attempt: number;
}>(() => ({ server: { status: "off" }, attempt: 0 }));

const setServer = (server: ServerState) => serverStore.setState({ server });

/** Each one waits for the earlier one, or stopping could end before starting. */
let last: Promise<void> = Promise.resolve();
const inOrder = (work: () => Promise<ServerState>) => {
  last = last
    .then(work)
    .catch((error: unknown): ServerState => {
      console.error(error);
      return {
        status: "failed",
        isPortInUse: error instanceof IpcError && error.code === "port-in-use",
      };
    })
    .then(setServer);
};

export const startServer = (port: number, answer: AnswerAgent) =>
  inOrder(async () => ({
    status: "on",
    connection: await agentServer.start(port, answer),
  }));

export const stopServer = () =>
  inOrder(async () => {
    await agentServer.stop();
    return { status: "off" };
  });

export const retryServer = () =>
  serverStore.setState(({ attempt }) => ({ attempt: attempt + 1 }));

/** Changes the key, also in what the user can copy. */
export const renewKey = async () => {
  const token = await agentServer.renewToken();
  const { server } = serverStore.getState();
  if (server.status === "on")
    setServer({ ...server, connection: { ...server.connection, token } });
};
