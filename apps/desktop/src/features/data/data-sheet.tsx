import { useHotkeys } from "@usehotkeys/react";
import { type ComponentProps, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  Drawer,
  DrawerContent,
  DrawerSwipeHandle,
  DrawerTitle,
} from "@mora/ui/components/drawer";

import { DataDock } from "./data-dock";

/** Heights where the sheet rests, as parts of the window. */
const HEIGHTS = [0.3, 0.55, 0.8, 1];
const DEFAULT_HEIGHT = 0.55;

type DockProps = ComponentProps<typeof DataDock>;

/**
 * The table of a project over the canvas, which keeps its size. Its height
 * changes by dragging the handle, and dragging it down hides it.
 */
export function DataSheet({
  dock,
  onHide,
}: {
  /** `undefined` closes the sheet. */
  dock: Omit<DockProps, "onHide"> | undefined;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const [height, setHeight] = useState(DEFAULT_HEIGHT);

  // Keeps the table in sight while the sheet closes.
  const [shown, setShown] = useState(dock);
  if (dock && dock !== shown) setShown(dock);

  return (
    <Drawer
      open={dock !== undefined}
      onOpenChange={(open) => !open && onHide()}
      // The canvas in sight can still be used.
      modal={false}
      disablePointerDismissal
      snapPoints={HEIGHTS}
      snapPoint={height}
      onSnapPointChange={(next) => {
        if (typeof next === "number") setHeight(next);
      }}
    >
      <DrawerContent
        // It is not a dialog that takes the shortcuts of the screen.
        data-non-modal=""
        // The shortcuts of the canvas keep working when it opens.
        initialFocus={false}
        className="bg-background shadow-lg data-[swipe-axis=y]:[--drawer-content-max-height:100dvh]"
        swipeHandle={
          <Handle height={height} onHeightChange={setHeight} onHide={onHide} />
        }
      >
        <DrawerTitle className="sr-only">{t("data.title")}</DrawerTitle>
        {/* The part below the window is not used, so all rows can be reached. */}
        <div className="h-[calc(100dvh-var(--drawer-snap-point-offset,0px)-0.75rem)] min-h-0">
          {shown && <DataDock {...shown} onHide={onHide} />}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/** The handle in the top center, which the arrows also move. */
function Handle({
  height,
  onHeightChange,
  onHide,
}: {
  height: number;
  onHeightChange: (height: number) => void;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const move = (steps: number) => {
    const next = HEIGHTS[HEIGHTS.indexOf(height) + steps];
    if (next !== undefined) onHeightChange(next);
    else if (steps < 0) onHide();
  };
  const keys = { element, enabled: element !== null };
  useHotkeys("arrowup", () => move(1), keys);
  useHotkeys("arrowdown", () => move(-1), keys);
  return (
    <DrawerSwipeHandle
      ref={setElement}
      aria-hidden={false}
      // A separator that moves, which `hr` is not.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={t("data.resize")}
      aria-valuenow={Math.round(height * 100)}
      aria-valuemin={Math.round(Math.min(...HEIGHTS) * 100)}
      aria-valuemax={100}
      className="items-end justify-center outline-none after:bg-square focus-visible:after:bg-ring"
    />
  );
}
