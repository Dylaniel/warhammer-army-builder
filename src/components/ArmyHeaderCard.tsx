import React from 'react';
import { formatFactionLabel } from '../utils/subFactions';
import { getEdition } from '../editions/registry';
import { Army } from '../types/army';
import ActionButton from './ActionButton';
import ExportArmyControl from './ExportArmyControl';
import SurfaceCard from './SurfaceCard';

interface ArmyHeaderCardProps {
  army: Army;
  onEdit: () => void;
}

export default function ArmyHeaderCard({ army, onEdit }: ArmyHeaderCardProps) {
  return (
    <SurfaceCard className="mb-4">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-[8rem] flex-1 break-words pr-2 text-lg font-bold uppercase text-of-ink dark:text-of-ink-dark">
          {army.armyName}
        </h2>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <ExportArmyControl army={army} />
          <ActionButton variant="secondary" size="sm" onClick={onEdit}>
            Edit
          </ActionButton>
        </div>
      </div>
      <div className="mb-1 text-sm text-of-muted dark:text-of-muted-dark">
        Edition: {getEdition(army.edition).pillLabel}
      </div>
      <div className="mb-1 text-sm text-of-muted dark:text-of-muted-dark">
        Faction: {formatFactionLabel(army)}
      </div>
      <div className="mb-1 text-sm text-of-muted dark:text-of-muted-dark">
        Detachment: {army.detachment}
      </div>
      {army.source && (
        <div className="mb-1 break-words text-sm text-of-subtle dark:text-of-subtle-dark">
          Source: {army.source}
        </div>
      )}
    </SurfaceCard>
  );
}
