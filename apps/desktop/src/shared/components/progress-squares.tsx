import { useFormatter } from "#providers/preferences-provider";
import { Progress } from "@mora/ui/components/progress";

/** Progress of a file as 20 squares, with its real percentage. */
export function ProgressSquares({
  done,
  label,
}: {
  /** From 0 to 1. */
  done: number;
  label: string;
}) {
  const { number } = useFormatter();
  const percentage = Math.floor(done * 100);
  const text = `${number(percentage)} %`;
  return (
    <div className="flex items-center gap-3">
      <Progress
        // Only whole squares are painted. The exact value is next to them.
        value={Math.floor(percentage / 5) * 5}
        aria-label={label}
        aria-valuetext={text}
        className="**:data-[slot=progress-indicator]:bg-brand **:data-[slot=progress-indicator]:transition-none **:data-[slot=progress-track]:mask-squares **:data-[slot=progress-track]:rounded-none"
      />
      <span className="text-[0.8125rem] font-medium tabular-nums">{text}</span>
    </div>
  );
}
