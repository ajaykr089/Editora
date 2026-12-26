// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the package against its own copy.
declare function setTimeout(run: () => void, after?: number): number;
declare function clearTimeout(timer: number | undefined): void;
interface AbortSignal { readonly aborted: boolean }
declare class AbortController { readonly signal: AbortSignal; abort(): void }

declare module 'react-native' {
  export const AppState: { addEventListener(event: 'change', handler: (state: string) => void): { remove(): void } };
}
