import { describe, expect, it } from 'vitest';
import type { ModelType } from './models';
import { modelNamed, readSentence, withoutBold } from './printedRules';
import type { Cap, Rule, Unit } from './printedRules';

const type = (name: string, common?: string): ModelType => ({
  id: name.toLowerCase().replace(/ /g, '-'),
  name,
  min: 1,
  max: 10,
  statlineId: null,
  keys: [name.toLowerCase().replace(/s\b/g, '')],
  names: {},
  ...(common && { common }),
});

const ITEMS = ['rake', 'bell', 'lamp', 'hoe', 'net', 'flag', 'hook and eye', 'saw long'];

const unit: Unit = {
  known: new Set([...ITEMS, 'keeper banner']),
  models: [type('Keeper'), type('Old Warden'), type('Moth'), type('Lamp Moth')],
};

const read = (sentence: string) => readSentence(sentence, unit);

const FREE: Cap = { kind: 'free' };
const most = (n: number): Cap => ({ kind: 'count', n });
const per = (n: number, m: number): Cap => ({ kind: 'ratio', n, per: m });

/** A swap as "who: given > taken (limit) [needs]". */
const said = (sentence: string): string[] | null => {
  const cap = (c: Cap): string =>
    c.kind === 'free' ? 'free' : c.kind === 'count' ? `${c.n}` : `${c.n}/${c.per}`;
  const rule = (r: Rule): string =>
    `${r.model ?? 'any'}: ${r.replaces.join('+')} > ${r.gives.join('+')} (${cap(r.cap)})` +
    (r.needs ? ` [${r.needs.join('+')}]` : '') +
    (r.keeps ? ` {${r.keeps.join('+')}}` : '');
  return read(sentence)?.map(rule) ?? null;
};

/** Every sentence of the list is left unread. */
const unread = (...sentences: string[]): void => {
  for (const sentence of sentences) expect(read(sentence), sentence).toBeNull();
};

describe("readSentence: WHO's Y can be replaced with Z", () => {
  const swap = ['any: rake > hoe (free)'];

  it('is read, with "each", a full stop or none, and markup', () => {
    for (const sentence of [
      'This model\u2019s Rake can be replaced with 1 Hoe.',
      "This model's Rake can each be replaced with 1 Hoe",
      "**This model's** <b>Rake</b> can be  replaced with 1 Hoe.",
    ])
      expect(said(sentence), sentence).toEqual(swap);
  });

  it('takes "\u2019" alone after a plural', () => {
    expect(said('All Keepers\u2019 Rake can be replaced with 1 Hoe.')).toEqual([
      'keeper: rake > hoe (free)',
    ]);
    unread('This model\u2019 Rake can be replaced with 1 Hoe.');
  });

  it('splits at the possessive that leaves a WHO, whatever the items hold', () => {
    const owned: Unit = { ...unit, known: new Set([...ITEMS, 'moth net']) };
    expect(
      readSentence("The Keeper's Moth's Net can be replaced with 1 Hoe.", owned)?.[0]
    ).toMatchObject({ model: 'keeper', replaces: ['moth net'] });
  });

  it('takes the longer WHO where a shorter one is a model type too', () => {
    const both: Unit = { known: new Set(['rake']), models: [type('Moth'), type("Moth's Mate")] };
    expect(
      readSentence("The Moth's Mate's Rake can be replaced with 1 Hoe.", both)?.[0]
    ).toMatchObject({ model: 'moth mate', replaces: ['rake'] });
  });

  it('is not read in another wording', () => {
    unread(
      "This model's Rake could be replaced with 1 Hoe.",
      "This model's Rake can be replaced by 1 Hoe.",
      "This model's Rake can all be replaced with 1 Hoe.",
      "This model's Rake may be replaced with 1 Hoe."
    );
  });
});

describe('readSentence: WHO can have, or replace, its Y', () => {
  it('reads both forms, with "each" or not', () => {
    for (const sentence of [
      'Any number of Keepers can each have their Rake replaced with 1 Hoe.',
      'Any number of Keepers can have their Rake replaced with 1 Hoe.',
      'Any number of Keepers can each replace their Rake with 1 Hoe.',
      'Any number of Keepers can replace its Rake with 1 Hoe.',
    ])
      expect(said(sentence), sentence).toEqual(['keeper: rake > hoe (free)']);
  });

  it('ends Y at the " with " that leaves the unit\u2019s items before it', () => {
    expect(said('This model can replace its Rake with 1 Net with hooks.')).toEqual([
      'any: rake > net with hook (free)',
    ]);
  });

  it('reads none without "its" or "their"', () => {
    unread(
      'This model can have the Rake replaced with 1 Hoe.',
      'This model can replace a Rake with 1 Hoe.',
      'This model can replace its Rake for 1 Hoe.'
    );
  });
});

