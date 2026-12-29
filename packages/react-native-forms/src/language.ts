import { isObject } from './rules';
import type { Field, FormDefinition, Text } from './types';

/** `de-CH` finds `de-CH`, else `de`, else any other German. */
function find(texts: Record<string, string>, language: string | undefined): string | undefined {
  if (!language) return undefined;
  const names = Object.keys(texts);
  const plain = (name: string) => name.toLowerCase().replace(/_/g, '-');
  const wanted = plain(language);
  const base = wanted.split('-')[0];
  const name = names.find((one) => plain(one) === wanted) ?? names.find((one) => plain(one) === base) ?? names.find((one) => plain(one).split('-')[0] === base);
  return name === undefined ? undefined : texts[name];
}

/** A text in this language, else in the one of the form, else in the first there is. */
export const textIn = (text: Text, language?: string, usual?: string): string =>
  isObject(text) ? find(text as Record<string, string>, language) ?? find(text as Record<string, string>, usual) ?? Object.values(text as Record<string, string>)[0] ?? '' : (text as string);

/** The properties that people read. */
export const TEXTS = ['label', 'hint', 'placeholder', 'lowLabel', 'highLabel', 'text', 'description'];

/** The same form with all texts in one language. */
export function inLanguage(form: FormDefinition, language?: string): FormDefinition<string> {
  let several = false;
  const say = (text: Text) => {
    if (typeof text !== 'string') several = true;
    return textIn(text, language, form.language);
  };
  const fields = (list: Array<Field<Text>>): Field[] => list.map((field) => {
    const made: Record<string, any> = { ...field };
    for (const name of TEXTS) if (made[name] !== undefined) made[name] = say(made[name]);
    if (made.checks) made.checks = made.checks.map((check: { say: Text }) => ({ ...check, say: say(check.say) }));
    if (made.options) made.options = made.options.map((option: string | { label: Text }) => (typeof option === 'string' ? option : { ...option, label: say(option.label) }));
    if (made.type === 'list') made.fields = fields(made.fields);
    return made as Field;
  });
  const titled = <T extends { title?: Text }>({ title, ...rest }: T) => ({ ...rest, ...(title !== undefined && { title: say(title) }) });
  const made = { ...titled(form), pages: form.pages.map((page) => ({ ...titled(page), fields: fields(page.fields) })) } as FormDefinition<string>;
  return several ? made : (form as FormDefinition<string>);
}
