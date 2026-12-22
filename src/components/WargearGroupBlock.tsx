import React, { useId } from 'react';
import type { WargearAction, WargearGroupView } from '../utils/wargearSelection';
import StepperButton from './StepperButton';
import WargearPriceChip from './WargearPriceChip';

interface WargearGroupBlockProps {
  group: WargearGroupView;
  /** The model type the group belongs to, named in the buttons' accessible labels. */
  ownerLabel: string;
  onChange: (optionId: string, action: WargearAction) => void;
}

/**
 * One choice group of a one-model type (tasks 6.9b, 8.04). A pick-one group on a single model is a list of
 * radio rows (a checkbox when it has one option): choosing one replaces the other. Any other group
 * is a counter per option. Everything it allows comes from the view (`getWargearView`).
 */
export default function WargearGroupBlock({ group, ownerLabel, onChange }: WargearGroupBlockProps) {
  const over = group.limit !== null && group.total > group.limit;
  // One radio name per rendered choice group: group ids repeat across model groups (`weapon-option`
  // on two veteran rows), and a shared name makes the browser uncheck the other group's pick.
  const radioName = `${useId()}-${group.id}`;
  return (
    <div className={group.unavailable ? 'opacity-60' : undefined}>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="font-medium text-of-ink dark:text-of-ink-dark">{group.name}</span>
        {group.kind === 'counter' && (
          <span
            className={
              over
                ? 'font-semibold text-of-warning-ink dark:text-of-warning-ink-dark'
                : 'text-of-muted dark:text-of-muted-dark'
            }
          >
            {group.total}
            {group.limit !== null ? ` of ${group.limit}` : ''}
          </span>
        )}
      </div>
      {group.unavailable && (
        <p className="mb-1 text-xs text-of-subtle dark:text-of-subtle-dark">
          Not available with the current choices.
        </p>
      )}
      <ul className="space-y-1">
        {group.options.map((option) =>
          group.kind === 'select' ? (
            <li key={option.id}>
              <label
                className={`flex items-center gap-2 rounded-control border border-of-border bg-of-inset px-2.5 py-1.5 dark:border-of-border-dark dark:bg-of-inset-dark ${option.count === 0 && !option.canAdd ? 'cursor-not-allowed text-of-disabled-ink dark:text-of-disabled-ink-dark' : 'cursor-pointer text-of-ink dark:text-of-ink-dark'}`}
              >
                <input
                  type={group.options.length > 1 ? 'radio' : 'checkbox'}
                  name={radioName}
                  checked={option.count > 0}
                  disabled={option.count === 0 && !option.canAdd}
                  onClick={() => {
                    if (option.count > 0 && option.canRemove) onChange(option.id, 'remove');
                  }}
                  onChange={() => {
                    if (option.count === 0) onChange(option.id, 'select');
                  }}
                  className="h-4 w-4 accent-of-primary dark:accent-of-primary-dark"
                />
                <span className="text-sm">
                  {option.name}
                  {option.points !== undefined && <WargearPriceChip points={option.points} />}
                </span>
              </label>
            </li>
          ) : (
            <li
              key={option.id}
              className="flex items-center justify-between gap-2 rounded-control border border-of-border bg-of-inset px-2.5 py-1.5 dark:border-of-border-dark dark:bg-of-inset-dark"
            >
              <span className="text-sm text-of-ink dark:text-of-ink-dark">
                {option.name}
                {option.points !== undefined && <WargearPriceChip points={option.points} />}
              </span>
              <div className="flex shrink-0 items-center space-x-3">
                <StepperButton
                  variant="secondary"
                  aria-label={`Remove ${option.name} from ${ownerLabel}`}
                  onClick={() => onChange(option.id, 'remove')}
                  disabled={!option.canRemove}
                >
                  -
                </StepperButton>
                <span className="min-w-[2ch] text-center text-base font-bold tabular-nums text-of-ink dark:text-of-ink-dark">
                  {option.count}
                </span>
                <StepperButton
                  variant="primary"
                  aria-label={`Add ${option.name} to ${ownerLabel}`}
                  onClick={() => onChange(option.id, 'add')}
                  disabled={!option.canAdd}
                >
                  +
                </StepperButton>
              </div>
            </li>
          )
        )}
      </ul>
    </div>
  );
}
