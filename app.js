/* Screens. The database is the source of truth; S is a read copy refreshed after every save. */
'use strict';
let S = null;
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UNITS = ['Each', 'Pieces', 'Feet', 'Sticks', 'Rolls', 'Boxes', 'Packs', 'Pounds', 'Ounces', 'Gallons', 'Bottles', 'Cans', 'Sets'];
const TYPES = { add: 'Added', remove: 'Removed', adjust: 'Adjusted', receive: 'Received', service: 'Service call', count: 'First count', correction: 'Correction', import: 'CSV import', delete: 'Item deleted', restore: 'Item restored' };
const typeLabel = t => TYPES[t] || t;

const ICON = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>', box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
  swap: '<path d="M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>', wrench: '<path d="M14 6a5 5 0 006 6l-9 9a2.8 2.8 0 01-4-4l9-9zM14 6a5 5 0 016-3l-3 3 1 3 3 1 1-3"/>',
  cart: '<path d="M3 4h2l2.5 12h11L21 8H6M9 20h.01M18 20h.01"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', truck: '<path d="M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20h.01M18 20h.01"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

/* ---------- data helpers ---------- */
const items = () => S.items.filter(i => !i.deleted);
const itemById = id => S.items.find(i => i.id === id);
const catName = id => S.cats.find(c => c.id === id)?.name || 'Uncategorized';
const cats = () => [...S.cats].sort((a, b) => a.order - b.order);
const locs = () => [...S.locs].sort((a, b) => a.order - b.order);
const meta = k => S.meta.find(m => m.key === k)?.value;
const status = i => !i.counted ? 'none' : i.qty <= 0 ? 'out' : i.qty <= i.min ? 'low' : 'ok';
const STATUS = { ok: 'In stock', low: 'Low', out: 'Out', none: 'Not counted' };
const suggest = i => Math.max(round(i.desired - i.qty), i.qty <= 0 ? 1 : 0);
const needs = () => items().filter(i => ['low', 'out'].includes(status(i)) && suggest(i) > 0);
const unit = (i, q) => (q === 1 ? ({ Each: 'ea', Pieces: 'pc', Feet: 'ft', Boxes: 'box', Packs: 'pack', Rolls: 'roll', Cans: 'can', Bottles: 'bottle', Sets: 'set', Sticks: 'stick', Pounds: 'lb', Ounces: 'oz', Gallons: 'gal' }[i.unit] || i.unit)
  : ({ Each: 'ea', Pieces: 'pcs', Feet: 'ft', Pounds: 'lb', Ounces: 'oz', Gallons: 'gal' }[i.unit] || i.unit.toLowerCase()));
const qtyText = i => `${i.qty} ${unit(i, i.qty)}`;
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
const byTx = (a, b) => b.seq - a.seq;
const when = ts => new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function matches(i, q) {
  if (!q) return true;
  const hay = [i.name, i.partNumber, i.model, i.manufacturer, catName(i.categoryId), i.subcategory, i.description, i.supplier, i.location, i.dimensions, i.voltage].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}
function parseQty(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
  return round(Number(s));
}
function needQty(v, { zero = false, label = 'quantity' } = {}) {
  const n = parseQty(v);
  if (n === null || (!zero && n === 0)) throw new UserError(`Enter a ${label}${zero ? ' (0 or more)' : ' greater than 0'}.`);
  return n;
}

/* ---------- shared UI ---------- */
function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = ''), bad ? 5000 : 2600);
}
function sheet(html, onReady) {
  const el = $('#sheet');
  el.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}</div>`;
  el.hidden = false;
  onReady && onReady(el.firstElementChild);
}
const closeSheet = () => { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; };
function ask(title, body, yes = 'Confirm', danger = false) {
  return new Promise(res => {
    sheet(`<h2>${esc(title)}</h2><div class="ask">${body}</div>
      <button class="btn ${danger ? 'danger' : 'primary'}" id="yes">${esc(yes)}</button><button class="btn" id="no">Cancel</button>`, p => {
      $('#yes', p).onclick = () => { closeSheet(); res(true); };
      $('#no', p).onclick = () => { closeSheet(); res(false); };
    });
  });
}
function prompt2(title, label, value = '') {
  return new Promise(res => {
    sheet(`<h2>${esc(title)}</h2><form><label>${esc(label)}<input name="v" value="${esc(value)}" autocomplete="off"></label>
      <button class="btn primary">Save</button><button type="button" class="btn" id="no">Cancel</button></form>`, p => {
      $('form', p).onsubmit = e => { e.preventDefault(); const v = e.target.v.value.trim(); closeSheet(); res(v || null); };
      $('#no', p).onclick = () => { closeSheet(); res(null); };
      $('input', p).focus();
    });
  });
}

let busy = false;
/* Run one save at a time, reload, redraw. Returns false if it failed. */
async function save(fn, msg) {
  if (busy) return false;
  busy = true;
  document.body.classList.add('busy');
  try {
    await fn();
    await reload();
    if (msg) toast(msg);
    return true;
  } catch (e) {
    console.warn(e);
    toast(e instanceof UserError ? e.message : 'Could not save: ' + (e?.message || e), true);
    return false;
  } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
}
async function reload() { S = await loadAll(); }
const go = h => { if (location.hash === h) render(); else location.hash = h; };

const badge = i => `<span class="badge ${status(i)}">${STATUS[status(i)]}</span>`;
const row = (i, extra = '') => `<a class="row ${status(i)}" href="#/item/${i.id}">
  <span class="main"><b>${esc(i.name)}</b><small>${esc([i.location, i.partNumber || i.subcategory].filter(Boolean).join(' · '))}${extra}</small></span>
  <span class="qty">${i.counted ? `<b>${i.qty}</b><small>${esc(unit(i, i.qty))}</small>` : '<small>not<br>counted</small>'}</span></a>`;
const list = (arr, empty, fn = row) => arr.length ? `<div class="list">${arr.map(i => fn(i)).join('')}</div>` : `<p class="empty">${empty}</p>`;
const opt = (v, label, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(label)}</option>`;
const qtyField = (name, value = '', label = 'Quantity') => `<label>${label}<span class="stepper">
  <button type="button" data-step="-1" aria-label="Decrease">−</button><input name="${name}" inputmode="decimal" value="${esc(value)}" placeholder="0" autocomplete="off"><button type="button" data-step="1" aria-label="Increase">+</button></span></label>`;

/* Grouped dropdown of items. */
function itemOptions(sel, q = '') {
  const found = items().filter(i => matches(i, q));
  return `<option value="">${found.length ? `Select an item (${found.length})` : 'No matching items'}</option>` + cats().map(c => {
    const g = found.filter(i => i.categoryId === c.id).sort(byName);
    return g.length ? `<optgroup label="${esc(c.name)}">${g.map(i => opt(i.id, `${i.name} — ${i.counted ? qtyText(i) : 'not counted'}`, sel)).join('')}</optgroup>` : '';
  }).join('');
}

/* ---------- screens ---------- */
const V = {};

