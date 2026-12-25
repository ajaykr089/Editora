import { writePdf } from '../../pdf/src/index';
import { imageLoader } from './images';
import { fileName, forPeople, prepare } from './prepare';
import type { PdfExportOptions, PdfFile } from './types';

/** A PDF file from the editor's HTML, with real text, headings and links. */
export async function exportPdf(html: string, options: PdfExportOptions = {}): Promise<PdfFile> {
  const { fileName: wanted, loadImage, convertImage, ...rest } = options;
  const { doc, title, warnings } = prepare(html, 'pdf');
  const written = await writePdf(doc, {
    page: 'a4',
    ...rest,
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
