import React from 'react';
import type { ItemEffect } from '../utils/typeWargear';

interface WargearEffectNoteProps {
  /** Which button the note is about: "+" or "-". */
  sign: '+' | '-';
  /** What that click does to the type's other items (`addEffects`, `increaseEffects`, ...). */
  effects: ItemEffect[];
  /** For `aria-describedby` on the button the note belongs to. */
  id: string;
}

const list = (effects: ItemEffect[]): string =>
  effects.map((effect) => `${Math.abs(effect.delta)} ${effect.name}`).join(', ');

/**
 * A short muted line under a row or header saying what its button also changes ("+ also adds 1
 * Flamer", "- also removes 1 Power sword"; task 8.04). Renders nothing for a clean click.
 */
export default function WargearEffectNote({ sign, effects, id }: WargearEffectNoteProps) {
  const adds = effects.filter((effect) => effect.delta > 0);
  const removes = effects.filter((effect) => effect.delta < 0);
  if (adds.length === 0 && removes.length === 0) return null;
  const parts = [
    adds.length > 0 ? `adds ${list(adds)}` : '',
    removes.length > 0 ? `removes ${list(removes)}` : '',
  ].filter((part) => part !== '');
  return (
    <p id={id} className="text-[11px] leading-snug text-of-subtle dark:text-of-subtle-dark">
      {sign === '+' ? '+' : '−'} also {parts.join(' and ')}
    </p>
  );
}
