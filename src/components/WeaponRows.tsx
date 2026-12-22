import React from 'react';
import { Weapon } from '../types/army';
import {
  formatCharacteristic,
  getHitRoll,
  getProfileName,
  groupWeaponProfiles,
} from '../utils/characteristics';
import StatCell from './StatCell';

const CELL = 'text-center text-of-muted dark:text-of-muted-dark';

/**
 * An 11th-edition weapon: its name on a full line, then its six characteristics in equal cells,
 * then its ability tags. A dice value ("2D6+3") is too wide for the columns of a 10th row, and the
 * narrow side padding keeps it inside its cell in the unit picker.
 */
function EleventhWeaponRow({ weapon: w, name }: { weapon: Weapon; name: string }) {
  const hit = getHitRoll(w);
  return (
    <div className="space-y-1 rounded-control border border-of-border bg-of-inset px-1 py-2 text-xs dark:border-of-border-dark dark:bg-of-inset-dark">
      <div className="break-words px-1 font-medium text-of-ink dark:text-of-ink-dark">{name}</div>
      <div className="grid grid-cols-6 text-center">
        <StatCell label="RANGE" value={formatCharacteristic(w.range, 'distance')} />
        <StatCell label="A" value={formatCharacteristic(w.attacks, 'plain')} />
        <StatCell label={hit.label} value={formatCharacteristic(hit.value, 'roll')} />
        <StatCell label="S" value={formatCharacteristic(w.strength, 'plain')} />
        <StatCell label="AP" value={formatCharacteristic(w.armourPenetration, 'plain')} />
        <StatCell label="D" value={formatCharacteristic(w.damage, 'plain')} />
      </div>
      {w.abilities.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 px-1">
          {w.abilities.map((tag) => (
            <span
              key={tag}
              className="max-w-full break-words rounded-full border border-of-border-strong bg-of-surface px-2 text-[10px] font-semibold text-of-muted dark:border-of-border-strong-dark dark:bg-of-surface-dark dark:text-of-muted-dark"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function WeaponRow({ weapon: w, name }: { weapon: Weapon; name: string }) {
  // A weapon with no `type` is 11th-edition data.
  if (w.type === undefined) return <EleventhWeaponRow weapon={w} name={name} />;
  return (
    <div className="grid grid-cols-12 items-center gap-1 rounded-control border border-of-border bg-of-inset p-2 text-xs dark:border-of-border-dark dark:bg-of-inset-dark">
      <div
        className="col-span-5 truncate font-medium text-of-ink dark:text-of-ink-dark"
        title={w.name}
      >
        {name}
      </div>
      <div className={`col-span-2 ${CELL}`} title="Range">
        {formatCharacteristic(w.range, 'distance')}
      </div>
      <div className={`col-span-1 ${CELL}`} title="Attacks">
        {formatCharacteristic(w.attacks, 'plain')}
      </div>
      <div className={`col-span-3 ${CELL}`} title="Strength / AP">
        S{formatCharacteristic(w.strength, 'plain')} AP
        {formatCharacteristic(w.armourPenetration, 'plain')}
      </div>
      <div className={`col-span-1 ${CELL}`} title="Damage">
        {formatCharacteristic(w.damage, 'plain')}
      </div>
    </div>
  );
}

/** A unit's weapons, one row per profile; the profiles of one weapon sit under its name. */
export default function WeaponRows({ weapons }: { weapons: Weapon[] }) {
  return (
    <div className="space-y-1">
      {groupWeaponProfiles(weapons).map(({ group, weapons: profiles }) =>
        group === undefined ? (
          <WeaponRow key={profiles[0].id} weapon={profiles[0]} name={profiles[0].name} />
        ) : (
          <div
            key={`group-${group}`}
            className="space-y-1 border-l-2 border-of-border-strong pl-2 dark:border-of-border-strong-dark"
          >
            <div className="break-words text-xs font-bold text-of-muted dark:text-of-muted-dark">
              {group}
            </div>
            {profiles.map((w) => (
              <WeaponRow key={w.id} weapon={w} name={getProfileName(w)} />
            ))}
          </div>
        )
      )}
    </div>
  );
}