describe('readSentence: WHO can be equipped with Z', () => {
  it('adds Z', () => {
    expect(said('This model can be equipped with 1 Net.')).toEqual(['any:  > net (free)']);
    expect(said('1 Moth can each be equipped with 1 Net and 2 Flag.')).toEqual([
      'moth:  > flag+flag+net (1)',
    ]);
  });

  it('takes a single bulleted choice after ":"', () => {
    expect(said('This model can be equipped with: \u25e6 1 Net')).toEqual(['any:  > net (free)']);
    unread(
      'This model can be equipped with: \u25e6 1 Net \u25e6 1 Flag',
      'This model can be equipped with: 1 Net',
      'This model can be equipped with the following: \u25e6 1 Net'
    );
  });
});

describe('readSentence: an addition that needs an item', () => {
  const add = ['keeper:  > flag (1) [bell]'];

  it('is read with "that is" or without, and "a" before the item', () => {
    for (const sentence of [
      '1 Keeper equipped with 1 Bell can be equipped with 1 Flag.',
      '1 Keeper that is equipped with a Bell can each be equipped with 1 Flag.',
      "1 Keeper equipped with 1 Bell can be equipped with 1 Flag (that model's Bell cannot be replaced).",
      "1 Keeper equipped with a Bell can be equipped with 1 Flag. This model's Bell cannot be replaced.",
      "1 Keeper equipped with a Bell can be equipped with 1 Flag * That model's Bell cannot be replaced.",
    ])
      expect(said(sentence), sentence).toEqual(add);
  });

  it('needs each of two items, and takes choices', () => {
    const sentence =
      "1 Keeper equipped with an Ox and a Bell can be equipped with one of the following: \u25e6 1 Net* \u25e6 1 Flag* * That model's Ox and Bell cannot be replaced.";
    const owned: Unit = { ...unit, known: new Set([...ITEMS, 'ox']) };
    const rules = readSentence(sentence, owned);
    expect(rules?.map((r) => [r.gives, r.needs])).toEqual([
      [['net'], ['bell', 'ox']],
      [['flag'], ['bell', 'ox']],
    ]);
    // Their marks are the remark's own, so they restrict nothing.
    expect(rules?.some((r) => r.limitUnread)).toBe(false);
    // A needed item the unit does not have leaves it unread.
    unread(sentence);
  });

  it('is not read when the remark locks another item, or says something else', () => {
    unread(
      "1 Keeper equipped with 1 Bell can be equipped with 1 Flag (that model's Rake cannot be replaced).",
      "1 Keeper equipped with 1 Bell can be equipped with 1 Flag (that model's Bell cannot be removed).",
      "1 Keeper equipped with 1 Bell can be equipped with 1 Flag (the unit's Bell cannot be replaced).",
      '1 Keeper equipped with 1 Bell or 1 Rake can be equipped with 1 Flag.',
      '1 Keeper not equipped with 1 Bell can be equipped with 1 Flag.',
      '1 Keeper that is not equipped with 1 Bell can be equipped with 1 Flag.',
      '1 Keeper which is equipped with 1 Bell can be equipped with 1 Flag.'
    );
  });

  it('reads "If this model is equipped with", with no limit', () => {
    const sentence = 'If this model is equipped with a Bell and a Rake, it can be equipped with';
    const out = ['any:  > flag (free) [bell+rake]'];
    expect(said(`${sentence} 1 Flag.`)).toEqual(out);
    expect(said(`${sentence}: \u25e6 1 Flag`)).toEqual(out);
    expect(
      said(
        "If this model is equipped with 1 Bell, it can be equipped with 1 Flag (this model's Bell cannot be replaced)."
      )
    ).toEqual(['any:  > flag (free) [bell]']);
  });

  it('reads no other form of "If"', () => {
    unread(
      "If this model is equipped with 1 Bell, it can be equipped with 1 Flag (that model's Bell cannot be replaced).",
      "If this model is equipped with 1 Bell, it can be equipped with 1 Flag. This model's Bell cannot be replaced.",
      "If this model is equipped with 1 Bell, it can be equipped with 1 Flag (this model's Rake cannot be replaced).",
      'If this model is not equipped with 1 Bell, it can be equipped with 1 Flag.',
      "If this unit's Keeper is equipped with 1 Bell, it can be equipped with 1 Flag.",
      'If this model is equipped with 1 Bell, it can have 1 Flag.'
    );
  });
});

