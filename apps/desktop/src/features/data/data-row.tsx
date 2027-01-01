import { FileJsonIcon, FileSpreadsheetIcon, FileTextIcon } from "lucide-react";

/** A table in the panel, ready or being read. */
export function DataRow({
  name,
  description,
}: {
  name: string;
  description: string;
}) {
  return (
    <li className="flex items-center gap-3 border-b py-3">
      <FileIcon name={name} />
      <div className="min-w-0 flex-1 leading-5">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-[0.8125rem] text-muted-foreground">
          {description}
        </p>
      </div>
    </li>
  );
}

/** Pasted tables have no extension and look like a spreadsheet. */
function FileIcon({ name }: { name: string }) {
  const className = "size-4 shrink-0 text-muted-foreground";
  if (/\.(csv|tsv|txt)$/i.test(name))
    return <FileTextIcon className={className} />;
  if (/\.(json|jsonl|ndjson)$/i.test(name))
    return <FileJsonIcon className={className} />;
  return <FileSpreadsheetIcon className={className} />;
}
