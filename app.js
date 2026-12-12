/* CikguDocs. Data disimpan dalam cloud (Supabase) bila log masuk, dengan salinan cache dalam pelayar. */
const KEY = 'failProgramCikgu.v1';
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let cacheKey = KEY;
let db = load(KEY);
let view = 'programs', currentId = null, tab = 'info';

function load(key) {
  try { const d = JSON.parse(localStorage.getItem(key)); if (d && d.programs) return d; } catch (e) {}
  return { school: {}, programs: [] };
}
function save() {
  try { localStorage.setItem(cacheKey, JSON.stringify(db)); }
  catch (e) { if (CLOUD.mode !== 'cloud') alert('Gagal simpan. Storan pelayar mungkin penuh (cuba kecilkan saiz logo/tandatangan).'); }
  CLOUD.queueSave(db);
}
async function apiHeaders() {
  const h = { 'Content-Type': 'application/json' };
  const t = await CLOUD.token(); if (t) h.Authorization = 'Bearer ' + t;
  return h;
}
const allImages = d => d.programs.flatMap(p => [...(p.gambar || []), ...(p.resit || [])]);
function deleteImageIfUnused(g) {
  if (!g || !g.path) return;
  if (!allImages(db).some(x => x !== g && x.path === g.path)) CLOUD.deleteImage(g.path);
}
/* Pindahkan gambar dataURL ke storan cloud (selepas log masuk pertama atau pulih backup). */
async function migrateInlineImages() {
  if (CLOUD.mode !== 'cloud' || !CLOUD.user) return 0;
  let n = 0;
  for (const g of allImages(db)) {
    if (!g.data || g.path) continue;
    try { const path = await CLOUD.uploadImage(g.data.split(',')[1]); CLOUD.urls[path] = g.data; g.path = path; delete g.data; n++; } catch (e) {}
  }
  if (n) save();
  return n;
}

const TABLES = {
  ajk:       { label: 'Jawatankuasa', cols: ['Jawatan', 'Nama', 'Bidang tugas (pilihan)'] },
  tetamu:    { label: 'Tetamu', cols: ['Nama', 'Jawatan', 'Alamat', 'Panggilan (cth: YBhg. Dato\')'] },
  aturcara:  { label: 'Atur Cara', cols: ['Masa', 'Acara'] },
  penerima:  { label: 'Penerima Anugerah', cols: ['Nama', 'Kelas', 'Anugerah'] },
  kehadiran: { label: 'Kehadiran', cols: ['Nama', 'Kelas / Jawatan'] },
  bajet:     { label: 'Bajet', cols: ['Perkara', 'Kuantiti', 'Harga seunit (RM)'] },
  sebutharga:   { label: 'Sebut Harga', cols: ['Perkara', 'Kuantiti', 'Harga seunit Pembekal A', 'Harga seunit Pembekal B', 'Harga seunit Pembekal C'] },
  peruntukan:   { label: 'Peruntukan', cols: ['Sumber (cth: PIBG)', 'Jumlah (RM)'] },
  perbelanjaan: { label: 'Resit & Perbelanjaan', cols: ['Tarikh', 'Pembekal', 'No. Resit', 'Perkara', 'Jumlah (RM)'] },
};

const TEMPLATES = {
  kosong: { nama: 'Program Baharu' },
  hak: {
    nama: 'Majlis Hari Anugerah Kecemerlangan',
    latar: 'Majlis Hari Anugerah Kecemerlangan diadakan setiap tahun bagi meraikan dan menghargai kejayaan murid dalam bidang akademik, kokurikulum dan sahsiah. Majlis ini juga menjadi medium untuk memotivasikan murid lain agar terus berusaha mencapai kecemerlangan.',
    objektif: 'Menghargai kejayaan murid dalam akademik, kokurikulum dan sahsiah.\nMemotivasikan murid untuk terus cemerlang.\nMengeratkan hubungan antara sekolah, ibu bapa dan komuniti.',
    sasaran: 'Murid penerima anugerah, ibu bapa, guru dan tetamu jemputan.',
    masa: '8.00 pagi – 12.30 tengah hari', tempat: 'Dewan Sekolah',
    ajk: [['Penaung', ''], ['Penasihat', ''], ['Pengerusi', ''], ['Naib Pengerusi', ''], ['Setiausaha', ''], ['Bendahari', ''],
          ['AJK Hadiah & Sijil', ''], ['AJK Pentas & Dekorasi', ''], ['AJK Jamuan', ''], ['AJK Protokol & Tetamu', ''],
          ['AJK Siaraya & Dokumentasi', ''], ['AJK Buku Program', ''], ['AJK Kehadiran Murid', '']],
    aturcara: [['7.30 pagi', 'Ketibaan murid, ibu bapa dan guru'], ['8.00 pagi', 'Ketibaan tetamu kehormat'],
               ['8.15 pagi', 'Nyanyian lagu Negaraku, lagu negeri dan lagu sekolah'], ['8.30 pagi', 'Bacaan doa'],
               ['8.40 pagi', 'Ucapan Pengerusi Majlis'], ['8.50 pagi', 'Ucapan Pengetua'], ['9.10 pagi', 'Ucapan perasmian'],
               ['9.30 pagi', 'Penyampaian anugerah'], ['11.30 pagi', 'Persembahan murid'], ['12.00 tengah hari', 'Jamuan dan bersurai']],
    bajet: [['Hadiah / piala', '', ''], ['Sijil & bingkai', '', ''], ['Jamuan', '', ''], ['Backdrop & dekorasi', '', ''], ['Cetakan buku program', '', '']],
  },
};

