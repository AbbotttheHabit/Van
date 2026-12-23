/* IndexedDB storage and every rule that changes stock. All writes are atomic. */
'use strict';
const DB_NAME = 'hvac-van', DB_VERSION = 1;
const STORES = ['items', 'cats', 'locs', 'tx', 'calls', 'meta', 'ops'];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const round = n => Math.round((n + Number.EPSILON) * 1000) / 1000;
class UserError extends Error {}

let dbp;
function openDB() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      STORES.forEach(s => {
        if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: s === 'meta' || s === 'ops' ? 'key' : 'id' });
      });
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); dbp = null; };
      r.result.onclose = () => { dbp = null; };
      res(r.result);
    };
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/* Run fn inside one read/write transaction. If anything throws, nothing is saved. */
async function atomic(fn) {
  const db = await openDB();
  const t = db.transaction(STORES, 'readwrite');
  const done = new Promise((res, rej) => {
    t.oncomplete = res;
    t.onabort = () => rej(t.error || new Error('Save was cancelled'));
  });
  done.catch(() => {});
  const s = {
    get: (store, key) => req(t.objectStore(store).get(key)),
    all: store => req(t.objectStore(store).getAll()),
    put: (store, val) => req(t.objectStore(store).put(val)),
    del: (store, key) => req(t.objectStore(store).delete(key)),
    clear: store => req(t.objectStore(store).clear()),
  };
  let out;
  try { out = await fn(s); }
  catch (e) { try { t.abort(); } catch (_) {} throw e; }
  await done;
  return out;
}
async function loadAll() {
  return atomic(async s => {
    const out = {};
    for (const n of STORES) out[n] = await s.all(n);
    return out;
  });
}

/* Each form submission carries an opId; a repeat of the same opId is refused. */
async function claim(s, opId) {
  if (!opId) return;
  if (await s.get('ops', opId)) throw new UserError('That was already saved. Nothing was changed twice.');
  await s.put('ops', { key: opId, ts: Date.now() });
}

/*
 * The only function that changes a quantity.
 * c: { itemId, type, delta | setTo, cylinderId, newCylinder, notes, callId, callRef, reverses }
 */
async function post(s, c) {
  const item = await s.get('items', c.itemId);
  const wholeItem = c.type === 'delete' || c.type === 'restore';
  if (!item || (item.deleted && !wholeItem)) throw new UserError('That item no longer exists. Restore it first if you need it.');
  const prev = item.counted ? item.qty : 0;
  let delta, cylinderId = c.cylinderId || null, cylinderTag = '';
  if (item.cyl && !wholeItem) {
    item.cylinders = item.cylinders || [];
    let cyl = item.cylinders.find(x => x.id === cylinderId);
    if (c.newCylinder) {
      cyl = { id: uid(), tag: c.newCylinder.tag || `Cylinder ${item.cylinders.length + 1}`, tare: c.newCylinder.tare || 0, weight: 0 };
      item.cylinders.push(cyl);
      cylinderId = cyl.id;
    }
    if (!cyl) throw new UserError('Pick which cylinder this is for.');
    const next = round(c.setTo != null ? c.setTo : cyl.weight + c.delta);
    if (!(next >= 0)) throw new UserError(`${cyl.tag} only has ${cyl.weight} lb. Stock cannot go below zero.`);
    delta = round(next - cyl.weight);
    cyl.weight = next;
    cylinderTag = cyl.tag;
    item.qty = round(item.cylinders.reduce((a, x) => a + x.weight, 0));
  } else {
    const next = round(c.setTo != null ? c.setTo : prev + c.delta);
    if (!Number.isFinite(next)) throw new UserError('Enter a valid quantity.');
    if (next < 0) throw new UserError(`${item.name}: only ${prev} on hand. Stock cannot go below zero.`);
    delta = round(next - prev);
    item.qty = next;
  }
  const now = Date.now();
  if (c.type !== 'delete') item.counted = true;
  if ((c.type === 'remove' || c.type === 'service') && delta < 0) item.lastUsed = now;
  if (c.type === 'receive' && item.ordered) {
    const left = round(item.ordered.qty - delta);
    item.ordered = left > 0 ? { qty: left, date: item.ordered.date } : null;
  }
  item.updatedAt = now;
  await s.put('items', item);
  const cat = await s.get('cats', item.categoryId);
  const seqRow = (await s.get('meta', 'seq')) || { key: 'seq', value: 0 };
  seqRow.value++;
  await s.put('meta', seqRow);
  const rec = {
    id: uid(), seq: seqRow.value, ts: now, itemId: item.id, itemName: item.name, unit: item.unit,
    categoryId: item.categoryId, categoryName: cat ? cat.name : '', type: c.type, qty: delta,
    prev, next: c.type === 'delete' ? 0 : item.qty, notes: c.notes || '', callId: c.callId || null,
    callRef: c.callRef || '', cylinderId, cylinderTag, reverses: c.reverses || null,
  };
  await s.put('tx', rec);
  return rec;
}

