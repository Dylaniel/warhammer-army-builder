import React, { useId } from 'react';
import type { WargearAction, WargearGroupView } from '../utils/wargearSelection';

interface WargearGroupBlockProps {
  group: WargearGroupView;
  /** The model type the group belongs to, named in the buttons' accessible labels. */
  ownerLabel: string;
  onChange: (optionId: string, action: WargearAction) => void;
}

const STEP_BUTTON =
  'w-8 h-8 flex items-center justify-center rounded font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500';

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
      <div className="flex items-baseline justify-between text-xs mb-1">
        <span className="font-medium text-gray-200">{group.name}</span>
        {group.kind === 'counter' && (
          <span className={over ? 'text-amber-300' : 'text-gray-400'}>
            {group.total}
            {group.limit !== null ? ` of ${group.limit}` : ''}
          </span>
        )}
      </div>
      {group.unavailable && (
        <p className="text-xs text-gray-400 mb-1">Not available with the current choices.</p>
      )}
      <ul className="space-y-1">
        {group.options.map((option) =>
          group.kind === 'select' ? (
            <li key={option.id}>
              <label
                className={`flex items-center gap-2 rounded px-2 py-1.5 bg-gray-900 border border-gray-700 ${option.count === 0 && !option.canAdd ? 'text-gray-500' : 'text-gray-200 cursor-pointer'}`}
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
                  className="h-4 w-4 accent-yellow-500"
                />
                <span className="text-sm">{option.name}</span>
              </label>
            </li>
          ) : (
            <li
              key={option.id}
              className="flex items-center justify-between rounded px-2 py-1 bg-gray-900 border border-gray-700"
            >
              <span className="text-sm text-gray-200">{option.name}</span>
              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  aria-label={`Remove ${option.name} from ${ownerLabel}`}
                  onClick={() => onChange(option.id, 'remove')}
                  disabled={!option.canRemove}
                  className={`${STEP_BUTTON} ${option.canRemove ? 'bg-gray-700 hover:bg-gray-600 text-white' : 'bg-gray-800 text-gray-600 cursor-not-allowed'}`}
                >
                  -
                </button>
                <span className="font-bold text-base text-white min-w-[2ch] text-center">
                  {option.count}
                </span>
                <button
                  type="button"
                  aria-label={`Add ${option.name} to ${ownerLabel}`}
                  onClick={() => onChange(option.id, 'add')}
                  disabled={!option.canAdd}
                  className={`${STEP_BUTTON} ${option.canAdd ? 'bg-gray-700 hover:bg-gray-600 text-white' : 'bg-gray-800 text-gray-600 cursor-not-allowed'}`}
                >
                  +
                </button>
              </div>
            </li>
          )
        )}
      </ul>
    </div>
  );
}
