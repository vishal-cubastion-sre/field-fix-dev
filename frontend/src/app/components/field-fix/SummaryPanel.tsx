interface SummaryItem {
  label: string;
  value: string | number | null | undefined;
}

interface SummaryGroup {
  title: string;
  items: SummaryItem[];
}

interface SummaryPanelProps {
  groups: SummaryGroup[];
}

export function SummaryPanel({ groups }: SummaryPanelProps) {
  return (
    <div className="border border-neutral-200 rounded-lg divide-y divide-neutral-100">
      {groups.map((group) => (
        <div key={group.title} className="p-4">
          <h5 className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-3">
            {group.title}
          </h5>
          <dl className="space-y-2">
            {group.items.map((item) => (
              <div key={item.label} className="flex justify-between gap-4">
                <dt className="text-sm text-neutral-500">{item.label}</dt>
                <dd className="text-sm text-neutral-900 text-right font-medium">
                  {item.value || "-"}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