describe('readSentence: WHO', () => {
  const who = (text: string): [string | null, Cap] | null => {
    const rule = read(`${text} can be equipped with 1 Net.`)?.[0];
    return rule ? [rule.model, rule.cap] : null;
  };

  it('names no type and sets no limit, or a number for "of this model"', () => {
    expect(who('This model')).toEqual([null, FREE]);
    expect(who('1 of this model')).toEqual([null, most(1)]);
    expect(who('One of this model')).toEqual([null, most(1)]);
  });

  it('reads more than one "of this model" only when "each" follows "can"', () => {
    const several = [null, most(2)];
    for (const sentence of [
      "2 of this model's Rake can each be replaced with 1 Hoe.",
      "Two of this model's Rake can each be replaced with 1 Hoe.",
      '2 of this model can each have their Rake replaced with 1 Hoe.',
      '2 of this model can each replace their Rake with 1 Hoe.',
      '2 of this model can each be equipped with 1 Hoe.',
    ])
      expect(
        read(sentence)?.map((r) => [r.model, r.cap]),
        sentence
      ).toEqual([several]);
    unread(
      "2 of this model's Rake can be replaced with 2 Hoe.",
      '2 of this model can have their Rake replaced with 1 Hoe.',
      '2 of this model can replace their Rake with 1 Hoe.',
      '2 of this model can be equipped with 1 Hoe.'
    );
  });

  it('sets no limit for "the", "each", "any number of" and "all"', () => {
    for (const lead of ['The', 'Each', 'Any number of', 'All', 'All of the'])
      expect(who(`${lead} Moth`), lead).toEqual(['moth', FREE]);
  });

  it('takes a number, in digits or words to four, with "up to" or not', () => {
    expect(who('3 Moths')).toEqual(['moth', most(3)]);
    expect(who('Up to 12 Moths')).toEqual(['moth', most(12)]);
    expect(who('four Moths')).toEqual(['moth', most(4)]);
    expect(who('Up to One Moth model')).toEqual(['moth', most(1)]);
  });

  it('makes a number a ratio after "For every M models"', () => {
    const lead = 'For every 5 models in this unit,';
    expect(who(`${lead} 2 Moths`)).toEqual(['moth', per(2, 5)]);
    expect(who(`${lead} up to 2 Moths`)).toEqual(['moth', per(2, 5)]);
    expect(who('For every 10 models in the unit, one Moth')).toEqual(['moth', per(1, 10)]);
    expect(who(`${lead} this model`)).toEqual([null, per(1, 5)]);
    expect(who(`${lead} the Moth`)).toEqual(['moth', per(1, 5)]);
    expect(who(`${lead} 1 of this model`)).toEqual([null, per(1, 5)]);
  });

  it('reads no "each", "all" or "any number of" after "For every M models"', () => {
    const lead = 'For every 5 models in this unit,';
    for (const word of ['Each', 'All', 'All of the', 'Any number of']) {
      expect(who(`${word} Moth`), word).toEqual(['moth', FREE]);
      expect(who(`${lead} ${word} Moth`), word).toBeNull();
    }
  });

  it('drops "other", "additional", "model" and "in this unit" around the type', () => {
    for (const text of [
      'Any number of other Moths',
      'Any number of additional Moth models',
      'Any number of Moth models in this unit',
      'Any number of Moths in this unit',
    ])
      expect(who(text), text).toEqual(['moth', FREE]);
    for (const text of [
      'All models in this unit',
      'Any number of models',
      '1 model',
      'The model',
      '1 other model',
      'All of the models in this unit',
    ])
      expect(who(text)?.[0], text).toBeNull();
  });

  it('takes the type of that name, else the only one whose name ends with it', () => {
    expect(who('The Moth')).toEqual(['moth', FREE]);
    expect(who('The Warden')).toEqual(['old warden', FREE]);
    expect(who('The Lamp Moth')).toEqual(['lamp moth', FREE]);
  });

  it('reads no other wording, and no condition or unknown name', () => {
    for (const text of [
      'You',
      'It',
      'This unit',
      'Each of this models',
      'Five Moths',
      'Up 2 Moths',
      'Any numbers of models',
      'The Hen',
      'The Old',
      '1 Moth with a lamp',
      '1 Moth that is not carrying a lamp',
      'For each Moth in this unit, 1 model',
      'For every five models in this unit, 1 Moth',
      'For every 5 Moths in this unit, 1 Moth',
      'For every 5 models in this unit, any number of Moths',
      'For every 5 models in this unit, each Moth',
      'For every 5 models in this unit, it',
      'If this unit contains 5 models, 1 Moth',
      'Up to 1 of this model',
      'For every 5 models in this unit, Each of this model',
      'For every 5 models in this unit, Any number of this model',
    ])
      expect(who(text), text).toBeNull();
  });
});

