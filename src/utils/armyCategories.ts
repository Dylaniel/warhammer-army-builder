import { Army, Unit } from '../types/army';

// Map category names to unit roles for filtering
export const getCategoryRoles = (category: string): Unit['role'][] | null => {
  switch (category) {
    case 'Characters':
      return ['HQ'];
    case 'Battleline':
      return ['TROOPS'];
    case 'Dedicated Transports':
      return ['DEDICATED_TRANSPORT'];
    case 'Other Datasheets':
      return ['ELITES', 'FAST_ATTACK', 'HEAVY_SUPPORT', 'FLYER'];
    case 'Allied Units':
      return []; // We will implement allied unit logic later. For now, it should be empty.
    default:
      return null;
  }
};

// Get the army's units for a category
export const getUnitsForCategory = (army: Army, category: string): Unit[] => {
  switch (category) {
    case 'Characters':
      return army.characters || [];
    case 'Battleline':
      return army.battleline || [];
    case 'Dedicated Transports':
      return army.dedicatedTransports || [];
    case 'Other Datasheets':
      return army.otherDatasheets || [];
    case 'Allied Units':
      return army.alliedUnits || [];
    default:
      return [];
  }
};

/** Returns a shallow copy of `army` with `unit` appended to `category` (or unchanged if unknown). */
export const appendUnitToCategory = (army: Army, category: string, unit: Unit): Army => {
  switch (category) {
    case 'Characters':
      return { ...army, characters: [...(army.characters || []), unit] };
    case 'Battleline':
      return { ...army, battleline: [...(army.battleline || []), unit] };
    case 'Dedicated Transports':
      return { ...army, dedicatedTransports: [...(army.dedicatedTransports || []), unit] };
    case 'Other Datasheets':
      return { ...army, otherDatasheets: [...(army.otherDatasheets || []), unit] };
    case 'Allied Units':
      return { ...army, alliedUnits: [...(army.alliedUnits || []), unit] };
    default:
      return army;
  }
};
