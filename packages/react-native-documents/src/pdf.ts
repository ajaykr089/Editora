import { writePdf } from '../../pdf/src/index';
import { imageLoader } from './images';
import { pause, pauseIfLong } from './pause';
import { fileName, forPeople, prepare } from './prepare';
import type { PdfExportOptions, PdfFile } from './types';

/** A PDF file from the editor's HTML, with real text, headings and links. */
export async function exportPdf(html: string, options: PdfExportOptions = {}): Promise<PdfFile> {
  const { fileName: wanted, loadImage, convertImage, ...rest } = options;
  await pause();
  const { doc, title, warnings } = prepare(html, 'pdf');
  await pause();
  const written = await writePdf(doc, {
    page: 'a4',
    ...rest,
    pause: pauseIfLong,
    title: options.title ?? (title || undefined),
    loadImage: imageLoader(loadImage, options.baseUrl),
    ...(convertImage ? { rasterizeImage: convertImage } : {}),
  });
  return {
    name: fileName(wanted, options.title ?? title, 'pdf'),
    mimeType: 'application/pdf',
    data: written.data,
    warnings: forPeople([...warnings, ...written.warnings]),
    pageCount: written.pageCount,
    unreadable: written.unreadable,
  };
}