describe('modelNamed', () => {
  it('takes a name rows share, and nothing two types could be', () => {
    const rows = [type('Keeper (lamp)', 'keeper'), type('Keeper (bell)', 'keeper')];
    expect(modelNamed('Keepers', rows)).toBe('keeper');
    const two = [type('Old Warden'), type('New Warden')];
    expect(modelNamed('Warden', two)).toBeNull();
    expect(modelNamed('Old Warden', two)).toBe('old warden');
    expect(modelNamed('Keeper', [type('Keeper'), type('Keeper')])).toBe('keeper');
  });
});

describe('readSentence: Z', () => {
  const taken = (z: string): string[] | null =>
    read(`This model can be equipped with ${z}`)?.map((r) => r.gives.join('+')) ?? null;

  it('splits items at ", " and " and ", counts them and drops "additional"', () => {
    expect(taken('2 net, flag and 1 additional hoe.')).toEqual(['flag+hoe+net+net']);
  });

  it('leaves whole a name of the unit\u2019s that holds "and" or ","', () => {
    expect(taken('1 hook and eye and 1 saw, long.')).toEqual(['hook and eye+saw long']);
    expect(taken('1 net and eye')).toEqual(['eye+net']);
  });

  it('gives one swap for each choice, at any bullet', () => {
    for (const mark of ['\u25ab', '\u25e6', '\u25a0', '\u2022'])
      expect(taken(`one of the following: ${mark} 1 Net ${mark} 1 Flag and 1 Hoe.`), mark).toEqual([
        'net',
        'flag+hoe',
      ]);
    expect(taken('1 of the following: 1 Net, 1 Flag and 1 Hoe')).toEqual(['net', 'flag+hoe']);
  });

  it('reads no comma-split list with a choice led by "and" or "or"', () => {
    for (const joiner of ['and', 'And', 'AND', 'or', 'Or', 'OR'])
      expect(taken(`one of the following: 1 Net, 1 Flag, ${joiner} Hoe`), joiner).toBeNull();
    expect(taken('one of the following: 1 Net, and Hoe (once only)')).toBeNull();
    expect(taken('one of the following: and Hoe, 1 Net')).toBeNull();
  });

  it('does not refuse a bulleted list for a choice led by "and"', () => {
    expect(taken('one of the following: \u25e6 1 Net \u25e6 and Hoe')).toEqual(['net', 'and hoe']);
  });

  it('reads a choice that is an item of the unit\u2019s led by those words, or by their letters', () => {
    const owned: Unit = { ...unit, known: new Set([...ITEMS, 'and hoe', 'or bell']) };
    const gives = readSentence(
      'This model can be equipped with one of the following: And Hoe, Or Bell, Orb, 1 Net',
      owned
    )?.map((r) => r.gives.join('+'));
    expect(gives).toEqual(['and hoe', 'or bell', 'orb', 'net']);
  });

  it('allows a "*", a remark that names no item, ":" or ";" before the choices', () => {
    for (const head of [
      'one of the following',
      'one of the following*:',
      'one of the following:*',
      'one of the following;',
      'one of the following (no two alike):',
    ])
      expect(taken(`${head} \u25e6 1 Net* \u25e6 1 Flag.*`), head).toEqual(['net', 'flag']);
  });

  it('reads no list whose remark names an item, or with text before the first bullet', () => {
    expect(taken('one of the following (not with a Flag): \u25e6 1 Net')).toBeNull();
    expect(taken('one of the following and a hoe: \u25e6 1 Net')).toBeNull();
  });

  it('never reads an item that still holds part of a sentence', () => {
    for (const z of [
      'two of the following: \u25e6 1 Net',
      'up to two of the following: \u25e6 1 Net',
      '1 Net and one of the following: \u25e6 1 Flag',
      'one of the following options: \u25e6 1 Net',
      '1 Net or 1 Flag',
      'up to 2 Nets',
      '1 Net that can fly',
      '1 Net that cannot fly',
      '1 Net, but only if replaced',
      '1 Net when equipped',
      'one of the following: \u25e6 1 Net \u25e6 1 Flag * You cannot take two.',
      'one of the following: \u25e6 1 Net \u25e6 1 Flag * One per unit.',
      'one of the following: \u25e6 1 Net* * One per unit',
      '1 Net. It glows',
      'a Net',
      'one Net',
      '1 additional',
      '1 Net 1 Flag',
      '1 Net \u25ab Flag',
      '',
    ])
      expect(taken(z), z).toBeNull();
  });

  it('keeps an item of the unit\u2019s that holds such a word', () => {
    const odd: Unit = { known: new Set(['tin can', 'a staff']), models: [] };
    expect(readSentence('This model can be equipped with 1 Tin can.', odd)).toHaveLength(1);
    expect(readSentence('This model can be equipped with A staff.', odd)).toHaveLength(1);
  });

  it('holds the items given up to the same rule', () => {
    unread(
      "This model's Rake or Bell can be replaced with 1 Hoe.",
      'This model can have its Rake or Bell replaced with 1 Hoe.',
      'This model can replace one of its Rake with 1 Hoe.'
    );
  });
});

