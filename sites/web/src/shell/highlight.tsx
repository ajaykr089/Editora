import * as React from "react";

// A small TSX highlighter for the code views: comments, strings, keywords, JSX tag names and literals.
// It colours tokens only; it does not parse. A single quote opens a string only when no letter or digit
// comes right before it, so an apostrophe in JSX text ("Don't") does not colour the rest of the line;
// an opening < starts a tag only when no name comes right before it, so generics (Promise<void>) stay
// plain, while a closing </ always does (text often runs straight into it).
const TOKEN =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|(?<![\w])'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(<\/|(?<![\w$])<)([A-Za-z][\w.:-]*)|\b(import|from|export|default|function|return|const|let|type|interface|if|else|try|catch|finally|new|as|async|await|typeof)\b|\b(true|false|null|undefined|\d[\d_.]*)\b/g;

export function highlight(code: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of code.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(code.slice(last, at));
    if (m[1]) out.push(<span key={key++} className="tk-c">{m[1]}</span>);
    else if (m[2]) out.push(<span key={key++} className="tk-s">{m[2]}</span>);
    else if (m[3]) {
      out.push(m[3]);
      out.push(<span key={key++} className="tk-t">{m[4]}</span>);
    } else if (m[5]) out.push(<span key={key++} className="tk-k">{m[5]}</span>);
    else if (m[6]) out.push(<span key={key++} className="tk-n">{m[6]}</span>);
    last = at + m[0].length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}
