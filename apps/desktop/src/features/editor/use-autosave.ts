import { useEffect, useEffectEvent } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";

/** Shorter than the pause between two edits, longer than the one between two keys. */
const TYPING_PAUSE = 200;

/** Saves a form while it is filled, when its values are valid. */
export const useAutosave = <Values extends FieldValues>(
  form: UseFormReturn<Values>,
  onSave: (values: Values) => void,
) => {
  const submit = useEffectEvent(() => {
    void form.handleSubmit(onSave)();
  });
  const { subscribe } = form;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      timer = undefined;
      submit();
    };
    const stop = subscribe({
      formState: { values: true },
      callback: () => {
        clearTimeout(timer);
        timer = setTimeout(save, TYPING_PAUSE);
      },
    });
    return () => {
      stop();
      // The last words are not lost when another piece is selected.
      if (timer !== undefined) {
        clearTimeout(timer);
        save();
      }
    };
  }, [subscribe]);
};
