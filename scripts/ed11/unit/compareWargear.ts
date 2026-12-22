// Compares structured wargear with the printed sentences: a swap, limit or starting item one
// has and the other lacks is listed.

import type { Findings } from './findings';
import { NO_ROW } from './findings';
import type { StructuredWargear } from './kdcWargear';
import type { ModelType } from './models';
import { looseKey } from './notation';
import { netRule, readSentence } from './printedRules';
import type { Cap, Rule } from './printedRules';
import { readLoadout } from './printedText';
import type { Source } from './vote';

/** The structured options as rules, each capped by the tightest limit on what it gives. */
export function structuredRules(
  wargear: StructuredWargear,
  keyOf: (itemId: string) => string,
  modelKey: (modelId: string) => string
): Rule[] {
  return wargear.options.flatMap((option) =>
    option.choices.map((choice) => {
      const { per_n_models: per, max_count: most } = option.constraint;
      let cap: Cap = { kind: 'free' };
      if (typeof per === 'number')
        cap = { kind: 'ratio', per, n: typeof most === 'number' ? most : 1 };
      else if (typeof most === 'number') cap = { kind: 'count', n: most };
      const model = option.modelId === null ? null : modelKey(option.modelId);
      const rule = netRule(model, option.replaces.map(keyOf), choice.map(keyOf), cap);
      // A limit names items, so it is looked up by what the choice adds.
      const limit = wargear.limits.find((l) =>
        l.choices.some((items) => items.every((i) => rule.gives.includes(keyOf(i.itemId))))
      );
      const first = limit?.breakpoints[0];
      if (first) rule.cap = { kind: 'ratio', per: first.models, n: first.choices };
      else if (
        wargear.uniform.some((u) =>
          u.choices.some((c) => c.items.some((i) => rule.gives.includes(keyOf(i.itemId))))
        )
      ) {
        rule.cap = { kind: 'free' };
      }
      return rule;
    })
  );
}

const shape = (rule: Rule): string => JSON.stringify([rule.replaces, rule.gives]);

/** A rule in words; `shown` turns a name key back into the name. */
export const describeRule = (rule: Rule, shown: (key: string) => string): string => {
  const list = (keys: string[]): string => keys.map(shown).join(' + ');
  const swap = rule.replaces.length
    ? `replace ${list(rule.replaces)} with ${list(rule.gives)}`
    : `add ${list(rule.gives)}`;
  return rule.model ? `${shown(rule.model)}: ${swap}` : swap;
};

const describeCap = (cap: Cap): string => {
  if (cap.kind === 'free') return 'no limit';
  return cap.kind === 'count' ? `at most ${cap.n}` : `${cap.n} for every ${cap.per} models`;
};

/** The most times a rule may be used in a unit of `size` models. */
export function capAt(cap: Cap, size: number): number {
  if (cap.kind === 'free') return size;
  if (cap.kind === 'count') return Math.min(cap.n, size);
  return Math.min(Math.floor(size / cap.per) * cap.n, size);
}

export interface Comparison {
  wargear: StructuredWargear;
  source: Source;
  sentences: string[];
  loadout: string[];
  models: ModelType[];
  /** Total models of each printed squad size. */
  sizes: number[];
}