/* ===================== VIEWS ===================== */
function render() {
  document.querySelectorAll('.topbar nav button').forEach(b => b.classList.toggle('active', b.dataset.view === (view === 'program' ? 'programs' : view)));
  const app = $('#app');
  if (view === 'school') app.innerHTML = schoolView();
  else if (view === 'program') app.innerHTML = programView();
  else app.innerHTML = listView();
  $('#ai-dock').innerHTML = view === 'program' && cur() ? dockView() : '';
  aiAnim = false;
  bind();
}

function listView() {
  const ps = db.programs.slice().sort((a, b) => (b.tarikh || '').localeCompare(a.tarikh || ''));
  return `${!db.school.nama ? `<div class="card" style="border-color:#e0a800">⚠️ Sila lengkapkan <a href="#" data-go="school">Profil Sekolah</a> dahulu (nama, logo, pengetua). Maklumat ini digunakan dalam semua dokumen.</div>` : ''}
  <div class="card"><h2>Program Baharu</h2>
    <div class="row"><select id="tpl"><option value="hak">Templat: Hari Anugerah Kecemerlangan</option><option value="kosong">Templat: Kosong</option></select>
    <button class="primary" id="btn-new">+ Cipta Program</button></div></div>
  <div class="card prog-list"><h2>Senarai Program (${ps.length})</h2>
    ${ps.length ? ps.map(p => `<div class="item"><div><b>${esc(p.nama)}</b><div class="muted">${tarikhMs(p.tarikh, true)} · ${esc(p.tempat || '')}</div></div>
      <div class="row"><button data-open="${p.id}" class="primary small">Buka</button>
      <button data-dup="${p.id}" class="small">Salin</button><button data-del="${p.id}" class="small danger">Padam</button></div></div>`).join('')
      : '<p class="muted">Belum ada program.</p>'}</div>
  <div class="card"><h2>Data Backup</h2><p class="muted">Your data is stored in this browser only. Download a backup regularly.</p>
    <div class="row"><button id="btn-export">⬇️ Download backup (.json)</button>
    <label class="row" style="flex-direction:row"><span>⬆️ Restore:</span><input type="file" id="imp" accept=".json" style="width:auto"></label></div></div>`;
}

/* ---- Mod Edit / Simpan ---- */
const SCHOOL_KEYS = ['nama', 'alamat', 'telefon', 'emel', 'kodRujukan', 'pengetua', 'jawatanPengetua', 'cogankata', 'logo', 'tandatangan'];
const INFO_KEYS = ['nama', 'tarikh', 'masa', 'tempat', 'anjuran', 'perasmi', 'rujFail', 'tarikhSurat', 'penyelaras', 'jawatanPenyelaras', 'latar', 'objektif', 'sasaran', 'sumberKewangan', 'kataAlu', 'penutup'];
const LAPORAN_KEYS = ['bilPeserta', 'pencapaian', 'rumusan', 'kekuatan', 'kelemahan', 'cadangan'];
let editing = null, editSnap = null, fieldRO = false;
function sectionTarget(id) {
  if (id === 'school') return [db.school, SCHOOL_KEYS];
  const P = cur();
  if (id === 'info') return [P, INFO_KEYS];
  if (id === 'laporan') return [P, LAPORAN_KEYS];
  return [P, [id, ...(id === 'sebutharga' ? ['pembekalA', 'pembekalB', 'pembekalC'] : [])]];
}
function startEdit(id) {
  const [o, keys] = sectionTarget(id);
  editing = id; editSnap = JSON.stringify(keys.map(k => o[k] === undefined ? null : o[k]));
}
function finishEdit() { editing = null; editSnap = null; save(); }
function cancelEdit() {
  const [o, keys] = sectionTarget(editing); const vals = JSON.parse(editSnap);
  keys.forEach((k, i) => { if (vals[i] === null) delete o[k]; else o[k] = vals[i]; });
  editing = null; editSnap = null; save();
}
const isEd = id => editing === id;
function editBar(id) {
  return isEd(id)
    ? `<div class="edit-bar"><span class="edit-badge">Mod edit</span><button class="primary" data-save>Simpan</button><button data-cancel>Batal</button></div>`
    : `<div class="edit-bar"><button class="edit-btn" data-edit="${id}">Edit</button></div>`;
}
const head = (id, title) => `<div class="sec-head"><h2>${title}</h2>${editBar(id)}</div>`;

function field(obj, key, label, type = 'text', cls = '') {
  const v = esc(obj[key] || '');
  const ro = fieldRO ? ' readonly tabindex="-1"' : '';
  const empty = fieldRO && !obj[key] ? ' is-empty' : '';
  return `<label class="${cls}${empty}">${label}${type === 'textarea'
    ? `<textarea data-f="${key}"${ro}>${v}</textarea>` : `<input type="${type}" data-f="${key}" value="${v}"${ro}>`}</label>`;
}

