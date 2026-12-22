import React from 'react';
import { Weapon } from '../types/army';
import {
  formatCharacteristic,
  getHitRoll,
  getProfileName,
  groupWeaponProfiles,
} from '../utils/characteristics';

const CELL = 'text-center text-of-muted dark:text-of-muted-dark';

/** 11th-edition extras under a weapon's characteristics: the roll to hit and the ability tags. */
function WeaponTags({ weapon }: { weapon: Weapon }) {
  const hit = getHitRoll(weapon);
  return (
    <div className="col-span-12 flex flex-wrap items-center gap-1">
      <span className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">
        {hit.label} {formatCharacteristic(hit.value, 'roll')}
      </span>
      {weapon.abilities.map((tag) => (
        <span
          key={tag}
          className="max-w-full break-words rounded-full border border-of-border-strong bg-of-surface px-2 text-[10px] font-semibold text-of-muted dark:border-of-border-strong-dark dark:bg-of-surface-dark dark:text-of-muted-dark"
        >
          {tag}
        </span>
      ))}
    </div>
  );
}

function WeaponRow({ weapon: w, name }: { weapon: Weapon; name: string }) {
  // A weapon with no `type` is 11th-edition data: its name wraps and it gets a second line.
  const isEleventh = w.type === undefined;
  return (
    <div className="grid grid-cols-12 items-center gap-1 rounded-control border border-of-border bg-of-inset p-2 text-xs dark:border-of-border-dark dark:bg-of-inset-dark">
      <div
        className={`col-span-5 ${isEleventh ? 'break-words' : 'truncate'} font-medium text-of-ink dark:text-of-ink-dark`}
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
      {isEleventh && <WeaponTags weapon={w} />}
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
