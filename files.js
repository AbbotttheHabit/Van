/* CSV, Excel, backup and file saving. No libraries. */
'use strict';
const CSV_COLS = [
  ['ID', 'id'], ['Item name', 'name'], ['Category', 'category'], ['Subcategory', 'subcategory'], ['Manufacturer', 'manufacturer'],
  ['Model number', 'model'], ['Part number', 'partNumber'], ['Description', 'description'], ['Quantity', 'qty'], ['Minimum', 'min'],
  ['Desired', 'desired'], ['Unit', 'unit'], ['Location', 'location'], ['Supplier', 'supplier'], ['Voltage', 'voltage'], ['Dimensions', 'dimensions'], ['Notes', 'notes'],
];
const pad = n => String(n).padStart(2, '0');
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const timeKey = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function inventoryTable(items, catName) {
  return [CSV_COLS.map(c => c[0]), ...items.map(i => CSV_COLS.map(([, k]) =>
    k === 'category' ? catName(i.categoryId) : k === 'qty' ? (i.counted ? i.qty : '') : (i[k] ?? '')))];
}
function historyTable(tx, typeLabel) {
  return [['Date', 'Time', 'Item', 'Category', 'Change', 'Unit', 'Type', 'Previous', 'New', 'Service call', 'Cylinder', 'Notes', 'Reversal of', 'Transaction ID'],
    ...tx.map(t => [dayKey(t.ts), timeKey(t.ts), t.itemName, t.categoryName, t.qty, t.unit, typeLabel(t.type), t.prev, t.next, t.callRef, t.cylinderTag, t.notes, t.reverses || '', t.id])];
}

/* Text that a spreadsheet would run as a formula gets a leading apostrophe. */
const guard = v => (typeof v === 'string' && /^[=+@\t\r]|^-(?![\d.])/.test(v) ? "'" + v : v);
const unguard = v => (/^'[=+@\t\r-]/.test(v) ? v.slice(1) : v);
function toCSV(table) {
  return '\ufeff' + table.map(row => row.map(v => {
    const s = String(guard(v) ?? '');
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
}
function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}

/* Turn CSV text into a checked list of changes. Nothing is saved here. */
function planImport(text, items, catName) {
  const rows = parseCSV(text);
  const plan = { rows: [], added: 0, updated: 0, errors: [] };
  if (rows.length < 2) { plan.errors.push('The file has no item rows.'); return plan; }
  const head = rows[0].map(h => h.trim().toLowerCase());
  const col = {};
  CSV_COLS.forEach(([label, key]) => { const i = head.indexOf(label.toLowerCase()); if (i >= 0) col[key] = i; });
  if (col.name === undefined) { plan.errors.push('A column headed "Item name" is required.'); return plan; }
  const seen = new Set();
  rows.slice(1).forEach((r, n) => {
    const line = n + 2;
    const get = k => (col[k] === undefined ? undefined : unguard((r[col[k]] || '').trim()));
    const name = get('name');
    if (!name) return plan.errors.push(`Row ${line}: no item name.`);
    const num = k => {
      const v = get(k);
      if (v === undefined || v === '') return null;
      const x = Number(v);
      if (!Number.isFinite(x) || x < 0) throw new Error(`Row ${line}: "${v}" is not a valid ${k} (use 0 or more).`);
      return x;
    };
    try {
      const catGiven = get('category');
      let old = items.find(i => i.id === get('id'));
      if (!old) old = items.find(i => !i.deleted && i.name.toLowerCase() === name.toLowerCase() && (!catGiven || catName(i.categoryId).toLowerCase() === catGiven.toLowerCase()));
      if (old && old.deleted) return plan.errors.push(`Row ${line}: "${name}" is deleted. Restore it before importing.`);
      const key = old ? old.id : (catGiven + '|' + name).toLowerCase();
      if (seen.has(key)) return plan.errors.push(`Row ${line}: "${name}" appears twice; only the first row is used.`);
      seen.add(key);
      const fields = {};
      ['name', 'subcategory', 'manufacturer', 'model', 'partNumber', 'description', 'unit', 'location', 'supplier', 'voltage', 'dimensions', 'notes']
        .forEach(k => { if (get(k) !== undefined) fields[k] = get(k); });
      if (fields.unit === '') delete fields.unit;
      ['min', 'desired'].forEach(k => { const v = num(k); if (v !== null) fields[k] = v; });
      const min = fields.min ?? old?.min ?? 1, desired = fields.desired ?? old?.desired ?? 2;
      if (desired < min) fields.desired = min;
      plan.rows.push({ id: old ? old.id : null, category: catGiven || (old ? catName(old.categoryId) : 'Imported'), fields, qty: num('qty') });
      old ? plan.updated++ : plan.added++;
    } catch (e) { plan.errors.push(e.message); }
  });
  return plan;
}

/* Minimal .xlsx writer: an uncompressed zip of XML parts. */
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let offset = 0;
  const le = (...pairs) => { const out = []; for (const [v, n] of pairs) for (let i = 0; i < n; i++) out.push((v >>> (8 * i)) & 255); return new Uint8Array(out); };
  for (const [name, text] of files) {
    const nb = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const local = le([0x04034b50, 4], [20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [data.length, 4], [data.length, 4], [nb.length, 2], [0, 2]);
    parts.push(local, nb, data);
    dir.push(le([0x02014b50, 4], [20, 2], [20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [data.length, 4], [data.length, 4], [nb.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), nb);
    offset += local.length + nb.length + data.length;
  }
  const dirLen = dir.reduce((a, b) => a + b.length, 0);
  const end = le([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [dirLen, 4], [offset, 4], [0, 2]);
  return new Blob([...parts, ...dir, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function toXLSX(sheets) {
  const x = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = i => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'http://schemas.openxmlformats.org';
  const sheetXML = table => `${head}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${table[0].length}" width="18" customWidth="1"/></cols><sheetData>${table.map((row, r) =>
    `<row r="${r + 1}">${row.map((v, c) => typeof v === 'number'
      ? `<c r="${col(c)}${r + 1}"><v>${v}</v></c>`
      : `<c r="${col(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = [
    ['[Content_Types].xml', `${head}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${ns}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXML(s[1])]),
  ];
  return zip(files);
}

function makeBackup(state) {
  return JSON.stringify({ app: 'hvac-van', version: 1, exportedAt: new Date().toISOString(), ...Object.fromEntries(STORES.map(s => [s, state[s]])) });
}
function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new UserError('That file is not a readable backup.'); }
  if (!d || d.app !== 'hvac-van' || d.version !== 1) throw new UserError('That is not a Van Inventory backup from this app version.');
  for (const s of STORES) {
    const key = s === 'meta' || s === 'ops' ? 'key' : 'id';
    if (!Array.isArray(d[s]) || d[s].some(r => !r || typeof r[key] !== 'string')) throw new UserError(`Backup is damaged (${s}). Nothing was changed.`);
  }
  if (d.items.some(i => typeof i.name !== 'string' || !Number.isFinite(i.qty) || i.qty < 0)) throw new UserError('Backup has invalid item data. Nothing was changed.');
  if (!d.cats.length || !d.meta.some(m => m.key === 'seeded')) throw new UserError('Backup is incomplete. Nothing was changed.');
  return d;
}

/* iPhone: use the share sheet (Save to Files, AirDrop, Mail). Elsewhere: download. */
async function saveFile(name, blob) {
  const file = new File([blob], name, { type: blob.type });
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (ios && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
