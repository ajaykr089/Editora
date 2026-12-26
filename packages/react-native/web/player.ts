/** Plays a video or a recording over the text. A player of its own: the one in the document stays as it is saved. */
export class Player {
  private stage: HTMLElement | null = null;

  constructor(
    /** The editor, which the player covers. */
    private behind: HTMLElement,
    private changed: () => void,
  ) {}

  get isOpen(): boolean {
    return !!this.stage;
  }

  contains(target: EventTarget | null): boolean {
    return !!this.stage?.contains(target as Node | null);
  }

  open(url: string, kind: 'video' | 'audio' = 'video'): void {
    this.close();
    const video = document.createElement(kind) as HTMLVideoElement;
    video.controls = true;
    if (kind === 'video') video.playsInline = true;
    video.src = url;
    this.stage = document.createElement('div');
    // A recording has nothing to see: the text stays in sight behind it.
    this.stage.className = kind === 'video' ? 'player-stage' : 'player-stage audio';
    this.stage.append(video);
    document.body.append(this.stage);
    if (kind === 'video') this.behind.setAttribute('aria-hidden', 'true');
    // Where the app does not let the page play by itself, the user presses play.
    void video.play()?.catch(() => undefined);
    this.changed();
  }

  close(): void {
    if (!this.stage) return;
    const video = this.stage.querySelector<HTMLMediaElement>('video, audio')!;
    video.pause();
    // Ends the download too.
    video.removeAttribute('src');
    video.load();
    this.stage.remove();
    this.stage = null;
    this.behind.removeAttribute('aria-hidden');
    this.changed();
  }
}
