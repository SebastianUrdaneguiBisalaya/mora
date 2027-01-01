import { type ReactNode, useRef } from "react";

import { readPhoto } from "#utils/read-photo";
import type { NewImage } from "@mora/database";
import { Button } from "@mora/ui/components/button";

/** Lets the user choose a photo, and returns it ready to be stored. */
export function PhotoButton({
  onPhoto,
  onInvalid,
  children,
}: {
  onPhoto: (photo: NewImage) => void;
  /** The file is not an image that can be read. */
  onInvalid: () => void;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="outline" onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        onChange={({ currentTarget }) => {
          const file = currentTarget.files?.[0];
          if (file) void readPhoto(file).then(onPhoto, onInvalid);
          // Otherwise choosing the same file again does nothing.
          currentTarget.value = "";
        }}
      />
    </>
  );
}
