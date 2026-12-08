import { ArrowDown, ArrowUp, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/pdf/files";

export type SelectedPdf = {id: string; file: File};
export function FileList({items, reorder, disabled, onMove, onRemove}: {
  items: SelectedPdf[]; reorder: boolean; disabled: boolean;
  onMove: (index: number, target: number) => void; onRemove: (id: string) => void;
}) {
  if (!items.length) return null;
  return <ol aria-label="Selected files" className="divide-y divide-border rounded-xl border border-border">
    {items.map(({id, file}, i) => <li key={id} className="flex items-center gap-2 px-2 py-2 sm:gap-3 sm:px-4">
      <FileText className="hidden size-5 shrink-0 text-muted-foreground sm:block" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold" title={file.name}>{file.name}</p>
        <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
      </div>
      <div className="flex shrink-0">
        {reorder && <>
          <Button variant="ghost" className="size-11 px-0" aria-label={`Move ${file.name} up`}
            disabled={disabled || i === 0} onClick={() => onMove(i, i - 1)}><ArrowUp aria-hidden="true" /></Button>
          <Button variant="ghost" className="size-11 px-0" aria-label={`Move ${file.name} down`}
            disabled={disabled || i === items.length - 1} onClick={() => onMove(i, i + 1)}><ArrowDown aria-hidden="true" /></Button>
        </>}
        <Button variant="ghost" className="size-11 px-0" aria-label={`Remove ${file.name}`}
          disabled={disabled} onClick={() => onRemove(id)}><X aria-hidden="true" /></Button>
      </div>
    </li>)}
  </ol>;
}
