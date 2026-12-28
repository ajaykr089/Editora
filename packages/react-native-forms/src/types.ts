/** One text, or one for each language: `{ en: 'Yes', de: 'Ja' }`. */
export type Text = string | { [language: string]: string };

/** What a field can be compared with: a fixed value, or the answer of another field. */
export type Operand = string | number | boolean | { field: string };

export interface Test {
  is?: Operand;
  not?: Operand;
  over?: Operand;
  under?: Operand;
  atLeast?: Operand;
  atMost?: Operand;
  oneOf?: Array<string | number | boolean>;
  /** A text that contains this, or several choices with this one among them. */
  includes?: string | number;
  answered?: boolean;
}

/**
 * `{ damaged: true }`, `{ age: { under: 18 } }`. Several names must all hold. `all`, `any` and `not` combine conditions.
 * It is data and never code, as a form may come from a server.
 */
export type Condition = { all?: Condition[]; any?: Condition[]; not?: Condition } | { [field: string]: Operand | Test };

/** A number, the name of a field, or a calculation. */
export type Calculation =
  | number
  | string
  | { add: Calculation[] }
  | { subtract: [Calculation, Calculation] }
  | { multiply: Calculation[] }
  | { divide: [Calculation, Calculation] }
  | { round: Calculation; to?: number }
  | { least: Calculation[] }
  | { most: Calculation[] }
  | { sum: string; of: Calculation; where?: Condition }
  | { average: string; of: Calculation; where?: Condition }
  | { count: string; where?: Condition }
  | { when: Condition; then: Calculation; else?: Calculation };

interface Common<W> {
  /** Letters, digits, `_` and `-`. The answer has this name. */
  name: string;
  label?: W;
  hint?: W;
  showIf?: Condition;
}

interface Answerable<W> extends Common<W> {
  required?: boolean | Condition;
  readOnly?: boolean | Condition;
  /** An error for each `if` that holds, for instance an end before its start. */
  checks?: Array<{ if: Condition; say: W }>;
}

export interface TextField<W = string> extends Answerable<W> {
  type: 'text';
  default?: string;
  placeholder?: W;
  format?: 'email' | 'url' | 'phone';
  /** Room for several lines. */
  long?: boolean;
  minLength?: number;
  maxLength?: number;
  /** A button beside it that reads a bar code or QR code with the camera. Kinds such as `['qr', 'ean13']`, or `true` for all. */
  scan?: boolean | string[];
}

export interface NumberField<W = string> extends Answerable<W> {
  type: 'number';
  default?: number;
  placeholder?: W;
  min?: number;
  max?: number;
  /** How many digits after the point are allowed. `0` for whole numbers. */
  decimals?: number;
}

export interface YesNoField<W = string> extends Answerable<W> {
  type: 'yesno';
  default?: boolean;
}

export interface Option<W = string> { value: string | number; label: W }
export type Choice<W = string> = string | Option<W>;

/** Options that come from a server when the form is shown. */
export interface OptionsFrom {
  /**
   * Such as `https://example.com/cities?country={country}`. `{country}` is the answer of that field, so it leaves the phone.
   * Without `https:`, the `loadOptions` of the app has to know it.
   */
  url: string;
  /** Where the list is in what the server sends, such as `data.cities`. Default: it is the list. */
  path?: string;
  /** What each one is called there. Default `value` and `label`. A list of texts or numbers needs neither. */
  value?: string;
  label?: string;
}

export interface ChoiceField<W = string> extends Answerable<W> {
  type: 'choice';
  options?: Choice<W>[];
  /** In place of `options`. */
  optionsFrom?: OptionsFrom;
  default?: string | number;
  /** Opens a list with a search, instead of showing all options. Default: with more than 8, and with `optionsFrom`. */
  menu?: boolean;
}

/** Fields that can be filled in several times, such as the parts of an order. */
export interface ListField<W = string> extends Answerable<W> {
  type: 'list';
  fields: Field<W>[];
  minRows?: number;
  maxRows?: number;
}

/** Shows what comes out of a calculation. It is part of the answers. */
export interface ResultField<W = string> extends Common<W> {
  type: 'result';
  value: Calculation;
}

/** Several of the options. The answer is a list of their values. */
export interface ChoicesField<W = string> extends Answerable<W> {
  type: 'choices';
  options?: Choice<W>[];
  /** In place of `options`. */
  optionsFrom?: OptionsFrom;
  default?: Array<string | number>;
  minChoices?: number;
  maxChoices?: number;
  /** See `ChoiceField`. */
  menu?: boolean;
}

/** The answer is `YYYY-MM-DD`, the same day in every time zone. */
export interface DateField<W = string> extends Answerable<W> {
  type: 'date';
  /** A day, or one counted from today: `today`, `today+14`, `today-6m`, `today-18y`. */
  min?: string;
  max?: string;
  default?: string;
  placeholder?: W;
}

/** The answer is `HH:MM`, from 00:00 to 23:59. */
export interface TimeField<W = string> extends Answerable<W> {
  type: 'time';
  min?: string;
  max?: string;
  /** Minutes between two choices. Default 5. */
  step?: number;
  default?: string;
  placeholder?: W;
}

/** The answer is a whole number. */
export interface RatingField<W = string> extends Answerable<W> {
  type: 'rating';
  /** Default 1. Use 0 to 10 for "How likely are you to recommend us?". */
  min?: number;
  /** Default 5. At most 10. */
  max?: number;
  /** Default: stars up to 5 when it begins with 1, else numbers. */
  look?: 'stars' | 'numbers';
  /** What the ends mean, such as "Not at all" and "Very much". */
  lowLabel?: W;
  highLabel?: W;
  default?: number;
}

