import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[background-color,color,box-shadow,transform] duration-150 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 outline-none focus-visible:ring-2 focus-visible:ring-nalar/60 focus-visible:ring-offset-2 focus-visible:ring-offset-paper active:translate-y-px",
  {
    variants: {
      variant: {
        default:
          "bg-nalar text-paper-raised shadow-[0_1px_0_rgba(20,32,26,0.18),0_6px_16px_-10px_rgba(20,80,58,0.7)] hover:bg-nalar-deep",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[#e0d7c5] border border-transparent",
        outline:
          "border border-line-strong bg-transparent text-ink hover:bg-paper-raised hover:border-line-strong",
        ghost: "text-ink-soft hover:bg-paper-sunk hover:text-ink",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-[#933927] shadow-[0_1px_0_rgba(20,32,26,0.15)]",
        link: "text-nalar-deep underline underline-offset-4 hover:text-nalar",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-[13px]",
        lg: "h-11 rounded-xl px-6 text-[15px]",
        icon: "size-9",
        "icon-sm": "size-8 rounded-md",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
