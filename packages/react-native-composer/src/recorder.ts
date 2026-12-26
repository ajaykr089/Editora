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

/** Another `chat` discards what is being recorded: it was not meant for that one. */
export function useRecorder(recorder: Recorder | undefined, chat: string | undefined, onFile: (file: PickedFile) => Promise<void> | void, onFailed: () => void) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const state = useRef<Phase>('idle');
  const began = useRef(0);
  const alive = useRef(true);
  /** Goes up when the chat changes. */
  const turn = useRef(0);
  /** The recorder itself is starting or stopping, and cannot take anything else yet. */
  const occupied = useRef(false);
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
      // A microphone must not stay on behind a closed screen, or in another chat.
      if (state.current === 'recording') void drop();
      turn.current += 1;
      if (!occupied.current) go('idle');
      alive.current = false;
    };
  }, [chat]);

  return {
    phase,
    seconds,
    async start() {
      if (state.current !== 'idle' || !recorder) return;
      const mine = turn.current;
      go('starting');
      occupied.current = true;
      try {
        await recorder.start();
      } catch {
        go('idle');
        if (turn.current === mine) latest.current.onFailed();
        return;
      } finally {
        occupied.current = false;
      }
      if (turn.current !== mine) {
        go('idle');
        return void drop();
      }
      began.current = Date.now();
      setSeconds(0);
      go('recording');
    },
    async finish() {
      if (state.current !== 'recording' || !recorder) return;
      const duration = Math.max(1, Math.round((Date.now() - began.current) / 1000));
      const mine = turn.current;
      go('finishing');
      occupied.current = true;
      let file: PickedFile | null | undefined;
      let failed = false;
      try {
        file = await recorder.stop();
      } catch {
        failed = true;
      }
      occupied.current = false;
      if (turn.current !== mine) return go('idle');
      try {
        if (failed) latest.current.onFailed();
        else if (file) await latest.current.onFile({ duration, ...file });
      } catch {
        if (turn.current === mine) latest.current.onFailed();
      }
      // Changing the chat has done so already, and a new recording may be running there.
      if (turn.current === mine) go('idle');
    },
    async cancel() {
      if (state.current !== 'recording') return;
      go('idle');
      await drop();
    },
  };
}

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
