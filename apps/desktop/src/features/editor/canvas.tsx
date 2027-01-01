import "./canvas.css";
import { useHotkeys, useHotkeyScope } from "@usehotkeys/react";
import {
  type Node,
  type NodeProps,
  NodeResizer,
  NodeToolbar,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewportStore,
} from "@xyflow/react";
import { MinusIcon, PlusIcon } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import type { Dataset, Frame, Piece, Project } from "@mora/core";
import { firstChart, pieceBounds, resized } from "@mora/design-system";
import { Button } from "@mora/ui/components/button";
import { ButtonGroup } from "@mora/ui/components/button-group";
import { Input } from "@mora/ui/components/input";

import { Hint } from "./hint";
import { PieceTools, TextEditor, useFormatLabel } from "./piece-tools";
import { columnsFor } from "./preview";
import { shortcut, Toolbar } from "./toolbar";
import type { Editor } from "./use-editor";
import { usePreviews } from "./use-previews";

type Props = {
  editor: Editor;
  project: Project;
  datasets?: Dataset[];
  dataset?: Dataset;
  isDataOpen: boolean;
  onDataToggle: () => void;
  onOpenData: (id: string) => void;
};
type Sheet = Node<
  {
    url?: string;
    message?: string;
    label: string;
    custom: boolean;
    single: boolean;
    tools?: ReactNode;
    add: () => void;
  },
  "sheet"
>;

function SheetNode({ data, selected }: NodeProps<Sheet>) {
  const { t } = useTranslation();
  return (
    <>
      {data.url && (
        <img
          src={data.url}
          alt={data.label}
          draggable={false}
          className="pointer-events-none size-full object-fill"
        />
      )}
      {data.message && (
        <NodeToolbar isVisible position={Position.Bottom} offset={-36}>
          <output className="rounded-md bg-card px-2 py-1 text-xs">
            {data.message}
          </output>
        </NodeToolbar>
      )}
      <NodeResizer
        isVisible={selected}
        minWidth={64}
        minHeight={36}
        keepAspectRatio={!data.custom}
      />
      {data.single ? (
        <NodeToolbar isVisible position={Position.Bottom} offset={24}>
          <Button
            variant="ghost"
            className="text-muted-foreground"
            onClick={data.add}
          >
            <PlusIcon />
            {t("editor.add")}
          </Button>
        </NodeToolbar>
      ) : (
        <>
          <NodeToolbar
            isVisible
            align="start"
            offset={6}
            className={
              selected
                ? "text-xs font-medium text-brand"
                : "text-xs font-medium text-muted-foreground"
            }
          >
            {data.label}
          </NodeToolbar>
          {selected && (
            <NodeToolbar isVisible offset={30}>
              {data.tools}
            </NodeToolbar>
          )}
        </>
      )}
    </>
  );
}
const nodeTypes = { sheet: SheetNode };