function schoolView() {
  const S = db.school; fieldRO = !isEd('school');
  return `<div class="card ${isEd('school') ? 'editing' : ''}">${head('school', 'Profil Sekolah')}<p class="muted">Diisi sekali sahaja. Digunakan sebagai kepala surat & tandatangan semua dokumen.</p>
    <div class="grid" data-scope="school">
      ${field(S, 'nama', 'Nama sekolah', 'text', 'full')}
      ${field(S, 'alamat', 'Alamat', 'textarea', 'full')}
      ${field(S, 'telefon', 'No. telefon')}${field(S, 'emel', 'E-mel')}
      ${field(S, 'kodRujukan', 'Kod rujukan fail lalai (cth: SMKXX.HEM.100-1/2/3)')}
      ${field(S, 'pengetua', 'Nama Pengetua / Guru Besar')}
      ${field(S, 'jawatanPengetua', 'Jawatan (cth: Pengetua)')}
      ${field(S, 'cogankata', 'Cogan kata surat (cth: "MALAYSIA MADANI")')}
      <label>Logo sekolah${fieldRO ? '' : '<input type="file" accept="image/*" data-img="logo">'}${S.logo ? `<img class="thumb" src="${S.logo}"> ${fieldRO ? '' : '<button class="small danger" data-rmimg="logo">Buang</button>'}` : (fieldRO ? '<span class="muted">Tiada</span>' : '')}</label>
      <label>Tandatangan pengetua (pilihan, untuk softcopy)${fieldRO ? '' : '<input type="file" accept="image/*" data-img="tandatangan">'}${S.tandatangan ? `<img class="thumb" src="${S.tandatangan}"> ${fieldRO ? '' : '<button class="small danger" data-rmimg="tandatangan">Buang</button>'}` : (fieldRO ? '<span class="muted">Tiada</span>' : '')}
        <span class="muted">Guna hanya dengan kebenaran pengetua. Jika kosong, ruang tandatangan manual disediakan.</span></label>
    </div></div>`;
}

function programView() {
  const P = cur();
  if (!P) { view = 'programs'; return listView(); }
  const tabs = [['info', 'Maklumat'], ...Object.entries(TABLES).map(([k, t]) => [k, t.label]), ['laporan', 'Laporan & Gambar'], ['docs', 'Jana Dokumen']];
  let body;
  fieldRO = !isEd(tab);
  if (tab === 'info') body = `${head('info', 'Maklumat Program')}<div class="grid" data-scope="program">
      ${field(P, 'nama', 'Nama program', 'text', 'full')}
      ${field(P, 'tarikh', 'Tarikh program', 'date')}${field(P, 'masa', 'Masa')}${field(P, 'tempat', 'Tempat')}
      ${field(P, 'anjuran', 'Anjuran (cth: Unit HEM)')}${field(P, 'perasmi', 'Perasmi / tetamu kehormat (nama sama seperti dalam tab Tetamu)')}
      ${field(P, 'rujFail', 'No. rujukan fail program')}${field(P, 'tarikhSurat', 'Tarikh surat', 'date')}
      ${field(P, 'penyelaras', 'Nama penyelaras / setiausaha')}${field(P, 'jawatanPenyelaras', 'Jawatan penyelaras')}
      ${field(P, 'latar', 'Pengenalan / latar belakang', 'textarea', 'full')}
      ${field(P, 'objektif', 'Objektif (satu baris = satu objektif)', 'textarea', 'full')}
      ${field(P, 'sasaran', 'Kumpulan sasaran', 'textarea', 'full')}
      ${field(P, 'sumberKewangan', 'Sumber kewangan (cth: PIBG / SUWA)', 'text', 'full')}
      ${field(P, 'kataAlu', 'Kata aluan (untuk buku program, pilihan)', 'textarea', 'full')}
      ${field(P, 'penutup', 'Penutup kertas kerja (pilihan)', 'textarea', 'full')}</div>`;
  else if (tab === 'laporan') body = `${head('laporan', 'Laporan Program (OPR)')}
    <p class="muted">Isi selepas program selesai. Digunakan untuk dokumen Laporan Program (OPR) satu muka surat.</p>
    <div class="grid" data-scope="program">
      ${field(P, 'bilPeserta', 'Bilangan peserta / kehadiran')}${field(P, 'pencapaian', 'Pencapaian objektif (cth: 95% tercapai)')}
      ${field(P, 'rumusan', 'Ringkasan aktiviti', 'textarea', 'full')}
      ${field(P, 'kekuatan', 'Kekuatan', 'textarea')}${field(P, 'kelemahan', 'Kelemahan', 'textarea')}
      ${field(P, 'cadangan', 'Cadangan penambahbaikan', 'textarea', 'full')}</div>
    <h3>Gambar program (maks 6)</h3>
    ${gallery(P, 'gambar', 6)}`;
  else if (tab === 'docs') body = `<p class="muted">Pilih dokumen untuk pratonton, kemudian tekan <b>Cetak / Simpan PDF</b> (pilih "Save as PDF" dalam dialog cetak).</p>
      <div class="doc-grid">${Object.entries(DOCS).map(([k, d]) => `<button data-doc="${k}"><b>${d.tajuk}</b>
      <div class="muted">${d.perItem ? rows(P[d.perItem]).filter(r => String(r[d.perItem === 'ajk' ? 1 : 0] || '').trim()).length + ' surat' : 'Satu dokumen'}</div></button>`).join('')}
      <button data-doc="ALL"><b>📦 Semua dokumen</b><div class="muted">Satu fail PDF lengkap</div></button></div>`;
  else body = tableEditor(tab, P);
  return `<div class="row" style="justify-content:space-between;margin-bottom:10px"><button data-go="programs">← Senarai program</button><b>${esc(P.nama)}</b></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    <div class="card ${editing === tab ? 'editing' : ''}">${body}</div>`;
}

