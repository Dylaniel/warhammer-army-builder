'use client';

import { ReactNode } from 'react';
import { FORM_FIELD_CLASS } from './formStyles';

interface FormSelectProps {
  id: string;
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  required?: boolean;
  disabled?: boolean;
  children: ReactNode;
}

/**
 * A select drawn like a text field. The browser's own arrow is removed (appearance-none) so
 * height, text start and font match an input; our chevron sits on top. `pr-7` comes after the
 * shared `px-3` in Tailwind's stylesheet, so it wins on the right.
 */
export default function FormSelect({
  id,
  name,
  value,
  onChange,
  required,
  disabled,
  children,
}: FormSelectProps) {
  return (
    <div className="relative min-w-0 flex-1">
      <select
        id={id}
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        disabled={disabled}
        className={`peer w-full truncate appearance-none ${FORM_FIELD_CLASS} pr-7 disabled:cursor-not-allowed disabled:bg-of-disabled-bg disabled:text-of-disabled-ink disabled:border-of-disabled-border dark:disabled:bg-of-disabled-bg-dark dark:disabled:text-of-disabled-ink-dark dark:disabled:border-of-disabled-border-dark`}
      >
        {children}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="currentColor"
        className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-of-muted dark:text-of-muted-dark peer-disabled:text-of-disabled-ink dark:peer-disabled:text-of-disabled-ink-dark"
      >
        <path
          fillRule="evenodd"
          d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
          clipRule="evenodd"
        />
      </svg>
    </div>
  );
}
