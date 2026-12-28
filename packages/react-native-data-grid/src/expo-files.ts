import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import type { GridFile } from './files/table';
import { GridFileError } from './files/work';

const FOLDER = 'editora-data-grid';
const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TYPES = { xlsx: 'org.openxmlformats.spreadsheetml.sheet', csv: 'public.comma-separated-values-text' };

/** Opens the phone's share sheet with the file: mail, chat, and "Save to Files" on an iPhone. */
export async function shareFile({ name, mimeType, data }: GridFile, { title = name }: { title?: string } = {}): Promise<void> {
  if (!(await isAvailableAsync())) throw new Error('@editora/react-native-data-grid: this device cannot share files.');
  // A folder of its own for each file: two may have the same name.
  const folder = new Directory(Paths.cache, FOLDER, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  folder.create({ intermediates: true });
  const file = new File(folder, name);
  file.create();
  file.write(data);
  await shareAsync(file.uri, { mimeType, dialogTitle: title, UTI: TYPES[name.split('.').pop() as keyof typeof TYPES] });
}

/** Deletes what `shareFile` left. Call it when the app starts, not while a file is being shared. */
export function clearSharedFiles(): void {
  const folder = new Directory(Paths.cache, FOLDER);
  if (folder.exists) folder.delete();
}

const wordsOf = (error: unknown) => `${(error as { code?: unknown })?.code ?? ''} ${(error as Error)?.message ?? ''}`;

/** A new file. Android numbers a name that is taken; an iPhone refuses it, so it is numbered here. */
function createNew(folder: Directory, { name, mimeType }: GridFile): File {
  const dot = name.lastIndexOf('.');
  for (let copy = 0; ; copy++) {
    try {
      return folder.createFile(copy ? `${name.slice(0, dot)} (${copy})${name.slice(dot)}` : name, mimeType);
    } catch (error) {
      if (!/already.?exists/i.test(wordsOf(error)) || copy >= 999) throw error;
    }
  }
}

/** Lets people choose a folder and saves the file in it, never over another one. Its address, or `null` when they change their mind. */
export async function saveFile(file: GridFile): Promise<string | null> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (/cancel/i.test(wordsOf(error))) return null;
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

export interface PickedFile {
  name: string;
  /** By what is in it, whatever its name says. Give `excel` to `readExcel` and `csv` to `readCsv`. */
  kind: 'excel' | 'csv';
  data: Uint8Array;
}

/** Lets people choose an Excel or CSV file. `null` when they change their mind. One larger than `maxSize` (50 MB) is not read and throws. */
export async function pickFile({ maxSize = 50 * 1024 * 1024 }: { maxSize?: number } = {}): Promise<PickedFile | null> {
  // Phones do not agree on the type of a CSV file, hence the last ones.
  const { result, canceled } = await File.pickFileAsync({ mimeTypes: [EXCEL, 'application/vnd.ms-excel.sheet.macroEnabled.12', 'application/vnd.ms-excel', 'text/*', 'application/csv', 'application/octet-stream'] });
  if (canceled || !result) return null;
  if ((result.size ?? 0) > maxSize) throw new GridFileError(`the file is larger than ${maxSize} bytes.`, 'too-large');
  const data = await result.bytes();
  // A ZIP, or an old Excel file, for which `readExcel` has the right words.
  const excel = (data[0] === 0x50 && data[1] === 0x4b) || (data[0] === 0xd0 && data[1] === 0xcf);
  // An iPhone gives letters and accents apart, which no longer equals the same name typed.
  return { name: result.name.normalize('NFC'), kind: excel ? 'excel' : 'csv', data };
}
