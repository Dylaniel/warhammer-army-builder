import type { ButtonHTMLAttributes } from 'react';

type StepperVariant = 'primary' | 'create' | 'secondary';

interface StepperButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: StepperVariant;
}

const VARIANT_CLASSES: Record<StepperVariant, string> = {
  primary:
    'border-transparent bg-of-primary text-of-primary-ink dark:bg-of-primary-dark dark:text-of-primary-ink-dark enabled:hover:opacity-90',
  create:
    'border-of-create-border bg-of-create text-of-create-ink dark:border-of-create-border-dark dark:bg-of-create-dark dark:text-of-create-ink-dark enabled:hover:bg-of-create-hover dark:enabled:hover:bg-of-create-hover-dark',
  secondary:
    'border-of-border-strong bg-of-inset text-of-ink dark:border-of-border-strong-dark dark:bg-of-inset-dark dark:text-of-ink-dark enabled:hover:bg-of-border dark:enabled:hover:bg-of-border-strong-dark',
};

const DISABLED_CLASSES =
  'disabled:cursor-not-allowed disabled:border-of-disabled-border disabled:bg-of-disabled-bg disabled:text-of-disabled-ink dark:disabled:border-of-disabled-border-dark dark:disabled:bg-of-disabled-bg-dark dark:disabled:text-of-disabled-ink-dark';

/** Compact 30x30 rounded-control counter button with accessible disabled styling. */
export default function StepperButton({
  variant = 'secondary',
  type = 'button',
  className = '',
  children,
  ...rest
}: StepperButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-control border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-of-primary dark:focus-visible:ring-of-primary-dark ${VARIANT_CLASSES[variant]} ${DISABLED_CLASSES} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
