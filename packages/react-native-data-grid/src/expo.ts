import { getStringAsync, setStringAsync } from 'expo-clipboard';
import type { GridClipboard } from './types';

/** The phone's clipboard, for `<DataGrid clipboard={clipboard}>`: copies go to other apps, and come from them. */
export const clipboard: GridClipboard = { read: () => getStringAsync(), write: (text) => setStringAsync(text) };
