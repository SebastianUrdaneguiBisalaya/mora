import { createStore } from "zustand";

import { type DownloadProgress, type NewVersion, updates } from "@mora/ipc";

/** The new version of this session. Closing the app forgets it. */
type UpdateState =
  | { status: "none" }
  | { status: "available"; next: NewVersion }
  | { status: "downloading"; next: NewVersion; progress: DownloadProgress }
  | { status: "ready"; next: NewVersion };

export const updateStore = createStore<{
  update: UpdateState;
  /** The download goes on while the dialog is closed. */
  isOpen: boolean;
}>(() => ({ update: { status: "none" }, isOpen: false }));

const setUpdate = (update: UpdateState) => updateStore.setState({ update });

export const openUpdate = () => updateStore.setState({ isOpen: true });
export const closeUpdate = () => updateStore.setState({ isOpen: false });

/** Looks for a new version and offers it. Returns whether there is one. */
export const findUpdate = async () => {
  const next = await updates.check();
  const { status } = updateStore.getState().update;
  // What is being downloaded, or already is, stays.
  if (status === "none" || status === "available")
    setUpdate(next ? { status: "available", next } : { status: "none" });
  const isFound = updateStore.getState().update.status !== "none";
  if (isFound) openUpdate();
  return isFound;
};

/** Downloads the version that was offered. If it fails, it can be tried again. */
export const downloadUpdate = async () => {
  const { update } = updateStore.getState();
  if (update.status !== "available") return;
  const { next } = update;
  setUpdate({
    status: "downloading",
    next,
    progress: { received: 0, total: next.size },
  });
  try {
    await updates.download((progress) => {
      if (updateStore.getState().update.status === "downloading")
        setUpdate({ status: "downloading", next, progress });
    });
    setUpdate({ status: "ready", next });
  } catch (error) {
    setUpdate(update);
    throw error;
  }
};