V.dash = () => {
  const all = items(), counted = all.filter(i => i.counted);
  const low = counted.filter(i => status(i) === 'low').sort(byName), out = counted.filter(i => status(i) === 'out').sort(byName);
  const need = needs();
  const recent = all.filter(i => i.lastUsed).sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 5);
  const open = S.calls.filter(c => c.status === 'open');
  const last = meta('lastBackup') || 0;
  const unsaved = S.tx.length && Date.now() - last > 7 * 864e5;
  const tile = (n, label, cls, href) => `<a class="tile ${cls}" href="${href}"><b>${n}</b><span>${label}</span></a>`;
  const top = (arr, f) => list(arr.slice(0, 6), '') + (arr.length > 6 ? `<a class="more" href="#/inventory?status=${f}">See all ${arr.length}</a>` : '');
  return { title: 'Van Inventory', tab: 'dash', html: `
    <div class="tiles">
      ${tile(counted.length, 'Total items', 'ok', '#/inventory?status=counted')}
      ${tile(low.length, 'Low stock', low.length ? 'low' : 'ok', '#/inventory?status=low')}
      ${tile(out.length, 'Out of stock', out.length ? 'out' : 'ok', '#/inventory?status=out')}
      ${tile(need.length, 'Need restock', out.length ? 'out' : need.length ? 'low' : 'ok', '#/restock')}
    </div>
    ${counted.length ? '' : `<div class="card note"><h2>Start with a van count</h2><p>${all.length} common parts are preloaded. None are marked as on your van yet, so there are no false alerts. Count what you carry, one category at a time.</p><a class="btn primary" href="#/count">Start van count</a></div>`}
    ${open.map(c => `<a class="card call-open" href="#/call/${c.id}"><b>Open service call ${esc(c.ref)}</b><span>${esc(c.customer || 'No name')} · ${c.lines.length} part${c.lines.length === 1 ? '' : 's'} · tap to continue</span></a>`).join('')}
    <form class="search" id="dashSearch"><input type="search" name="q" placeholder="Search inventory" autocomplete="off"></form>
    <div id="dashResults"></div>
    <div class="actions">
      <a href="#/move?type=add">${icon('plus')}Add Inventory</a>
      <a href="#/move?type=remove">${icon('minus')}Remove Inventory</a>
      <a href="#/newcall" class="hot">${icon('wrench')}Service Call</a>
      <a href="#/move?type=receive">${icon('truck')}Receive Stock</a>
      <a href="#/inventory">${icon('box')}View Inventory</a>
      <a href="#/restock">${icon('cart')}Restock List</a>
    </div>
    ${unsaved ? `<a class="card warn" href="#/settings"><b>Back up your data</b><span>${last ? 'Last backup ' + dayKey(last) : 'No backup saved yet'}. Tap to back up.</span></a>` : ''}
    ${out.length ? `<h2 class="h out">Out of stock (${out.length})</h2>${top(out, 'out')}` : ''}
    ${low.length ? `<h2 class="h low">Low stock (${low.length})</h2>${top(low, 'low')}` : ''}
    ${counted.length && !out.length && !low.length ? '<p class="card good">Everything you carry is above its minimum.</p>' : ''}
    <h2 class="h">Recently used</h2>${list(recent, 'Parts you use will show here.')}`,
    ready(root) {
      $('#dashSearch', root).onsubmit = e => { e.preventDefault(); e.target.q.blur(); };
      $('#dashSearch input', root).oninput = e => {
        const q = e.target.value.trim();
        const found = q ? items().filter(i => matches(i, q)).sort(byName) : [];
        $('#dashResults', root).innerHTML = q ? list(found.slice(0, 12), 'No matching items.') + (found.length > 12 ? `<a class="more" href="#/inventory?q=${encodeURIComponent(q)}">See all ${found.length}</a>` : '') : '';
      };
    } };
};

const F = { q: '', cat: '', loc: '', status: '', sort: 'name' };
V.inventory = (_, p) => {
  if ([...p.keys()].length) Object.assign(F, { q: p.get('q') || '', cat: p.get('cat') || '', loc: p.get('loc') || '', status: p.get('status') || '' });
  return { title: 'Inventory', tab: 'inventory', html: `
    <div class="search"><input type="search" id="q" placeholder="Name, part #, maker, category" value="${esc(F.q)}" autocomplete="off"></div>
    <div class="filters">
      <select id="cat" aria-label="Category">${opt('', 'All categories', F.cat)}${cats().map(c => opt(c.id, c.name, F.cat)).join('')}</select>
      <select id="loc" aria-label="Storage location">${opt('', 'All locations', F.loc)}${locs().map(l => opt(l.name, l.name, F.loc)).join('')}${opt('__none', 'No location', F.loc)}</select>
      <select id="status" aria-label="Stock status">${[['', 'All items'], ['counted', 'On my van'], ['ok', 'In stock'], ['low', 'Low stock'], ['out', 'Out of stock'], ['none', 'Not counted']].map(o => opt(o[0], o[1], F.status)).join('')}</select>
      <select id="sort" aria-label="Sort">${[['name', 'A to Z'], ['qty', 'Quantity (high first)'], ['lowest', 'Lowest inventory'], ['recent', 'Recently used'], ['category', 'By category']].map(o => opt(o[0], o[1], F.sort)).join('')}</select>
    </div>
    <div class="two"><a class="btn primary" href="#/new">New item</a><a class="btn" href="#/count">Van count</a></div>
    <div id="results"></div>`,
    ready(root) {
      let limit = 80;
      const level = i => (!i.counted ? Infinity : i.qty / Math.max(i.min, 0.001));
      const draw = () => {
        let a = items().filter(i => matches(i, F.q) && (!F.cat || i.categoryId === F.cat)
          && (!F.loc || (F.loc === '__none' ? !i.location : i.location === F.loc))
          && (!F.status || (F.status === 'counted' ? i.counted : status(i) === F.status)));
        const order = id => S.cats.find(c => c.id === id)?.order ?? 99;
        a.sort({ name: byName, qty: (x, y) => (y.counted - x.counted) || y.qty - x.qty || byName(x, y),
          lowest: (x, y) => (level(x) - level(y)) || byName(x, y), recent: (x, y) => y.lastUsed - x.lastUsed || byName(x, y),
          category: (x, y) => order(x.categoryId) - order(y.categoryId) || x.subcategory.localeCompare(y.subcategory) || byName(x, y) }[F.sort]);
        let prev = null;
        const body = a.slice(0, limit).map(i => {
          let h = '';
          if (F.sort === 'category') { const k = catName(i.categoryId) + ' › ' + i.subcategory; if (k !== prev) h = `<h3>${esc(k)}</h3>`; prev = k; }
          return h + row(i);
        }).join('');
        $('#results', root).innerHTML = `<p class="count">${a.length} item${a.length === 1 ? '' : 's'}</p>` + (a.length ? `<div class="list">${body}</div>` : '<p class="empty">No items match. Clear a filter or add a new item.</p>')
          + (a.length > limit ? `<button class="btn" id="moreBtn">Show more (${a.length - limit})</button>` : '');
        const m = $('#moreBtn', root);
        if (m) m.onclick = () => { limit += 100; draw(); };
      };
      $('#q', root).oninput = e => { F.q = e.target.value; limit = 80; draw(); };
      ['cat', 'loc', 'status', 'sort'].forEach(k => ($('#' + k, root).onchange = e => { F[k] = e.target.value; limit = 80; draw(); }));
      draw();
    } };
};

