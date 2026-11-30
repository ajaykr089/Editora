import React from 'react';
import {
  CODE_FONTS,
  DEFAULTS,
  FONTS,
  NEUTRALS,
  PRESETS,
  TONES,
  applyPreset,
  brandDarkIsAuto,
  brandFor,
  checksFor,
  cssOutput,
  decodeSettings,
  encodeSettings,
  fixCheck,
  hexToRgb,
  jsonOutput,
  reactOutput,
  systemThemeOutput,
  tailwindOutput,
  tokensFor,
  type Check,
  type Core,
  type Mode,
  type Settings,
  type Tone,
} from './model';

// The theme builder runs in the browser only: @editora/ui-core and ui-react define custom elements
// at import time, which throws in the server build, so they are loaded from an effect.

// The docs site colours inline code with !important; inside a preview, code follows the theme instead.
const PREVIEW_CODE_CSS = `
html[data-theme] article :is(.tb-preview-light, .tb-preview-dark) code {
  color: inherit !important;
  background: var(--ui-color-surface) !important;
  border-color: var(--ui-color-border) !important;
}`;

type OutputTab = 'react' | 'css' | 'system' | 'tailwind' | 'json';
type PreviewMode = 'both' | Mode;

const field: React.CSSProperties = { display: 'grid', gap: 4 };
const control: React.CSSProperties = { minHeight: 32 };
const groupStyle: React.CSSProperties = { border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: 10, padding: '10px 12px 12px', margin: 0, display: 'grid', gap: 10 };
const legendStyle: React.CSSProperties = { fontWeight: 600, padding: '0 4px' };

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset style={groupStyle}>
      <legend style={legendStyle}>{title}</legend>
      {children}
    </fieldset>
  );
}

function ColorField({ id, label, value, onChange, onReset }: { id: string; label: string; value: string; onChange: (v: string) => void; onReset?: () => void }) {
  return (
    <div style={field}>
      <label htmlFor={id}>{label}</label>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input id={id} type="color" value={hexToRgb(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} style={{ width: 40, height: 32 }} />
        <input aria-label={`${label} as hex`} value={value} onChange={(e) => onChange(e.target.value)} style={{ ...control, width: 96, fontFamily: 'monospace' }} />
        {onReset ? <button type="button" onClick={onReset} style={control}>Reset</button> : null}
      </div>
    </div>
  );
}

function Select<T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div style={field}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} style={control}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </div>
  );
}

function CheckRow({ check, onFix }: { check: Check; onFix?: () => void }) {
  if (check.ratio == null) return null;
  const pass = check.ratio >= check.min;
  return (
    <li style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', minHeight: 30 }}>
      <span>
        <span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, marginRight: 6, verticalAlign: 'middle', background: check.bg, boxShadow: `inset 0 0 0 4px ${check.fg}` }} />
        {check.label}: <strong>{check.ratio.toFixed(2)}:1</strong>{' '}
        <span style={{ color: pass ? 'var(--ifm-color-success-contrast-foreground)' : 'var(--ifm-color-danger-contrast-foreground)' }}>
          {pass ? `passes (${check.min}:1)` : `below ${check.min}:1`}
        </span>
      </span>
      {!pass && onFix ? <button type="button" onClick={onFix} style={control}>Fix</button> : null}
    </li>
  );
}