function tableEditor(key, P) {
  const t = TABLES[key]; const data = P[key] || [];
  const extraTop = key === 'sebutharga' ? `<div class="grid" data-scope="program" style="margin-bottom:12px">
      ${field(P, 'pembekalA', 'Pembekal A')}${field(P, 'pembekalB', 'Pembekal B')}${field(P, 'pembekalC', 'Pembekal C')}</div>` : '';
  const sum = c => rows(data).reduce((s, r) => s + (parseFloat(String(r[c]).replace(/[^0-9.]/g, '')) || 0), 0);
  let foot = '';
  if (key === 'bajet') foot = `<b>Jumlah: ${rm(rows(data).reduce((s, r) => s + (+r[1] || 0) * (+r[2] || 0), 0))}</b>`;
  if (key === 'peruntukan') foot = `<b>Jumlah peruntukan: ${rm(sum(1))}</b>`;
  if (key === 'perbelanjaan') foot = `<b>Jumlah perbelanjaan: ${rm(sum(4))}</b>`;
  if (key === 'sebutharga') foot = ['A', 'B', 'C'].map((x, i) => `<b>${esc(P['pembekal' + x] || 'Pembekal ' + x)}: ${rm(rows(data).reduce((s, r) => s + (+r[1] || 0) * (+r[2 + i] || 0), 0))}</b>`).join(' · ');
  const extraBottom = key === 'perbelanjaan' ? `<h3>Gambar resit (lampiran laporan kewangan)</h3>
      <p class="muted">Setiap resit yang di-scan atau di-upload akan dibaca oleh AI secara automatik dan dimasukkan ke jadual di atas. Semak tarikh dan jumlah selepas itu.</p>${gallery(P, 'resit', 12)}` : '';
  const ed = isEd(key);
  return `${head(key, t.label)}${extraTop}
    <p class="muted">Tip: Salin beberapa baris dari Excel/Google Sheets anda dan tampal ke dalam mana-mana sel, baris baharu akan ditambah automatik. Gunakan <a href="#" class="open-ai">"Cikgu AI Assistant"</a> untuk lebih cepat siap!</p>
    <div class="tbl-wrap"><table class="edit"><tr><th>#</th>${t.cols.map(c => `<th>${c}</th>`).join('')}${ed ? '<th></th>' : ''}</tr>
    ${data.map((r, i) => `<tr><td>${i + 1}</td>${t.cols.map((_, j) => `<td><input data-cell="${i},${j}" value="${esc(r[j] || '')}"${ed ? '' : ' readonly tabindex="-1"'}></td>`).join('')}
      ${ed ? `<td><button class="small danger" data-rmrow="${i}">✕</button></td>` : ''}</tr>`).join('')}
    ${!data.length ? `<tr><td colspan="${t.cols.length + 2}" class="muted" style="padding:12px">Tiada data lagi. Tekan Edit untuk menambah.</td></tr>` : ''}</table></div>
    <div class="row" style="margin-top:8px">${ed ? '<button data-addrow>+ Tambah baris</button><button data-clear class="danger">Kosongkan</button>' : ''}
    ${foot}</div>${extraBottom}`;
}

function gallery(P, key, max) {
  const imgs = P[key] || [];
  const aiTag = (g, i) => key !== 'resit' ? '' : g.ai === 'reading' ? '<div class="ai-tag reading">AI sedang membaca…</div>'
    : g.ai === 'done' ? `<div class="ai-tag done">${esc(g.aiNote || 'Dimasukkan ke jadual')}</div>`
    : `<div class="ai-tag ${g.ai === 'error' ? 'error' : ''}">${g.ai === 'error' ? esc(g.aiNote) + ' ' : ''}<button class="small" data-readai="${i}">Baca dengan AI</button></div>`;
  return `<div class="gallery">${imgs.map((g, i) => `<figure><img src="${imgSrc(g)}" alt="">${aiTag(g, i)}<figcaption>
      <input data-cap="${key},${i}" value="${esc(g.cap || '')}" placeholder="Kapsyen"><button class="small danger" data-rmgal="${key},${i}">✕</button></figcaption></figure>`).join('')}</div>
    ${imgs.length < max ? `<div class="row gal-actions">
      <label class="btn-like primary">Scan guna kamera<input type="file" accept="image/*" capture="environment" data-gal="${key}" data-max="${max}" hidden></label>
      <label class="btn-like">Upload dari galeri / fail<input type="file" accept="image/*" multiple data-gal="${key}" data-max="${max}" hidden></label>
      <span class="muted">${imgs.length}/${max}</span></div>
      <p class="muted">Di telefon, "Scan guna kamera" terus membuka kamera. Letakkan ${key === 'resit' ? 'resit' : 'subjek'} di permukaan rata dengan cahaya terang.</p>` : ''}
    <p class="muted">Gambar dikecilkan secara automatik dan disimpan dalam pelayar ini.</p>`;
}

