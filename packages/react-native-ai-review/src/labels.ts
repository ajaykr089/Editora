import { REWRITE_PRESETS } from '../../ai-review/src/core/prompt';
import type { AIReviewErrorCode } from './types';

export interface Preset {
  id: string;
  /** On the button. */
  label: string;
  /** What the model is asked to do. */
  instruction: string;
}

/** The choices shown when you give none of your own. */
export const DEFAULT_PRESETS: Preset[] = REWRITE_PRESETS;

export interface AIReviewLabels {
  title: string;
  cancel: string;
  back: string;
  /** Takes over the accepted changes. */
  apply: (accepted: number) => string;
  ask: string;
  placeholder: string;
  paragraphs: string;
  selectAll: string;
  selectNone: string;
  noText: string;
  /** While the model writes: how many paragraphs are finished. */
  writing: (done: number, total: number) => string;
  stop: string;
  retry: string;
  noChanges: string;
  /** Which change is shown. */
  position: (index: number, total: number) => string;
  previous: string;
  next: string;
  accept: string;
  reject: string;
  undo: string;
  acceptAll: string;
  rejectAll: string;
  replace: (before: string, after: string) => string;
  remove: (text: string) => string;
  insert: (text: string) => string;
  accepted: string;
  rejected: string;
  skipped: (count: number) => string;
  discardTitle: string;
  discard: string;
  keepReviewing: string;
  errors: Record<AIReviewErrorCode, string>;
}

export const DEFAULT_LABELS: AIReviewLabels = {
  title: 'Edit with AI',
  cancel: 'Cancel',
  back: 'Back',
  apply: (accepted) => (accepted ? `Apply ${accepted}` : 'Apply'),
  ask: 'Ask',
  placeholder: 'Say what to change',
  paragraphs: 'Paragraphs to change',
  selectAll: 'Select all',
  selectNone: 'Select none',
  noText: 'There is no text to change yet.',
  writing: (done, total) => (total === 1 ? 'Writing…' : `Writing… ${done} of ${total} paragraphs`),
  stop: 'Stop',
  retry: 'Try again',
  noChanges: 'No changes suggested.',
  position: (index, total) => `Change ${index} of ${total}`,
  previous: 'Previous change',
  next: 'Next change',
  accept: 'Accept',
  reject: 'Reject',
  undo: 'Undo',
  acceptAll: 'Accept all',
  rejectAll: 'Reject all',
  replace: (before, after) => `Replace “${before}” with “${after}”`,
  remove: (text) => `Delete “${text}”`,
  insert: (text) => `Add “${text}”`,
  accepted: 'Accepted',
  rejected: 'Rejected',
  skipped: (count) => (count === 1 ? '1 change was left out because it would have altered a mention or formula.' : `${count} changes were left out because they would have altered a mention or formula.`),
  discardTitle: 'Discard the accepted changes?',
  discard: 'Discard',
  keepReviewing: 'Keep reviewing',
  errors: {
    offline: 'The AI service could not be reached. Check your connection.',
    denied: 'You do not have access to the AI service.',
    busy: 'The AI service is busy. Try again in a moment.',
    'too-long': 'The text is too long for the AI service. Choose fewer paragraphs.',
    timeout: 'The AI service took too long to answer.',
    empty: 'The AI service gave no answer.',
    failed: 'Something went wrong with the AI service.',
  },
};
