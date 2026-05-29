"use client";

import * as React from "react";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";

import { cn } from "./utils";

type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({
  className,
  classNames,
  components,
  formatters,
  modifiers,
  modifiersClassNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      fixedWeeks
      weekStartsOn={0}
      className={cn("rounded-md bg-white p-0", className)}
      formatters={{
        formatCaption: (date) => format(date, "MMMM yyyy"),
        formatWeekdayName: (date) => format(date, "EE").toUpperCase(),
        ...formatters,
      }}
      modifiers={{
        weekend: { dayOfWeek: [0, 6] },
        ...modifiers,
      }}
      modifiersClassNames={{
        weekend: "text-[#ff4d4f]",
        ...modifiersClassNames,
      }}
      classNames={{
        months: "flex w-full flex-col",
        month: "w-full space-y-2",
        caption: "relative flex h-9 items-center justify-center px-7",
        caption_label: "text-[14px] font-semibold text-slate-700",
        nav: "absolute inset-x-0 top-0 flex items-center justify-between",
        nav_button:
          "inline-flex h-6 w-6 items-center justify-center rounded-sm border-0 bg-transparent p-0 text-slate-700 shadow-none hover:bg-slate-100",
        nav_button_previous: "absolute left-0",
        nav_button_next: "absolute right-0",
        table: "w-full border-separate border-spacing-x-0 border-spacing-y-1.5",
        head_row: "grid w-full grid-cols-7",
        head_cell:
          "flex h-8 items-center justify-center px-0.5 text-center text-[11px] font-semibold uppercase leading-tight text-slate-600",
        row: "grid w-full grid-cols-7",
        cell: "flex h-9 items-center justify-center p-0 text-center text-sm",
        day: "flex h-9 w-9 items-center justify-center rounded-md p-0 text-[13px] font-medium text-slate-700 hover:bg-[#eef4ff] aria-selected:opacity-100",
        day_today: "border border-slate-200",
        day_outside: "text-slate-300",
        day_disabled: "text-slate-300 opacity-50",
        day_selected:
          "bg-[#2563eb] text-white hover:bg-[#2563eb] focus:bg-[#2563eb]",
        day_range_start:
          "bg-[#2563eb] text-white rounded-l-md rounded-r-none hover:bg-[#2563eb]",
        day_range_end:
          "bg-[#2563eb] text-white rounded-r-md rounded-l-none hover:bg-[#2563eb]",
        day_range_middle:
          "bg-[#eaf2ff] text-[#2563eb] rounded-none hover:bg-[#eaf2ff]",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        IconLeft: ({ className, ...iconProps }) => (
          <ChevronLeft className={cn("h-4 w-4", className)} {...iconProps} />
        ),
        IconRight: ({ className, ...iconProps }) => (
          <ChevronRight className={cn("h-4 w-4", className)} {...iconProps} />
        ),
        ...components,
      }}
      {...props}
    />
  );
}

export { Calendar };
