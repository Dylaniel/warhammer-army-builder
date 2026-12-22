'use client';

import type { ArmyEdition } from '../types/army';
import { editionToggleOptions } from '../utils/editionView';
import ActionButton from './ActionButton';

interface EditionToggleProps {
  edition: ArmyEdition;
  onChoose: (edition: ArmyEdition) => void;
}

/** The `10th Ed` / `11th Ed` buttons. A disabled one says why in text under them. */
export default function EditionToggle({ edition, onChoose }: EditionToggleProps) {
  const options = editionToggleOptions(edition);

  return (
    <div className="mb-3">
      <div role="group" aria-label="Edition" className="flex gap-2">
        {options.map((option) => (
          <ActionButton
            key={option.edition}
            variant={option.pressed ? 'primary' : 'secondary'}
            size="sm"
            className="flex-1"
            aria-pressed={option.pressed}
            aria-describedby={option.disabledReason ? `edition-${option.edition}` : undefined}
            disabled={option.disabledReason !== null}
            onClick={() => onChoose(option.edition)}
          >
            {option.label}
          </ActionButton>
        ))}
      </div>
      {options.map(
        (option) =>
          option.disabledReason && (
            <p
              key={option.edition}
              id={`edition-${option.edition}`}
              className="mt-1 text-right text-xs text-of-muted dark:text-of-muted-dark"
            >
              {option.disabledReason}
            </p>
          )
      )}
    </div>
  );
}
