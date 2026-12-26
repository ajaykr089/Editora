/** Recording a sound with the recorder of the app: when it began, how long it is, and what becomes of it. */
import type { PickedAudio } from './images';

/** A recording that is being made, by the library your app records with. */
export interface AudioRecorder {
  /** Ends it, and returns the file. */
  stop: () => Promise<PickedAudio>;
  /** Ends it, and throws the file away. */
  cancel: () => void | Promise<void>;
  /** With both of these, the user can pause. */
  pause?: () => void | Promise<void>;
  resume?: () => void | Promise<void>;
}

export interface RecordingState {
  /** `starting` until the recorder listens: the phone may ask for the microphone first. */
  status: 'starting' | 'recording' | 'paused' | 'saving';
  canPause: boolean;
}

interface Hooks {
  changed: () => void;
  error: (message: string) => void;
  done: (audio: PickedAudio) => void;
}

/** The recording of one editor: `editor.recording`. */
export class Recording {
  private state: RecordingState | null = null;
  private recorder: AudioRecorder | null = null;
  /** Counts the recordings: what an ended one still answers does not touch the next. */
  private number = 0;
  private since = 0;
  private before = 0;

  constructor(private hooks: Hooks) {}

  /** null while nothing is recorded. */
  getState = (): RecordingState | null => this.state;

  /** How long it is, in milliseconds, without the pauses. */
  getDuration = (): number => this.before + (this.state?.status === 'recording' ? Date.now() - this.since : 0);

  /** Begins one with `record`, which answers with null when the user does not let it. */
  async start(record: () => Promise<AudioRecorder | null | undefined>): Promise<void> {
    if (this.state) return;
    this.number += 1;
    const { number } = this;
    this.before = 0;
    this.set({ status: 'starting', canPause: false });
    try {
      const recorder = await record();
      if (number !== this.number || !this.state) {
        // Cancelled while the phone was still asking.
        await recorder?.cancel();
        return;
      }
      if (!recorder) {
        this.set(null);
        return;
      }
      this.recorder = recorder;
      this.since = Date.now();
      this.set({ status: 'recording', canPause: !!(recorder.pause && recorder.resume) });
    } catch (error) {
      this.fail(error, number);
    }
  }

  async pause(): Promise<void> {
    const { recorder, number } = this;
    if (this.state?.status !== 'recording' || !recorder?.pause) return;
    this.before = this.getDuration();
    this.set({ ...this.state, status: 'paused' });
    await this.guarded(recorder, recorder.pause, number);
  }

  async resume(): Promise<void> {
    const { recorder, number } = this;
    if (this.state?.status !== 'paused' || !recorder?.resume) return;
    if (!(await this.guarded(recorder, recorder.resume, number)) || this.state?.status !== 'paused') return;
    this.since = Date.now();
    this.set({ ...this.state, status: 'recording' });
  }

  /** Ends it and adds it to the text. */
  async finish(): Promise<void> {
    const { recorder, number } = this;
    if (!recorder || !this.state || this.state.status === 'saving') return;
    this.before = this.getDuration();
    this.set({ ...this.state, status: 'saving' });
    try {
      const audio = await recorder.stop();
      if (number !== this.number || !this.state) return;
      this.end();
      if (!audio?.uri) throw new Error('The recording has no file.');
      this.hooks.done(audio);
    } catch (error) {
      this.fail(error, number);
    }
  }

  /** Throws it away. */
  cancel(): void {
    if (!this.state) return;
    const { recorder } = this;
    this.end();
    if (recorder) void this.guarded(recorder, recorder.cancel, this.number);
  }

  private end(): void {
    this.number += 1;
    this.recorder = null;
    this.before = 0;
    this.set(null);
  }

  private async guarded(recorder: AudioRecorder, step: () => void | Promise<void>, number: number): Promise<boolean> {
    try {
      await step.call(recorder);
      return true;
    } catch (error) {
      this.fail(error, number);
      return false;
    }
  }

  private fail(error: unknown, number: number): void {
    this.hooks.error(String((error as Error)?.message ?? error));
    if (number !== this.number || !this.state) return;
    const { recorder } = this;
    this.end();
    // A recorder that goes on would keep the microphone.
    void Promise.resolve()
      .then(() => recorder?.cancel())
      .catch(() => undefined);
  }

  private set(state: RecordingState | null): void {
    this.state = state;
    this.hooks.changed();
  }
}
