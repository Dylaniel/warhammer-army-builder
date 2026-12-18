import React, { useState } from 'react';
import { Army, Unit } from '../types/army';
import {
  createArmyUnit,
  calculateArmyPoints,
  generateArmyUnitId,
  getSafeUnitPoints,
  getWarlordStatus,
} from '../utils/unitUtils';
import { getCeilingGrowthError, keepWithinCeiling } from '../utils/armyLimits';
import { applyArmyEdit } from '../utils/armyForm';
import { getCategoryRoles, getUnitsForCategory } from '../utils/armyCategories';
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
  const { units: allUnits, loading } = useFactionUnits(army.faction, army.subFaction);

  const allArmyUnits = [
    ...(army.characters || []),
    ...(army.battleline || []),
    ...(army.dedicatedTransports || []),
    ...(army.otherDatasheets || []),
    ...(army.alliedUnits || []),
  ];
  const currentPoints = calculateArmyPoints(allArmyUnits);
  const isOverPoints = currentPoints > army.points;
  const warlordStatus = getWarlordStatus(army);
  const selectedUnit = selectedUnitId
    ? (allArmyUnits.find((u) => u.id === selectedUnitId) ?? null)
    : null;

  // True (and shows the message) when taking the army to `nextTotal` is refused.
  const refuseIfOverCeiling = (nextTotal: number): boolean => {
    const error = getCeilingGrowthError(currentPoints, nextTotal);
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
      unitMatchesArmy(unit.faction, army.faction, army.subFaction)
    );
    return filteredUnits;
  };

  //adds unit selected to the relevant category
  const handleAddUnit = (unit: Unit, category: string): void => {
    const armyUnit = createArmyUnit(unit);
    if (refuseIfOverCeiling(currentPoints + getSafeUnitPoints(armyUnit))) return;

    onArmyUpdate((prevArmy) => {
      const updatedArmy = { ...prevArmy };
      switch (category) {
        case 'Characters':
          updatedArmy.characters = [...(prevArmy.characters || []), armyUnit];
          break;
        case 'Battleline':
          updatedArmy.battleline = [...(prevArmy.battleline || []), armyUnit];
          break;
        case 'Dedicated Transports':
          updatedArmy.dedicatedTransports = [...(prevArmy.dedicatedTransports || []), armyUnit];
          break;
        case 'Other Datasheets':
          updatedArmy.otherDatasheets = [...(prevArmy.otherDatasheets || []), armyUnit];
          break;
        case 'Allied Units':
          updatedArmy.alliedUnits = [...(prevArmy.alliedUnits || []), armyUnit];
          break;
      }
      return keepWithinCeiling(prevArmy, updatedArmy);
    });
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
    // re-invoked by React) so each of N rapid clicks yields a distinct,
    // full-base-id-preserving id — see generateArmyUnitId in unitUtils.
    // The copy is never the Warlord, so the army can't end up with two HQ-marked units.
    const duplicatedUnit = {
      ...unit,
      id: generateArmyUnitId(unit.id),
      ...(unit.isWarlord ? { isWarlord: false } : {}),
    };
    if (refuseIfOverCeiling(currentPoints + getSafeUnitPoints(unit))) {
      setOpenMenuId(null);
      return;
    }

    onArmyUpdate((prevArmy) => {
      const updatedArmy = { ...prevArmy };
      switch (category) {
        case 'Characters':
          updatedArmy.characters = [...(prevArmy.characters || []), duplicatedUnit];
          break;
        case 'Battleline':
          updatedArmy.battleline = [...(prevArmy.battleline || []), duplicatedUnit];
          break;
        case 'Dedicated Transports':
          updatedArmy.dedicatedTransports = [
            ...(prevArmy.dedicatedTransports || []),
            duplicatedUnit,
          ];
          break;
        case 'Other Datasheets':
          updatedArmy.otherDatasheets = [...(prevArmy.otherDatasheets || []), duplicatedUnit];
          break;
        case 'Allied Units':
          updatedArmy.alliedUnits = [...(prevArmy.alliedUnits || []), duplicatedUnit];
          break;
      }
      return keepWithinCeiling(prevArmy, updatedArmy);
    });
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

  const handleUnitUpdate = (update: (prevUnit: Unit) => Unit) => {
    if (!selectedUnitId || !selectedUnit) return;
    const unitId = selectedUnitId;
    const nextUnitPoints = getSafeUnitPoints(update(selectedUnit));
    if (refuseIfOverCeiling(currentPoints - getSafeUnitPoints(selectedUnit) + nextUnitPoints)) {
      return;
    }

    onArmyUpdate((prevArmy) => {
      const updatedArmy = { ...prevArmy };
      for (const cat of [
        'characters',
        'battleline',
        'dedicatedTransports',
        'otherDatasheets',
        'alliedUnits',
      ] as const) {
        const list = prevArmy[cat];
        if (list) {
          const index = list.findIndex((u) => u.id === unitId);
          if (index !== -1) {
            const newList = [...list];
            newList[index] = update(list[index]);
            updatedArmy[cat] = newList;
            return keepWithinCeiling(prevArmy, updatedArmy);
          }
        }
      }
      return prevArmy;
    });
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
      {/* Static Background at the very top */}
      <div className="absolute top-0 left-0 right-0 h-14 bg-gray-900 border-b border-gray-700 z-0"></div>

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

        <WarlordWarningBanner status={warlordStatus} />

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