/* ===================== PEMBANTU AI ===================== */
let aiFiles = [], aiBusy = false, aiOpen = false, aiDraft = '', aiAnim = true;
function dockView() {
  if (!aiOpen) return `<button class="ai-fab${aiAnim ? ' anim' : ''}" id="ai-fab" aria-label="Buka Cikgu AI Assistant"><span class="spark" aria-hidden="true"></span>Cikgu AI Assistant</button>`;
  return `<section class="ai-panel${aiAnim ? ' anim' : ''}" role="dialog" aria-label="Cikgu AI Assistant">
    <header><div><b>Cikgu AI Assistant</b><small>Isi sekali, siap semua!</small></div><button class="ai-x" id="ai-close" aria-label="Tutup">✕</button></header>
    <div class="ai-body">${aiView(cur())}</div></section>`;
}
function aiView(P) {
  const chat = P.chat || [];
  return `<p class="muted">Minta AI isi maklumat program. Contoh: "Tulis latar belakang dan 4 objektif", "Cadangkan atur cara 8 pagi hingga 12 tengah hari",
    atau lampirkan gambar/PDF senarai nama dan tulis "Masukkan senarai ini sebagai penerima anugerah". Semak semula hasil AI sebelum mencetak.</p>
    <div class="chat" id="chat">${chat.length ? chat.map(m => `<div class="msg ${m.role}">${nl(m.text)}${m.files ? `<div class="muted">📎 ${esc(m.files)}</div>` : ''}</div>`).join('')
      : '<p class="muted">Belum ada perbualan.</p>'}${aiBusy ? '<div class="msg assistant muted">AI sedang menulis…</div>' : ''}</div>
    ${aiFiles.length ? `<div class="row muted">📎 ${aiFiles.map((f, i) => `${esc(f.name)} <button class="small" data-rmfile="${i}">✕</button>`).join(' ')}</div>` : ''}
    <div class="compose">
      <textarea id="ai-msg" placeholder="Tulis permintaan…" >${esc(aiDraft)}</textarea>
      <div class="row" style="justify-content:space-between">
        <label class="small" style="font-weight:400"><input type="file" id="ai-file" multiple accept="image/*,.pdf,.txt,.csv" style="width:auto"></label>
        <button class="primary" id="ai-send" ${aiBusy ? 'disabled' : ''}>Hantar</button>
      </div></div>
    <div class="row muted" style="margin-top:8px">${CLOUD.mode === 'cloud' ? '' : `Kod akses: <input id="ai-kod" type="password" value="${esc(db.kodAkses || '')}" style="width:160px">`}
      <button class="small" id="ai-clear">Padam perbualan</button></div>`;
}
const fileToB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
function imgToJpeg(f, max) {
  return new Promise(ok => { const img = new Image(); const u = URL.createObjectURL(f);
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas');
      c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.85).split(',')[1]); }; img.src = u; });
}
async function prepFile(f) {
  if (f.type.startsWith('image/')) return { name: f.name, type: 'image/jpeg', data: await imgToJpeg(f, 1600) };
  if (f.type === 'application/pdf') return { name: f.name, type: f.type, data: await fileToB64(f) };
  return { name: f.name, type: 'text/plain', text: await f.text() };
}
async function readReceipt(P, g, b64) {
  g.ai = 'reading'; g.aiNote = ''; save(); if (cur() === P && tab === 'perbelanjaan') render();
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: await apiHeaders(), body: JSON.stringify({
      kod: db.kodAkses || '', program: { nama: P.nama, tarikh: P.tarikh, perbelanjaan: P.perbelanjaan || [] }, sejarah: [],
      mesej: 'Baca resit dalam gambar ini. Masukkan SATU baris sahaja ke jadual "perbelanjaan" dengan mod "tambah": [Tarikh DD/MM/YYYY, Pembekal/nama kedai, No. Resit, Perkara (ringkaskan item), Jumlah keseluruhan RM nombor sahaja]. Jangan ubah medan atau jadual lain. Jika gambar bukan resit atau tidak jelas, jangan tambah apa-apa dan terangkan dalam balasan.',
      lampiran: [{ name: 'resit.jpg', type: 'image/jpeg', data: b64 }] }) });
    const out = await r.json().catch(() => ({ error: 'AI tidak dapat dihubungi (buka melalui link hosting).' }));
    if (r.status === 401) throw new Error(out.error || 'Isi kod akses dalam Cikgu AI Assistant dahulu.');
    if (r.status === 403) throw new Error(out.error);
    if (!r.ok || out.error) throw new Error(out.error || 'Ralat ' + r.status);
    const t = (out.jadual || []).find(j => j.jadual === 'perbelanjaan' && (j.baris || []).length);
    if (!t) throw new Error(out.balasan || 'Resit tidak dapat dibaca.');
    const row = Array.from({ length: 5 }, (_, i) => String(t.baris[0][i] ?? ''));
    if (editing === 'perbelanjaan') finishEdit();
    P.perbelanjaan = [...rows(P.perbelanjaan || []), row];
    g.ai = 'done'; g.aiNote = `${row[1] || 'Resit'}: RM ${row[4] || '?'}`; if (!g.cap) g.cap = [row[1], row[2]].filter(Boolean).join(' · ');
  } catch (e) { g.ai = 'error'; g.aiNote = e.message; }
  save(); if (cur() === P && tab === 'perbelanjaan') render();
}

