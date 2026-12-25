// The parts of Expo this package uses, so that it can be compiled without installing Expo here.
declare module 'expo-file-system' {
  export class Directory {
    constructor(...uris: Array<string | File | Directory>);
    static pickDirectoryAsync(initialUri?: string): Promise<Directory>;
    readonly uri: string;
    readonly exists: boolean;
    create(options?: { intermediates?: boolean; idempotent?: boolean }): void;
    createFile(name: string, mimeType: string | null): File;
    delete(): void;
  }
  export class File {
    constructor(...uris: Array<string | File | Directory>);
    static pickFileAsync(options?: { mimeTypes?: string | string[]; multipleFiles?: false }): Promise<{ result: File; canceled: false } | { result: null; canceled: true }>;
    readonly uri: string;
    readonly name: string;
    readonly type: string;
    readonly size?: number;
    readonly exists: boolean;
    create(options?: { overwrite?: boolean }): void;
    write(content: string | Uint8Array): void;
    bytes(): Promise<Uint8Array>;
    delete(): void;
  }
  export const Paths: { cache: Directory };
}
declare module 'expo-sharing' {
  export function isAvailableAsync(): Promise<boolean>;
  export function shareAsync(url: string, options?: { mimeType?: string; UTI?: string; dialogTitle?: string }): Promise<void>;
}
declare module 'expo-image-manipulator' {
  export enum SaveFormat { JPEG = 'jpeg', PNG = 'png', WEBP = 'webp' }
  export const ImageManipulator: {
    manipulate(source: string): { renderAsync(): Promise<{ saveAsync(options?: { format?: SaveFormat; compress?: number }): Promise<{ uri: string; width: number; height: number }> }> };
  };
}
