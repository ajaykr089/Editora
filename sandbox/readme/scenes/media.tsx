import { EditoraEditor } from '@editora/react';
import { BoldPlugin, HeadingPlugin, HistoryPlugin, ItalicPlugin, LinkPlugin, ListPlugin } from '@editora/plugins/lite';
import { MediaManagerPlugin, type MediaItem } from '@editora/media-manager';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

// Drawn here, so the pictures need no network and no licence.
const landscape = ([sky, haze, far, near, sun]: string[]) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1600" viewBox="0 0 240 160"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="${haze}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h240v160H0z"/><circle cx="176" cy="46" r="20" fill="${sun}"/><path fill="${far}" d="M0 160 68 74l54 46 52-42 66 54v28z"/><path fill="${near}" d="m18 160 26-34 64 34zM100 160l46-24 60 24z" opacity=".55"/></svg>`)}`;
const palettes = {
  blue: ['#7aa8ff', '#e6efff', '#3b6bd6', '#24479b', '#ffe48a'], orange: ['#ffc98a', '#fff1df', '#e8803f', '#9c4f22', '#fff0c4'], indigo: ['#a9b8ff', '#eceffe', '#5668d3', '#36439b', '#e6eaff'],
  green: ['#8fdcb0', '#e8f9ef', '#2ea573', '#1c6d4c', '#ffffff'], violet: ['#d3b6ff', '#f6efff', '#8456d1', '#583794', '#ffe3f1'], red: ['#ffb0c0', '#ffeef1', '#d94c72', '#96304c', '#fff0a3'],
  teal: ['#a4e4ee', '#ecfafc', '#2c92ab', '#1c6073', '#fff2cf'], amber: ['#ffe08f', '#fff8e3', '#d99a1f', '#8f6412', '#ffffff'],
};
const picture = (id: string, name: string, colours: keyof typeof palettes, size: number, alt?: string): MediaItem => ({ id, name, type: 'image', src: landscape(palettes[colours]), mime: 'image/jpeg', size: size * 1024, width: 2400, height: 1600, createdAt: Date.now() - Number(id) * 60_000, metadata: {}, alt });
const items: MediaItem[] = [
  picture('1', 'hero-launch.jpg', 'blue', 840, 'Team at the launch event'), picture('2', 'harbor-sunrise.jpg', 'orange', 780),
  { ...picture('3', 'walkthrough.mp4', 'indigo', 12_698), type: 'video', mime: 'video/mp4', thumbnailUrl: landscape(palettes.indigo), duration: 42 },
  picture('4', 'forest-trail.jpg', 'green', 721), picture('5', 'lavender-field.jpg', 'violet', 661), picture('6', 'rooftop-night.jpg', 'red', 602),
  { id: '7', name: 'interview.mp3', type: 'audio', src: 'data:audio/mpeg;base64,', mime: 'audio/mpeg', size: 3_250_586, duration: 187, createdAt: 0, metadata: {} },
  picture('8', 'glacier-lake.jpg', 'teal', 542), picture('9', 'dunes.jpg', 'amber', 498), picture('10', 'studio-wall.jpg', 'indigo', 455), picture('11', 'garden.jpg', 'green', 430),
];

const plugins = [
  HistoryPlugin(), HeadingPlugin(), BoldPlugin(), ItalicPlugin(), ListPlugin(), LinkPlugin(),
  MediaManagerPlugin({
    generateAltText: async () => 'A mountain range under a clear sky',
    provider: {
      name: 'Library',
      list: async (query = {}) => {
        const shown = items.filter((item) => (!query.type || item.type === query.type) && item.name.includes(query.search ?? ''));
        return { items: shown, total: shown.length };
      },
      update: async () => {},
      // Stops at 64%: the picture shows an upload on its way.
      upload: (file, { onProgress }) => { onProgress?.({ loaded: file.size * 0.64, total: file.size, fraction: 0.64 }); return new Promise(() => {}); },
    },
  }),
];

const html = `<h2>Launch day</h2><p>The whole team gathered on the terrace for the announcement. Here are a few moments from the morning.</p>
<figure style="display: table; margin-left: auto; margin-right: auto"><img src="${landscape(palettes.blue)}" alt="Team at the launch event" width="520"><figcaption>The team on the terrace, 9:40 am</figcaption></figure>
<p>Photos are described for screen readers and captioned for everyone else.</p>`;

export default function Scene({ params }: { params: URLSearchParams }) {
  return (
    <div data-theme={params.get('theme') === 'dark' ? 'dark' : undefined} style={{ padding: 24 }}>
      <EditoraEditor defaultValue={params.has('figure') ? html : '<h2>Launch day</h2><p>The whole team gathered on the terrace.</p>'} plugins={plugins} content={{ minHeight: 420 }} />
    </div>
  );
}
