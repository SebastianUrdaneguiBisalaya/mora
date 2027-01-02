import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";

import { createAgentHandler } from "@mora/mcp";

import { serverStore, startServer, stopServer } from "./server-store";
import { useAgentHost } from "./use-agent-host";
import { useAgentPermissions } from "./use-agents";

/** Answers the agents of the user while the app is open and they allow it. */
export function AgentServer() {
  const { data: permissions } = useAgentPermissions();
  const attempt = useStore(serverStore, (state) => state.attempt);
  // Trying again is starting over.
  return (
    permissions && <Listener key={attempt} isAllowed={permissions.connect} />
  );
}

function Listener({ isAllowed }: { isAllowed: boolean }) {
  const host = useAgentHost();
  // With the language and the time zone of the moment each message arrives.
  const answer = useEffectEvent((request: Request) =>
    createAgentHandler(host)(request),
  );
  useEffect(() => {
    if (isAllowed) startServer((request) => answer(request));
    else stopServer();
  }, [isAllowed]);
  return null;
}
