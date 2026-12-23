import {
  MarkdownEditor,
  type MarkdownEditorHandle,
} from "@editora/markdown-editor";
import "@editora/light-code-editor/light-code-editor.css";
import "@editora/plugins/styles.css";
import "@editora/themes/themes/default.css";
import * as React from "react";
import { analyse, contentsList, createSlugger } from "./analyse";
import { htmlPage, printPage, renderHtml, type Katex } from "./export-html";
import {
  ACCEPT,
  download,
  markdownFile,
  nameFromHeading,
  readTextFile,
  safeName,
} from "./files";
import { jumpToLine } from "./jump";
import { Menu } from "./Menu";
import {
  docKey,
  INDEX_KEY,
  lastOpen,
  listDocs,
  newId,
  readDoc,
  rememberOpen,
  removeDoc,
  saveDoc,
  type DocMeta,
} from "./store";
import { templates, type Template } from "./templates";

type Mode = "edit" | "split" | "preview";
type Open = {
  meta: DocMeta;
  text: string;
  /** Counts up to give each opened document a fresh editor, so undo never brings back another one's text. */
  session: number;
  mode: Mode;
};
type Notice = {
  text: string;
  error?: boolean;
  action?: { label: string; run: () => void };
};
type Saving = "saved" | "saving" | "failed" | "new";

const SAVE_DELAY = 400;
const LONG_TEXT = 20_000;
const NOTICE_MS = 8000;
const MAX_PROBLEMS = 50;

const blankMeta = (name = "", crlf = false): DocMeta => ({
  id: newId(),
  name,
  title: name || "Untitled",
  updated: Date.now(),
  ...(crlf ? { crlf } : {}),
});

const startMode = (): Mode =>
  matchMedia("(max-width: 860px)").matches ? "edit" : "split";

function firstOpen(): Open {
  const docs = listDocs();
  const last = lastOpen();
  const meta = docs.find((d) => d.id === last) ?? docs[0];
  const text = meta ? readDoc(meta.id) : null;
  const mode = startMode();
  if (meta && text !== null) return { meta, text, session: 0, mode };
  // A first visit starts with the tour. It is not stored until it is edited.
  return {
    meta: { ...blankMeta(), title: templates[0].label },
    text: templates[0].text(),
    session: 0,
    mode,
  };
}

const dateLabel = (time: number) => {
  const d = new Date(time);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
};

const hasFiles = (e: React.DragEvent) =>
  Array.from(e.dataTransfer.types).includes("Files");

const richTextLoses = (text: string) =>
  /\[\^[^\]\s]+\]/.test(text) || /\$\$|\$[^\s$][^$\n]*\$/.test(text);

