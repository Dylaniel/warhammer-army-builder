import React, { useId } from 'react';
import type { TypeItemClass } from '../utils/typeItems';
import { getItemReason } from '../utils/typeReasons';
import type { TypeItemView } from '../utils/typeWargear';
import WargearEffectNote from './WargearEffectNote';

interface WargearItemRowProps {
  item: TypeItemView;
  /** The type's shown name, for the buttons' accessible names ("Add Pyrecannon to Sternguard Veteran"). */
  typeLabel: string;
  onChange: (action: 'add' | 'remove') => void;
}

/**
 * How each class of item is drawn. This is the one place the owner's open display questions
 * (task 8.00, design section 10) decide, so flipping either answer is a one-line change here:
 * - Q1, `fixed` (nothing can change it, e.g. the Infernus bolt pistol): recommended 'counter',
 *   both buttons disabled (the official app's look). Alternatives: 'count' (plain number) or
 *   'hidden' (not listed).
 * - Q2, `default` (derived: the models minus the swaps): recommended 'counter' whose own buttons
 *   are read-only, its count following the other picks. The alternatives are 'count' or 'hidden';
 *   "+ undoes the latest swap" is a logic change in `typeWargear.ts`, not a presentation one.
 * `reason` is the short explanation on a disabled button of that class (`title` and its accessible
 * description). The other classes get theirs from `getItemReason` ("At its limit").
 */
const ITEM_PRESENTATION: Record<
  TypeItemClass,
  { control: 'counter' | 'count' | 'hidden'; reason?: string }
> = {
  fixed: { control: 'counter', reason: 'Every model carries this' }, // Q1
  default: { control: 'counter', reason: 'Follows the other choices' }, // Q2
  option: { control: 'counter' },
  label: { control: 'counter' },
};

const STEP_BUTTON =
  'w-8 h-8 flex items-center justify-center rounded font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500';
const ON = 'bg-gray-700 hover:bg-gray-600 text-white';
const OFF = 'bg-gray-800 text-gray-600 cursor-not-allowed';

/** Whether an item of this class is listed at all (Q1/Q2 'hidden'). */
export const isItemShown = (itemClass: TypeItemClass): boolean =>
  ITEM_PRESENTATION[itemClass].control !== 'hidden';

/** One wargear item of a model type: its name, how many models carry it, and "-" / "+". */
export default function WargearItemRow({ item, typeLabel, onChange }: WargearItemRowProps) {
  const baseId = useId();
  const { control, reason } = ITEM_PRESENTATION[item.itemClass];
  if (control === 'hidden') return null;

  const addNoteId = `${baseId}-add`;
  const removeNoteId = `${baseId}-remove`;
  const addReasonId = `${baseId}-add-reason`;
  const removeReasonId = `${baseId}-remove-reason`;
  // A disabled button says why: the class's own reason (fixed, default) or the item reason helper.
  const hasButtons = control === 'counter'; // a plain count has no button to describe
  const addReason = hasButtons && !item.canAdd ? (reason ?? getItemReason(item, 'add')) : undefined;
  const removeReason =
    hasButtons && !item.canRemove ? (reason ?? getItemReason(item, 'remove')) : undefined;
  // One hidden text when both buttons give the same reason (a fixed item).
  const sameReason = addReason !== undefined && addReason === removeReason;
  const hasAddNote = item.canAdd && item.addEffects.length > 0;
  const hasRemoveNote = item.canRemove && item.removeEffects.length > 0;
  // Only ids that exist are referenced.
  const describedBy = (ids: Array<string | false>): string | undefined => {
    const found = ids.filter((id): id is string => id !== false);
    return found.length > 0 ? found.join(' ') : undefined;
  };

  return (
    <li className="flex items-center justify-between gap-2 rounded px-2 py-1 bg-gray-900 border border-gray-700">
      <div className="min-w-0">
        <span className="text-sm text-gray-200 break-words">{item.name}</span>
        {addReason !== undefined && (
          <span id={addReasonId} className="sr-only">
            {addReason}
          </span>
        )}
        {removeReason !== undefined && !sameReason && (
          <span id={removeReasonId} className="sr-only">
            {removeReason}
          </span>
        )}
        {hasAddNote && <WargearEffectNote id={addNoteId} sign="+" effects={item.addEffects} />}
        {hasRemoveNote && (
          <WargearEffectNote id={removeNoteId} sign="-" effects={item.removeEffects} />
        )}
      </div>
      {control === 'count' ? (
        <span className="font-bold text-base text-white min-w-[2ch] text-center">{item.count}</span>
      ) : (
        <div
          role="group"
          aria-label={`${item.name} in ${typeLabel}`}
          className="flex items-center space-x-3 shrink-0"
        >
          <button
            type="button"
            aria-label={`Remove ${item.name} from ${typeLabel}`}
            aria-describedby={describedBy([
              hasRemoveNote && removeNoteId,
              removeReason !== undefined && (sameReason ? addReasonId : removeReasonId),
            ])}
            title={removeReason}
            onClick={() => onChange('remove')}
            disabled={!item.canRemove}
            className={`${STEP_BUTTON} ${item.canRemove ? ON : OFF}`}
          >
            -
          </button>
          <span className="font-bold text-base text-white min-w-[2ch] text-center">
            {item.count}
          </span>
          <button
            type="button"
            aria-label={`Add ${item.name} to ${typeLabel}`}
            aria-describedby={describedBy([
              hasAddNote && addNoteId,
              addReason !== undefined && addReasonId,
            ])}
            title={addReason}
            onClick={() => onChange('add')}
            disabled={!item.canAdd}
            className={`${STEP_BUTTON} ${item.canAdd ? ON : OFF}`}
          >
            +
          </button>
        </div>
      )}
    </li>
  );
}
