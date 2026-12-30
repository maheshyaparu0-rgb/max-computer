import JSZip from 'jszip';
import type { AppDataSnapshot } from '../types';
import { MAX_PRODUCTS, MAX_VIDEO_BYTES, todayISO } from './format';

const MAX_ZIP_ENTRIES = 500;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB safety cap

const EXT_MIME_MAP: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webm: 'video/webm',
  ogg: 'video/ogg',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
};

export interface BackupMediaFile {
  id: string;
  productId: string;
  kind: 'image' | 'video';
  name: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  zipPath: string;
  thumbZipPath: string | null;
  createdAt: string;
  blob?: Blob;
  thumbBlob?: Blob;
}

export interface ExcelBackupSheet {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function neutralizeFormula(raw: string): string {
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}

function restoreFormulaString(raw: string): string {
  if (/^'[=+\-@\t\r]/.test(raw)) return raw.slice(1);
  return raw;
}

function colLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

function safeSegment(raw: string, fallback: string): string {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned || fallback;
}

export function extFromSafeMime(mime: string): string {
  const clean = String(mime || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/webp') return 'webp';
  if (clean === 'image/png') return 'png';
  if (clean === 'image/jpeg' || clean === 'image/jpg') return 'jpg';
  if (clean === 'image/gif') return 'gif';
  if (clean === 'video/webm') return 'webm';
  if (clean === 'video/ogg') return 'ogg';
  if (clean === 'video/quicktime') return 'mov';
  if (clean === 'video/mp4') return 'mp4';
  return 'jpg';
}

function mimeFromZipPath(path: string): string | null {
  const match = path.match(/\.([a-zA-Z0-9]{2,5})$/);
  if (!match) return null;
  return EXT_MIME_MAP[match[1].toLowerCase()] || null;
}

function isSafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.startsWith('/') || entryPath.includes('\\')) return false;
  const parts = entryPath.split('/');
  return parts.every((p) => p !== '..' && p !== '.');
}

function buildWorksheetXml(sheet: ExcelBackupSheet): string {
  const colWidths = sheet.headers.map((h, i) => {
    let maxLen = h.length;
    for (let r = 0; r < Math.min(sheet.rows.length, 60); r += 1) {
      const val = sheet.rows[r]?.[i];
      const len = val == null ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(48, Math.max(12, maxLen + 3));
  });

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const renderCell = (colIdx: number, rowNum: number, raw: string | number | boolean | null | undefined, isHeader: boolean) => {
    const ref = `${colLetter(colIdx)}${rowNum}`;
    const styleAttr = isHeader ? ' s="1"' : '';
    if (raw == null || raw === '') {
      return isHeader ? `<c r="${ref}"${styleAttr} t="inlineStr"><is><t></t></is></c>` : '';
    }
    if (!isHeader && typeof raw === 'number' && Number.isFinite(raw)) {
      return `<c r="${ref}"><v>${raw}</v></c>`;
    }
    if (!isHeader && typeof raw === 'boolean') {
      return `<c r="${ref}" t="b"><v>${raw ? 1 : 0}</v></c>`;
    }
    const text = isHeader ? String(raw) : neutralizeFormula(String(raw));
    const truncated = text.length > 32700 ? text.slice(0, 32700) : text;
    return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(truncated)}</t></is></c>`;
  };

  const headerRowXml = `<row r="1" ht="22" customHeight="1">${sheet.headers
    .map((h, i) => renderCell(i, 1, h, true))
    .join('')}</row>`;

  const bodyRowsXml = sheet.rows
    .map((row, rIdx) => {
      const rowNum = rIdx + 2;
      const cells = sheet.headers
        .map((_, cIdx) => renderCell(cIdx, rowNum, row[cIdx], false))
        .filter(Boolean)
        .join('');
      return cells ? `<row r="${rowNum}">${cells}</row>` : `<row r="${rowNum}"/>`;
    })
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${headerRowXml}${bodyRowsXml}</sheetData>` +
    `</worksheet>`
  );
}

function buildMinimalStylesXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2">` +
    `<font><sz val="11"/><color rgb="FF111827"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `</styleSheet>`
  );
}

export async function buildXlsxBlob(sheets: ExcelBackupSheet[]): Promise<Blob> {
  const zip = new JSZip();

  const contentTypesOverrides = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      contentTypesOverrides +
      `</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`
  );

  const sheetEntries = sheets
    .map((s, i) => {
      const safeName = s.name.replace(/[:\\/?*\[\]]/g, ' ').slice(0, 31);
      return `<sheet name="${escapeXml(safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
    })
    .join('');

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>${sheetEntries}</sheets>` +
      `</workbook>`
  );

  const sheetRels = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      sheetRels +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`
  );

  zip.file('xl/styles.xml', buildMinimalStylesXml());

  sheets.forEach((s, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, buildWorksheetXml(s));
  });

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    compression: 'DEFLATE',
  });
}

