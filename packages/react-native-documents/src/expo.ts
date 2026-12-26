import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { asBytes } from './bytes';
import type { FileToImport } from './index';
import { MAX_SIZE, tooLarge, type Bytes, type DocumentFile } from './types';

const FOLDER = 'editora-documents';

/** Writes the file where the system may clear it, for sharing or uploading, and returns its address. */
export async function writeTemporaryFile(file: Pick<DocumentFile, 'name' | 'data'>): Promise<string> {
  // A folder of its own for each file: two documents may have the same name.
  const folder = new Directory(Paths.cache, FOLDER, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  folder.create({ intermediates: true });
  const target = new File(folder, file.name);
  target.create();
  target.write(file.data);
  return target.uri;
}

/** Deletes what `shareDocument` and `writeTemporaryFile` left. Call it when the app starts, not while a file is being shared. */
export function clearTemporaryFiles(): void {
  const folder = new Directory(Paths.cache, FOLDER);
  if (folder.exists) folder.delete();
}

/** Opens the phone's share sheet with the file: mail, chat, printing, and "Save to Files" on an iPhone. */
export async function shareDocument(file: DocumentFile, options: { title?: string } = {}): Promise<void> {
  if (!(await isAvailableAsync())) throw new Error('This device cannot share files.');
  await shareAsync(await writeTemporaryFile(file), {
    mimeType: file.mimeType,
    dialogTitle: options.title ?? file.name,
    UTI: { pdf: 'com.adobe.pdf', docx: 'org.openxmlformats.wordprocessingml.document', md: 'net.daringfireball.markdown' }[file.name.split('.').pop() ?? ''],
  });
}

const wasCancelled = (error: unknown) => /cancel/i.test(`${(error as { code?: unknown })?.code ?? ''} ${(error as Error)?.message ?? ''}`);

const isTaken = (error: unknown) => /already.?exists/i.test(`${(error as { code?: unknown })?.code ?? ''} ${(error as Error)?.message ?? ''}`);

/** A new file in the folder. Android numbers a name that is taken; an iPhone refuses it, so it is numbered here. */
function createNew(folder: Directory, { name, mimeType }: DocumentFile): File {
  const dot = name.lastIndexOf('.');
  for (let copy = 0; ; copy += 1) {
    try {
      return folder.createFile(copy ? `${name.slice(0, dot)} (${copy})${name.slice(dot)}` : name, mimeType);
    } catch (error) {
      if (!isTaken(error) || copy >= 999) throw error;
    }
  }
}

/** Lets the person choose a folder and saves the file in it, never over another one. Returns its address, or null when they change their mind. */
export async function saveDocument(file: DocumentFile): Promise<string | null> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (wasCancelled(error)) return null;
    throw error;
  }
  const target = createNew(folder, file);
  try {
    target.write(file.data);
  } catch (error) {
    // The disk is full, say: an empty file would look like a saved one.
    try {
      target.delete();
    } catch {
      // The first error says more.
    }
    throw error;
  }
  return target.uri;
}

/**
 * Lets the person choose a file for `importDocument`. Returns null when they change their mind. A file larger than
 * `maxSize` (50 MB by default) is not read: that throws a `DocumentError`.
 */
export async function pickDocument({ maxSize = MAX_SIZE }: { maxSize?: number } = {}): Promise<FileToImport | null> {
  // Some phones give a Markdown file no type of its own, hence the last one. An iPhone then offers every file; `importDocument` says which it cannot read.
  const { result, canceled } = await File.pickFileAsync({
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/*', 'application/octet-stream'],
  });
  if (canceled || !result) return null;
  if ((result.size ?? 0) > maxSize) throw tooLarge(maxSize);
  // An iPhone gives the letters and accents of a name apart, which no longer equals the same name typed.
  return { data: await result.bytes(), name: result.name.normalize('NFC'), mimeType: result.type };
}

/** For `loadImage`: reads pictures kept on the phone (`file:` and `content:` addresses). */
export async function loadImage(src: string): Promise<Bytes | undefined> {
  return /^(file|content):/i.test(src) ? asBytes(await new File(src).bytes()) : undefined;
}
