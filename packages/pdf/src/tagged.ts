/**
 * The tagged-PDF parts (ISO 32000-1 section 14.7-14.8, PDF/UA-1): the
 * structure tree built while drawing, the parent tree that maps each piece of
 * page content and each link annotation back to its element, and the XMP
 * metadata stream.
 */

import { name, Raw, type PdfDict, type PdfFile, type PdfValue, type Ref } from './serialize.js';
import type { StructElem } from './structure.js';

export interface TaggedAnnotation {
  ref: Ref;
  page: number;
  /** The element whose text the link is on; the nearest Link element above it owns the annotation. */
  owner: StructElem;
  structParent: number;
}

function linkOf(elem: StructElem): StructElem {
  for (let current: StructElem | null = elem; current; current = current.parent) if (current.type === 'Link') return current;
  return elem;
}

/**
 * Write the structure tree. `marks[page][mcid]` is the element each marked-content sequence belongs to; page
 * dictionaries refer to their row of the parent tree with `/StructParents page`.
 */
export function writeStructure(file: PdfFile, root: StructElem, pageRefs: Ref[], marks: StructElem[][], annotations: TaggedAnnotation[]): Ref {
  const treeRoot = file.alloc();
  const refs = new Map<StructElem, Ref>();
  const objects = new Map<StructElem, Array<{ ref: Ref; page: number }>>();
  for (const annotation of annotations) {
    const link = linkOf(annotation.owner);
    if (!objects.has(link)) objects.set(link, []);
    objects.get(link)!.push({ ref: annotation.ref, page: annotation.page });
    // A link with only an annotation (all its text in repeated headers, say) still belongs to the tree.
    link.ensureAttached();
  }

  const walk = (elem: StructElem) => {
    refs.set(elem, file.alloc());
    for (const kid of elem.kids) if (!('mcid' in kid)) walk(kid);
  };
  walk(root);

  const named: Array<[string, Ref]> = [];
  const write = (elem: StructElem, parent: Ref) => {
    const firstPage = elem.kids.find((kid): kid is { page: number; mcid: number } => 'mcid' in kid)?.page ?? objects.get(elem)?.[0].page;
    const kids: PdfValue[] = elem.kids.map((kid) => {
      if (!('mcid' in kid)) return refs.get(kid)!;
      return kid.page === firstPage ? kid.mcid : { Type: name('MCR'), Pg: pageRefs[kid.page], MCID: kid.mcid };
    });
    for (const object of objects.get(elem) ?? []) kids.push({ Type: name('OBJR'), Pg: pageRefs[object.page], Obj: object.ref });
    const { props } = elem;
    if (props.id) named.push([props.id, refs.get(elem)!]);
    const attributes: PdfDict[] = [];
    if (props.scope || props.rowspan || props.colspan) {
      attributes.push({ O: name('Table'), Scope: props.scope ? name(props.scope) : undefined, RowSpan: props.rowspan, ColSpan: props.colspan });
    }
    if (props.listNumbering) attributes.push({ O: name('List'), ListNumbering: name(props.listNumbering) });
    const dict: PdfDict = {
      Type: name('StructElem'),
      S: name(elem.type),
      P: parent,
      Pg: firstPage === undefined ? undefined : pageRefs[firstPage],
      K: kids.length === 1 ? kids[0] : kids,
      ID: props.id ? new Raw(`(${props.id})`) : undefined,
      Alt: props.alt,
      ActualText: props.actualText,
      A: attributes.length === 0 ? undefined : attributes.length === 1 ? attributes[0] : attributes,
    };
    file.set(refs.get(elem)!, dict);
    for (const kid of elem.kids) if (!('mcid' in kid)) write(kid, refs.get(elem)!);
  };
  write(root, treeRoot);

  const nums: PdfValue[] = [];
  marks.forEach((row, page) => {
    nums.push(page, row.map((elem) => refs.get(elem) ?? null));
  });
  for (const annotation of annotations) nums.push(annotation.structParent, refs.get(linkOf(annotation.owner))!);
  const parentTree = file.add({ Nums: nums });
  // Names in the order of their bytes, as a name tree has them.
  named.sort(([a], [b]) => (a < b ? -1 : 1));
  const ids = named.length ? file.add({ Names: named.flatMap(([id, ref]) => [new Raw(`(${id})`), ref]) }) : undefined;
  file.set(treeRoot, {
    Type: name('StructTreeRoot'),
    K: refs.get(root)!,
    ParentTree: parentTree,
    IDTree: ids,
    ParentTreeNextKey: marks.length + annotations.length,
  });
  return treeRoot;
}

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface XmpInfo {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  lang: string;
  date?: string;
  /** Claim PDF/UA-1 conformance. */
  pdfua: boolean;
  /** Claim PDF/A-2a conformance. */
  pdfa?: boolean;
}

/** PDF/A allows only properties it knows, and those a file explains, such as the one that claims PDF/UA. */
const UA_SCHEMA = [
  '<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">',
  '<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource">',
  '<pdfaSchema:schema>PDF/UA identification schema</pdfaSchema:schema>',
  '<pdfaSchema:namespaceURI>http://www.aiim.org/pdfua/ns/id/</pdfaSchema:namespaceURI>',
  '<pdfaSchema:prefix>pdfuaid</pdfaSchema:prefix>',
  '<pdfaSchema:property><rdf:Seq><rdf:li rdf:parseType="Resource">',
  '<pdfaProperty:name>part</pdfaProperty:name><pdfaProperty:valueType>Integer</pdfaProperty:valueType>',
  '<pdfaProperty:category>internal</pdfaProperty:category><pdfaProperty:description>Part of the PDF/UA standard the file conforms to</pdfaProperty:description>',
  '</rdf:li></rdf:Seq></pdfaSchema:property>',
  '</rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>',
].join('\n');

/** The XMP metadata packet, as UTF-8 in a binary string. */
export function xmpPacket(info: XmpInfo): string {
  const alt = (tag: string, value?: string) =>
    value === undefined ? '' : `<${tag}><rdf:Alt><rdf:li xml:lang="x-default">${xml(value)}</rdf:li></rdf:Alt></${tag}>`;
  const body = [
    '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '<rdf:Description rdf:about=""',
    ' xmlns:dc="http://purl.org/dc/elements/1.1/"',
    ' xmlns:pdf="http://ns.adobe.com/pdf/1.3/"',
    ' xmlns:xmp="http://ns.adobe.com/xap/1.0/"',
    info.pdfua ? ' xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/"' : '',
    '>',
    '<dc:format>application/pdf</dc:format>',
    alt('dc:title', info.title),
    alt('dc:description', info.subject),
    info.author === undefined ? '' : `<dc:creator><rdf:Seq><rdf:li>${xml(info.author)}</rdf:li></rdf:Seq></dc:creator>`,
    `<dc:language><rdf:Bag><rdf:li>${xml(info.lang)}</rdf:li></rdf:Bag></dc:language>`,
    info.keywords === undefined ? '' : `<pdf:Keywords>${xml(info.keywords)}</pdf:Keywords>`,
    '<pdf:Producer>@editora/pdf</pdf:Producer>',
    info.date === undefined ? '' : `<xmp:CreateDate>${info.date}</xmp:CreateDate>`,
    info.pdfua ? '<pdfuaid:part>1</pdfuaid:part>' : '',
    '</rdf:Description>',
    info.pdfa ? '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>A</pdfaid:conformance></rdf:Description>' : '',
    info.pdfa && info.pdfua ? UA_SCHEMA : '',
    '</rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ]
    .filter(Boolean)
    .join('\n');
  const bytes = new TextEncoder().encode(body);
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return out;
}

