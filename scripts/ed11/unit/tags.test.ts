import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../json';
import { splitRating } from './fromGdc';
import { kdcTag } from './fromKdc';
import { parseTag } from './notation';

const read = (keyword: JsonObject) => {
  const left: string[] = [];
  return { tag: kdcTag(keyword, (why) => left.push(why)), left };
};

const tag = (id: string, parameters?: JsonObject) =>
  read({ keyword_id: id, ...(parameters && { parameters }) }).tag;

describe('kdcTag', () => {
  it('reads a plain tag, hyphenated only where print is', () => {
    expect(tag('bright-glow')).toEqual({ key: 'bright glow', value: '' });
    expect(tag('twin-linked')).toEqual({ key: 'twin-linked', value: '' });
    expect(tag('close-quarters')).toEqual({ key: 'close-quarters', value: '' });
  });

  it('reads a number, dice and a roll as the printed tag is read', () => {
    expect(tag('glow', { value: 2 })).toEqual(parseTag('GLOW 2'));
    expect(tag('glow', { value: 'D3' })).toEqual({ key: 'glow', value: 'd3' });
    expect(tag('glow', { value: 'D6+1' })).toEqual({ key: 'glow', value: 'd6+1' });
    expect(tag('glow', { threshold: 4 })).toEqual({ key: 'glow', value: '4+' });
  });

  it('writes conditions in lower case, joined by slashes', () => {
    expect(tag('glow', { value: 1, excluded_target_keywords: ['Kite', 'Lamp'] })).toEqual({
      key: 'glow',
      value: '1: non-kite/lamp',
    });
    expect(tag('glow', { required_target_keywords_any: ['Kite'] })).toEqual({
      key: 'glow',
      value: ': kite',
    });
  });

  it('makes the target of an anti tag its subject', () => {
    expect(tag('anti', { target_keyword: 'Moth', threshold: 2 })).toEqual(parseTag('ANTI-MOTH 2+'));
  });

  it('reports a parameter it does not read and drops an entry with no id', () => {
    expect(read({ keyword_id: 'glow', parameters: { moon: 1 } }).left).toEqual([
      'weapon keyword glow has a parameter that is not read: moon',
    ]);
    expect(read({}).tag).toBeNull();
  });
});

describe('splitRating', () => {
  it('splits off a distance, a number, dice and a roll', () => {
    for (const value of ['6"', '2', 'D3', 'D6+1', '4+']) {
      expect(splitRating(`Bright Glow ${value}`)).toEqual({ name: 'Bright Glow', value });
    }
  });

  it('keeps a name with no trailing rating whole', () => {
    for (const name of ['Bright Glow', 'Glow 2 Ways', 'Glow-2']) {
      expect(splitRating(name)).toEqual({ name });
    }
  });
});

describe('ability ratings and tag case', () => {
  it('reads dice with a count as a rating', () => {
    expect(splitRating('Bright Glow 2D6')).toEqual({ name: 'Bright Glow', value: '2D6' });
  });

  it('writes a structured tag in lower case throughout', () => {
    expect(kdcTag({ keyword_id: 'Glow', parameters: { value: 'D3' } }, () => {})).toEqual(
      parseTag('GLOW D3')
    );
  });
});
