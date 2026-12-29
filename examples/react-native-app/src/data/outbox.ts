import { createOutbox, useOutbox } from '@editora/react-native-drafts';
import NetInfo from '@react-native-community/netinfo';
import { Directory, File, Paths } from 'expo-file-system';
import Storage from 'expo-sqlite/kv-store';
import { reportArrived } from './approval';
import { officeAnswers, type ChatMessage } from './chat';
import { changeJob, getJob } from './jobs';
import { changeReport } from './reports';

/** Files that wait are copied here, as the system may clear the place they were made in. */
const folder = new Directory(Paths.document, 'outbox');
const files = {
  async keep(uri: string) {
    folder.create({ intermediates: true, idempotent: true });
    const name = `${Date.now()}-${uri.split('/').pop()}`;
    await new File(uri).copy(new File(folder, name));
    return name;
  },
  uri: (name: string) => new File(folder, name).uri,
  remove(name: string) {
    const file = new File(folder, name);
    if (file.exists) file.delete();
  },
};

interface ReportToSend {
  jobId: string;
}

interface MessageToSend {
  jobId: string;
  message: ChatMessage;
}

/**
 * What waits for a connection. It is sent when there is one, also after the app was closed.
 *
 * This example has no server, so a handler only takes its time. In your app it would send the file and the text with
 * `fetch`, along with `id`: a job may arrive twice when the answer got lost, and your server then knows it.
 */
export const outbox = createOutbox({
  storage: Storage,
  files,
  network: (listener) => NetInfo.addEventListener(({ isConnected }) => listener(isConnected !== false)),
  handlers: {
    sendReport: async ({ jobId }: ReportToSend, { files: [pdf], step, onProgress, signal }) => {
      if (!new File(pdf).exists) throw new Error('The file is not there any more.');
      await step('file', () => pretend(1800, signal, (part) => onProgress(part * 0.8)));
      await step('text', () => pretend(600, signal, (part) => onProgress(0.8 + part * 0.2)));
      changeReport(jobId, { sentAt: Date.now() });
      changeJob(jobId, (before) => ({ ...before, status: 'done' }));
      const job = getJob(jobId);
      if (job) reportArrived(job);
    },
    sendMessage: async ({ jobId, message }: MessageToSend, { signal }) => {
      await pretend(700, signal, () => undefined);
      officeAnswers(jobId, message);
    },
  },
  onError: (error) => console.warn('The outbox', error),
});

async function pretend(time: number, signal: AbortSignal, onProgress: (part: number) => void): Promise<boolean> {
  for (let part = 1; part <= 6; part++) {
    await new Promise((resolve) => setTimeout(resolve, time / 6));
    if (signal.aborted) throw new Error('Stopped');
    onProgress(part / 6);
  }
  return true;
}

export type Delivery = { tone: 'warning' | 'info' | 'danger'; text: string; failed?: string };

/** What the outbox does with the report of a job, in words. */
export function useDelivery(jobId: string): Delivery | null {
  const { jobs, online } = useOutbox(outbox);
  const job = jobs.find(({ type, replace }) => type === 'sendReport' && replace === jobId);
  if (!job) return null;
  if (job.state === 'failed') return { tone: 'danger', text: 'Not sent', failed: job.error };
  if (!online) return { tone: 'warning', text: 'Waits for a connection' };
  return { tone: 'info', text: `Sending ${Math.round((job.progress ?? 0) * 100)}%` };
}

/** Takes it back while it waits. */
export async function takeBack(jobId: string) {
  const job = await outbox.find('sendReport', jobId);
  if (job) await outbox.remove(job.id);
}
