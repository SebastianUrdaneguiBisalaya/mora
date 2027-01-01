import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@mora/ui/components/select";

/** A shadcn `Select` built from a list of options. */
export function OptionSelect<Value extends string>({
  label,
  value,
  options,
  onValueChange,
  display,
  disabled,
  className,
}: {
  /** For screen readers. */
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onValueChange: (value: Value) => void;
  /** What the closed field says, if it is not the label of the option. */
  display?: (value: Value) => string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null && next !== value) onValueChange(next);
      }}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue>{display}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
