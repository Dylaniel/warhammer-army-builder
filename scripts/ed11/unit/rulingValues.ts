// What each field a ruling can name can hold. Pure. A field of no known form is not checked
// here: nothing uses it, so the report lists its ruling as unused.

export interface FieldValues {
  /** In words, for the error. */
  expected: string;
  accepts: (value: string) => boolean;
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

/** A number, or a dice roll such as "D6+1". */
function amount(min: number, ...words: string[]): FieldValues {
  const number = whole(min, Infinity, ...words);
  return {
    expected: `${number.expected} or dice such as "D6+1"`,
    accepts: (value) => number.accepts(value) || /^([1-9]\d*)?D[36](\+[1-9]\d*)?$/.test(value),
  };
}

const oneOf = (...words: string[]): FieldValues => ({
  expected: words.map((w) => `"${w}"`).join(' or '),
  accepts: (value) => words.includes(value),
});

// Rolls are written without their "+", as the unit files have them.
const STATS: Record<string, FieldValues> = {
  movement: amount(0, '-'),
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

const TAG: FieldValues = {
  expected: '"present", "absent", a rating such as "2" or "4+", or ": <condition>"',
  accepts: (value) =>
    /^(present|absent|([dD]?\d+(\+\d+)?\+?)?(: \S.*)?)$/.test(value) && value !== '',
};

const PRESENCE = oneOf('present', 'absent');
const COUNT = whole(0, Infinity);
const TEXT: FieldValues = {
  expected: 'rules text',
  accepts: (value) => value.trim() !== '' && !/^-?\d+$/.test(value),
};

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
