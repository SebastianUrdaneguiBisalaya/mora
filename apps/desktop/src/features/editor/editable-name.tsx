import { useHotkeys } from "@usehotkeys/react";
import { cn } from "cn";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { MAX_NAME } from "#utils/copy-name";
import { nameSchema } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Input } from "@mora/ui/components/input";

/** The name of a piece or a project, which is edited in its place. */
export function EditableName({
  name,
  label,
  children = name,
  isDoubleClick = false,
  onRename,
  className,
}: {
  name: string;
  /** What the field is called for screen readers. */
  label: string;
  /** What is shown while it is not edited, if it is not only the name. */
  children?: ReactNode;
  /** For places where a click already does something else. */
  isDoubleClick?: boolean;
  /** Only called with a valid name that is not the same. */
  onRename: (name: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  if (isEditing)
    return (
      <NameInput
        name={name}
        label={label}
        onRename={onRename}
        onClose={() => setIsEditing(false)}
      />
    );
  return (
    <Button
      variant="ghost"
      className={cn(
        "h-5 max-w-full min-w-0 justify-start rounded-sm border-0 p-0 hover:bg-transparent hover:underline dark:hover:bg-transparent",
        className,
      )}
      title={name}
      aria-description={t("editor.rename")}
      onClick={(event) => {
        // The keyboard has no double click, and its clicks count as zero.
        if (!isDoubleClick || event.detail === 0) setIsEditing(true);
      }}
      onDoubleClick={() => setIsEditing(true)}
    >
      <span className="truncate">{children}</span>
    </Button>
  );
}

function NameInput({
  name,
  label,
  onRename,
  onClose,
}: {
  name: string;
  label: string;
  onRename: (name: string) => void;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  /** Closing takes the focus away, which would save what was cancelled. */
  const isFinished = useRef(false);
  useEffect(() => input.current?.select(), []);

  const finish = (isSaved: boolean) => {
    if (isFinished.current) return;
    isFinished.current = true;
    const next = nameSchema.safeParse(input.current?.value);
    // Without a name it keeps the one it had.
    if (isSaved && next.success && next.data !== name) onRename(next.data);
    onClose();
  };
  const keys = { element: input, ignoreInputs: false };
  useHotkeys("enter", () => finish(true), keys);
  useHotkeys("escape", () => finish(false), keys);

  return (
    <Input
      ref={input}
      // The canvas must not move while the text is selected.
      className="nodrag nopan h-5 w-56 max-w-full rounded-sm px-1 text-[length:inherit] text-foreground md:text-[length:inherit]"
      aria-label={label}
      defaultValue={name}
      maxLength={MAX_NAME}
      autoComplete="off"
      onBlur={() => finish(true)}
    />
  );
}
