// @editora/pdf with its export UI, and rich-text-convert's `read`, which turns
// the editor's HTML into the document tree writePdf takes.
import { writePdf } from '@editora/pdf';
import { downloadPdf, openPdf } from '@editora/pdf/ui';
import { read } from '@editora/rich-text-convert';

export default { writePdf, downloadPdf, openPdf, read } as Record<string, unknown>;
