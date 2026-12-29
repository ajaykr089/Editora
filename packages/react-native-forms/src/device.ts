import type { ComponentType } from 'react';
import type { FileAnswer, LocationAnswer } from './types';

/** Keeps files where the system does not remove them. The same as `FileKeeper` of `@editora/react-native-drafts`. */
export interface FormFiles {
  /** Copies a file. Gives a name for it, not its address: that changes on iOS when the app is updated. */
  keep(uri: string): Promise<string> | string;
  /** The address of a file by that name. */
  uri(name: string): string;
  remove(name: string): Promise<unknown> | unknown;
}

/** A photo or file as a picker gives it. Without a name, the end of its address is taken. */
export type PickedFile = Omit<FileAnswer, 'name'> & { name?: string };

export interface ScannerProps {
  /** The kinds of codes that are wanted. Without it: all. */
  kinds?: string[];
  onCode(text: string): void;
  /** Give it `noAccess()` when the camera may not be used. */
  onError(error: unknown): void;
}

/**
 * What the form may use of the phone. `expoDevice` makes one from the modules of Expo; leave out what your forms do not need.
 * The functions give `null` when nothing was chosen, and throw `noAccess()` when the person does not allow it.
 */
export interface FormDevice {
  takePhoto?(): Promise<PickedFile[] | null>;
  choosePhotos?(options: { limit: number }): Promise<PickedFile[] | null>;
  chooseFiles?(options: { limit: number; types?: string[] }): Promise<PickedFile[] | null>;
  locate?(): Promise<LocationAnswer | null>;
  /** Fills the screen with the camera, and says what it reads. */
  Scanner?: ComponentType<ScannerProps>;
  /** The module `@editora/react-native-signature`. */
  signature?: { SignatureField: ComponentType<any>; Signature: ComponentType<any> };
  /** Where a `DraftForm` keeps copies of photos and files, as those of a picker are only there for a while. */
  files?: FormFiles;
  /** Photos that were taken when Android had closed the app meanwhile. `since`: when the camera was opened, in milliseconds since 1970. */
  pending?(since: number): Promise<PickedFile[] | null>;
}

/** Throw it when the person does not allow the camera or the location: the form then shows the way to the settings. */
export const noAccess = (message = 'The app may not use this.'): Error => Object.assign(new Error(message), { noAccess: true });
export const isNoAccess = (error: unknown) => !!(error as { noAccess?: boolean } | null)?.noAccess;

export const named = ({ uri, name, ...rest }: PickedFile): FileAnswer => ({ uri, name: name || decode(uri.split(/[?#]/)[0].split('/').pop()) || 'file', ...rest });
function decode(text = '') {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