V.item = id => {
  const i = itemById(id);
  if (!i || i.deleted) return V.missing();
  const hist = S.tx.filter(t => t.itemId === id).sort(byTx);
  const info = [['Category', catName(i.categoryId)], ['Subcategory', i.subcategory], ['Location', i.location], ['Manufacturer', i.manufacturer], ['Model', i.model], ['Part number', i.partNumber],
    ['Supplier', i.supplier], ['Voltage rating', i.voltage], ['Dimensions', i.dimensions], ['Description', i.description], ['Notes', i.notes]].filter(x => x[1]);
  return { title: 'Item', tab: 'inventory', back: true, html: `
    <div class="card hero ${status(i)}"><h2>${esc(i.name)}</h2>
      <div class="big">${i.counted ? i.qty : '—'} <small>${esc(i.unit)}</small></div>${badge(i)}
      <p>Minimum ${i.min} · Restock to ${i.desired}${i.ordered ? ` · ${i.ordered.qty} on order` : ''}</p></div>
    <div class="three"><a class="btn good" href="#/move?type=add&item=${id}">Add</a><a class="btn danger" href="#/move?type=remove&item=${id}">Remove</a><a class="btn" href="#/move?type=adjust&item=${id}">Adjust</a></div>
    ${i.cyl ? `<h2 class="h">Cylinders</h2>${i.cylinders.length ? `<div class="list">${i.cylinders.map(c => `<a class="row" href="#/move?type=adjust&item=${id}&cyl=${c.id}"><span class="main"><b>${esc(c.tag)}</b><small>${c.tare ? `Tare ${c.tare} lb · gross ${round(c.tare + c.weight)} lb` : 'No tare recorded'} · tap to weigh in</small></span><span class="qty"><b>${c.weight}</b><small>lb</small></span></a>`).join('')}</div>` : '<p class="empty">No cylinders yet. Tap Add to enter your first one.</p>'}${i.cylinders.some(c => c.weight === 0) ? '<button class="btn" id="empties">Remove empty cylinders</button>' : ''}` : ''}
    <dl class="card">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <div class="two"><a class="btn primary" href="#/edit/${id}">Edit item</a><button class="btn" id="dup">Duplicate</button></div>
    <div class="two">${i.counted && i.qty === 0 ? '<button class="btn" id="untrack">I don’t carry this</button>' : ''}<button class="btn danger-text" id="del">Delete item</button></div>
    <h2 class="h">History</h2>${txList(hist.slice(0, 15))}${hist.length > 15 ? `<a class="more" href="#/history?item=${id}">All ${hist.length} entries</a>` : ''}`,
    ready(root) {
      $('#del', root).onclick = async () => {
        if (!await ask('Delete item?', `<p><b>${esc(i.name)}</b> will leave your inventory. Its history stays, and you can restore it from Settings.</p>`, 'Delete', true)) return;
        if (await save(() => api.deleteItem(id), 'Item deleted')) go('#/inventory');
      };
      const em = $('#empties', root);
      if (em) em.onclick = async () => { if (await ask('Remove empty cylinders?', '<p>Their history stays.</p>', 'Remove') && await save(() => api.removeEmptyCylinders(id), 'Removed')) render(true); };
      $('#dup', root).onclick = () => go('#/new?from=' + id);
      const u = $('#untrack', root);
      if (u) u.onclick = () => save(() => api.untrack(id), 'Marked as not carried').then(ok => ok && render());
    } };
};

function txList(arr) {
  if (!arr.length) return '<p class="empty">No transactions yet.</p>';
  return `<div class="list">${arr.map(t => `<button class="row tx" data-tx="${t.id}">
    <span class="main"><b>${esc(t.itemName)}</b><small>${typeLabel(t.type)}${t.callRef ? ' ' + esc(t.callRef) : ''}${t.cylinderTag ? ' · ' + esc(t.cylinderTag) : ''}${S.tx.some(x => x.reverses === t.id) ? ' · <em>reversed</em>' : ''}</small><small>${when(t.ts)}${t.notes ? ' · ' + esc(t.notes) : ''}</small></span>
    <span class="qty"><b class="${t.qty < 0 ? 'neg' : 'pos'}">${t.qty > 0 ? '+' : ''}${t.qty}</b><small>${t.prev} → ${t.next}</small></span></button>`).join('')}</div>`;
}
function txDetail(id) {
  const t = S.tx.find(x => x.id === id);
  const done = S.tx.some(x => x.reverses === id);
  const canReverse = !done && !['delete', 'restore', 'correction'].includes(t.type) && t.qty !== 0 && itemById(t.itemId) && !itemById(t.itemId).deleted;
  const rows = [['Date', dayKey(t.ts)], ['Time', new Date(t.ts).toLocaleTimeString()], ['Item', t.itemName], ['Category', t.categoryName], ['Type', typeLabel(t.type)], ['Change', (t.qty > 0 ? '+' : '') + t.qty + ' ' + t.unit],
    ['Previous quantity', t.prev], ['New quantity', t.next], ['Service call', t.callRef], ['Cylinder', t.cylinderTag], ['Notes', t.notes]].filter(x => x[1] !== '' && x[1] != null);
  sheet(`<h2>Transaction</h2><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${canReverse ? '<button class="btn danger" id="rev">Reverse this entry</button><p class="hint">Adds a correcting entry. The original stays in history.</p>' : done ? '<p class="hint">Already reversed.</p>' : ''}
    ${t.callId ? `<a class="btn" id="callLink" href="#/call/${t.callId}">View service call</a>` : ''}
    <button class="btn" id="no">Close</button>`, p => {
    $('#no', p).onclick = closeSheet;
    const c = $('#callLink', p); if (c) c.onclick = closeSheet;
    const r = $('#rev', p);
    if (r) r.onclick = async () => {
      if (!await ask('Reverse entry?', `<p>${esc(t.itemName)}: this applies <b>${-t.qty > 0 ? '+' : ''}${-t.qty}</b> ${esc(t.unit)}.</p>`, 'Reverse it')) return;
      if (await save(() => api.reverse(id), 'Correction recorded')) render();
    };
  });
}

const H = { from: '', to: '', item: '', cat: '', type: '', call: '' };
V.history = (_, p) => {
  if ([...p.keys()].length) Object.keys(H).forEach(k => (H[k] = p.get(k) || ''));
  const usedItems = [...new Map(S.tx.map(t => [t.itemId, t.itemName]))].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }));
  const calls = S.calls.filter(c => c.status === 'done').sort((a, b) => b.number - a.number);
  const active = Object.values(H).filter(Boolean).length;
  return { title: 'Transactions', tab: 'history', html: `
    <a class="btn primary" href="#/move?type=remove">New transaction</a>
    <details class="card" ${active ? 'open' : ''}><summary>Filters${active ? ` (${active} on)` : ''}</summary>
      <div class="two"><label>From<input type="date" data-h="from" value="${H.from}"></label><label>To<input type="date" data-h="to" value="${H.to}"></label></div>
      <label>Item<select data-h="item">${opt('', 'All items', H.item)}${usedItems.map(([id, n]) => opt(id, n, H.item)).join('')}</select></label>
      <label>Category<select data-h="cat">${opt('', 'All categories', H.cat)}${cats().map(c => opt(c.id, c.name, H.cat)).join('')}</select></label>
      <label>Type<select data-h="type">${opt('', 'All types', H.type)}${Object.entries(TYPES).map(([k, v]) => opt(k, v, H.type)).join('')}</select></label>
      <label>Service call<select data-h="call">${opt('', 'All', H.call)}${calls.map(c => opt(c.id, `${c.ref} ${c.customer}`, H.call)).join('')}</select></label>
      <button class="btn" id="clear">Clear filters</button></details>
    <div id="results"></div>`,
    ready(root) {
      let limit = 60;
      const draw = () => {
        const a = S.tx.filter(t => (!H.from || dayKey(t.ts) >= H.from) && (!H.to || dayKey(t.ts) <= H.to) && (!H.item || t.itemId === H.item)
          && (!H.cat || t.categoryId === H.cat) && (!H.type || t.type === H.type) && (!H.call || t.callId === H.call)).sort(byTx);
        $('#results', root).innerHTML = `<p class="count">${a.length} entr${a.length === 1 ? 'y' : 'ies'}</p>${txList(a.slice(0, limit))}` + (a.length > limit ? '<button class="btn" id="moreBtn">Show more</button>' : '');
        const m = $('#moreBtn', root); if (m) m.onclick = () => { limit += 100; draw(); };
      };
      $$('[data-h]', root).forEach(el => (el.onchange = () => { H[el.dataset.h] = el.value; draw(); }));
      $('#clear', root).onclick = () => { Object.keys(H).forEach(k => (H[k] = '')); history.replaceState(null, '', '#/history'); render(); };
      draw();
    } };
};