export interface SliderField<W = string> extends Answerable<W> {
  type: 'slider';
  min: number;
  max: number;
  /** Default 1. */
  step?: number;
  lowLabel?: W;
  highLabel?: W;
  default?: number;
}

/** A text between the fields. `label` is its heading. */
export interface NoteField<W = string> extends Common<W> {
  type: 'note';
  text?: W;
}

export interface PictureField<W = string> extends Common<W> {
  type: 'picture';
  /** `https:`, `file:` or `data:image/`. */
  source: string;
  /** Read aloud, and shown when the picture cannot be loaded. */
  description: W;
  /** Width divided by height. Default 1.5. */
  ratio?: number;
}

/** A photo or file. On the phone `uri` is where it lies there; put the address of your server in its place when you upload it. */
export interface FileAnswer {
  uri: string;
  name: string;
  /** Such as `image/jpeg`. */
  type?: string;
  /** Bytes. */
  size?: number;
  width?: number;
  height?: number;
}

/** The answer is a list of photos, each a `FileAnswer`. */
export interface PhotoField<W = string> extends Answerable<W> {
  type: 'photo';
  /** How many. */
  min?: number;
  max?: number;
  /** Only from the camera, for proof that someone was there, or only from the gallery. Default: both. */
  from?: 'camera' | 'gallery';
}

/** The answer is a list of files, each a `FileAnswer`. */
export interface FileField<W = string> extends Answerable<W> {
  type: 'file';
  /** How many. */
  min?: number;
  max?: number;
  /** Such as `['application/pdf', 'image/*']`. */
  types?: string[];
  /** Of each file, in megabytes. */
  maxSize?: number;
}

/** A drawing of `@editora/react-native-signature`: lines and no picture, so it stays small and sharp. */
export interface SignatureAnswer {
  width: number;
  height: number;
  strokes: ReadonlyArray<{ points: readonly number[]; color?: string; opacity?: number; part?: boolean }>;
  /** A name that was typed in place of drawing. */
  typed?: { text: string; color?: string };
}

/** The answer is a `SignatureAnswer`. */
export interface SignField<W = string> extends Answerable<W> {
  type: 'signature';
  /** Whether a name can be typed, for people who cannot draw with a finger. Default true. */
  typing?: boolean;
}

export interface LocationAnswer {
  latitude: number;
  longitude: number;
  /** In meters. */
  accuracy?: number;
  /** When it was measured, such as `2026-12-28T10:00:00.000Z`. */
  at?: string;
}

/** Where the phone is. The answer is a `LocationAnswer`. */
export interface LocationField<W = string> extends Answerable<W> {
  type: 'location';
}

/** In `FormDefinition` its texts can be in several languages. A form that is shown has one. */
export type Field<W = string> = TextField<W> | NumberField<W> | YesNoField<W> | ChoiceField<W> | ChoicesField<W> | DateField<W> | TimeField<W> | RatingField<W> | SliderField<W> | ListField<W> | ResultField<W> | NoteField<W> | PictureField<W> | PhotoField<W> | FileField<W> | SignField<W> | LocationField<W>;

export interface FormPage<W = Text> {
  title?: W;
  showIf?: Condition;
  fields: Field<W>[];
}

export interface FormDefinition<W = Text> {
  /** Give a new one when questions change, so that older answers can be told apart. */
  version?: string | number;
  title?: W;
  /** For texts that are missing in the language of the person, such as `en`. Default: the first of each text. */
  language?: string;
  pages: FormPage<W>[];
}

export type Answer = string | number | boolean | Array<string | number> | Answers[] | FileAnswer[] | SignatureAnswer | LocationAnswer;
export interface Answers { [name: string]: Answer }

export interface FormProblem {
  /** Where, for instance `pages[0].fields[2].showIf`. */
  at: string;
  message: string;
}

export interface FieldError {
  /** For instance `parts[0].count`. */
  at: string;
  id: string;
  message: string;
}

export interface FieldState {
  id: string;
  field: Field;
  value: unknown;
  visible: boolean;
  required: boolean;
  readOnly: boolean;
  /** Only once the field was left, or the form was checked. */
  error: string | null;
  /** What was typed when it cannot be read, such as letters in a number. */
  typed?: string;
  /** The keys of a list's rows. */
  rows?: string[];
  /** Of a `choice` or `choices`, also those of a server once they are there. */
  options?: readonly Option[];
  /** Why there are no options of the server yet. */
  optionsState?: 'waiting' | 'loading' | 'failed';
  /** While `waiting`: what has to be answered first. */
  optionsNeed?: string;
}

export interface CheckLabels {
  required: string;
  number: string;
  type: string;
  email: string;
  url: string;
  phone: string;
  choice: string;
  minLength(count: number): string;
  maxLength(count: number): string;
  min(value: number): string;
  max(value: number): string;
  decimals(count: number): string;
  minRows(count: number): string;
  maxRows(count: number): string;
  minChoices(count: number): string;
  maxChoices(count: number): string;
  /** On the screen `date` is written in the language of the form, from `checkAnswers` as `YYYY-MM-DD`. */
  earliest(date: string): string;
  latest(date: string): string;
  minFiles(count: number): string;
  maxFiles(count: number): string;
  fileType: string;
  fileSize(megabytes: number): string;
}
