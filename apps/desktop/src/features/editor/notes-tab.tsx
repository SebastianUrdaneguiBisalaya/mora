import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, SplineIcon, Trash2Icon, TypeIcon } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { formatCell } from "#features/data";
import { useFormatter } from "#providers/preferences-provider";
import { type Column, type Note, noteSchema } from "@mora/core";
import { anchorsOf, type ComposedPiece, offsetFor } from "@mora/design-system";
import { Button } from "@mora/ui/components/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@mora/ui/components/combobox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from "@mora/ui/components/field";
import { Separator } from "@mora/ui/components/separator";
import { Textarea } from "@mora/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@mora/ui/components/toggle-group";

import { Section, type TabProps } from "./panel-parts";
import { useAutosave } from "./use-autosave";

/** With thousands of points, the list shows these and the rest is searched. */
const MOST_ANCHORS = 100;

const fieldsSchema = noteSchema.pick({
  text: true,
  anchor: true,
  connector: true,
});
const connectors = noteSchema.shape.connector.options;

type Composed = Pick<ComposedPiece, "charts" | "size" | "scale">;
type Anchor = { value: string; label: string; anchor: Note["anchor"] };

/** The notes that explain the data of the chart. */
export function NotesTab({
  content: { notes },
  onEdit,
  revision,
  columns,
  composed,
}: TabProps & {
  revision: number;
  columns: readonly Column[];
  composed: Composed | undefined;
}) {
  const { t } = useTranslation();
  const formatter = useFormatter();
  const [chosen, setChosen] = useState<string>();
  const note = notes.find(({ id }) => id === chosen) ?? notes[0];

  const write = (anchor: Note["anchor"]) =>
    Object.entries(anchor)
      .map(([name, cell]) =>
        formatCell(
          cell,
          columns.find((column) => column.name === name) ?? {
            name,
            type: typeof cell === "number" ? "number" : "text",
          },
          formatter,
        ),
      )
      .join(", ");
  const chart = composed?.charts[0];
  const places = anchorsOf(chart?.marks ?? []);
  const anchors = places.map(({ anchor }): Anchor => ({
    value: JSON.stringify(anchor),
    label: write(anchor),
    anchor,
  }));
  const missing = new Set(chart?.missingNotes);

  const add = () => {
    const place = places.at(-1);
    if (!place || !composed) return;
    const id = crypto.randomUUID();
    onEdit({
      notes: [
        ...notes,
        {
          id,
          text: t("editor.newNote"),
          anchor: place.anchor,
          offset: offsetFor(place.frame, composed.size, composed.scale),
          connector: "curved",
        },
      ],
    });
    setChosen(id);
  };
  return (
    <div className="flex flex-col gap-6">
      <Section
        title={t("editor.tabs.notes")}
        action={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("editor.addNote")}
            disabled={places.length === 0}
            onClick={add}
          >
            <PlusIcon />
          </Button>
        }
      >
        {notes.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t(places.length === 0 ? "editor.noAnchors" : "editor.noNotes")}
          </p>
        ) : (
          <div className="-mx-2 -mt-1 flex flex-col gap-1">
            {notes.map(({ id, text, connector }) => (
              <Button
                key={id}
                variant="ghost"
                aria-pressed={id === note?.id}
                onClick={() => setChosen(id)}
                className="h-9 justify-start px-2 font-normal aria-pressed:bg-muted"
              >
                {connector === "none" ? (
                  <TypeIcon className="text-muted-foreground" />
                ) : (
                  <SplineIcon className="text-muted-foreground" />
                )}
                <span className="truncate">{text}</span>
              </Button>
            ))}
          </div>
        )}
      </Section>
      {note && (
        <>
          <Separator />
          <NoteForm
            key={`${note.id} ${revision}`}
            note={note}
            anchors={anchors}
            current={{
              value: JSON.stringify(note.anchor),
              label: write(note.anchor),
              anchor: note.anchor,
            }}
            isMissing={missing.has(note.id)}
            onSave={(fields) => {
              const place = places.find(
                ({ anchor }) =>
                  JSON.stringify(anchor) === JSON.stringify(fields.anchor),
              );
              const hasMoved =
                JSON.stringify(fields.anchor) !== JSON.stringify(note.anchor);
              onEdit({
                notes: notes.map((one) =>
                  one.id === note.id
                    ? {
                        ...one,
                        ...fields,
                        // In another place, the room may be on the other side.
                        ...(hasMoved &&
                          place &&
                          composed && {
                            offset: offsetFor(
                              place.frame,
                              composed.size,
                              composed.scale,
                            ),
                          }),
                      }
                    : one,
                ),
              });
            }}
            onDelete={() =>
              onEdit({ notes: notes.filter(({ id }) => id !== note.id) })
            }
          />
        </>
      )}
    </div>
  );
}

