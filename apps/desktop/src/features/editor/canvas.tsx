import "./canvas.css";
import {
  Background,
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
import { cn } from "cn";
import { MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react";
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
import { Hint } from "#shared/components/hint";
import { useShortcut } from "#shared/hooks/use-shortcut";
import type { Frame, Piece } from "@mora/core";
import { pieceBounds, resized } from "@mora/design-system";
import { Button } from "@mora/ui/components/button";
import { ButtonGroup } from "@mora/ui/components/button-group";
import { Input } from "@mora/ui/components/input";

import { EditableName } from "./editable-name";
import { nameOf } from "./piece-names";
import { PieceTools, TextEditor, useFormatLabel } from "./piece-tools";
import { Toolbar } from "./toolbar";
import type { Editor } from "./use-editor";
import type { Previews } from "./use-previews";

type Props = {
  editor: Editor;
  previews: Previews;
  /** Without tables there is nothing to draw a chart with. */
  hasData: boolean;
  isGalleryOpen: boolean;
  onGallery: (use: "insert" | "change") => void;
  isDataOpen: boolean;
  onDataToggle: () => void;
  isThemesOpen: boolean;
  onThemesToggle: () => void;
  onOpenData: (id: string) => void;
};
type Sheet = Node<
  {
    url?: string;
    message?: string;
    name: string;
    /** Its format and size. */
    format: string;
    custom: boolean;
    single: boolean;
    tools?: ReactNode;
    add: () => void;
    select: () => void;
    rename: (name: string) => void;
  },
  "sheet"
>;

function SheetNode({ data, selected, width }: NodeProps<Sheet>) {
  const { t } = useTranslation();
  return (
    <>
      {data.url && (
        <img
          src={data.url}
          alt={data.name}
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
      <NodeToolbar
        isVisible
        align="start"
        offset={6}
        className={cn(
          "flex items-center gap-2 text-xs",
          selected ? "text-brand" : "text-muted-foreground",
        )}
        // Long names must not cover the piece next to this one.
        style={{ maxWidth: `max(12rem, calc(${width}px * var(--zoom)))` }}
        onClick={data.select}
      >
        <EditableName
          name={data.name}
          label={t("editor.name")}
          isDoubleClick
          onRename={data.rename}
          className="text-xs font-medium hover:text-inherit"
        />
        <span className="shrink-0">{data.format}</span>
      </NodeToolbar>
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
        selected && (
          // Without `nopan` the canvas takes the press of the mouse, and the
          // menus of the tools, which open with it, never do.
          <NodeToolbar isVisible offset={30} className="nopan">
            {data.tools}
          </NodeToolbar>
        )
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
  // Choosing a piece opens its panel, and the others must not move then. A
  // single chart does follow the room there is, to stay in the center.
  const size = single ? `${width} ${height}` : "ready";
  const room = width > 0 && height > 0 ? size : "";
  useEffect(() => {
    if (layout && room) fit();
  }, [layout, room]);
  useShortcut("undo", editor.undo);
  useShortcut("redo", editor.redo);
  useShortcut("duplicate", editor.duplicate);
  useShortcut("deletePiece", editor.deletePiece, {
    // In a panel or in the table these keys are for its controls, not for the piece.
    isEnabled: () => !document.activeElement?.closest("aside,[data-non-modal]"),
  });
  useShortcut("zoomIn", () => void flow.zoomIn());
  useShortcut("zoomOut", () => void flow.zoomOut());
  const fitAll = () => void flow.fitView({ padding: single ? 0.15 : 0.2 });
  const actualSize = () => void flow.zoomTo(1);
  useShortcut("fit", fitAll);
  useShortcut("actualSize", actualSize);
  useShortcut("pan", (event) => {
    const { x, y, zoom } = flow.getViewport();
    const key = event.key.toLowerCase();
    void flow.setViewport({
      zoom,
      x: x + (key === "a" ? 64 : key === "d" ? -64 : 0),
      y: y + (key === "w" ? 64 : key === "s" ? -64 : 0),
    });
  });
  useShortcut(
    "resize",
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
    { layout: "physical" },
  );
  return (
    <ButtonGroup className="absolute right-4 bottom-4 z-10 items-center gap-1 rounded-xl border bg-card p-1 shadow-sm">
      <Hint label={t("editor.zoomOut")} action="zoomOut">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("editor.zoomOut")}
          onClick={() => void flow.zoomOut()}
        >
          <MinusIcon />
        </Button>
      </Hint>
      <Hint label={t("editor.actualSize")} action="actualSize">
        <Button
          size="sm"
          variant="ghost"
          className="w-10 px-0 text-[13px]"
          onClick={actualSize}
        >
          {number(Math.round(editor.view.zoom * 100))} %
        </Button>
      </Hint>
      <Hint label={t("editor.zoomIn")} action="zoomIn">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("editor.zoomIn")}
          onClick={() => void flow.zoomIn()}
        >
          <PlusIcon />
        </Button>
      </Hint>
      <Hint label={t("editor.fit")} action="fit">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("editor.fit")}
          onClick={fitAll}
        >
          <MaximizeIcon />
        </Button>
      </Hint>
    </ButtonGroup>
  );
}

/** Keep drafts transient until Flow finishes a drag or resize. */
export function Canvas({
  editor,
  previews,
  hasData,
  isGalleryOpen,
  onGallery,
  onOpenData,
  isDataOpen,
  onDataToggle,
  isThemesOpen,
  onThemesToggle,
}: Props) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const describe = useFormatLabel();
  const { pieces, single, selected, setView } = editor;
  const { drawings, color } = previews;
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
  const tools = selected && (
    <PieceTools
      key={selected.id}
      editor={editor}
      piece={selected}
      openData={onOpenData}
      openGallery={() => onGallery("change")}
    />
  );
  const nodes: Sheet[] = pieces.map((piece, index) => {
    const frame = frameFor(piece);
    const name = nameOf(piece, t);
    const format = describe(piece.format).label;
    const active = piece === selected;
    return {
      id: piece.id,
      type: "sheet",
      position: { x: frame.x, y: frame.y },
      width: frame.width,
      height: frame.height,
      selected: active,
      ariaLabel: `${name}, ${format}`,
      className: "bg-paper",
      data: {
        url: drawings[index]?.url,
        message: drawings[index]?.message,
        single,
        name,
        format,
        custom: piece.format.kind === "custom",
        tools: active ? tools : null,
        add: () => {
          setView({ selection: piece.id, tool: "select" });
          // The gallery needs a table to draw from.
          if (hasData) onGallery("insert");
          else onDataToggle();
        },
        select: () => setView({ selection: piece.id, tool: "select" }),
        rename: (next) => editor.rename(piece, next),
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
      >
        <Background color="var(--square)" gap={24} size={1.5} />
      </ReactFlow>
      <ViewControls editor={editor} />
      {single && (
        <div className="absolute top-4 left-1/2 z-10 -translate-x-1/2">
          {tools}
        </div>
      )}
      <Toolbar
        editor={editor}
        pressed={{
          data: isDataOpen,
          chart: isGalleryOpen,
          theme: isThemesOpen,
        }}
        onShape={(shape) => editor.append({ kind: "shape", shape, color })}
        actions={{
          select: () => setView({ tool: "select", selection: null }),
          chart: hasData ? () => onGallery("insert") : undefined,
          text: () => setView({ tool: "text" }),
          shape: () => setView({ tool: "shape" }),
          image: () => file.current?.click(),
          format: selected ? () => setView({ tool: "format" }) : undefined,
          data: onDataToggle,
          theme: onThemesToggle,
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
