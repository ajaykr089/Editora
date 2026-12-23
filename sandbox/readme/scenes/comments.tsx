import { EditoraEditor } from '@editora/react';
import { BackgroundColorPlugin, BlockquotePlugin, BoldPlugin, ChecklistPlugin, ClearFormattingPlugin, HeadingPlugin, HistoryPlugin, ItalicPlugin, LinkPlugin, ListPlugin, StrikethroughPlugin, TextAlignmentPlugin, TextColorPlugin, UnderlinePlugin } from '@editora/plugins/lite';
import { CommentsPlugin } from '@editora/plugins/enterprise';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const [ada, grace, linus, katherine] = ['Ada Lovelace', 'Grace Hopper', 'Linus Torvalds', 'Katherine Johnson'].map((name) => ({ id: name.toLowerCase().replace(' ', '-'), name }));

const plugins = [
  HeadingPlugin(), BoldPlugin(), ItalicPlugin(), UnderlinePlugin(), StrikethroughPlugin(), ListPlugin(), ChecklistPlugin(), LinkPlugin(),
  HistoryPlugin(), BlockquotePlugin(), ClearFormattingPlugin(), TextAlignmentPlugin(), TextColorPlugin(), BackgroundColorPlugin(),
  CommentsPlugin({
    currentUser: ada,
    initialThreads: [
      {
        id: 't1', anchorId: 'a1', quote: '18% in the third quarter', author: grace, createdAt: ago(185), resolved: false,
        text: 'Which quarter is this, fiscal or calendar? The board reads these side by side.',
        replies: [
          { id: 'r1', author: linus, text: 'Fiscal. I will say so in the heading.', createdAt: ago(125) },
          { id: 'r2', author: ada, text: 'Thanks, that settles it.', createdAt: ago(12) },
        ],
      },
      { id: 't2', anchorId: 'a2', quote: 'operating margin improved by four points', author: katherine, createdAt: ago(60 * 26), resolved: false, text: 'Can we link the source for this number?', replies: [] },
      { id: 't3', author: ada, createdAt: ago(60 * 30), resolved: false, text: 'Please keep the whole review to one page.', replies: [] },
      { id: 't4', anchorId: 'a3', quote: 'renewal rate', author: linus, createdAt: ago(60 * 50), resolved: true, resolvedAt: ago(60 * 40), resolvedBy: grace, text: 'Gross or net renewals?', replies: [] },
    ],
  }),
];

const mark = (anchor: string, thread: string, text: string) => `<span class="rte-comment-anchor" id="${anchor}" data-comment-id="${thread}">${text}</span>`;
const html = `<h2>Quarterly business review</h2>
<p>Revenue grew ${mark('a1', 't1', '18% in the third quarter')}, led by the enterprise segment and a strong ${mark('a3', 't4', 'renewal rate')} across every region.</p>
<p>Costs stayed flat while revenue climbed, so ${mark('a2', 't2', 'operating margin improved by four points')} compared with the same period last year.</p>
<p id="next">Next steps: confirm the forecast with finance, then share the final figures with the board before the end of the month.</p>`;

export default function Scene({ params }: { params: URLSearchParams }) {
  const dark = params.get('theme') === 'dark';
  return (
    <div data-theme={dark ? 'dark' : undefined}>
      <EditoraEditor defaultValue={html} plugins={plugins} toolbar={{ showMoreOptions: true }} statusbar={{ enabled: true }} content={{ minHeight: Number(params.get('height') ?? 520) }} />
    </div>
  );
}