function NoteForm({
  note: { text, anchor, connector },
  anchors,
  current,
  isMissing,
  onSave,
  onDelete,
}: {
  note: Note;
  anchors: readonly Anchor[];
  current: Anchor;
  isMissing: boolean;
  onSave: (fields: Pick<Note, "text" | "anchor" | "connector">) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const form = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: { text, anchor, connector },
    mode: "onChange",
  });
  useAutosave(form, onSave);
  const {
    register,
    control,
    formState: { errors },
  } = form;
  return (
    <Section
      title={t("editor.selectedNote")}
      action={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("editor.deleteNote")}
          onClick={onDelete}
        >
          <Trash2Icon />
        </Button>
      }
    >
      <Field>
        <FieldLabel htmlFor="note-text" className="text-[13px]">
          {t("editor.text")}
        </FieldLabel>
        <Textarea
          id="note-text"
          rows={2}
          aria-invalid={errors.text !== undefined}
          className="min-h-14 resize-none"
          {...register("text")}
        />
        {errors.text && <FieldError>{t("common.required")}</FieldError>}
      </Field>
      <Controller
        control={control}
        name="anchor"
        render={({ field: { value, onChange } }) => (
          <Field>
            <FieldTitle className="text-[13px]">
              {t("editor.anchor")}
            </FieldTitle>
            <Combobox
              items={anchors}
              limit={MOST_ANCHORS}
              value={
                anchors.find((one) => one.value === JSON.stringify(value)) ??
                current
              }
              isItemEqualToValue={(one: Anchor, other: Anchor) =>
                one.value === other.value
              }
              onValueChange={(next: Anchor | null) => {
                if (next) onChange(next.anchor);
              }}
            >
              <ComboboxInput
                aria-label={t("editor.anchor")}
                className="h-9 w-full"
              />
              <ComboboxContent>
                <ComboboxEmpty>{t("steps.noValues")}</ComboboxEmpty>
                <ComboboxList>
                  {(item: Anchor) => (
                    <ComboboxItem key={item.value} value={item}>
                      {item.label}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
            <FieldDescription className="text-[13px]">
              {t(isMissing ? "editor.anchorMissing" : "editor.anchorHint")}
            </FieldDescription>
          </Field>
        )}
      />
      <Controller
        control={control}
        name="connector"
        render={({ field: { value, onChange } }) => (
          <Field>
            <FieldTitle className="text-[13px]">
              {t("editor.connector")}
            </FieldTitle>
            <ToggleGroup
              aria-label={t("editor.connector")}
              value={[value]}
              spacing={1}
              onValueChange={([next]) => {
                if (next) onChange(next);
              }}
              className="w-full rounded-lg bg-muted p-1"
            >
              {connectors.map((name) => (
                <ToggleGroupItem
                  key={name}
                  value={name}
                  size="sm"
                  className="flex-1 text-[13px] aria-pressed:bg-background aria-pressed:shadow-sm"
                >
                  {t(`editor.connectors.${name}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
        )}
      />
    </Section>
  );
}
