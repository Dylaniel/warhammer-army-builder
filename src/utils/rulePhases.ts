/**
 * Which phases a rule's own text says it is used in. Pure.
 *
 * Deliberately narrow, so that a rule is never hidden in a phase where it can be used: an empty
 * answer means "no phase", which Battle Mode shows in every phase. A text gets phases only when
 *
 * - every phase it names is the time it is used ("in your X phase", "at the start of the X
 *   phase"), or is only a manner ("as if it were your X phase"): any other mention ("until ...
 *   X phase", a move made in an earlier phase, "your next ...") gives no phase;
 * - it never happens in "any" or "each" phase;
 * - nothing it gives or takes away can last beyond that phase ("until your next turn", "this
 *   turn", "the rest of the battle", an objective that stays yours), because it still matters in
 *   the phases after. Losing the right to declare a charge counts too. "This turn" is allowed
 *   where it only says what already happened ("if it charged this turn");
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
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');

const NAME = '(?:command|movement|shooting|charge|fight)';
const PHASE_MENTION = new RegExp(
  `\\b${NAME}(?:(?: ?, ?| or | and | ?/ ?)(?:the )?${NAME})* phases?\\b`,
  'g'
);
const EVERY_PHASE = /\b(?:in|during|(?:start|end) of) (?:any|each|every|a|either) phase\b/;

const OWNER =
  "(?:(?:your opponent's|either player's|each player's|each of your|your|the|each|their) )?";
const AT = new RegExp(
  `\\b(?:in|during|at the (?:start|end) of)(?: the [\\w-]+(?: [\\w-]+)? step of)? ${OWNER}$`
);
/** An effect that ends later than the phase it starts in. */
const OUTLASTS = new RegExp(
  `\\b(?:until|unit(?= the start)) (?:the )?(?:(?:start|end|beginning) of )?(?:(?:this|that|(?:the )?current|the|your opponent's|either player's|each player's|each of your|each of their|your|its|each|their) )?(?:next )?(?:turns?|(?:battle )?rounds?|battle|${NAME} phases?)\\b|\\buntil\\b[^.!?]*\\bdestroyed\\b`
);
/** A charge restriction still matters in the Charge phase even without "this turn". */
const CHARGE_BAN = /\b(?:cannot|can ?not|may not|not eligible to) declare (?:a )?charges?\b/;
/** An objective that stays yours. */
const HELD = /\b(?:remains? under your control|secured by your army)\b/;
/** A turn or what is left of the game, named without "until". */
const TURN =
  /\b(?:this|that|the same|(?:the )?current) (?:turn|(?:battle )?round)\b|\b(?:rest|remainder) of (?:the|this|that) (?!phase)/g;
/** The words before "this turn" when it only says what already happened. */
const DONE =
  /\b(?:if|provided|that|which|unless|how many)\b[^,;:]*\b(?:disembarked(?: from [\w' -]+)?|remained stationary|moved|advanced|charged|fell back|shot|fought|arrived|issued) $/;
/** ... unless they grant something: "counts as having advanced", "even if it advanced". */
const GRANTED = /\b(?:counts? as|having|even if)\b[^,;:]*$/;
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
  /^(?:[■•-] ?)?(?:(?:once|twice|in addition|while|if)\b[^,]*, ?)*(?:each time|when|whenever|after|just after|before|the first time|if|you can use this ability)\b(?![^,]*\b(?:and|or)\b)[^,]*$/,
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
  /^(?:if (?:you do|so|it does|successful|passed|failed|the (?:test|result|roll))|to do so|in either case|until the end of (?:the|this|that) phase\b|on an? |otherwise)|\b(?:those|selected (?:enemy |friendly )?(?:unit|model|objective)|doing so)\b/;
const DEMONSTRATIVE =
  /\bthat (?:(?:enemy|friendly|same|selected) )?(unit|model|enemy|phase|weapon|objective|marker|roll|attack|test|move|turn|result|effect|target|ability)\b/g;

/** The meaning of a state an earlier sentence gave: "While a unit is pinned, ...". */
const STATE =
  /^(?:while|each time) (?:(?:a|an enemy|this) (?:unit|model) is )?(?!destroyed)(\w{3,}?)(?:ed|en)\b/;

/** "That unit" points at an earlier sentence unless this one brought the unit in itself. */
const refersBack = (sentence: string): boolean => {
  if (FOLLOWS_ON.test(sentence)) return true;
  return Array.from(sentence.matchAll(DEMONSTRATIVE)).some((match) => {
    const before = sentence.slice(0, match.index);
    return !new RegExp(`\\b(?:an?|one|any)\\b[^,]*\\b${match[1]}\\b`).test(before);
  });
};

const lastsThroughTurn = (sentence: string): boolean =>
  Array.from(sentence.matchAll(TURN)).some((match) => {
    const before = sentence.slice(0, match.index);
    return !DONE.test(before) || GRANTED.test(before);
  });

type Mention = 'time' | 'untimed' | 'other';

interface Sentence {
  evidence: PhaseEvidence[];
  other: boolean;
}

const readSentence = (sentence: string): Sentence => {
  const evidence: PhaseEvidence[] = [];
  let other =
    sentence.search(EVERY_PHASE) !== -1 ||
    sentence.search(OUTLASTS) !== -1 ||
    HELD.test(sentence) ||
    CHARGE_BAN.test(sentence) ||
    lastsThroughTurn(sentence);
  let previous: { kind: Mention; end: number; lead: string } | null = null;
  for (const match of Array.from(sentence.matchAll(PHASE_MENTION))) {
    const before = sentence.slice(0, match.index);
    let kind: Mention = 'other';
    let lead = '';
    const time = AT.exec(before);
    if (previous !== null && ALSO.test(sentence.slice(previous.end, match.index))) {
      ({ kind, lead } = previous);
    } else if (AS_IF.test(before)) {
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
    const definesState = state !== undefined && new RegExp(`\\b${state}`).test(earlier);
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
