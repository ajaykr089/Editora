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

interface Common {
  /** Letters, digits, `_` and `-`. The answer has this name. */
  name: string;
  label?: string;
  hint?: string;
  showIf?: Condition;
}

interface Answerable extends Common {
  required?: boolean | Condition;
  readOnly?: boolean | Condition;
  /** An error for each `if` that holds, for instance an end before its start. */
  checks?: Array<{ if: Condition; say: string }>;
}

export interface TextField extends Answerable {
  type: 'text';
  default?: string;
  placeholder?: string;
  format?: 'email' | 'url' | 'phone';
  /** Room for several lines. */
  long?: boolean;
  minLength?: number;
  maxLength?: number;
  /** A button beside it that reads a bar code or QR code with the camera. Kinds such as `['qr', 'ean13']`, or `true` for all. */
  scan?: boolean | string[];
}

export interface NumberField extends Answerable {
  type: 'number';
  default?: number;
  placeholder?: string;
  min?: number;
  max?: number;
  /** How many digits after the point are allowed. `0` for whole numbers. */
  decimals?: number;
}

export interface YesNoField extends Answerable {
  type: 'yesno';
  default?: boolean;
}

export type Choice = string | { value: string | number; label: string };

export interface ChoiceField extends Answerable {
  type: 'choice';
  options: Choice[];
  default?: string | number;
  /** Opens a list with a search, instead of showing all options. Default: with more than 8. */
  menu?: boolean;
}

/** Fields that can be filled in several times, such as the parts of an order. */
export interface ListField extends Answerable {
  type: 'list';
  fields: Field[];
  minRows?: number;
  maxRows?: number;
}

/** Shows what comes out of a calculation. It is part of the answers. */
export interface ResultField extends Common {
  type: 'result';
  value: Calculation;
}

/** Several of the options. The answer is a list of their values. */
export interface ChoicesField extends Answerable {
  type: 'choices';
  options: Choice[];
  default?: Array<string | number>;
  minChoices?: number;
  maxChoices?: number;
  /** See `ChoiceField`. */
  menu?: boolean;
}

/** The answer is `YYYY-MM-DD`, the same day in every time zone. */
export interface DateField extends Answerable {
  type: 'date';
  /** A day, or one counted from today: `today`, `today+14`, `today-6m`, `today-18y`. */
  min?: string;
  max?: string;
  default?: string;
  placeholder?: string;
}

/** The answer is `HH:MM`, from 00:00 to 23:59. */
export interface TimeField extends Answerable {
  type: 'time';
  min?: string;
  max?: string;
  /** Minutes between two choices. Default 5. */
  step?: number;
  default?: string;
  placeholder?: string;
}

/** The answer is a whole number. */
export interface RatingField extends Answerable {
  type: 'rating';
  /** Default 1. Use 0 to 10 for "How likely are you to recommend us?". */
  min?: number;
  /** Default 5. At most 10. */
  max?: number;
  /** Default: stars up to 5 when it begins with 1, else numbers. */
  look?: 'stars' | 'numbers';
  /** What the ends mean, such as "Not at all" and "Very much". */
  lowLabel?: string;
  highLabel?: string;
  default?: number;
}

export interface SliderField extends Answerable {
  type: 'slider';
  min: number;
  max: number;
  /** Default 1. */
  step?: number;
  lowLabel?: string;
  highLabel?: string;
  default?: number;
}

/** A text between the fields. `label` is its heading. */
export interface NoteField extends Common {
  type: 'note';
  text?: string;
}

export interface PictureField extends Common {
  type: 'picture';
  /** `https:`, `file:` or `data:image/`. */
  source: string;
  /** Read aloud, and shown when the picture cannot be loaded. */
  description: string;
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
export interface PhotoField extends Answerable {
  type: 'photo';
  /** How many. */
  min?: number;
  max?: number;
  /** Only from the camera, for proof that someone was there, or only from the gallery. Default: both. */
  from?: 'camera' | 'gallery';
}

/** The answer is a list of files, each a `FileAnswer`. */
export interface FileField extends Answerable {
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
export interface SignField extends Answerable {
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
export interface LocationField extends Answerable {
  type: 'location';
}

export type Field = TextField | NumberField | YesNoField | ChoiceField | ChoicesField | DateField | TimeField | RatingField | SliderField | ListField | ResultField | NoteField | PictureField | PhotoField | FileField | SignField | LocationField;

export interface FormPage {
  title?: string;
  showIf?: Condition;
  fields: Field[];
}

export interface FormDefinition {
  /** Give a new one when questions change, so that older answers can be told apart. */
  version?: string | number;
  title?: string;
  pages: FormPage[];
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
