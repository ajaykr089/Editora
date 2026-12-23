// Names, reading and saving of files. Everything happens in the browser.

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const ACCEPT =
  ".md,.markdown,.mdown,.mkd,.mdx,.txt,text/markdown,text/plain";

const EXTENSION = /\.(md|markdown|mdown|mkd|mdx|txt)$/i;

/** A name every system accepts, without the extension. Empty when nothing usable is left. */
export function safeName(name: string): string {
  const cleaned = name
    .replace(EXTENSION, "")
    // Not allowed in file names on Windows, plus control and text-direction characters.
    .replace(
      /[<>:"/\\|?*\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  const short = [...cleaned].slice(0, 100).join("").trim();
  // Names Windows keeps for devices.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short)
    ? `${short}-file`
    : short;
}

/** The name used until the writer picks one: the first heading, in file-name form. */
export function nameFromHeading(heading: string | undefined): string {
  const words = safeName(heading ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  const short = [...words].slice(0, 60).join("").replace(/-+$/, "");
  return safeName(short) || "untitled";
}

export type OpenedFile = { name: string; text: string; crlf: boolean };

/** The text of a file, or an error whose message can be shown as it is. */
export async function readTextFile(file: File): Promise<OpenedFile> {
  if (file.type.startsWith("image/"))
    throw new Error(
      `${file.name} is an image. Upload it somewhere and use the image button with its web address.`,
    );
  if (!EXTENSION.test(file.name) && !file.type.startsWith("text/"))
    throw new Error(`${file.name} is not a Markdown or text file.`);
  if (file.size > MAX_FILE_BYTES)
    throw new Error(
      `${file.name} is larger than 2 MB, the most this page can keep.`,
    );
  const text = decode(new Uint8Array(await file.arrayBuffer()));
  if (text === null)
    throw new Error(
      `${file.name} could not be read as text. Save it as UTF-8 and try again.`,
    );
  return {
    name: safeName(file.name),
    text: text.replace(/\r\n?/g, "\n"),
    crlf: /\r\n/.test(text),
  };
}

export function decode(bytes: Uint8Array): string | null {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  try {
    // The decoder drops the byte order mark; fatal turns wrong bytes into an error, not into "\ufffd".
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    return text.includes("\u0000") ? null : text;
  } catch {
    return null;
  }
}

/** The bytes of the .md file: the text exactly as written, with the line endings the file came with. */
export const markdownFile = (text: string, crlf: boolean) =>
  crlf ? text.replace(/\n/g, "\r\n") : text;

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: `${type};charset=utf-8` }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari still reads the address after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
