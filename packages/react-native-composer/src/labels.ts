/** Words the composer shows or a screen reader says. `{name}` and `{count}` are filled in. */
export interface ComposerLabels {
  placeholder: string;
  message: string;
  send: string;
  stop: string;
  attach: string;
  closeAttach: string;
  remove: string;
  retry: string;
  uploading: string;
  uploadFailed: string;
  tooMany: string;
  tooLarge: string;
  attachFailed: string;
  waiting: string;
  failedFiles: string;
  notSent: string;
  tooLong: string;
  record: string;
  recording: string;
  cancelRecording: string;
  finishRecording: string;
  voiceNote: string;
  noMicrophone: string;
  noTranscript: string;
  transcribing: string;
  suggestions: string;
  cancel: string;
  bold: string;
  italic: string;
  code: string;
  list: string;
}

export const LABELS: ComposerLabels = {
  placeholder: 'Message',
  message: 'Message',
  send: 'Send',
  stop: 'Stop answering',
  attach: 'Add a file',
  closeAttach: 'Close the file choices',
  remove: 'Remove {name}',
  retry: 'Try {name} again',
  uploading: 'uploading',
  uploadFailed: 'Not uploaded',
  tooMany: 'You can add up to {count} files.',
  tooLarge: '{name} is too large. Files can be up to {size}.',
  attachFailed: 'The file could not be added.',
  waiting: 'You can send when the files are uploaded.',
  failedFiles: 'Try the failed files again, or remove them.',
  notSent: 'Your message was not sent.',
  tooLong: '{count} characters too many',
  record: 'Record a voice note',
  recording: 'Recording',
  cancelRecording: 'Discard the recording',
  finishRecording: 'Finish the recording',
  voiceNote: 'Voice note',
  noMicrophone: 'The recording could not be made. Check that the app may use the microphone.',
  noTranscript: 'The recording could not be turned into text.',
  transcribing: 'Turning speech into text',
  suggestions: '{count} suggestions',
  cancel: 'Cancel',
  bold: 'Bold',
  italic: 'Italic',
  code: 'Code',
  list: 'List',
};

export const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));