export default function Workspace() {
  const [doc, setDoc] = React.useState<Open>(firstOpen);
  const [docs, setDocs] = React.useState<DocMeta[]>(listDocs);
  const [saving, setSaving] = React.useState<Saving>(() =>
    listDocs().some((d) => d.id === doc.meta.id) ? "saved" : "new",
  );
  const [notice, setNotice] = React.useState<Notice | null>(null);
  const [dropping, setDropping] = React.useState(false);
  const [katex, setKatex] = React.useState<Katex | null>(null);

  const stage = React.useRef<HTMLDivElement>(null);
  const editor = React.useRef<MarkdownEditorHandle>(null);
  const picker = React.useRef<HTMLInputElement>(null);
  const timer = React.useRef(0);
  const current = React.useRef(doc);
  current.current = doc;

  // The side panel may be a moment behind the typing; the editor may not. Reading a long document takes tens of
  // milliseconds, so that waits for a pause.
  const [settled, setSettled] = React.useState(doc.text);
  React.useEffect(() => {
    const t = window.setTimeout(
      () => setSettled(doc.text),
      doc.text.length > LONG_TEXT ? 400 : 60,
    );
    return () => window.clearTimeout(t);
  }, [doc.text]);
  const facts = React.useMemo(() => analyse(settled), [settled]);
  const autoName = nameFromHeading(facts.headings[0]?.text);
  const fileName = safeName(doc.meta.name) || autoName;

  /* Saving ------------------------------------------------------------------------------------------ */

  const save = React.useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    const { meta, text } = current.current;
    const title =
      safeName(meta.name) || analyse(text).headings[0]?.text || "Untitled";
    const next = { ...meta, title, updated: Date.now() };
    const stored = saveDoc(next, text);
    rememberOpen(next.id);
    setDocs(listDocs());
    setSaving(stored ? "saved" : "failed");
  }, []);

  const saveSoon = () => {
    setSaving("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, SAVE_DELAY);
  };

  const saveNow = React.useCallback(() => {
    if (timer.current) save();
  }, [save]);

  React.useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") saveNow();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", saveNow);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", saveNow);
      saveNow();
    };
  }, [saveNow]);

  // Leaving loses text only when the browser would not store it.
  React.useEffect(() => {
    if (saving !== "failed") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);

  // Another tab changed the documents. The same document open in both follows the last edit.
  React.useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === INDEX_KEY || e.key === null) setDocs(listDocs());
      const open = current.current;
      if (
        e.key === docKey(open.meta.id) &&
        e.newValue !== null &&
        !timer.current
      )
        setDoc({ ...open, text: e.newValue });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  /* Notices ----------------------------------------------------------------------------------------- */

  React.useEffect(() => {
    if (!notice || notice.error) return;
    const t = window.setTimeout(
      () => setNotice(null),
      notice.action ? NOTICE_MS * 2 : NOTICE_MS,
    );
    return () => window.clearTimeout(t);
  }, [notice]);

  /* Math: KaTeX loads when a document first has a dollar sign ---------------------------------------- */

  const wantsMath = settled.includes("$");
  const loadKatex = React.useCallback(async () => {
    const [mod] = await Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css"),
    ]);
    return mod.default;
  }, []);
  React.useEffect(() => {
    if (!wantsMath || katex) return;
    let live = true;
    loadKatex().then(
      (k) => live && setKatex(() => k),
      () => {
        // Offline: formulas stay as written.
      },
    );
    return () => {
      live = false;
    };
  }, [wantsMath, katex, loadKatex]);
  const renderMath = React.useMemo(
    () =>
      katex
        ? (tex: string, displayMode: boolean) =>
            katex.renderToString(tex, {
              displayMode,
              output: "html",
              throwOnError: false,
            })
        : undefined,
    [katex],
  );

  /* Documents --------------------------------------------------------------------------------------- */

  const show = (meta: DocMeta, text: string) => {
    const mode =
      (stage.current?.querySelector<HTMLElement>(".md-editor-body")?.dataset
        .mode as Mode | undefined) ?? startMode();
    const next = { meta, text, mode, session: current.current.session + 1 };
    current.current = next;
    setDoc(next);
  };

  const create = (text: string, name = "", crlf = false) => {
    saveNow();
    show(blankMeta(name, crlf), text);
    save();
  };

  const openDoc = (meta: DocMeta) => {
    if (meta.id === doc.meta.id) return;
    saveNow();
    const text = readDoc(meta.id);
    if (text === null) {
      setDocs(listDocs());
      setNotice({
        text: `${meta.title} is no longer in this browser.`,
        error: true,
      });
      return;
    }
    show(meta, text);
    rememberOpen(meta.id);
    setSaving("saved");
    setNotice(null);
  };

  const remove = (meta: DocMeta) => {
    saveNow();
    const text = readDoc(meta.id) ?? "";
    const kept = listDocs().find((d) => d.id === meta.id) ?? meta;
    removeDoc(meta.id);
    const rest = listDocs();
    setDocs(rest);
    if (meta.id === current.current.meta.id) {
      const next = rest[0];
      if (next) {
        show(next, readDoc(next.id) ?? "");
        rememberOpen(next.id);
        setSaving("saved");
      } else {
        show(blankMeta(), "");
        setSaving("new");
      }
    }
    setNotice({
      text: `Deleted ${kept.title}.`,
      action: {
        label: "Undo",
        run: () => {
          saveNow();
          saveDoc(kept, text);
          show(kept, text);
          rememberOpen(kept.id);
          setDocs(listDocs());
          setSaving("saved");
          setNotice(null);
        },
      },
    });
  };

  const openFiles = async (files: File[]) => {
    const errors: string[] = [];
    let opened = 0;
    for (const file of files) {
      try {
        const f = await readTextFile(file);
        create(f.text, f.name, f.crlf);
        opened += 1;
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
    if (errors.length) setNotice({ text: errors.join(" "), error: true });
    else if (opened)
      setNotice({
        text:
          opened === 1 ? `Opened ${files[0].name}.` : `Opened ${opened} files.`,
      });
  };

  /* Export ------------------------------------------------------------------------------------------ */

  // The name comes from the text as it is now, which the side panel may not have caught up with.
  const exportName = () => {
    const { meta, text } = current.current;
    return (
      safeName(meta.name) || nameFromHeading(analyse(text).headings[0]?.text)
    );
  };

  const downloadMarkdown = React.useCallback(() => {
    const { meta, text } = current.current;
    const name = `${exportName()}.md`;
    download(name, markdownFile(text, !!meta.crlf), "text/markdown");
    setNotice({ text: `Downloaded ${name}.` });
  }, []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() !== "s" ||
        !(e.metaKey || e.ctrlKey) ||
        e.shiftKey ||
        e.altKey
      )
        return;
      e.preventDefault();
      if (!e.repeat) downloadMarkdown();
    };
    // In the capture phase: the code editor has a save command of its own and stops the key there.
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [downloadMarkdown]);

  /** The body of the document and the whole page around it. */
  const html = (k: Katex | null) => {
    const { text } = current.current;
    const body = renderHtml(text, text.includes("$") ? k : null);
    const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
    const field = (key: string) =>
      new RegExp(`^${key}:[ \\t]*(["']?)(.+?)\\1[ \\t]*$`, "m").exec(
        front,
      )?.[2];
    const lang = field("lang") ?? "";
    return {
      body,
      page: htmlPage(
        body,
        field("title") ?? analyse(text).headings[0]?.text ?? exportName(),
        /^[a-z]{2,3}(-[a-z0-9]+)*$/i.test(lang) ? lang : "en",
      ),
    };
  };

  const withHtml = async (use: (h: ReturnType<typeof html>) => unknown) => {
    try {
      const needs = current.current.text.includes("$") && !katex;
      // Awaited only when it has to be: Safari allows a copy only while it handles the click.
      const k = needs ? await loadKatex().catch(() => null) : katex;
      await use(html(k));
    } catch {
      setNotice({
        text: "That did not work. Download the .md file instead.",
        error: true,
      });
    }
  };

  const copy = async (write: () => Promise<void>, done: string) => {
    try {
      await write();
      setNotice({ text: done });
    } catch {
      setNotice({
        text: "The browser did not allow copying. Download the file instead.",
        error: true,
      });
    }
  };

  /* Editor extras ----------------------------------------------------------------------------------- */

  const goTo = (line: number) => {
    const max = current.current.text.split("\n").length - 1;
    if (!stage.current || !jumpToLine(stage.current, Math.min(line, max)))
      setNotice({
        text: "Switch the editor to Source or Split to go to a line.",
      });
  };

  const insertContents = () => {
    if (!editor.current?.insertText(`${contentsList(facts.headings)}\n`))
      setNotice({
        text: "Switch the editor to Source to insert a table of contents.",
      });
  };

  // The preview's headings have no ids, so the editor cannot follow "#install". Footnotes it handles itself.
  const onPreviewLink = (e: React.MouseEvent) => {
    const link = (e.target as Element).closest?.('.md-preview a[href^="#"]');
    const preview = link?.closest(".md-preview");
    if (!link || !preview) return;
    let id = link.getAttribute("href")!.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // Compared as written.
    }
    const slugOf = createSlugger();
    for (const h of preview.querySelectorAll<HTMLElement>(
      "h1,h2,h3,h4,h5,h6",
    )) {
      if (h.id || slugOf(h.textContent ?? "") !== id) continue;
      e.preventDefault();
      preview.scrollTop +=
        h.getBoundingClientRect().top -
        preview.getBoundingClientRect().top -
        16;
      return;
    }
  };

  const onEditorClick = (e: React.MouseEvent) => {
    if (!(e.target as Element).closest?.(".md-editor-mode")) return;
    requestAnimationFrame(() => {
      if (
        stage.current?.querySelector(".md-rich-editor") &&
        richTextLoses(current.current.text)
      )
        setNotice({
          text: "This document has footnotes or math. Rich text turns them into plain text when you edit, so use Source for it.",
          error: true,
        });
    });
  };

  // Built again only when the facts change: a long outline is hundreds of buttons, and this renders on every key.
  const side = React.useMemo(
    () => (
      <aside className="mdp-side" aria-label="Document details">
        <dl className="mdp-facts">
          <div>
            <dt>Reading time</dt>
            <dd>{facts.minutes} min</dd>
          </div>
          <div>
            <dt>Links</dt>
            <dd>{facts.links}</dd>
          </div>
          <div>
            <dt>Images</dt>
            <dd>{facts.images}</dd>
          </div>
        </dl>

        <section aria-labelledby="mdp-problems">
          <h2 id="mdp-problems">
            Checks <span className="mdp-count">{facts.problems.length}</span>
          </h2>
          {facts.problems.length === 0 ? (
            <p className="mdp-quiet">
              No broken references, skipped headings or missing descriptions.
            </p>
          ) : (
            <ul className="mdp-problems">
              {facts.problems.slice(0, MAX_PROBLEMS).map((p, i) => (
                <li key={`${p.line}-${i}`}>
                  <button type="button" onClick={() => goTo(p.line)}>
                    <b>Line {p.line + 1}</b> {p.message}
                  </button>
                </li>
              ))}
              {facts.problems.length > MAX_PROBLEMS ? (
                <li className="mdp-quiet">
                  And {facts.problems.length - MAX_PROBLEMS} more.
                </li>
              ) : null}
            </ul>
          )}
        </section>

        <section aria-labelledby="mdp-outline">
          <h2 id="mdp-outline">Outline</h2>
          {facts.headings.length === 0 ? (
            <p className="mdp-quiet">Headings you add are listed here.</p>
          ) : (
            <ul className="mdp-outline">
              {facts.headings.map((h) => (
                <li key={`${h.line}-${h.slug}`} data-level={h.level}>
                  <button type="button" onClick={() => goTo(h.line)}>
                    {h.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {facts.headings.some((h) => h.level > 1) ? (
            <button type="button" className="mdp-btn" onClick={insertContents}>
              Insert table of contents
            </button>
          ) : null}
        </section>
      </aside>
    ),
    // goTo and insertContents read refs and `facts`, so the ones made with these facts stay right.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [facts],
  );

  const listed = docs.some((d) => d.id === doc.meta.id)
    ? docs
    : [doc.meta, ...docs];

  return (
    <div
      className="mdp-workspace"
      data-dropping={dropping || undefined}
      onDragEnterCapture={(e) => hasFiles(e) && setDropping(true)}
      onDragOverCapture={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeaveCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDropping(false);
      }}
      onDropCapture={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setDropping(false);
        void openFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="mdp-bar">
        <div className="mdp-group">
          <Menu
            label={
              <>
                Documents <span className="mdp-count">{listed.length}</span>
              </>
            }
          >
            {(close) => (
              <ul className="mdp-docs">
                {listed.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      className="mdp-item"
                      aria-current={d.id === doc.meta.id || undefined}
                      onClick={() => {
                        openDoc(d);
                        close();
                      }}
                    >
                      <span>
                        {d.id === doc.meta.id
                          ? safeName(doc.meta.name) ||
                            facts.headings[0]?.text ||
                            "Untitled"
                          : d.title}
                      </span>
                      <small>{dateLabel(d.updated)}</small>
                    </button>
                    <button
                      type="button"
                      className="mdp-delete"
                      aria-label={`Delete ${d.title}`}
                      title="Delete"
                      onClick={() => {
                        remove(d);
                        close();
                      }}
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5M7 7v3.5M9 7v3.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Menu>
          <Menu label="New">
            {(close) => {
              const pick = (t?: Template) => {
                create(t ? t.text() : "");
                setNotice(null);
                close();
                // After the new editor has mounted.
                window.setTimeout(() => editor.current?.focus());
              };
              return (
                <ul>
                  <li>
                    <button
                      type="button"
                      className="mdp-item"
                      onClick={() => pick()}
                    >
                      <span>Blank document</span>
                    </button>
                  </li>
                  {templates.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        className="mdp-item"
                        onClick={() => pick(t)}
                      >
                        <span>{t.label}</span>
                        <small>{t.hint}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              );
            }}
          </Menu>
          <button
            type="button"
            className="mdp-btn"
            onClick={() => picker.current?.click()}
          >
            Open file
          </button>
          <input
            ref={picker}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              // Cleared so that choosing the same file again is a change.
              e.target.value = "";
              void openFiles(files);
            }}
          />
        </div>

        <div className="mdp-group mdp-file">
          <label className="mdp-name">
            <span className="visually-hidden">File name</span>
            <input
              type="text"
              value={doc.meta.name}
              placeholder={autoName}
              maxLength={100}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => {
                setDoc({
                  ...doc,
                  meta: { ...doc.meta, name: e.target.value },
                });
                saveSoon();
              }}
            />
            <span aria-hidden="true">.md</span>
          </label>
          <span className="mdp-status" data-state={saving}>
            {saving === "saved"
              ? "Saved in this browser"
              : saving === "saving"
                ? "Saving…"
                : saving === "failed"
                  ? "Not saved: download it"
                  : "Not edited yet"}
          </span>
        </div>

        <div className="mdp-group mdp-out">
          <Menu label="Copy" align="end">
            {(close) => (
              <ul>
                <li>
                  <button
                    type="button"
                    className="mdp-item"
                    onClick={() => {
                      void copy(
                        () => navigator.clipboard.writeText(doc.text),
                        "Copied the Markdown.",
                      );
                      close();
                    }}
                  >
                    <span>Markdown</span>
                    <small>The source text</small>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="mdp-item"
                    onClick={() => {
                      void withHtml(({ body }) =>
                        copy(
                          () =>
                            navigator.clipboard.write([
                              new ClipboardItem({
                                "text/html": new Blob([body], {
                                  type: "text/html",
                                }),
                                "text/plain": new Blob([doc.text], {
                                  type: "text/plain",
                                }),
                              }),
                            ]),
                          "Copied with formatting.",
                        ),
                      );
                      close();
                    }}
                  >
                    <span>Formatted text</span>
                    <small>For documents and email</small>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="mdp-item"
                    onClick={() => {
                      void withHtml(({ body }) =>
                        copy(
                          () => navigator.clipboard.writeText(body),
                          "Copied the HTML.",
                        ),
                      );
                      close();
                    }}
                  >
                    <span>HTML</span>
                    <small>Markup for a web page</small>
                  </button>
                </li>
              </ul>
            )}
          </Menu>
          <Menu label="More formats" align="end">
            {(close) => (
              <ul>
                <li>
                  <button
                    type="button"
                    className="mdp-item"
                    onClick={() => {
                      void withHtml(({ page }) => {
                        const name = `${exportName()}.html`;
                        download(name, page, "text/html");
                        setNotice({ text: `Downloaded ${name}.` });
                      });
                      close();
                    }}
                  >
                    <span>Web page (.html)</span>
                    <small>One file, styles included</small>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="mdp-item"
                    onClick={() => {
                      close();
                      void withHtml(({ page }) => printPage(page));
                    }}
                  >
                    <span>Print or save as PDF</span>
                    <small>Opens the print dialog</small>
                  </button>
                </li>
              </ul>
            )}
          </Menu>
          <button
            type="button"
            className="mdp-btn mdp-primary"
            onClick={downloadMarkdown}
            title={`${fileName}.md`}
          >
            Download .md
          </button>
        </div>
      </div>

      <div
        className="mdp-notice"
        role="status"
        data-error={notice?.error || undefined}
      >
        {notice ? (
          <>
            <span>{notice.text}</span>
            {notice.action ? (
              <button
                type="button"
                className="mdp-btn"
                onClick={notice.action.run}
              >
                {notice.action.label}
              </button>
            ) : null}
            <button
              type="button"
              className="mdp-btn"
              onClick={() => setNotice(null)}
            >
              Dismiss
            </button>
          </>
        ) : null}
      </div>

      <div className="mdp-main">
        <div
          className="mdp-stage"
          ref={stage}
          onClickCapture={onPreviewLink}
          onClick={onEditorClick}
        >
          <MarkdownEditor
            key={doc.session}
            ref={editor}
            className="mdp-editor"
            value={doc.text}
            mode={doc.mode}
            height="var(--mdp-height)"
            minHeight={120}
            renderMath={renderMath}
            placeholder="Write Markdown here, or drop a .md file"
            onChange={(text) => {
              // Read from the ref: this can run again before React has rendered the last change.
              const next = { ...current.current, text };
              current.current = next;
              setDoc(next);
              saveSoon();
            }}
          />
          {dropping ? (
            <div className="mdp-drop" aria-hidden="true">
              Drop to open
            </div>
          ) : null}
        </div>

        {side}
      </div>
    </div>
  );
}
