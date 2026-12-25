import { describe, it, expect } from 'vitest';
import { readPhases } from './rulePhases';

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
