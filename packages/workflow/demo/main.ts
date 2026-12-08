import { editorialStepTypes, type EditoraWorkflowElement } from '../src';
import { editorGraph, run, runGraph } from './data';

const params = new URLSearchParams(location.search);
const view = params.get('view') === 'run' ? 'run' : 'editor';
const theme = (params.get('theme') ?? (view === 'run' ? 'dark' : 'light')) as 'light' | 'dark';
const app = document.getElementById('app')!;
const frame = document.createElement('div');
frame.className = 'frame';
app.append(frame);

if (view === 'run' && theme === 'dark') {
  const rail = document.createElement('nav');
  rail.className = 'rail';
  rail.setAttribute('aria-label', 'Studio');
  const svg = (inner: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
  rail.innerHTML = [
    `<span class="logo">${svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>')}</span>`,
    `<a href="#" aria-label="Workflows">${svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>')}</a>`,
    `<a href="#" aria-label="Runs" class="on" aria-current="page">${svg('<path d="M7 4v16l13-8z"/>')}</a>`,
    `<a href="#" aria-label="Schedules">${svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')}</a>`,
    `<a href="#" aria-label="Settings">${svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>')}</a>`,
  ].join('');
  frame.append(rail);
}

const el = document.createElement('editora-workflow') as EditoraWorkflowElement;
el.stepTypes = editorialStepTypes;
el.header = { breadcrumb: [{ label: 'Workflows', href: '#' }], title: 'Publish article', status: 'Draft · saved 2 min ago' };
el.setAttribute('theme', theme);
if (theme === 'dark') el.classList.add('dark');
if (view === 'run') {
  el.value = runGraph;
  el.run = run;
  el.setAttribute('mode', 'run');
} else {
  el.value = editorGraph;
}
el.addEventListener('change', (e) => console.log('change', (e as CustomEvent).detail.change));
el.addEventListener('action', (e) => console.log('action', (e as CustomEvent).detail));
frame.append(el);
if (view === 'editor') el.builder?.select('review');
(window as unknown as { wf: EditoraWorkflowElement }).wf = el;
if (params.has('clean')) document.querySelector<HTMLElement>('.switch')?.remove();