/* Add / Remove / Adjust / Receive */
V.move = (_, p) => {
  let type = p.get('type') || 'remove';
  const opId = uid();
  const chosen = p.get('item') || '';
  return { title: type === 'receive' ? 'Receive Stock' : 'Update Stock', tab: 'history', back: true, html: `
    <form id="move" class="card" novalidate>
      <div class="seg" role="group" aria-label="Action">${[['add', 'Add Stock'], ['remove', 'Remove Stock'], ['adjust', 'Adjust'], ['receive', 'Receive']].map(([k, v]) => `<button type="button" data-type="${k}" class="${k === type ? 'on' : ''}">${v}</button>`).join('')}</div>
      <label>Find<input type="search" id="find" placeholder="Type to narrow the list" autocomplete="off"></label>
      <label>Item<select name="item">${itemOptions(chosen)}</select></label>
      <div id="extra"></div>
      <label>Notes (optional)<input name="notes" autocomplete="off"></label>
      <div id="preview" class="preview"></div>
      <button class="btn primary big-btn">Submit</button>
    </form>
    <p class="hint">Not in the list? <a href="#/new">Create a new item</a>.</p>`,
    ready(root) {
      const form = $('#move', root);
      const current = () => itemById(form.item.value);
      const weighing = () => form.mode?.value === 'gross';
      const amounts = () => {
        const i = current(); if (!i) return null;
        const cyl = i.cyl && form.cyl ? i.cylinders.find(c => c.id === form.cyl.value) : null;
        const base = i.cyl ? (cyl ? cyl.weight : 0) : i.counted ? i.qty : 0;
        let q = parseQty(form.qty.value);
        if (q !== null && form.oz) q = round(q + (parseQty(form.oz.value) || 0) / 16);
        if (q === null && form.oz && parseQty(form.oz.value) !== null) q = round(parseQty(form.oz.value) / 16);
        if (q === null) return { i, cyl, base, next: null };
        if (type === 'adjust' && weighing()) {
          if (!cyl?.tare) return { i, cyl, base, next: null, problem: 'This cylinder has no tare weight. Enter the remaining pounds instead.' };
          q = round(q - cyl.tare);
        }
        const next = type === 'adjust' ? q : round(type === 'remove' ? base - q : base + q);
        return { i, cyl, base, q, next };
      };
      const preview = () => {
        const a = amounts();
        $('#preview', root).innerHTML = !a ? '' : a.problem ? `<span class="neg">${a.problem}</span>` : a.next === null ? `On hand: <b>${a.base}</b> ${esc(a.i.unit)}`
          : a.next < 0 ? `<span class="neg">Only ${a.base} on hand. Stock cannot go below zero.</span>` : `${a.base} → <b>${a.next}</b> ${esc(a.i.unit)}${a.cyl ? ' in ' + esc(a.cyl.tag) : ''}`;
      };
      const extra = () => {
        const i = current(), keep = form.qty?.value || '';
        let h = '';
        const incoming = type === 'add' || type === 'receive';
        if (i?.cyl) {
          const sel = p.get('cyl') || (i.cylinders.length === 1 && !incoming ? i.cylinders[0].id : '');
          h += `<p class="caution">${esc(i.description)}</p><label>Cylinder<select name="cyl">${incoming ? opt('__new', 'New cylinder', sel || '__new') : opt('', 'Select a cylinder', sel)}${i.cylinders.map(c => opt(c.id, `${c.tag} — ${c.weight} lb`, sel)).join('')}</select></label><div id="newCyl" class="two"></div>`;
          if (type === 'adjust') h += `<label>I am entering<select name="mode">${opt('net', 'Remaining refrigerant (lb)')}${opt('gross', 'Scale reading incl. cylinder (lb)')}</select></label>`;
          h += `<div class="two">${qtyField('qty', keep, type === 'adjust' ? 'Pounds' : type === 'remove' ? 'Pounds used' : 'Pounds of refrigerant')}${qtyField('oz', '', '+ Ounces')}</div>`;
        } else h += qtyField('qty', keep, type === 'adjust' ? 'New total on hand' : 'Quantity');
        $('#extra', root).innerHTML = h;
        const newCyl = () => {
          const box = $('#newCyl', root);
          if (box) box.innerHTML = form.cyl.value === '__new' ? '<label>Cylinder ID<input name="tag" placeholder="e.g. Jug 2" autocomplete="off"></label><label>Tare lb (optional)<input name="tare" inputmode="decimal"></label>' : '';
        };
        if (i?.cyl) { newCyl(); form.cyl.addEventListener('change', newCyl); }
        preview();
      };
      $('.seg', root).onclick = e => {
        const b = e.target.closest('[data-type]'); if (!b) return;
        type = b.dataset.type;
        $$('.seg button', root).forEach(x => x.classList.toggle('on', x === b));
        extra();
      };
      $('#find', root).oninput = e => {
        const q = e.target.value.trim();
        const found = items().filter(i => matches(i, q));
        form.item.innerHTML = itemOptions(q && found.length === 1 ? found[0].id : form.item.value, q);
        extra();
      };
      $('#find', root).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
      form.item.onchange = extra;
      form.addEventListener('input', preview);
      form.addEventListener('change', preview);
      form.onsubmit = async e => {
        e.preventDefault();
        if (busy || form.dataset.sent) return;
        form.dataset.sent = '1';
        try {
          const i = current();
          if (!i) throw new UserError('Select an item.');
          const a = amounts();
          if (a.problem) throw new UserError(a.problem);
          if (parseQty(form.qty.value) === null && !(form.oz && parseQty(form.oz.value) !== null)) needQty('', { zero: type === 'adjust' });
          if (type !== 'adjust' && !(a.q > 0)) needQty('');
          if (a.next < 0) throw new UserError(`Only ${a.base} on hand. Stock cannot go below zero.`);
          const change = { itemId: i.id, type, notes: form.notes.value.trim() };
          if (type === 'adjust') change.setTo = a.next; else change.delta = type === 'remove' ? -a.q : a.q;
          if (i.cyl) {
            if (form.cyl.value === '__new') change.newCylinder = { tag: form.tag.value.trim(), tare: parseQty(form.tare.value) || 0 };
            else change.cylinderId = form.cyl.value;
          }
          const diff = Math.abs(a.next - a.base);
          const major = i.counted && diff > 0 && (type === 'adjust' ? (diff >= 5 || diff >= a.base * 0.5) : type === 'remove' && diff >= 10 && diff >= a.base * 0.5);
          if (major && !await ask('Large change. Is this right?', `<p><b>${esc(i.name)}</b></p><p class="big">${a.base} → ${a.next} <small>${esc(i.unit)}</small></p>`, 'Yes, save it')) { delete form.dataset.sent; return; }
          if (await save(() => api.change(opId, change))) {
            const n = itemById(i.id);
            toast(`Saved. ${n.name}: ${qtyText(n)}${status(n) === 'ok' ? '' : ' — ' + STATUS[status(n)].toUpperCase()}`, status(n) === 'out');
            history.length > 1 ? history.back() : go('#/');
          } else delete form.dataset.sent;
        } catch (err) { delete form.dataset.sent; toast(err.message, true); }
      };
      extra();
    } };
};

