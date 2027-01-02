import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";

import { createAgentHandler } from "@mora/mcp";

import { serverStore, startServer, stopServer } from "./server-store";
import { useAgentHost } from "./use-agent-host";
import { useAgentSettings } from "./use-agents";

/** Answers the agents of the user while the app is open and they allow it. */
export function AgentServer() {
  const { data: settings } = useAgentSettings();
  const attempt = useStore(serverStore, (state) => state.attempt);
  // Trying again is starting over.
  return (
    settings && (
      <Listener
        key={attempt}
        isAllowed={settings.connect}
        port={settings.port}
      />
    )
  );
}

function Listener({ isAllowed, port }: { isAllowed: boolean; port: number }) {
  const host = useAgentHost();
  // With the language and the time zone of the moment each message arrives.
  const answer = useEffectEvent((request: Request) =>
    createAgentHandler(host)(request),
  );
  useEffect(() => {
    if (isAllowed) startServer(port, (request) => answer(request));
    else stopServer();
  }, [isAllowed, port]);
  return null;
}
