// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { system } from './react-native';
import { EditoraReviewBar, EditoraToolbar } from '../src/bars';
import { EditorController } from '../src/controller';
import type { AudioOptions, FileOptions, UploadContext, VideoOptions } from '../src/images';
import { INITIAL_STATE, type EditorState, type MediaState, type ToPage } from '../src/protocol';

function setup(videos?: VideoOptions, files?: FileOptions, audio?: AudioOptions) {
  const editor = new EditorController();
  const sent: ToPage[] = [];
  const onError = vi.fn();
  const onLinkPress = vi.fn();
  editor.callbacks = { onError, onLinkPress };
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.receive({ type: 'ready' });
  editor.setMedia(videos, files, audio);
  const state = (change: Partial<EditorState>) => act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, ...change } }));
  return { editor, sent, onError, onLinkPress, state };
}
const settled = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve))));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const VIDEO = { uri: 'file:///a.mp4', mimeType: 'video/mp4', fileName: 'a.mp4', fileSize: 5_000_000, width: 1920, height: 1080 };
const FILE = { uri: 'file:///r.pdf', name: 'r.pdf', mimeType: 'application/pdf', size: 2_400_000 };
const MEDIA: MediaState = {
  kind: 'video', id: null, status: 'ready', progress: 1, url: 'https://e.test/a.mp4', name: '', bytes: null, description: '', caption: '',
  align: 'left', size: 'full', canMoveUp: false, canMoveDown: true, replaces: false,
};

afterEach(cleanup);

describe('adding videos and files', () => {
  it('says that something was not stored, for who cannot see the sign', async () => {
    const { editor } = setup(undefined, { pick: async () => FILE, upload: async () => Promise.reject(new Error('No connection')) });
    render(<EditoraToolbar editor={editor} labels={{ failed: 'Nicht hochgeladen' }} />);
    system.announced = [];
    await editor.addFiles();
    await settled();
    expect(system.announced).toEqual(['r.pdf. Nicht hochgeladen']);
  });

  it('stores a video and hands over its address', async () => {
    const upload = vi.fn(async (_video: unknown, { onProgress }: UploadContext) => {
      onProgress(0.5);
      return 'https://e.test/a.mp4';
    });
    const { editor, sent } = setup({ pick: async () => [VIDEO], upload });
    await editor.addVideos();
    await settled();
    expect(upload.mock.calls[0][0]).toEqual(VIDEO);
    expect(sent).toEqual([
      { type: 'addImages', images: [{ id: 'image-1', kind: 'video', preview: null, name: 'a.mp4', size: 5_000_000, width: 1920, height: 1080 }] },
      { type: 'imageProgress', id: 'image-1', progress: 0.5 },
      { type: 'imageDone', id: 'image-1', url: 'https://e.test/a.mp4', alt: '' },
    ]);
  });

  it('stores a file, under the name it has now', async () => {
    const { editor, sent } = setup(undefined, { pick: async () => FILE, upload: async () => ({ url: 'https://e.test/1', name: 'report.pdf' }) });
    await editor.addFiles();
    await settled();
    expect(sent).toEqual([
      { type: 'addImages', images: [{ id: 'image-1', kind: 'file', preview: null, name: 'r.pdf', size: 2_400_000, type: 'application/pdf' }] },
      { type: 'imageDone', id: 'image-1', url: 'https://e.test/1', alt: 'report.pdf' },
    ]);
  });

  it('can be tried again after it failed, and stopped', async () => {
    const calls: UploadContext[] = [];
    const upload = vi.fn(async (_file: unknown, context: UploadContext) => {
      calls.push(context);
      if (calls.length === 1) throw new Error('No connection');
      return new Promise<string>(() => undefined);
    });
    const { editor, sent, onError } = setup(undefined, { pick: async () => FILE, upload });
    await editor.addFiles();
    await settled();
    expect(sent.at(-1)).toEqual({ type: 'imageFailed', id: 'image-1' });
    expect(onError).toHaveBeenCalledWith('No connection');
    editor.retryUpload('image-1');
    await settled();
    expect(calls).toHaveLength(2);
    editor.receive({ type: 'imageCancelled', id: 'image-1' });
    expect(calls[1].signal.aborted).toBe(true);
  });

  it('refuses what an upload returns by mistake', async () => {
    for (const url of ['file:///r.pdf', 'data:application/pdf;base64,AA']) {
      const { editor, sent } = setup(undefined, { pick: async () => FILE, upload: async () => url });
      await editor.addFiles();
      await settled();
      expect(sent.at(-1)).toMatchObject({ type: 'imageFailed' });
    }
  });

  it('stores another one for the selected one, which stays until then', async () => {
    const { editor, sent, state } = setup(
      { pick: async () => VIDEO, upload: async () => 'https://e.test/b.mp4' },
      { pick: async () => FILE, upload: async () => ({ url: 'https://e.test/2', name: 'new.pdf' }) },
    );
    await editor.replaceMedia();
    expect(sent).toEqual([]);
    state({ media: { ...MEDIA, kind: 'player' } });
    await editor.replaceMedia();
    state({ media: { ...MEDIA, kind: 'file' } });
    await editor.replaceMedia();
    expect(sent).toEqual([
      { type: 'holdImage', id: 'image-1', kind: 'video' },
      { type: 'replaceMedia', id: 'image-1', url: 'https://e.test/b.mp4', item: { id: 'image-1', kind: 'video', preview: null, name: 'a.mp4', size: 5_000_000, width: 1920, height: 1080 } },
      { type: 'holdImage', id: 'image-2', kind: 'file' },
      { type: 'replaceMedia', id: 'image-2', url: 'https://e.test/2', item: { id: 'image-2', kind: 'file', preview: null, name: 'new.pdf', size: 2_400_000, type: 'application/pdf' } },
    ]);
  });

  it('says so when there is nowhere to store them', () => {
    const { editor, sent, onError } = setup({});
    editor.addPickedVideos([VIDEO]);
    editor.addPickedFiles([FILE]);
    expect(onError).toHaveBeenCalledTimes(2);
    expect(sent).toEqual([]);
  });
});

