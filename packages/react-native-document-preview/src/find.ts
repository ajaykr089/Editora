import type { Block, CodeBlock, Marks, Run } from '@editora/react-native-viewer';

export interface FindOptions {
  matchCase?: boolean;
  wholeWords?: boolean;
}
export interface Range {
  from: number;
  to: number;
}
/** Without `\p{L}`, which the JavaScript engine of older React Native versions cannot read. */
const isWord = (char: string | undefined) => !!char && (/[\w\u0300-\u036f]/.test(char) || char.toLowerCase() !== char.toUpperCase() || (char >= '\u0590' && !/[\u2000-\u303f\ufe00-\uff0f\uff1a-\uff20\u060c\u061b\u061f\u06d4\u0964\u0965]/.test(char)));
/** The text without accents and capitals, and where each of its characters was. */
function fold(text: string, matchCase: boolean): { text: string; at?: number[] } {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(text)) return { text: matchCase ? text : text.toLowerCase() };
  let out = '';
  const at: number[] = [];
  let index = 0;
  for (const char of text) {
    const plain = (matchCase ? char : char.toLowerCase()).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    for (let unit = 0; unit < plain.length; unit += 1) at.push(index);
    out += plain;
    index += char.length;
  }
  at.push(text.length);
  return { text: out, at };
}

export type Finder = (text: string) => Range[];
/** Finds a text however it is written: without capitals and accents, and with any space between its words. */
export function finder(query: string, { matchCase = false, wholeWords = false }: FindOptions = {}): Finder | null {
  const wanted = fold(query.trim(), matchCase).text;
  if (!wanted) return null;
  const pattern = new RegExp(wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'g');
  return (text) => {
    const { text: folded, at } = fold(text, matchCase);
    const found: Range[] = [];
    for (const match of folded.matchAll(pattern)) {
      const start = match.index!;
      const end = start + match[0].length;
      const from = at ? at[start] : start;
      let to = at ? at[end] : end;
      // An accent written on its own belongs to its letter.
      while (/[\u0300-\u036f]/.test(text[to] ?? '')) to += 1;
      if (wholeWords && (isWord(text[from - 1]) || isWord(text[to]))) continue;
      found.push({ from, to });
    }
    return found;
  };
}

export type Color = Marks['background'];
export interface FoundBlocks {
  /** The blocks with everything that was found marked; only those that changed are new. */
  blocks: Block[];
  /** For each thing found, in reading order, the block it is in. */
  at: number[];
  /** Code in which something was found: its text is colored by its language, so it is marked as a whole. */
  code: Set<CodeBlock>;
}
/** Marks what is found in a document. `active` is the one people are at, of all that are found, or -1. */
export function findInBlocks(blocks: Block[], find: Finder, active: number, colors: { found: Color; active: Color }): FoundBlocks {
  let count = 0;
  const code = new Set<CodeBlock>();
  const inRuns = (runs: Run[]): Run[] => {
    // A word may be partly bold. A formula stands between two words.
    const found = find(runs.map((run) => (run.type === 'text' ? run.text : '\n')).join(''));
    if (!found.length) return runs;
    const first = count;
    count += found.length;
    const out: Run[] = [];
    let start = 0;
    let next = 0;
    for (const run of runs) {
      if (run.type !== 'text') {
        out.push(run);
        start += 1;
        continue;
      }
      const end = start + run.text.length;
      let at = start;
      while (next < found.length && found[next].from < end) {
        const { from, to } = found[next];
        const [begin, stop] = [Math.max(from, start), Math.min(to, end)];
        if (begin > at) out.push({ ...run, text: run.text.slice(at - start, begin - start) });
        if (stop > begin) out.push({ ...run, text: run.text.slice(begin - start, stop - start), marks: { ...run.marks, background: first + next === active ? colors.active : colors.found } });
        at = Math.max(at, stop);
        if (to > end) break; // It goes on in the next run.
        next += 1;
      }
      if (at < end) out.push({ ...run, text: run.text.slice(at - start) });
      start = end;
    }
    return out;
  };
  const inList = (list: Block[]): Block[] => {
    let isSame = true;
    const out = list.map((block) => {
      const next = inBlock(block);
      if (next !== block) isSame = false;
      return next;
    });
    return isSame ? list : out;
  };
  const inCaption = <T extends Block & { caption?: Run[] }>(block: T): T => {
    const caption = block.caption && inRuns(block.caption);
    return caption === block.caption ? block : { ...block, caption };
  };
  const inBlock = (block: Block): Block => {
    switch (block.type) {
      case 'text': {
        const runs = inRuns(block.runs);
        return runs === block.runs ? block : { ...block, runs };
      }
      case 'quote': {
        const inside = inList(block.blocks);
        return inside === block.blocks ? block : { ...block, blocks: inside };
      }
      case 'list': {
        const items = block.items.map((item) => {
          const inside = inList(item.blocks);
          return inside === item.blocks ? item : { ...item, blocks: inside };
        });
        return items.every((item, index) => item === block.items[index]) ? block : { ...block, items };
      }
      case 'table': {
        const cells = block.cells.map((cell) => {
          const inside = inList(cell.blocks);
          return inside === cell.blocks ? cell : { ...cell, blocks: inside };
        });
        return inCaption(cells.every((cell, index) => cell === block.cells[index]) ? block : { ...block, cells });
      }
      case 'code': {
        const found = find(block.text).length;
        count += found;
        if (found) code.add(block);
        return block;
      }
      case 'image':
      case 'gallery':
      case 'media':
        return inCaption(block);
      default:
        return block;
    }
  };
  const at: number[] = [];
  const marked = blocks.map((block, index) => {
    const before = count;
    const next = inBlock(block);
    for (let one = before; one < count; one += 1) at.push(index);
    return next;
  });
  return { blocks: marked, at, code };
}

/** The same blocks after a step to another one: only the block it is in is new, so nothing else is drawn again. */
export function withActive(blocks: Block[], { blocks: marked, at }: FoundBlocks, find: Finder, active: number, colors: { found: Color; active: Color }): Block[] {
  const index = at[active];
  if (index === undefined) return marked;
  const next = [...marked];
  [next[index]] = findInBlocks([blocks[index]], find, active - at.indexOf(index), colors).blocks;
  return next;
}
