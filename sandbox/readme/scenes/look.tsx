import { useEffect, useRef } from 'react';
import { ThemeProvider } from '@editora/ui-react';
import { baselineDarkTokens, defaultTokens } from '@editora/ui-core';

const heading = (text: string) => `<h3>${text}</h3>`;
const markup = `
${heading('Buttons')}<div class="row"><ui-button>Primary</ui-button><ui-button variant="secondary">Secondary</ui-button><ui-button variant="ghost">Ghost</ui-button><ui-button variant="danger">Danger</ui-button><ui-button variant="success">Success</ui-button><ui-button variant="outline">Outline</ui-button><ui-button disabled>Disabled</ui-button></div>
<div class="columns"><div>
${heading('Fields')}<ui-field label="Email" description="We never share it"><ui-input placeholder="you@example.com"></ui-input></ui-field>
<ui-field label="Plan"><ui-select value="team"><option value="team">Team</option><option value="business">Business</option></ui-select></ui-field>
<ui-field label="Notes"><ui-textarea placeholder="Anything we should know?" rows="3"></ui-textarea></ui-field>
</div><div>
${heading('Toggles')}<ui-checkbox>Unchecked</ui-checkbox><ui-checkbox checked>Checked</ui-checkbox><ui-switch>Off</ui-switch><ui-switch checked>On</ui-switch><ui-slider value="60"></ui-slider>
${heading('Badges')}<div class="row"><ui-badge tone="success">Success</ui-badge><ui-badge tone="danger">Danger</ui-badge><ui-badge tone="warning">Warning</ui-badge><ui-badge tone="info">Info</ui-badge></div>
</div></div>
${heading('Tabs')}<ui-tabs selected="0"><div slot="tab" data-value="0">Account</div><div slot="tab" data-value="1">Security</div><div slot="tab" data-value="2">Billing</div><div slot="panel">Your name and email address.</div><div slot="panel"></div><div slot="panel"></div></ui-tabs>
${heading('Card')}<ui-card><span slot="header">Monthly report</span>Ready to send to 24 people.<ui-button slot="footer" size="sm">Send</ui-button></ui-card>`;

export default function Scene({ params }: { params: URLSearchParams }) {
  const dark = params.get('theme') === 'dark';
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current!.innerHTML = markup; }, []);
  return (
    <ThemeProvider tokens={dark ? baselineDarkTokens : defaultTokens}>
      <style>{`.scene{width:640px;box-sizing:border-box;padding:24px;background:var(--ui-color-background);color:var(--ui-color-text)}.scene h3{margin:20px 0 10px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--ui-color-text-secondary)}.scene>h3:first-child{margin-top:0}.row{display:flex;gap:8px;flex-wrap:wrap}.columns{display:grid;grid-template-columns:1.2fr 1fr;gap:32px}.columns>div{display:grid;gap:14px;align-content:start}`}</style>
      <div className="scene" ref={box} />
    </ThemeProvider>
  );
}