export function buildSnapshotSheets(
  snap: AppDataSnapshot,
  mediaIndex: Array<{
    id: string;
    productId: string;
    kind: 'image' | 'video';
    name: string;
    mimeType: string;
    size: number;
    width: number | null;
    height: number | null;
    zipPath: string;
    thumbZipPath: string | null;
    createdAt: string;
  }>,
  includeMedia: boolean
): ExcelBackupSheet[] {
  const exportedAt = new Date().toISOString();
  const totalMediaBytes = mediaIndex.reduce((acc, m) => acc + (Number(m.size) || 0), 0);

  return [
    {
      name: 'Summary',
      headers: ['Field', 'Value'],
      rows: [
        ['App', 'MAX COMPUTER'],
        ['Schema Version', 1],
        ['Exported At', exportedAt],
        ['Include Media In ZIP', includeMedia],
        ['Products', snap.products.length],
        ['Media Files', mediaIndex.length],
        ['Media Size (Bytes)', totalMediaBytes],
        ['Customers', snap.customers.length],
        ['Suppliers', snap.suppliers.length],
        ['Purchases', snap.purchases.length],
        ['Sales', snap.sales.length],
        ['Invoices', snap.invoices.length],
        ['Stock Movements', snap.stockMovements.length],
        ['Payments', snap.payments.length],
        ['Expenses', snap.expenses.length],
        ['Repairs', snap.repairs.length],
        ['Note', includeMedia ? 'Uploaded photos and videos are saved in the media/ folder inside this ZIP file.' : 'Excel-only export. Photos and videos remain safely stored in Supabase Storage.'],
      ],
    },
    {
      name: 'Products',
      headers: [
        'id', 'brand', 'model', 'processor', 'ram', 'storage', 'graphics', 'display', 'os',
        'condition', 'warranty', 'hsnCode', 'purchasePrice', 'sellingPrice', 'stock',
        'featured', 'stockOnly', 'description', 'videoUrl', 'createdAt', 'updatedAt',
      ],
      rows: snap.products.map((p) => [
        p.id, p.brand, p.model, p.processor, p.ram, p.storage, p.graphics, p.display, p.os,
        p.condition, p.warranty, p.hsnCode, p.purchasePrice, p.sellingPrice, p.stock,
        Boolean(p.featured), Boolean(p.stockOnly), p.description, p.videoUrl || '', p.createdAt, p.updatedAt,
      ]),
    },
    {
      name: 'Media',
      headers: ['id', 'productId', 'kind', 'name', 'mimeType', 'size', 'width', 'height', 'zipPath', 'thumbZipPath', 'createdAt'],
      rows: mediaIndex.map((m) => [
        m.id, m.productId, m.kind, m.name, m.mimeType, m.size,
        m.width ?? '', m.height ?? '', m.zipPath, m.thumbZipPath || '', m.createdAt,
      ]),
    },
    {
      name: 'Customers',
      headers: ['id', 'name', 'phone', 'createdAt', 'updatedAt'],
      rows: snap.customers.map((c) => [c.id, c.name, c.phone, c.createdAt, c.updatedAt || '']),
    },
    {
      name: 'Suppliers',
      headers: ['id', 'name', 'phone', 'address', 'createdAt', 'updatedAt'],
      rows: snap.suppliers.map((s) => [s.id, s.name, s.phone, s.address || '', s.createdAt, s.updatedAt || '']),
    },
    {
      name: 'Purchases',
      headers: [
        'id', 'invoiceNumber', 'supplierId', 'supplierName', 'supplierContact',
        'productId', 'productName', 'productSnapshot', 'qty', 'unitPrice', 'totalAmount',
        'paymentStatus', 'amountPaid', 'paymentMethod', 'purchaseDate', 'createdAt', 'updatedAt',
      ],
      rows: snap.purchases.map((p) => [
        p.id, p.invoiceNumber, p.supplierId, p.supplierName, p.supplierContact,
        p.productId, p.productName, p.productSnapshot, p.qty, p.unitPrice, p.totalAmount,
        p.paymentStatus, p.amountPaid, p.paymentMethod, p.purchaseDate, p.createdAt, p.updatedAt || '',
      ]),
    },
    {
      name: 'Sales',
      headers: [
        'id', 'invoiceId', 'invoiceNumber', 'customerId', 'customerName', 'customerPhone',
        'saleDate', 'grandTotal', 'cogsTotal', 'paymentMethod', 'paymentStatus',
        'amountReceived', 'balanceDue', 'itemsJson', 'createdAt',
      ],
      rows: snap.sales.map((s) => [
        s.id, s.invoiceId, s.invoiceNumber, s.customerId, s.customerName, s.customerPhone,
        s.saleDate, s.grandTotal, s.cogsTotal, s.paymentMethod, s.paymentStatus,
        s.amountReceived, s.balanceDue, JSON.stringify(s.items || []), s.createdAt,
      ]),
    },
    {
      name: 'Invoices',
      headers: [
        'id', 'saleId', 'invoiceNumber', 'invoiceDate', 'customerId', 'customerName', 'customerPhone',
        'grandTotal', 'paymentMethod', 'paymentStatus', 'amountPaid', 'balanceDue',
        'storeAddressSnapshot', 'itemsJson', 'createdAt',
      ],
      rows: snap.invoices.map((i) => [
        i.id, i.saleId, i.invoiceNumber, i.invoiceDate, i.customerId, i.customerName, i.customerPhone,
        i.grandTotal, i.paymentMethod, i.paymentStatus, i.amountPaid, i.balanceDue,
        i.storeAddressSnapshot || '', JSON.stringify(i.items || []), i.createdAt,
      ]),
    },
    {
      name: 'Stock Movements',
      headers: ['id', 'productId', 'productName', 'type', 'qty', 'reason', 'refNumber', 'date', 'createdAt'],
      rows: snap.stockMovements.map((m) => [
        m.id, m.productId, m.productName, m.type, m.qty, m.reason, m.refNumber, m.date, m.createdAt,
      ]),
    },
    {
      name: 'Payments',
      headers: ['id', 'entityType', 'entityId', 'purchaseId', 'saleId', 'invoiceNumber', 'amount', 'method', 'date', 'note', 'createdAt'],
      rows: snap.payments.map((p) => [
        p.id, p.entityType, p.entityId, p.purchaseId || '', p.saleId || '', p.invoiceNumber,
        p.amount, p.method, p.date, p.note || '', p.createdAt,
      ]),
    },
    {
      name: 'Expenses',
      headers: ['id', 'category', 'amount', 'date', 'note', 'createdAt'],
      rows: snap.expenses.map((e) => [e.id, e.category, e.amount, e.date, e.note || '', e.createdAt]),
    },
    {
      name: 'Repairs',
      headers: [
        'id', 'jobNumber', 'customerName', 'customerPhone', 'deviceBrand', 'deviceModel', 'serialNumber',
        'issue', 'diagnosis', 'status', 'estimatedCost', 'finalCost', 'advancePaid', 'paymentStatus',
        'receivedDate', 'expectedDate', 'deliveredDate', 'createdAt', 'updatedAt',
      ],
      rows: snap.repairs.map((r) => [
        r.id, r.jobNumber, r.customerName, r.customerPhone, r.deviceBrand, r.deviceModel, r.serialNumber,
        r.issue, r.diagnosis, r.status, r.estimatedCost, r.finalCost, r.advancePaid, r.paymentStatus,
        r.receivedDate, r.expectedDate || '', r.deliveredDate || '', r.createdAt, r.updatedAt,
      ]),
    },
    {
      name: 'Settings',
      headers: ['key', 'value'],
      rows: [
        ['storeAddress', snap.settings.storeAddress],
        ['storeHours', snap.settings.storeHours],
        ['lowStockThreshold', snap.settings.lowStockThreshold],
      ],
    },
  ];
}

