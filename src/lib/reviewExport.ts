import JSZip from 'jszip';

interface ReviewEdit {
  row: number;
  column: number;
  text: string | null;
}

const RELATIONSHIPS_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

async function readXml(zip: JSZip, path: string): Promise<Document> {
  const xml = await zip.file(path)?.async('string');
  if (!xml) throw new Error('Structure du classeur incomplète : ' + path);
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length > 0) {
    throw new Error('XML invalide dans le classeur : ' + path);
  }
  return document;
}

function columnLetters(column: number): string {
  let letters = '';
  while (column > 0) {
    column--;
    letters = String.fromCharCode(65 + column % 26) + letters;
    column = Math.floor(column / 26);
  }
  return letters;
}

function columnNumber(address: string): number {
  const letters = address.match(/^[A-Z]+/)?.[0] ?? '';
  return Array.from(letters).reduce((column, letter) => column * 26 + letter.charCodeAt(0) - 64, 0);
}

/** Patch the original worksheet rather than round-tripping unrelated XLSX parts. */
export async function patchReviewWorksheet(
  rawBuffer: ArrayBuffer,
  edits: ReviewEdit[],
): Promise<Uint8Array> {
  if (edits.length === 0) return new Uint8Array(rawBuffer);

  const zip = await JSZip.loadAsync(rawBuffer);
  const workbook = await readXml(zip, 'xl/workbook.xml');
  const relationships = await readXml(zip, 'xl/_rels/workbook.xml.rels');
  const sheet = Array.from(workbook.getElementsByTagNameNS('*', 'sheet')).find(
    (sheet) => sheet.getAttribute('name') === 'Notation',
  );
  const relationshipId = sheet?.getAttributeNS(RELATIONSHIPS_NS, 'id');
  const target = Array.from(relationships.getElementsByTagNameNS('*', 'Relationship')).find(
    (rel) => rel.getAttribute('Id') === relationshipId && rel.getAttribute('TargetMode') !== 'External',
  )?.getAttribute('Target');
  if (!target) throw new Error('Feuille « Notation » introuvable lors de l’export.');

  // Resolve the package-relative relationship within the archive.
  const path = new URL(target, 'https://classeur.local/xl/workbook.xml').pathname.slice(1);
  const sheetXml = await readXml(zip, path);
  const sheetNs = sheetXml.documentElement.namespaceURI;
  const rows = new Map(Array.from(sheetXml.getElementsByTagNameNS(sheetNs, 'row')).map(
    (row) => [Number(row.getAttribute('r')), row],
  ));

  for (const { row, column, text } of edits) {
    const rowElement = rows.get(row);
    if (!rowElement) throw new Error('Ligne de relecture introuvable lors de l’export : ' + row);
    const address = columnLetters(column) + row;
    const cells = Array.from(rowElement.children);
    let cell = cells.find((child) => child.getAttribute('r') === address);
    if (!cell) {
      if (text === null) continue;
      cell = sheetXml.createElementNS(sheetNs, 'c');
      cell.setAttribute('r', address);
      const next = cells.find((child) => child.localName !== 'c' ||
        columnNumber(child.getAttribute('r') ?? '') > column);
      rowElement.insertBefore(cell, next ?? null);
    }

    for (const child of Array.from(cell.children)) {
      if (['f', 'v', 'is'].includes(child.localName)) child.remove();
    }
    if (text === null) {
      cell.removeAttribute('t');
      continue;
    }

    cell.setAttribute('t', 'inlineStr');
    const inline = sheetXml.createElementNS(sheetNs, 'is');
    const value = sheetXml.createElementNS(sheetNs, 't');
    value.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    value.textContent = text;
    inline.append(value);
    cell.prepend(inline);
  }

  zip.file(path, new XMLSerializer().serializeToString(sheetXml));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
