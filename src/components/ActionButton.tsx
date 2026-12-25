import type { ButtonHTMLAttributes } from 'react';

type ActionVariant = 'primary' | 'create' | 'secondary' | 'warning' | 'danger';
type ActionSize = 'sm' | 'md' | 'lg';

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ActionVariant;
  size?: ActionSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ActionVariant, string> = {
  primary:
    'border-transparent bg-of-primary text-of-primary-ink dark:bg-of-primary-dark dark:text-of-primary-ink-dark enabled:hover:opacity-90',
  create:
    'border-of-create-border bg-of-create text-of-create-ink dark:border-of-create-border-dark dark:bg-of-create-dark dark:text-of-create-ink-dark enabled:hover:bg-of-create-hover dark:enabled:hover:bg-of-create-hover-dark',
  secondary:
    'border-of-border-strong bg-of-inset text-of-ink dark:border-of-border-strong-dark dark:bg-of-inset-dark dark:text-of-ink-dark enabled:hover:bg-of-border dark:enabled:hover:bg-of-border-strong-dark',
  warning:
    'border-of-warning-border bg-of-warning-bg text-of-warning-ink dark:border-of-warning-border-dark dark:bg-of-warning-bg-dark dark:text-of-warning-ink-dark enabled:hover:opacity-90',
  danger:
    'border-of-danger-border bg-of-danger-bg text-of-danger-ink dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark dark:text-of-danger-ink-dark enabled:hover:opacity-90',
};

const SIZE_CLASSES: Record<ActionSize, string> = {
  sm: 'px-2.5 py-1.5 text-xs',
  md: 'px-3.5 py-2 text-sm',
  lg: 'px-4 py-3 text-base',
};

const DISABLED_CLASSES =
  'disabled:cursor-not-allowed disabled:border-of-disabled-border disabled:bg-of-disabled-bg disabled:text-of-disabled-ink dark:disabled:border-of-disabled-border-dark dark:disabled:bg-of-disabled-bg-dark dark:disabled:text-of-disabled-ink-dark';

/** Shared button primitive using semantic `of.*` action and WCAG AA disabled tokens. */
export default function ActionButton({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: ActionButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-control border font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-of-primary dark:focus-visible:ring-of-primary-dark ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${DISABLED_CLASSES} ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
