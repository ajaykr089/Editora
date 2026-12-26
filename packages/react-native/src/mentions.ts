/** Suggests who the user may mean while a mention is being typed. */
import type { MentionQuery, MentionValue } from './protocol';

/** The web editor's `MentionItem`, with a picture. */
export interface MentionItem extends Omit<MentionValue, 'trigger'> {
  /** A second line: a role, an address. */
  meta?: string;
  /** The address of a picture. Without one, the first letters of the label are shown. */
  image?: string;
}

export interface MentionOptions {
  /** Who can be mentioned, when you have them all at hand. */
  items?: MentionItem[];
  /** Asks your server instead, a moment after the user stops typing. The query is empty right after the trigger. */
  search?: (query: string, context: MentionSearchContext) => MentionItem[] | Promise<MentionItem[]>;
  /** One character each. Defaults to `['@']`. */
  triggers?: string[];
  /** How many to show. Defaults to 20. */
  limit?: number;
  /** A mention was tapped while the editor is read-only. */
  onPress?: (mention: { id: string; text: string }) => void;
}

export interface MentionSearchContext {
  trigger: string;
  /** Aborted when the user has typed on. */
  signal: AbortSignal;
}

export interface MentionSuggestions extends MentionQuery {
  /** While it is `loading`, `items` are those of the query before. */
  status: 'loading' | 'ready' | 'failed';
  items: MentionItem[];
}

const PAUSE = 150;

/** Without accents and capitals: `jose` finds José. */
const simple = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Those with a word that begins with the query, then those that have it anywhere. */
export function filterMentions(items: MentionItem[], query: string): MentionItem[] {
  const wanted = simple(query);
  if (!wanted) return items;
  const begins = (text: string) => ` ${text.replace(/[-_.@']/g, ' ')}`.includes(` ${wanted}`) || text.startsWith(wanted);
  const [first, rest]: MentionItem[][] = [[], []];
  items.forEach((item) => {
    const label = simple(item.label);
    if (begins(label)) first.push(item);
    else if (label.includes(wanted) || (item.meta && begins(simple(item.meta)))) rest.push(item);
  });
  return [...first, ...rest];
}

export class MentionSearch {
  options: MentionOptions | undefined;
  suggestions: MentionSuggestions | null = null;
  private asked: MentionQuery | null = null;
  /** The query the user closed the list at, or chose from it. */
  private closed: MentionQuery | null = null;
  private abort: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private hooks: { changed: () => void; error: (message: string) => void }) {}

  /** What is being typed now, or null. */
  update(typed: MentionQuery | null): void {
    if (typed?.query === this.asked?.query && typed?.trigger === this.asked?.trigger) return;
    this.asked = typed;
    this.stop();
    if (!typed || !this.options) {
      this.closed = null;
      this.show(null);
      return;
    }
    const { closed } = this;
    if (closed) {
      // Typing on in the same one does not open it again.
      if (typed.query && typed.trigger === closed.trigger && (typed.query.startsWith(closed.query) || closed.query.startsWith(typed.query))) return;
      this.closed = null;
    }
    this.ask(typed);
  }

  retry(): void {
    if (this.asked && this.suggestions?.status === 'failed') this.ask(this.asked);
  }

  close(): void {
    this.closed = this.asked;
    this.stop();
    this.show(null);
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.abort?.abort();
    this.abort = null;
  }

  private show(suggestions: MentionSuggestions | null): void {
    if (!suggestions && !this.suggestions) return;
    this.suggestions = suggestions;
    this.hooks.changed();
  }

  private ask(typed: MentionQuery): void {
    const { items, search, limit = 20 } = this.options!;
    const answer = (found: MentionItem[]) => {
      // "@ 5 people" and "@Priya wrote" are text, not a mention nobody has.
      if (!found.length && /\s/.test(typed.query)) this.show(null);
      else this.show({ ...typed, status: 'ready', items: found.slice(0, limit) });
    };
    if (!search) {
      answer(filterMentions(items ?? [], typed.query));
      return;
    }
    const before = this.suggestions?.trigger === typed.trigger ? this.suggestions.items : [];
    // The sentence goes on after a name nobody has: no list that comes and goes with each word.
    if (this.suggestions || !/\s/.test(typed.query)) this.show({ ...typed, status: 'loading', items: before });
    const abort = new AbortController();
    this.abort = abort;
    const run = async () => {
      try {
        const found = await search(typed.query, { trigger: typed.trigger, signal: abort.signal });
        if (!abort.signal.aborted) answer(Array.isArray(found) ? found : []);
      } catch (error) {
        if (abort.signal.aborted) return;
        this.show({ ...typed, status: 'failed', items: [] });
        this.hooks.error(String((error as Error)?.message ?? error));
      }
    };
    this.timer = setTimeout(run, typed.query ? PAUSE : 0);
  }
}
