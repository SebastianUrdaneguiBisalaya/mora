import { useSearch } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { useFormatter, usePreferences } from "#providers/preferences-provider";
import { ProgressSquares } from "#shared/components/progress-squares";
import { releaseNotes } from "@mora/core";
import type { DownloadProgress, NewVersion } from "@mora/ipc";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mora/ui/components/dialog";

import { closeUpdate, openUpdate, updateStore } from "./update-store";
import {
  useDownloadUpdate,
  useFindUpdate,
  useInstalledVersion,
  useInstallUpdate,
  useUpdateSettings,
} from "./use-updates";

/** Once for each time the app opens, not for each time it is turned on. */
let hasLooked = false;

/** Looks for a new version on opening, and offers to download and install it. */
export function UpdateDialog() {
  const { update, isOpen } = useStore(updateStore);
  const { data: settings } = useUpdateSettings();
  const { settings: openSection } = useSearch({ from: "__root__" });
  const { mutate: find } = useFindUpdate({ isAsked: false });
  const install = useInstallUpdate();
  const download = useDownloadUpdate({ onInstall: () => install.mutate() });

  const lookOnce = useEffectEvent((isAllowed: boolean) => {
    if (hasLooked) return;
    hasLooked = true;
    if (isAllowed) find();
  });
  const checkOnOpen = settings?.checkOnOpen;
  useEffect(() => {
    if (checkOnOpen !== undefined) lookOnce(checkOnOpen);
  }, [checkOnOpen]);

  return (
    <Dialog
      // It waits for the settings to close instead of covering them.
      open={isOpen && update.status !== "none" && openSection === undefined}
      onOpenChange={(open) => (open ? openUpdate() : closeUpdate())}
    >
      <DialogContent
        showCloseButton={false}
        className="flex flex-col gap-4 rounded-2xl p-6 sm:max-w-110"
      >
        {update.status === "available" && (
          <Available next={update.next} onDownload={() => download.mutate()} />
        )}
        {update.status === "downloading" && (
          <Downloading next={update.next} progress={update.progress} />
        )}
        {update.status === "ready" && (
          <Ready
            next={update.next}
            isInstalling={install.isPending}
            onInstall={() => install.mutate()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const Title = ({ children }: { children: string }) => (
  <DialogTitle className="text-lg leading-6">{children}</DialogTitle>
);

const Buttons = ({
  close,
  children,
}: {
  close: string;
  children?: React.ReactNode;
}) => (
  <div className="flex justify-end gap-2 pt-2">
    <DialogClose render={<Button variant="ghost" />}>{close}</DialogClose>
    {children}
  </div>
);

function Available({
  next: { version, notes, size },
  onDownload,
}: {
  next: NewVersion;
  onDownload: () => void;
}) {
  const { t } = useTranslation();
  const { fileSize } = useFormatter();
  const { language } = usePreferences();
  const { data: installed = "" } = useInstalledVersion();
  const changes = releaseNotes(notes ?? "", language);
  return (
    <>
      <Title>{t("updates.availableTitle", { version })}</Title>
      <DialogDescription>
        {size === null
          ? t("updates.availableNoSize", { installed })
          : t("updates.available", { installed, size: fileSize(size) })}
      </DialogDescription>
      {changes.length > 0 && (
        <ul className="flex max-h-60 list-disc flex-col gap-1 overflow-y-auto pl-4 wrap-anywhere">
          {changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      )}
      <Buttons close={t("updates.notNow")}>
        <Button onClick={onDownload}>{t("updates.download")}</Button>
      </Buttons>
    </>
  );
}

function Downloading({
  next: { version },
  progress: { received, total },
}: {
  next: NewVersion;
  progress: DownloadProgress;
}) {
  const { t } = useTranslation();
  const { fileSize } = useFormatter();
  const title = t("updates.downloadingTitle", { version });
  return (
    <>
      <Title>{title}</Title>
      <DialogDescription className="tabular-nums">
        {total
          ? t("updates.received", {
              received: fileSize(received),
              total: fileSize(total),
            })
          : fileSize(received)}
      </DialogDescription>
      {!!total && (
        <ProgressSquares done={Math.min(1, received / total)} label={title} />
      )}
      <Buttons close={t("updates.background")} />
    </>
  );
}

function Ready({
  next: { version },
  isInstalling,
  onInstall,
}: {
  next: NewVersion;
  isInstalling: boolean;
  onInstall: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Title>{t("updates.readyTitle", { version })}</Title>
      <DialogDescription>{t("updates.ready")}</DialogDescription>
      <Buttons close={t("updates.later")}>
        <Button disabled={isInstalling} onClick={onInstall}>
          {t("updates.restart")}
        </Button>
      </Buttons>
    </>
  );
}
