import type { z } from "zod";

import {
  type AgentPermission,
  type Column,
  type Dataset,
  type Id,
  nextOffset,
  type Page,
  type PageRequest,
  pageRequestSchema,
  type Piece,
  type Project,
} from "@mora/core";
import { keepValidSteps } from "@mora/data-engine";
import { type Database, NotFoundError } from "@mora/database";
import { arrangeReport, layoutOf } from "@mora/design-system";
import { chartGroups, chartSpec } from "@mora/visualization";

import { buildChart } from "./charts";
import {
  type ChangeChart,
  changeChartContent,
  changeElements,
  describeElement,
  findElement,
  replaceElements,
} from "./elements";
import { AgentError } from "./errors";
import type { AgentHost } from "./host";
import { inputs } from "./inputs";

/** A permission that a tool needs, besides the one to connect. */
type Permission = Exclude<AgentPermission, "connect">;

/** An operation that agents can ask for. */
export interface Tool {
  name: string;
  title: string;
  description: string;
  input: z.ZodType;
  needs: readonly Permission[];
  /** `input` was already checked with its schema. */
  run: (input: unknown, host: AgentHost) => Promise<unknown>;
}

const define = <Schema extends z.ZodType>({
  run,
  ...tool
}: Omit<Tool, "input" | "run"> & {
  input: Schema;
  run: (
    input: z.output<Schema>,
    host: AgentHost,
    db: Database,
  ) => Promise<unknown>;
}): Tool => ({
  ...tool,
  run: async (input, host) =>
    run(tool.input.parse(input), host, await host.database()),
});

/** A page as agents read it, with where the next one starts. */
const toPage = <T, R>(page: Page<T>, describe: (item: T) => R) => ({
  items: page.items.map(describe),
  total: page.total,
  nextOffset: nextOffset(page),
});

const slice = <T>(items: readonly T[], request: PageRequest): Page<T> => {
  const { offset, limit } = pageRequestSchema.parse(request);
  return {
    items: items.slice(offset, offset + limit),
    offset,
    total: items.length,
  };
};

const getProject = async (db: Database, id: Id): Promise<Project> => {
  const project = await db.projects.get(id);
  if (!project) throw new NotFoundError("projects", id);
  return project;
};

/** A piece with its project, which could have been deleted before it. */
const getPiece = async (db: Database, id: Id) => {
  const piece = await db.pieces.get(id);
  if (!piece) throw new NotFoundError("pieces", id);
  return { piece, project: await getProject(db, piece.projectId) };
};

/** A table of a project, as the charts see it: after what the user did to it. */
const getTable = async (
  db: Database,
  host: AgentHost,
  project: Project,
  datasetId: Id,
) => {
  const dataset = project.datasetIds.includes(datasetId)
    ? await db.datasets.get(datasetId)
    : null;
  if (!dataset) throw new NotFoundError("datasets", datasetId);
  const steps = keepValidSteps(dataset, project.steps[datasetId] ?? []);
  return { dataset, steps, columns: host.engine().columnsOf(dataset, steps) };
};

const describeColumns = (columns: readonly Column[]) =>
  columns.map(({ name, type }) => ({ name, type }));

const describeDataset = ({ id, name, rowCount, columns }: Dataset) => ({
  datasetId: id,
  name,
  rowCount,
  columns: describeColumns(columns),
});

/** A piece without the detail of its elements, for lists. */
const summarizePiece = (piece: Piece, host: AgentHost) => {
  const { id, projectId, format, content } = piece;
  const base = { pieceId: id, projectId, name: host.nameOf(piece), format };
  if (content.kind === "composition")
    return {
      ...base,
      kind: content.kind,
      elements: content.elements.map(({ kind }) => kind),
    };
  const { title, subtitle, source, chart } = content;
  return { ...base, kind: content.kind, title, subtitle, source, chart };
};

const describePiece = (piece: Piece, host: AgentHost) => {
  const { format, content } = piece;
  const summary = summarizePiece(piece, host);
  return content.kind === "composition"
    ? {
        ...summary,
        size: layoutOf(format).size,
        elements: content.elements.map(describeElement),
      }
    : summary;
};

