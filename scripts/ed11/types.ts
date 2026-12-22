// Types shared by the 11th-edition readers and the matcher. Each source's record shapes live
// in its reader.

/** The three sources matched against the official site. */
export type OtherSource = 'kdc' | 'gdc' | 'wahapedia';

export const OTHER_SOURCES: OtherSource[] = ['kdc', 'gdc', 'wahapedia'];

/** Something a reader could not read, or did not expect. Reported, never dropped. */
export interface Problem {
  source: 'gw' | OtherSource | 'aliases';
  /** File or page, relative to `11th/sources/`. Never an absolute path. */
  where: string;
  message: string;
}

/** What the matcher needs of one record of another source. */
export interface SourceRecordRef {
  source: OtherSource;
  /** Unique within its source. */
  ref: string;
  name: string;
  /** Official faction slug the source files it under; '' when the source's faction has none. */
  faction: string;
  /** The source's own name for where it keeps the record. */
  filedUnder: string;
  /** Official ids the record carries (40kdc only). */
  officialIds: string[];
  /** The chapters the record's faction keywords name (40kdc only). */
  chapters?: string[];
}
