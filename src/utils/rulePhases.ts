/**
 * Which phases a rule's own text says it is used in. Pure.
 *
 * Deliberately narrow, so that a rule is never hidden in a phase where it can be used: an empty
 * answer means "no phase", which Battle Mode shows in every phase. A text gets phases only when
 *
 * - every phase it names is the time it is used ("in your X phase", "at the start of the X
 *   phase"), or says no time at all ("until ... X phase", "as if it were your X phase"): any other
 *   mention (a move made in an earlier phase, "your next ...") gives no phase;
 * - it never happens in "any" or "each" phase;
 * - nothing it gives lasts beyond the phase ("until your next turn"), because that can be used in
 *   the phases after. Only losing the right to declare a charge is allowed to;
 * - its first sentence names the time, and every later one either names a time too or refers back
 *   ("that unit", "if you do", a list item, a die result). A sentence that does neither is read as
 *   an effect of its own, not tied to a phase.
 */
import type { GamePhase } from '../types/army';

export const GAME_PHASES: readonly GamePhase[] = [
  'Command',
  'Movement',
  'Shooting',
  'Charge',
  'Fight',
];

export const isGamePhase = (value: unknown): value is GamePhase =>
  GAME_PHASES.some((phase) => phase === value);

/** A phase the text uses as a time, with the words that decided it. */
export interface PhaseEvidence {
  phase: GamePhase;
  phrase: string;
}

export interface PhaseReading {
  /** In turn order; empty for no phase. */
  phases: GamePhase[];
  evidence: PhaseEvidence[];
}

const NONE: PhaseReading = { phases: [], evidence: [] };

/**
 * Plain apostrophes, hyphens and spaces, without the data's bold and italic marks, and with a
 * sentence that the data wrapped over two lines joined again.
 */
const clean = (text: string): string =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[‐‑]/g, '-')
    .replace(/\^\^|\*\*/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/(?<![.!?:\s]) ?\n ?(?=[a-z])/g, ' ')
    .toLowerCase();

/** Sentences, lines and list items. */
const toSentences = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+|\n+|(?=[■•])/)
    .map((part) => part.trim())
    .filter((part) => part !== '');

const NAME = '(?:command|movement|shooting|charge|fight)';
const PHASE_MENTION = new RegExp(
  `\\b${NAME}(?:(?: ?, ?| or | and | ?/ ?)(?:the )?${NAME})* phases?\\b`,
  'g'
);
const EVERY_PHASE = /\b(?:in|during|(?:start|end) of) (?:any|each|every|a|either) phase\b/g;

const OWNER =
  "(?:(?:your opponent's|either player's|each player's|each of your|your|the|each|their) )?";
