// block: An email composer: recipients, subject and preheader, the editor, and a preview of the email-safe HTML with its warnings.
import * as React from 'react';
import { Alert, Box, Button, Flex, Input, Text } from '@editora/ui-react';
import { EditoraEditor } from '@editora/react';
import { BoldPlugin, HeadingPlugin, HistoryPlugin, ItalicPlugin, LinkPlugin, ListPlugin, UnderlinePlugin } from '@editora/plugins/lite';
import { toEmailHtml } from '@editora/email-html';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

// Only what email clients show well: no tables of your own, colours or fonts (the email theme sets those).
const PLUGINS = [HistoryPlugin(), HeadingPlugin(), BoldPlugin(), ItalicPlugin(), UnderlinePlugin(), ListPlugin(), LinkPlugin()];
const TOOLBAR = { items: 'undo redo | heading | bold italic underline | bullist numlist | link' };

export type OutgoingEmail = {
  to: string[];
  subject: string;
  /** Email-safe HTML, for the text/html part. */
  html: string;
  /** The plain-text version, for the text/plain part. */
  text: string;
};

export type EmailComposerBlockProps = {
  /** Send it with your email service. Throw (or reject) with a message to show it. */
  onSend?: (email: OutgoingEmail) => void | Promise<void>;
  defaultTo?: string;
  defaultSubject?: string;
  defaultBody?: string;
};

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const splitAddresses = (text: string) => text.split(/[,;\s]+/).map((part) => part.trim()).filter(Boolean);

/** Write an email, see it as recipients will, then send the HTML and text parts. */
export function EmailComposerBlock({ onSend, defaultTo = '', defaultSubject = '', defaultBody = '<p>Hi {{ first_name }},</p><p></p>' }: EmailComposerBlockProps) {
  const [to, setTo] = React.useState(defaultTo);
  const [subject, setSubject] = React.useState(defaultSubject);
  const [preheader, setPreheader] = React.useState('');
  const [body, setBody] = React.useState(defaultBody);
  const [preview, setPreview] = React.useState(false);
  const [errors, setErrors] = React.useState<{ to?: string; subject?: string }>({});
  const [result, setResult] = React.useState<{ tone: 'success' | 'danger'; text: string }>();
  const [sending, setSending] = React.useState(false);

  // The conversion is quick, but only worth doing when the preview is open or the email is sent.
  const email = React.useMemo(() => (preview ? toEmailHtml(body, { title: subject, preheader }) : null), [preview, body, subject, preheader]);

  const send = async () => {
    const addresses = splitAddresses(to);
    const wrong = addresses.filter((address) => !EMAIL.test(address));
    const found = {
      to: addresses.length === 0 ? 'Add at least one recipient.' : wrong.length ? `Not an email address: ${wrong.join(', ')}` : undefined,
      subject: subject.trim() ? undefined : 'Add a subject.',
    };
    setErrors(found);
    setResult(undefined);
    if (found.to || found.subject) return;
    const { html, text } = toEmailHtml(body, { title: subject, preheader });
    setSending(true);
    try {
      await onSend?.({ to: addresses, subject: subject.trim(), html, text });
      setResult({ tone: 'success', text: `Sent to ${addresses.length === 1 ? addresses[0] : `${addresses.length} recipients`}.` });
    } catch (error) {
      setResult({ tone: 'danger', text: error instanceof Error ? error.message : 'The email was not sent.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <Box style={{ display: 'grid', gap: 16, maxWidth: 760, margin: '0 auto', padding: 24 }}>
      <Input label="To" inputMode="email" placeholder="ada@example.com, grace@example.com" value={to} onInput={(value) => { setTo(value); setErrors((current) => ({ ...current, to: undefined })); }} error={errors.to ?? ''} autoComplete="off" />
      <Input label="Subject" value={subject} onInput={(value) => { setSubject(value); setErrors((current) => ({ ...current, subject: undefined })); }} error={errors.subject ?? ''} />
      <Input label="Preview text" description="The line inboxes show after the subject." value={preheader} onInput={setPreheader} maxlength={140} />
      <Box style={{ display: 'grid', gap: 6 }}>
        <Text inline weight="medium" aria-hidden="true">Message</Text>
        <EditoraEditor defaultValue={defaultBody} onChange={setBody} plugins={PLUGINS} toolbar={TOOLBAR} ariaLabel="Message" />
        <Text variant="muted" size="sm">Merge tags such as {'{{ first_name }}'} are kept for your email service to fill in.</Text>
      </Box>

      {/* Next to the buttons, where the eye is after pressing Send. */}
      {result ? <Alert tone={result.tone} title={result.text} dismissible onClose={() => setResult(undefined)} /> : null}
      <Flex style={{ gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button variant="secondary" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview email'}</Button>
        <Button onClick={send} disabled={sending}>{sending ? 'Sending…' : 'Send'}</Button>
      </Flex>

      {email ? (
        <Box style={{ display: 'grid', gap: 12 }}>
          {email.warnings.length ? (
            <Alert tone="warning" title={`${email.warnings.length} thing${email.warnings.length === 1 ? '' : 's'} email clients will not show as written`}>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {email.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            </Alert>
          ) : null}
          {/* sandbox with no permissions: the email's own markup never runs anything in this page. */}
          <iframe
            title="Email preview"
            sandbox=""
            srcDoc={email.html}
            style={{ width: '100%', height: 480, border: '1px solid var(--ui-color-border, #ddd)', borderRadius: 8, background: '#fff' }}
          />
          <details>
            <summary>Plain-text version</summary>
            <pre style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0', font: '13px/1.5 ui-monospace, monospace' }}>{email.text}</pre>
          </details>
        </Box>
      ) : null}
    </Box>
  );
}

export default EmailComposerBlock;