/** Keep Flow's own keyboard selection and arrow movement. Other keys belong to the editor. */
function ViewControls({ editor }: { editor: Editor }) {
  const { number } = useFormatter();
  const { t } = useTranslation();
  const flow = useReactFlow();
  const width = useViewportStore((s) => s.width),
    height = useViewportStore((s) => s.height);
  const { pieces, selected, single } = editor;
  const fit = useEffectEvent(() => {
    if (!pieces.length) return;
    const { x: left, y: top, width: w, height: h } = pieceBounds(pieces);
    const zoom = Math.max(
      0.05,
      Math.min(1.25, (width - 164) / w, (height - 160) / h),
    );
    void flow.setViewport({
      zoom,
      x: width / 2 - (left + w / 2) * zoom,
      y: height / 2 - (top + h / 2) * zoom,
    });
  });
  const layout = pieces.map((p) => p.id + p.format.kind).join();
  useEffect(() => {
    if (layout && width && height) fit();
  }, [layout, width, height]);
  useHotkeys("mod+z", editor.undo, shortcut);
  useHotkeys(["mod+shift+z", "mod+y"], editor.redo, shortcut);
  useHotkeys("mod+d", editor.duplicate, shortcut);
  useHotkeys(["delete", "backspace"], editor.deletePiece, shortcut);
  useHotkeys(["=", "shift+=", "+"], () => void flow.zoomIn(), shortcut);
  useHotkeys("-", () => void flow.zoomOut(), shortcut);
  useHotkeys("0", () => void flow.fitView({ padding: 0.2 }), shortcut);
  const keys = ["w", "a", "s", "d"];
  useHotkeys(
    keys.map((k) => "shift+" + k),
    (event) => {
      const { x, y, zoom } = flow.getViewport();
      const key = event.key.toLowerCase();
      void flow.setViewport({
        zoom,
        x: x + (key === "a" ? 64 : key === "d" ? -64 : 0),
        y: y + (key === "w" ? 64 : key === "s" ? -64 : 0),
      });
    },
    shortcut,
  );
  useHotkeys(
    keys.map((k) => "alt+" + k),
    (event) => {
      if (!selected) return;
      const key = event.code;
      editor.change(
        selected,
        (p) => {
          const f = p.frame;
          const dx = key === "KeyD" ? 16 : key === "KeyA" ? -16 : 0;
          const dy = key === "KeyS" ? 16 : key === "KeyW" ? -16 : 0;
          return resized(p, {
            ...f,
            width: Math.max(
              64,
              f.width + dx + (p.format.kind === "custom" ? 0 : dy),
            ),
            height: Math.max(36, f.height + dy),
          });
        },
        true,
      );
    },
    { ...shortcut, layout: "physical" },
  );
  return (
    <ButtonGroup className="absolute right-4 bottom-4 z-10 items-center gap-1 rounded-xl border bg-card p-1 shadow-sm">
      <Hint label={t("editor.zoomOut")} hotkey="-">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("editor.zoomOut")}
          onClick={() => void flow.zoomOut()}
        >
          <MinusIcon />
        </Button>
      </Hint>
      <Hint label={t("editor.fit")} hotkey="0">
        <Button
          size="sm"
          variant="ghost"
          className="w-10 px-0 text-[13px]"
          onClick={() => void flow.fitView({ padding: single ? 0.15 : 0.2 })}
        >
          {number(Math.round(editor.view.zoom * 100))} %
        </Button>
      </Hint>
      <Hint label={t("editor.zoomIn")} hotkey="+">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("editor.zoomIn")}
          onClick={() => void flow.zoomIn()}
        >
          <PlusIcon />
        </Button>
      </Hint>
    </ButtonGroup>
  );
}

