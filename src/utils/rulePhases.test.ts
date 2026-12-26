import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { readPhases } from './rulePhases';
import { HAS_REAL_DATA, REAL_DATA_DIR, loadRealFactionSync } from './testRealData';

// Every text here is invented.
const phases = (text: string): string[] => readPhases(text).phases;

describe('a phase used as the time of the rule', () => {
  it.each([
    ['In your Movement phase, this crew may repaint its banner.', ['Movement']],
    ['At the start of the Fight phase, this crew sings.', ['Fight']],
    ['At the end of your opponent’s Charge phase, this crew bows.', ['Charge']],
    ['Once per battle, at the start of your Command phase, ring the bell.', ['Command']],
    ['While this cook leads a crew, in your Shooting phase, hand out soup.', ['Shooting']],
    ['Each time this crew is picked in your Shooting phase, it may wave.', ['Shooting']],
    ['In the Battle-shock step of your Command phase, pass the flask.', ['Command']],
  ])('reads %s', (text, expected) => {
    expect(phases(text)).toEqual(expected);
  });

  it('reads several phases, in turn order, from one list or several sentences', () => {
    expect(phases('In your Shooting phase or the Fight phase, wave a flag.')).toEqual([
      'Shooting',
      'Fight',
    ]);
    expect(
      phases('At the start of the Fight phase, bow. In your Command phase, ring the bell.')
    ).toEqual(['Command', 'Fight']);
  });

  it('keeps the phase over sentences that follow on from it', () => {
    expect(
      phases(
        'In your Command phase, pick one crew. That unit must tidy up. If it does, roll one die. ' +
          'You can only use this ability once per battle.'
      )
    ).toEqual(['Command']);
    expect(
      phases('At the start of the Fight phase, choose one:\n■ Sing loudly.\n■ Dance badly.')
    ).toEqual(['Fight']);
    expect(
      phases('In your Shooting phase, one foe is muddled. While a unit is muddled, it sulks.')
    ).toEqual(['Shooting']);
  });

  it('gives the words that decided it', () => {
    expect(readPhases('At the start of your Command phase, ring the bell.').evidence).toEqual([
      { phase: 'Command', phrase: 'at the start of your command phase' },
    ]);
  });

  it('skips who may take the rule, and joins a sentence wrapped over two lines', () => {
    expect(
      phases('Lantern Bearer model only. At the start of the Fight\nphase, raise the lamp.')
    ).toEqual(['Fight']);
  });
});

describe('words that say how long something lasts', () => {
  it('do not add a phase', () => {
    expect(phases('In your Shooting phase, dim the lamps until the end of the phase.')).toEqual([
      'Shooting',
    ]);
  });

  it('give no phase on their own', () => {
    expect(phases('The lamps stay dim until the start of your next Command phase.')).toEqual([]);
    expect(phases('Each time the lamp flares, it glows until the end of the phase.')).toEqual([]);
  });

  it.each([
    'until the start of your next Command phase',
    'until the end of the turn',
    'until the start of your next turn',
    'until the end of the battle',
  ])('give no phase to a gift that lasts "%s", usable in later phases', (lasting) => {
    expect(phases(`In your Command phase, one crew glows ${lasting}.`)).toEqual([]);
  });

  it.each([
    ['a held objective', 'At the end of your Command phase, that flag remains under your control.'],
    ['a secured objective', 'At the end of your Command phase, that flag is secured by your army.'],
    [
      'a charge ban until the turn ends',
      'In your Shooting phase, this crew may stroll. If it does, until the end of the turn, ' +
        'this unit is not eligible to declare a charge.',
    ],
    [
      'a charge ban this turn',
      'In your Movement phase, this crew cannot declare a charge this turn.',
    ],
    ['an effect this turn', 'In your Shooting phase, this crew counts as having waved this turn.'],
    [
      'a granted past',
      'In your Movement phase, this crew may cheer even if it advanced this turn.',
    ],
    [
      'the rest of the battle',
      'In your Command phase, this crew glows for the rest of the battle.',
    ],
  ])('give no phase for %s', (_, text) => {
    expect(phases(text)).toEqual([]);
  });

  it.each([
    'In your Shooting phase, if this crew disembarked from a Cart this turn, wave.',
    'In your Shooting phase, provided it Remained Stationary this turn, wave.',
    'In your Shooting phase, pick one flag that has not been moved this turn.',
  ])('keep the phase when "this turn" is only a condition: %s', (text) => {
    expect(phases(text)).toEqual(['Shooting']);
  });
});

describe('no phase', () => {
  it.each([
    ['nothing is named', 'This crew has sturdy boots.'],
    ['any phase', 'Once per battle, in any phase, ring the bell.'],
    ['the start of any phase', 'At the start of any phase, ring the bell.'],
    ['each phase', 'At the end of each phase, mend the banner.'],
    ['an untied effect first', 'This crew has sturdy boots. In your Command phase, ring a bell.'],
    ['an untied effect last', 'In your Command phase, ring a bell. This crew has sturdy boots.'],
    [
      'an untied effect with its own "that"',
      'In your Command phase, ring a bell. Each time a crew sings a song, clap after that song.',
    ],
    ['two effects in one sentence', 'This crew has boots and in your Command phase rings a bell.'],
    ['a manner, not a time', 'When insulted, this crew may wave as if it were your Fight phase.'],
    ['an earlier time', 'Each time this crew waves, if it moved in your Movement phase, cheer.'],
    ['a condition about a phase gone by', 'If this crew advanced in your Movement phase, cheer.'],
    ['a later time', 'When insulted, cheer in your next Fight phase.'],
    ['a frequency only', 'This crew may cheer once per Command phase.'],
  ])('for %s', (_, text) => {
    expect(readPhases(text)).toEqual({ phases: [], evidence: [] });
  });

  it('for empty text', () => {
    expect(phases('')).toEqual([]);
  });
});

