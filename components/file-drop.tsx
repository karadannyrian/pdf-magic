import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function FileDrop({multiple, disabled, onSelect}: {
  multiple: boolean; disabled: boolean; onSelect: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [active, setActive] = useState(false);

  return <Empty
    className={cn("border border-primary/35 dark:border-ring/50 bg-background px-4 py-8 md:p-10", active && "border-primary bg-muted dark:border-ring")}
    onDragEnter={event => { event.preventDefault(); depth.current++; if (!disabled) setActive(true); }}
    onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = disabled ? "none" : "copy"; }}
    onDragLeave={() => { if (--depth.current <= 0) {depth.current = 0; setActive(false);} }}
    onDrop={event => {
      event.preventDefault();
      depth.current = 0;
      setActive(false);
      if (!disabled) onSelect(Array.from(event.dataTransfer.files));
    }}
  >
    <Input type="file" ref={input} data-testid="pdf-input" accept=".pdf,application/pdf" multiple={multiple}
      disabled={disabled} className="hidden"
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (files.length) onSelect(files);
      }}/>
    <EmptyHeader>
      <Button variant="outline" className="bg-card text-accent-foreground" disabled={disabled} onClick={() => input.current?.click()}>
        <Upload aria-hidden="true" /> {multiple ? "Choose PDFs" : "Choose a PDF"}
      </Button>
      <EmptyDescription>or drop {multiple ? "PDFs" : "one PDF"} here · 100 MiB total</EmptyDescription>
    </EmptyHeader>
  </Empty>;
}