function applyAI(P, out) {
  const changes = [];
  (out.medan || []).forEach(m => { P[m.kunci] = m.nilai; changes.push(m.kunci); });
  (out.jadual || []).forEach(j => {
    const n = TABLES[j.jadual].cols.length;
    const rowsNew = (j.baris || []).map(r => Array.from({ length: n }, (_, i) => String(r[i] ?? '')));
    P[j.jadual] = j.mod === 'tambah' ? [...(P[j.jadual] || []), ...rowsNew] : rowsNew;
    changes.push(TABLES[j.jadual].label + ' (' + rowsNew.length + ' baris)');
  });
  return changes;
}
async function sendAI() {
  const P = cur(); const msg = $('#ai-msg').value.trim();
  if (!msg && !aiFiles.length) return;
  const total = aiFiles.reduce((s, f) => s + (f.data || f.text || '').length, 0);
  if (total > 3.5e6) { alert('Lampiran terlalu besar (maks ~2.5MB). Kurangkan fail atau halaman PDF.'); return; }
  P.chat = P.chat || [];
  const { chat, gambar, resit, ...programData } = P;
  const sejarah = P.chat.map(m => ({ role: m.role, text: m.text }));
  aiDraft = '';
  P.chat.push({ role: 'user', text: msg || '(lampiran)', files: aiFiles.map(f => f.name).join(', ') || undefined });
  const lampiran = aiFiles; aiFiles = []; aiBusy = true; save(); render();
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: await apiHeaders(),
      body: JSON.stringify({ kod: db.kodAkses || '', program: programData, sejarah, mesej: msg, lampiran }) });
    const out = await r.json().catch(() => ({ error: 'Pelayan AI tidak dapat dihubungi. Pastikan app dibuka melalui link hosting (bukan fail tempatan).' }));
    if (!r.ok || out.error) throw new Error(out.error || 'Ralat ' + r.status);
    if (editing) finishEdit();
    const changes = applyAI(P, out);
    P.chat.push({ role: 'assistant', text: out.balasan + (changes.length ? '\n\n✅ Dikemas kini: ' + changes.join(', ') : '') });
  } catch (e) {
    P.chat.push({ role: 'assistant', text: '⚠️ ' + e.message });
  }
  aiBusy = false; save(); render();
  const c = $('#chat'); if (c) c.scrollTop = c.scrollHeight;
}

/* ===================== EVENTS ===================== */
const cur = () => db.programs.find(p => p.id === currentId);

function bind() {
  const app = $('#app');
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = e => { e.preventDefault(); if (editing) finishEdit(); view = b.dataset.go;
    if (view === 'school' && !db.school.nama) startEdit('school'); render(); });
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { if (editing) finishEdit(); tab = b.dataset.tab; render(); });
  app.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { if (editing) finishEdit(); startEdit(b.dataset.edit); render();
    const f = $('#app .editing input:not([type=file]), #app .editing textarea'); if (f) f.focus(); });
  app.querySelectorAll('[data-save]').forEach(b => b.onclick = () => { finishEdit(); render(); toast('Disimpan'); });
  app.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => { cancelEdit(); render(); });

  const nb = $('#btn-new');
  if (nb) nb.onclick = () => {
    const t = JSON.parse(JSON.stringify(TEMPLATES[$('#tpl').value]));
    const p = { id: uid(), ...t, rujFail: db.school.kodRujukan || '' };
    db.programs.push(p); save(); currentId = p.id; view = 'program'; tab = 'info'; startEdit('info'); render();
  };
  app.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { currentId = b.dataset.open; view = 'program'; tab = 'info'; render(); });
  app.querySelectorAll('[data-dup]').forEach(b => b.onclick = () => {
    const src = db.programs.find(p => p.id === b.dataset.dup);
    const p = { ...JSON.parse(JSON.stringify(src)), id: uid(), nama: src.nama + ' (salinan)', tarikh: '', tarikhSurat: '' };
    db.programs.push(p); save(); render();
  });
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    const p = db.programs.find(x => x.id === b.dataset.del);
    if (confirm(`Padam program "${p.nama}"? Tindakan ini tidak boleh dibatalkan.`)) {
      db.programs = db.programs.filter(x => x !== p);
      [...(p.gambar || []), ...(p.resit || [])].forEach(deleteImageIfUnused); save(); render(); }
  });

  // medan teks
  app.querySelectorAll('[data-f]').forEach(inp => inp.oninput = () => {
    const scope = inp.closest('[data-scope]').dataset.scope;
    (scope === 'school' ? db.school : cur())[inp.dataset.f] = inp.value; save();
  });
  // imej
  app.querySelectorAll('[data-img]').forEach(inp => inp.onchange = () => {
    const f = inp.files[0]; if (!f) return;
    resizeImage(f, 400, url => { db.school[inp.dataset.img] = url; save(); render(); });
  });
  app.querySelectorAll('[data-rmimg]').forEach(b => b.onclick = e => { e.preventDefault(); delete db.school[b.dataset.rmimg]; save(); render(); });

  // jadual
  if (TABLES[tab] && view === 'program') {
    const P = cur(); P[tab] = P[tab] || []; const ncol = TABLES[tab].cols.length;
    app.querySelectorAll('[data-cell]').forEach(inp => {
      const [i, j] = inp.dataset.cell.split(',').map(Number);
      inp.oninput = () => { P[tab][i][j] = inp.value; save(); };
      inp.onpaste = e => {
        if (!isEd(tab)) return;
        const txt = (e.clipboardData || window.clipboardData).getData('text');
        if (!/[\t\n]/.test(txt.trim())) return;
        e.preventDefault();
        txt.replace(/\r/g, '').split('\n').filter(l => l.trim()).forEach((line, di) => {
          const cells = line.split('\t'); const ri = i + di;
          if (!P[tab][ri]) P[tab][ri] = Array(ncol).fill('');
          cells.forEach((c, dj) => { if (j + dj < ncol) P[tab][ri][j + dj] = c.trim(); });
        });
        save(); render();
      };
    });
    app.querySelectorAll('[data-rmrow]').forEach(b => b.onclick = () => { P[tab].splice(+b.dataset.rmrow, 1); save(); render(); });
    const add = app.querySelector('[data-addrow]'); if (add) add.onclick = () => { P[tab].push(Array(ncol).fill('')); save(); render(); };
    const clr = app.querySelector('[data-clear]'); if (clr) clr.onclick = () => { if (confirm('Kosongkan semua baris?')) { P[tab] = []; save(); render(); } };
  }

  document.querySelectorAll('.open-ai').forEach(l => l.onclick = e => { e.preventDefault(); aiOpen = true; aiAnim = true; render(); const m = $('#ai-msg'); if (m) m.focus(); });
  const fab = $('#ai-fab'); if (fab) fab.onclick = () => { aiOpen = true; aiAnim = true; render(); const m = $('#ai-msg'); if (m) m.focus(); };
  if (aiOpen && view === 'program' && $('#ai-send')) {
    $('#ai-close').onclick = () => { aiOpen = false; aiAnim = true; render(); };
    $('#ai-msg').oninput = e => { aiDraft = e.target.value; };
    $('#ai-send').onclick = sendAI;
    $('#ai-msg').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendAI(); };
    if ($('#ai-kod')) $('#ai-kod').oninput = e => { db.kodAkses = e.target.value; save(); };
    $('#ai-file').onchange = async e => { for (const f of e.target.files) aiFiles.push(await prepFile(f)); render(); };
    document.querySelectorAll('[data-rmfile]').forEach(b => b.onclick = () => { aiFiles.splice(+b.dataset.rmfile, 1); render(); });
    $('#ai-clear').onclick = () => { cur().chat = []; save(); render(); };
    const c = $('#chat'); c.scrollTop = c.scrollHeight;
  }
  app.querySelectorAll('[data-gal]').forEach(inp => inp.onchange = async () => {
    const P = cur(), key = inp.dataset.gal, max = +inp.dataset.max; P[key] = P[key] || [];
    const added = [];
    for (const f of inp.files) {
      if (P[key].length >= max) break;
      const b64 = await imgToJpeg(f, 1000);
      const g = { data: 'data:image/jpeg;base64,' + b64, cap: '' };
      if (CLOUD.mode === 'cloud' && CLOUD.user) {
        try { const path = await CLOUD.uploadImage(b64); CLOUD.urls[path] = g.data; g.path = path; delete g.data; }
        catch (e) { toast('Gambar disimpan sementara dalam pelayar (gagal muat naik).'); }
      }
      P[key].push(g);
      if (key === 'resit') added.push({ g, hi: await imgToJpeg(f, 1600) });
    }
    save(); render();
    for (const a of added) await readReceipt(P, a.g, a.hi);
  });
  app.querySelectorAll('[data-readai]').forEach(b => b.onclick = () => { const P = cur(); const g = P.resit[+b.dataset.readai]; imgB64(g).then(b64 => readReceipt(P, g, b64)); });
  app.querySelectorAll('[data-cap]').forEach(inp => inp.oninput = () => { const [k, i] = inp.dataset.cap.split(','); cur()[k][+i].cap = inp.value; save(); });
  app.querySelectorAll('[data-rmgal]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.rmgal.split(','); const [g] = cur()[k].splice(+i, 1); deleteImageIfUnused(g); save(); render(); });
  app.querySelectorAll('[data-doc]').forEach(b => b.onclick = () => showDoc(b.dataset.doc));

  const ex = $('#btn-export');
  if (ex) ex.onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' }));
    a.download = 'cikgudocs-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
  };
  const imp = $('#imp');
  if (imp) imp.onchange = () => {
    const r = new FileReader();
    r.onload = () => { try { const d = JSON.parse(r.result); if (!d.programs) throw 0;
      if (confirm('Replace all current data with this backup?')) { db = d; save(); render(); migrateInlineImages().then(n => { if (n) render(); }); } } catch (e) { alert('Invalid backup file.'); } };
    r.readAsText(imp.files[0]);
  };
}