V.edit = id => itemForm(itemById(id));
V.new = (_, p) => {
  const src = p.get('from') && itemById(p.get('from'));
  return itemForm(null, src ? { ...src, id: undefined, name: src.name + ' (copy)', partNumber: '' } : null);
};
function itemForm(existing, preset) {
  if (existing?.deleted) return V.missing();
  const i = existing || Object.assign(blankItem(), preset || { categoryId: cats()[0].id });
  const opId = uid();
  const field = (n, label, v = i[n], extra = '') => `<label>${label}<input name="${n}" value="${esc(v)}" autocomplete="off" ${extra}></label>`;
  const baseQty = existing?.counted ? i.qty : null;
  return { title: existing ? 'Edit Item' : 'New Item', tab: 'inventory', back: true, html: `
    <form id="edit" class="card" novalidate>
      ${field('name', 'Item name *')}
      <label>Category *<select name="categoryId">${cats().map(c => opt(c.id, c.name, i.categoryId)).join('')}</select></label>
      <label>Subcategory *<input name="subcategory" list="subs" value="${esc(i.subcategory)}" autocomplete="off" placeholder="Pick or type"></label><datalist id="subs"></datalist>
      <div id="subchips" class="chips"></div>
      ${i.cyl ? '<p class="hint">Quantity comes from the cylinder weights.</p>' : field('qty', 'Current quantity', baseQty ?? (existing ? '' : '0'), 'inputmode="decimal" placeholder="Leave blank if not carried"')}
      <div class="two">${field('min', 'Minimum *', i.min, 'inputmode="decimal"')}${field('desired', 'Restock to *', i.desired, 'inputmode="decimal"')}</div>
      <label>Unit *<select name="unit" ${i.cyl ? 'disabled' : ''}>${[...new Set([...UNITS, i.unit])].map(u => opt(u, u, i.unit)).join('')}</select></label>
      <label>Storage location *<select name="location">${opt('', 'Not assigned', i.location)}${locs().map(l => opt(l.name, l.name, i.location)).join('')}</select></label>
      ${field('manufacturer', 'Manufacturer')}${field('model', 'Model number')}${field('partNumber', 'Part number')}${field('supplier', 'Supplier')}
      <div class="two">${field('voltage', 'Voltage rating', i.voltage, 'placeholder="e.g. 440V"')}${field('dimensions', 'Dimensions / size', i.dimensions)}</div>
      ${field('description', 'Description')}
      <label>Notes<textarea name="notes" rows="3">${esc(i.notes)}</textarea></label>
      <button class="btn primary big-btn">Save item</button>
    </form>`,
    ready(root) {
      const form = $('#edit', root);
      const subs = () => {
        const c = S.cats.find(x => x.id === form.categoryId.value);
        $('#subs', root).innerHTML = c.subs.map(s => `<option value="${esc(s)}">`).join('');
        $('#subchips', root).innerHTML = c.subs.map(s => `<button type="button" class="${s === form.subcategory.value ? 'on' : ''}" data-sub="${esc(s)}">${esc(s)}</button>`).join('');
      };
      form.categoryId.onchange = () => { form.subcategory.value = ''; subs(); };
      $('#subchips', root).onclick = e => { const b = e.target.closest('[data-sub]'); if (b) { form.subcategory.value = b.dataset.sub; subs(); } };
      subs();
      form.onsubmit = async e => {
        e.preventDefault();
        try {
          const data = { id: existing?.id, cyl: i.cyl };
          $$('input[name],select[name],textarea[name]', form).forEach(el => { if (el.name !== 'qty') data[el.name] = el.value.trim(); });
          if (!data.name) throw new UserError('Enter the item name.');
          if (!data.subcategory) throw new UserError('Choose or type a subcategory.');
          data.min = needQty(data.min, { zero: true, label: 'minimum' });
          data.desired = needQty(data.desired, { zero: true, label: 'restock-to amount' });
          if (data.desired < data.min) throw new UserError('"Restock to" cannot be lower than the minimum.');
          const raw = form.qty ? form.qty.value.trim() : '';
          const qty = raw === '' ? null : needQty(raw, { zero: true });
          if (raw === '' && baseQty !== null && form.qty) throw new UserError('Enter the current quantity (use 0 if none).');
          if (baseQty !== null && qty !== null && Math.abs(qty - baseQty) >= 5 && !await ask('Change quantity?', `<p class="big">${baseQty} → ${qty}</p><p>This is logged as an adjustment.</p>`, 'Yes, save it')) return;
          let newId;
          if (await save(async () => { newId = await api.saveItem(opId, data, qty, baseQty); }, 'Item saved')) {
            existing ? history.back() : (location.replace('#/item/' + newId));
          }
        } catch (err) { toast(err.message, true); }
      };
    } };
}

V.count = (_, p) => {
  const cat = p.get('cat') || cats()[0].id;
  const opId = uid();
  const a = items().filter(i => i.categoryId === cat && !i.cyl).sort((x, y) => x.subcategory.localeCompare(y.subcategory) || byName(x, y));
  const cylItems = items().filter(i => i.categoryId === cat && i.cyl);
  let sub = null;
  return { title: 'Van Count', tab: 'inventory', back: true, html: `
    <label class="card">Category<select id="cc">${cats().map(c => opt(c.id, `${c.name} (${items().filter(i => i.categoryId === c.id && i.counted).length}/${items().filter(i => i.categoryId === c.id).length} counted)`, cat)).join('')}</select></label>
    <p class="hint">Type only what you carry. Blank rows are skipped. Enter 0 for something you carry but are out of. Check Min and Target while you are here.</p>
    ${cylItems.map(i => `<a class="card call-open" href="#/move?type=add&item=${i.id}"><b>${esc(i.name)}</b><span>Tracked by weight. Tap to add a cylinder.</span></a>`).join('')}
    <form id="count" novalidate>${a.map(i => {
      const h = i.subcategory !== sub ? `<h3>${esc((sub = i.subcategory))}</h3>` : '';
      return `${h}<div class="countrow" data-id="${i.id}"><b>${esc(i.name)}</b><small>${esc(i.unit)}${i.counted ? ' · now ' + i.qty : ''}</small>
        <label>On van<input data-f="qty" inputmode="decimal" placeholder="${i.counted ? i.qty : '—'}"></label><label>Min<input data-f="min" inputmode="decimal" value="${i.min}"></label><label>Target<input data-f="desired" inputmode="decimal" value="${i.desired}"></label></div>`;
    }).join('')}
    <div class="sticky"><button class="btn primary big-btn">Save counts</button></div></form>`,
    ready(root) {
      $('#cc', root).onchange = e => location.replace('#/count?cat=' + e.target.value);
      $('#count', root).onsubmit = async e => {
        e.preventDefault();
        try {
          const changes = [], limits = [];
          $$('.countrow', root).forEach(r => {
            const i = itemById(r.dataset.id);
            const val = f => $(`[data-f="${f}"]`, r).value.trim();
            const min = needQty(val('min'), { zero: true, label: `minimum for ${i.name}` });
            const des = needQty(val('desired'), { zero: true, label: `target for ${i.name}` });
            if (des < min) throw new UserError(`${i.name}: target cannot be lower than minimum.`);
            if (min !== i.min || des !== i.desired) limits.push([i.id, min, des]);
            if (val('qty') !== '') changes.push({ itemId: i.id, type: i.counted ? 'adjust' : 'count', setTo: needQty(val('qty'), { zero: true, label: `count for ${i.name}` }), notes: 'Van count' });
          });
          if (!changes.length && !limits.length) throw new UserError('Nothing entered yet.');
          const big = changes.filter(c => c.type === 'adjust' && Math.abs(c.setTo - itemById(c.itemId).qty) >= 5);
          if (big.length && !await ask('Check large changes', big.map(c => `<p>${esc(itemById(c.itemId).name)}: <b>${itemById(c.itemId).qty} → ${c.setTo}</b></p>`).join(''), 'Yes, save')) return;
          if (await save(async () => {
            for (const l of limits) await api.setThresholds(...l);
            if (changes.length) await api.batch(opId, changes);
          }, `Saved ${changes.length} count${changes.length === 1 ? '' : 's'}`)) render();
        } catch (err) { toast(err.message, true); }
      };
    } };
};

