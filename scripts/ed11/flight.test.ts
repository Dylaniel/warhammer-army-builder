import { describe, expect, it } from 'vitest';
import { extractPushes, readStreams, rowText, splitRows, textOf, viewOf } from './flight';
import { chunk, el, htmlOf, row, textRow } from './pageFixture';

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const rowsOf = (text: string): [string, string, string][] =>
  splitRows(encode(text), 'test.html').map((r) => [r.id, r.tag, rowText(r)]);

describe('splitRows', () => {
  it('reads a text row by its byte length, with the next row following without a newline', () => {
    const text = 'Zoë ▲ ö';
    expect(rowsOf(`${textRow('2', text)}3:"next"\n`)).toEqual([
      ['2', 'T', text],
      ['3', '', '"next"'],
    ]);
  });

  it('reads the byte-chunk prefix in front of a real row', () => {
    expect(rowsOf(`${chunk('1c', '2:"a"\n')}3:I[1]\n:HL["x"]\n`)).toEqual([
      ['1c', 'o', '2:"a"\n'],
      ['3', 'I', 'I[1]'],
      ['', 'H', 'HL["x"]'],
    ]);
  });

  it('refuses a length that runs past the end, naming the file', () => {
    expect(() => rowsOf('2:Tff,short')).toThrow('test.html: row 2 has a bad or truncated length');
    expect(() => rowsOf('not a row')).toThrow('test.html: unreadable row');
  });
});

describe('extractPushes', () => {
  it('rejects a truncated page, an unclosed push, bad JSON and a page with no data', () => {
    expect(() => extractPushes('<html><body><script>self.__next_f.push([1,"a', 'p.html')).toThrow(
      'p.html: the page is truncated'
    );
    expect(() => extractPushes('<html>self.__next_f.push([1,"a"]</html>', 'p.html')).toThrow(
      'p.html: a data push is not closed'
    );
    expect(() =>
      extractPushes('<html>self.__next_f.push([1,"a)</script></html>', 'p.html')
    ).toThrow('not valid JSON');
    expect(() => extractPushes('<html></html>', 'p.html')).toThrow('no page data');
  });
});

describe('readStreams', () => {
  const outer = row('a', el('main', { children: 'outer' })) + '9:R\n';
  const nested = `#${row('a', el('main', { children: '$5' }))}${textRow('5', 'nëstéd')}`;
  const html = htmlOf(outer, chunk('9', nested.slice(0, 7)) + chunk('9', nested.slice(7)));

  it('reads the nested stream on its own although it reuses row ids', () => {
    const streams = readStreams(html, 'p.html');
    expect(streams.map((s) => s.name)).toEqual(['page', 'nested']);
    expect(streams.map((s) => textOf(viewOf(s, 'main')))).toEqual(['outer', 'nëstéd']);
  });

  it('follows row and path references and drops "$undefined"', () => {
    const page = htmlOf(
      row('2', el('div', { className: 'x', children: ['one', '$undefined', false, '$$literal'] })) +
        row('3', el('main', { children: ['$L2', '$2:props:children:0'] }))
    );
    const main = viewOf(readStreams(page, 'p.html')[0], 'main');
    expect(textOf(main)).toBe('one$literalone');
    expect(main.children[0]).toMatchObject({ type: 'div', className: 'x' });
  });

  it('allows an error row nothing refers to, and refuses one that is referred to', () => {
    const unused = htmlOf(`7:E{"digest":"x"}\n${row('a', el('main', { children: 'ok' }))}`);
    expect(textOf(viewOf(readStreams(unused, 'p.html')[0], 'main'))).toBe('ok');
    const used = htmlOf(`7:E{"digest":"x"}\n${row('a', el('main', { children: '$7' }))}`);
    expect(() => viewOf(readStreams(used, 'p.html')[0], 'main')).toThrow('error row 7');
  });

  it('reports a page with no main element', () => {
    expect(() => viewOf(readStreams(htmlOf(row('1', 'x')), 'p.html')[0], 'main')).toThrow(
      'expected one <main> row, found 0'
    );
  });
});

describe('viewOf on props that are not an object', () => {
  const view = (props: unknown) => {
    const main = el('main', { children: [['$', 'div', null, props]] });
    const [stream] = readStreams(htmlOf(row('1', main)), 'x.html');
    return () => viewOf(stream, 'main');
  };

  it('fails instead of dropping what the element holds', () => {
    for (const props of ['Seven moths', '$9', 7, null])
      expect(view(props), String(props)).toThrow('x.html: the props of a <div> are not an object');
    expect(view({ children: 'Seven moths' })).not.toThrow();
  });
});
