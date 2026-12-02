import * as React from "react";

/** A shell command with a copy button. Falls back to selecting the text when the clipboard is refused. */
export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = React.useState(false);
  const codeRef = React.useRef<HTMLElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      const el = codeRef.current;
      if (!el) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  };

  return (
    <div className="cmd-line">
      <span className="prompt" aria-hidden>
        $
      </span>
      <code ref={codeRef}>{command}</code>
      <button type="button" className="copy-btn" onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </button>
      <span className="visually-hidden" role="status">
        {copied ? "Command copied" : ""}
      </span>
    </div>
  );
}
