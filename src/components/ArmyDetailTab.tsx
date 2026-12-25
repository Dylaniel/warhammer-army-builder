import React, { useMemo, useState } from 'react';
import { Army, Unit } from '../types/army';
import { createArmyUnit, copyArmyUnit } from '../utils/unitUtils';
import {
  countArmyItems,
  getArmyChangeError,
  getArmyTotalPoints,
  keepWithinArmyLimits,
} from '../utils/armyLimits';
import { getEdition } from '../editions/registry';
import { applyArmyEdit } from '../utils/armyForm';
import {
  appendUnitToCategory,
  getCategoryRoles,
  getUnitsForCategory,
} from '../utils/armyCategories';
import { CATEGORIES, getArmyUnits } from '../utils/armyDefinitions';
import { useFactionUnits } from '../hooks/useFactionUnits';
import { unitMatchesArmy } from '../utils/subFactions';
import EditArmyModal from './EditArmyModal';
import UnitDetailTab from './UnitDetailTab';
import BattleModeTab from './BattleModeTab';
import ArmyHeaderCard from './ArmyHeaderCard';
import WarlordWarningBanner from './WarlordWarningBanner';
import CategorySection from './CategorySection';
import ArmyTopBar from './ArmyTopBar';
import CeilingAlert from './CeilingAlert';

interface ArmyDetailTabProps {
  army: Army;
  onBack: () => void;
  // Functional updater rather than a plain Army: the caller (OpenForgeTab)
  // resolves this against the latest committed armies state, not a
  // snapshot captured at render time. This lets N rapid interactions
  // (duplicate/add/delete/etc.) all apply instead of racing against a
  // stale `army` prop and silently dropping updates.
  onArmyUpdate: (update: (prevArmy: Army) => Army) => void;
  /**
   * Whether the Edit modal is open. Owned by the parent (by army id) so that, when another tab
   * changes this army, the view and the modal close together and one notice names both.
   */
  isEditing: boolean;
  onEditStart: () => void;
  onEditEnd: () => void;
}

