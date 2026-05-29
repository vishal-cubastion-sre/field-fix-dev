"use client";

import * as React from "react";

export type TableVariant = "default" | "data";

const TableVariantContext = React.createContext<TableVariant>("default");

export function TableVariantProvider({
  value,
  children,
}: {
  value: TableVariant;
  children: React.ReactNode;
}) {
  return (
    <TableVariantContext.Provider value={value}>
      {children}
    </TableVariantContext.Provider>
  );
}

export function useTableVariant(): TableVariant {
  return React.useContext(TableVariantContext);
}
