import React, { useMemo, useState } from 'react';
import type { Unit } from '../types/army';
import { getCrucibleSections } from '../utils/crucibleView';
import type { CrucibleOptionDetail } from '../utils/crucibleView';
import type { TypeView } from '../utils/typeWargear';
import { getUnitWeaponStepPoints } from '../utils/unitUtils';
import type { WargearAction } from '../utils/wargearSelection';
import AccordionCard from './AccordionCard';
import PointsBadge from './PointsBadge';
import SurfaceCard from './SurfaceCard';
import WargearGroupBlock from './WargearGroupBlock';

interface CrucibleChoiceSectionsProps {
  unit: Unit;
  typeViews: readonly TypeView[];
  otherArmyItemCounts?: ReadonlyMap<string, number>;
  labels: Record<string, string>;
  warnings: string[];
  totalPoints: number;
  onGroupChange: (typeId: string, optionId: string, action: WargearAction) => void;
}

function OptionDetail({ detail }: { detail: CrucibleOptionDetail | undefined }) {
  if (detail === undefined) return null;
  const hasContent =
    detail.changeLines.length > 0 ||
    detail.abilities.length > 0 ||
    detail.weaponProfiles.length > 0 ||
    detail.blockedReason !== null;
  if (!hasContent) return null;
  return (
    <div className="mt-1 space-y-0.5 text-xs">
      {detail.changeLines.map((line, i) => (
        <p key={i} className="break-words text-of-ink dark:text-of-ink-dark">
          {line}
        </p>
      ))}
      {detail.weaponProfiles.map((line, i) => (
        <p key={i} className="break-words text-of-muted dark:text-of-muted-dark">
          {line}
        </p>
      ))}
      {detail.abilities.map((ability, i) => (
        <p
          key={`${ability.name}-${i}`}
          className="break-words text-of-muted dark:text-of-muted-dark"
        >
          <span className="font-semibold">{ability.name}:</span> {ability.description}
        </p>
      ))}
      {detail.blockedReason !== null && (
        <p className="font-medium text-of-warning-ink dark:text-of-warning-ink-dark">
          {detail.blockedReason}
        </p>
      )}
    </div>
  );
}

/**
 * [Crucible] character screen sections: amber warnings (when any), one collapsible AccordionCard
 * per choice group in data order (all closed on open), and the Total unit cost summary card.
 */
export default function CrucibleChoiceSections({
  unit,
  typeViews,
  otherArmyItemCounts,
  labels,
  warnings,
  totalPoints,
  onGroupChange,
}: CrucibleChoiceSectionsProps) {
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});
  const sections = useMemo(
    () => getCrucibleSections(unit, typeViews, otherArmyItemCounts),
    [unit, typeViews, otherArmyItemCounts]
  );
  const extraWeaponPoints = useMemo(() => getUnitWeaponStepPoints(unit), [unit]);
  const toggle = (key: string) => setOpenKeys((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <>
      {warnings.length > 0 && (
        <ul
          role="status"
          className="space-y-1 rounded-control border border-of-warning-border bg-of-warning-bg p-2.5 text-xs text-of-warning-ink dark:border-of-warning-border-dark dark:bg-of-warning-bg-dark dark:text-of-warning-ink-dark"
        >
          {warnings.map((warning, index) => (
            <li key={`${index}-${warning}`}>{warning}</li>
          ))}
        </ul>
      )}

      {sections.map((section) => (
        <AccordionCard
          key={section.key}
          title={section.title}
          subtitle={section.subtitle}
          open={openKeys[section.key] === true}
          onToggle={() => toggle(section.key)}
        >
          <div className="space-y-2 text-sm text-of-ink dark:text-of-ink-dark">
            {section.limitNote !== null && (
              <p className="text-xs text-of-muted dark:text-of-muted-dark">{section.limitNote}</p>
            )}
            {section.emptyMessage !== null ? (
              <p className="text-sm text-of-muted dark:text-of-muted-dark">
                {section.emptyMessage}
              </p>
            ) : (
              section.groupView !== null && (
                <WargearGroupBlock
                  group={section.groupView}
                  ownerLabel={labels[section.typeId] ?? section.title}
                  hideHeader={true}
                  onChange={(optionId, action) => onGroupChange(section.typeId, optionId, action)}
                  renderOptionDetail={(opt) => (
                    <OptionDetail detail={section.optionDetails[opt.id]} />
                  )}
                />
              )
            )}
            {section.stepFooter !== null && (
              <div className="space-y-0.5 pt-1 text-xs text-of-muted dark:text-of-muted-dark">
                <p>{section.stepFooter.ruleLine}</p>
                {section.stepFooter.extraLine !== null && <p>{section.stepFooter.extraLine}</p>}
              </div>
            )}
          </div>
        </AccordionCard>
      ))}

      <SurfaceCard>
        <div className="flex items-center justify-between text-sm text-of-muted dark:text-of-muted-dark">
          <span>Total unit cost:</span>
          <PointsBadge label={`${totalPoints} pts`} isZero={totalPoints === 0} size="sm" />
        </div>
        {extraWeaponPoints > 0 && (
          <p className="mt-1 text-xs text-of-muted dark:text-of-muted-dark">
            Includes +{extraWeaponPoints} pts for extra weapons.
          </p>
        )}
      </SurfaceCard>
    </>
  );
}
