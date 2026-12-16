import { ArrowDown, ArrowUp, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { formatBytes } from "@/lib/pdf/files";

export type SelectedPdf = {id: string; file: File};
export function FileList({items, reorder, disabled, onMove, onRemove}: {
  items: SelectedPdf[]; reorder: boolean; disabled: boolean;
  onMove: (index: number, target: number) => void; onRemove: (id: string) => void;
}) {
  if (!items.length) return null;
  return <ItemGroup aria-label="Selected files" className="divide-y divide-border rounded-xl border border-border">
    {items.map(({id, file}, i) => <Item role="listitem" key={id} className="flex-nowrap rounded-none gap-2 px-2 py-2 sm:gap-3 sm:px-4">
      <ItemMedia className="hidden text-accent-foreground sm:flex"><FileText aria-hidden="true" /></ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="block w-full truncate" title={file.name}>{file.name}</ItemTitle>
        <ItemDescription className="text-xs">{formatBytes(file.size)}</ItemDescription>
      </ItemContent>
      <ItemActions><ButtonGroup aria-label={file.name}>
        {reorder && <>
          <Button variant="ghost" size="icon" className="size-11" aria-label={`Move ${file.name} up`}
            disabled={disabled || i === 0} onClick={() => onMove(i, i - 1)}><ArrowUp aria-hidden="true" /></Button>
          <Button variant="ghost" size="icon" className="size-11" aria-label={`Move ${file.name} down`}
            disabled={disabled || i === items.length - 1} onClick={() => onMove(i, i + 1)}><ArrowDown aria-hidden="true" /></Button>
        </>}
        <Button variant="ghost" size="icon" className="size-11" aria-label={`Remove ${file.name}`}
          disabled={disabled} onClick={() => onRemove(id)}><X aria-hidden="true" /></Button>
      </ButtonGroup></ItemActions>
    </Item>)}
  </ItemGroup>;
}
