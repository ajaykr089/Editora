import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { asBytes } from './bytes';
import type { ConvertedImage } from './types';

const ENDINGS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/heic': 'heic', 'image/avif': 'avif', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/png': 'png' };

/** For `convertImage`: draws a picture again as PNG, or as JPEG when it was a photo. SVG pictures cannot be drawn this way. */
export async function convertImage(data: Uint8Array, type: string): Promise<ConvertedImage | undefined> {
  if (!ENDINGS[type]) return undefined;
  const source = new File(new Directory(Paths.cache), `editora-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ENDINGS[type]}`);
  let drawn: File | undefined;
  try {
    source.create();
    source.write(data);
    const image = await ImageManipulator.manipulate(source.uri).renderAsync();
    const saved = await image.saveAsync({ format: /jpeg|heic/.test(type) ? SaveFormat.JPEG : SaveFormat.PNG, compress: 0.9 });
    drawn = new File(saved.uri);
    return { data: asBytes(await drawn.bytes()), width: saved.width, height: saved.height };
  } finally {
    if (source.exists) source.delete();
    if (drawn?.exists) drawn.delete();
  }
}