describe('regression guards for false phase hiding', () => {
  it('ignores STATE short stems (led, seen) and mid-word substrings', () => {
    expect(
      phases('In your Shooting phase, one crew cheered. While a unit is led, it cheers.')
    ).toEqual([]);
    expect(
      phases('In your Shooting phase, one crew cheered. While a unit is seen, it cheers.')
    ).toEqual([]);
    expect(
      phases(
        'In your Command phase, this crew rolled a bell. While a unit is controlled, it rings.'
      )
    ).toEqual([]);
  });

  it('rejects overly broad follow-on sentences starting with "It" or "Until"', () => {
    expect(phases('In your Command phase, ring the bell. It has sturdy boots.')).toEqual([]);
    expect(phases('In your Command phase, ring the bell. Until a model rests, add 1.')).toEqual([]);
    expect(
      phases('In your Shooting phase, dim the lamps. Until the end of the phase, add 1 to rolls.')
    ).toEqual(['Shooting']);
  });

  it.each([
    [
      'until ... destroyed',
      'In your Shooting phase, pick one foe. Until that foe is destroyed, add 1.',
    ],
    ['until the end of the round', 'In your Command phase, glow until the end of the round.'],
    [
      'until the start of the next round',
      'In your Command phase, glow until the start of the next round.',
    ],
    [
      "until either player's turn",
      "In your Command phase, glow until the end of either player's turn.",
    ],
    [
      "until each player's phase",
      "In your Command phase, glow until the start of each player's Command phase.",
    ],
    [
      'until each of your phases',
      'In your Command phase, glow until the end of each of your Movement phases.',
    ],
    ['until their next phase', 'In your Command phase, glow until their next Command phase.'],
    [
      'until the end of each of your turns',
      'In your Command phase, this crew glows until the end of each of your turns.',
    ],
    [
      'until the end of this battle round',
      'In your Shooting phase, add 1 to rolls until the end of this battle round.',
    ],
    [
      'until the end of that battle round',
      'In your Shooting phase, add 1 to rolls until the end of that battle round.',
    ],
    [
      'until the end of this round',
      'In your Command phase, this crew glows until the end of this round.',
    ],
    [
      'until the end of the current turn',
      'In your Movement phase, add 2 to speed until the end of the current turn.',
    ],
    [
      'until the end of the current battle round',
      'In your Shooting phase, add 1 to rolls until the end of the current battle round.',
    ],
    [
      'until the end of each of their rounds',
      'In your Command phase, this crew glows until the end of each of their rounds.',
    ],
    [
      'for the current battle round without until',
      'In your Shooting phase, add 1 to rolls for the current battle round.',
    ],
  ])('gives no phase when an effect outlasts the phase (%s)', (_, text) => {
    expect(phases(text)).toEqual([]);
  });

  it.each([
    [
      'cannot declare a charge',
      'In your Movement phase, this crew may leap, but it cannot declare a charge.',
    ],
    ['can not declare a charge', 'In your Movement phase, this crew can not declare a charge.'],
    ['may not declare a charge', 'In your Shooting phase, this crew may not declare a charge.'],
    [
      'not eligible to declare a charge',
      'In your Movement phase, this crew is not eligible to declare a charge.',
    ],
  ])('gives no phase for a charge ban without "this turn" (%s)', (_, text) => {
    expect(phases(text)).toEqual([]);
  });

  it('gives no phase when a conjunction joins an untimed trigger and a phased trigger without a comma', () => {
    expect(phases('When this crew sings or in your Shooting phase, wave.')).toEqual([]);
    expect(phases('Each time this crew attacks and in your Movement phase, cheer.')).toEqual([]);
  });
});

describe.runIf(HAS_REAL_DATA)(
  'readPhases over real 10th-edition faction files',
  { timeout: 60_000 },
  () => {
    it('never throws and never hides rules with unguarded lasting effects or charge bans', () => {
      const violations: string[] = [];
      let abilityCount = 0;
      const unguardedLasting = [
        /\buntil\b[^.!?,]*\bdestroyed\b/i,
        /\buntil\b[^.!?,]*\b(?:either|each) player(?:'|’)?s\b/i,
        /\buntil\b[^.!?,]*\bround\b/i,
        /\b(?:cannot|can ?not|may not|not eligible to) declare (?:a )?charges?\b/i,
      ];

      for (const file of fs.readdirSync(REAL_DATA_DIR).filter((f) => f.endsWith('.json'))) {
        for (const unit of loadRealFactionSync(file.replace(/\.json$/, ''))) {
          for (const ability of unit.abilities) {
            abilityCount += 1;
            const description = typeof ability === 'string' ? ability : ability.description;
            const abilityName = typeof ability === 'string' ? ability : ability.name;
            const reading = readPhases(description);
            if (reading.phases.length > 0 && unguardedLasting.some((p) => p.test(description))) {
              violations.push(`${file}:${unit.id}:${abilityName}`);
            }
          }
        }
      }

      expect(abilityCount).toBeGreaterThan(1000);
      expect(violations).toEqual([]);
    });
  }
);