export function compareWargear(input: Comparison, findings: Findings): void {
  const { wargear, source, models } = input;
  const names = new Map(wargear.items.map((i) => [i.id, looseKey(i.name)]));
  const keyOf = (id: string): string => names.get(id) ?? looseKey(id);
  const modelKey = (id: string): string => looseKey(models.find((m) => m.id === id)?.name ?? id);
  const known = new Set(names.values());
  const structured = structuredRules(wargear, keyOf, modelKey);
  const printed: { rule: Rule; sentence: string }[] = [];
  let unread = 0;
  input.sentences.forEach((sentence, index) => {
    const rules = readSentence(sentence, known);
    if (!rules) unread += 1;
    if (!rules)
      findings.note(
        'printed-option-not-compared',
        `wargear.printed.options[${index}]`,
        `check by hand against the structured options: "${sentence}"`
      );
    else printed.push(...rules.map((rule) => ({ rule, sentence })));
  });
  const fits = (a: Rule, b: Rule): boolean =>
    shape(a) === shape(b) && (a.model === null || b.model === null || a.model === b.model);
  const path = 'wargear.structured';
  const otherSource = (kdc: string, text: string) => ({ kdc, [source]: text });
  const shown = shownNames(wargear, models);
  const describe = (rule: Rule): string => describeRule(rule, shown);

  for (const { rule, sentence } of printed) {
    const match = structured.find((s) => fits(s, rule));
    if (!match) {
      findings.differ('wargear-option', path, otherSource(NO_ROW, describe(rule)), {
        detail: sentence,
      });
      continue;
    }
    if (input.sizes.some((size) => capAt(match.cap, size) !== capAt(rule.cap, size))) {
      findings.differ(
        'wargear-limit',
        path,
        otherSource(describeCap(match.cap), describeCap(rule.cap)),
        { detail: `${describe(rule)}; printed: "${sentence}"` }
      );
    }
  }
  const unparsed = printed.length === 0 && input.sentences.length > 0;
  for (const rule of structured) {
    if (!unparsed && !printed.some((p) => fits(rule, p.rule)))
      findings.differ('wargear-option', path, otherSource(describe(rule), NO_ROW), {
        ...(unread > 0 && { detail: 'a printed sentence could not be read and may cover this' }),
      });
  }
  for (const rule of wargear.uniform) {
    const items = rule.choices.map((c) => c.items.map((i) => shown(keyOf(i.itemId))).join(' + '));
    findings.differ(
      'wargear-limit',
      path,
      otherSource(
        `all models alike: ${items.join(' or ')}`,
        'no such limit read from the printed sentences'
      )
    );
  }
  compareDefaults(input, keyOf, modelKey, shown, findings);
}

function shownNames(wargear: StructuredWargear, models: ModelType[]): (key: string) => string {
  const names = new Map<string, string>();
  for (const named of [...wargear.items, ...models]) names.set(looseKey(named.name), named.name);
  return (key) => names.get(key) ?? key;
}

function compareDefaults(
  { wargear, source, loadout, models }: Comparison,
  keyOf: (id: string) => string,
  modelKey: (id: string) => string,
  shown: (key: string) => string,
  findings: Findings
): void {
  const lines = loadout.map(readLoadout).filter((l) => l !== null);
  if (!lines.length) {
    findings.note(
      'printed-loadout-not-compared',
      'wargear.printed.loadout',
      'no readable starting equipment sentence'
    );
    return;
  }
  for (const model of models) {
    const line =
      lines.find((l) => l.model !== null && model.keys.includes(looseKey(l.model))) ??
      lines.find((l) => l.model === null);
    const mine = wargear.defaults.find((d) => d.modelId === model.id);
    const listed = (items: { name: string; count: number }[] | undefined): string | undefined =>
      items
        ?.map((i) => `${i.count} ${i.name}`)
        .sort()
        .join(', ');
    // Compared by loose name, shown by each source's own.
    const loose = (items: { name: string; count: number }[] | undefined): string =>
      JSON.stringify((items ?? []).map((i) => `${i.count} ${looseKey(i.name)}`).sort());
    const printed = line?.items;
    const structured = mine?.items.map((i) => ({ name: shown(keyOf(i.itemId)), count: i.count }));
    if (loose(printed) !== loose(structured)) {
      findings.differ(
        'wargear-default',
        'wargear.structured.defaults',
        {
          kdc: listed(structured) ?? NO_ROW,
          [source]: listed(printed) ?? NO_ROW,
        },
        { detail: shown(modelKey(model.id)) }
      );
    }
  }
}