/* ---------- service calls ---------- */
V.calls = () => {
  const open = S.calls.filter(c => c.status === 'open').sort((a, b) => b.number - a.number);
  const done = S.calls.filter(c => c.status === 'done').sort((a, b) => b.number - a.number);
  const card = c => `<a class="row" href="#/call/${c.id}"><span class="main"><b>${esc(c.ref)} ${esc(c.customer || 'Service call')}</b><small>${when(c.finishedAt || c.startedAt)}</small></span><span class="qty"><b>${c.lines.length}</b><small>part${c.lines.length === 1 ? '' : 's'}</small></span></a>`;
  return { title: 'Service Calls', tab: 'calls', html: `<a class="btn primary big-btn" href="#/newcall">Start new service call</a>
    ${open.length ? `<h2 class="h low">In progress</h2>${list(open, '', card)}` : ''}<h2 class="h">Previous calls</h2>${list(done, 'Finished calls will show here.', card)}` };
};
V.newcall = () => ({ title: 'New Service Call', tab: 'calls', back: true, html: `
  <form id="nc" class="card"><label>Customer or job ID (optional)<input name="customer" autocomplete="off" placeholder="e.g. Smith, 123 Oak St"></label>
  <label>Notes (optional)<input name="notes" autocomplete="off"></label><button class="btn primary big-btn">Start call</button></form>`,
  ready(root) {
    $('#nc', root).onsubmit = async e => {
      e.preventDefault();
      let id;
      if (await save(async () => { id = await api.newCall(e.target.customer.value.trim(), e.target.notes.value.trim()); })) location.replace('#/call/' + id);
    };
  } });

/* A line is short when the van record has less than the quantity entered. */
function onHand(l) {
  const i = itemById(l.itemId);
  if (!i || i.deleted) return 0;
  if (i.cyl) return i.cylinders.find(c => c.id === l.cylinderId)?.weight ?? 0;
  return i.counted ? i.qty : 0;
}
const lineName = l => { const i = itemById(l.itemId); const c = i?.cylinders?.find(x => x.id === l.cylinderId); return (i ? i.name : 'Deleted item') + (c ? ` (${c.tag})` : ''); };

V.call = id => {
  const call = S.calls.find(c => c.id === id);
  if (!call) return V.missing();
  if (call.status === 'done') {
    const tx = S.tx.filter(t => t.callId === id).sort(byTx);
    return { title: 'Service Call ' + call.ref, tab: 'calls', back: true, html: `
      <div class="card"><h2>${esc(call.customer || 'Service call')}</h2><p>Finished ${when(call.finishedAt)}</p>${call.notes ? `<p>${esc(call.notes)}</p>` : ''}</div>
      <h2 class="h">Materials used</h2><div class="list">${tx.filter(t => t.type === 'service').map(t => `<div class="row"><span class="main"><b>${esc(t.itemName)}</b><small>${esc(t.cylinderTag)}</small></span><span class="qty"><b>${-t.qty}</b><small>${esc(t.unit)}</small></span></div>`).join('')}</div>
      <h2 class="h">Stock record</h2><p class="hint">Tap an entry to reverse it if it was wrong.</p>${txList(tx)}` };
  }
  const short = call.lines.filter(l => l.qty > onHand(l));
  return { title: 'Service Call ' + call.ref, tab: 'calls', back: true, html: `
    <div class="card"><h2>${esc(call.customer || 'Service call ' + call.ref)}</h2><button class="link" id="rename">Edit name or job ID</button></div>
    <div class="search"><input type="search" id="q" placeholder="Search for a part you used" autocomplete="off"></div>
    <div id="found"></div>
    <h2 class="h">Parts used (${call.lines.length})</h2>
    ${call.lines.length ? `<div class="list">${call.lines.map((l, n) => `<div class="line ${l.qty > onHand(l) ? 'out' : ''}">
      <b>${esc(lineName(l))}</b>
      <div><span class="stepper small"><button data-dec="${n}" aria-label="Less">−</button><input data-line="${n}" inputmode="decimal" value="${l.qty}"><button data-inc="${n}" aria-label="More">+</button></span>
      <small>${esc(itemById(l.itemId)?.unit || '')}</small><button class="link danger-text" data-rm="${n}">Remove</button></div>
      ${l.qty > onHand(l) ? `<p class="neg">Only ${onHand(l)} on record. <a href="#/move?type=adjust&item=${l.itemId}${l.cylinderId ? '&cyl=' + l.cylinderId : ''}">Fix the count</a></p>` : ''}</div>`).join('')}</div>` : '<p class="empty">Search above, then tap a part to add it.</p>'}
    <button class="btn primary big-btn" id="review" ${call.lines.length ? '' : 'disabled'}>Review and finish</button>
    <button class="btn danger-text" id="discard">Discard this call</button>`,
    ready(root) {
      const change = fn => save(() => api.updateCall(id, fn)).then(ok => { if (ok) render(true); });
      const addLine = async itemId => {
        const i = itemById(itemId);
        let cylinderId = null;
        if (i.cyl) {
          if (!i.cylinders.length) return toast('Add a cylinder for this refrigerant first (Inventory → item → Add).', true);
          cylinderId = i.cylinders.length === 1 ? i.cylinders[0].id : await new Promise(res => sheet(`<h2>Which cylinder?</h2>${i.cylinders.map(c => `<button class="btn" data-c="${c.id}">${esc(c.tag)} — ${c.weight} lb</button>`).join('')}<button class="btn" data-c="">Cancel</button>`,
            p => (p.onclick = e => { const b = e.target.closest('[data-c]'); if (b) { closeSheet(); res(b.dataset.c || null); } })));
          if (!cylinderId) return;
        }
        change(c => {
          const l = c.lines.find(x => x.itemId === itemId && x.cylinderId === cylinderId);
          if (l) l.qty = round(l.qty + 1); else c.lines.push({ itemId, cylinderId, qty: 1 });
        });
      };
      const q = $('#q', root);
      const drawFound = () => {
        const v = q.value.trim();
        const used = items().filter(i => i.lastUsed).sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 4);
        const found = v ? items().filter(i => matches(i, v)).sort((a, b) => b.counted - a.counted || byName(a, b)).slice(0, 15) : used;
        $('#found', root).innerHTML = found.length ? `${v ? '' : '<p class="count">Recently used</p>'}<div class="list">${found.map(i => `<button class="row ${status(i)}" data-add="${i.id}"><span class="main"><b>${esc(i.name)}</b><small>${i.counted ? qtyText(i) + ' on van' : 'not counted'}</small></span><span class="addmark">+ Add</span></button>`).join('')}</div>` : v ? '<p class="empty">No matching parts.</p>' : '';
      };
      q.oninput = drawFound;
      q.onkeydown = e => { if (e.key === 'Enter') q.blur(); };
      drawFound();
      $('#found', root).onclick = e => { const b = e.target.closest('[data-add]'); if (b) addLine(b.dataset.add); };
      root.onclick = e => {
        const b = e.target.closest('[data-inc],[data-dec],[data-rm]'); if (!b) return;
        const n = +(b.dataset.inc ?? b.dataset.dec ?? b.dataset.rm);
        change(c => {
          if (b.dataset.rm !== undefined) c.lines.splice(n, 1);
          else c.lines[n].qty = Math.max(round(c.lines[n].qty + (b.dataset.inc !== undefined ? 1 : -1)), Math.min(c.lines[n].qty, 1));
        });
      };
      $$('[data-line]', root).forEach(el => (el.onchange = () => {
        const v = parseQty(el.value);
        if (!v) { toast('Enter a quantity greater than 0.', true); return render(true); }
        change(c => (c.lines[+el.dataset.line].qty = v));
      }));
      $('#rename', root).onclick = async () => { const v = await prompt2('Customer or job ID', 'Name', call.customer); if (v !== null) change(c => (c.customer = v)); };
      $('#discard', root).onclick = async () => {
        if (await ask('Discard call?', '<p>No stock will be deducted.</p>', 'Discard', true) && await save(() => api.discardCall(id), 'Call discarded')) go('#/calls');
      };
      $('#review', root).onclick = async () => {
        const fresh = S.calls.find(c => c.id === id);
        const bad = fresh.lines.filter(l => l.qty > onHand(l));
        if (bad.length) return toast(`Fix the count first: ${bad.map(lineName).join(', ')}`, true);
        const body = `<p>${esc(fresh.ref)} ${esc(fresh.customer)}</p><table>${fresh.lines.map(l => { const have = onHand(l); return `<tr><td>${esc(lineName(l))}</td><td><b>${l.qty}</b> ${esc(itemById(l.itemId).unit)}</td><td>${have} → ${round(have - l.qty)}</td></tr>`; }).join('')}</table>`;
        if (await ask('Finish service call?', body, 'Finish and deduct') && await save(() => api.finishCall(id), 'Call finished. Stock updated.')) render();
      };
    } };
};

