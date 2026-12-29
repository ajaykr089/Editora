import { useMemo } from 'react';
import { Text, useColorScheme, View } from 'react-native';
import { Context, type FormContext, type FormLabels } from './context';
import { today } from './day';
import type { FormDevice } from './device';
import { createForm, type LoadOptions } from './engine';
import { LABELS, phoneLanguage } from './Form';
import { useOptions } from './loading';
import { bold } from './parts';
import { knownOf, type KnownOptions } from './known';
import { Summary } from './Summary';
import { writerFor } from './text';
import { createLook, type FormTheme } from './theme';
import type { Answers, FormDefinition } from './types';

export interface FormAnswersProps {
  /** The form as it was when the answers were given, so keep its old versions. */
  form: FormDefinition;
  /** As `onSubmit` gave them, or `checkAnswers` on the server. */
  answers: Answers;
  labels?: Partial<FormLabels>;
  theme?: FormTheme;
  colorScheme?: 'light' | 'dark';
  /** See `Form`. */
  locale?: string;
  calendar?: string;
  /** Only `signature` is needed, to draw signatures. Without it, they are the word "Signed" or the typed name. */
  device?: Pick<FormDevice, 'signature'>;
  /** Labels for `optionsFrom`, by the name of the field. The other ones are loaded. */
  options?: KnownOptions;
  /** Gets options for `optionsFrom`, see `Form`. `false`: shows the value that was sent, without asking a server. */
  loadOptions?: LoadOptions | false;
  /** Leaves out fields without an answer. */
  onlyAnswered?: boolean;
  testID?: string;
}

const nothing = () => {};

/** Answers that were sent, to read. Does not scroll by itself: put it into a `ScrollView`. */
export function FormAnswers({ form, answers, labels, theme, colorScheme, locale, calendar, device, options, loadOptions, onlyAnswered, testID = 'answers' }: FormAnswersProps) {
  const engine = useMemo(() => createForm(form, { answers, record: true, language: locale ?? phoneLanguage() }), [JSON.stringify(form), JSON.stringify(answers), locale]);
  const system = useColorScheme();
  const dark = (colorScheme ?? system) === 'dark';
  const known = knownOf(options);
  useOptions(engine, () => (loadOptions === false ? undefined : loadOptions), (name) => loadOptions !== false && !known(name));
  const context: FormContext = {
    engine, look: useMemo(() => createLook(dark, theme), [dark, JSON.stringify(theme)]), ...useMemo(() => writerFor(locale, calendar), [locale, calendar]), locale, calendar, today,
    labels: { ...LABELS, ...labels }, notNumber: '', bottomInset: 0, onlyAnswered, known: (field) => known(field.name), device: () => device ?? {},
    // Nothing can be changed here.
    join: () => nothing, focused: nothing, left: nothing, next: nothing, hold: nothing, place: nothing, reload: nothing, fetchFiles: async () => {},
  };
  const { title } = engine.form;
  return (
    <Context.Provider value={context}>
      <View testID={testID}>
        {title ? <Text accessibilityRole="header" style={bold(context.look, { fontSize: context.look.fontSize + 10, paddingBottom: 14 })}>{title}</Text> : null}
        <Summary />
      </View>
    </Context.Provider>
  );
}
