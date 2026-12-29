import type { DocumentSource } from '@editora/react-native-document-preview';
import { Asset } from 'expo-asset';

export interface JobFile {
  name: string;
  about: string;
  source: () => Promise<DocumentSource>;
}

const text = (name: string, data: string) => async (): Promise<DocumentSource> => ({ name, data });
const MANUAL: JobFile = {
  name: 'Boiler manual.pdf',
  about: 'PDF, 2 pages',
  source: async () => {
    const { localUri, uri } = await Asset.fromModule(require('../../assets/boiler-manual.pdf')).downloadAsync();
    return { uri: localUri ?? uri, name: 'Boiler manual.pdf' };
  },
};

/** What the office has added to a job. */
export const FILES: Record<string, JobFile[]> = {
  1041: [
    MANUAL,
    { name: 'Spare parts.csv', about: 'Table', source: text('Spare parts.csv', 'Part,Number,In the van,Price\nBurner seal,B-114,4,12.50\nFlame sensor,S-020,1,38.00\nSafety valve 3 bar,V-300,2,24.90\nWater filter,F-051,6,9.80\n') },
  ],
  1042: [{ name: 'How to get in.md', about: 'Note', source: text('How to get in.md', '# How to get in\n\n- The **side door** is open until 18:00.\n- The key for the basement hangs *behind the letter boxes*.\n- [ ] Lock it again\n- [ ] Turn off the light\n') }],
  1040: [MANUAL],
};
