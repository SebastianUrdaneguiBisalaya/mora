import { toast } from "sonner";
import { z } from "zod";

import { ProgressSquares } from "#shared/components/progress-squares";
import { readPhoto } from "#utils/read-photo";

/** Report the bytes actually read before decoding and storing a photograph. */
export async function readCanvasImage(file: File, title: string) {
  const input = z.file().mime(["image/png", "image/jpeg"]).parse(file);
  const id = crypto.randomUUID();
  const progress = (done: number) =>
    toast(title, {
      id,
      duration: Infinity,
      dismissible: false,
      description: <ProgressSquares done={done} label={title} />,
    });
  progress(0);
  try {
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("progress", (event) => {
        if (event.lengthComputable && event.total)
          progress(event.loaded / event.total);
      });
      reader.addEventListener("load", () => {
        if (reader.result instanceof ArrayBuffer) resolve(reader.result);
        else reject(new Error("Invalid image"));
      });
      reader.addEventListener("error", () =>
        reject(reader.error ?? new Error("Failed to read image")),
      );
      reader.readAsArrayBuffer(input);
    });
    progress(1);
    return await readPhoto(new Blob([bytes], { type: input.type }), false);
  } finally {
    toast.dismiss(id);
  }
}
