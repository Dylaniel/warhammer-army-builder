/**
 * The modifiers BSData puts on a weapon profile of a [Crucible] datasheet (task 20.20). One that
 * holds with nothing picked changes the weapon, e.g. a number set for a Crucible character only.
 * The others count a pick (its text says what the weapons gain) or Crusade content. Anything
 * else fails the run. Pure; importable by tests.
 */

import { attr, resolve } from './common';
import type { SourceIndex, XmlNode } from './common';
import { modifiersOf } from './crucibleRead';
import { applies } from './crucibleState';
import type { HeldState } from './crucibleState';
import { characteristics } from './modelEntries';

export const crucibleProfileReader = (
  index: SourceIndex,
  datasheet: XmlNode,
  context: string,
  catalogueId = ''
): ((profile: XmlNode) => Map<string, string>) => {
  const state: HeldState = {
    index,
    context,
    catalogueId,
    ownIds: new Set([attr(datasheet, 'id') ?? '']),
    held: [],
    keywords: new Set(),
  };
  return (profile) => {
    const out = characteristics(profile);
    modifiersOf(profile).forEach((modifier) => {
      const field = attr(modifier.node, 'field') ?? '';
      // `hidden` and `name` say whether and as what it is listed, not what it does.
      if (field === 'hidden' || field === 'name' || field === 'annotation') return;
      if (!applies(modifier, state)) return;
      const node = resolve(index, field);
      const characteristic = node === undefined ? undefined : attr(node, 'name');
      if (attr(modifier.node, 'type') !== 'set' || characteristic === undefined || !out.has(characteristic)) {
        throw new Error(context + ': weapon profile modifier not read: ' + (attr(profile, 'name') ?? ''));
      }
      out.set(characteristic, attr(modifier.node, 'value') ?? '');
    });
    return out;
  };
};