describe('readSentence: other sentences', () => {
  it('are left unread', () => {
    unread(
      'If this unit contains 10 models, 1 Moth can be equipped with 1 Net.',
      'For each Moth in this unit, it can be equipped with 1 Net.',
      'For every 5 models in this unit: \u25e6 1 Moth can be equipped with 1 Net',
      'This model can have 1 Net.',
      '* You cannot take the same choice twice.'
    );
  });
});

describe('readSentence: a footnote led by "*"', () => {
  const sentence = '1 Keeper equipped with a Bell can be equipped with 1 Flag*';

  it('may say the needed item stays, but not another one', () => {
    expect(said(`${sentence} * This model's Bell cannot be replaced.`)).toEqual([
      'keeper:  > flag (1) [bell]',
    ]);
    expect(read(`${sentence} * This model's Rake cannot be replaced.`)).toBeNull();
  });
});

describe('readSentence: a possessive inside a name', () => {
  const models = [type('Keeper'), type("Keeper's Warden")];
  const swap = (items: string[]) =>
    readSentence("The Keeper's Warden's Bell can be replaced with 1 Net.", {
      known: new Set([...items, 'net']),
      models,
    })?.map((r) => [r.model, r.replaces]);

  it('is split at the last one that leaves a WHO', () => {
    expect(swap(['bell'])).toEqual([['keeper warden', ['bell']]]);
  });

  it('is split earlier when the words before the last one name nobody', () => {
    const only = readSentence("The Keeper's Old Warden's Bell can be replaced with 1 Net.", {
      known: new Set(['old warden bell', 'net']),
      models,
    });
    expect(only?.map((r) => [r.model, r.replaces])).toEqual([['keeper', ['old warden bell']]]);
  });
});

describe('readSentence: "Each of this model" and "Any number of this model"', () => {
  it.each(['Each of this model', 'Any number of this model'])(
    'reads %j as no model type and no limit, also in the possessive',
    (who) => {
      expect(said(`${who} can be equipped with 1 Flag.`)).toEqual(['any:  > flag (free)']);
      for (const mark of ["'", '\u2019'])
        expect(said(`${who}${mark}s Rake can each be replaced with 1 Hoe.`)).toEqual([
          'any: rake > hoe (free)',
        ]);
      expect(said(`${who} can have its Rake replaced with 1 Hoe.`)).toEqual([
        'any: rake > hoe (free)',
      ]);
      expect(
        said(`For every 5 models in this unit, ${who} can be equipped with 1 Flag.`)
      ).toBeNull();
    }
  );
});

