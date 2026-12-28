/**
 * The Symbol font every PDF reader has built in: Greek and mathematical signs, for text the other standard fonts have
 * no glyphs for. Code in the font, character and width in thousandths of the font size, from Adobe's Core 14 AFM files.
 */

const CODES = '2224272a2d404142434445464748494a4b4c4d4e4f505152535455565758595a5c5e6162636465666768696a6b6c6d6e6f707172737475767778797a7ea1a2a3a5a7a8a9aaabacadaeafb2b3b5b6b9babbbfc0c1c2c3c4c5c6c7c8c9cacbcccdcecfd0d1d5d6d7d9dadbdcdddedfe0e1e5f1f2';
const CHARS = '∀∃∋∗−≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ∴⊥αβχδεφγηιϕκλμνοπθρστυϖωξψζ∼ϒ′≤∞♣♦♥♠↔←↑→↓″≥∝∂≠≡≈↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇∏√⋅∧∨⇔⇐⇑⇒⇓◊⟨∑⟩∫';
const WIDTHS = [713,549,439,500,549,549,722,667,722,612,611,763,603,722,333,631,722,686,889,722,722,768,741,556,592,611,690,439,768,645,795,611,863,658,631,549,549,494,439,521,411,603,329,603,549,549,576,521,549,549,521,549,603,439,576,713,686,493,686,494,549,620,247,549,713,753,753,753,753,1042,987,603,987,603,411,549,713,494,549,549,549,658,823,686,795,987,768,768,823,768,768,713,713,713,713,713,713,713,768,713,823,549,250,603,603,1042,987,603,987,603,494,329,713,329,274];

/** Characters to [code, width]. */
export const SYMBOL = new Map(Array.from(CHARS, (char, index) => [char, [parseInt(CODES.slice(index * 2, index * 2 + 2), 16), WIDTHS[index]] as const]));
