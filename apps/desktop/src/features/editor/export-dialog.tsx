import { zodResolver } from "@hookform/resolvers/zod";
import { FolderIcon } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { OptionSelect } from "#features/data";
import { ConfirmDialog } from "#shared/components/confirm-dialog";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { exportNames } from "@mora/chart-export";
import {
  type ExportFormat,
  exportFormatSchema,
  type Id,
  type Piece,
} from "@mora/core";
import type { ExportChoices } from "@mora/database";
import { chooseExportFolder, fileImport } from "@mora/ipc";
import { Button } from "@mora/ui/components/button";
import { Checkbox } from "@mora/ui/components/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@mora/ui/components/dialog";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@mora/ui/components/item";

import {
  exportOptions,
  initialFormat,
  shortFolder,
  titleOf,
} from "./export-files";
import { useFormatLabel } from "./piece-tools";
import { useExport, useExportChoices } from "./use-export";
import type { Previews } from "./use-previews";

const fieldsSchema = z.object({
  folder: z.string().min(1).nullable(),
  /** By piece. */
  choices: z.record(
    z.string(),
    z.object({ isIncluded: z.boolean(), format: exportFormatSchema }),
  ),
});
type Fields = z.infer<typeof fieldsSchema>;

interface Props {
  pieces: readonly Piece[];
  previews: Previews;
  onClose: () => void;
}

/** Chooses which pieces of a project become files, of which kind and where. */
export function ExportDialog({
  projectId,
  ...props
}: Props & { projectId: Id }) {
  const last = useExportChoices(projectId);
  return last ? <ExportForm {...props} last={last} /> : null;
}

function ExportForm({
  pieces,
  previews,
  onClose,
  last,
}: Props & { last: ExportChoices }) {
  const { t } = useTranslation();
  const describe = useFormatLabel();
  const showError = useErrorToast();
  const { mutate } = useExport();
  /** Files that are already in the folder, until the user decides. */
  const [existing, setExisting] = useState<readonly string[]>([]);

  const initial = (piece: Piece): Fields["choices"][string] => ({
    isIncluded: true,
    format: last.formats[piece.id] ?? initialFormat(piece),
  });
  const form = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: {
      folder: last.folder,
      choices: Object.fromEntries(
        pieces.map((piece) => [piece.id, initial(piece)]),
      ),
    },
  });
  const [folder, choices] = useWatch({
    control: form.control,
    name: ["folder", "choices"],
  });

  const names = exportNames(
    pieces.map((piece) => ({
      title: titleOf(piece, t),
      place: describe(piece.format).name,
    })),
  );
  const rows = pieces.map((piece, index) => {
    const choice = choices[piece.id] ?? initial(piece);
    const { name = "", fileName = "" } = names[index] ?? {};
    const options = exportOptions[choice.format];
    return {
      piece,
      ...choice,
      name,
      url: previews.drawings[index]?.url,
      options,
      file: `${fileName}.${options.format}`,
    };
  });
  const included = rows.filter(({ isIncluded }) => isIncluded);
  const change = (id: Id, next: Fields["choices"][string]) =>
    form.setValue("choices", { ...choices, [id]: next });

  const chooseFolder = async () => {
    const chosen = await chooseExportFolder(folder);
    if (chosen !== null) form.setValue("folder", chosen);
    return chosen;
  };
  const start = (destination: string, replaced: readonly string[]) => {
    mutate({
      id: crypto.randomUUID(),
      choices: {
        folder: destination,
        formats: Object.fromEntries(
          rows.map(({ piece, format }) => [piece.id, format]),
        ),
      },
      jobs: included.map(({ piece, file, options }) => ({
        ...options,
        piece,
        name: file,
        // One that appears later is not replaced, because nobody was asked.
        replace: replaced.includes(file),
        context: () => previews.contextFor(piece),
      })),
    });
    onClose();
  };
  const submit = form.handleSubmit(async () => {
    try {
      const destination = folder ?? (await chooseFolder());
      if (destination === null) return;
      const states = await Promise.all(
        included.map(({ file }) => fileImport.lookAt(`${destination}/${file}`)),
      );
      const found = included
        .filter((_, index) => states[index])
        .map(({ file }) => file);
      if (found.length > 0) setExisting(found);
      else start(destination, []);
    } catch (error) {
      showError(error);
    }
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="rounded-2xl p-6 sm:max-w-160"
      >
        <form
          noValidate
          onSubmit={(event) => void submit(event)}
          className="flex min-w-0 flex-col gap-4"
        >
          <DialogTitle className="text-lg leading-6">
            {t("export.title")}
          </DialogTitle>
          <ul className="-mx-6 flex max-h-[min(26rem,50dvh)] flex-col overflow-y-auto px-6">
            {rows.map(({ piece, name, url, isIncluded, format }) => (
              <PieceRow
                key={piece.id}
                name={name}
                url={url}
                size={
                  piece.format.kind === "a4"
                    ? t("export.page")
                    : describe(piece.format).dimensions
                }
                isIncluded={isIncluded}
                format={format}
                onIncludedChange={(next) =>
                  change(piece.id, { isIncluded: next, format })
                }
                onFormatChange={(next) =>
                  change(piece.id, { isIncluded, format: next })
                }
              />
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
            <span
              className="min-w-0 flex-1 truncate"
              title={folder ?? undefined}
            >
              {folder ? shortFolder(folder) : t("export.noFolder")}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void chooseFolder().catch(showError)}
            >
              {t(folder ? "export.changeFolder" : "export.chooseFolder")}
            </Button>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose render={<Button variant="ghost" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button
              type="submit"
              disabled={included.length === 0 || form.formState.isSubmitting}
            >
              {t("export.action", { count: included.length })}
            </Button>
          </div>
        </form>
        {folder && existing.length > 0 && (
          <ConfirmDialog
            title={t("export.replaceTitle", { count: existing.length })}
            description={t("export.replaceDescription", {
              folder: shortFolder(folder),
              files: existing.join(", "),
            })}
            action={t("export.replace")}
            open
            onConfirm={() => start(folder, existing)}
            onClose={() => setExisting([])}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A piece, if it is exported and as what. */
function PieceRow({
  name,
  url,
  size,
  isIncluded,
  format,
  onIncludedChange,
  onFormatChange,
}: {
  name: string;
  url: string | undefined;
  size: string;
  isIncluded: boolean;
  format: ExportFormat;
  onIncludedChange: (isIncluded: boolean) => void;
  onFormatChange: (format: ExportFormat) => void;
}) {
  const { t } = useTranslation();
  return (
    <Item
      render={<li />}
      className="shrink-0 flex-nowrap gap-4 rounded-none border-0 border-b border-border px-0 py-3"
    >
      <Checkbox
        className="size-5 rounded-md"
        aria-label={t("export.include", { name })}
        checked={isIncluded}
        onCheckedChange={onIncludedChange}
      />
      <ItemMedia className="h-16 w-24 translate-y-0! self-center! rounded-lg bg-workspace">
        {url && (
          <img
            src={url}
            alt=""
            draggable={false}
            className="max-h-14 max-w-20 object-contain"
          />
        )}
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="block w-full truncate leading-5" title={name}>
          {name}
        </ItemTitle>
        <ItemDescription className="text-[13px] leading-5">
          {size}
        </ItemDescription>
      </ItemContent>
      <OptionSelect
        label={t("export.formatOf", { name })}
        value={format}
        options={exportFormatSchema.options.map((value) => ({
          value,
          label: t(`export.formats.${value}`),
        }))}
        onValueChange={onFormatChange}
        className="w-44 data-[size=default]:h-9"
      />
    </Item>
  );
}