export default function ArmyDetailTab({
  army,
  onBack,
  onArmyUpdate,
  isEditing,
  onEditStart,
  onEditEnd,
}: ArmyDetailTabProps) {
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [isBattleModeOpen, setIsBattleModeOpen] = useState(false);
  // Store only the id of the open unit, not the Unit object itself. The
  // displayed unit is derived below from the latest `army` prop on every
  // render, so it can never go stale after an update.
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  // Why the last add, duplicate or model-count change was refused (4,000-point ceiling).
  const [ceilingError, setCeilingError] = useState<string | null>(null);
  const { units: allUnits, loading } = useFactionUnits(army.edition, army.faction, army.subFaction);

  const allArmyUnits = getArmyUnits(army);
  const currentPoints = getArmyTotalPoints(army);
  const isOverPoints = currentPoints > army.points;
  const compositionWarnings = getEdition(army.edition).getCompositionWarnings(army);
  const selectedUnit = selectedUnitId
    ? (allArmyUnits.find((u) => u.id === selectedUnitId) ?? null)
    : null;
  const otherArmyItemCounts = useMemo(
    () =>
      selectedUnitId
        ? countArmyItems(getArmyUnits(army).filter((u) => u.id !== selectedUnitId))
        : new Map<string, number>(),
    [army, selectedUnitId]
  );

  // True (and shows the message) when taking the army to `nextArmy` is refused.
  const refuseIfInvalid = (nextArmy: Army): boolean => {
    const error = getArmyChangeError(army, nextArmy);
    setCeilingError(error);
    return error !== null;
  };

  // Get available units for selection
  const getAvailableUnits = (category: string): Unit[] => {
    const categoryRoles = getCategoryRoles(category);
    let filteredUnits = categoryRoles
      ? allUnits.filter((unit: Unit) => categoryRoles.includes(unit.role))
      : allUnits;
    filteredUnits = filteredUnits.filter((unit: Unit) =>
      unitMatchesArmy(unit.faction, army.faction, army.subFaction, army.edition)
    );
    return filteredUnits;
  };

  //adds unit selected to the relevant category
  const handleAddUnit = (unit: Unit, category: string): void => {
    const armyUnit = createArmyUnit(unit);
    if (refuseIfInvalid(appendUnitToCategory(army, category, armyUnit))) return;

    onArmyUpdate((prevArmy) =>
      keepWithinArmyLimits(prevArmy, appendUnitToCategory(prevArmy, category, armyUnit))
    );
  };

  const handleDeleteUnit = (unitId: string, category: string) => {
    setCeilingError(null);
    onArmyUpdate((prevArmy) => {
      const updatedArmy = { ...prevArmy };
      switch (category) {
        case 'Characters':
          updatedArmy.characters = (prevArmy.characters || []).filter((u) => u.id !== unitId);
          break;
        case 'Battleline':
          updatedArmy.battleline = (prevArmy.battleline || []).filter((u) => u.id !== unitId);
          break;
        case 'Dedicated Transports':
          updatedArmy.dedicatedTransports = (prevArmy.dedicatedTransports || []).filter(
            (u) => u.id !== unitId
          );
          break;
        case 'Other Datasheets':
          updatedArmy.otherDatasheets = (prevArmy.otherDatasheets || []).filter(
            (u) => u.id !== unitId
          );
          break;
        case 'Allied Units':
          updatedArmy.alliedUnits = (prevArmy.alliedUnits || []).filter((u) => u.id !== unitId);
          break;
      }
      return updatedArmy;
    });
    setOpenMenuId(null);
  };

  const handleDuplicateUnit = (unit: Unit, category: string) => {
    // Generated once per click (not inside the updater, which may be
    // re-invoked by React) so each of N rapid clicks yields a distinct id
    // (see copyArmyUnit in unitUtils).
    const duplicatedUnit = copyArmyUnit(unit);
    if (refuseIfInvalid(appendUnitToCategory(army, category, duplicatedUnit))) {
      setOpenMenuId(null);
      return;
    }

    onArmyUpdate((prevArmy) =>
      keepWithinArmyLimits(prevArmy, appendUnitToCategory(prevArmy, category, duplicatedUnit))
    );
    setOpenMenuId(null);
  };

  const handleMakeWarlord = (unitId: string, category: string) => {
    if (category !== 'Characters') return; // Only characters can be warlord

    setCeilingError(null);
    onArmyUpdate((prevArmy) => {
      const updatedArmy = { ...prevArmy };
      if (updatedArmy.characters) {
        // remove warlord from all characters, then assign the new one
        updatedArmy.characters = updatedArmy.characters.map((u) => ({
          ...u,
          isWarlord: u.id === unitId,
        }));
      }
      return updatedArmy;
    });
    setOpenMenuId(null);
  };

  // False when the change is refused.
  const handleUnitUpdate = (update: (prevUnit: Unit) => Unit): boolean => {
    if (!selectedUnitId || !selectedUnit) return false;
    const unitId = selectedUnitId;
    const replaceUnit = (target: Army): Army => {
      const updatedArmy = { ...target };
      for (const cat of CATEGORIES) {
        const list = target[cat];
        if (list) {
          const index = list.findIndex((u) => u.id === unitId);
          if (index !== -1) {
            const newList = [...list];
            newList[index] = update(list[index]);
            updatedArmy[cat] = newList;
            return updatedArmy;
          }
        }
      }
      return target;
    };
    if (refuseIfInvalid(replaceUnit(army))) return false;

    onArmyUpdate((prevArmy) => keepWithinArmyLimits(prevArmy, replaceUnit(prevArmy)));
    return true;
  };

  //controls which category is expanded to add available units
  const handleToggleCategory = (category: string) => {
    setExpandedCategory(expandedCategory === category ? null : category);
  };

  const handleEditArmy = (updatedData: Partial<Army>) => {
    onArmyUpdate((prevArmy) => applyArmyEdit(prevArmy, updatedData));
    onEditEnd();
  };

  const categories = [
    'Characters',
    'Battleline',
    'Dedicated Transports',
    'Other Datasheets',
    'Allied Units',
  ];

  if (selectedUnit) {
    return (
      <>
        <CeilingAlert message={ceilingError} />
        <UnitDetailTab
          unit={selectedUnit}
          otherArmyItemCounts={otherArmyItemCounts}
          onBack={() => {
            setCeilingError(null);
            setSelectedUnitId(null);
          }}
          onUpdate={handleUnitUpdate}
        />
      </>
    );
  }

  if (isBattleModeOpen) {
    return <BattleModeTab army={army} onBack={() => setIsBattleModeOpen(false)} />;
  }

  return (
    <div className="relative pb-4">
      <ArmyTopBar
        currentPoints={currentPoints}
        armyPoints={army.points}
        isOverPoints={isOverPoints}
        onBack={onBack}
        onBattleMode={() => setIsBattleModeOpen(true)}
      />

      <CeilingAlert message={ceilingError} />

      <div className="px-4 relative z-10">
        <ArmyHeaderCard army={army} onEdit={onEditStart} />

        <WarlordWarningBanner warnings={compositionWarnings} />

        <div className="space-y-3">
          {categories.map((category) => (
            <CategorySection
              key={category}
              category={category}
              categoryUnits={getUnitsForCategory(army, category)}
              availableUnits={getAvailableUnits(category)}
              isExpanded={expandedCategory === category}
              loading={loading}
              openMenuId={openMenuId}
              onToggleCategory={() => handleToggleCategory(category)}
              onSelectUnit={(unitId) => {
                setCeilingError(null);
                setSelectedUnitId(unitId);
              }}
              onToggleMenu={(unitId) => setOpenMenuId(openMenuId === unitId ? null : unitId)}
              onCloseMenu={() => setOpenMenuId(null)}
              onDuplicate={(unit) => handleDuplicateUnit(unit, category)}
              onMakeWarlord={(unitId) => handleMakeWarlord(unitId, category)}
              onDelete={(unitId) => handleDeleteUnit(unitId, category)}
              onAddUnit={(unit) => handleAddUnit(unit, category)}
            />
          ))}
        </div>
      </div>
      {isEditing && (
        <EditArmyModal
          key={army.id}
          isOpen={true}
          onClose={onEditEnd}
          onSubmit={handleEditArmy}
          army={army}
        />
      )}
    </div>
  );
}
