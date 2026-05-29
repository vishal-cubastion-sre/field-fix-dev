import * as React from "react";

import { cn } from "../ui/utils";

/** Outer route wrapper — matches Common.css `.page-container` */
export function PageContainer({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("min-h-0 w-full bg-transparent p-0", className)} {...props} />
  );
}

/** Centered max-width content — matches Common.css `.page-content` */
export function PageContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("mx-auto w-full max-w-[1400px]", className)} {...props} />
  );
}

/**
 * White panel shell used across user management & field-fix lists
 * (ManageUsers.css `.user-management-wrapper`).
 */
export function PagePanel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "min-h-[calc(100vh-160px)] w-full rounded-[10px] border border-border bg-card p-4 shadow-[0_2px_8px_rgba(0,0,0,0.04)]",
        className,
      )}
      {...props}
    />
  );
}

export type PageHeaderProps = Omit<React.HTMLAttributes<HTMLDivElement>, "title"> & {
  title: React.ReactNode;
  /** Shown under the title with leading › (Common.css `.breadcrumb`) */
  breadcrumb?: React.ReactNode;
  /** Optional right column (e.g. primary action) — Manage Users / Field Fix header row */
  trailing?: React.ReactNode;
  /** Extra classes on the `<h1>` */
  titleClassName?: string;
  /** Classes on the title+trailing row when `trailing` is set */
  headerRowClassName?: string;
};

/**
 * Page title row — matches Common.css `.page-header` + `h1`
 * (black 1.75rem semibold title; optional breadcrumb below title).
 */
export function PageHeader({
  title,
  breadcrumb,
  trailing,
  titleClassName,
  headerRowClassName,
  className,
  children,
  ...props
}: PageHeaderProps) {
  const titleBlock = (
    <h1
      className={cn(
        "text-[1.75rem] font-semibold tracking-tight text-black",
        trailing ? "mb-0" : "mb-3",
        titleClassName,
      )}
    >
      {title}
    </h1>
  );

  return (
    <div className={cn("mb-8 px-2", className)} {...props}>
      {trailing != null ? (
        <div
          className={cn(
            "users-header-section flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
            headerRowClassName,
          )}
        >
          <div className="min-w-0 flex-1">{titleBlock}</div>
          <div className="ml-auto flex shrink-0 items-center">{trailing}</div>
        </div>
      ) : (
        titleBlock
      )}
      {breadcrumb != null && breadcrumb !== false && (
        <div className="mt-0 flex items-center gap-2 text-sm text-[#6b7280]">
          <span className="text-[#9ca3af]" aria-hidden>
            ›
          </span>
          <span>{breadcrumb}</span>
        </div>
      )}
      {children}
    </div>
  );
}

/** In-page section title — ManageUsers.css `.users-subheading` */
export function PageSectionTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn("m-0 text-lg font-semibold text-[#1f2937]", className)}
      {...props}
    />
  );
}

/** Tab strip — Common.css `.user-management-tabs` + responsive scroll */
export function UserManagementTabList({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "mb-6 flex gap-0 border-b-2 border-[#e5e7eb] p-0 max-md:-mx-2 max-md:overflow-x-auto max-md:px-2 max-md:pb-0.5 max-md:flex-nowrap",
        className,
      )}
      {...props}
    />
  );
}

const tabButtonBase =
  "tab-button -mb-0.5 cursor-pointer border-0 border-b-[3px] border-transparent bg-transparent px-6 py-3 text-[0.95rem] font-medium text-[#6b7280] transition-colors hover:bg-[#f9fafb] hover:text-[#1f2937] data-[state=active]:border-[#D80C0C] data-[state=active]:font-semibold data-[state=active]:text-[#D80C0C] max-md:shrink-0 max-md:whitespace-nowrap";

/** Native `<button>` tab — Common.css `.tab-button` / `.active` */
export function UserManagementTabButton({
  className,
  active,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        tabButtonBase,
        active && "border-[#D80C0C] font-semibold text-[#D80C0C]",
        className,
      )}
      data-state={active ? "active" : undefined}
      {...props}
    />
  );
}
