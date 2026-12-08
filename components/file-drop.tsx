import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function FileDrop({multiple, disabled, onSelect}: {
  multiple: boolean; disabled: boolean; onSelect: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [active, setActive] = useState(false);

  return <div
    className={cn("rounded-xl border border-dashed border-border bg-background px-5 py-7 text-center", active && "border-primary bg-muted")}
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
    <input type="file" ref={input} data-testid="pdf-input" accept=".pdf,application/pdf" multiple={multiple}
      disabled={disabled} className="hidden"
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (files.length) onSelect(files);
      }}/>
    <Button variant="outline" disabled={disabled} onClick={() => input.current?.click()}>
      <Upload aria-hidden="true" /> {multiple ? "Choose PDFs" : "Choose a PDF"}
    </Button>
    <p className="mt-2 text-sm text-muted-foreground">or drop {multiple ? "PDFs" : "one PDF"} here · 100 MiB total</p>
  </div>;
}
