import type { AbilityEntry, AbilityGroup } from '../types/reference';
import ReferenceExtras from './ReferenceExtras';

const GROUPS: [AbilityGroup, string][] = [
  ['Weapon', 'Weapon abilities'],
  ['Unit/Model', 'Unit and model abilities'],
];

/** Abilities under their group's heading; a group with none to show is left out. */
export default function ReferenceAbilities({ entries }: { entries: AbilityEntry[] }) {
  return (
    <>
      {GROUPS.map(([group, label]) => {
        const members = entries.filter((entry) => entry.group === group);
        if (members.length === 0) return null;
        return (
          <div key={group} className="space-y-3">
            <h3 className="font-bold uppercase tracking-wider text-of-ink dark:text-of-ink-dark">
              {label}
            </h3>
            {members.map((entry) => (
              <div key={entry.id}>
                <p>
                  <strong>{entry.heading}</strong>
                </p>
                <p>{entry.body}</p>
                <ReferenceExtras entry={entry} />
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}
