// What each field a ruling can name can hold. Pure. A field of no known form is not checked
// here: nothing uses it, so the report lists its ruling as unused.

export interface FieldValues {
  /** In words, for the error. */
  expected: string;
  accepts: (value: string) => boolean;
  /** The field holds words, so a JSON number is refused whatever it reads as. */
  textOnly?: boolean;
}

/** A whole number from `min` to `max`, or one of `words`. */
function whole(min: number, max: number, ...words: string[]): FieldValues {
  const range = max === Infinity ? `${min} or more` : `from ${min} to ${max}`;
  return {
    expected: [`a whole number ${range}`, ...words.map((w) => `"${w}"`)].join(' or '),
    accepts: (value) =>
      words.includes(value) ||
      (/^(0|-?[1-9]\d*)$/.test(value) && Number(value) >= min && Number(value) <= max),
  };
}

/** A dice roll: "D3" or "D6", with a count before ("2D6") and "+N" after ("D6+1"). */
const DICE = /^([1-9]\d*)?D[36](\+[1-9]\d*)?$/;

/** A number, or a dice roll such as "D6+1". */
function amount(min: number, ...words: string[]): FieldValues {
  const number = whole(min, Infinity, ...words);
  return {
    expected: `${number.expected} or dice such as "D6+1"`,
    accepts: (value) => number.accepts(value) || DICE.test(value),
  };
}

/** A movement characteristic: an amount, or a whole number with a "+" ("20+"), kept as text. */
function movement(): FieldValues {
  const plain = amount(0, '-');
  return {
    expected: `${plain.expected} or a whole number with a "+" such as "20+"`,
    accepts: (value) => plain.accepts(value) || /^(0|[1-9]\d*)\+$/.test(value),
  };
}

const oneOf = (...words: string[]): FieldValues => ({
  expected: words.map((w) => `"${w}"`).join(' or '),
  accepts: (value) => words.includes(value),
});

// Rolls are written without their "+", as the unit files have them.
const STATS: Record<string, FieldValues> = {
  movement: movement(),
  toughness: whole(1, Infinity),
  save: whole(2, 7, '-'),
  wounds: whole(1, Infinity),
  leadership: whole(1, Infinity),
  objectiveControl: whole(0, Infinity, '-'),
  invulnerableSave: whole(2, 7, 'none'),
};

const WEAPON: Record<string, FieldValues> = {
  range: whole(1, Infinity, 'Melee', 'N/A'),
  attacks: amount(0),
  skill: whole(2, 7, '-', 'N/A'),
  strength: amount(0),
  armourPenetration: whole(-Infinity, 0),
  damage: amount(0),
};

/** A rating a rule can carry: a whole number, optionally with a "+" ("4+"), or a dice roll. */
const RATING = /^(\d+\+?|([1-9]\d*)?D[36](\+[1-9]\d*)?)$/;

const TAG: FieldValues = {
  expected: '"present", "absent", a rating such as "2" or "4+", or ": <condition>"',
  accepts: (value) => {
    if (value === 'present' || value === 'absent') return true;
    // The condition starts at the first ": " and must say something.
    const condition = /: \S.*$/.exec(value);
    if (!condition) return RATING.test(value);
    const rating = value.slice(0, condition.index);
    return rating === '' || RATING.test(rating);
  },
};

const PRESENCE = oneOf('present', 'absent');
const COUNT = whole(0, Infinity);
const TEXT: FieldValues = {
  expected: 'rules text',
  accepts: (value) => value.trim() !== '' && !/^\s*[-+]?(\d+(\.\d*)?|\.\d+)\s*$/.test(value),
  textOnly: true,
};

/** A ruling's value as it is applied: a `skill` of "N/A" is the same as "-", no roll to hit. */
export function ruledValue(field: string, value: string): string {
  return /^weapons\[[^\]]+\]\.skill$/.test(field) && value === 'N/A' ? '-' : value;
}

export function fieldValues(field: string): FieldValues | null {
  if (/^(keywords|factionKeywords)\[.+\]$/.test(field)) return PRESENCE;
  if (/^models\[.+\]\.(min|max)$/.test(field)) return COUNT;
  if (/^abilities\[.+\]\.text$/.test(field)) return TEXT;
  if (/^weapons\[[^\]]+\]\.abilities\[.+\]$/.test(field)) return TAG;
  const match = /^(statlines|weapons)\[[^\]]+\]\.(\w+)$/.exec(field);
  if (!match) return null;
  const table = match[1] === 'statlines' ? STATS : WEAPON;
  return Object.hasOwn(table, match[2]) ? table[match[2]] : null;
}
