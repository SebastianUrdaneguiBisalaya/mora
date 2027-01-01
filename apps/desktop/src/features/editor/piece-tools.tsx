import { zodResolver } from "@hookform/resolvers/zod";
import {
  ChartColumnIcon,
  ChevronDownIcon,
  CopyIcon,
  ProportionsIcon,
  Table2Icon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useFormatter } from "#providers/preferences-provider";
import {
  type Column,
  type Format,
  type Piece,
  type Size,
  sizeSchema,
} from "@mora/core";
import { alternatives, layoutOf, reformat } from "@mora/design-system";
import { Button } from "@mora/ui/components/button";
import { ButtonGroup } from "@mora/ui/components/button-group";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@mora/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";
import { Input } from "@mora/ui/components/input";
import { Label } from "@mora/ui/components/label";
import { Textarea } from "@mora/ui/components/textarea";

import { Hint } from "./hint";
import type { Editor } from "./use-editor";

/** Use identical dimensions in the menu and above each sheet. */
export function useFormatLabel() {
  const { number } = useFormatter();
  const { t } = useTranslation();
  return (format: Format) => {
    const { width, height } = layoutOf(format).size;
    const name = t(`editor.${format.kind}`);
    const dimensions = `${number(width, { useGrouping: false })} × ${number(height, { useGrouping: false })}`;
    return {
      name,
      dimensions,
      label:
        format.kind === "a4" ? t("editor.report") : `${name}, ${dimensions}`,
    };
  };
}

function CustomSize({
  size,
  apply,
  close,
}: {
  size: Size;
  apply: (format: Format) => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(sizeSchema), defaultValues: size });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogTitle>{t("editor.custom")}</DialogTitle>
        <form
          className="grid gap-4"
          onSubmit={handleSubmit((next) => {
            apply({ kind: "custom", size: next });
            close();
          })}
        >
          {(["width", "height"] as const).map((key) => (
            <Label key={key}>
              {t(`editor.${key}`)}
              <Input
                type="number"
                min={1}
                max={10000}
                {...register(key, { valueAsNumber: true })}
              />
              {errors[key] && t("editor.invalid")}
            </Label>
          ))}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit">{t("common.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const textSchema = z.object({ text: z.string().trim().min(1) });
/** A single submission is one undoable text edit. */
export function TextEditor({
  value,
  save,
  close,
}: {
  value: string;
  save: (text: string) => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(textSchema),
    defaultValues: { text: value },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogTitle>{t("editor.edit")}</DialogTitle>
        <form
          className="grid gap-4"
          onSubmit={handleSubmit(({ text }) => {
            save(text);
            close();
          })}
        >
          <Textarea aria-label={t("editor.text")} {...register("text")} />
          {errors.text && t("common.required")}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit">{t("common.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Actions shared by the centered and floating piece toolbars. */
export function PieceTools({
  editor,
  piece,
  columns,
  openData,
}: {
  editor: Editor;
  piece: Piece;
  columns: Column[];
  openData: (id: string) => void;
}) {
  const { t } = useTranslation();
  const describe = useFormatLabel();
  const [custom, setCustom] = useState(false);
  const [editing, setEditing] = useState<string>();
  const { content, format } = piece;
  const chart = content.kind === "chart" ? content.chart : undefined;
  const choices = chart ? alternatives(chart, columns) : [];
  const current = choices.find((type) => type === chart?.type);
  const texts =
    content.kind === "composition"
      ? content.elements.filter((e) => e.kind === "text")
      : [];
  const element = texts.find((e) => e.id === editing);
  const apply = (next: Format) =>
    editor.change(piece, (p) => reformat(p, next));
  const formats: Format[] = [
    { kind: "x" },
    { kind: "linkedin" },
    { kind: "instagram" },
    { kind: "a4" },
    { kind: "custom", size: layoutOf(format).size },
  ];
  return (
    <ButtonGroup
      className="gap-1 rounded-xl border bg-card p-1 shadow-sm [&_button]:text-[13px]"
      aria-label={t("editor.tools")}
    >
      {chart && (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("editor.chart")}
                />
              }
            >
              <ChartColumnIcon />
              {current ? t(`editor.${current}`) : t("editor.chart")}
              <ChevronDownIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {choices.map((type) => (
                <DropdownMenuItem
                  key={type}
                  onClick={() =>
                    editor.change(piece, (p) =>
                      p.content.kind === "chart"
                        ? {
                            ...p,
                            content: {
                              ...p.content,
                              chart: { ...p.content.chart, type, options: {} },
                            },
                          }
                        : p,
                    )
                  }
                >
                  {t(`editor.${type}`)}
                </DropdownMenuItem>
              ))}
              {!choices.length && (
                <DropdownMenuItem disabled>
                  {t("editor.problem")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openData(chart.datasetId)}
          >
            <Table2Icon />
            {t("data.title")}
          </Button>
        </>
      )}
      {texts.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
            <TypeIcon />
            {t("editor.edit")}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            {texts.map((e) => (
              <DropdownMenuItem key={e.id} onClick={() => setEditing(e.id)}>
                <span className="truncate">{e.text}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {element && (
        <TextEditor
          value={element.text}
          close={() => setEditing(undefined)}
          save={(text) =>
            editor.change(piece, (p) =>
              p.content.kind === "composition"
                ? {
                    ...p,
                    content: {
                      ...p.content,
                      elements: p.content.elements.map((e) =>
                        e.id === element.id ? { ...e, text } : e,
                      ),
                    },
                  }
                : p,
            )
          }
        />
      )}
      <DropdownMenu
        open={editor.view.tool === "format"}
        onOpenChange={(open) =>
          editor.setView({ tool: open ? "format" : "select" })
        }
      >
        <Hint label={t("editor.format")} hotkey="f">
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
            <ProportionsIcon />
            {describe(format).name}
            <ChevronDownIcon />
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent className="w-64">
          {formats.map((f) => {
            const { name, dimensions } = describe(f);
            const { width, height } = layoutOf(f).size;
            return (
              <DropdownMenuItem
                key={name}
                className="h-9"
                onClick={() => {
                  if (f.kind === "custom") setCustom(true);
                  else apply(f);
                }}
              >
                <span className="grid size-5 place-items-center">
                  <span
                    className="border border-current"
                    style={{
                      width: (18 * width) / Math.max(width, height),
                      height: (18 * height) / Math.max(width, height),
                    }}
                  />
                </span>
                {name}
                <span className="ml-auto text-[13px] text-muted-foreground">
                  {dimensions}
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {custom && (
        <CustomSize
          size={layoutOf(format).size}
          close={() => setCustom(false)}
          apply={apply}
        />
      )}
      <Hint label={t("projects.duplicate")} hotkey="mod+d">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("projects.duplicate")}
          onClick={editor.duplicate}
        >
          <CopyIcon />
        </Button>
      </Hint>
      <Hint label={t("projects.delete")} hotkey="delete">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("projects.delete")}
          onClick={editor.deletePiece}
        >
          <Trash2Icon />
        </Button>
      </Hint>
    </ButtonGroup>
  );
}
