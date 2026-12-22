// Reader for Wahapedia's export tables: `|` delimited, UTF-8 with a BOM, every record ends with
// a delimiter and there is no quoting. Some text fields hold line breaks, so records are split by
// field count, never by line. Field text is kept exactly as written.

export type CsvRow = Record<string, string>;

const LINE_BREAK = /^\r?\n/;

/** `required` lists columns the table must have; a table that names them must also hold rows. */
export function parseTable(text: string, file: string, required?: readonly string[]): CsvRow[] {
  const tokens = text.replace(/^\uFEFF/, '').split('|');
  const header: string[] = [];
  for (const token of tokens) {
    if (token === '' || LINE_BREAK.test(token)) break;
    header.push(token);
  }
  if (!header.length || header.length === tokens.length) throw new Error(`${file}: no header row`);
  // A repeated name would let the later column replace the earlier one.
  const repeated = header.find((name, column) => header.indexOf(name) !== column);
  if (repeated) throw new Error(`${file}: the column "${repeated}" appears twice`);
  for (const name of required ?? []) {
    if (!header.includes(name)) throw new Error(`${file}: the column "${name}" is missing`);
  }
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
  if (required && !rows.length) throw new Error(`${file}: the table has no rows`);
  return rows;
}
