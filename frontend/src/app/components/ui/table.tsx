"use client";

import * as React from "react";

import { TableVariantProvider, useTableVariant, type TableVariant } from "./table-context";
import { cn } from "./utils";

export type { TableVariant };

type TableProps = React.ComponentProps<"table"> & {
  /** When false, renders only the `<table>` so a parent can own scrolling (e.g. fixed-height Figma frame). */
  withScrollContainer?: boolean;
  /** `data` = app-standard data grid (header #F5F6F8, zebra rows, 8×12px cell padding). */
  variant?: TableVariant;
};

function Table({
  className,
  withScrollContainer = true,
  variant = "default",
  ...props
}: TableProps) {
  const tableEl = (
    <table
      data-slot="table"
      className={cn(
        "w-full caption-bottom text-sm",
        variant === "data" &&
          "border-collapse bg-white [&_tbody>tr:nth-child(odd)]:bg-white [&_tbody>tr:nth-child(even)]:bg-[#FAFAFA]",
        className,
      )}
      {...props}
    />
  );

  const wrapped = (
    <TableVariantProvider value={variant}>{tableEl}</TableVariantProvider>
  );

  if (!withScrollContainer) {
    return wrapped;
  }
  return (
    <div
      data-slot="table-container"
      className={cn(
        "relative w-full overflow-x-auto",
        variant === "data" && "bg-white",
      )}
    >
      {wrapped}
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  const v = useTableVariant();
  return (
    <thead
      data-slot="table-header"
      className={cn(
        "[&_tr]:border-b",
        v === "data" &&
          "border-b border-[#E7E7E7] bg-[#F5F6F8] [&_tr]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  const v = useTableVariant();
  return (
    <tbody
      data-slot="table-body"
      className={cn(v === "default" && "[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "bg-muted/50 border-t font-medium [&>tr]:last:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  const v = useTableVariant();
  return (
    <tr
      data-slot="table-row"
      className={cn(
        v === "default" &&
          "border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted",
        v === "data" &&
          "border-b border-[#E7E7E7] transition-colors hover:bg-[#F5F6F8] data-[inactive=true]:opacity-70 data-[inactive=true]:hover:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  const v = useTableVariant();
  return (
    <th
      data-slot="table-head"
      className={cn(
        v === "default" &&
          "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        v === "data" &&
          "border-r border-[#E7E7E7] px-3 py-2 text-left align-middle text-sm font-medium text-[#6A7282] whitespace-nowrap last:border-r-0 [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  const v = useTableVariant();
  return (
    <td
      data-slot="table-cell"
      className={cn(
        v === "default" &&
          "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        v === "data" &&
          "border-r border-[#E7E7E7] px-3 py-2 align-middle text-sm font-normal text-[#364153] whitespace-nowrap last:border-r-0 [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
