// Reader for Wahapedia's export tables: `|` delimited, UTF-8 with a BOM, every record ends with
// a delimiter and there is no quoting. Some text fields hold line breaks, so records are split by
// field count, never by line. Field text is kept exactly as written.

export type CsvRow = Record<string, string>;

const LINE_BREAK = /^\r?\n/;

export function parseTable(text: string, file: string): CsvRow[] {
  const tokens = text.replace(/^\uFEFF/, '').split('|');
  const header: string[] = [];
  for (const token of tokens) {
    if (token === '' || LINE_BREAK.test(token)) break;
    header.push(token);
  }
  if (!header.length || header.length === tokens.length) throw new Error(`${file}: no header row`);
  const rows: CsvRow[] = [];
  let at = header.length;
  for (; at + header.length <= tokens.length; at += header.length) {
    // Each record starts on a new line: if it does not, a field count before it was wrong.
    if (!LINE_BREAK.test(tokens[at])) {
      throw new Error(`${file}: wrong field count near record ${rows.length + 1}`);
    }
    const row: CsvRow = {};
    header.forEach((key, column) => {
      row[key] = column === 0 ? tokens[at].replace(LINE_BREAK, '') : tokens[at + column];
    });
    rows.push(row);
  }
  // After the last record's delimiter there is exactly one token: nothing, or a line break.
  if (tokens.length - at !== 1 || tokens[at].trim() !== '') {
    throw new Error(`${file}: the last record is incomplete or has the wrong field count`);
  }
  return rows;
}
