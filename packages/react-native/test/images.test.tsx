// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditoraToolbar } from '../src/bars';
import { EditorController } from '../src/controller';
import type { ImageOptions, UploadContext } from '../src/images';
import { INITIAL_STATE, type ImageState, type ToPage } from '../src/protocol';

function setup(options?: ImageOptions) {
  const editor = new EditorController();
  const sent: ToPage[] = [];
  const onError = vi.fn();
  editor.callbacks = { onError };
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.receive({ type: 'ready' });
  editor.setImages(options);
  return { editor, sent, onError };
}
const settled = () => new Promise((resolve) => setTimeout(resolve));
const PHOTO = { uri: 'file:///a.jpg', base64: 'AAAA', mimeType: 'image/jpeg', width: 400, height: 300 };
const IMAGE: ImageState = {
  id: null, status: 'ready', progress: 1, url: 'https://e.test/a.jpg', alt: '', caption: '', align: 'left', size: 'full', canMoveUp: false, canMoveDown: true,
};

/** An upload the test finishes by hand. */
function slowUpload() {
  const calls: Array<UploadContext & { done: (url: string) => void; fail: (error: Error) => void }> = [];
  const upload = (_image: unknown, context: UploadContext) =>
    new Promise<string>((done, fail) => {
      calls.push({ ...context, done, fail });
    });
  return { upload, calls };
}

afterEach(cleanup);

