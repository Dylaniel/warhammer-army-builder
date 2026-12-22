import React from 'react';
import PointsBadge from './PointsBadge';

/** The price of one copy of a paid item, beside its name; screen readers hear "each" after it. */
export default function WargearPriceChip({ points }: { points: number }) {
  return (
    <>
      {' '}
      <PointsBadge label={`+${points} pts`} size="sm" />
      <span className="sr-only"> each</span>
    </>
  );
}