const api = {
  /* First launch: create categories, locations and the catalog exactly once. */
  async seed() {
    await atomic(async s => {
      if (await s.get('meta', 'seeded')) return;
      const cats = {};
      const now = Date.now();
      let order = 0;
      for (const c of buildCatalog()) {
        let cat = cats[c.category];
        if (!cat) cat = cats[c.category] = { id: uid(), name: c.category, subs: [], order: order++ };
        if (!cat.subs.includes(c.subcategory)) cat.subs.push(c.subcategory);
        const { category, ...rest } = c;
        await s.put('items', Object.assign(blankItem(), rest, { id: uid(), categoryId: cat.id, createdAt: now, updatedAt: now }));
      }
      for (const cat of Object.values(cats)) await s.put('cats', cat);
      for (const [i, name] of CATALOG_LOCATIONS.entries()) await s.put('locs', { id: uid(), name, order: i });
      await s.put('meta', { key: 'seeded', value: now });
    });
  },

  change: (opId, c) => atomic(async s => { await claim(s, opId); return post(s, c); }),

  batch: (opId, list) => atomic(async s => {
    await claim(s, opId);
    const out = [];
    for (const c of list) out.push(await post(s, c));
    return out;
  }),

  /* Create or edit an item. A changed quantity is logged, never silently overwritten. */
  saveItem: (opId, data, qty, baseQty) => atomic(async s => {
    await claim(s, opId);
    const now = Date.now();
    let item = data.id ? await s.get('items', data.id) : null;
    const isNew = !item;
    if (isNew) item = Object.assign(blankItem(), { id: uid(), createdAt: now });
    const fields = ['name', 'categoryId', 'subcategory', 'manufacturer', 'model', 'partNumber', 'supplier', 'description', 'notes', 'min', 'desired', 'unit', 'location', 'voltage', 'dimensions'];
    fields.forEach(f => { if (data[f] !== undefined) item[f] = data[f]; });
    if (isNew) item.cyl = !!data.cyl;
    item.updatedAt = now;
    await s.put('items', item);
    if (!item.cyl && qty != null && (isNew || !item.counted || qty !== baseQty)) {
      await post(s, { itemId: item.id, type: isNew || !item.counted ? 'count' : 'adjust', setTo: qty, notes: isNew ? 'New item' : 'Changed on edit screen' });
    }
    const cat = await s.get('cats', item.categoryId);
    if (cat && item.subcategory && !cat.subs.includes(item.subcategory)) { cat.subs.push(item.subcategory); await s.put('cats', cat); }
    return item.id;
  }),

  deleteItem: id => atomic(async s => {
    const item = await s.get('items', id);
    if (!item || item.deleted) return;
    const open = (await s.all('calls')).find(c => c.status === 'open' && c.lines.some(l => l.itemId === id));
    if (open) throw new UserError(`This item is on open service call ${open.ref}. Remove it there first.`);
    if (item.counted && item.qty > 0) await post(s, { itemId: id, type: 'delete', setTo: 0, notes: 'Item deleted' });
    const fresh = await s.get('items', id);
    fresh.deleted = Date.now();
    fresh.deletedQty = item.qty;
    fresh.ordered = null;
    await s.put('items', fresh);
  }),

  restoreItem: id => atomic(async s => {
    const item = await s.get('items', id);
    if (!item || !item.deleted) return;
    const back = item.deletedQty || 0;
    delete item.deleted;
    delete item.deletedQty;
    if (!(await s.get('cats', item.categoryId))) item.categoryId = (await s.all('cats'))[0].id;
    await s.put('items', item);
    if (item.counted && back > 0) await post(s, { itemId: id, type: 'restore', setTo: back, notes: 'Item restored' });
  }),

  /* "I don't carry this": stop alerts. Only allowed at zero so no stock disappears. */
  untrack: id => atomic(async s => {
    const item = await s.get('items', id);
    if (item.qty > 0) throw new UserError('Adjust the quantity to zero first, so the change is recorded.');
    item.counted = false; item.ordered = null;
    await s.put('items', item);
  }),

  removeEmptyCylinders: id => atomic(async s => {
    const item = await s.get('items', id);
    item.cylinders = item.cylinders.filter(c => c.weight > 0);
    await s.put('items', item);
  }),

  setOrdered: (id, qty) => atomic(async s => {
    const item = await s.get('items', id);
    item.ordered = qty > 0 ? { qty, date: Date.now() } : null;
    await s.put('items', item);
  }),

  setThresholds: (id, min, desired) => atomic(async s => {
    const item = await s.get('items', id);
    Object.assign(item, { min, desired, updatedAt: Date.now() });
    await s.put('items', item);
  }),

  /* Undo a transaction with a new one. The original record is never edited. */
  reverse: (txId, notes) => atomic(async s => {
    await claim(s, 'reverse:' + txId);
    const t = await s.get('tx', txId);
    if (!t) throw new UserError('Transaction not found.');
    return post(s, { itemId: t.itemId, type: 'correction', delta: -t.qty, cylinderId: t.cylinderId, callId: t.callId, callRef: t.callRef, reverses: t.id, notes: notes || 'Reversal of an earlier entry' });
  }),

  newCall: (customer, notes) => atomic(async s => {
    const row = (await s.get('meta', 'callCounter')) || { key: 'callCounter', value: 0 };
    row.value++;
    await s.put('meta', row);
    const call = { id: uid(), number: row.value, ref: '#' + String(row.value).padStart(3, '0'), customer, notes, status: 'open', lines: [], startedAt: Date.now() };
    await s.put('calls', call);
    return call.id;
  }),

  /* Edit an open call (lines, customer, notes). fn receives the stored copy. */
  updateCall: (id, fn) => atomic(async s => {
    const call = await s.get('calls', id);
    if (!call || call.status !== 'open') throw new UserError('This service call is already finished.');
    fn(call);
    await s.put('calls', call);
  }),

  finishCall: id => atomic(async s => {
    const call = await s.get('calls', id);
    if (!call || call.status !== 'open') throw new UserError('This service call was already finished. Nothing was deducted twice.');
    if (!call.lines.length) throw new UserError('Add at least one part first.');
    const ref = call.ref + (call.customer ? ' ' + call.customer : '');
    for (const l of call.lines) await post(s, { itemId: l.itemId, type: 'service', delta: -l.qty, cylinderId: l.cylinderId, callId: call.id, callRef: ref, notes: call.notes });
    call.status = 'done';
    call.finishedAt = Date.now();
    await s.put('calls', call);
  }),

  discardCall: id => atomic(async s => {
    const call = await s.get('calls', id);
    if (call && call.status === 'open') await s.del('calls', id);
  }),

  saveCategory: (id, name, sub, oldSub) => atomic(async s => {
    const all = await s.all('cats');
    if (name !== undefined) {
      if (all.some(c => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) throw new UserError('A category with that name already exists.');
    }
    const cat = id ? all.find(c => c.id === id) : { id: uid(), name, subs: [], order: all.length };
    if (name !== undefined) cat.name = name;
    if (sub !== undefined) {
      if (oldSub !== undefined) {
        cat.subs = [...new Set(cat.subs.map(x => (x === oldSub ? sub : x)))];
        for (const it of await s.all('items')) if (it.categoryId === id && it.subcategory === oldSub) { it.subcategory = sub; await s.put('items', it); }
      } else if (!cat.subs.includes(sub)) cat.subs.push(sub);
    }
    await s.put('cats', cat);
    return cat.id;
  }),

  deleteCategory: id => atomic(async s => {
    if ((await s.all('items')).some(i => i.categoryId === id && !i.deleted)) throw new UserError('Move or delete the items in this category first.');
    await s.del('cats', id);
  }),

  saveLocation: (id, name) => atomic(async s => {
    const all = await s.all('locs');
    if (all.some(l => l.id !== id && l.name.toLowerCase() === name.toLowerCase())) throw new UserError('That location already exists.');
    const loc = id ? all.find(l => l.id === id) : { id: uid(), order: all.length };
    const old = loc.name;
    loc.name = name;
    await s.put('locs', loc);
    if (old) for (const it of await s.all('items')) if (it.location === old) { it.location = name; await s.put('items', it); }
  }),

  deleteLocation: id => atomic(async s => {
    const loc = await s.get('locs', id);
    for (const it of await s.all('items')) if (it.location === loc.name) { it.location = ''; await s.put('items', it); }
    await s.del('locs', id);
  }),

  setMeta: (key, value) => atomic(s => s.put('meta', { key, value })),

  /* Replace everything with a backup, all or nothing. */
  restore: data => atomic(async s => {
    for (const n of STORES) {
      await s.clear(n);
      for (const row of data[n] || []) await s.put(n, row);
    }
  }),

  /* Apply a parsed CSV import (see files.js). */
  importRows: (opId, rows) => atomic(async s => {
    await claim(s, opId);
    const cats = await s.all('cats');
    const locs = await s.all('locs');
    for (const r of rows) {
      let cat = cats.find(c => c.name.toLowerCase() === r.category.toLowerCase());
      if (!cat) { cat = { id: uid(), name: r.category, subs: [], order: cats.length }; cats.push(cat); }
      if (r.fields.subcategory && !cat.subs.includes(r.fields.subcategory)) cat.subs.push(r.fields.subcategory);
      await s.put('cats', cat);
      if (r.fields.location && !locs.some(l => l.name.toLowerCase() === r.fields.location.toLowerCase())) {
        const l = { id: uid(), name: r.fields.location, order: locs.length };
        locs.push(l); await s.put('locs', l);
      }
      const now = Date.now();
      const item = r.id ? await s.get('items', r.id) : Object.assign(blankItem(), { id: r.newId || uid(), createdAt: now });
      Object.assign(item, r.fields, { categoryId: cat.id, updatedAt: now });
      await s.put('items', item);
      if (r.qty != null && !item.cyl && (!item.counted || r.qty !== item.qty)) await post(s, { itemId: item.id, type: 'import', setTo: r.qty, notes: 'CSV import' });
    }
  }),
};

function blankItem() {
  return { id: '', name: '', categoryId: '', subcategory: '', manufacturer: '', model: '', partNumber: '', supplier: '', description: '', notes: '', qty: 0, min: 1, desired: 2, unit: 'Each', location: '', voltage: '', dimensions: '', counted: false, cyl: false, cylinders: [], ordered: null, lastUsed: 0, createdAt: 0, updatedAt: 0 };
}
