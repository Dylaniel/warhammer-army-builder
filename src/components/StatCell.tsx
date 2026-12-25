import React from 'react';

/** A small label over its value: one cell of a statline or of a weapon's characteristics. */
export default function StatCell({
  label,
  value,
  changed = false,
}: {
  label: string;
  value: string;
  changed?: boolean;
}) {
  const labelColor = changed
    ? 'text-of-primary dark:text-of-primary-dark'
    : 'text-of-subtle dark:text-of-subtle-dark';
  const valueColor = changed
    ? 'text-of-primary dark:text-of-primary-dark'
    : 'text-of-ink dark:text-of-ink-dark';
  return (
    <div>
      <div className={`text-[10px] font-semibold ${labelColor}`}>
        {changed ? `${label}*` : label}
      </div>
      <div className={`font-semibold tabular-nums ${valueColor}`}>{value}</div>
    </div>
  );
}