/* ---------- restocking ---------- */
function restockText() {
  const a = needs().sort((x, y) => (x.supplier || '').localeCompare(y.supplier || '') || x.categoryId.localeCompare(y.categoryId) || byName(x, y));
  let group = null;
  return `Restock list ${dayKey(Date.now())}\n` + a.map(i => {
    const g = i.supplier || catName(i.categoryId);
    const h = g !== group ? `\n${(group = g).toUpperCase()}\n` : '';
    return `${h}[ ] ${suggest(i)} ${unit(i, suggest(i))} — ${i.name}${i.partNumber ? ' (PN ' + i.partNumber + ')' : ''}${i.ordered ? ' [ordered ' + i.ordered.qty + ']' : ''}`;
  }).join('\n');
}
V.restock = () => {
  const a = needs();
  const extra = items().filter(i => i.ordered && !a.includes(i));
  const all = [...a, ...extra];
  const block = i => `<div class="restock ${status(i)}" data-id="${i.id}">
    <div class="top"><a href="#/item/${i.id}"><b>${esc(i.name)}</b><small>${esc(catName(i.categoryId))}${i.supplier ? ' · ' + esc(i.supplier) : ''}</small></a>${badge(i)}</div>
    <div class="nums"><span>Have<b>${i.qty}</b></span><span>Min<b>${i.min}</b></span><span>Want<b>${i.desired}</b></span><span class="order">Order<b>${suggest(i)}</b></span></div>
    <label class="check"><input type="checkbox" data-ordered ${i.ordered ? 'checked' : ''}> Ordered${i.ordered ? ` (${i.ordered.qty} on ${dayKey(i.ordered.date)})` : ''}</label>
    <div class="recv"><label>Qty received${i.cyl ? ' (lb, new cylinder)' : ''}<input inputmode="decimal" data-recv value="${i.ordered ? i.ordered.qty : suggest(i)}"></label><button class="btn good" data-receive data-op="${uid()}">Mark received</button></div></div>`;
  return { title: 'Restocking', tab: 'restock', html: `
    ${all.length ? `<div class="two"><button class="btn primary" id="review">Review list</button><a class="btn" href="#/move?type=receive">Receive other</a></div>` : ''}
    ${cats().map(c => { const g = all.filter(i => i.categoryId === c.id).sort(byName); return g.length ? `<h2 class="h">${esc(c.name)} (${g.length})</h2>${g.map(block).join('')}` : ''; }).join('')}
    ${all.length ? '' : `<p class="card good">Nothing needs restocking.${items().some(i => i.counted) ? '' : ' Do a van count to start getting alerts.'}</p><a class="btn" href="#/move?type=receive">Receive stock</a>`}
    <p class="hint">Items appear here when the quantity is at or below the minimum.</p>`,
    ready(root) {
      $$('[data-ordered]', root).forEach(c => (c.onchange = () => {
        const id = c.closest('[data-id]').dataset.id, i = itemById(id);
        const q = parseQty($('[data-recv]', c.closest('[data-id]')).value) || suggest(i);
        save(() => api.setOrdered(id, c.checked ? q : 0)).then(() => render(true));
      }));
      $$('[data-receive]', root).forEach(b => (b.onclick = async () => {
        const box = b.closest('[data-id]'), i = itemById(box.dataset.id);
        const q = parseQty($('[data-recv]', box).value);
        if (!q) return toast('Enter the quantity received.', true);
        const change = { itemId: i.id, type: 'receive', delta: q, notes: 'Restock received' };
        if (i.cyl) change.newCylinder = {};
        b.disabled = true;
        if (await save(() => api.change(b.dataset.op, change))) { toast(`Received ${q}. ${i.name}: now ${itemById(i.id).qty}`); render(true); }
        else b.disabled = false;
      }));
      const r = $('#review', root);
      if (r) r.onclick = () => {
        const text = restockText();
        sheet(`<h2>Supply house list</h2><pre>${esc(text)}</pre><button class="btn primary" id="share">Share or copy</button><button class="btn" id="no">Close</button>`, p => {
          $('#no', p).onclick = closeSheet;
          $('#share', p).onclick = async () => {
            try {
              if (navigator.share) await navigator.share({ title: 'Restock list', text });
              else { await navigator.clipboard.writeText(text); toast('Copied'); }
            } catch (e) { if (e.name !== 'AbortError') toast('Could not share. Press and hold the list to copy it.', true); }
          };
        });
      };
    } };
};

