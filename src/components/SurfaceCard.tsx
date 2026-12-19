import type { ReactNode } from 'react';

type SurfacePadding = 'none' | 'sm' | 'md';

interface SurfaceCardProps {
  children: ReactNode;
  padding?: SurfacePadding;
  className?: string;
}

const PADDING_CLASSES: Record<SurfacePadding, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
};

/** Rounded theme-aware surface container for cards and panels. */
export default function SurfaceCard({
  children,
  padding = 'md',
  className = '',
}: SurfaceCardProps) {
  return (
    <div
      className={`rounded-card border border-of-border bg-of-surface shadow-card dark:border-of-border-dark dark:bg-of-surface-dark dark:shadow-card-dark ${PADDING_CLASSES[padding]} ${className}`.trim()}
    >
      {children}
    </div>
  );
}