/** Keep drafts transient until Flow finishes a drag or resize. */
export function Canvas({
  editor,
  project,
  datasets,
  dataset,
  onOpenData,
  isDataOpen,
  onDataToggle,
}: Props) {
  useHotkeyScope("canvas");
  const { t } = useTranslation();
  const { number } = useFormatter();
  const describe = useFormatLabel();
  const { pieces, single, selected, setView } = editor;
  const { drawings, engine, color } = usePreviews(project, pieces, datasets);
  const file = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<{
    piece: Piece;
    frame: Frame;
    finished: boolean;
  }>();
  const frameFor = (piece: Piece) =>
    draft?.piece === piece && (!draft.finished || editor.state === "saving")
      ? draft.frame
      : piece.frame;
  const chart =
    dataset && firstChart(dataset.id, columnsFor(engine, project, dataset));
  const createChart = () => {
    if (chart)
      editor.create({
        kind: "chart",
        chart,
        title: "",
        subtitle: "",
        source: "",
        showLogo: true,
        notes: [],
        style: {},
      });
  };
  const dataId =
    selected?.content.kind === "chart"
      ? selected.content.chart.datasetId
      : undefined;
  const tools = selected && (
    <PieceTools
      key={selected.id}
      editor={editor}
      piece={selected}
      columns={columnsFor(
        engine,
        project,
        datasets?.find((d) => d.id === dataId),
      )}
      openData={onOpenData}
    />
  );
  const nodes: Sheet[] = pieces.map((piece, index) => {
    const frame = frameFor(piece);
    const label = describe(piece.format).label;
    const active = piece === selected;
    return {
      id: piece.id,
      type: "sheet",
      position: { x: frame.x, y: frame.y },
      width: frame.width,
      height: frame.height,
      selected: active,
      ariaLabel: label,
      className: "bg-paper",
      data: {
        ...drawings[index],
        single,
        label,
        custom: piece.format.kind === "custom",
        tools: active ? tools : null,
        add: editor.duplicate,
      },
    };
  });
  const style: CSSProperties & { "--zoom": number } = {
    "--zoom": editor.view.zoom,
  };
  return (
    <ReactFlowProvider>
      <ReactFlow<Sheet>
        className="project-canvas"
        style={style}
        aria-label={t("editor.canvas")}
        ariaLabelConfig={{
          "node.a11yDescription.default": t("editor.keyboard"),
          "node.a11yDescription.ariaLiveMessage": ({ x, y }) =>
            `${number(x)}, ${number(y)}`,
        }}
        nodes={nodes}
        edges={[]}
        nodeTypes={nodeTypes}
        nodesConnectable={false}
        // A single chart stays in the center.
        nodesDraggable={!single}
        deleteKeyCode={null}
        multiSelectionKeyCode={null}
        selectionKeyCode={null}
        minZoom={0.05}
        maxZoom={4}
        panOnScroll
        zoomOnPinch
        zoomOnScroll
        zoomActivationKeyCode={["Control", "Meta"]}
        zoomOnDoubleClick={false}
        onMove={(_, v) => setView({ zoom: v.zoom })}
        onNodesChange={(changes) => {
          for (const change of changes.getByType("select")) {
            if (
              change.selected ||
              (change.id === selected?.id &&
                !changes.getByType("select").some((c) => c.selected))
            )
              setView({
                selection: change.selected ? change.id : null,
                tool: "select",
              });
          }
          const position = changes.getByType("position")[0];
          const size = changes
            .getByType("dimensions")
            .find((c) => c.resizing !== undefined);
          const piece = pieces.find((p) => p.id === (size?.id ?? position?.id));
          if (!piece) return;
          const frame = {
            ...frameFor(piece),
            ...position?.position,
            ...size?.dimensions,
          };
          const finished =
            size?.resizing === false || position?.dragging === false;
          setDraft({ piece, frame, finished });
          if (finished) {
            editor.change(
              piece,
              (p) =>
                size
                  ? resized(p, frame)
                  : { ...p, frame: { ...p.frame, x: frame.x, y: frame.y } },
              true,
            );
          }
        }}
      />
      <ViewControls editor={editor} />
      {single && (
        <div className="absolute top-4 left-1/2 z-10 -translate-x-1/2">
          {tools}
        </div>
      )}
      <Toolbar
        editor={editor}
        isDataOpen={isDataOpen}
        onShape={(shape) => editor.append({ kind: "shape", shape, color })}
        actions={{
          select: () => setView({ tool: "select", selection: null }),
          chart: chart ? createChart : undefined,
          text: () => setView({ tool: "text" }),
          shape: () => setView({ tool: "shape" }),
          image: () => file.current?.click(),
          format: selected ? () => setView({ tool: "format" }) : undefined,
          data: onDataToggle,
        }}
      />
      <Input
        className="hidden"
        ref={file}
        type="file"
        accept="image/png,image/jpeg"
        onChange={(event) => {
          const input = event.currentTarget;
          const image = input.files?.[0];
          if (image) editor.image(image);
          input.value = "";
        }}
      />
      {editor.view.tool === "text" && (
        <TextEditor
          value=""
          close={() => setView({ tool: "select" })}
          save={(text) => editor.append({ kind: "text", text, role: "title" })}
        />
      )}
    </ReactFlowProvider>
  );
}