describe('the bars', () => {
  const show = (editor: EditorController) => render(<><EditoraReviewBar editor={editor} /><EditoraToolbar editor={editor} /></>);

  it('has a button for each that the app can store', () => {
    const { editor } = setup();
    show(editor);
    expect(screen.queryByRole('button', { name: 'Video' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'File' })).toBeNull();
    act(() => editor.setMedia({}, { pick: async () => null, upload: async () => '' }));
    expect(screen.getByRole('button', { name: 'Video' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'File' })).toBeTruthy();
  });

  it('adds a video by its address, and refuses that of any page', () => {
    const { editor, sent } = setup({});
    show(editor);
    press('Video');
    expect(screen.queryByRole('button', { name: 'Choose a video' })).toBeNull();
    const type = (value: string) => fireEvent.change(screen.getByLabelText('Address of the video'), { target: { value } });
    type('https://example.com/about');
    press('Add');
    expect(screen.getByText('Not a link to a video')).toBeTruthy();
    expect(sent).toEqual([]);
    type(' youtu.be/dQw4w9WgXcQ ');
    expect(screen.queryByText('Not a link to a video')).toBeNull();
    press('Add');
    expect(sent.at(-1)).toMatchObject({ type: 'command', name: 'insertVideo', value: { url: 'youtu.be/dQw4w9WgXcQ' } });
    expect(screen.getByRole('button', { name: 'Bold' })).toBeTruthy();
  });

  it('offers what can be done with a video', () => {
    const { editor, sent, state } = setup();
    show(editor);
    state({ media: MEDIA });
    press('Play');
    press('Medium');
    press('Caption');
    fireEvent.change(screen.getByLabelText('Caption'), { target: { value: ' Our cat ' } });
    press('Done');
    press('Delete video');
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(sent.map((message) => message.type === 'command' && [message.name, message.value])).toEqual([
      ['playMedia', undefined], ['updateMedia', { size: 'medium' }], ['updateMedia', { caption: 'Our cat' }], ['removeMedia', undefined],
    ]);
  });

  it('swaps a video for one by its address, or one from the phone', async () => {
    const pick = vi.fn(async () => null);
    const { editor, sent, state } = setup({ pick, upload: async () => '' });
    show(editor);
    state({ media: MEDIA });
    press('Replace');
    fireEvent.change(screen.getByLabelText('Address of the video'), { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    press('Use');
    expect(sent.at(-1)).toMatchObject({ name: 'updateMedia', value: { url: 'https://youtu.be/dQw4w9WgXcQ' } });
    press('Replace');
    await act(async () => press('Choose a video'));
    expect(pick).toHaveBeenCalledWith({ multiple: false });
    state({ media: { ...MEDIA, id: 'image-1', status: 'uploading', progress: 0.5, replaces: true } });
    expect(screen.queryByRole('button', { name: 'Delete video' })).toBeNull();
    press('Keep the old video');
    expect(sent.at(-1)).toMatchObject({ name: 'cancelMediaChange' });
  });

  it('opens and renames a file', () => {
    const { editor, sent, onLinkPress, state } = setup();
    show(editor);
    state({ media: { ...MEDIA, kind: 'file', url: 'https://e.test/r.pdf', name: 'r.pdf', bytes: 2_400_000, size: null } });
    expect(screen.getByText('2.4 MB')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    press('Open');
    expect(onLinkPress).toHaveBeenCalledWith('https://e.test/r.pdf');
    press('Rename');
    fireEvent.change(screen.getByLabelText('Rename'), { target: { value: 'Year report' } });
    press('Done');
    expect(sent.at(-1)).toMatchObject({ name: 'updateMedia', value: { name: 'Year report' } });
  });

  it('leaves the review of changes out while a video plays, and closes it with the Back button', () => {
    const { editor, sent, state } = setup();
    show(editor);
    state({ media: MEDIA, playing: true, changeCount: 2 });
    expect(screen.queryByText('2 changes')).toBeNull();
    act(() => void system.back!());
    expect(sent.at(-1)).toMatchObject({ name: 'stopMedia' });
    press('Close the player');
    expect(sent.filter((message) => message.type === 'command' && message.name === 'stopMedia')).toHaveLength(2);
  });
});

describe('recordings', () => {
  const show = (editor: EditorController) => render(<EditoraToolbar editor={editor} />);
  const AUDIO = { uri: 'file:///note.m4a', mimeType: 'audio/mp4', fileName: 'note.m4a', fileSize: 48_000 };
  const recorder = () => ({ stop: vi.fn(async () => AUDIO), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn() });

  it('records, pauses, and adds what was recorded', async () => {
    const own = recorder();
    const { editor, sent } = setup(undefined, undefined, { record: async () => own, upload: async () => 'https://e.test/note.m4a' });
    show(editor);
    press('Recording');
    expect(screen.getByText('Starting…')).toBeTruthy();
    await settled();
    expect(screen.getByLabelText('Recording, 0:00')).toBeTruthy();
    press('Pause');
    expect(own.pause).toHaveBeenCalled();
    const paused = editor.recording.getDuration();
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));
    expect(editor.recording.getDuration()).toBe(paused);
    press('Go on recording');
    await settled();
    expect(editor.recording.getState()).toMatchObject({ status: 'recording' });
    press('Add');
    await settled();
    expect(sent).toEqual([
      { type: 'addImages', images: [{ id: 'image-1', kind: 'audio', preview: null, name: 'note.m4a', size: 48_000 }] },
      { type: 'imageDone', id: 'image-1', url: 'https://e.test/note.m4a', alt: '' },
    ]);
    expect(own.cancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Bold' })).toBeTruthy();
  });

  it('throws a recording away, also one that is still starting', async () => {
    const own = recorder();
    let ready: (value: typeof own) => void = () => undefined;
    const { editor, sent } = setup(undefined, undefined, { record: () => new Promise((resolve) => (ready = resolve)), upload: async () => '' });
    show(editor);
    press('Recording');
    press('Delete this recording');
    expect(editor.recording.getState()).toBeNull();
    ready(own);
    await settled();
    expect(own.cancel).toHaveBeenCalledTimes(1);
    press('Recording');
    ready(own);
    await settled();
    press('Delete this recording');
    expect(own.cancel).toHaveBeenCalledTimes(2);
    expect(sent).toEqual([]);
  });

  it('ends when the microphone is refused or fails', async () => {
    const own = recorder();
    own.stop.mockRejectedValue(new Error('No space left'));
    const answers = [async () => null, async () => Promise.reject(new Error('No microphone')), async () => own];
    const { editor, sent, onError } = setup(undefined, undefined, { record: () => answers.shift()!(), upload: async () => '' });
    await editor.recordAudio();
    expect([editor.recording.getState(), onError.mock.calls.length]).toEqual([null, 0]);
    await editor.recordAudio();
    expect(onError).toHaveBeenLastCalledWith('No microphone');
    await editor.recordAudio();
    await editor.recording.finish();
    await settled();
    expect(onError).toHaveBeenLastCalledWith('No space left');
    expect([editor.recording.getState(), own.cancel.mock.calls.length, sent.length]).toEqual([null, 1, 0]);
  });

  it('goes on when the page starts again, and ends with the editor', async () => {
    const own = recorder();
    const { editor } = setup(undefined, undefined, { record: async () => own, upload: async () => '' });
    await editor.recordAudio();
    editor.attach(null);
    editor.attach({ injectJavaScript: () => undefined });
    await settled();
    expect(editor.recording.getState()?.status).toBe('recording');
    editor.attach(null);
    await settled();
    expect(own.cancel).toHaveBeenCalled();
  });

  it('lets the user choose between recording and picking, and offers what can be done with one', async () => {
    const pick = vi.fn(async () => null);
    const { editor, sent, state } = setup(undefined, undefined, { record: async () => null, pick, upload: async () => '' });
    show(editor);
    press('Recording');
    await act(async () => press('Choose a recording'));
    expect(pick).toHaveBeenCalledWith({ multiple: true });
    state({ media: { ...MEDIA, kind: 'audio', size: null } });
    expect(screen.queryByRole('button', { name: 'Medium' })).toBeNull();
    press('Play');
    expect(sent.at(-1)).toMatchObject({ name: 'playMedia' });
    await act(async () => press('Replace'));
    expect(pick).toHaveBeenLastCalledWith({ multiple: false });
    press('Delete recording');
    expect(sent.at(-1)).toMatchObject({ name: 'removeMedia' });
  });
});
