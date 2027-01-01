import { useEffect, useEffectEvent, useState } from "react";

import { onFileDrop } from "@mora/ipc";

/** Receives files dropped anywhere in the window. Says if they are over it. */
export const useFileDrop = (onDrop: (paths: string[]) => void): boolean => {
  const [isDragging, setIsDragging] = useState(false);
  const handleDrop = useEffectEvent(onDrop);
  useEffect(
    () =>
      onFileDrop({
        onDragChange: setIsDragging,
        onDrop: (paths) => handleDrop(paths),
      }),
    [],
  );
  return isDragging;
};
