import * as React from "react";

import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[60px] w-full rounded-lg border border-line bg-paper-raised px-3 py-2 text-sm text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink-muted/70 focus-visible:border-nalar/70 focus-visible:ring-2 focus-visible:ring-nalar/15 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