function resizeImage(file, max, cb) {
  const img = new Image(), r = new FileReader();
  r.onload = () => { img.onload = () => {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); cb(c.toDataURL('image/png'));
  }; img.src = r.result; };
  r.readAsDataURL(file);
}

function showDoc(key) {
  const P = cur(), S = db.school;
  const keys = key === 'ALL' ? Object.keys(DOCS) : [key];
  $('#preview').innerHTML = keys.map(k => DOCS[k].gen(S, P)).join('');
  $('#preview-title').textContent = key === 'ALL' ? 'Semua dokumen' : DOCS[key].tajuk;
  document.title = (P.nama || 'Dokumen') + ' · ' + $('#preview-title').textContent;
  $('#app').classList.add('hidden'); $('.topbar').classList.add('hidden'); $('.site-footer').classList.add('hidden'); $('#ai-dock').classList.add('hidden'); $('#preview-wrap').classList.remove('hidden');
  window.scrollTo(0, 0);
}
$('#btn-back').onclick = () => {
  $('#preview-wrap').classList.add('hidden'); $('#app').classList.remove('hidden'); $('.topbar').classList.remove('hidden'); $('.site-footer').classList.remove('hidden'); $('#ai-dock').classList.remove('hidden');
  document.title = 'CikguDocs';
};
$('#btn-print').onclick = () => window.print();
document.querySelectorAll('.topbar nav button').forEach(b => b.onclick = () => { if (editing) finishEdit(); view = b.dataset.view;
  if (view === 'school' && !db.school.nama) startEdit('school'); render(); });
function toast(msg) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast no-print'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && aiOpen) { aiOpen = false; aiAnim = true; render(); } });


