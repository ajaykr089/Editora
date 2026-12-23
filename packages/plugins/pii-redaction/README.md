# @editora/pii-redaction

[![Version](https://img.shields.io/npm/v/@editora/pii-redaction)](https://www.npmjs.com/package/@editora/pii-redaction)
[![License](https://img.shields.io/npm/l/@editora/pii-redaction)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/pii-redaction)](https://bundlephobia.com/package/@editora/pii-redaction)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


`@editora/pii-redaction` finds personal data and secrets that follow a pattern, such as email addresses and card numbers, and redacts them. It cannot find names or addresses; see [what it can and cannot find](#what-it-can-and-cannot-find).

## Features

- Native framework-agnostic plugin (no framework dependency)
- Works in React (Vite/CRA) and Web Components without modification
- Built-in detectors: email, phone, US Social Security number, credit card, IBAN, IPv4, API key, JWT
- Realtime debounced scanning for performance-sensitive typing
- Redact one finding or redact all findings in one command
- Panel beside the text (a labelled `complementary` region), usable from the keyboard; it announces the result
- Light/dark theme support
- Multi-instance safe state (findings, options, panel, timers)

## Install

```bash
npm install @editora/pii-redaction
```

## Basic Usage (React)

```tsx
import { EditoraEditor } from '@editora/react';
import { HistoryPlugin, PIIRedactionPlugin } from '@editora/plugins';

const plugins = [
  HistoryPlugin(),
  PIIRedactionPlugin({
    enableRealtime: true,
    redactionMode: 'token',
    redactionToken: 'REDACTED',
    maxFindings: 120,
  }),
];

export default function App() {
  return <EditoraEditor plugins={plugins} />;
}
```

## Basic Usage (Web Component)

```html
<editora-editor id="editor"></editora-editor>
<script>
  const editor = document.getElementById('editor');
  editor.setConfig({
    plugins: 'history pii-redaction',
    toolbar: {
      items: 'undo redo | piiRedaction piiScan piiRedactAll piiRealtime',
    },
  });
</script>
```

Accepted aliases: `piiRedaction`, `pii-redaction`, `piiredaction`.

## What it can and cannot find

It looks for **patterns**. Names, street addresses, dates of birth, health details and other personal information have no pattern, so it cannot find them. A document with no findings can still hold personal data: have a person read it before it leaves your organisation.

- It reads text split by formatting, links and their addresses, image descriptions and tooltips, and code (leave code out with `skipInCodeBlocks: true`).
- Comment threads, the undo history, earlier saved versions and text inside pictures are not searched.
- Redacting replaces the value in the document. Undo brings it back until the page is closed, and copies saved before still have it.

## Practical Scenario

### Scenario: Cleaning a customer incident memo before it is sent

A content team prepares an external incident memo. The draft accidentally includes:

- direct customer email addresses
- internal support phone numbers
- a pasted API key from a debugging note

The team wants these out before a person gives the memo its final read.

### Suggested flow

1. Open panel: `Ctrl/Cmd + Alt + Shift + I`.
2. Run scan: `Ctrl/Cmd + Alt + Shift + U`.
3. Review findings list (type, severity, detected value, masked preview).
4. Use `Locate` to confirm context.
5. Redact single sensitive values where needed.
6. Run `Redact All` to clear remaining findings.
7. Run the scan again, then have a person read the memo: no findings does not mean no personal data.

### Why this is useful

- Catches the values with a pattern that a reader skims past.
- Redacts them where they are, without another tool.

## Step-by-Step Test Scenario (Manual QA)

Use this exact flow to validate behavior quickly in Storybook or your app.

### 1) Seed test content

Paste the content below into an editor instance:

```html
<h2>Incident Draft</h2>
<p>Owner email: incident.owner@acme.com</p>
<p>Escalation phone: +1 (415) 555-0136</p>
<p>Temporary key: sk-ABCDEF1234567890ABCDEF1234567890AB</p>
<p>Session token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.Kf7f0Xf7abcABC123zzYY77abcABC123zzYY77</p>
```

### 2) Run the first scan

1. Open panel: `Ctrl/Cmd + Alt + Shift + I`
2. Run scan: `Ctrl/Cmd + Alt + Shift + U`
3. Verify findings appear (email, phone, API key, JWT)

Expected result: findings list and severity summary are visible.

### 3) Validate per-item actions

1. Click `Locate` on one finding
2. Confirm selection jumps to matched content
3. Click `Redact` on that finding

Expected result: one finding is removed/updated, editor content changes, redaction event is emitted.

### 4) Validate redact-all

1. Press `Ctrl/Cmd + Alt + Shift + M`
2. Run scan again

Expected result: zero findings after full redaction.

### 5) Validate realtime toggle

1. Toggle realtime off: `Ctrl/Cmd + Alt + Shift + Y`
2. Type a new email like `qa.user@acme.com`
3. Confirm panel does not auto-refresh immediately
4. Toggle realtime on and type another sensitive value

Expected result: detection resumes only when realtime is on.

### 6) Validate readonly behavior

1. Put editor in readonly mode
2. Attempt `Redact` and `Redact All`

Expected result: redaction actions are blocked and readonly message is shown.

### 7) Validate multi-instance isolation

1. Open two editors (A and B), each with different sensitive content
2. Run scan in A only
3. Redact in A only

Expected result: A state/buttons/findings change; B remains unchanged.

## Toolbar Commands

- `togglePIIRedactionPanel` -> open/close PII panel
- `runPIIScan` -> run immediate scan and refresh findings
- `redactAllPII` -> redact all currently detectable findings
- `redactPIIFinding` -> redact one finding by id
- `togglePIIRealtime` -> enable/disable realtime scanning
- `getPIIRedactionFindings` -> emit `editora:pii-findings`, cache findings on `editor.__piiRedactionFindings`, optional callback
- `setPIIRedactionOptions` -> update detector/options at runtime

## Keyboard Shortcuts

- `Ctrl/Cmd + Alt + Shift + I` -> open/close PII panel
- `Ctrl/Cmd + Alt + Shift + U` -> run PII scan
- `Ctrl/Cmd + Alt + Shift + M` -> redact all findings
- `Ctrl/Cmd + Alt + Shift + Y` -> toggle realtime scan
- `Esc` -> close panel

## Advanced Usage

### Restrict detectors and severity tuning

```ts
PIIRedactionPlugin({
  detectors: {
    email: { enabled: true, severity: 'medium' },
    'api-key': { enabled: true, severity: 'high' },
    jwt: { enabled: true, severity: 'high' },
    ipv4: false, // disable low-risk detector for this doc type
  },
});
```

### Multi-instance React usage (isolated command execution)

```tsx
import { useRef } from 'react';
import { EditoraEditor } from '@editora/react';
import { HistoryPlugin, PIIRedactionPlugin } from '@editora/plugins';

export default function DualEditors() {
  const editorA = useRef<any>(null);
  const editorB = useRef<any>(null);

  return (
    <>
      <EditoraEditor
        plugins={[HistoryPlugin(), PIIRedactionPlugin({ enableRealtime: true })]}
        onInit={(api) => (editorA.current = api)}
      />
      <EditoraEditor
        plugins={[HistoryPlugin(), PIIRedactionPlugin({ enableRealtime: false, redactionMode: 'mask' })]}
        onInit={(api) => (editorB.current = api)}
      />

      <button onClick={() => editorA.current?.execCommand('runPIIScan')}>Scan A</button>
      <button onClick={() => editorB.current?.execCommand('runPIIScan')}>Scan B</button>
    </>
  );
}
```

### Runtime option update

```ts
(window as any).executeEditorCommand?.('setPIIRedactionOptions', {
  enableRealtime: false,
  redactionMode: 'mask',
  maxFindings: 200,
});

(window as any).executeEditorCommand?.('runPIIScan');
```

### Release gate before export/share

```ts
const exec = (window as any).executeEditorCommand;

exec?.('runPIIScan');
exec?.('getPIIRedactionFindings', (findings, stats) => {
  if (stats.total > 0) {
    throw new Error(`Blocked export: ${stats.total} PII findings still present.`);
  }

  // safeExportDocument();
});
```

### Profile switching by document phase

```ts
const exec = (window as any).executeEditorCommand;

// Authoring profile
exec?.('setPIIRedactionOptions', {
  enableRealtime: true,
  redactionMode: 'mask',
  detectors: { ipv4: false },
});

// Pre-release profile
exec?.('setPIIRedactionOptions', {
  enableRealtime: false,
  redactionMode: 'token',
  maxFindings: 300,
  detectors: { ipv4: true, jwt: true, 'api-key': true },
});

exec?.('runPIIScan');
```

### Read findings programmatically

```ts
const exec = (window as any).executeEditorCommand;

exec?.('getPIIRedactionFindings', (findings, stats) => {
  console.log('findings', findings);
  console.log('stats', stats);
});

document.addEventListener('editora:pii-findings', (event) => {
  const detail = (event as CustomEvent).detail;
  console.log('event findings', detail?.findings || []);
});
```

## Edge Cases Covered

- Multi-instance isolation for findings/options/panels/timers
- Debounced realtime scans for large docs
- Snapshot dedupe avoids redundant full rescans
- Credit-card detector uses Luhn validation to reduce false positives
- Mask mode output remains re-scan safe (idempotent redaction behavior)
- Redaction actions are blocked in readonly mode and announced in panel
- Detached editors are cleaned up deterministically (panel/timers/listeners state)
- Panel + listeners are detached cleanly when plugin is destroyed