export async function packageExcelBackupZip(
  xlsxBlob: Blob,
  mediaFiles: Array<{ zipPath: string; blob: Blob }>
): Promise<Blob> {
  const zip = new JSZip();
  zip.file(`MAX_COMPUTER_Backup_${todayISO()}.xlsx`, xlsxBlob);
  for (const f of mediaFiles) {
    if (!isSafeZipEntryPath(f.zipPath)) continue;
    zip.file(f.zipPath, f.blob, { compression: 'STORE' });
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export function buildMediaZipPath(productId: string, mediaId: string, mimeType: string, isThumb = false): string {
  const safeProd = safeSegment(productId, 'product');
  const safeMed = safeSegment(mediaId, 'media');
  const ext = extFromSafeMime(mimeType);
  return `media/${safeProd}/${safeMed}${isThumb ? '_thumb' : ''}.${ext}`;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseXmlDocument(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Corrupted Excel XML inside backup file.');
  }
  return doc;
}

function parseJsonArraySafe(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function parseXlsxWorkbook(xlsxData: ArrayBuffer | Blob): Promise<Record<string, Record<string, unknown>[]>> {
  const zip = await JSZip.loadAsync(xlsxData);
  const workbookFile = zip.file('xl/workbook.xml');
  const relsFile = zip.file('xl/_rels/workbook.xml.rels');
  if (!workbookFile || !relsFile) {
    throw new Error('Invalid Excel backup file: missing workbook metadata.');
  }

  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssDoc = parseXmlDocument(await ssFile.async('string'));
    const siNodes = ssDoc.getElementsByTagName('si');
    for (let i = 0; i < siNodes.length; i += 1) {
      const tNodes = siNodes[i].getElementsByTagName('t');
      let text = '';
      for (let j = 0; j < tNodes.length; j += 1) {
        text += tNodes[j].textContent || '';
      }
      sharedStrings.push(text);
    }
  }

  const relsDoc = parseXmlDocument(await relsFile.async('string'));
  const relMap = new Map<string, string>();
  const relNodes = relsDoc.getElementsByTagName('Relationship');
  for (let i = 0; i < relNodes.length; i += 1) {
    const id = relNodes[i].getAttribute('Id') || '';
    const target = (relNodes[i].getAttribute('Target') || '').replace(/^\/?/, '');
    if (id && target) {
      relMap.set(id, target.startsWith('xl/') ? target : `xl/${target}`);
    }
  }

  const wbDoc = parseXmlDocument(await workbookFile.async('string'));
  const sheetNodes = wbDoc.getElementsByTagName('sheet');
  const result: Record<string, Record<string, unknown>[]> = {};

  for (let s = 0; s < sheetNodes.length; s += 1) {
    const sheetName = sheetNodes[s].getAttribute('name') || '';
    const rId =
      sheetNodes[s].getAttribute('r:id') ||
      sheetNodes[s].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
      '';
    const sheetPath = relMap.get(rId);
    if (!sheetName || !sheetPath) continue;
    const sheetFile = zip.file(sheetPath);
    if (!sheetFile) continue;

    const sDoc = parseXmlDocument(await sheetFile.async('string'));
    const rowNodes = sDoc.getElementsByTagName('row');
    const headers: string[] = [];
    const rows: Record<string, unknown>[] = [];

    for (let r = 0; r < rowNodes.length; r += 1) {
      const cellNodes = rowNodes[r].getElementsByTagName('c');
      const values: unknown[] = [];
      for (let c = 0; c < cellNodes.length; c += 1) {
        const cell = cellNodes[c];
        const ref = cell.getAttribute('r') || '';
        const colIdx = ref ? colRefToIndex(ref) : c;
        const type = cell.getAttribute('t') || '';
        let val: unknown = '';

        if (type === 'inlineStr') {
          const tNodes = cell.getElementsByTagName('t');
          let str = '';
          for (let k = 0; k < tNodes.length; k += 1) str += tNodes[k].textContent || '';
          val = restoreFormulaString(str);
        } else if (type === 's') {
          const vNode = cell.getElementsByTagName('v')[0];
          const idx = Number(vNode?.textContent ?? -1);
          val = idx >= 0 && idx < sharedStrings.length ? restoreFormulaString(sharedStrings[idx]) : '';
        } else if (type === 'b') {
          const vNode = cell.getElementsByTagName('v')[0];
          val = vNode?.textContent === '1' || vNode?.textContent === 'true';
        } else if (type === 'str') {
          const vNode = cell.getElementsByTagName('v')[0];
          val = restoreFormulaString(vNode?.textContent || '');
        } else {
          const vNode = cell.getElementsByTagName('v')[0];
          const rawNum = vNode?.textContent ?? '';
          val = rawNum === '' ? '' : Number(rawNum);
        }
        values[colIdx] = val;
      }

      if (r === 0) {
        for (let i = 0; i < values.length; i += 1) {
          headers[i] = String(values[i] || '').trim();
        }
      } else {
        const obj: Record<string, unknown> = {};
        let hasAny = false;
        for (let i = 0; i < headers.length; i += 1) {
          const key = headers[i];
          if (!key) continue;
          const v = values[i] === undefined ? '' : values[i];
          if (v !== '') hasAny = true;
          obj[key] = v;
        }
        if (hasAny) rows.push(obj);
      }
    }

    result[sheetName] = rows;
  }

  return result;
}

export async function parseExcelOrZipBackupFile(file: File): Promise<{
  exportedAt: string;
  productCount: number;
  repairCount: number;
  mediaCount: number;
  parsed: {
    app: string;
    schemaVersion: number;
    exportedAt: string;
    stores: Record<string, unknown[]>;
  };
}> {
  if (file.size > MAX_TOTAL_UNCOMPRESSED_BYTES) {
    throw new Error('Backup file is too large to restore safely (exceeds 250 MB).');
  }

  const lower = file.name.toLowerCase();
  let sheets: Record<string, Record<string, unknown>[]>;
  let mediaFiles: BackupMediaFile[] = [];
  let exportedAt = '';

  if (lower.endsWith('.zip')) {
    const outerZip = await JSZip.loadAsync(file);
    const entryNames = Object.keys(outerZip.files);
    if (entryNames.length > MAX_ZIP_ENTRIES) {
      throw new Error('Backup ZIP contains too many files.');
    }

    let xlsxEntry: JSZip.JSZipObject | null = null;
    for (const name of entryNames) {
      if (!isSafeZipEntryPath(name)) {
        throw new Error('Backup ZIP contains an unsafe file path.');
      }
      const entry = outerZip.files[name];
      if (!entry.dir && name.toLowerCase().endsWith('.xlsx') && !name.includes('/')) {
        xlsxEntry = entry;
      }
    }
    if (!xlsxEntry) {
      throw new Error('Backup ZIP is missing the Excel (.xlsx) data file.');
    }

    const xlsxBytes = await xlsxEntry.async('arraybuffer');
    sheets = await parseXlsxWorkbook(xlsxBytes);

    const mediaRows = sheets.Media || [];
    let totalBytes = 0;

    for (const row of mediaRows) {
      const zipPath = String(row.zipPath || '').trim();
      if (!zipPath || !zipPath.startsWith('media/') || !isSafeZipEntryPath(zipPath)) continue;
      const mime = mimeFromZipPath(zipPath);
      if (!mime) continue;
      const entry = outerZip.file(zipPath);
      if (!entry || entry.dir) continue;
      const arr = await entry.async('arraybuffer');
      if (arr.byteLength > MAX_VIDEO_BYTES) {
        throw new Error(`Media file "${zipPath}" exceeds the 50 MB limit.`);
      }
      totalBytes += arr.byteLength;
      if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('Extracted backup media exceeds the 250 MB safety limit.');
      }
      const blob = new Blob([arr], { type: mime });

      let thumbBlob: Blob | undefined;
      const thumbPath = String(row.thumbZipPath || '').trim();
      if (thumbPath && thumbPath.startsWith('media/') && isSafeZipEntryPath(thumbPath)) {
        const thumbMime = mimeFromZipPath(thumbPath);
        const thumbEntry = outerZip.file(thumbPath);
        if (thumbMime && thumbEntry && !thumbEntry.dir) {
          const tArr = await thumbEntry.async('arraybuffer');
          if (tArr.byteLength <= MAX_VIDEO_BYTES) {
            totalBytes += tArr.byteLength;
            if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
              throw new Error('Extracted backup media exceeds the 250 MB safety limit.');
            }
            thumbBlob = new Blob([tArr], { type: thumbMime });
          }
        }
      }

      mediaFiles.push({
        id: String(row.id || ''),
        productId: String(row.productId || ''),
        kind: row.kind === 'video' ? 'video' : 'image',
        name: String(row.name || 'media'),
        mimeType: mime,
        size: blob.size,
        width: row.width !== '' && row.width != null ? Number(row.width) : null,
        height: row.height !== '' && row.height != null ? Number(row.height) : null,
        zipPath,
        thumbZipPath: thumbPath || null,
        createdAt: String(row.createdAt || ''),
        blob,
        thumbBlob,
      });
    }
  } else if (lower.endsWith('.xlsx')) {
    sheets = await parseXlsxWorkbook(file);
  } else {
    throw new Error('Please select a MAX COMPUTER Excel (.xlsx) or backup (.zip) file.');
  }

  const summaryRows = sheets.Summary || [];
  const summaryMap = new Map(summaryRows.map((r) => [String(r.Field || ''), r.Value]));
  if (summaryMap.get('App') !== 'MAX COMPUTER') {
    throw new Error('Invalid backup workbook: not a MAX COMPUTER backup file.');
  }
  exportedAt = String(summaryMap.get('Exported At') || '');

  const products = sheets.Products || [];
  if (products.length > MAX_PRODUCTS) {
    throw new Error(`Restore rejected: backup contains ${products.length} products, exceeding the limit of ${MAX_PRODUCTS}.`);
  }

  const parseSalesLike = (rows: Record<string, unknown>[]) =>
    rows.map((r) => ({
      ...r,
      items: parseJsonArraySafe(r.itemsJson ?? r.items),
    }));

  const repairs = sheets.Repairs || [];
  return {
    exportedAt,
    productCount: products.length,
    repairCount: repairs.length,
    mediaCount: mediaFiles.length,
    parsed: {
      app: 'MAX COMPUTER',
      schemaVersion: 1,
      exportedAt,
      stores: {
        products,
        media: mediaFiles as unknown as unknown[],
        customers: sheets.Customers || [],
        suppliers: sheets.Suppliers || [],
        purchases: sheets.Purchases || [],
        sales: parseSalesLike(sheets.Sales || []),
        invoices: parseSalesLike(sheets.Invoices || []),
        stockMovements: sheets['Stock Movements'] || [],
        payments: sheets.Payments || [],
        expenses: sheets.Expenses || [],
        repairs,
        settings: sheets.Settings || [],
      },
    },
  };
}