describe('readSentence: a limit in words that is not read', () => {
  const limited = (sentence: string): boolean[] | undefined =>
    read(sentence)?.map((r) => r.limitUnread === true);
  const list = 'This model can be equipped with one of the following';

  it('is a mark or a remark outside the forms, for every swap of the sentence', () => {
    for (const sentence of [
      'This model* can be equipped with 1 Net.',
      "This model's Rake* can be replaced with 1 Net.",
      'This model can be equipped with 1 Net*.',
      'This model can be equipped with 1 Net.**',
    ])
      expect(limited(sentence), sentence).toEqual([true]);
    for (const sentence of [
      `${list}*: \u25e6 1 Net \u25e6 1 Flag`,
      `${list} (no repeats): \u25e6 1 Net \u25e6 1 Flag`,
    ])
      expect(limited(sentence), sentence).toEqual([true, true]);
    expect(limited(`${list}: \u25e6 1 Net \u25e6 1 Flag`)).toEqual([false, false]);
    // Bold around words is no mark.
    expect(limited('**This model** can be equipped with 1 Net.')).toEqual([false]);
  });

  it('is two marks, not bold, where each follows a word', () => {
    for (const choices of [': 1 Net**, 1 Flag**', ': \u25e6 1 Net** \u25e6 1 Flag**'])
      expect(limited(list + choices)?.[0], choices).toBe(true);
    expect(limited(`${list}: 1 Net**, 1 Flag**`)).toEqual([true, true]);
    // Bold: the pair opens after a space and closes before no letter or digit.
    expect(limited(`${list}: **1 Net**, 1 Flag`)).toEqual([false, false]);
    expect(limited(`${list}: 1 Net, 1 **Fla**g`)).toBeUndefined();
  });

  it('is two marks, not bold, where the first of them closes a bracket or a stop', () => {
    for (const choices of [': 1 Net (small)**, 1 Flag.**', ': 1 Net.**, 1 Flag.**'])
      expect(limited(list + choices), choices).toEqual([true, true]);
  });

  it('takes a pair for bold only where it opens and closes around words', () => {
    for (const [printed, plain] of [
      ['**Note:** a lamp', 'Note: a lamp'],
      ['a (**Flag**) here', 'a (Flag) here'],
      ['a **(Flag)** here', 'a (Flag) here'],
      ['**1 Net**, a lamp', '1 Net, a lamp'],
    ])
      expect(withoutBold(printed), printed).toBe(plain);
    for (const marked of [
      '1 Bell (small)**, 1 Horn.**',
      '1 Bell.**Horn** here',
      '"**Flag** here',
      'a **.Flag** here',
      'a **, 1 Horn** here',
      'a **Flag ** here',
      'a **Flag**s here',
    ])
      expect(withoutBold(marked), marked).toBe(marked);
  });

  it('concerns only its own choice when it stands in one', () => {
    expect(limited(`${list}: \u25e6 1 Net* \u25e6 1 Flag`)).toEqual([true, false]);
    expect(limited(`${list}: 1 Net, 1 Flag**`)).toEqual([false, true]);
  });

  const locked = '1 Keeper equipped with 1 Bell can be equipped with 1 Flag';

  it('is not the "cannot be replaced" remark, nor that remark\u2019s own mark', () => {
    for (const sentence of [
      `${locked} (that model's Bell cannot be replaced).`,
      `${locked}. That model's Bell cannot be replaced.`,
      `${locked}* * That model's Bell cannot be replaced.`,
    ])
      expect(limited(sentence), sentence).toEqual([false]);
  });

  it('is a mark of another length beside that remark', () => {
    for (const sentence of [
      `${locked} (that model's Bell cannot be replaced).**`,
      `${locked}** * That model's Bell cannot be replaced.`,
      `${locked}*. That model's Bell cannot be replaced.`,
    ])
      expect(limited(sentence), sentence).toEqual([true]);
  });
});