/* ===================== LOG MASUK & BOOT ===================== */
function loginView(msg = '') {
  return `<div class="login card">
    <img src="cikgudocs-logo.svg" alt="CikguDocs" class="login-logo" style="height:90px">
    <h1>Selamat datang ke CikguDocs</h1>
    <p class="login-intro"><b>CikguDocs</b> ialah aplikasi web oleh Testpaper.com.my yang memudahkan guru menyiapkan dokumentasi program sekolah. Cikgu cuma isi maklumat program sekali, dan CikguDocs akan menjana semua dokumen seperti kertas kerja, surat lantikan, surat jemputan, buku program, laporan kewangan dan laporan program (OPR), sedia untuk dicetak. Cikgu AI Assistant pula boleh tolong menulis kandungan dan membaca resit atau senarai nama terus dari gambar. Kurangkan kerja perkeranian, lebih masa untuk murid. <b>Isi sekali, siap semua! ☺️</b></p>
    <p class="muted">Log masuk untuk simpan program anda secara online dan buka dari mana-mana peranti.</p>
    <button class="google-btn" id="btn-google"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Log masuk dengan Google</button>
    <div class="or"><span>atau guna e-mel</span></div>
    <form id="email-form" class="row">
      <input type="email" id="login-email" required placeholder="nama@moe-dl.edu.my" style="flex:1;min-width:200px">
      <button class="primary" type="submit">Hantar pautan log masuk</button>
    </form>
    <p class="muted" id="login-msg">${esc(msg)}</p>
  </div>`;
}
function showLogin(msg) {
  document.body.classList.add('logged-out');
  $('#ai-dock').innerHTML = '';
  $('#app').innerHTML = loginView(msg);
  $('#btn-google').onclick = () => CLOUD.signInGoogle().catch(e => { $('#login-msg').textContent = 'Gagal: ' + e.message; });
  $('#email-form').onsubmit = async e => {
    e.preventDefault(); const em = $('#login-email').value.trim();
    try { await CLOUD.signInEmail(em); $('#login-msg').textContent = `Pautan log masuk telah dihantar ke ${em}. Buka e-mel anda dan klik pautan tersebut.`; }
    catch (err) { $('#login-msg').textContent = 'Gagal hantar: ' + err.message; }
  };
}
const SYNC_TXT = { saving: 'Menyimpan…', saved: 'Disimpan ke cloud', error: 'Gagal simpan, cuba lagi', offline: 'Tiada internet, akan disimpan bila online', idle: '' };
function renderUserChip() {
  const el = $('#user-chip'); if (!el) return;
  if (CLOUD.mode !== 'cloud' || !CLOUD.user) { el.innerHTML = ''; return; }
  el.innerHTML = `<span class="sync ${CLOUD.status}" id="sync-status">${SYNC_TXT[CLOUD.status] || ''}</span>
    <span class="user-email" title="${esc(CLOUD.user.email || '')}">${esc(CLOUD.user.email || '')}</span>
    <button class="small" id="btn-logout">Log keluar</button>`;
  $('#btn-logout').onclick = async () => {
    if (editing) finishEdit();
    await CLOUD.signOut();
    try { localStorage.removeItem(cacheKey); } catch (e) {}
    db = { school: {}, programs: [] }; CLOUD.urls = {};
    renderUserChip(); showLogin('Anda telah log keluar.');
  };
}
async function startCloudSession() {
  document.body.classList.remove('logged-out');
  cacheKey = KEY + ':' + CLOUD.user.id;
  const legacy = load(KEY);
  db = load(cacheKey);
  $('#app').innerHTML = '<div class="card"><p class="muted">Memuatkan data anda…</p></div>';
  try {
    const remote = await CLOUD.loadData();
    if (remote && remote.data && remote.data.programs) {
      db = remote.data;
    } else if (legacy.programs.length || legacy.school.nama) {
      db = legacy; // log masuk pertama: bawa data dari pelayar ini ke cloud
      save(); await CLOUD.flush();
      const n = await migrateInlineImages(); await CLOUD.flush();
      toast(`Data dalam pelayar ini telah dipindahkan ke akaun anda${n ? ` (${n} gambar)` : ''}.`);
    }
    try { localStorage.setItem(cacheKey, JSON.stringify(db)); } catch (e) {}
    await CLOUD.signUrls(allImages(db).map(g => g.path));
  } catch (e) {
    toast('Tidak dapat memuatkan dari cloud. Memaparkan salinan dalam pelayar.');
  }
  renderUserChip(); render();
  migrateInlineImages().then(n => { if (n) render(); });
}
async function boot() {
  CLOUD._onStatus = () => { const el = $('#sync-status'); if (el) { el.className = 'sync ' + CLOUD.status; el.textContent = SYNC_TXT[CLOUD.status] || ''; } };
  await CLOUD.init();
  if (CLOUD.mode !== 'cloud') { render(); return; }
  CLOUD.onAuthChange(user => {
    const was = CLOUD.user && CLOUD.user.id; CLOUD.user = user;
    if (user && user.id !== was) startCloudSession();
  });
  if (CLOUD.user) await startCloudSession(); else showLogin();
  // Segerakkan semula bila kembali ke tab ini (cth: data diubah di telefon).
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !CLOUD.user || editing || CLOUD.hasPending() || aiBusy) return;
    const at = await CLOUD.remoteUpdatedAt().catch(() => null);
    if (at && CLOUD.lastUpdated && at > CLOUD.lastUpdated) {
      const remote = await CLOUD.loadData(); db = remote.data; await CLOUD.signUrls(allImages(db).map(g => g.path)); render(); toast('Data dikemas kini dari peranti lain.');
    }
  });
  window.addEventListener('beforeunload', e => { if (CLOUD.hasPending()) { CLOUD.flush(); e.preventDefault(); e.returnValue = ''; } });
}
boot();
