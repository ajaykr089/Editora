import type { Job } from './jobs';
import type { Report } from './reports';

const escape = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/** The whole report: what the customer reads and signs, and what is in the file. */
export function toDocument(job: Job, report: Report, signature?: string | null): string {
  const steps = job.steps.map(({ title, done }) => `<li data-type="checklist-item" data-checked="${done}"><p>${escape(title)}</p></li>`).join('');
  const signed = signature ? `<h2>Signature</h2><p><img src="${signature}" alt="Signature of ${escape(report.signedBy)}" width="220"></p><p>${escape(report.signedBy)}</p>` : '';
  return `<h1>${escape(job.title)}</h1><p><strong>${escape(job.customer)}</strong><br>${escape(job.address)}</p><h2>Checklist</h2><ul data-type="checklist">${steps}</ul><h2>Report</h2>${report.html}${signed}`;
}

export type Format = 'pdf' | 'word';

/** The libraries for files are large, so they are only read when somebody wants one. */
export async function toFile(format: Format, job: Job, report: Report, signature: string | null, { lang, letter }: { lang: string; letter: boolean }) {
  const { exportPdf } = await import('@editora/react-native-documents/pdf');
  const { exportWord } = await import('@editora/react-native-documents/word');
  const { convertImage } = await import('@editora/react-native-documents/expo-images');
  return (format === 'pdf' ? exportPdf : exportWord)(toDocument(job, report, signature), {
    fileName: `report-${job.id}`,
    title: `${job.title}, ${job.customer}`,
    header: { left: 'Sitebook', right: `Job ${job.id}` },
    pageNumbers: true,
    page: letter ? 'letter' : 'a4',
    lang,
    convertImage,
  });
}
