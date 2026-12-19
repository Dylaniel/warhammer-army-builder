type PointsBadgeSize = 'sm' | 'md';

interface PointsBadgeProps {
  label: string;
  isZero?: boolean;
  overLimit?: boolean;
  size?: PointsBadgeSize;
  className?: string;
}

const SIZE_CLASSES: Record<PointsBadgeSize, string> = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'px-3 py-1 text-sm',
};

/** Outlined pill badge for points totals (gold non-zero, neutral zero, red over-limit). */
export default function PointsBadge({
  label,
  isZero = false,
  overLimit = false,
  size = 'md',
  className = '',
}: PointsBadgeProps) {
  let stateClasses =
    'border-of-points-border bg-of-points-bg text-of-points-ink dark:border-of-points-border-dark dark:bg-of-points-bg-dark dark:text-of-points-ink-dark';
  if (overLimit) {
    stateClasses =
      'border-of-danger-border bg-of-danger-bg text-of-danger-ink dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark dark:text-of-danger-ink-dark';
  } else if (isZero) {
    stateClasses =
      'border-of-points-zero-border bg-of-points-zero-bg text-of-points-zero-ink dark:border-of-points-zero-border-dark dark:bg-of-points-zero-bg-dark dark:text-of-points-zero-ink-dark';
  }

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border font-semibold tabular-nums ${SIZE_CLASSES[size]} ${stateClasses} ${className}`.trim()}
    >
      {label}
    </span>
  );
}
