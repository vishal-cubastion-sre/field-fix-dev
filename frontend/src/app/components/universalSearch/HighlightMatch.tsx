import { type ReactNode } from 'react';

interface HighlightMatchProps {
  text?: string | null;
  query?: string | null;
  className?: string;
}

export function HighlightMatch({ text, query, className }: HighlightMatchProps) {
  const value = text ?? '';
  const q = (query ?? '').trim();
  if (!q || !value) {
    return <span className={className}>{value}</span>;
  }
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(escaped, 'gi');
  const nodes: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(value)) !== null) {
    if (m.index > last) {
      nodes.push(<span key={`t-${last}`}>{value.slice(last, m.index)}</span>);
    }
    nodes.push(
      <span
        key={`h-${m.index}-${last}-${m[0]}`}
        className="rounded-sm bg-amber-200/95 px-0.5 py-px text-inherit [box-decoration-break:clone]"
      >
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
    if (m[0].length === 0) {
      rx.lastIndex += 1;
    }
  }
  if (last < value.length) {
    nodes.push(<span key={`t-${last}-end`}>{value.slice(last)}</span>);
  }
  if (nodes.length === 0) {
    return <span className={className}>{value}</span>;
  }
  return <span className={className}>{nodes}</span>;
}