/* ---------- settings, backup ---------- */
V.settings = () => {
  const last = meta('lastBackup');
  return { title: 'Settings and Backup', tab: '', back: true, html: `
    <div class="card"><h2>Backup</h2><p>Your data is saved automatically <b>on this iPhone only</b>. Nothing is uploaded to any cloud. ${last ? `Last backup file made ${when(last)}.` : '<b>You have not made a backup yet.</b>'}</p>
      <button class="btn primary" id="backup">Back up all data</button><p class="hint">Choose “Save to Files” → iCloud Drive, or email it to yourself, so a copy exists off the phone.</p>
      <label class="btn file">Restore from backup<input type="file" id="restore" accept=".json,application/json"></label><p id="persist" class="hint"></p></div>
    <div class="card"><h2>Export</h2><button class="btn" data-x="inv">Inventory (CSV)</button><button class="btn" data-x="tx">Transaction history (CSV)</button><button class="btn" data-x="xlsx">Excel workbook (inventory + history)</button></div>
    <div class="card"><h2>Import inventory</h2><label class="btn file">Import from CSV<input type="file" id="import" accept=".csv,text/csv"></label><p class="hint">Easiest way: export the CSV, edit it, import it back. You see a summary before anything changes.</p></div>
    <div class="card"><h2>Organize</h2><a class="btn" href="#/categories">Categories and subcategories</a><a class="btn" href="#/locations">Storage locations</a><a class="btn" href="#/count">Van count</a><a class="btn" href="#/deleted">Deleted items</a></div>`,
    ready(root) {
      navigator.storage?.persisted?.().then(p => { const el = $('#persist', root); if (el) el.textContent = p ? 'iOS has marked this app’s storage as persistent.' : 'iOS can still clear app storage in rare cases. Keep backups.'; });
      $('#backup', root).onclick = async () => {
        if (await saveFile(`van-backup-${dayKey(Date.now())}-${timeKey(Date.now()).replace(':', '')}.json`, new Blob([makeBackup(S)], { type: 'application/json' }))) {
          await save(() => api.setMeta('lastBackup', Date.now()), 'Backup file created. Check that you saved it.'); render();
        }
      };
      $('#restore', root).onchange = async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        try {
          const d = readBackup(await f.text());
          const ok = await ask('Replace everything?', `<p>Backup from <b>${esc(when(d.exportedAt))}</b>: ${d.items.filter(i => !i.deleted).length} items, ${d.tx.length} transactions, ${d.calls.length} service calls.</p><p>This <b>replaces</b> all data now on this phone (${items().length} items, ${S.tx.length} transactions). Anything recorded after that backup will be lost.</p>`, 'Restore backup', true);
          if (ok && await save(() => api.restore(d), 'Backup restored')) go('#/');
        } catch (err) { toast(err.message, true); }
      };
      $('#import', root).onchange = async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        const plan = planImport(await f.text(), S.items, catName);
        const errs = plan.errors.length ? `<p class="neg">${plan.errors.length} row(s) skipped:</p><ul>${plan.errors.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
        if (!plan.rows.length) return ask('Nothing to import', errs, 'OK');
        const opId = uid();
        if (await ask('Import this file?', `<p><b>${plan.added}</b> new items, <b>${plan.updated}</b> matched to existing items. Quantity changes are logged in history.</p>${errs}`, 'Import')
          && await save(() => api.importRows(opId, plan.rows), 'Import complete')) render();
      };
      $$('[data-x]', root).forEach(b => (b.onclick = () => {
        const inv = inventoryTable(items().sort(byName), catName), hist = historyTable([...S.tx].sort(byTx), typeLabel), d = dayKey(Date.now());
        if (b.dataset.x === 'inv') saveFile(`van-inventory-${d}.csv`, new Blob([toCSV(inv)], { type: 'text/csv' }));
        else if (b.dataset.x === 'tx') saveFile(`van-history-${d}.csv`, new Blob([toCSV(hist)], { type: 'text/csv' }));
        else saveFile(`van-inventory-${d}.xlsx`, toXLSX([['Inventory', inv], ['History', hist]]));
      }));
    } };
};

V.categories = () => ({ title: 'Categories', tab: '', back: true, html: `
  <button class="btn primary" data-a="newcat">New category</button>
  ${cats().map(c => `<div class="card" data-cat="${c.id}"><h2>${esc(c.name)}</h2><p>${items().filter(i => i.categoryId === c.id).length} items</p>
    <div class="chips">${c.subs.map(s => `<button data-a="sub" data-sub="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <div class="three"><button class="btn" data-a="rename">Rename</button><button class="btn" data-a="addsub">Add sub</button><button class="btn danger-text" data-a="delcat">Delete</button></div></div>`).join('')}
  <p class="hint">Tap a subcategory to rename it.</p>`,
  ready(root) {
    root.onclick = async e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const id = b.closest('[data-cat]')?.dataset.cat, c = S.cats.find(x => x.id === id), a = b.dataset.a;
      let v, ok = false;
      if (a === 'newcat') { if ((v = await prompt2('New category', 'Name'))) ok = await save(() => api.saveCategory(null, v), 'Category added'); }
      else if (a === 'rename') { if ((v = await prompt2('Rename category', 'Name', c.name))) ok = await save(() => api.saveCategory(id, v), 'Renamed'); }
      else if (a === 'addsub') { if ((v = await prompt2('Add subcategory', 'Name'))) ok = await save(() => api.saveCategory(id, undefined, v), 'Added'); }
      else if (a === 'sub') { if ((v = await prompt2('Rename subcategory', 'Name', b.dataset.sub))) ok = await save(() => api.saveCategory(id, undefined, v, b.dataset.sub), 'Renamed'); }
      else if (a === 'delcat' && await ask('Delete category?', `<p>${esc(c.name)}</p>`, 'Delete', true)) ok = await save(() => api.deleteCategory(id), 'Deleted');
      if (ok) render(true);
    };
  } });

V.locations = () => ({ title: 'Storage Locations', tab: '', back: true, html: `
  <button class="btn primary" data-a="new">New location</button>
  ${locs().map(l => `<div class="card" data-loc="${l.id}"><h2>${esc(l.name)}</h2><p>${items().filter(i => i.location === l.name).length} items</p>
    <div class="three"><a class="btn" href="#/inventory?loc=${encodeURIComponent(l.name)}">View</a><button class="btn" data-a="rename">Rename</button><button class="btn danger-text" data-a="del">Delete</button></div></div>`).join('')}`,
  ready(root) {
    root.onclick = async e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const id = b.closest('[data-loc]')?.dataset.loc, l = S.locs.find(x => x.id === id), a = b.dataset.a;
      let v, ok = false;
      if (a === 'new') { if ((v = await prompt2('New location', 'Name'))) ok = await save(() => api.saveLocation(null, v), 'Added'); }
      else if (a === 'rename') { if ((v = await prompt2('Rename location', 'Name', l.name))) ok = await save(() => api.saveLocation(id, v), 'Renamed'); }
      else if (await ask('Delete location?', '<p>Items stored there become “Not assigned”.</p>', 'Delete', true)) ok = await save(() => api.deleteLocation(id), 'Deleted');
      if (ok) render(true);
    };
  } });

V.deleted = () => ({ title: 'Deleted Items', tab: '', back: true,
  html: list(S.items.filter(i => i.deleted).sort((a, b) => b.deleted - a.deleted), 'No deleted items.', i => `<div class="row"><span class="main"><b>${esc(i.name)}</b><small>Deleted ${when(i.deleted)}</small></span><button class="btn" data-r="${i.id}">Restore</button></div>`),
  ready(root) { root.onclick = async e => { const b = e.target.closest('[data-r]'); if (b && await save(() => api.restoreItem(b.dataset.r), 'Item restored')) render(); }; } });

V.missing = () => ({ title: 'Not found', tab: '', back: true, html: '<p class="empty">That record is no longer here.</p><a class="btn" href="#/">Go to dashboard</a>' });

/* ---------- router ---------- */
const ROUTES = { '': 'dash', inventory: 'inventory', item: 'item', new: 'new', edit: 'edit', move: 'move', history: 'history', calls: 'calls', newcall: 'newcall', call: 'call', restock: 'restock', settings: 'settings', categories: 'categories', locations: 'locations', deleted: 'deleted', count: 'count' };
function render(keepScroll) {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const [name, id] = path.split('/');
  const y = window.scrollY;
  const view = V[ROUTES[name] || 'missing'](id, new URLSearchParams(query || ''));
  $('#title').textContent = view.title;
  $('#back').hidden = !view.back;
  const main = $('#main'), fresh = main.cloneNode(false); // drop old handlers
  fresh.innerHTML = view.html;
  main.replaceWith(fresh);
  view.ready && view.ready(fresh);
  $$('nav a').forEach(a => a.classList.toggle('on', a.dataset.tab === view.tab));
  const n = needs().length, b = $('#navBadge');
  b.textContent = n; b.hidden = !n;
  window.scrollTo(0, keepScroll === true ? y : 0);
}

document.addEventListener('click', e => {
  const s = e.target.closest('[data-step]');
  if (s) {
    const input = $('input', s.parentElement);
    input.value = Math.max(0, round((parseQty(input.value) || 0) + Number(s.dataset.step)));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const t = e.target.closest('[data-tx]');
  if (t) txDetail(t.dataset.tx);
});

async function start() {
  $('nav').innerHTML = [['#/', 'dash', 'home', 'Dashboard'], ['#/inventory', 'inventory', 'box', 'Inventory'], ['#/history', 'history', 'swap', 'Transactions'], ['#/calls', 'calls', 'wrench', 'Service Calls'], ['#/restock', 'restock', 'cart', 'Restocking']]
    .map(([h, t, i, l]) => `<a href="${h}" data-tab="${t}">${icon(i)}<span>${l}</span>${t === 'restock' ? '<i id="navBadge" hidden></i>' : ''}</a>`).join('');
  $('#gear').innerHTML = icon('gear');
  $('#back').innerHTML = icon('back');
  $('#back').onclick = () => (history.length > 1 ? history.back() : go('#/'));
  $('#sheet').onclick = e => { if (e.target.id === 'sheet') { const no = $('#no', e.currentTarget) || $('[data-c=""]', e.currentTarget); no && no.click(); } };
  try {
    await api.seed();
    await reload();
  } catch (e) {
    console.error(e);
    $('#main').innerHTML = `<p class="card warn">Storage could not be opened (${esc(e.message)}). Close the app and open it again. Private Browsing does not keep data.</p>`;
    return;
  }
  navigator.storage?.persist?.().catch(() => {});
  window.addEventListener('hashchange', () => { closeSheet(); render(); });
  document.addEventListener('visibilitychange', async () => { if (!document.hidden && !busy) await reload(); });
  render();
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (/iPhone/.test(navigator.userAgent) && !standalone) $('#install').hidden = false;
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline setup failed', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('App updated. Close and reopen to finish.'); });
  }
}
start();
