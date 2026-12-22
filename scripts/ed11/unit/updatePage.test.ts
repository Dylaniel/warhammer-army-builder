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

  it("does not quote the page's own title", () => {
    expect(updateLines('Codex: Keeper Watch', 'Keeper Watch', [])).toEqual([]);
  });
});
