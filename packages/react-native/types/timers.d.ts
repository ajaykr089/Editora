// React Native has these globals; the DOM and Node typings that declare them would let the native code use far more.
declare function setTimeout(callback: () => void, ms: number): number;
declare function clearTimeout(id: number | undefined): void;
declare class AbortSignal {
  readonly aborted: boolean;
  addEventListener(type: 'abort', listener: () => void): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}
declare class AbortController {
  readonly signal: AbortSignal;
  abort(): void;
}
interface Blob {
  readonly type: string;
}
declare class FileReader {
  result: unknown;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  readAsDataURL(blob: Blob): void;
}
declare function fetch(url: string): Promise<{ ok: boolean; status: number; blob(): Promise<Blob> }>;
declare function setInterval(callback: () => void, delay?: number): number;
declare function clearInterval(timer: number | undefined): void;
declare class WebSocket {
  constructor(url: string, protocols?: string[]);
  readonly readyState: number;
  binaryType: string;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  send(data: Uint8Array): void;
  close(): void;
}