const LASTS = new RegExp(
  `\\b(?:until|unit(?= the start)) (?:the )?(?:(?:start|end|beginning) of )?(?:(?:the|your opponent's|your|its|that|their) )?(?:next )?$`
);
const AT = new RegExp(
  `\\b(?:in|during|at the (?:start|end) of|at the (?:start or end|end or start) of)(?: the [\\w-]+(?: [\\w-]+)? step of)? ${OWNER}$`
);
/** An effect that ends later than the phase it starts in. */
const OUTLASTS = new RegExp(
  `\\b(?:until|unit(?= the start)) (?:the )?(?:(?:start|end|beginning) of )?(?:(?:the|your opponent's|your|its) )?(?:next )?(?:turn|battle|${NAME} phase)\\b`,
  'g'
);
/** The one lasting effect with nothing to use later: losing the charge (the data has typos). */
const ONLY_NO_CHARGE = /^, [^,.]*\bnot \w+ to \w+ a charge\b[^,]*$/;
/** Not a time: the way something is done. */
const AS_IF = /\bas if it (?:were|was) (?:(?:your|the) )?$/;
/** "... and the X phase": a further phase of the same list, read as the one before it. */
const ALSO =
  /^,? ?(?:and|or|\/) ?(?:(?:at )?the (?:start|end) of |in |during )?(?:(?:your opponent's|your|the) )?$/;

/** What may stand before the time: nothing, a list mark, a limit, a condition or a trigger. */
const OPENINGS: readonly RegExp[] = [
  /^(?:[■•-] ?)?(?:(?:once|twice) )?$/,
  /^(?:[■•-] ?)?(?:(?:once|twice|up to twice|in addition|additionally|also|then|instead)\b[^,]*, ?)+$/,
  /^(?:[■•-] ?)?(?:(?:once|twice|in addition)\b[^,]*, ?)*(?:while|if)\b[^,]*, $/,
  /^(?:[■•-] ?)?(?:(?:once|twice|in addition|while|if)\b[^,]*, ?)*(?:each time|when|whenever|after|just after|before|the first time|if|you can use this ability)\b[^,]*$/,
];
/** A condition about what already happened names an earlier time, not the time of use. */
const PAST =
  /\b(?:if|that|which|unless)\b.*\b(?:made|remained|advanced|moved|fell|shot|fought|charged|arrived|disembarked|was|were|did|has|have|had)\b/;

/** Who may take it, and limits on using it: not an effect of their own. */
const LIMITS: readonly RegExp[] = [
  /^(?:you (?:can|cannot|can only|may not) [^.]*\bthis (?:ability|stratagem)\b|this ability (?:can|cannot)\b)/,
  /^(?:each|a|the same) (?:\w+ )?(?:unit|model) (?:can|cannot) (?:only )?(?:be selected|be affected)/,
  /^(?:this unit|this model|the bearer|each unit|each model) (?:cannot|can only) [^.]*\bper (?:phase|turn|battle round)\.?$/,
  /^(?:designer's note|(?:once|twice) per (?:battle|turn|battle round)\.?$)/,
  /^(?:[\w'-]+ ){0,8}(?:model|unit)(?: with [^.]*)?(?: \([^)]*\))? only(?: \([^)]*\))?\.$/,
  /^(?:[\w'-]+ ){1,3}only\.$/,
];

const LIST_ITEM = /^(?:[■•]|- )/;
const FOLLOWS_ON =
  /^(?:if (?:you do|so|it does|successful|passed|failed|the (?:test|result|roll))|(?:when|while) doing so|when you do|to do so|in either case|until |on an? |on each|otherwise|then |it |they |those )|\b(?:those|the selected|the chosen|selected (?:enemy |friendly )?(?:unit|model|objective)|this way|doing so|if you do)\b/;
const DEMONSTRATIVE =
  /\bthat (?:(?:enemy|friendly|same|selected) )?(unit|model|enemy|phase|weapon|objective|marker|roll|attack|test|move|turn|result|effect|target|ability)\b/g;

/** The meaning of a state an earlier sentence gave: "While a unit is pinned, ...". */
const STATE =
  /^(?:while|each time) (?:(?:a|an enemy|this) (?:unit|model) is )?(?!destroyed)(\w+?)(?:ed|en)\b/;

/** "That unit" points at an earlier sentence unless this one brought the unit in itself. */
const refersBack = (sentence: string): boolean => {
  if (FOLLOWS_ON.test(sentence)) return true;
  return Array.from(sentence.matchAll(DEMONSTRATIVE)).some((match) => {
    const before = sentence.slice(0, match.index);
    return !new RegExp(`\\b(?:an?|one|any)\\b[^,]*\\b${match[1]}\\b`).test(before);
  });
};

type Mention = 'time' | 'untimed' | 'other';

interface Sentence {
  evidence: PhaseEvidence[];
  other: boolean;
}

const readSentence = (sentence: string): Sentence => {
  const evidence: PhaseEvidence[] = [];
  let other =
    Array.from(sentence.matchAll(EVERY_PHASE)).some(
      (match) => !/\buntil (?:the )?$/.test(sentence.slice(0, match.index))
    ) ||
    Array.from(sentence.matchAll(OUTLASTS)).some(
      (match) => !ONLY_NO_CHARGE.test(sentence.slice(match.index + match[0].length))
    );
  let previous: { kind: Mention; end: number; lead: string } | null = null;
  for (const match of Array.from(sentence.matchAll(PHASE_MENTION))) {
    const before = sentence.slice(0, match.index);
    let kind: Mention = 'other';
    let lead = '';
    const time = AT.exec(before);
    if (previous !== null && ALSO.test(sentence.slice(previous.end, match.index))) {
      ({ kind, lead } = previous);
    } else if (LASTS.test(before) || AS_IF.test(before)) {
      kind = 'untimed';
    } else if (time !== null) {
      const opening = before.slice(0, time.index);
      if (OPENINGS.some((pattern) => pattern.test(opening)) && !PAST.test(opening)) {
        kind = 'time';
        lead = time[0];
      }
    }
    if (kind === 'other') other = true;
    if (kind === 'time') {
      for (const name of match[0].match(new RegExp(NAME, 'g')) ?? []) {
        const phase = GAME_PHASES.find((known) => known.toLowerCase() === name);
        if (phase !== undefined) evidence.push({ phase, phrase: `${lead}${name} phase` });
      }
    }
    previous = { kind, end: match.index + match[0].length, lead };
  }
  return { evidence, other };
};

export const readPhases = (text: string): PhaseReading => {
  const evidence: PhaseEvidence[] = [];
  let earlier = '';
  for (const sentence of toSentences(clean(text))) {
    const state = STATE.exec(sentence)?.[1];
    const definesState = state !== undefined && earlier.includes(state);
    earlier += ` ${sentence}`;
    const read = readSentence(sentence);
    if (read.other) return NONE;
    if (read.evidence.length > 0) {
      evidence.push(...read.evidence);
      continue;
    }
    if (LIMITS.some((limit) => limit.test(sentence))) continue;
    if (evidence.length === 0) return NONE;
    if (!LIST_ITEM.test(sentence) && !definesState && !refersBack(sentence)) return NONE;
  }
  const phases = GAME_PHASES.filter((phase) => evidence.some((found) => found.phase === phase));
  return phases.length > 0 ? { phases, evidence } : NONE;
};
