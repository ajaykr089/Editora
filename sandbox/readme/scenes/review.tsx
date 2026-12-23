import { EditoraEditor } from '@editora/react';
import { BoldPlugin, HeadingPlugin, HistoryPlugin, ItalicPlugin, LinkPlugin, ListPlugin } from '@editora/plugins';
import { CodePlugin } from '@editora/plugins/code';
import { A11yCheckerPlugin, TrackChangesPlugin, VersionDiffPlugin } from '@editora/plugins/enterprise';
import '@editora/themes/themes/default.css';
import '@editora/plugins/styles.css';

const before = '<h2>Refund policy</h2><p>You can return a product within 14 days. We pay the money back within a week.</p><p>Contact support to start a return.</p>';
const after = '<h2>Refund policy</h2><p>You can return a product within 30 days. We pay the money back within <strong>a week</strong>.</p><p>Contact support to start a return.</p><p>Gift cards cannot be returned.</p>';
const faulty = '<h2>Spring release</h2><h4>What is new</h4><p>The chart shows sales by region. <a href="https://example.com/report">Click here</a> for the report.</p><p><strong>Next steps</strong></p><p>* Book a demo</p><p>* Invite the team</p>';

const base = [HistoryPlugin(), HeadingPlugin(), BoldPlugin(), ItalicPlugin(), ListPlugin(), LinkPlugin()];
const variants = {
  track: { html: before, extra: [TrackChangesPlugin({ author: 'Ava Miller' })] },
  diff: { html: after, extra: [VersionDiffPlugin({ getBaselineHtml: () => before })] },
  a11y: { html: faulty, extra: [A11yCheckerPlugin()] },
  source: { html: after, extra: [CodePlugin()] },
};

export default function Scene({ params }: { params: URLSearchParams }) {
  const { html, extra } = variants[(params.get('variant') ?? 'track') as keyof typeof variants];
  return <div style={{ padding: 24 }}><EditoraEditor defaultValue={html} plugins={[...base, ...extra]} content={{ minHeight: params.get('variant') === 'a11y' ? 430 : 200 }} /></div>;
}
