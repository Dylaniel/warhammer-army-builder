import React, { useId } from 'react';
import { isUnavailableType } from '../utils/typeReasons';
import type { HeaderReasons } from '../utils/typeReasons';
import type { TypeView } from '../utils/typeWargear';
import type { WargearAction } from '../utils/wargearSelection';
import StepperButton from './StepperButton';
import WargearEffectNote from './WargearEffectNote';
import WargearGroupBlock from './WargearGroupBlock';
import WargearItemRow, { isItemShown } from './WargearItemRow';

interface WargearTypeBlockProps {
  view: TypeView;
  /** The name shown (the type's name; "(2)" is added to a second type of the same name). */
  label: string;
  /** Why the header buttons are disabled, when they are (`getHeaderReasons`). */
  reasons?: HeaderReasons;
  onItemChange: (typeId: string, itemKey: string, action: 'add' | 'remove') => void;
  onCountChange: (typeId: string, delta: number) => void;
  onGroupChange: (typeId: string, optionId: string, action: WargearAction) => void;
}

/**
 * One model type of a unit (task 8.04): a header with the type's name and model counter, then
 * "Default Wargear" and every item once with the number of models that carry it. A one-model type
 * has no counter and keeps its choice groups as checkboxes (`WargearGroupBlock`). A `fixed` type
 * shows a bare number, and the counter only while it holds more than that number
 * (`view.showsCounter`). Everything it shows or allows comes from the type view
 * (`getUnitTypeView`).
 *
 * Header effects of a one-model type (the optional single's toggle) are shown by the item names
 * the view gives, even when the item sits in a choice group rather than the item list.
 */
export default function WargearTypeBlock({
  view,
  label,
  reasons,
  onItemChange,
  onCountChange,
  onGroupChange,
}: WargearTypeBlockProps) {
  const baseId = useId();
  const increaseId = `${baseId}-inc`;
  const decreaseId = `${baseId}-dec`;
  const items = view.items.filter((item) => isItemShown(item.itemClass));
  const groups = view.groups ?? [];
  // An optional single that is off, or a variant with no models, has nothing to show beneath it.
  const hasBody = view.models > 0 || view.items.some((item) => item.count > 0);
  const increaseNote = view.canIncrease && view.increaseEffects.length > 0;
  const decreaseNote = view.canDecrease && view.decreaseEffects.length > 0;
  // A counter header has both buttons; an optional single's checkbox has one action at a time (on when
  // it is off, off when it is on), so only that direction's reason exists. A reason text is
  // rendered only when some control's `aria-describedby` points at it.
  const wantsIncrease = view.showsCounter || (view.kind === 'optionalOne' && view.models === 0);
  const wantsDecrease = view.showsCounter || (view.kind === 'optionalOne' && view.models > 0);
  const increaseReason = wantsIncrease && !view.canIncrease ? reasons?.increase : undefined;
  const decreaseReason = wantsDecrease && !view.canDecrease ? reasons?.decrease : undefined;
  const increaseReasonId = `${baseId}-inc-reason`;
  const decreaseReasonId = `${baseId}-dec-reason`;
  const describe = (ids: Array<string | false>): string | undefined => {
    const found = ids.filter((id): id is string => id !== false);
    return found.length > 0 ? found.join(' ') : undefined;
  };

  // A type no click can bring a model of: name only, dimmed, no dead counter.
  if (isUnavailableType(view)) {
    return (
      <section aria-label={label} className="space-y-1 opacity-60">
        <h3 className="text-sm font-bold text-of-ink dark:text-of-ink-dark">{label}</h3>
        <p className="text-xs text-of-subtle dark:text-of-subtle-dark">
          Not available with the current choices.
        </p>
      </section>
    );
  }

  return (
    <section aria-label={label} className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        {view.kind === 'optionalOne' ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-of-ink dark:text-of-ink-dark">
            <input
              type="checkbox"
              checked={view.models > 0}
              disabled={view.models > 0 ? !view.canDecrease : !view.canIncrease}
              onChange={() => onCountChange(view.id, view.models > 0 ? -1 : 1)}
              title={view.models > 0 ? decreaseReason : increaseReason}
              aria-describedby={describe([
                increaseNote && increaseId,
                decreaseNote && decreaseId,
                view.models === 0 && increaseReason !== undefined && increaseReasonId,
                view.models > 0 && decreaseReason !== undefined && decreaseReasonId,
              ])}
              className="h-4 w-4 accent-of-primary dark:accent-of-primary-dark"
            />
            {label}
          </label>
        ) : (
          <h3 className="text-sm font-bold text-of-ink dark:text-of-ink-dark">{label}</h3>
        )}
        {view.showsCounter && (
          <div
            role="group"
            aria-label={`${label} models`}
            className="flex shrink-0 items-center space-x-3 rounded-control border border-of-border bg-of-inset p-1 dark:border-of-border-dark dark:bg-of-inset-dark"
          >
            <StepperButton
              variant="secondary"
              aria-label={`Remove one ${label}`}
              title={decreaseReason}
              aria-describedby={describe([
                decreaseNote && decreaseId,
                decreaseReason !== undefined && decreaseReasonId,
              ])}
              onClick={() => onCountChange(view.id, -1)}
              disabled={!view.canDecrease}
            >
              -
            </StepperButton>
            <span className="min-w-[2ch] text-center text-base font-bold tabular-nums text-of-ink dark:text-of-ink-dark">
              {view.models}
            </span>
            <StepperButton
              variant="primary"
              aria-label={`Add one ${label}`}
              title={increaseReason}
              aria-describedby={describe([
                increaseNote && increaseId,
                increaseReason !== undefined && increaseReasonId,
              ])}
              onClick={() => onCountChange(view.id, 1)}
              disabled={!view.canIncrease}
            >
              +
            </StepperButton>
          </div>
        )}
        {view.kind === 'fixed' && !view.showsCounter && (
          <span className="min-w-[2ch] px-2 text-center text-base font-bold tabular-nums text-of-ink dark:text-of-ink-dark">
            {view.models}
            <span className="sr-only"> models</span>
          </span>
        )}
      </div>
      {increaseReason !== undefined && (
        <span id={increaseReasonId} className="sr-only">
          {increaseReason}
        </span>
      )}
      {decreaseReason !== undefined && (
        <span id={decreaseReasonId} className="sr-only">
          {decreaseReason}
        </span>
      )}
      {increaseNote && (
        <WargearEffectNote id={increaseId} sign="+" effects={view.increaseEffects} />
      )}
      {decreaseNote && (
        <WargearEffectNote id={decreaseId} sign="-" effects={view.decreaseEffects} />
      )}
      {hasBody && (items.length > 0 || groups.length > 0) && (
        <div className="space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-of-subtle dark:text-of-subtle-dark">
            Default Wargear
          </div>
          {items.length > 0 && (
            <ul className="space-y-1">
              {items.map((item) => (
                <WargearItemRow
                  key={item.key}
                  item={item}
                  typeLabel={label}
                  onChange={(action) => onItemChange(view.id, item.key, action)}
                />
              ))}
            </ul>
          )}
          {groups.map((group) => (
            <WargearGroupBlock
              key={group.id}
              group={group}
              ownerLabel={label}
              onChange={(optionId, action) => onGroupChange(view.id, optionId, action)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
