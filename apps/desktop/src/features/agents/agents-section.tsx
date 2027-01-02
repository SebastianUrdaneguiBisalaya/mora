import { CopyIcon } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useStore } from "zustand";

import { useFormatter } from "#providers/preferences-provider";
import { ConfirmDialog } from "#shared/components/confirm-dialog";
import { SettingRow } from "#shared/components/setting-row";
import type { AgentPermission, AgentSettings } from "@mora/core";
import type { AgentConnection } from "@mora/ipc";
import { Button } from "@mora/ui/components/button";
import { Field, FieldLabel, FieldSet } from "@mora/ui/components/field";
import { Switch } from "@mora/ui/components/switch";

import { PortDialog } from "./port-dialog";
import { retryServer, serverStore } from "./server-store";
import {
  useAgentSettings,
  useRenewKey,
  useTodayActivity,
  useUpdateAgentSettings,
} from "./use-agents";

/** In the order they are shown. */
const permissionNames = [
  "connect",
  "readFiles",
  "edit",
  "export",
  "delete",
] as const satisfies readonly AgentPermission[];

/** The format that most agents read. */
const configurationOf = ({ url, token }: AgentConnection) =>
  JSON.stringify(
    {
      mcpServers: {
        mora: {
          type: "http",
          url,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2,
  );

const useCopy = () => {
  const { t } = useTranslation();
  return (text: string) =>
    void navigator.clipboard.writeText(text).then(
      () => toast.success(t("agents.copied")),
      () => toast.error(t("agents.copyFailed")),
    );
};

/** How agents connect, what they may do and what they did today. */
export function AgentsSection() {
  const { data: settings } = useAgentSettings();
  const server = useStore(serverStore, (state) => state.server);
  const [isChoosingPort, setIsChoosingPort] = useState(false);
  if (!settings) return null;
  const choosePort = () => setIsChoosingPort(true);
  return (
    <>
      {server.status === "on" && (
        <Connection
          connection={server.connection}
          port={settings.port}
          onChangePort={choosePort}
        />
      )}
      {server.status === "failed" && (
        <Failure isPortInUse={server.isPortInUse} onChangePort={choosePort} />
      )}
      <Permissions settings={settings} onConnect={choosePort} />
      <Activity />
      {isChoosingPort && (
        <PortDialog
          settings={settings}
          onClose={() => setIsChoosingPort(false)}
        />
      )}
    </>
  );
}

function Connection({
  connection,
  port,
  onChangePort,
}: {
  connection: AgentConnection;
  port: number;
  onChangePort: () => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const copy = useCopy();
  const { mutate: renew } = useRenewKey();
  const [isRenewing, setIsRenewing] = useState(false);
  const { url, tokenPath: path } = connection;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 rounded-xl border bg-sidebar p-1 pl-4">
        <code
          aria-label={t("agents.address")}
          className="min-w-0 flex-1 truncate font-mono text-[13px] select-text"
        >
          {url}
        </code>
        <Button variant="outline" size="sm" onClick={() => copy(url)}>
          <CopyIcon />
          {t("agents.copy")}
        </Button>
      </div>
      <div className="flex flex-col">
        <SettingRow
          label={t("agents.instructions")}
          hint={t("agents.instructionsHint")}
        >
          <Button onClick={() => copy(t("agents.prompt", { url, path }))}>
            {t("agents.copyInstructions")}
          </Button>
        </SettingRow>
        <SettingRow label={t("agents.manual")} hint={t("agents.manualHint")}>
          <Button
            variant="outline"
            onClick={() => copy(configurationOf(connection))}
          >
            {t("agents.copyConfiguration")}
          </Button>
        </SettingRow>
        <SettingRow
          label={t("agents.port")}
          hint={number(port, { useGrouping: false })}
        >
          <Button variant="outline" onClick={onChangePort}>
            {t("settings.change")}
          </Button>
        </SettingRow>
        <SettingRow label={t("agents.key")} hint={t("agents.keyHint")}>
          <Button variant="outline" onClick={() => setIsRenewing(true)}>
            {t("agents.renew")}
          </Button>
        </SettingRow>
      </div>
      <ConfirmDialog
        title={t("agents.renewTitle")}
        description={t("agents.renewDescription")}
        action={t("agents.renew")}
        open={isRenewing}
        onConfirm={() => renew()}
        onClose={() => setIsRenewing(false)}
      />
    </div>
  );
}

function Failure({
  isPortInUse,
  onChangePort,
}: {
  isPortInUse: boolean;
  onChangePort: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex items-center gap-4 rounded-xl border bg-sidebar p-3 pl-4"
    >
      <p className="flex-1">
        {t(isPortInUse ? "agents.portInUse" : "agents.notStarted")}
      </p>
      <Button variant="outline" size="sm" onClick={retryServer}>
        {t("common.retry")}
      </Button>
      {isPortInUse && (
        <Button variant="outline" size="sm" onClick={onChangePort}>
          {t("agents.changePort")}
        </Button>
      )}
    </div>
  );
}

function Permissions({
  settings,
  onConnect,
}: {
  settings: AgentSettings;
  /** Connecting opens a port, so it is asked first. */
  onConnect: () => void;
}) {
  const { t } = useTranslation();
  const { mutate } = useUpdateAgentSettings();
  const id = useId();
  return (
    <FieldSet aria-label={t("agents.permissions")} className="gap-0">
      {permissionNames.map((name) => (
        <Field
          key={name}
          orientation="horizontal"
          className="h-11 items-center! border-b"
        >
          <FieldLabel htmlFor={`${id}-${name}`} className="font-normal">
            {t(`agents.allow.${name}`)}
          </FieldLabel>
          <Switch
            id={`${id}-${name}`}
            checked={settings[name]}
            // Without connecting, the others mean nothing.
            disabled={name !== "connect" && !settings.connect}
            onCheckedChange={(isAllowed) => {
              if (name === "connect" && isAllowed) onConnect();
              else mutate({ [name]: isAllowed });
            }}
          />
        </Field>
      ))}
    </FieldSet>
  );
}

function Activity() {
  const { t } = useTranslation();
  const { time } = useFormatter();
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useTodayActivity();
  const items = data?.pages.flatMap((page) => page.items);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-heading text-[15px] leading-5 font-medium">
        {t("agents.today")}
      </h3>
      {items?.length === 0 && (
        <p className="text-muted-foreground">{t("agents.noActivity")}</p>
      )}
      <ul className="flex flex-col gap-2">
        {items?.map(({ id, kind, name, project, createdAt }) => (
          <li key={id} className="flex justify-between gap-4">
            <span className="min-w-0 wrap-anywhere">
              {t(`agents.activity.${kind}`, { name, project: project ?? "" })}
            </span>
            <span className="shrink-0 text-muted-foreground">
              {time(createdAt)}
            </span>
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {t("agents.more")}
        </Button>
      )}
    </section>
  );
}