describe('readSentence: items none of the unit\u2019s', () => {
  it('leaves a sentence unread that gives up or needs one', () => {
    unread(
      "This model's Torch can be replaced with 1 Hoe.",
      "This model's Rake and Torch can be replaced with 1 Hoe.",
      'This model can replace its Torch with 1 Hoe.',
      '1 Keeper equipped with a Torch can be equipped with 1 Flag.'
    );
  });

  it('keeps a taken one as printed, without its count, "additional" and marks', () => {
    const rules = read(
      'This model can be equipped with 2 additional Glow\u2011Stick* and 1 Moth\u2019s Lamp.'
    );
    expect(rules?.[0].spelled).toEqual({
      'glow stick': 'Glow\u2011Stick',
      'moth lamp': 'Moth\u2019s Lamp',
    });
    expect(read('This model can be equipped with 1 Net.')?.[0].spelled).toBeUndefined();
  });
});

describe('readSentence: capitals', () => {
  it('reads every form in upper case, joining words and possessive included', () => {
    const owned: Unit = { ...unit, known: new Set([...ITEMS, 'ox']) };
    for (const sentence of [
      "THIS MODEL'S RAKE CAN BE REPLACED WITH 1 HOE.",
      'ALL KEEPERS\u2019 RAKE CAN EACH BE REPLACED WITH 1 HOE.',
      'THIS MODEL CAN REPLACE ITS RAKE WITH 1 HOE.',
      'THIS MODEL CAN HAVE ITS RAKE REPLACED WITH 1 HOE.',
      'FOR EVERY 5 MODELS IN THIS UNIT, UP TO TWO MOTHS CAN EACH BE EQUIPPED WITH 1 NET.',
      'THIS MODEL CAN BE EQUIPPED WITH ONE OF THE FOLLOWING: 1 NET, 1 FLAG AND 1 HOE.',
      "1 KEEPER THAT IS EQUIPPED WITH A BELL AND AN OX CAN BE EQUIPPED WITH 1 FLAG (THAT MODEL'S BELL AND OX CANNOT BE REPLACED).",
      'IF THIS MODEL IS EQUIPPED WITH A BELL, IT CAN BE EQUIPPED WITH 1 FLAG.',
    ])
      expect(readSentence(sentence, owned), sentence).not.toBeNull();
    expect(said("THIS MODEL'S RAKE AND BELL CAN BE REPLACED WITH 1 HOE AND 1 NET")).toEqual([
      'any: bell+rake > hoe+net (free)',
    ]);
  });

  it('gives up every copy also after "THIS MODEL\u2019S"', () => {
    const owned: Unit = { ...unit, copies: new Map([['rake', 2]]) };
    expect(
      readSentence('THIS MODEL\u2019S RAKES CAN BE REPLACED WITH 1 HOE', owned)?.[0].replaces
    ).toEqual(['rake', 'rake']);
  });
});

describe('readSentence: a list with ", and "', () => {
  it('is three items, with no empty piece', () => {
    expect(said('This model can be equipped with 1 Bell, 1 Flag, and 1 Rake')).toEqual([
      'any:  > bell+flag+rake (free)',
    ]);
    expect(said("This model's Bell, Flag, and Rake can be replaced with 1 Hoe.")).toEqual([
      'any: bell+flag+rake > hoe (free)',
    ]);
  });
});

