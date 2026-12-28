import { readDrawing, type Drawing } from '@editora/react-native-signature';
import { createDrafts } from '@editora/react-native-drafts';
import Storage from 'expo-sqlite/kv-store';
import { keep, useKept, type Kept } from './storage';

export interface Report {
  /** What the technician wrote, with the photos in it. Empty: there is no report yet. */
  html: string;
  savedAt: number;
  /** The customer's name, and what they signed with. */
  signedBy: string;
  signature: Drawing | null;
  /** When it arrived. */
  sentAt: number | null;
}

const NONE: Report = { html: '', savedAt: 0, signedBy: '', signature: null, sentAt: null };
/** Written in a hurry, for the AI to correct. */
const SAMPLES: Record<string, Report> = {
  1042: {
    ...NONE,
    html: '<p>The wall is wet behind teh washing mashine, approx. 2 m wide. Water comes in thru a crack when it rains.</p><ul><li>Measured the damp w/ the meter</li><li>Closed the crack temporarly</li></ul><p>Pls send somone w/ sealing matterial next week.</p>',
  },
};

/** Each report is kept by itself: with photos it can be some megabytes, too much to write again for a tick in another job. */
const reports = new Map<string, Kept<Report>>();
function reportOf(id: string): Kept<Report> {
  let report = reports.get(id);
  if (!report) {
    report = keep<Report>(`report-${id}`, (stored) => {
      const { html, savedAt, signedBy, signature, sentAt } = (stored ?? {}) as Partial<Report>;
      return typeof html === 'string' ? { html, savedAt: savedAt ?? 0, signedBy: signedBy ?? '', signature: readDrawing(signature), sentAt: sentAt ?? null } : (SAMPLES[id] ?? NONE);
    });
    reports.set(id, report);
  }
  return report;
}

export const useReport = (id: string) => useKept(reportOf(id));
export const getReport = (id: string) => reportOf(id).get();
export const changeReport = (id: string, change: Partial<Report>) => reportOf(id).set((before) => ({ ...before, ...change }));

/** A customer signs what they have read. When the text changes after that, they have to sign again. */
export const saveReport = (id: string, html: string) =>
  reportOf(id).set((before) => (before.html === html ? before : { ...before, html, savedAt: Date.now(), signature: null }));

/** What is being written, also when the app is closed in the middle. */
export const drafts = createDrafts<string>({ storage: Storage, name: 'reports', onError: (error) => console.warn('The draft was not kept', error) });

export async function resetReports(ids: string[]) {
  ids.forEach((id) => reportOf(id).set(SAMPLES[id] ?? NONE));
  await drafts.clear();
}
