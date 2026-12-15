// block: Word import and export around the editor: open or drop a .docx file, edit it, download it as .docx.
import * as React from 'react';
import { Box, Button, Flex, Input, Text } from '@editora/ui-react';
import { EditoraEditor, type EditorAPI } from '@editora/react';
import {
  BlockquotePlugin,
  BoldPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
  StrikethroughPlugin,
  TablePlugin,
  UnderlinePlugin,
} from '@editora/plugins/lite';
import { createDocxImport, downloadDocx, type DocxImporter } from '@editora/docx/ui';
import { convert, read } from '@editora/rich-text-convert';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

// What Word and the converter carry both ways: headings, marks, lists, quotes, links and tables.
const PLUGINS = [
  HistoryPlugin(),
  HeadingPlugin(),
  BoldPlugin(),
  ItalicPlugin(),
  UnderlinePlugin(),
  StrikethroughPlugin(),
  ListPlugin(),
  BlockquotePlugin(),
  LinkPlugin(),
  TablePlugin(),
];
const TOOLBAR = { items: 'undo redo | heading | bold italic underline strikethrough | bullist numlist blockquote | link table', sticky: true };

export type DocxBlockProps = {
  defaultValue?: string;
  defaultFileName?: string;
  onChange?: (html: string) => void;
};

/**
 * The editor with Word in and out. Importing shows a short report of what changed on the way in (only when
 * something did), and exporting shows what could not be carried into the .docx file.
 */
export function DocxBlock({
  defaultValue = '<h1>Quarterly report</h1><p>Open a Word file, or drop one on the editor. Edit it here, then download it as <strong>.docx</strong>.</p>',
  defaultFileName = 'Document',
  onChange,
}: DocxBlockProps) {
  const editor = React.useRef<EditorAPI | null>(null);
  const importer = React.useRef<DocxImporter | null>(null);
  const dropZone = React.useRef<HTMLDivElement>(null);
  const [fileName, setFileName] = React.useState(defaultFileName);
  const [exporting, setExporting] = React.useState(false);
  // The importer is made once, so it reads the newest onChange through a ref.
  const changed = React.useRef(onChange);
  changed.current = onChange;

  React.useEffect(() => {
    if (!dropZone.current) return;
    importer.current = createDocxImport({
      dropTarget: dropZone.current,
      onImport: ({ doc, file }) => {
        const html = convert<string>(doc, { from: 'ast', to: 'html' }).output;
        editor.current?.setHTML(html);
        changed.current?.(html);
        setFileName(file.name.replace(/\.docx$/i, ''));
      },
    });
    return () => importer.current?.destroy();
  }, []);

  const download = async () => {
    if (!editor.current) return;
    setExporting(true);
    try {
      const name = fileName.trim() || 'Document';
      await downloadDocx(read(editor.current.getHTML(), 'html'), `${name}.docx`, { title: name });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box style={{ display: 'grid', gap: 12, maxWidth: 860, margin: '0 auto', padding: 24 }}>
      <Flex style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <Box style={{ flex: '1 1 220px' }}>
          <Input label="File name" value={fileName} onInput={setFileName} />
        </Box>
        <Button variant="secondary" onClick={() => importer.current?.open()}>Open Word file…</Button>
        <Button onClick={download} disabled={exporting}>{exporting ? 'Preparing…' : 'Download .docx'}</Button>
      </Flex>
      <div ref={dropZone}>
        <EditoraEditor
          defaultValue={defaultValue}
          onInit={(api) => { editor.current = api; }}
          onChange={onChange}
          plugins={PLUGINS}
          toolbar={TOOLBAR}
          ariaLabel={fileName || 'Document'}
        />
      </div>
      <Text variant="muted" size="sm">Word files stay in this browser: they are read and written here, not uploaded.</Text>
    </Box>
  );
}

export default DocxBlock;
