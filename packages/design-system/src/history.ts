/** Commands return the piece to select after the repository write succeeds. */
export interface Command {
  undo: () => Promise<string | null>;
  redo: () => Promise<string | null>;
}

/** Edits of the same field closer than this are one for the user, in milliseconds. */
const PAUSE = 1000;

/** Only advance the cursor after a successful write, including on retries. */
export function createHistory() {
  const past: Command[] = [],
    future: Command[] = [];
  let last: { field: string | undefined; at: number } | undefined;
  const move = async (
    from: Command[],
    to: Command[],
    direction: keyof Command,
  ) => {
    const command = from.at(-1);
    if (!command) return undefined;
    const selected = await command[direction]();
    from.pop();
    to.push(command);
    last = undefined;
    return selected;
  };
  return {
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    /** With a `field`, what is typed in it without a pause is undone at once. */
    record(command: Command, field?: string) {
      const now = Date.now();
      const isSame =
        field !== undefined && last?.field === field && now - last.at < PAUSE;
      const previous = isSame ? past.pop() : undefined;
      past.push(
        previous ? { undo: previous.undo, redo: command.redo } : command,
      );
      future.length = 0;
      last = { field, at: now };
    },
    undo: () => move(past, future, "undo"),
    redo: () => move(future, past, "redo"),
  };
}