function Preview({ ui, mode, tokens, settings }: { ui: any; mode: Mode; tokens: any; settings: Settings }) {
  const c = tokens.colors;
  const cls = `tb-preview-${mode}`;
  return (
    <section
      className={cls}
      aria-label={`${mode === 'light' ? 'Light' : 'Dark'} preview`}
      style={{ background: c.background, color: c.text, fontFamily: FONTS[settings.font], padding: 16, borderRadius: 12, border: '1px solid var(--ifm-color-emphasis-300)', display: 'grid', gap: 14, colorScheme: mode, minWidth: 0 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <ui.Heading level={2} size="lg">{mode === 'light' ? 'Light' : 'Dark'}</ui.Heading>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <ui.Badge tone="brand">New</ui.Badge>
          <ui.Badge tone="success">Paid</ui.Badge>
          <ui.Badge tone="warning">Pending</ui.Badge>
          <ui.Badge tone="danger">Failed</ui.Badge>
        </div>
      </div>
      <ui.Card>
        <ui.Card.Header>
          <ui.Heading level={3} size="md">Invite your team</ui.Heading>
          <ui.Text variant="muted">Members can edit documents and comment.</ui.Text>
        </ui.Card.Header>
        <div style={{ display: 'grid', gap: 10 }}>
          <ui.Input label="Email" value="ada@" error="Enter a complete email address" />
          <ui.Input label="Team name" placeholder="Design" />
          <ui.Checkbox checked>Send a welcome email</ui.Checkbox>
          <ui.Switch label="Admin access" />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <ui.Button>Send invite</ui.Button>
            <ui.Button variant="secondary">Copy link</ui.Button>
            <ui.Button variant="ghost">Cancel</ui.Button>
            <ui.Button variant="danger">Remove</ui.Button>
          </div>
        </div>
      </ui.Card>
      <ui.Tabs>
        <ui.Tabs.Tab value="activity">Activity</ui.Tabs.Tab>
        <ui.Tabs.Tab value="billing">Billing</ui.Tabs.Tab>
        <ui.Tabs.Panel value="activity">
          <ui.Table striped hover>
            <table style={{ minWidth: 0 }}>
              <thead><tr><th>Name</th><th>Role</th><th>Status</th></tr></thead>
              <tbody>
                <tr><td>Ava Johnson</td><td>Designer</td><td>Active</td></tr>
                <tr><td>Noah Smith</td><td>Engineer</td><td>Invited</td></tr>
              </tbody>
            </table>
          </ui.Table>
        </ui.Tabs.Panel>
        <ui.Tabs.Panel value="billing"><ui.Text>Your plan renews on 1 March.</ui.Text></ui.Tabs.Panel>
      </ui.Tabs>
      <div style={{ display: 'grid', gap: 8 }}>
        <ui.Alert tone="success" variant="soft" title="Saved" description="Your changes are live." />
        <ui.Alert tone="warning" variant="soft" title="Storage almost full" description="You have used 92% of your space." />
        <ui.Alert tone="danger" variant="soft" title="Payment failed" description="Update your card to keep your plan." />
      </div>
      <ui.Chart type="bar" title="Signups" data={[{ label: 'Mon', value: 12 }, { label: 'Tue', value: 18 }, { label: 'Wed', value: 9 }, { label: 'Thu', value: 22 }, { label: 'Fri', value: 15 }]} />
      <div style={{ background: 'var(--ui-color-surface-alt)', border: '1px solid var(--ui-color-border)', borderRadius: 'var(--ui-radius)', boxShadow: 'var(--ui-shadow-md)', padding: 12, fontFamily: 'var(--ui-font-family-heading)' }}>
        <strong>Your own markup</strong>
        <p style={{ margin: '4px 0 0', color: 'var(--ui-color-muted)', fontFamily: 'var(--ui-font-family)' }}>
          Reads the same tokens: <code style={{ fontFamily: 'var(--ui-font-family-code)' }}>var(--ui-color-surface-alt)</code>
        </p>
      </div>
    </section>
  );
}

export default function ThemeBuilder(): JSX.Element {
  const [core, setCore] = React.useState<Core | null>(null);
  const [ui, setUi] = React.useState<any>(null);
  const [s, setS] = React.useState<Settings>(DEFAULTS);
  const [preview, setPreview] = React.useState<PreviewMode>('both');
  const [tab, setTab] = React.useState<OutputTab>('react');
  const onTabKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const ids: OutputTab[] = ['react', 'css', 'system', 'tailwind', 'json'];
    const i = ids.indexOf(tab);
    const next = e.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : e.key === 'ArrowLeft' ? ids[(i + ids.length - 1) % ids.length] : e.key === 'Home' ? ids[0] : e.key === 'End' ? ids[ids.length - 1] : null;
    if (!next) return;
    e.preventDefault();
    setTab(next);
    document.getElementById(`tb-tab-${next}`)?.focus();
  };
  const [status, setStatus] = React.useState('');
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    let live = true;
    Promise.all([import('@editora/ui-core'), import('@editora/ui-react')]).then(([c, r]) => {
      if (!live) return;
      setCore({ createThemeTokens: (c as any).createThemeTokens, themeToCss: (c as any).themeToCss });
      setUi(r);
    });
    // A shared link: #theme=<settings>
    const match = /(?:^|[#&])theme=([^&]+)/.exec(window.location.hash);
    const shared = match ? decodeSettings(match[1]) : null;
    if (shared) setS(shared);
    return () => {
      live = false;
    };
  }, []);

  const tokens = React.useMemo(() => (core ? { light: tokensFor(core, s, 'light'), dark: tokensFor(core, s, 'dark') } : null), [core, s]);
  const previewCss = React.useMemo(
    () => (core && tokens ? core.themeToCss(tokens.light, '.tb-preview-light') + core.themeToCss(tokens.dark, '.tb-preview-dark') + PREVIEW_CODE_CSS : ''),
    [core, tokens],
  );
  const checks = React.useMemo(() => (tokens ? [...checksFor(tokens.light, 'light'), ...checksFor(tokens.dark, 'dark')] : []), [tokens]);
  const failing = checks.filter((c) => c.ratio != null && c.ratio < c.min).length;
  const output = React.useMemo(() => {
    if (!core) return '';
    if (tab === 'react') return reactOutput(core, s);
    if (tab === 'css') return cssOutput(core, s);
    if (tab === 'system') return systemThemeOutput(core, s);
    if (tab === 'tailwind') return tailwindOutput();
    return jsonOutput(s);
  }, [core, s, tab]);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const setTone = (tone: Tone, value: string | null) =>
    setS((prev) => {
      const next = { light: { ...prev.status.light }, dark: { ...prev.status.dark } };
      for (const mode of ['light', 'dark'] as Mode[]) {
        if (value) next[mode][tone] = value;
        else delete next[mode][tone];
      }
      return { ...prev, status: next };
    });
  const say = (message: string) => {
    setStatus(message);
    window.setTimeout(() => setStatus(''), 2500);
  };
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(`${what} copied`);
    } catch {
      say(`Could not copy ${what.toLowerCase()}`);
    }
  };
  const shareLink = () => {
    const url = `${window.location.origin}${window.location.pathname}#theme=${encodeSettings(s)}`;
    window.history.replaceState(null, '', url);
    copy(url, 'Link');
  };
  const download = (text: string, name: string, type: string) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const next = decodeSettings(await file.text());
    if (next) {
      setS(next);
      say('Theme imported');
    } else say('That file is not a theme exported here');
  };

  const statusValue = (tone: Tone) => s.status.light[tone] || (tokens ? tokens.light.colors[tone] : '') || '';

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <style>{previewCss}</style>

      <section aria-label="Presets">
        <strong>Start from a preset</strong>
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', marginTop: 8 }}>
          {PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => setS(applyPreset(preset.settings))}
              style={{ textAlign: 'start', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--ifm-color-emphasis-300)', background: 'var(--ifm-background-surface-color)', cursor: 'pointer', minHeight: 56 }}
            >
              <strong>{preset.name}</strong>
              <span style={{ display: 'block', fontSize: 13, color: 'var(--ifm-color-emphasis-700)' }}>{preset.description}</span>
            </button>
          ))}
        </div>
      </section>

      <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start' }}>
        <form aria-label="Theme settings" onSubmit={(e) => e.preventDefault()} style={{ display: 'grid', gap: 12 }}>
          <Group title="Brand">
            <Select id="tb-accent" label="Accent" value={s.accent} onChange={(v) => set('accent', v)}
              options={[['blue', 'Blue'], ['green', 'Green'], ['amber', 'Amber'], ['red', 'Red'], ['gray', 'Gray'], ['custom', 'Your brand colour']]} />
            {s.accent === 'custom' ? (
              <>
                <ColorField id="tb-brand" label="Brand colour" value={s.brand} onChange={(v) => set('brand', v)} />
                <ColorField
                  id="tb-brand-dark"
                  label={s.brandDark ? 'In dark mode' : brandDarkIsAuto(s) ? 'In dark mode (lightened to show on dark)' : 'In dark mode (same as light)'}
                  value={s.brandDark || brandFor(s, 'dark') || s.brand}
                  onChange={(v) => set('brandDark', v)}
                  onReset={s.brandDark ? () => set('brandDark', null) : undefined}
                />
              </>
            ) : null}
          </Group>

          <Group title="Neutrals">
            <Select id="tb-neutral" label="Background, text and borders" value={s.neutral} onChange={(v) => set('neutral', v)}
              options={[['default', 'Editora gray'], ...(Object.entries(NEUTRALS).map(([k, n]) => [k, n.label]) as Array<[any, string]>)]} />
          </Group>

          <Group title="Status colours">
            {TONES.map((tone) => (
              <ColorField
                key={tone}
                id={`tb-${tone}`}
                label={`${tone[0].toUpperCase()}${tone.slice(1)}${s.status.light[tone] ? '' : ' (theme default)'}`}
                value={statusValue(tone)}
                onChange={(v) => setTone(tone, v)}
                onReset={s.status.light[tone] || s.status.dark[tone] ? () => setTone(tone, null) : undefined}
              />
            ))}
          </Group>

          <Group title="Shape">
            <div style={field}>
              <label htmlFor="tb-radius">Corner radius: {s.radius}px</label>
              <input id="tb-radius" type="range" min={0} max={24} value={s.radius} onChange={(e) => set('radius', Number(e.target.value))} />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Radius presets">
                {([['Square', 0], ['Subtle', 4], ['Default', 8], ['Rounded', 14], ['Pill', 24]] as Array<[string, number]>).map(([name, value]) => (
                  <button key={name} type="button" aria-pressed={s.radius === value} onClick={() => set('radius', value)} style={control}>{name}</button>
                ))}
              </div>
            </div>
            <Select id="tb-shadow" label="Shadows" value={s.shadow} onChange={(v) => set('shadow', v)}
              options={[['none', 'None'], ['flat', 'Flat (outline only)'], ['soft', 'Soft'], ['default', 'Default'], ['strong', 'Strong']]} />
          </Group>

          <Group title="Type">
            <Select id="tb-font" label="Body font" value={s.font} onChange={(v) => set('font', v)} options={Object.keys(FONTS).map((k) => [k, k] as [string, string])} />
            <Select id="tb-heading-font" label="Heading font" value={s.headingFont} onChange={(v) => set('headingFont', v)} options={Object.keys(FONTS).map((k) => [k, k] as [string, string])} />
            <Select id="tb-code-font" label="Code font" value={s.codeFont} onChange={(v) => set('codeFont', v)} options={Object.keys(CODE_FONTS).map((k) => [k, k] as [string, string])} />
            <Select id="tb-size" label="Text size" value={s.fontSize} onChange={(v) => set('fontSize', v)} options={[['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]} />
            <Select id="tb-line" label="Line height" value={s.lineHeight} onChange={(v) => set('lineHeight', v)} options={[['tight', 'Tight'], ['normal', 'Normal'], ['relaxed', 'Relaxed']]} />
          </Group>

          <Group title="Density">
            <Select id="tb-density" label="Control size and spacing" value={s.density} onChange={(v) => set('density', v)} options={[['compact', 'Compact'], ['default', 'Default'], ['comfortable', 'Comfortable']]} />
          </Group>

          <Group title="Save and share">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={shareLink} style={control}>Copy link to this theme</button>
              <button type="button" onClick={() => download(jsonOutput(s), 'editora-theme.json', 'application/json')} style={control}>Export JSON</button>
              <button type="button" onClick={() => fileRef.current?.click()} style={control}>Import JSON</button>
              <button type="button" onClick={() => core && download(cssOutput(core, s), 'editora-theme.css', 'text/css')} style={control}>Download CSS</button>
              <button type="button" onClick={() => setS(DEFAULTS)} style={control}>Reset</button>
            </div>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Theme JSON file" onChange={(e) => importFile(e.target.files?.[0])} />
          </Group>
          <p role="status" aria-live="polite" style={{ margin: 0, minHeight: 20 }}>{status}</p>
        </form>

        <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
          <div role="radiogroup" aria-label="Preview" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {(['both', 'light', 'dark'] as PreviewMode[]).map((mode) => (
              <label key={mode} style={{ display: 'flex', gap: 6, alignItems: 'center', minHeight: 28 }}>
                <input type="radio" name="tb-preview" checked={preview === mode} onChange={() => setPreview(mode)} />
                {mode === 'both' ? 'Light and dark' : mode === 'light' ? 'Light' : 'Dark'}
              </label>
            ))}
          </div>
          {ui && tokens ? (
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: preview === 'both' ? 'repeat(auto-fit, minmax(300px, 1fr))' : '1fr' }}>
              {(preview === 'both' ? (['light', 'dark'] as Mode[]) : [preview]).map((mode) => (
                <Preview key={mode} ui={ui} mode={mode} tokens={tokens[mode]} settings={s} />
              ))}
            </div>
          ) : (
            <p>Loading the components…</p>
          )}

          {tokens ? (
            <section aria-label="Contrast">
              <strong>Contrast</strong>{' '}
              <span>{failing ? `${failing} below WCAG AA` : 'everything passes WCAG AA'}</span>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ifm-color-emphasis-700)' }}>
                Text needs 4.5:1; focus rings and selected states 3:1. Status text (warnings, errors) uses tones the theme derives to read on any surface, so the status checks test each fill with the text drawn on it.
              </p>
              {(['light', 'dark'] as Mode[]).map((mode) => (
                <div key={mode}>
                  <div style={{ marginTop: 8, fontWeight: 600 }}>{mode === 'light' ? 'Light' : 'Dark'}</div>
                  <ul style={{ margin: '4px 0 0', paddingInlineStart: 0, listStyle: 'none' }}>
                    {checks.filter((check) => check.mode === mode).map((check) => (
                      <CheckRow
                        key={check.id}
                        check={check}
                        onFix={check.fix ? () => {
                          const next = fixCheck(s, tokens, check);
                          if (next) {
                            setS(next);
                            say(`Adjusted for ${check.label.toLowerCase()} in ${mode} mode`);
                          } else say('No simple fix for that one: try another colour');
                        } : undefined}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      </div>

      <section aria-label="Use the theme" style={{ display: 'grid', gap: 8 }}>
        <div role="tablist" aria-label="Output" onKeyDown={onTabKey} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([['react', 'React'], ['css', 'CSS (light + dark)'], ['system', 'applySystemTheme'], ['tailwind', 'Tailwind'], ['json', 'JSON']] as Array<[OutputTab, string]>).map(([id, label]) => (
            <button key={id} type="button" role="tab" id={`tb-tab-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} aria-controls="tb-output" onClick={() => setTab(id)} style={{ ...control, fontWeight: tab === id ? 700 : 400, borderBottom: tab === id ? '2px solid var(--ifm-color-primary)' : '2px solid transparent' }}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => copy(output, 'Code')} style={{ ...control, justifySelf: 'start' }}>Copy code</button>
        <pre id="tb-output" role="tabpanel" aria-labelledby={`tb-tab-${tab}`} tabIndex={0} style={{ margin: 0, maxHeight: 360, overflow: 'auto' }}>
          <code>{output || 'Loading…'}</code>
        </pre>
      </section>
    </div>
  );
}