/** Changes charts with the tables of a project. */
const chartChanger =
  (db: Database, host: AgentHost, project: Project): ChangeChart =>
  async (chart, { datasetId = chart.datasetId, ...request }) => {
    const { columns } = await getTable(db, host, project, datasetId);
    return buildChart(request, datasetId, columns, chart);
  };

/** A piece that must have elements. */
const getComposition = async (db: Database, id: Id) => {
  const { piece, project } = await getPiece(db, id);
  if (piece.content.kind !== "composition")
    throw new AgentError("This piece is a single chart: use edit_piece.");
  return { piece, project, elements: piece.content.elements };
};

const chartTypes = Object.entries(chartGroups).flatMap(([group, types]) =>
  types.map((type) => ({ type, group, ...chartSpec(type) })),
);

/** Everything agents can do, in the order they usually need it. */
export const tools: readonly Tool[] = [
  define({
    name: "list_projects",
    title: "List projects",
    description:
      "Lists the projects of the user, the last edited first. A project has tables and the pieces made with them.",
    input: inputs.listProjects,
    needs: [],
    run: async (query, _, db) =>
      toPage(
        await db.projects.list(query),
        ({ project: { id, name, updatedAt }, pieceCount }) => ({
          projectId: id,
          name,
          pieceCount,
          updatedAt,
        }),
      ),
  }),
  define({
    name: "list_datasets",
    title: "List tables",
    description: "Lists the tables of a project, with their columns and types.",
    input: inputs.listInProject,
    needs: [],
    run: async ({ projectId, ...request }, _, db) => {
      await getProject(db, projectId);
      const datasets = await db.datasets.listByProject(projectId);
      return toPage(slice(datasets, request), describeDataset);
    },
  }),
  define({
    name: "read_rows",
    title: "Read rows",
    description:
      "Reads rows of a table as the charts see them, with the filters, groups and order of the user. Each row has its cells in the order of columns.",
    input: inputs.readRows,
    needs: [],
    run: async ({ projectId, datasetId, ...request }, host, db) => {
      const project = await getProject(db, projectId);
      const table = await getTable(db, host, project, datasetId);
      const rows = await host
        .engine()
        .readRows(table.dataset, table.steps, request);
      return {
        columns: describeColumns(table.columns),
        ...toPage(rows, (row) => row),
      };
    },
  }),
  define({
    name: "list_pieces",
    title: "List pieces",
    description:
      "Lists the pieces of a project: its charts, and the compositions that join several elements.",
    input: inputs.listInProject,
    needs: [],
    run: async ({ projectId, ...request }, host, db) => {
      await getProject(db, projectId);
      const pieces = await db.pieces.listByProject(projectId);
      return toPage(slice(pieces, request), (piece) =>
        summarizePiece(piece, host),
      );
    },
  }),
  define({
    name: "get_piece",
    title: "Read a piece",
    description:
      "Reads what a piece has. In a composition, each element with its id, and its place in pixels of the page.",
    input: inputs.getPiece,
    needs: [],
    run: async ({ pieceId }, host, db) =>
      describePiece((await getPiece(db, pieceId)).piece, host),
  }),
  define({
    name: "list_chart_types",
    title: "List chart types",
    description:
      "Lists the types of chart, with the channels each one has, the types of column they take and its options.",
    input: inputs.listChartTypes,
    needs: [],
    run: (request) =>
      Promise.resolve(toPage(slice(chartTypes, request), (type) => type)),
  }),
  define({
    name: "create_project",
    title: "Create a project",
    description: "Creates an empty project.",
    input: inputs.createProject,
    needs: ["edit"],
    run: async ({ name }, host) => {
      const project = await host.createProject(name);
      await host.record({
        kind: "project-created",
        name: project.name,
        project: null,
      });
      return { projectId: project.id, name: project.name };
    },
  }),
  define({
    name: "import_file",
    title: "Import a file",
    description:
      "Adds the table of a CSV, Excel or JSON file to a project. Only use a file the user pointed you to.",
    input: inputs.importFile,
    needs: ["readFiles", "edit"],
    run: async ({ projectId, path, sheet = null }, host, db) => {
      const project = await getProject(db, projectId);
      const dataset = await host.importTable({
        projectId,
        origin: { path, sheet },
        name: null,
      });
      await host.record({
        kind: "file-read",
        name: dataset.name,
        project: project.name,
      });
      return describeDataset(dataset);
    },
  }),
  define({
    name: "add_table",
    title: "Add a table",
    description:
      "Adds a table written as CSV to a project. For data that is in the conversation and not in a file.",
    input: inputs.addTable,
    needs: ["edit"],
    run: async ({ projectId, name, text }, host, db) => {
      const project = await getProject(db, projectId);
      const dataset = await host.importTable({
        projectId,
        origin: { text },
        name,
      });
      await host.record({
        kind: "table-added",
        name: dataset.name,
        project: project.name,
      });
      return describeDataset(dataset);
    },
  }),
  define({
    name: "create_chart",
    title: "Create a chart",
    description:
      "Creates a chart from a table of a project. Without type or encodings, Mora chooses them.",
    input: inputs.createChart,
    needs: ["edit"],
    run: async (input, host, db) => {
      const { projectId, datasetId, title = "", subtitle = "" } = input;
      const project = await getProject(db, projectId);
      const { columns } = await getTable(db, host, project, datasetId);
      const chart = buildChart(input, datasetId, columns);
      const brand = project.brandId
        ? await db.brands.get(project.brandId)
        : null;
      const piece = await host.createPiece({
        projectId,
        name: input.name ?? null,
        format: input.format ?? { kind: "x" },
        content: {
          kind: "chart",
          chart,
          title,
          subtitle,
          source: input.source ?? brand?.sourceText ?? "",
          showLogo: true,
          notes: [],
          style: {},
        },
      });
      await host.record({
        kind: "piece-created",
        name: host.nameOf(piece),
        project: project.name,
      });
      return describePiece(piece, host);
    },
  }),
  define({
    name: "edit_piece",
    title: "Edit a piece",
    description:
      "Changes only the given fields of a piece. In a composition, only its name and format.",
    input: inputs.editPiece,
    needs: ["edit"],
    run: async ({ pieceId, name, format, ...changes }, host, db) => {
      const { piece, project } = await getPiece(db, pieceId);
      const { content } = piece;
      const hasContent = Object.values(changes).some(
        (value) => value !== undefined,
      );
      if (!hasContent && name === undefined && format === undefined)
        throw new AgentError("Say at least one field to change.");

      if (hasContent && content.kind !== "chart")
        throw new AgentError(
          "This piece is a composition. Here only its name and format can be changed: use edit_elements for the rest.",
        );
      const next =
        hasContent && content.kind === "chart"
          ? await changeChartContent(
              content,
              changes,
              chartChanger(db, host, project),
            )
          : undefined;
      const updated = await host.updatePiece(piece, {
        ...(name !== undefined && { name }),
        ...(format !== undefined && { format }),
        ...(next !== undefined && { content: () => next }),
      });
      await host.record({
        kind: "piece-edited",
        name: host.nameOf(updated),
        project: project.name,
      });
      return describePiece(updated, host);
    },
  }),
  define({
    name: "create_report",
    title: "Create a report",
    description:
      "Creates an A4 page with a title, texts and charts from the tables of a project. Mora arranges them, with the theme and the brand of the project.",
    input: inputs.createReport,
    needs: ["edit"],
    run: async ({ projectId, name = null, ...report }, host, db) => {
      const project = await getProject(db, projectId);
      const charts = await Promise.all(
        report.charts.map(
          async ({ datasetId, title = "", subtitle = "", ...request }) => {
            const { columns } = await getTable(db, host, project, datasetId);
            return {
              kind: "chart" as const,
              chart: buildChart(request, datasetId, columns),
              title,
              subtitle,
              source: "",
              showLogo: false,
              notes: [],
              style: {},
            };
          },
        ),
      );
      const { tokens, brand, source } = await host.reportStyle(project);
      const { content, fits } = await arrangeReport(
        {
          brand,
          label: report.label ?? "",
          title: report.title,
          introduction: report.introduction ?? "",
          charts,
          closing: report.closing ?? null,
          source: report.source ?? source,
        },
        tokens,
      );
      if (!fits)
        throw new AgentError(
          "It does not fit in one page. Use shorter texts or fewer charts, or make two reports.",
        );
      const piece = await host.createPiece({
        projectId,
        name,
        format: { kind: "a4" },
        content,
      });
      await host.record({
        kind: "piece-created",
        name: host.nameOf(piece),
        project: project.name,
      });
      return describePiece(piece, host);
    },
  }),
  define({
    name: "edit_elements",
    title: "Edit elements",
    description:
      "Changes texts, charts and places inside a composition, like a report. Only the given fields change, and the user undoes them together. If a text gets longer, move what is under it.",
    input: inputs.editElements,
    needs: ["edit"],
    run: async ({ pieceId, changes }, host, db) => {
      const { piece, project, elements } = await getComposition(db, pieceId);
      const { tokens } = await host.reportStyle(project);
      const changed = await changeElements(
        elements,
        changes,
        piece.format,
        tokens,
        chartChanger(db, host, project),
      );
      const updated = await host.updatePiece(piece, {
        content: replaceElements(changed),
      });
      await host.record({
        kind: "piece-edited",
        name: host.nameOf(updated),
        project: project.name,
      });
      return describePiece(updated, host);
    },
  }),
  define({
    name: "replace_image",
    title: "Replace an image",
    description:
      "Changes an image of a composition for a PNG or JPEG file. Only use a file the user pointed you to.",
    input: inputs.replaceImage,
    needs: ["readFiles", "edit"],
    run: async ({ pieceId, elementId, path, alternativeText }, host, db) => {
      const { piece, project, elements } = await getComposition(db, pieceId);
      const item = findElement(elements, elementId);
      if (item.kind !== "image")
        throw new AgentError(
          `The element ${elementId} is of kind "${item.kind}", not an image.`,
        );
      const imageId = await host.addImage(path);
      const updated = await host.updatePiece(piece, {
        content: replaceElements([
          // The description of the one before would not be true.
          { ...item, imageId, alternativeText: alternativeText ?? "" },
        ]),
      });
      await host.record({
        kind: "piece-edited",
        name: host.nameOf(updated),
        project: project.name,
      });
      return describePiece(updated, host);
    },
  }),
  define({
    name: "delete_piece",
    title: "Delete a piece",
    description:
      "Deletes a piece. Only if the user asked for it. They can undo it in Mora.",
    input: inputs.deletePiece,
    needs: ["delete"],
    run: async ({ pieceId }, host, db) => {
      const { piece, project } = await getPiece(db, pieceId);
      await host.deletePiece(piece);
      await host.record({
        kind: "piece-deleted",
        name: host.nameOf(piece),
        project: project.name,
      });
      return { pieceId, deleted: true };
    },
  }),
  define({
    name: "export_pieces",
    title: "Export pieces",
    description:
      "Writes pieces of a project to files of this computer. It never replaces a file that is already there.",
    input: inputs.exportPieces,
    needs: ["export"],
    run: async ({ projectId, pieceIds, format, folder }, host, db) => {
      const project = await getProject(db, projectId);
      const all = await db.pieces.listByProject(projectId);
      const pieces = [...new Set(pieceIds)].map((id) => {
        const piece = all.find((one) => one.id === id);
        if (!piece) throw new NotFoundError("pieces", id);
        return piece;
      });
      const destination = folder ?? (await db.exports.get(projectId)).folder;
      if (destination === null)
        throw new AgentError(
          "The user has not chosen a folder yet. Ask them for one and send it in folder.",
        );
      const files = await host.exportPieces({
        project,
        pieces,
        format,
        folder: destination,
      });
      for (const [index, { status }] of files.entries()) {
        const piece = pieces[index];
        if (piece && status === "written")
          // In order, as they were written.
          // oxlint-disable-next-line no-await-in-loop
          await host.record({
            kind: "piece-exported",
            name: host.nameOf(piece),
            project: project.name,
          });
      }
      return { folder: destination, files };
    },
  }),
];
