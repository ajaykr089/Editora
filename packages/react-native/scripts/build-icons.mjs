// Draws the toolbar's icons from @editora/icons as PNGs, held in src/icons.generated.ts: React Native shows no SVG
// without another library. Usage: node scripts/build-icons.mjs [path to playwright-core]. The result is committed.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)(process.argv[2] ? resolve(process.argv[2]) : 'playwright-core');
const NAMES = {
  undo: 'undo', redo: 'redo', bold: 'bold', italic: 'italic', underline: 'underline', strikethrough: 'strikethrough',
  heading1: 'heading-1', heading2: 'heading-2', heading3: 'heading-3', bulletList: 'list-unordered', orderedList: 'list-ordered',
  indent: 'indent', outdent: 'outdent', blockquote: 'quote', link: 'link', image: 'image', video: 'video', audio: 'mic', pause: 'pause', file: 'paperclip', play: 'play', open: 'external-link', trackChanges: 'pencil',
  replace: 'refresh-cw', alignLeft: 'align-left', alignCenter: 'align-center', alignRight: 'align-right',
  moveUp: 'arrow-up', moveDown: 'arrow-down', remove: 'trash', done: 'check',
  checklist: 'check-square', table: 'table', nextCell: 'arrow-right', previousCell: 'arrow-left',
  hideKeyboard: 'keyboard', crop: 'crop', flip: 'flip-horizontal', flipVertical: 'flip-vertical', mention: 'at-sign', comment: 'message-square', send: 'send', edit: 'pencil', add: 'plus', close: 'x', previous: 'chevron-left', next: 'chevron-right',
};

/** What the icon set has no icon for: changing a table. */
const lines = (d) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const OWN = {
  rotateLeft: lines('<path d="M3 12a9 9 0 1 1 3 6.700"/><path d="M3 5v7h7"/>'),
  rotateRight: lines('<path d="M21 12a9 9 0 1 0-3 6.700"/><path d="M21 5v7h-7"/>'),
  textColor: lines('<path d="M6.500 14L12 3l5.500 11M8.500 10h7"/><path d="M4 20h16" stroke-width="3"/>'),
  highlight: lines('<path d="M9 12.500l3.500 3.500M14.500 4.500l5 5-7 6.500H8.500L7 14.500v-4z"/><path d="M4 20.500h16" stroke-width="3"/>'),
  alignJustify: lines('<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>'),
  addRowAbove: lines('<rect x="3" y="12" width="18" height="9" rx="1.5"/><path d="M9 12v9M15 12v9M12 3v6M9 6h6"/>'),
  addRowBelow: lines('<rect x="3" y="3" width="18" height="9" rx="1.5"/><path d="M9 3v9M15 3v9M12 15v6M9 18h6"/>'),
  addColumnLeft: lines('<rect x="12" y="3" width="9" height="18" rx="1.5"/><path d="M12 9h9M12 15h9M3 12h6M6 9v6"/>'),
  addColumnRight: lines('<rect x="3" y="3" width="9" height="18" rx="1.5"/><path d="M3 9h9M3 15h9M15 12h6M18 9v6"/>'),
  deleteRow: lines('<rect x="3" y="3" width="18" height="8" rx="1.5"/><path d="M9 3v8M15 3v8M9.5 15.5l5 5M14.5 15.5l-5 5"/>'),
  deleteColumn: lines('<rect x="3" y="3" width="8" height="18" rx="1.5"/><path d="M3 9h8M3 15h8M15.5 9.5l5 5M20.5 9.5l-5 5"/>'),
  narrowColumn: lines('<path d="M9 4v16M15 4v16M2 12h4.500M4.500 9.500L7 12l-2.500 2.500M22 12h-4.500M19.500 9.500L17 12l2.500 2.500"/>'),
  widenColumn: lines('<path d="M8 4v16M16 4v16M5.500 12H1.500M4 9.500L1.500 12 4 14.500M18.500 12h4M20 9.500l2.500 2.500-2.500 2.500"/>'),
  fitTable: lines('<path d="M3 4v16M21 4v16M6 12h12M8.500 9.500L6 12l2.500 2.500M15.500 9.500L18 12l-2.500 2.500"/>'),
  resetTableSize: lines('<rect x="3" y="3" width="18" height="18" rx="1.500"/><path d="M8.500 9v3.500H12M8.700 12.300A4 4 0 1 1 9.500 15.500"/>'),
  headerRow: lines('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M3 9h18M12 9v12M3 15h18"/><path d="M4.5 3h15A1.5 1.5 0 0 1 21 4.500V9H3V4.500A1.500 1.500 0 0 1 4.500 3z" fill="#000"/>'),
  headerColumn: lines('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M9 3v18M9 12h12M15 3v18"/><path d="M4.500 3H9v18H4.500A1.500 1.500 0 0 1 3 19.500v-15A1.500 1.500 0 0 1 4.500 3z" fill="#000"/>'),
  mergeRight: lines('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M6.500 12h9M12.500 9l3 3-3 3"/>'),
  mergeDown: lines('<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M12 6.500v9M9 12.500l3 3 3-3"/>'),
  splitCell: lines('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 5v14" stroke-dasharray="2.500 2.500"/><path d="M8.500 10l-2 2 2 2M15.500 10l2 2-2 2"/>'),
};

const folder = mkdtempSync(join(tmpdir(), 'editora-icons-'));
try {
  const outfile = join(folder, 'icons.mjs');
  await build({ entryPoints: [resolve(root, '../icons/src/index.ts')], bundle: true, format: 'esm', outfile, logLevel: 'warning' });
  const { renderIconSvg } = await import(pathToFileURL(outfile).href);
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 3, viewport: { width: 200, height: 200 } });
  const icons = {};
  for (const [name, icon] of Object.entries({ ...NAMES, ...OWN })) {
    const svg = icon.startsWith('<svg') ? icon : renderIconSvg(icon, { size: 24, color: '#000' });
    if (!svg.includes('<svg')) throw new Error(`No icon named ${icon}`);
    await page.setContent(`<style>*{margin:0}body{width:24px;height:24px;color:#000}svg{display:block}</style>${svg}`);
    icons[name] = (await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 24, height: 24 } })).toString('base64');
  }
  await browser.close();
  const lines = Object.entries(icons).map(([name, png]) => `  ${name}:\n    '${png}',`).join('\n');
  const names = Object.keys(icons).map((name) => `\n  | '${name}'`).join('');
  writeFileSync(resolve(root, 'src/icons.generated.ts'), `// Generated by scripts/build-icons.mjs: 24 point PNGs at 3x, tinted where they are shown.\nexport type IconName =${names};\n\nexport const ICONS: Record<IconName, string> = {\n${lines}\n};\n`);
  console.log(`${lines.length} characters for ${Object.keys(icons).length} icons`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