describe('readSentence: a remark after a choice or a single Z', () => {
  const list = 'This model can be equipped with one of the following';
  const swapsOf = (sentence: string) =>
    read(sentence)?.map((r) => [r.gives.join('+'), r.limitUnread === true]);

  it('leaves the swap read and its limit unread', () => {
    for (const sentence of [
      'This model can be equipped with 1 Net (once only).',
      'This model can be equipped with 1 Net. (Once only.)',
      'This model can be equipped with 1 Net (once only)*',
      "This model's Rake can be replaced with 1 Net (once, per game).",
      'This model can be equipped with: \u25e6 1 Net (once only)',
      '1 Keeper equipped with a Bell can be equipped with 1 Net (once only).',
    ])
      expect(swapsOf(sentence), sentence).toEqual([['net', true]]);
  });

  it('concerns only its own choice', () => {
    for (const choices of [
      ': \u25e6 1 Net (once only) \u25e6 1 Flag',
      ': 1 Net (once, per game), 1 Flag',
    ])
      expect(swapsOf(list + choices), choices).toEqual([
        ['net', true],
        ['flag', false],
      ]);
    expect(swapsOf(`${list}: \u25e6 1 Net \u25e6 1 Flag and 1 Hoe (once only)`)).toEqual([
      ['net', false],
      ['flag+hoe', true],
    ]);
  });

  it('may name the item of a choice that says "additional"', () => {
    expect(swapsOf(`${list}: \u25e6 1 additional Net (one Net only) \u25e6 1 Flag`)).toEqual([
      ['net', true],
      ['flag', false],
    ]);
  });

  it('concerns every choice when it stands before the list', () => {
    expect(swapsOf(`${list} (once only): \u25e6 1 Net \u25e6 1 Flag`)).toEqual([
      ['net', true],
      ['flag', true],
    ]);
  });

  it('leaves the sentence unread when it holds words of a sentence', () => {
    unread(
      ...[
        'once or twice',
        'you can once',
        'cannot be doubled',
        'replaced once',
        'once equipped',
        'up to once',
        'one of the following',
      ].map((words) => `This model can be equipped with 1 Net (${words}).`),
      `${list}: \u25e6 1 Net (cannot be doubled) \u25e6 1 Flag`
    );
  });

  it('leaves the sentence unread when it names an item of the unit', () => {
    unread(
      'This model can be equipped with 1 Net (not with a Bell).',
      'This model can be equipped with 1 Net (not with a Bell and a Flag).',
      `${list}: \u25e6 1 Net (not beside Flags) \u25e6 1 Hoe`
    );
  });

  it('may name the item it directly follows', () => {
    for (const sentence of [
      'This model can be equipped with 1 Net (one Net only).',
      'This model can be equipped with 2 Net (no more than two Nets)*.',
      'This model can be equipped with 1 Flag and 1 Net. (One Net only.) (One Net each.)',
      'This model can be equipped with: \u25e6 1 Net (one Net only)',
    ])
      expect(
        read(sentence)?.map((r) => r.limitUnread),
        sentence
      ).toEqual([true]);
    expect(swapsOf(`${list}: 1 Net (one Net only), 1 Flag (one Flag only)`)).toEqual([
      ['net', true],
      ['flag', true],
    ]);
  });

  it('may not name an item before the one it follows, or a longer one holding its name', () => {
    const owned: Unit = { ...unit, known: new Set([...ITEMS, 'tin net']) };
    for (const sentence of [
      'This model can be equipped with 1 Flag and 1 Net (one Flag only).',
      'This model can be equipped with 1 Net (one Tin Net only).',
      'This model can be equipped with 1 Tin Net (one Net only).',
    ])
      expect(readSentence(sentence, owned), sentence).toBeNull();
    for (const sentence of [
      'This model can be equipped with 1 Tin Net (one Tin Net only).',
      'This model can be equipped with 1 Tin Net (one Tin Net, Tin Net only).',
    ])
      expect(readSentence(sentence, owned), sentence).not.toBeNull();
  });

  it('takes two names for one item, and reads an item the unit lacks by its own name', () => {
    const short: Unit = {
      ...unit,
      known: new Set([...ITEMS, 'glow orb', 'glow orb aura']),
      rename: (key) => (key === 'glow orb' ? 'glow orb aura' : key),
    };
    expect(
      readSentence('This model can be equipped with 1 Glow Orb (Aura) (one Glow Orb only).', short)
    ).toHaveLength(1);
    expect(swapsOf('This model can be equipped with 1 Frost Net (one Frost Net only).')).toEqual([
      ['frost net', true],
    ]);
  });

  it('is not one inside the list of one choice, or in no brackets', () => {
    unread(
      'This model can be equipped with 1 Net (once only) and 1 Flag.',
      'This model can be equipped with (once only).'
    );
  });

  it('is not a bracket that ends the name of one of the unit\u2019s items', () => {
    const owned: Unit = { ...unit, known: new Set([...ITEMS, 'glow orb aura']) };
    const rules = (z: string) =>
      readSentence(`This model can be equipped with ${z}`, owned)?.map((r) => [
        r.gives.join('+'),
        r.limitUnread === true,
      ]);
    expect(rules('1 Glow Orb (Aura).')).toEqual([['glow orb aura', false]]);
    expect(rules('1 Net and 1 Glow Orb (Aura)*.')).toEqual([['glow orb aura+net', true]]);
    expect(rules('1 Glow Orb (Aura) (once only).')).toEqual([['glow orb aura', true]]);
  });
});
