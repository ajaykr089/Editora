// @editora/docx with its import/export UI, and rich-text-convert's `read` and
// `convert`, which go between the editor's HTML and the document tree.
import { readDocx, writeDocx } from '@editora/docx';
import { createDocxImport, downloadDocx } from '@editora/docx/ui';
import { convert, read } from '@editora/rich-text-convert';

export default { readDocx, writeDocx, createDocxImport, downloadDocx, convert, read } as Record<string, unknown>;
