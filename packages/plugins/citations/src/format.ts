import type { CitationRecord, CitationStyle } from './CitationsPlugin.native';

interface Author {
  family: string;
  given: string;
}

/**
 * `Smith, Jane; Doe, Alex`: people are written family name first and set apart by semicolons. A name without a
 * comma is kept whole, as it may be an organization.
 */
export function parseAuthors(value: string): Author[] {
  return value
    .split(/\s*;\s*/)
    .filter((name) => name.trim())
    .map((name) => {
      const [family, ...given] = name.split(',');
      return { family: family.trim(), given: given.join(',').trim() };
    });
}

const initials = (given: string): string =>
  given
    .split(/\s+/)
    .filter(Boolean)
    .map((name) => name.split('-').filter(Boolean).map((part) => `${part[0].toUpperCase()}.`).join('-'))
    .join(' ');
const inverted = ({ family, given }: Author): string => (given ? `${family}, ${given}` : family);
const natural = ({ family, given }: Author): string => (given ? `${given} ${family}` : family);
const ended = (value: string): string => (/[.!?…]$/.test(value) ? value : `${value}.`);
const joined = (names: string[], last: string): string =>
  names.length < 3 ? names.join(` ${last} `) : `${names.slice(0, -1).join(', ')}, ${last} ${names[names.length - 1]}`;

function shortAuthors(record: CitationRecord, style: CitationStyle): string {
  const names = parseAuthors(record.author || 'Unknown').map((author) => author.family);
  if (names.length > (style === 'chicago' ? 3 : 2)) return `${names[0]} et al.`;
  return joined(names, style === 'apa' ? '&' : 'and');
}

function listedAuthors(record: CitationRecord, style: CitationStyle): string {
  const authors = parseAuthors(record.author || 'Unknown');
  if (style === 'apa') {
    const names = authors.map(({ family, given }) => (given ? `${family}, ${initials(given)}` : family));
    if (names.length > 20) return `${names.slice(0, 19).join(', ')}, . . . ${names[names.length - 1]}`;
    return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}`;
  }
  const [first, ...others] = authors;
  if (others.length === 0) return inverted(first);
  if (style === 'mla' && others.length > 1) return `${inverted(first)}, et al.`;
  if (others.length > 9) return `${[inverted(first), ...others.slice(0, 6).map(natural)].join(', ')}, et al.`;
  const names = others.map(natural);
  return `${[inverted(first), ...names.slice(0, -1)].join(', ')}, and ${names[names.length - 1]}`;
}

const shortTitle = (title: string): string => title.split(/\s+/).slice(0, 4).join(' ').replace(/[.,:;]$/, '');

/** Everything about a citation that depends on the others: 2020a and 2020b, or the title when an author has two works. */
export interface CitationLabels {
  inline: Map<string, string>;
  year: Map<string, string>;
}

export function labelCitations(records: CitationRecord[], style: CitationStyle): CitationLabels {
  const inline = new Map<string, string>();
  const year = new Map<string, string>();
  const groups = new Map<string, CitationRecord[]>();
  records.forEach((record) => {
    const key = `${shortAuthors(record, style)}|${style === 'mla' ? '' : record.year || ''}`.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), record]);
  });
  groups.forEach((group) => {
    const ordered = [...group].sort((left, right) => left.title.localeCompare(right.title));
    ordered.forEach((record, index) => {
      const authors = shortAuthors(record, style);
      const letter = group.length > 1 ? String.fromCharCode(97 + (index % 26)) : '';
      const label = record.year ? `${record.year}${letter}` : `n.d.${letter && `-${letter}`}`;
      year.set(record.id, label);
      if (style === 'mla') inline.set(record.id, group.length > 1 ? `(${authors}, \u201C${shortTitle(record.title)}\u201D)` : `(${authors})`);
      else inline.set(record.id, style === 'apa' ? `(${authors}, ${label})` : `(${authors} ${label})`);
    });
  });
  return { inline, year };
}

/** The order of a list of works in all three styles: by author, then year, then title. */
export function sortForBibliography(records: CitationRecord[]): CitationRecord[] {
  const key = (record: CitationRecord) => parseAuthors(record.author || 'Unknown').map(inverted).join('; ');
  return [...records].sort(
    (left, right) => key(left).localeCompare(key(right)) || (left.year || '').localeCompare(right.year || '') || left.title.localeCompare(right.title),
  );
}

/** One entry as parts, so that titles can be in italics. */
export function bibliographyEntry(record: CitationRecord, style: CitationStyle, year: string): { text: string; italic?: boolean }[] {
  const authors = ended(listedAuthors(record, style));
  const title = record.title || 'Untitled';
  const source = (record.source || '').replace(/[.,]$/, '');
  const url = record.url ? ` ${record.url}` : '';
  if (style === 'apa') {
    return source
      ? [{ text: `${authors} (${year}). ${ended(title)} ` }, { text: source, italic: true }, { text: `.${url}` }]
      : [{ text: `${authors} (${year}). ` }, { text: title, italic: true }, { text: `${/[.!?]$/.test(title) ? '' : '.'}${url}` }];
  }
  if (style === 'mla') {
    const rest = `${record.year ? `, ${record.year}` : ''}${record.url ? `, ${record.url.replace(/^https?:\/\/(?!doi\.org)/, '')}` : ''}.`;
    return source
      ? [{ text: `${authors} \u201C${ended(title)}\u201D ` }, { text: source, italic: true }, { text: rest }]
      : [{ text: `${authors} ` }, { text: title, italic: true }, { text: rest }];
  }
  return source
    ? [{ text: `${authors} ${ended(year)} \u201C${ended(title)}\u201D ` }, { text: source, italic: true }, { text: `.${url}${url && '.'}` }]
    : [{ text: `${authors} ${ended(year)} ` }, { text: title, italic: true }, { text: `${/[.!?]$/.test(title) ? '' : '.'}${url}${url && '.'}` }];
}
