import type { ComponentProps } from "react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4",
  { variants: { variant: {
    default: "bg-primary text-primary-foreground hover:bg-primary-hover",
    outline: "border border-border bg-card text-foreground hover:bg-muted",
    ghost: "text-foreground hover:bg-muted",
  } }, defaultVariants: { variant: "default" } }
);
export function Button({className, variant, type = "button", ...props}: ComponentProps<"button"> & {variant?: "default" | "outline" | "ghost"}) {
  return <button type={type} className={cn(buttonVariants({variant}), className)} {...props}/>;
}