describe('adding photos', () => {
  it('shows them at once, reports how far they are, and hands over the address', async () => {
    const { upload, calls } = slowUpload();
    const { editor, sent } = setup({ pick: async () => [PHOTO, { uri: 'file:///b.png' }], upload });
    await editor.addImages();
    expect(sent[0]).toEqual({
      type: 'addImages',
      images: [
        { id: 'image-1', preview: 'data:image/jpeg;base64,AAAA', width: 400, height: 300 },
        { id: 'image-2', preview: null, width: undefined, height: undefined },
      ],
    });
    calls[0].onProgress(0.5);
    calls[0].onProgress(0.505);
    calls[0].done('https://e.test/1.jpg');
    await settled();
    expect(sent.slice(1)).toEqual([
      { type: 'imageProgress', id: 'image-1', progress: 0.5 },
      { type: 'imageDone', id: 'image-1', url: 'https://e.test/1.jpg', alt: '' },
    ]);
  });

  it('can be tried again after it failed', async () => {
    const { upload, calls } = slowUpload();
    const { editor, sent, onError } = setup({ pick: async () => PHOTO, upload });
    await editor.addImages();
    calls[0].fail(new Error('No connection'));
    await settled();
    expect(sent.at(-1)).toEqual({ type: 'imageFailed', id: 'image-1' });
    expect(onError).toHaveBeenCalledWith('No connection');
    editor.retryImage('image-1');
    calls[1].done('https://e.test/1.jpg');
    await settled();
    expect(sent.at(-1)).toMatchObject({ type: 'imageDone', url: 'https://e.test/1.jpg' });
  });

  it('stops an upload the user cancels, and says nothing more about it', async () => {
    const { upload, calls } = slowUpload();
    const { editor, sent, onError } = setup({ pick: async () => PHOTO, upload });
    await editor.addImages();
    editor.receive({ type: 'imageCancelled', id: 'image-1' });
    expect(calls[0].signal.aborted).toBe(true);
    calls[0].fail(new Error('aborted'));
    await settled();
    expect(sent).toHaveLength(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('stops every upload when the editor closes, and tells the app', async () => {
    const { upload, calls } = slowUpload();
    const { editor, onError } = setup({ pick: async () => PHOTO, upload });
    await editor.addImages();
    editor.attach(null);
    expect(calls[0].signal.aborted).toBe(true);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('keeps the photo in the document without an upload', async () => {
    const { editor, sent } = setup({ pick: async () => ({ ...PHOTO, alt: 'A cat' }) });
    await editor.addImages();
    await settled();
    expect(sent.at(-1)).toEqual({ type: 'imageDone', id: 'image-1', url: null, alt: 'A cat' });
  });

  it('refuses what an upload returns by mistake', async () => {
    const { editor, sent, onError } = setup({ pick: async () => PHOTO, upload: async () => 'file:///a.jpg' });
    await editor.addImages();
    await settled();
    expect(sent.at(-1)).toMatchObject({ type: 'imageFailed' });
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('opens the picker once for two taps, and does nothing when nothing is picked', async () => {
    let finish: (value: null) => void = () => {};
    const pick = vi.fn(() => new Promise<null>((resolve) => (finish = resolve)));
    const { editor, sent } = setup({ pick });
    const first = editor.addImages();
    await editor.addImages();
    finish(null);
    await first;
    expect(pick).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([]);
  });

  it('stores a pasted picture like a picked one, if the app can', () => {
    const pasted = { type: 'imagePasted', image: PHOTO } as const;
    const without = setup();
    without.editor.receive(pasted);
    expect(without.sent).toEqual([]);
    const { editor, sent } = setup({ pick: async () => null });
    editor.receive(pasted);
    expect(sent[0]).toMatchObject({ type: 'addImages' });
  });
});

describe('the toolbar of a picture', () => {
  const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null;
  const show = (image: ImageState, options?: ImageOptions) => {
    const all = setup(options);
    all.editor.receive({ type: 'state', state: { ...INITIAL_STATE, image } });
    render(<EditoraToolbar editor={all.editor} />);
    return all;
  };

  it('takes the place of the formatting buttons', () => {
    const { sent } = show(IMAGE);
    expect(button('Bold')).toBeNull();
    expect(button('Full width')!.getAttribute('aria-pressed')).toBe('true');
    expect(button('Move up')!.disabled).toBe(true);
    fireEvent.click(button('Small')!);
    fireEvent.click(button('Center')!);
    fireEvent.click(button('Delete picture')!);
    fireEvent.click(button('Done')!);
    expect(sent.map((message) => ('name' in message ? [message.name, message.value] : message))).toEqual([
      ['updateImage', { size: 'small' }], ['updateImage', { align: 'center' }], ['removeImage', undefined], ['deselectImage', undefined],
    ]);
  });

  it('writes a description', () => {
    const { sent } = show({ ...IMAGE, alt: 'Old' });
    fireEvent.click(button('Description')!);
    const field = screen.getByLabelText('Description') as HTMLInputElement;
    expect(field.value).toBe('Old');
    fireEvent.change(field, { target: { value: ' A cat ' } });
    fireEvent.click(button('Done')!);
    expect(sent).toEqual([{ type: 'command', name: 'updateImage', value: { alt: 'A cat' } }]);
  });

  it('replaces the photo once the new one is stored, and keeps the old one when that fails', async () => {
    const { upload, calls } = slowUpload();
    const { sent } = show(IMAGE, { pick: async () => ({ ...PHOTO, alt: 'New' }), upload });
    fireEvent.click(button('Replace')!);
    await act(settled);
    act(() => calls[0].onProgress(0.4));
    expect(screen.getByText('Uploading 40%')).toBeTruthy();
    await act(async () => calls[0].fail(new Error('No connection')));
    expect(sent).toEqual([]);
    fireEvent.click(button('Replace')!);
    await act(settled);
    await act(async () => calls[1].done('https://e.test/new.jpg'));
    expect(sent).toEqual([{ type: 'replaceImage', url: 'https://e.test/new.jpg', data: null, alt: 'New' }]);
    expect(button('Replace')).toBeTruthy();
  });

  it('shows how far an upload is, and offers to try a failed one again', () => {
    const { editor } = show({ ...IMAGE, id: 'image-1', status: 'uploading', progress: 0.42 });
    expect(screen.getByText('Uploading 42%')).toBeTruthy();
    expect(button('Try again')).toBeNull();
    act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, image: { ...IMAGE, id: 'image-1', status: 'failed' } } }));
    expect(button('Try again')).toBeTruthy();
  });
});
