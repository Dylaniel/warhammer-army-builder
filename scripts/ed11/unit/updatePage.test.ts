import { describe, expect, it } from 'vitest';
import { updateLines } from './updatePage';

const page = (...lines: string[]) => lines.join('\r\n');

describe('updateLines', () => {
  it('quotes the naming line with its heading and the two lines after it', () => {
    const text = page(
      'Changes.',
      'Errata list',
      '',
      '  Keeper Watch datasheet  ',
      'Change the number to 4.',
      'Change the other to 5.',
      'Unrelated.'
    );
    expect(updateLines(text, 'KEEPER WATCH', [])).toEqual([
      'Errata list / Keeper Watch datasheet / Change the number to 4. / Change the other to 5.',
    ]);
  });

  it('takes no heading from a sentence or a long line, and gives one entry per match', () => {
    const long = 'x'.repeat(80);
    const text = page('A sentence.', 'Keeper Watch: one', long, 'Keeper Watch: two');
    expect(updateLines(text, 'Keeper Watch', [])).toEqual([
      `Keeper Watch: one / ${long} / Keeper Watch: two`,
      'Keeper Watch: two',
    ]);
  });

  it('gives nothing for a unit the page does not name', () => {
    expect(updateLines(page('Lamp Bearers', 'Change.'), 'Keeper Watch', [])).toEqual([]);
    expect(updateLines('', 'Keeper Watch', [])).toEqual([]);
  });

  it("leaves a longer unit's line to that unit", () => {
    const text = page('Intro.', 'Grand Keeper Watch gains a lamp.');
    const names = ['Keeper Watch', 'Grand Keeper Watch'];
    expect(updateLines(text, 'Keeper Watch', names)).toEqual([]);
    expect(updateLines(text, 'Grand Keeper Watch', names)).toEqual([
      'Grand Keeper Watch gains a lamp.',
    ]);
  });

  it('still finds the shorter unit when the same line names both', () => {
    const text = page('Grand Keeper Watch and Keeper Watch gain a lamp.');
    expect(updateLines(text, 'Keeper Watch', ['Grand Keeper Watch'])).toHaveLength(1);
  });

  it.each(['Codex: Keeper Watch', 'Codex Keeper Watch update', 'Warhammer: Keeper Watch'])(
    "does not quote the page's own title, %j",
    (title) => {
      expect(updateLines(title, 'Keeper Watch', [])).toEqual([]);
    }
  );

  it.each(['Keeper Watch\u2019s lamp.', "Keeper Watch's lamp.", "KEEPER WATCH'S lamp."])(
    'finds a name in the possessive, %j',
    (line) => {
      expect(updateLines(line, 'Keeper Watch', [])).toEqual([line]);
    }
  );

  it('finds an apostrophe name as written, and a plural possessive', () => {
    expect(updateLines("Keeper's Watch gains.", 'Keeper\u2019s Watch', [])).toHaveLength(1);
    expect(updateLines('Keeper Wardens\u2019 lamp.', 'Keeper Wardens', [])).toHaveLength(1);
    // The "s" is the possessive's only at the end of the name.
    expect(updateLines('Keeper Watchs gains.', 'Keeper Watch', [])).toEqual([]);
    expect(updateLines("Keeper's Watch gains.", 'Keeper Watch', [])).toEqual([]);
  });

  const kites = ['Keeper Watch', 'Keeper Watch with Kites'];

  it('lets a longer name take only its own part of a line', () => {
    expect(updateLines('Keeper Watch with Kites gain.', 'Keeper Watch', kites)).toEqual([]);
    expect(updateLines('Keeper Watch with Kites\u2019s lamp.', 'Keeper Watch', kites)).toEqual([]);
    for (const line of [
      'Keeper Watch, Keeper Watch with Kites gain.',
      'Keeper Watch with Kites and Keeper Watch\u2019s lamp.',
    ])
      expect(updateLines(line, 'Keeper Watch', kites), line).toEqual([line]);
  });

  it('masks a longer name that stands twice in a row, or holds the name in the possessive', () => {
    const twice = 'Keeper Watch Keeper Keeper Watch Keeper';
    expect(updateLines(twice, 'Keeper', ['Keeper Watch Keeper'])).toEqual([]);
    const guard = 'Keeper Watch\u2019s Guard gains.';
    expect(updateLines(guard, 'Keeper Watch', ['Keeper Watch\u2019s Guard'])).toEqual([]);
  });

  it('gives nothing for a name with no letter or digit', () => {
    expect(updateLines('Change one.', '\u0416', [])).toEqual([]);
  });

  it.each(['.', ':', "'", '"', '\u2018', '\u2019', '\u201c', '\u201d'])(
    'takes no heading from a line ending in %j',
    (mark) => {
      const line = 'Keeper Watch gains.';
      expect(updateLines(page(`Errata${mark}`, line), 'Keeper Watch', [])).toEqual([line]);
    }
  );
});
