import React from 'react';

/** A small label over its value: one cell of a statline or of an 11th weapon's characteristics. */
export default function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold text-of-subtle dark:text-of-subtle-dark">
        {label}
      </div>
      <div className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">{value}</div>
    </div>
  );
}
