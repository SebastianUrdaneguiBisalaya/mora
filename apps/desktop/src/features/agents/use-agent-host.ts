import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { datasetsKey, useDataEngine, useImporter } from "#features/data";
import { nameOf, usePieceActions } from "#features/editor";
import { createProject, projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useFormatter } from "#providers/preferences-provider";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { fileName } from "#utils/file-name";
import type { Id, Piece } from "@mora/core";
import { fileImport, IpcError } from "@mora/ipc";
import { AgentError, type AgentHost } from "@mora/mcp";

import { activityKey } from "./use-agents";

/** What the tools of the agents do in the app, with the same toasts as the user. */
export const useAgentHost = (): AgentHost => {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const navigate = useNavigate();
  const client = useQueryClient();
  const engine = useDataEngine();
  const importer = useImporter();
  const pieces = usePieceActions();
  const showError = useErrorToast();

  const refreshTables = () =>
    Promise.all(
      [datasetsKey, projectsKey].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );

  const openAction = (projectId: Id) => ({
    label: t("agents.toast.open"),
    onClick: () =>
      void navigate({ to: "/projects/$projectId", params: { projectId } }),
  });

  /** In an open project, undoing is in its header. In the others, it is once opened. */
  const showPiece = async (
    title: string,
    piece: Pick<Piece, "projectId" | "name">,
    name: string,
  ) => {
    const { projectId } = piece;
    const project = await (await getDatabase()).projects.get(projectId);
    toast.success(title, {
      description: t("agents.toast.place", {
        name,
        project: project?.name ?? "",
      }),
      action: pieces.isOpen(projectId) ? undefined : openAction(projectId),
    });
  };

  return {
    database: getDatabase,
    engine: () => engine,
    nameOf: (piece) => nameOf(piece, t),

    createProject: async (name) => {
      const project = await createProject(name);
      toast.success(t("agents.toast.project"), {
        description: project.name,
        action: openAction(project.id),
      });
      return project;
    },

    importTable: async ({ projectId, origin, name: given }) => {
      const rowsId = crypto.randomUUID();
      const path = "path" in origin ? origin.path : null;
      const name = given ?? (path ? fileName(path) : t("data.pastedName"));
      try {
        const draft = await importer.read(
          {
            rowsId,
            name,
            path,
            origin: "path" in origin ? { path: origin.path } : origin,
            sheet: "path" in origin ? origin.sheet : null,
          },
          t("data.importing", { name }),
        );
        const { datasets } = await getDatabase();
        const dataset = await datasets.createInProject(projectId, draft);
        const { id, rowCount } = dataset;
        const undo = async () => {
          await datasets.removeFromProject(projectId, id);
          await refreshTables();
        };
        importer.succeed(
          rowsId,
          t("data.added"),
          t("data.addedDescription", {
            name,
            rows: t("data.rows", { count: rowCount, rows: number(rowCount) }),
          }),
          () => void undo().catch(showError),
        );
        await refreshTables();
        return dataset;
      } catch (error) {
        importer.fail(rowsId, name, error);
        if (error instanceof IpcError)
          throw new AgentError(`The table was not added. ${error.message}`, {
            cause: error,
          });
        throw error;
      }
    },

    reportStyle: pieces.reportStyle,

    addImage: async (path) => {
      try {
        const bytes = await fileImport.readImage(path);
        return await pieces.addImage(bytes, fileName(path));
      } catch (error) {
        showError(error);
        throw new AgentError(
          "The image was not added. It must be a PNG or JPEG of 25 MB at most.",
          { cause: error },
        );
      }
    },

    createPiece: async (draft) => {
      const piece = await pieces.create(draft);
      await showPiece(t("agents.toast.created"), piece, nameOf(piece, t));
      return piece;
    },

    updatePiece: async (piece, changes) => {
      const updated = await pieces.update(piece, changes);
      await showPiece(t("agents.toast.edited"), updated, nameOf(updated, t));
      return updated;
    },

    deletePiece: async (piece) => {
      await pieces.remove(piece);
      await showPiece(t("agents.toast.deleted"), piece, nameOf(piece, t));
    },

    exportPieces: pieces.exportPieces,

    record: async (activity) => {
      await (await getDatabase()).agents.record(activity);
      await client.invalidateQueries({ queryKey: activityKey });
    },
  };
};
