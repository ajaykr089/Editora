import { evaluateCondition } from './expression';

const BLOCK = '[data-conditional-content="true"]';

export interface ConditionalAudience {
  context?: Record<string, unknown>;
  audience?: string | string[];
  locale?: string | string[];
  /** Your own condition language, if the plugin was given one. */
  evaluateCondition?: (condition: string, context: Record<string, unknown>) => boolean;
}

const list = (value: unknown): string[] =>
  (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map((item) => String(item).trim().toLowerCase()).filter(Boolean);

const applies = (rules: string[], current: string[]): boolean => !rules.length || rules.includes('all') || rules.some((rule) => current.includes(rule));

/** Whether a block's rule is met for this reader. */
export function blockApplies(block: Element, reader: ConditionalAudience): boolean {
  const context = reader.context ?? {};
  const user = (context.user ?? {}) as Record<string, unknown>;
  const pick = (own: unknown, name: string) => (list(own).length ? list(own) : list(context[name] ?? user[name]));
  return (
    applies(list(block.getAttribute('data-audience')), pick(reader.audience, 'audience')) &&
    applies(list(block.getAttribute('data-locale')), pick(reader.locale, 'locale')) &&
    (reader.evaluateCondition ?? evaluateCondition)(block.getAttribute('data-condition') ?? '', context)
  );
}

/**
 * The document as one reader gets it: every conditional block is replaced by the content that applies, and the rules
 * go. Call it when you publish or send the HTML the editor saved. On a server, pass a `document` (jsdom, linkedom).
 */
export function resolveConditionalContent(html: string, reader: ConditionalAudience & { document?: Document } = {}): string {
  const template = (reader.document ?? document).createElement('template');
  template.innerHTML = html;
  const root = template.content ?? template;
  for (let block = root.querySelector(BLOCK); block; block = root.querySelector(BLOCK)) {
    const slot = blockApplies(block, reader) ? 'if' : block.getAttribute('data-has-else') === 'true' ? 'else' : null;
    const body = slot && Array.from(block.children).find((child) => child.getAttribute('data-slot') === slot);
    block.replaceWith(...Array.from(body ? body.childNodes : []));
  }
  return template.innerHTML;
}
