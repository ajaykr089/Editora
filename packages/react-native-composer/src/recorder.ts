import { useEffect, useRef, useState } from 'react';
import type { PickedFile } from './attachments';

/** Your recording library, in three functions. */
export interface Recorder {
  /** Asks for the microphone if needed. Throw when it is refused. */
  start(): Promise<unknown> | unknown;
  /** Nothing means that there is nothing to keep. */
  stop(): Promise<PickedFile | null | undefined>;
  cancel(): Promise<unknown> | unknown;
}

export type Phase = 'idle' | 'starting' | 'recording' | 'finishing';

export function useRecorder(recorder: Recorder | undefined, onFile: (file: PickedFile) => Promise<void> | void, onFailed: () => void) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const state = useRef<Phase>('idle');
  const began = useRef(0);
  const alive = useRef(true);
  const latest = useRef({ recorder, onFile, onFailed });
  latest.current = { recorder, onFile, onFailed };
  const go = (next: Phase) => {
    state.current = next;
    if (alive.current) setPhase(next);
  };
  const drop = async () => {
    try {
      await latest.current.recorder?.cancel();
    } catch {
      // It is thrown away in any case.
    }
  };

  useEffect(() => {
    if (phase !== 'recording') return undefined;
    // From the clock: timers stand still while the app is in the background.
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - began.current) / 1000)), 250);
    return () => clearInterval(timer);
  }, [phase]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      // A microphone must not stay on behind a closed screen.
      if (state.current === 'recording') void drop();
    };
  }, []);

  return {
    phase,
    seconds,
    async start() {
      if (state.current !== 'idle' || !recorder) return;
      go('starting');
      try {
        await recorder.start();
      } catch {
        go('idle');
        if (alive.current) latest.current.onFailed();
        return;
      }
      if (!alive.current) return void drop();
      began.current = Date.now();
      setSeconds(0);
      go('recording');
    },
    async finish() {
      if (state.current !== 'recording' || !recorder) return;
      const duration = Math.max(1, Math.round((Date.now() - began.current) / 1000));
      go('finishing');
      try {
        const file = await recorder.stop();
        if (file && alive.current) await latest.current.onFile({ duration, ...file });
      } catch {
        if (alive.current) latest.current.onFailed();
      }
      go('idle');
    },
    async cancel() {
      if (state.current !== 'recording') return;
      go('idle');
      await drop();
    },
  };
}

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
