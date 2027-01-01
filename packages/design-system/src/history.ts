/** Commands return the piece to select after the repository write succeeds. */
export interface Command {
  undo: () => Promise<string | null>;
  redo: () => Promise<string | null>;
}

/** Only advance the cursor after a successful write, including on retries. */
export function createHistory() {
  const past: Command[] = [],
    future: Command[] = [];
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
    return selected;
  };
  return {
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    record(command: Command) {
      past.push(command);
      future.length = 0;
    },
    undo: () => move(past, future, "undo"),
    redo: () => move(future, past, "redo"),
  };
}
