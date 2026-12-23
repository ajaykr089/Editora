// React Native has these globals; the DOM and Node typings that declare them would let the native code use far more.
declare function setTimeout(callback: () => void, ms: number): number;
declare function clearTimeout(id: number | undefined): void;
