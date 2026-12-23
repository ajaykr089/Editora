import { parseHtmlInert } from '../../shared/sanitizeHtml';
import { stripEditorUiArtifacts } from '../../shared/editorOutput';

export interface PreparedDocument {
  html: string;
  /** The first heading, for the file's name and title. */
  title: string;
  /** What was changed because a file cannot hold it, in plain sentences. */
  warnings: string[];
}

const MEDIA = 'iframe, video, audio, embed, object';

function count(total: number, one: string, many: string): string {
  return total === 1 ? `1 ${one}` : `${total} ${many}`;
}

function rename(element: Element, name: string): HTMLElement {
  const next = element.ownerDocument.createElement(name);
  for (const { name: key, value } of Array.from(element.attributes)) next.setAttribute(key, value);
  next.append(...Array.from(element.childNodes));
  element.replaceWith(next);
  return next;
}

/** Suggestions go into the file as if they were accepted: the text they add is in, the text they delete is out. */
function acceptSuggestions(body: HTMLElement): number {
  const suggestions = body.querySelectorAll('[data-track-change]').length;
  body.querySelectorAll('[data-track-change="delete"], [data-track-change="block-delete"]').forEach((element) => {
    const parent = element.parentElement;
    element.remove();
    // A paragraph, list item or row that held nothing else goes with its text.
    if (parent && parent !== body && /^(P|LI|H[1-6])$/.test(parent.tagName) && !parent.childNodes.length) parent.remove();
  });
  return suggestions;
}

/** Links inside the document go to a paragraph or heading in a file, so a target within one is moved to it. */
function moveTargets(body: HTMLElement): void {
  const targets = new Map<string, Element>();
  body.querySelectorAll('[id], a[name]').forEach((element) => {
    const id = element.id || element.getAttribute('name') || '';
    if (id && !targets.has(id)) targets.set(id, element);
  });
  body.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
    let id = link.getAttribute('href')!.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // Not encoded: as it is.
    }
    const target = id ? targets.get(id) : undefined;
    if (!target || target.matches('p, h1, h2, h3, h4, h5, h6')) return;
    let block: Element | null = target.closest('p, h1, h2, h3, h4, h5, h6') ?? target.querySelector('p, h1, h2, h3, h4, h5, h6');
    if (!block && target.matches('li, div, td, th')) {
      block = target.ownerDocument.createElement('p');
      while (target.firstChild && !(target.firstChild instanceof Element && target.firstChild.matches('ul, ol, table, div'))) block.append(target.firstChild);
      target.prepend(block);
    }
    if (!block) return;
    if (block.id) link.setAttribute('href', `#${block.id}`);
    else {
      target.removeAttribute('id');
      block.id = id;
    }
  });
}

/**
 * The document as a file can hold it. Works on a parsed copy: nothing in it loads or runs, and the editor's own content
 * is not touched.
 */
export function prepareForExport(source: string, format: 'word' | 'pdf'): PreparedDocument {
  const body = parseHtmlInert(stripEditorUiArtifacts(source));
  const warnings: string[] = [];

  const suggestions = acceptSuggestions(body);
  if (suggestions) warnings.push(`${count(suggestions, 'suggested change was', 'suggested changes were')} written as if accepted`);

  const formulas = body.querySelectorAll<HTMLElement>('[data-math-formula]');
  formulas.forEach((formula) => {
    // The drawn formula holds every symbol twice (once for screen readers); MathML has no text form of its own.
    const mathml = formula.getAttribute('data-math-format') === 'mathml';
    const text = mathml ? parseHtmlInert(formula.getAttribute('data-math-formula') ?? '').textContent : formula.getAttribute('data-math-formula');
    formula.textContent = (text ?? '').replace(/\s+/g, ' ').trim();
  });
  if (formulas.length) warnings.push(`${count(formulas.length, 'formula was', 'formulas were')} written as text`);

  const media = Array.from(body.querySelectorAll<HTMLElement>(MEDIA)).filter((element) => !element.parentElement?.closest(MEDIA));
  let linked = 0;
  media.forEach((element) => {
    const address = element.getAttribute('src') || element.getAttribute('data') || element.querySelector('source')?.getAttribute('src') || '';
    if (!/^https?:/i.test(address)) {
      element.remove();
      return;
    }
    const link = body.ownerDocument.createElement('a');
    link.href = address;
    link.textContent = element.getAttribute('title') || address;
    linked += 1;
    if (element.closest('p, li, td, th, h1, h2, h3, h4, h5, h6')) {
      element.replaceWith(link);
      return;
    }
    const paragraph = body.ownerDocument.createElement('p');
    paragraph.append(link);
    element.replaceWith(paragraph);
  });
  if (linked) warnings.push(`${count(linked, 'video, recording or embedded page was', 'videos, recordings or embedded pages were')} written as a link`);
  if (media.length > linked) warnings.push(`${count(media.length - linked, 'video or recording was', 'videos or recordings were')} left out`);

  // Collapsible sections are written open.
  body.querySelectorAll('details > summary').forEach((summary) => {
    const strong = body.ownerDocument.createElement('strong');
    strong.append(...Array.from(summary.childNodes));
    const paragraph = body.ownerDocument.createElement('p');
    paragraph.append(strong);
    summary.replaceWith(paragraph);
  });
  body.querySelectorAll('details').forEach((details) => rename(details, 'div'));
  body.querySelectorAll('table > caption').forEach((caption) => {
    const table = caption.parentElement!;
    const paragraph = rename(caption, 'p');
    table.before(paragraph);
  });

  moveTargets(body);

  const styled = (names: string) =>
    Array.from(body.querySelectorAll<HTMLElement>('[style]')).some((element) => names.split(' ').some((name) => element.style.getPropertyValue(name)));
  if (styled('margin-left padding-left text-indent')) warnings.push('Paragraph indents were not kept');
  if (styled('line-height')) warnings.push('Line spacing was not kept');
  if (format === 'word' && body.querySelector('[dir="rtl"]')) warnings.push('Right-to-left paragraphs start on the left: turn on right-to-left text direction for them in Word');
  if (format === 'pdf' && body.querySelector('[data-comment-id]')) warnings.push('Comments are not in the PDF');

  const heading = Array.from(body.querySelectorAll('h1, h2, h3')).find((element) => element.textContent?.trim());
  return { html: body.innerHTML, title: heading?.textContent?.replace(/\s+/g, ' ').trim() ?? '', warnings };
}
