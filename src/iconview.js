// İkon sayfası: oyunun ikonları ve ikon sanatçısıyla çalışma.
// Liste (önizleme, ad, durum, son hareket) → satıra tıklayınca o ikonun sayfası
// (durum adımları, resimler, final dosyalar ve sürümleri, yazışma, bilgiler).
// Veri ekipte ortak; dosyalar ana süreçte seçilen klasöre kendiliğinden kaydedilir.
(function () {
  'use strict';

  const STEPS = [
    ['ref', 'Referans iletildi'],
    ['started', 'Başlandı'],
    ['drawn', 'Çizildi'],
    ['painted', 'Boyandı'],
    ['ingame', 'Oyuna eklendi'],
    ['revise', 'Revize geldi']   // adım değil işaret: açıkken ikonun durumu "Revize geldi"; ikon sayfasında ayrı düğme
  ];
  const STATUS = [['all', 'Tümü'], ['revise', 'Revize'], ['none', 'Başlanmadı'], ['ref', 'Referans'], ['started', 'Başlandı'], ['drawn', 'Çizildi'], ['painted', 'Boyandı'], ['ingame', 'Oyunda'], ['unread', 'Okunmamış']];
  const FILE_MAX = 10 * 1024 * 1024;
  const lowTr = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i');
  const stepOf = ic => (ic.steps.revise ? 'revise' : ic.steps.ingame ? 'ingame' : ic.steps.painted ? 'painted' : ic.steps.drawn ? 'drawn' : ic.steps.started ? 'started' : ic.steps.ref ? 'ref' : 'none');
  const STEP_LABEL = { none: 'Başlanmadı', ref: 'Referans iletildi', started: 'Başlandı', drawn: 'Çizildi', painted: 'Boyandı', ingame: 'Oyunda', revise: 'Revize geldi' };
  const STEP_DONE = { ref: 'referansı iletti', started: 'çizime başladı', drawn: 'çizdi', painted: 'boyadı', ingame: 'oyuna ekledi', revise: 'revize istedi' };
  // bir ikondaki olaylar: adım işaretleme, dosya yükleme, mesaj
  function eventsOf(ic) {
    const out = [];
    for (const [k, r] of Object.entries(ic.stepBy || {})) out.push({ kind: 'step', step: k, at: r.at, by: r.by, byUid: r.byUid, ic });
    for (const f of ic.files) out.push({ kind: 'file', at: f.at, by: f.by, byUid: f.byUid, file: f, ic });
    for (const m of ic.chat) out.push({ kind: 'chat', at: m.at, by: m.by, byUid: m.byUid, msg: m, ic });
    return out;
  }
  const realName = v => { const t = String(v || '').trim(); return !t || /^[\s—–\-_.]*$/.test(t) || /^\(?\s*boş\s*\)?$/i.test(t) ? '' : t; };
  const titleOf = ic => realName(ic.nameTr) || realName(ic.name) || ic.row || 'Adsız ikon';
  // Türkçe ad varsa altında İngilizcesi
  const enOf = ic => { const tr = realName(ic.nameTr), en = realName(ic.name); return tr && en && en !== tr ? en : ''; };
  // durum sırası: listede bölümler bu sırayla (Revize geldi en üstte); Boyandı ve Oyunda kendiliğinden katlı
  const ORDER = ['revise', 'none', 'ref', 'started', 'drawn', 'painted', 'ingame'];
  const FOLDED_DEFAULT = new Set(['painted', 'ingame']);
  const sizeText = b => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  function ago(t) {
    if (!t) return '';
    const s = (Date.now() - t) / 1000;
    if (s < 60) return 'az önce';
    if (s < 3600) return Math.floor(s / 60) + ' dk önce';
    if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
    const d = Math.floor(s / 86400);
    if (d === 1) return 'dün';
    if (d < 30) return d + ' gün önce';
    return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  }
  const extOf = name => (/\.([a-z0-9]{2,5})$/i.exec(name || '') || [])[1] || '';
  const isImgFile = f => /^image\/(png|jpe?g|webp|gif|bmp)$/i.test(f.type || '') || /^(png|jpe?g|webp|gif|bmp)$/i.test(extOf(f.name));

  // tarayıcı önizlemesi için sahte veri deposu (gerçeği ekip verisinde)
  function fakeApi(api, key = '__iconStore') {
    const st = window[key] = window[key] || { list: [], cbs: [], folder: '', imports: null };
    const emit = () => { const cp = JSON.parse(JSON.stringify(st.list)), tr = JSON.parse(JSON.stringify(st.trash || [])); st.cbs.forEach(cb => cb(cp, tr)); };
    const me = () => (window.__co && window.__co.st.user) || { uid: 'me', name: 'Ben' };
    const find = id => st.list.find(x => x.id === id);
    const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    window[key === '__iconStore' ? '__iconEmit' : '__piconEmit'] = emit;
    return {
      iconsGet: async () => JSON.parse(JSON.stringify(st.list)),
      onIcons: cb => st.cbs.push(cb),
      onIconReveal: () => {}, onIconFolder: () => {}, onIconProgress: () => {},
      iconPatch: (id, f) => {
        const ic = find(id); if (!ic) return;
        for (const [k, v] of Object.entries(f)) {
          if (k === 'stepBy') continue;
          if (k === 'imgNames') { ic.imgNames = { ...(ic.imgNames || {}), ...v }; continue; }
          if (k === 'fileNames') { for (const x of ic.files) if (v[x.id]) x.name = v[x.id] + '.' + extOf(x.name); continue; }
          if (k !== 'steps') { ic[k] = v; continue; }
          Object.assign(ic.steps, v); ic.stepBy = ic.stepBy || {};
          for (const [s, on] of Object.entries(v)) { if (on) ic.stepBy[s] = (f.stepBy && f.stepBy[s]) || { by: me().name, byUid: me().uid, at: Date.now() }; else delete ic.stepBy[s]; }
        }
        ic.t = Date.now(); ic.by = me().name; setTimeout(emit);
      },
      iconGroupColor: (name, color) => {
        for (const ic of st.list) if (ic.group === name) ic.groupColor = color ? color.toUpperCase() : '';
        setTimeout(emit);
      },
      iconCreate: async f => {
        const id = nid();
        st.list.push({ id, group: 'Interactables', row: '', name: '', nameTr: '', asset: '', desc: '', note: '', sheetState: '', driveLink: '', steps: { ref: false, started: false, drawn: false, painted: false, ingame: false, revise: false }, stepBy: {}, preview: '', shot: '', refs: [], files: [], chat: [], ord: 0, t: Date.now(), by: me().name, ...f });
        setTimeout(emit); return id;
      },
      iconDelete: id => {
        const ic = find(id); if (!ic) return;
        st.list = st.list.filter(x => x.id !== id);
        st.trash = [{ ...ic, files: ic.files.length, chat: ic.chat.length, delAt: Date.now(), delBy: me().name, delByUid: me().uid, _rec: ic }, ...(st.trash || [])];
        setTimeout(emit);
      },
      iconTrashGet: async () => JSON.parse(JSON.stringify(st.trash || [])),
      iconRestore: async id => {
        const e = (st.trash || []).find(x => x.id === id); if (!e) return { error: 'Geri getirilemedi' };
        st.trash = st.trash.filter(x => x.id !== id); st.list.push(e._rec); setTimeout(emit); return { ok: true };
      },
      iconPurge: async ids => {
        const set = new Set(Array.isArray(ids) ? ids : [ids]), n = (st.trash || []).filter(x => set.has(x.id)).length;
        st.trash = (st.trash || []).filter(x => !set.has(x.id)); setTimeout(emit); return n ? { ok: true, n } : { error: 'Bulunamadı' };
      },
      iconChat: (id, text, images) => { const ic = find(id); if (!ic) return; ic.chat.push({ id: nid(), text, images: images || [], by: me().name, byUid: me().uid, at: Date.now() }); ic.t = Date.now(); setTimeout(emit); },
      iconChatDelete: (id, mid) => { const ic = find(id); if (!ic) return; ic.chat = ic.chat.filter(m => !(m.id === mid && m.byUid === me().uid)); setTimeout(emit); },
      iconChatRestore: (id, m) => { const ic = find(id); if (!ic || ic.chat.some(x => x.id === m.id)) return; ic.chat.push({ ...m, by: me().name, byUid: me().uid }); ic.chat.sort((a, b) => a.at - b.at); setTimeout(emit); },
      iconUpload: async (id, bytes, name, type) => {
        const ic = find(id); if (!ic) return { error: 'İkon bulunamadı' };
        let img = '';
        if (/^(png|jpe?g|webp|gif)$/i.test(extOf(name))) { const r = await api.companyImage(bytes, extOf(name).toLowerCase()); img = r && r.name || ''; }
        const v = ic.files.length ? Math.max(...ic.files.map(f => f.v)) + 1 : 1;
        ic.files.push({ id: nid(), name, v, size: bytes.byteLength || bytes.length || 0, type: type || '', img, by: me().name, byUid: me().uid, at: Date.now() });
        ic.t = Date.now(); setTimeout(emit); return { ok: true, v };
      },
      iconFileDelete: async (id, fid) => {
        const ic = find(id), f = ic && ic.files.find(x => x.id === fid);
        if (!f) return { error: 'Dosya bulunamadı' };
        ic.files = ic.files.filter(x => x.id !== fid); (st.fileTrash = st.fileTrash || {})[fid] = { id, f };
        setTimeout(emit); return { ok: true, v: f.v, name: f.name };
      },
      iconFileRestore: async (id, fid) => {
        const en = st.fileTrash && st.fileTrash[fid], ic = find(id);
        if (!en || en.id !== id || !ic) return { error: 'Artık geri alınamıyor' };
        delete st.fileTrash[fid]; ic.files.push(en.f); ic.files.sort((a, b) => a.at - b.at);
        setTimeout(emit); return { ok: true };
      },
      iconPickUpload: async () => { window.__pickedUpload = true; return null; },
      iconOpenFile: async (id, fid) => { window.__openedFile = fid; return { ok: true }; },
      iconFolder: async () => ({ folder: st.folder }),
      iconPickFolder: async () => { st.folder = window.__nextFolder || 'G:\\Drive\\WMS İkonlar'; return { folder: st.folder }; },
      iconOpenFolder: () => { window.__openedFolder = true; },
      iconImport: async () => st.imports || null
    };
  }

  function create(ctx) {
    const { $, esc, imgSrc, thumbSrc, toast, Icons } = ctx;
    const api = ctx.api.iconsGet ? ctx.api : fakeApi(ctx.api, ctx.personal ? '__piconStore' : '__iconStore');
    // İkonlarım (kişisel, Google Drive): bildirim akışı, içe aktarma ve kayıt klasörü yok; yazışma kendine not olur
    const PERSONAL = !!ctx.personal;
    const SK = k => (ctx.storePrefix || '') + k;   // bu görünümün kendi ayarları (ekip İkonlar'ıyla karışmasın)
    const FMAX = ctx.fileMax || FILE_MAX;
    const CHAT_T = PERSONAL ? 'Notlarım' : 'Yazışma';
    const host = ctx.host;
    let list = [], loaded = false;
    let mode = 'list', openId = null;
    const filter = { q: '', status: 'all', group: 'all' };
    let folder = { folder: '' };
    let listScroll = 0;
    let pendingChatImgs = [];
    let delArm = null;
    let trash = [], restoreOpen = null;   // çöp kutusu (30 gün) ve geri alınınca açılacak ikon
    const TRASH_DAYS = 30;

    // ---- okundu bilgisi (bu bilgisayarda) ----
    const SEEN = SK('sidenote-icon-seen'), BASE = SK('sidenote-icon-base');
    let seen = {}, base = Date.now();
    try { seen = JSON.parse(localStorage.getItem(SEEN)) || {}; } catch {}
    try { const b = Number(localStorage.getItem(BASE)); if (b) base = b; else localStorage.setItem(BASE, String(base)); } catch {}
    const me = () => ctx.myUid() || 'me';
    const seenAt = ic => seen[ic.id] || base;
    // ben: bu cihaz ya da aynı adla bağlı öbür cihazım (bilgisayar + telefon; aynı ad = aynı hesap)
    const nameKey = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').trim();
    const byMe = (by, byUid) => (!!byUid && byUid === me()) || (!!ctx.myName && !!nameKey(ctx.myName()) && nameKey(by) === nameKey(ctx.myName()));
    const fromOthers = e => !!e.byUid && !byMe(e.by, e.byUid);
    const newEvents = ic => { const s = seenAt(ic); return eventsOf(ic).filter(e => fromOthers(e) && e.at > s); };
    const unread = ic => newEvents(ic).length;
    // listede “YENİ · Boyandı” gibi: okunmamış en ileri adım
    const newStep = ic => { let best = null; for (const e of newEvents(ic)) if (e.kind === 'step' && (!best || STEPS.findIndex(x => x[0] === e.step) > STEPS.findIndex(x => x[0] === best))) best = e.step; return best; };
    function markSeen(ic) {
      if (!ic || unread(ic) === 0 && seen[ic.id]) return;
      seen[ic.id] = Date.now();
      try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch {}
    }
    const lastAct = ic => Math.max(ic.t || 0, ...eventsOf(ic).map(e => e.at));
    // bölüm katlama (bu bilgisayarda): Boyandı ve Oyunda kendiliğinden katlı
    const FOLD = SK('sidenote-ic-fold');
    let foldPref = {}; try { foldPref = JSON.parse(localStorage.getItem(FOLD)) || {}; } catch {}
    const isFolded = k => (k in foldPref ? !!foldPref[k] : FOLDED_DEFAULT.has(k));
    function toggleFold(k) { foldPref[k] = !isFolded(k); try { localStorage.setItem(FOLD, JSON.stringify(foldPref)); } catch {} renderRows(); }
    const byId = id => list.find(x => x.id === id);
    const groups = () => [...new Set(list.map(x => x.group))].sort((a, b) => a.localeCompare(b, 'tr'));
    // alt kategori (grup) rengi: ekipte ortak; seçilmemişse boş (görünüm varsayılan rengi kullanır)
    const groupColor = g => { const ic = list.find(x => x.group === g && x.groupColor); return ic ? ic.groupColor : ''; };
    const setGroupColor = (g, color) => { if (api.iconGroupColor) api.iconGroupColor(g, color || null); };
    const latestImg = ic => { for (let i = ic.files.length - 1; i >= 0; i--) if (ic.files[i].img) return ic.files[i].img; return ic.preview || ''; };

    function matches(ic) {
      if (filter.group !== 'all' && ic.group !== filter.group) return false;
      if (filter.status === 'unread') { if (!unread(ic)) return false; }
      else if (filter.status !== 'all' && stepOf(ic) !== filter.status) return false;
      if (filter.q) {
        const hay = lowTr([ic.name, ic.nameTr, ic.row, ic.asset, ic.desc, ic.note].join(' '));
        if (!filter.q.split(/\s+/).every(w => hay.includes(w))) return false;
      }
      return true;
    }

    // ---- ortak parçalar ----
    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
    const btn = (cls, label, icon, title) => {
      const b = el('button', cls); b.type = 'button';
      b.innerHTML = (icon ? Icons.svg(icon) : '') + (label ? '<span>' + esc(label) + '</span>' : '');
      if (title) { b.title = title; b.setAttribute('aria-label', title); }
      return b;
    };
    function thumb(name, cls) {
      const box = el('span', 'ic-thumb' + (cls ? ' ' + cls : ''));
      if (name) { const im = document.createElement('img'); im.alt = ''; im.loading = 'lazy'; im.dataset.name = name; im.src = thumbSrc(name); im.onerror = () => { im.remove(); box.classList.add('blank'); }; box.appendChild(im); }
      else box.classList.add('blank');
      return box;
    }
    async function readImageFile(file) {
      const ext = (extOf(file.name) || (file.type.split('/')[1] || 'png')).toLowerCase().replace('jpeg', 'jpg');
      const r = await ctx.api.companyImage(new Uint8Array(await file.arrayBuffer()), ext);
      if (!r || r.error) { toast((r && r.error) || 'Resim eklenemedi'); return ''; }
      if (r.uploaded === false) toast('Resim bağlantı gelince gönderilecek');
      return r.name;
    }
    const clipImageFiles = e => [...((e.clipboardData || e.dataTransfer || {}).files || [])].filter(isImgFile);

    // ---- liste ----
    function renderList() {
      const scrollEl = host.querySelector('.ic-list');
      if (scrollEl) listScroll = scrollEl.scrollTop;
      const wrap = el('div', 'ic-wrap');
      // üst çubuk: arama, yeni, diğer
      const top = el('div', 'ic-top');
      const find = el('label', 'ic-find');
      find.innerHTML = Icons.svg('search');
      const q = document.createElement('input'); q.placeholder = 'İkonlarda ara'; q.spellcheck = false; q.value = filter.qRaw || ''; q.setAttribute('aria-label', 'İkonlarda ara');
      q.oninput = () => { filter.qRaw = q.value; filter.q = lowTr(q.value).trim(); renderRows(); };
      q.onkeydown = e => { if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; filter.qRaw = ''; filter.q = ''; renderRows(); } };
      find.appendChild(q);
      const add = btn('icon-btn', '', 'plus', 'Yeni ikon');
      add.onclick = async () => {
        const id = await api.iconCreate({ group: filter.group !== 'all' ? filter.group : (groups()[0] || 'Interactables'), nameTr: '' });
        if (id) { pendingOpen = id; if (byId(id)) openIcon(id, true); }
      };
      const total = list.reduce((n, ic) => n + unread(ic), 0);
      const bell = btn('icon-btn ic-bell' + (total ? ' has' : ''), '', 'bell', total ? `Bildirimler: ${total} yeni` : 'Bildirimler');
      if (total) { const b = el('span', 'ic-badge'); b.textContent = total > 99 ? '99+' : total; bell.appendChild(b); }
      bell.onclick = () => openFeed();
      if (PERSONAL) {
        top.append(find, add);
        if (ctx.accountMenu) {   // Google hesabı: eşitleme durumu, şimdi eşitle, bağlantıyı kes
          const acc = btn('icon-btn ic-acc', '', 'user', 'Google hesabı ve eşitleme');
          acc.onclick = e => { ctx.hideMenus(); const m = ctx.menuEl; m.innerHTML = ''; ctx.accountMenu(m, (icon, label, fn, cls) => { const b = btn('item' + (cls ? ' ' + cls : ''), label, icon); b.onclick = () => { ctx.hideMenus(); fn(); }; m.appendChild(b); return b; }); ctx.showMenu(m, e.currentTarget); };
          top.appendChild(acc);
        }
      } else top.append(find, bell, add);
      if (!ctx.mobile && !PERSONAL) {   // telefonda içe aktarma, kayıt klasörü ve büyük pencere yok
        const more = btn('icon-btn', '', 'more', 'Diğer: içe aktar, kayıt klasörü');
        more.onclick = e => openMore(e.currentTarget);
        top.appendChild(more);
        if (!ctx.BOARD) { const big = btn('icon-btn', '', 'board', 'Büyük pencerede aç'); big.onclick = () => ctx.openBig(); top.insertBefore(big, more); }
      }
      wrap.appendChild(top);
      // durum çipleri + ilerleme
      const bar = el('div', 'ic-bar');
      const chips = el('div', 'ic-chips');
      const inGroup = list.filter(ic => filter.group === 'all' || ic.group === filter.group);
      for (const [k, label] of STATUS) {
        const n = k === 'all' ? inGroup.length : k === 'unread' ? inGroup.filter(ic => unread(ic)).length : inGroup.filter(ic => stepOf(ic) === k).length;
        if (k !== 'all' && !n && filter.status !== k) continue;   // boş süzgeç görünmez
        const c = btn('ic-chip' + (filter.status === k ? ' on' : '') + (k === 'unread' ? ' unread' : ORDER.includes(k) ? ' st-' + k : ''), label + (n ? ' ' + n : ''));
        c.setAttribute('aria-pressed', filter.status === k ? 'true' : 'false');
        c.onclick = () => { filter.status = filter.status === k && k !== 'all' ? 'all' : k; render(); };
        chips.appendChild(c);
      }
      bar.appendChild(chips);
      if (ctx.BOARD && !ctx.sideGroups && groups().length > 1) {
        const gs = el('div', 'ic-chips groups');
        for (const g of ['all', ...groups()]) {
          const c = btn('ic-chip' + (filter.group === g ? ' on' : ''), g === 'all' ? 'Bütün gruplar' : g);
          if (g !== 'all' && groupColor(g)) c.style.boxShadow = `inset 3px 0 0 ${groupColor(g)}`;
          c.onclick = () => setGroup(g); gs.appendChild(c);
        }
        bar.appendChild(gs);
      }
      const painted = inGroup.filter(ic => ic.steps.painted).length, ing = inGroup.filter(ic => ic.steps.ingame).length, rev = inGroup.filter(ic => ic.steps.revise).length;
      const prog = el('div', 'ic-prog');
      prog.title = `${painted} boyandı · ${ing} oyunda · toplam ${inGroup.length}`;
      prog.innerHTML = `<i><b style="width:${inGroup.length ? Math.round(painted / inGroup.length * 100) : 0}%"></b></i><span>${painted}/${inGroup.length} boyandı · ${ing} oyunda${rev ? ` · <em class="rv">${rev} revize</em>` : ''}</span>`;
      bar.appendChild(prog);
      wrap.appendChild(bar);
      const rows = el('div', 'ic-list'); rows.setAttribute('role', 'list');
      wrap.appendChild(rows);
      // sürüklerken üstte bütün durumlar (boş olanlar da): sayfayı kaydırmadan bırakılacak yer
      const dbar = el('div', 'ic-dropbar'); dbar.setAttribute('aria-hidden', 'true');
      for (const k of ORDER) {
        const z = el('div', 'ic-dz st-' + k); z.dataset.st = k;
        z.innerHTML = '<i class="sq"></i><span></span>';
        z.querySelector('span').textContent = (STATUS.find(x => x[0] === k) || [, STEP_LABEL[k]])[1];
        statusDrop(z, k); dbar.appendChild(z);
      }
      wrap.appendChild(dbar);
      host.replaceChildren(wrap);
      renderRows();
      rows.scrollTop = listScroll;
    }
    function renderRows() {
      const rows = host.querySelector('.ic-list'); if (!rows) return;
      if (!dragId) host.classList.remove('ic-dragging');   // yarım kalmış sürüklemenin şeridi kalmasın
      const shown = list.filter(matches);
      const els = [];
      if (!list.length) {
        const e = el('div', 'empty');
        e.innerHTML = PERSONAL ? '<b>Henüz ikon yok.</b><br><b>+</b> ile ilk ikonunu ekle.' : '<b>Henüz ikon yok.</b><br>Sheet’teki listeyi içe aktar ya da <b>+</b> ile ilk ikonu ekle.';
        if (!PERSONAL) { const b = el('button', 'btn primary', 'Listeyi içe aktar'); b.type = 'button'; b.onclick = doImport; e.append(document.createElement('br'), b); }
        els.push(e);
      } else if (!shown.length) {
        els.push(el('div', 'empty', '<b>Bu süzgeçte ikon yok.</b>'));
      }
      // aranırken, okunmamışlar ya da tek durum seçiliyken bölümler açık
      const allOpen = !!filter.q || filter.status !== 'all';
      for (const k of ORDER) {
        const items = shown.filter(ic => stepOf(ic) === k);
        if (!items.length) continue;
        const folded = !allOpen && isFolded(k);
        const sec = el('section', 'ic-ssec st-' + k + (folded ? ' folded' : ''));
        sec.dataset.st = k;
        const head = el('button', 'ic-shead'); head.type = 'button';
        head.innerHTML = Icons.svg('chev') + '<i class="sq"></i><span class="l"></span><span class="n"></span>';
        head.querySelector('.l').textContent = STEP_LABEL[k];
        head.querySelector('.n').textContent = items.length;
        head.setAttribute('aria-expanded', folded ? 'false' : 'true');
        head.title = allOpen ? STEP_LABEL[k] : folded ? 'Göster' : 'Katla';
        if (!allOpen) head.onclick = () => toggleFold(k);
        else head.classList.add('fixed');
        sec.appendChild(head);
        // katlı bölümde yalnız yeni olanlar görünür (ör. sanatçının yeni boyadığı ikon gözden kaçmasın)
        const vis = folded ? items.filter(ic => newStep(ic) || unread(ic)) : items;
        if (folded && vis.length) { const nn = el('span', 'nn'); nn.textContent = vis.length + ' yeni'; head.appendChild(nn); }
        if (vis.length) {
          const grid = el('div', 'ic-grid'); grid.setAttribute('aria-label', STEP_LABEL[k]);
          for (const ic of vis) grid.appendChild(tile(ic));
          sec.appendChild(grid);
        }
        statusDrop(sec, k);
        els.push(sec);
      }
      rows.replaceChildren(...els);
    }
    // kutucuk: resim, Türkçe ad, altında İngilizcesi; yalnız YENİ, okunmamış sayısı ve (son 24 saatte) zaman
    function tile(ic) {
      // düğme değil: Chromium düğmeden başlayan sürüklemeyi yarıda kesiyor; klavyeyle Enter / Boşluk açar
      const t = el('div', 'ic-tile'); t.tabIndex = 0; t.setAttribute('role', 'button'); t.dataset.id = ic.id;
      t.appendChild(thumb(latestImg(ic)));
      const nm = el('span', 'ic-tname'); nm.textContent = titleOf(ic);
      if (!realName(ic.nameTr) && !realName(ic.name)) nm.classList.add('noname');   // adı yok: asset adı sönük
      t.appendChild(nm);
      const en = enOf(ic);
      if (en) { const e = el('span', 'ic-ten'); e.textContent = en; t.appendChild(e); }
      const la = lastAct(ic);
      if (la && Date.now() - la < 864e5) { const w = el('span', 'ic-twhen'); w.textContent = ago(la); t.appendChild(w); }
      const ns = newStep(ic), u = unread(ic);
      if (ns) { const tg = el('span', 'ic-new'); tg.textContent = 'YENİ'; tg.title = 'Yeni: ' + ((STEPS.find(x => x[0] === ns) || [, ns])[1]); t.appendChild(tg); }
      if (u) { const b = el('span', 'ic-badge'); b.textContent = u > 99 ? '99+' : u; b.title = u + ' yeni'; t.appendChild(b); }
      if (ns || u) t.classList.add('has-new');
      // ayrıntılar üzerine gelince
      t.title = [titleOf(ic) + (en ? ' · ' + en : ''), 'Durum: ' + STEP_LABEL[stepOf(ic)],
        ic.row && ic.row !== titleOf(ic) ? 'Asset: ' + ic.row : '', groups().length > 1 ? 'Grup: ' + ic.group : '',
        [ic.files.length ? ic.files.length + ' dosya' : '', ic.chat.length ? ic.chat.length + ' mesaj' : ''].filter(Boolean).join(' · '),
        la ? 'Son hareket: ' + ago(la) : '', 'Sürükleyip başka bir duruma bırakabilirsin'].filter(Boolean).join('\n');
      t.onclick = () => openIcon(ic.id);
      t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIcon(ic.id); } };
      t.setAttribute('aria-label', titleOf(ic) + (en ? ', ' + en : '') + ', ' + STEP_LABEL[stepOf(ic)] + (ns || u ? ', yeni' : ''));
      t.draggable = true;
      t.ondragstart = e => {
        e.dataTransfer.setData(DRAG_MIME, ic.id); e.dataTransfer.effectAllowed = 'move';
        dragId = ic.id;
        // görünümü sürükleme başladıktan sonra değiştir (aynı anda değişince sürükleme iptal olabiliyor)
        setTimeout(() => {
          t.classList.add('dragging'); host.classList.add('ic-dragging');
          host.querySelectorAll('.ic-dz').forEach(z => z.classList.toggle('cur', z.dataset.st === stepOf(ic)));
        }, 0);
      };
      t.ondragend = () => { t.classList.remove('dragging'); endDrag(); };
      return t;
    }
    // kutucuğu bir durum bölümüne bırak: ikonun durumu o olur
    const DRAG_MIME = 'application/x-sidenote-icon';
    let dragId = null;   // sürüklenen ikon (liste yeniden çizilse de üstteki şerit açık kalsın)
    function endDrag() { dragId = null; host.classList.remove('ic-dragging'); host.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); }
    document.addEventListener('dragend', () => { if (dragId) endDrag(); }, true);
    const isIconDrag = e => [...(e.dataTransfer && e.dataTransfer.types || [])].includes(DRAG_MIME);
    function statusDrop(sec, k) {
      sec.addEventListener('dragover', e => {
        if (!isIconDrag(e)) return;
        e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move';
        if (!sec.classList.contains('drop')) { host.querySelectorAll('.ic-ssec.drop, .ic-dz.drop').forEach(x => x.classList.remove('drop')); sec.classList.add('drop'); }
      });
      sec.addEventListener('dragleave', e => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('drop'); });
      sec.addEventListener('drop', e => {
        if (!isIconDrag(e)) return;
        e.preventDefault(); e.stopPropagation();
        sec.classList.remove('drop');
        const ic = byId(e.dataTransfer.getData(DRAG_MIME));
        endDrag();
        if (ic) setStatus(ic, k);
      });
    }
    // durumu değiştir: hedef adım ve öncekiler işaretlenir, sonraki adımlar kalkar; geri alınabilir
    function setStatus(ic, k) {
      if (stepOf(ic) === k) return;
      const idx = STEPS.findIndex(x => x[0] === k);
      const patch = {}, before = {}, oldBy = {};
      STEPS.forEach(([s], i) => {
        if (i > idx && ic.steps[s]) patch[s] = false;
        else if ((i === idx || (i < idx && k !== 'revise')) && !ic.steps[s]) patch[s] = true;
      });
      if (!Object.keys(patch).length) return;
      for (const s of Object.keys(patch)) { before[s] = !!ic.steps[s]; if (ic.stepBy && ic.stepBy[s]) oldBy[s] = ic.stepBy[s]; }
      api.iconPatch(ic.id, { steps: patch });
      toast(`“${titleOf(ic)}”: ${STEP_LABEL[k]}`, 'Geri al', () => api.iconPatch(ic.id, { steps: before, stepBy: oldBy }), 7000);
    }

    // ---- diğer menüsü ----
    function openMore(anchor) {
      ctx.hideMenus();
      const m = ctx.menuEl;
      m.innerHTML = '';
      const item = (icon, label, fn, cls) => { const b = btn('item' + (cls ? ' ' + cls : ''), label, icon); b.onclick = () => { ctx.hideMenus(); fn(); }; m.appendChild(b); };
      item('download', 'Sheet listesini içe aktar…', doImport);
      if (api.iconRefFolder) item('image', 'Klasörden referans görsel ekle…', doRefFolder);
      const lab = el('div', 'label'); lab.textContent = 'KAYIT KLASÖRÜ'; m.appendChild(lab);
      const info = el('div', 'ic-folder-info'); info.textContent = folder.folder || 'Seçilmedi: yüklenen dosyalar yalnızca uygulamada'; m.appendChild(info);
      item('folder', folder.folder ? 'Klasörü değiştir…' : 'Klasör seç…', pickFolder);
      if (folder.folder) item('external', 'Klasörü aç', () => api.iconOpenFolder());
      ctx.showMenu(m, anchor);
    }
    async function pickFolder() {
      const r = await api.iconPickFolder();
      if (r && r.folder) { folder = r; toast('Final dosyalar artık buraya kaydedilecek: ' + r.folder, null, null, 5000); render(); }
    }
    async function doImport() {
      const r = await api.iconImport();
      if (!r) return;
      if (r.error) { toast(r.error); return; }
      toast(`${r.added} ikon eklendi` + (r.skipped ? ` · ${r.skipped} zaten vardı` : ''), null, null, 5000);
    }

    // Klasördeki görseller adlarına göre ikonların referanslarına eklenir (T_Cabinet_A1.png → Cabinet)
    async function doRefFolder() {
      const r = await api.iconRefFolder(filter.group);
      if (!r) return;
      if (r.error) { toast(r.error); return; }
      const parts = [`${r.added} görsel ${r.icons} ikona eklendi`];
      if (r.dup) parts.push(`${r.dup} zaten ekliydi`);
      if (r.failed) parts.push(`${r.failed} okunamadı`);
      if (r.unmatched.length) parts.push(`eşleşmeyen: ${r.unmatched.slice(0, 4).join(', ')}${r.unmatched.length > 4 ? '…' : ''}`);
      toast(parts.join(' · '), null, null, 9000);
    }

    // ---- çöp kutusu: silinen ikonlar 30 gün durur; ekipte herkes görür, geri getirir ya da kalıcı siler ----
    function openTrash() {
      const scrollEl = host.querySelector('.ic-list'); if (scrollEl) listScroll = scrollEl.scrollTop;
      flushPatches(); mode = 'trash'; openId = null; ctx.onChange(); render();
    }
    async function restoreIcon(id, open) {
      const r = await api.iconRestore(id);
      if (!r || r.error) { toast((r && r.error) || 'Geri getirilemedi'); return; }
      if (open) restoreOpen = id;
      toast('İkon geri getirildi');
    }
    function purgeIcons(items) {
      if (!items.length) return;
      const one = items.length === 1;
      ctx.confirm(one ? `“${titleOf(items[0])}” kalıcı olarak silinsin mi? ${PERSONAL ? 'Notları' : 'Yazışması'} ve dosyaları da gider, geri getirilemez.`
        : `Çöp kutusundaki ${items.length} ikon kalıcı olarak silinsin mi? ${PERSONAL ? 'Notları' : 'Yazışmaları'} ve dosyaları da gider, geri getirilemez.`,
      async () => {
        const r = await api.iconPurge(items.map(x => x.id));
        if (!r || r.error) toast((r && r.error) || 'Silinemedi');
        else toast(one ? 'Kalıcı olarak silindi' : `${r.n} ikon kalıcı olarak silindi`);
      }, { title: one ? 'Kalıcı olarak sil' : 'Çöp kutusunu boşalt', ok: one ? 'Kalıcı sil' : 'Boşalt' });
    }
    function trashLeft(e) { return Math.max(1, Math.ceil((e.delAt + TRASH_DAYS * 864e5 - Date.now()) / 864e5)); }
    function renderTrash() {
      const wrap = el('div', 'ic-detail ic-feed ic-trash');
      const head = el('div', 'ic-dhead');
      const back = btn('icon-btn', '', 'back', 'Listeye dön (Esc)'); back.onclick = backToList;
      const title = el('div', 'ic-dtitle');
      const h = el('b', 'ic-dname'); h.textContent = 'Çöp kutusu';
      const sm = el('small', 'ic-dsub'); sm.textContent = trash.length ? trash.length + ' ikon' : 'Boş';
      title.append(h, sm);
      head.append(back, title);
      if (trash.length) { const em = btn('btn ic-empty', 'Boşalt', 'trash'); em.onclick = () => purgeIcons(trash.slice()); head.appendChild(em); }
      wrap.appendChild(head);
      const body = el('div', 'ic-list ic-events');
      const info = el('div', 'ic-trinfo', PERSONAL ? `Silinen ikonlar ${TRASH_DAYS} gün burada kalır, sonra notları ve dosyalarıyla tamamen silinir (dosyalar Drive çöpüne gider).` : `Silinen ikonlar ${TRASH_DAYS} gün burada kalır, sonra yazışması ve dosyalarıyla tamamen silinir. Ekipte herkes görür ve geri getirebilir.`);
      const rows = trash.map(e => {
        const r = el('div', 'ic-ev ic-tr');
        r.appendChild(thumb(e.preview || e.shot, 'small'));
        const mid = el('span', 'ic-mid');
        const l1 = el('span', 'ic-evt'); const nm = el('b'); nm.textContent = titleOf(e); l1.append(nm, document.createTextNode(' · ' + e.group));
        const extra = [e.files ? e.files + ' dosya' : '', e.chat ? e.chat + ' mesaj' : ''].filter(Boolean).join(', ');
        const l2 = el('span', 'ic-meta'); l2.textContent = [(e.delBy ? e.delBy + ' sildi · ' : '') + ago(e.delAt), trashLeft(e) + ' gün sonra tamamen silinir', extra].filter(Boolean).join(' · ');
        mid.append(l1, l2);
        const acts = el('span', 'ic-tra');
        const rb = btn('btn primary', 'Geri getir'); rb.onclick = () => restoreIcon(e.id, false);
        const pb = btn('icon-btn', '', 'trash', 'Kalıcı olarak sil'); pb.onclick = () => purgeIcons([e]);
        acts.append(rb, pb);
        r.append(mid, acts);
        return r;
      });
      if (!rows.length) rows.push(el('div', 'empty', '<b>Çöp kutusu boş.</b><br>Sildiğin ikonlar burada görünür.'));
      body.replaceChildren(info, ...rows);
      wrap.appendChild(body);
      host.replaceChildren(wrap);
    }

    // ---- bildirimler: başkalarının adım işaretlemesi, dosyası ve mesajı ----
    function openFeed() {
      const scrollEl = host.querySelector('.ic-list'); if (scrollEl) listScroll = scrollEl.scrollTop;
      flushPatches(); mode = 'feed'; openId = null; ctx.onChange(); render();
    }
    function feedText(e) {
      if (e.kind === 'step') return STEP_DONE[e.step] || e.step;
      if (e.kind === 'file') return `v${e.file.v} yükledi · ${e.file.name}`;
      const t = e.msg.text ? e.msg.text.replace(/\s+/g, ' ') : '';
      return t ? 'yazdı: “' + (t.length > 90 ? t.slice(0, 88) + '…' : t) + '”' : 'resim gönderdi';
    }
    function renderFeed() {
      const wrap = el('div', 'ic-detail ic-feed');
      const head = el('div', 'ic-dhead');
      const back = btn('icon-btn', '', 'back', 'Listeye dön (Esc)'); back.onclick = backToList;
      const title = el('div', 'ic-dtitle');
      const h = el('b', 'ic-dname'); h.textContent = 'Bildirimler';
      const all = list.flatMap(eventsOf).filter(fromOthers).sort((a, b) => b.at - a.at);
      const fresh = all.filter(e => e.at > seenAt(e.ic));
      const sm = el('small', 'ic-dsub'); sm.textContent = fresh.length ? fresh.length + ' yeni' : 'Yeni bir şey yok';
      title.append(h, sm);
      head.append(back, title);
      if (fresh.length) {
        const rd = btn('btn ic-readall', 'Hepsini okundu say', 'check');
        rd.onclick = () => { const t = Date.now(); for (const ic of list) seen[ic.id] = t; try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch {} ctx.onChange(); render(); };
        head.appendChild(rd);
      }
      wrap.appendChild(head);
      const body = el('div', 'ic-list ic-events');
      const items = all.slice(0, 80).map(e => {
        const r = el('button', 'ic-ev' + (e.at > seenAt(e.ic) ? ' new' : '') + ' k-' + (e.kind === 'step' ? e.step : e.kind)); r.type = 'button';
        r.appendChild(thumb(e.kind === 'file' && e.file.img ? e.file.img : latestImg(e.ic), 'small'));
        const mid = el('span', 'ic-mid');
        const l1 = el('span', 'ic-evt'); const who = el('b'); who.textContent = e.by || 'Biri'; l1.append(who, document.createTextNode(' ' + feedText(e)));
        const l2 = el('span', 'ic-meta'); l2.textContent = titleOf(e.ic) + ' · ' + ago(e.at);
        mid.append(l1, l2);
        const ico = el('span', 'ic-evi'); ico.innerHTML = Icons.svg(e.kind === 'chat' ? 'send' : e.kind === 'file' ? 'upload' : e.step === 'revise' ? 'history' : 'check');
        r.append(mid, ico);
        r.onclick = () => openIcon(e.ic.id);
        return r;
      });
      if (!items.length) items.push(el('div', 'empty', '<b>Henüz bildirim yok.</b><br>Biri ikonu başlattığında, çizdiğinde, boyadığında, dosya yüklediğinde ya da yazdığında burada görünür.'));
      body.replaceChildren(...items);
      wrap.appendChild(body);
      host.replaceChildren(wrap);
    }

    // ---- ikon sayfası ----
    let pendingOpen = null;
    function openIcon(id, focusName) {
      const scrollEl = host.querySelector('.ic-list'); if (scrollEl) listScroll = scrollEl.scrollTop;
      mode = 'detail'; openId = id; pendingChatImgs = []; delArm = null;
      ctx.onChange();
      render();
      if (focusName) { const f = host.querySelector('[data-f="nameTr"]'); if (f) f.focus(); }
    }
    function backToList() { mode = 'list'; openId = null; ctx.onChange(); render(); }

    let patchT = {}, patchBuf = {};
    function patch(id, fields, now) {
      patchBuf[id] = { ...(patchBuf[id] || {}), ...fields };
      clearTimeout(patchT[id]);
      const go = () => { const f = patchBuf[id]; delete patchBuf[id]; if (f) api.iconPatch(id, f); };
      if (now) go(); else patchT[id] = setTimeout(go, 500);
    }
    function flushPatches() { for (const id of Object.keys(patchBuf)) { clearTimeout(patchT[id]); patch(id, {}, true); } }

    // İkonlarım sade: Tasarım, Notlarım ve ad/grup dışındaki bilgiler yok. Daha önce yazılmış bir şey varsa
    // kaybolmuş gibi olmasın diye yalnız o dolu alan görünür. Ekip İkonlar'ında hepsi her zaman var.
    const EXTRA_F = ['desc', 'note', 'name', 'row', 'asset', 'driveLink'];
    const has = (ic, k) => !PERSONAL || !!(k === 'chat' ? ic.chat.length : String(ic[k] || '').trim());
    const extrasOf = ic => PERSONAL ? [...EXTRA_F, 'chat'].filter(k => has(ic, k)) : [];
    function renderDetail(ic) {
      const wrap = el('div', 'ic-detail'); wrap.dataset.id = ic.id; wrap.dataset.extras = extrasOf(ic).join();
      // başlık
      const head = el('div', 'ic-dhead');
      const back = btn('icon-btn', '', 'back', 'Listeye dön (Esc)'); back.onclick = () => { flushPatches(); backToList(); };
      const title = el('div', 'ic-dtitle');
      const h = el('b', 'ic-dname'); h.textContent = titleOf(ic);
      const sm = el('small', 'ic-dsub'); sm.textContent = [ic.group, ic.row].filter(Boolean).join(' · ');
      title.append(h, sm);
      const del = btn('icon-btn ic-del', '', 'trash', `Çöp kutusuna taşı (${TRASH_DAYS} gün durur, geri getirilebilir)`);
      del.onclick = () => {
        const id = ic.id, name = titleOf({ ...(byId(id) || ic), ...(patchBuf[id] || {}) });   // yazılıp henüz gitmemiş ad da sayılır
        flushPatches();
        api.iconDelete(id); backToList();
        toast(`“${name}” çöp kutusuna taşındı`, 'Geri al', () => restoreIcon(id, true), 8000);
      };
      head.append(back, title, del);
      wrap.appendChild(head);
      const scroll = el('div', 'ic-dbody');
      wrap.appendChild(scroll);

      // durum adımları
      const steps = el('div', 'ic-steps'); steps.setAttribute('role', 'group'); steps.setAttribute('aria-label', 'Durum');
      for (const [k, label] of STEPS) {
        if (k === 'revise') continue;
        const b = btn('ic-step', label, 'check'); b.dataset.step = k;
        b.setAttribute('aria-pressed', ic.steps[k] ? 'true' : 'false');
        b.onclick = () => {
          const on = b.getAttribute('aria-pressed') !== 'true', patch = { [k]: on };
          // bir adım işaretlenince önceki adımlar da işaretlenir (ör. "Oyuna eklendi" → referans, başlandı, çizildi, boyandı)
          if (on) for (const [s] of STEPS.slice(0, STEPS.findIndex(x => x[0] === k))) if (!ic.steps[s]) patch[s] = true;
          for (const s of Object.keys(patch)) { const sb = steps.querySelector(`[data-step="${s}"]`); if (sb) sb.setAttribute('aria-pressed', patch[s] ? 'true' : 'false'); }
          api.iconPatch(ic.id, { steps: patch });
        };
        steps.appendChild(b);
      }
      scroll.appendChild(steps);
      // revize: işaretlenince ikon listede "Revize geldi" bölümüne geçer, sanatçıya bildirim gider
      const rev = el('div', 'ic-rev'); rev.dataset.part = 'rev';
      fillRev(rev, ic);
      scroll.appendChild(rev);

      // geniş pencerede iki bağımsız sütun (biri uzayınca öbürünün altında boşluk kalmaz);
      // dar görünümde sütunlar kaybolur, bölümler sırayla alt alta dizilir
      const cols = el('div', 'ic-dcols'), colL = el('div', 'ic-dcol'), colR = el('div', 'ic-dcol');
      cols.append(colL, colR);
      scroll.appendChild(cols);
      const put = (col, sec, order) => { sec.box.style.order = order; col.appendChild(sec.box); };

      // görseller: mevcut ikon, oyundan görüntü ve eklenen her görsel (referans) aynı büyük kutularda;
      // altlarında boy tutamağı. Yeni görsel: başlıktaki düğme, panele sürükle-bırak ya da Ctrl+V.
      const imgs = section('Görseller', 'image');
      imgs.body.classList.add('ic-imgs');
      const kbd = el('span', 'ic-kbd'); kbd.textContent = 'Ctrl+V'; kbd.title = 'Panodaki resmi yeni görsel olarak yapıştırır';
      const addImg = btn('btn ic-up ic-addimg', 'Görsel ekle', 'plus', 'Görsel ekle (Ctrl+V ile panodan da yapıştırabilirsin)');
      addImg.onclick = () => chooseFiles(fs => addRefs(ic.id, fs), true);
      if (ctx.mobile) imgs.head.append(addImg); else imgs.head.append(kbd, addImg);
      const imgRow = el('div', 'ic-imgrow'); imgRow.dataset.part = 'imgs';
      imgs.body.append(imgRow, imgGrip(imgs.body));
      imgDrop(imgs.box, ic.id);
      applyImgH(imgs.body);
      put(colL, imgs, 1);

      // tasarım notu
      const brief = section('Tasarım', 'pencil');
      if (has(ic, 'desc')) brief.body.append(field(ic, 'desc', 'İkon açıklaması (yeni tasarım)', 'textarea', PERSONAL ? 'Ne çizilecek, nasıl görünmeli' : 'Sanatçı için: ne çizilecek, nasıl görünmeli'));
      if (has(ic, 'note')) brief.body.append(field(ic, 'note', 'Not', 'textarea'));
      if (brief.body.childElementCount) put(colR, brief, 2);

      // final dosyalar
      const files = section('Final dosyalar', 'upload');
      const up = btn('btn primary ic-up', 'Yükle', 'upload', 'Dosya yükle');
      up.onclick = async () => {
        const res = await api.iconPickUpload(ic.id);
        if (Array.isArray(res)) { const bad = res.find(r => r && r.error); if (bad) toast(bad.error, null, null, 6000); else if (res.length) toast(res.length > 1 ? res.length + ' dosya yüklendi' : 'Dosya yüklendi'); }
      };
      files.head.appendChild(up);
      files.body.dataset.part = 'files';
      files.box.classList.add('ic-drop');
      dropZone(files.box, fs => uploadFiles(ic.id, fs));
      put(colL, files, 3);

      // yazışma
      const chat = section(CHAT_T, 'send');
      const msgs = el('div', 'ic-msgs'); msgs.dataset.part = 'chat';
      const pend = el('div', 'ic-pend'); pend.dataset.part = 'pend';
      const form = el('div', 'ic-form');
      const ta = document.createElement('textarea'); ta.rows = 1; ta.placeholder = PERSONAL ? 'Not yaz… (resim yapıştırabilirsin)' : 'Mesaj yaz… (resim yapıştırabilirsin)'; ta.spellcheck = false; ta.className = 'ic-chatin'; ta.setAttribute('aria-label', 'Mesaj');
      const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; };
      ta.oninput = grow;
      ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
      ta.onpaste = async e => { const fs = clipImageFiles(e); if (!fs.length) return; e.preventDefault(); for (const f of fs) { const n = await readImageFile(f); if (n) pendingChatImgs.push(n); } renderPend(); };
      const pic = btn('icon-btn', '', 'image', 'Resim ekle');
      const fileIn = document.createElement('input'); fileIn.type = 'file'; fileIn.accept = 'image/*'; fileIn.multiple = true; fileIn.hidden = true;
      pic.onclick = () => fileIn.click();
      fileIn.onchange = async () => { for (const f of fileIn.files) { const n = await readImageFile(f); if (n) pendingChatImgs.push(n); } fileIn.value = ''; renderPend(); };
      const go = btn('icon-btn primary ic-send', '', 'send', 'Gönder (Enter)');
      function send() {
        const text = ta.value.trim();
        if (!text && !pendingChatImgs.length) return;
        api.iconChat(ic.id, text, pendingChatImgs.slice());
        ta.value = ''; pendingChatImgs = []; grow(); renderPend();
      }
      go.onclick = send;
      form.append(ta, pic, go, fileIn);
      chat.body.append(msgs, pend, form);
      if (has(ic, 'chat')) put(colR, chat, 4);

      // bilgiler
      const info = section('Bilgiler', 'list');
      const grid = el('div', 'ic-grid');
      grid.append(field(ic, 'nameTr', PERSONAL ? 'Ad' : 'Türkçe ad'));
      if (has(ic, 'name')) grid.append(field(ic, 'name', PERSONAL ? 'İngilizce ad' : 'Ad (Name)'));
      if (has(ic, 'row')) grid.append(field(ic, 'row', 'Satır (DataTable)'));
      grid.append(field(ic, 'group', 'Grup'));
      info.body.append(grid);
      if (has(ic, 'asset')) info.body.append(field(ic, 'asset', 'Mevcut asset yolu'));
      const dl = el('div', 'ic-link');
      dl.append(field(ic, 'driveLink', 'Drive linki (büyük dosyalar için)'));
      const open = btn('btn', 'Aç', 'external', 'Linki aç'); open.onclick = () => { const v = (byId(ic.id) || ic).driveLink; if (/^https?:\/\//.test(v)) ctx.api.openLink(v); else toast('Önce bir bağlantı yaz'); };
      dl.appendChild(open);
      if (has(ic, 'driveLink')) info.body.appendChild(dl);
      if (ic.sheetState) { const s = el('div', 'ic-hint'); s.textContent = 'Sheet’teki durum: ' + ic.sheetState; info.body.appendChild(s); }
      const by = el('div', 'ic-hint'); by.dataset.part = 'by'; info.body.appendChild(by);
      if (PERSONAL) { colR.prepend(info.box); info.box.style.order = 2; } else put(colL, info, 5);   // İkonlarım: ad ve grup görsellerin hemen ardında

      host.replaceChildren(wrap);
      updateDetail(ic);
      // ilk açılışta yazışmanın sonu görünsün
      msgs.scrollTop = msgs.scrollHeight;
    }
    function section(title, icon) {
      const box = el('section', 'ic-sec');
      const head = el('div', 'ic-sech'); head.innerHTML = Icons.svg(icon) + '<b></b><span class="fill"></span>';
      head.querySelector('b').textContent = title;
      const body = el('div', 'ic-secb');
      box.append(head, body);
      return { box, head, body };
    }
    function field(ic, key, label, kind, ph) {
      const wrap = el('label', 'ic-field');
      const l = el('span', 'ic-lab'); l.textContent = label;
      const inp = document.createElement(kind === 'textarea' ? 'textarea' : 'input');
      inp.dataset.f = key; inp.value = ic[key] || ''; inp.spellcheck = false;
      if (ph) inp.placeholder = ph;
      if (kind === 'textarea') { inp.rows = 2; const g = () => { inp.style.height = 'auto'; inp.style.height = Math.min(320, inp.scrollHeight + 2) + 'px'; }; inp.addEventListener('input', g); requestAnimationFrame(g); }
      inp.addEventListener('input', () => {
        patch(ic.id, { [key]: inp.value });
        if (key === 'nameTr' || key === 'name' || key === 'row' || key === 'group') { const cur = { ...(byId(ic.id) || ic), [key]: inp.value }; host.querySelector('.ic-dname').textContent = titleOf(cur); host.querySelector('.ic-dsub').textContent = [cur.group, cur.row].filter(Boolean).join(' · '); }
      });
      inp.addEventListener('blur', () => patch(ic.id, {}, true));
      wrap.append(l, inp);
      return wrap;
    }
    function dropZone(box, onFiles) {
      box.addEventListener('dragover', e => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); box.classList.add('over'); } });
      box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('over'); });
      box.addEventListener('drop', e => { box.classList.remove('over'); const fs = [...(e.dataTransfer.files || [])]; if (!fs.length) return; e.preventDefault(); e.stopPropagation(); onFiles(fs); });
    }
    async function uploadFiles(id, fs) {
      let ok = 0, lastV = 0;
      for (const f of fs) {
        if (f.size > FMAX) { toast(PERSONAL ? `${f.name} çok büyük (en fazla ${Math.round(FMAX / 1048576)} MB).` : `${f.name} çok büyük (en fazla 10 MB). Büyük dosyayı Drive’a koyup linkini “Drive linki” alanına yapıştır.`, null, null, 7000); continue; }
        toast(`${f.name} yükleniyor…`, null, null, 60000);
        const r = await api.iconUpload(id, new Uint8Array(await f.arrayBuffer()), f.name, f.type || '');
        if (!r || r.error) toast((r && r.error) || 'Dosya yüklenemedi', null, null, 6000); else { ok++; lastV = r.v || lastV; }
      }
      if (ok) toast(ok > 1 ? ok + ' dosya yüklendi' : 'Dosya yüklendi' + (lastV ? ' (v' + lastV + ')' : ''));
    }
    // yanlış yüklenen sürümü sil (ekipten herkes); "Geri al" ile aynı sürüm geri gelir
    async function deleteFile(id, f) {
      const r = await api.iconFileDelete(id, f.id);
      if (!r || r.error) { toast((r && r.error) || 'Dosya silinemedi'); return; }
      toast(`v${f.v} · ${f.name} silindi`, 'Geri al', async () => { const x = await api.iconFileRestore(id, f.id); if (x && x.error) toast(x.error); }, 8000);
    }
    function renderPend() {
      const p = host.querySelector('[data-part="pend"]'); if (!p) return;
      p.replaceChildren(...pendingChatImgs.map((n, i) => {
        const t = thumb(n, 'small');
        const x = btn('ic-x', '', 'x', 'Kaldır'); x.onclick = () => { pendingChatImgs.splice(i, 1); renderPend(); };
        t.appendChild(x); return t;
      }));
    }
    // revize kutusu: kapalıyken "Revize geldi" düğmesi; açıkken kim, ne zaman ve "Revize bitti"
    function fillRev(box, ic) {
      const on = !!ic.steps.revise, r = (ic.stepBy || {}).revise;
      const sig = on ? 'on|' + (r ? r.by + '|' + r.at + '|' + ago(r.at) : '') : 'off';
      if (box.dataset.sig === sig) return;
      box.dataset.sig = sig;
      box.classList.toggle('on', on);
      box.replaceChildren();
      if (on) {
        const t = el('div', 'ic-revt'); t.innerHTML = Icons.svg('history');
        const b = el('b'); b.textContent = 'Revize geldi';
        const m = el('small'); m.textContent = r ? [r.by, ago(r.at)].filter(Boolean).join(' · ') : '';
        t.append(b, m);
        const done = btn('btn ic-revdone', 'Revize bitti', 'check', 'Revize bitti: ikon önceki durumuna döner');
        done.onclick = () => { api.iconPatch(ic.id, { steps: { revise: false } }); toast('Revize bitti'); };
        box.append(t, done);
      } else {
        const b = btn('ic-revbtn', 'Revize geldi', 'history', PERSONAL ? 'Revize geldi: ikon listede “Revize geldi” bölümüne geçer' : 'Revize geldi: ikon listede “Revize geldi” bölümüne geçer, sanatçıya bildirim gider');
        b.onclick = () => {
          api.iconPatch(ic.id, { steps: { revise: true } });
          toast(`Revize geldi · ne değişecek, ${CHAT_T}’a yaz`, null, null, 6000);
          const ta = host.querySelector('.ic-detail .ic-chatin');
          if (ta) { ta.placeholder = 'Revize notu: ne değişecek? (resim yapıştırabilirsin)'; ta.focus(); }
        };
        box.appendChild(b);
      }
    }
    // veri değiştiğinde ikon sayfasını yerinde güncelle (yazılan alanlara dokunmadan)
    function updateDetail(ic) {
      const wrap = host.querySelector('.ic-detail');
      if (!wrap || wrap.dataset.id !== ic.id) { renderDetail(ic); return; }
      // başka cihazdan gizli bir alana yazı geldiyse sayfa onunla yeniden kurulur
      if (PERSONAL) { const shown = wrap.dataset.extras.split(','); if (extrasOf(ic).some(k => !shown.includes(k))) { flushPatches(); renderDetail(ic); return; } }
      const act = document.activeElement;
      wrap.querySelectorAll('[data-f]').forEach(inp => {
        const k = inp.dataset.f;
        if (inp === act || (patchBuf[ic.id] && k in patchBuf[ic.id])) return;
        if (inp.value !== (ic[k] || '')) { inp.value = ic[k] || ''; inp.dispatchEvent(new Event('input-sync')); }
      });
      if (act !== wrap.querySelector('[data-f="nameTr"]') && act !== wrap.querySelector('[data-f="name"]')) wrap.querySelector('.ic-dname').textContent = titleOf(ic);
      wrap.querySelector('.ic-dsub').textContent = [ic.group, ic.row].filter(Boolean).join(' · ');
      wrap.querySelectorAll('.ic-step').forEach(b => b.setAttribute('aria-pressed', ic.steps[b.dataset.step] ? 'true' : 'false'));
      const rv = wrap.querySelector('[data-part="rev"]'); if (rv) fillRev(rv, ic);
      // görseller
      const imgs = wrap.querySelector('[data-part="imgs"]');
      const imgSig = JSON.stringify([ic.preview, ic.shot, ic.refs, ic.imgNames || {}]);   // başka bir şey değiştiyse resimler yeniden kurulmasın
      if (imgs.dataset.sig !== imgSig && !imgs.querySelector('.ic-ren')) {
        imgs.dataset.sig = imgSig;
        imgs.replaceChildren(imgSlot(ic, 'preview', 'Mevcut ikon'), imgSlot(ic, 'shot', 'Oyundan görüntü'), ...ic.refs.map((n, i) => refTile(ic, n, i)));
      }
      revealNewImg(imgs);
      // dosyalar
      const files = wrap.querySelector('[data-part="files"]');
      const fl = ic.files.slice().reverse();
      const fe = fl.map((f, i) => {
        const r = el('div', 'ic-file' + (i === 0 ? ' latest' : ''));
        r.appendChild(thumb(f.img));
        const mid = el('div', 'ic-fmid');
        const n = el('b'); n.textContent = `v${f.v} · ${f.name}`;
        const m = el('small'); m.textContent = [sizeText(f.size), f.by, ago(f.at)].filter(Boolean).join(' · ');
        mid.append(n, m);
        if (i === 0) { const tag = el('span', 'ic-latest'); tag.textContent = 'SON'; n.prepend(tag); }
        const o = btn('btn', 'Aç', null, 'Dosyayı aç');
        o.onclick = async () => { const res = await api.iconOpenFile(ic.id, f.id); if (res && res.error) toast(res.error); };
        if (f.img) { mid.style.cursor = 'zoom-in'; mid.onclick = () => ctx.api.openRef(imgSrc(f.img)); r.querySelector('.ic-thumb').onclick = mid.onclick; }
        const d = btn('icon-btn ic-fdel', '', 'trash', `v${f.v} sürümünü sil (yanlış yüklendiyse)`);
        d.onclick = () => deleteFile(ic.id, f);
        const ext = extOf(f.name), base = ext ? f.name.slice(0, -ext.length - 1) : f.name;
        const rn = btn('icon-btn ic-fren', '', 'pencil', 'Yeniden adlandır');
        rn.onclick = () => renameInline(n, base, base, v => { if (v) api.iconPatch(ic.id, { fileNames: { [f.id]: v } }); });
        r.append(mid, o, rn, d);
        return r;
      });
      const hint = el('div', 'ic-hint ic-drophint');
      hint.innerHTML = PERSONAL
        ? (fl.length ? 'Yeni sürüm için <b>Yükle</b>’ye bas' + (ctx.mobile ? '.' : ' ya da dosyayı buraya sürükle.') + ' Dosyalar Google Drive’ında <b>NomadApp › İkonlar</b> klasöründe.'
          : '<b>Henüz final dosya yok.</b> <b>Yükle</b>’ye bas' + (ctx.mobile ? '' : ' ya da dosyayı buraya sürükle') + '; her yükleme yeni sürüm olur (v1, v2…) ve Google Drive’ındaki <b>NomadApp › İkonlar</b> klasörüne gider.')
        : ctx.mobile
        ? (fl.length ? 'Yeni sürüm için <b>Yükle</b>’ye bas.' : '<b>Henüz final dosya yok.</b> <b>Yükle</b>’ye basıp dosya seç; her yükleme yeni sürüm olur (v1, v2…).')
        : (fl.length ? 'Yeni sürüm için <b>Yükle</b>’ye bas ya da dosyayı buraya sürükle.' : '<b>Henüz final dosya yok.</b> Sanatçı <b>Yükle</b>’ye basar ya da dosyayı buraya sürükler; her yükleme yeni sürüm olur (v1, v2…).');
      const fold = el('div', 'ic-hint');
      fold.innerHTML = folder.folder
        ? (folder.missing ? '⚠ Kayıt klasörü bulunamadı: ' + esc(folder.folder) : 'Bu bilgisayarda kendiliğinden kaydediliyor: <span class="ic-path"></span>')
        : 'İstersen <a href="#" data-act="folder">kayıt klasörü seç</a>: yeni dosyalar oraya kendiliğinden kaydedilir. Google Drive masaüstü klasörünü seçersen Drive’a da gider.';
      const pathEl = fold.querySelector('.ic-path'); if (pathEl) pathEl.textContent = folder.folder;
      const a = fold.querySelector('[data-act="folder"]'); if (a) a.onclick = e => { e.preventDefault(); pickFolder(); };
      if (!files.querySelector('.ic-ren')) files.replaceChildren(...fe, hint, ...(ctx.mobile || PERSONAL ? [] : [fold]));   // telefonda ve İkonlarım'da kayıt klasörü yok
      // yazışma
      const msgs = wrap.querySelector('[data-part="chat"]');
      if (msgs) {
      const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
      const s = seenAt(ic);
      const me2 = ic.chat.map(m => {
        const own = byMe(m.by, m.byUid);
        const b = el('div', 'ic-msg' + (own ? ' mine' : '') + (!own && m.at > s ? ' new' : ''));
        const hd = el('div', 'ic-mh'); const who = el('b'); who.textContent = m.by || 'Biri'; const tm = el('small'); tm.textContent = ago(m.at); tm.title = new Date(m.at).toLocaleString('tr-TR');
        hd.append(who, tm);
        if (own && api.iconChatDelete) {
          const x = btn('ic-mdel', '', 'trash', 'Mesajı sil');
          x.onclick = () => deleteMsg(ic, m);
          hd.appendChild(x);
        }
        b.appendChild(hd);
        if (m.text) { const tx = el('div', 'ic-mt'); tx.textContent = m.text; b.appendChild(tx); }
        if (m.images.length) {
          const ims = el('div', 'ic-mimgs');
          for (const n of m.images) { const t = thumb(n); t.onclick = () => ctx.api.openRef(imgSrc(n)); ims.appendChild(t); }
          b.appendChild(ims);
        }
        return b;
      });
      if (!me2.length) me2.push(el('div', 'ic-hint', PERSONAL ? 'Bu ikonla ilgili notlarını buraya yaz; tarihleriyle saklanır, resim de ekleyebilirsin.' : 'Sanatçıyla bu ikon hakkında buradan yazış. Yeni mesajda karşı tarafa bildirim gider.'));
      msgs.replaceChildren(...me2);
      if (atBottom) msgs.scrollTop = msgs.scrollHeight;
      renderPend();
      }
      const by = wrap.querySelector('[data-part="by"]');
      by.textContent = ic.t ? `Son değişiklik: ${ic.by || 'biri'} · ${ago(ic.t)}` : '';
      markSeen(ic);
    }
    // kendi mesajını sil; birkaç saniye "Geri al" ile geri getirilebilir
    function deleteMsg(ic, m) {
      api.iconChatDelete(ic.id, m.id);
      const copy = { id: m.id, text: m.text, images: m.images.slice(), at: m.at };
      toast('Mesaj silindi', 'Geri al', () => api.iconChatRestore(ic.id, copy), 8000);
    }
    function imgSlot(ic, key, label) {
      const box = el('div', 'ic-slot');
      const lab = el('span', 'ic-lab'); lab.textContent = label;
      const area = el('div', 'ic-sarea' + (ic[key] ? '' : ' empty'));
      area.dataset.key = key;   // panele bırakılan dosya bu kutunun üstündeyse buraya gelir
      if (ic[key]) {
        const im = document.createElement('img'); im.alt = label; im.dataset.name = ic[key]; im.src = thumbSrc(ic[key]);
        im.onclick = () => ctx.api.openRef(imgSrc(ic[key]));
        const x = btn('ic-x', '', 'x', 'Resmi kaldır');
        x.onclick = e => {
          e.stopPropagation();
          const old = ic[key];
          api.iconPatch(ic.id, { [key]: '' });
          toast(label + ' kaldırıldı', 'Geri al', () => api.iconPatch(ic.id, { [key]: old }));
        };
        area.append(im, x);
      } else {
        area.innerHTML = Icons.svg('image') + '<span>Resim ekle<br><small>tıkla, sürükle ya da yapıştır</small></span>';
        area.tabIndex = 0;
      }
      if (!ic[key]) area.onclick = () => chooseFiles(fs => setSlot(ic.id, key, label, fs));
      area.addEventListener('paste', e => { const fs = clipImageFiles(e); if (fs.length) { e.preventDefault(); setSlot(ic.id, key, label, fs); } });
      box.append(lab, area);
      return box;
    }
    // mevcut ikon / oyundan görüntü kutusuna resim koy (doluysa değiştir, geri alınabilir)
    async function setSlot(id, key, label, fs) {
      const f = fs.find(isImgFile); if (!f) { toast('Resim dosyası değil'); return; }
      const n = await readImageFile(f); if (!n) return;
      const old = (byId(id) || {})[key] || '';
      api.iconPatch(id, { [key]: n });
      if (old) toast(label + ' değişti', 'Geri al', () => api.iconPatch(id, { [key]: old }));
    }
    // eklenen görseller (veride "refs"): mevcut ikonla aynı büyük kutularda
    const REFS_MAX = 40;
    let revealName = null;   // yeni eklenen görsel: görünür yere kaydırılıp kısa süre vurgulanır
    // adı yerinde değiştir: Enter ya da başka yere tıklama kaydeder, Esc vazgeçer
    function renameInline(target, cur, ph, save) {
      const inp = el('input', 'ic-ren'); inp.value = cur; inp.placeholder = ph; inp.maxLength = 60; inp.spellcheck = false; inp.setAttribute('aria-label', 'Yeni ad');
      let over = false;
      const end = ok => {
        if (over) return; over = true;
        const v = inp.value.trim();
        inp.replaceWith(target);
        if (ok && v !== cur) save(v);
        const ic = mode === 'detail' && byId(openId); if (ic) updateDetail(ic);   // yazarken bekletilen yenileme
      };
      inp.onclick = e => e.stopPropagation();
      inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } };
      inp.onblur = () => end(true);
      target.replaceWith(inp); inp.focus(); inp.select();
    }
    function refTile(ic, n, i) {
      const box = el('div', 'ic-slot');
      const own = (ic.imgNames || {})[n] || '', def = 'Referans ' + (i + 1);
      const lab = btn('ic-lab ic-name', '', null, 'Yeniden adlandır');
      lab.innerHTML = '<span></span>' + Icons.svg('pencil'); lab.firstChild.textContent = own || def; lab.title = (own ? own + '\n' : '') + 'Adını değiştirmek için tıkla';
      lab.onclick = () => renameInline(lab, own, def, v => api.iconPatch(ic.id, { imgNames: { [n]: v } }));
      const area = el('div', 'ic-sarea');
      const im = document.createElement('img'); im.alt = own || def; im.dataset.name = n; im.src = thumbSrc(n);
      im.onclick = () => ctx.api.openRef(imgSrc(n));
      const x = btn('ic-x', '', 'x', 'Görseli kaldır'); x.onclick = e => { e.stopPropagation(); removeRef(ic.id, n); };
      area.append(im, x);
      box.append(lab, area);
      return box;
    }
    async function addRefs(id, fs) {
      const cur = (byId(id) || { refs: [] }).refs;
      const room = REFS_MAX - cur.length;
      if (room <= 0) { toast(`En fazla ${REFS_MAX} görsel eklenebilir`); return; }
      const imgsIn = fs.filter(isImgFile);
      if (!imgsIn.length) { toast('Resim dosyası değil'); return; }
      const names = [];
      for (const f of imgsIn.slice(0, room)) { const n = await readImageFile(f); if (n && !names.includes(n)) names.push(n); }
      if (!names.length) return;
      const now = (byId(id) || { refs: [] }).refs;
      const add = names.filter(n => !now.includes(n));
      if (!add.length) { toast('Bu görsel zaten var'); return; }
      revealName = add[0];
      api.iconPatch(id, { refs: [...now, ...add] });
      toast(add.length > 1 ? add.length + ' görsel eklendi' : 'Görsel eklendi', 'Geri al',
        () => api.iconPatch(id, { refs: (byId(id) || { refs: [] }).refs.filter(r => !add.includes(r)) }));
    }
    function removeRef(id, n) {
      const cur = (byId(id) || { refs: [] }).refs, at = cur.indexOf(n);
      if (at < 0) return;
      api.iconPatch(id, { refs: cur.filter(r => r !== n) });
      toast('Görsel kaldırıldı', 'Geri al', () => {
        const now = (byId(id) || { refs: [] }).refs.filter(r => r !== n);
        now.splice(Math.min(at, now.length), 0, n);
        api.iconPatch(id, { refs: now });
      });
    }
    function revealNewImg(row) {
      if (!revealName) return;
      const im = [...row.querySelectorAll('img[data-name]')].find(x => x.dataset.name === revealName);
      if (!im) return;
      revealName = null;
      const slot = im.closest('.ic-slot');
      slot.classList.add('ic-fresh');
      requestAnimationFrame(() => { try { slot.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch {} });
      setTimeout(() => slot.classList.remove('ic-fresh'), 1600);
    }
    // Görseller paneline dosya bırakma: mevcut ikon / oyundan görüntü kutusunun üstüne bırakılırsa oraya, başka yere bırakılırsa yeni görsel
    function imgDrop(box, id) {
      let over = null;
      const target = e => (e.target.closest && e.target.closest('.ic-sarea[data-key]')) || box;
      const mark = t => { if (over === t) return; if (over) over.classList.remove('over'); over = t; if (t) t.classList.add('over'); };
      box.classList.add('ic-imgdrop');
      box.addEventListener('dragover', e => { if (![...(e.dataTransfer.types || [])].includes('Files')) return; e.preventDefault(); mark(target(e)); });
      box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) mark(null); });
      box.addEventListener('drop', e => {
        const t = target(e); mark(null);
        const fs = [...(e.dataTransfer.files || [])]; if (!fs.length) return;
        e.preventDefault(); e.stopPropagation();
        if (t !== box) setSlot(id, t.dataset.key, t.dataset.key === 'preview' ? 'Mevcut ikon' : 'Oyundan görüntü', fs);
        else addRefs(id, fs);
      });
    }
    // Ctrl+V: ikon sayfası açıkken panodaki resim yeni görsel olur.
    // Yazışma kutusundaysa mesaja eklenir (orada yakalanır); boş "Mevcut ikon / Oyundan görüntü" kutusunun üstündeyken o kutuya;
    // bir yazı alanındayken panoda yazı da varsa normal yapıştırma olur.
    document.addEventListener('paste', e => {
      if (e.defaultPrevented || !ctx.isActive()) return;
      const wrap = host.querySelector('.ic-detail');
      if (!wrap || !wrap.getClientRects().length) return;
      const ic = byId(wrap.dataset.id); if (!ic) return;
      const t = e.target && e.target.nodeType === 1 ? e.target : null;
      const editable = t && t.closest('input, textarea, [contenteditable]:not([contenteditable="false"])');
      const fs = clipImageFiles(e);
      if (editable) {
        if (!fs.length) return;
        const txt = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
        if (txt && txt.trim()) return;
      }
      if (!fs.length) { toast('Panoda resim yok'); return; }
      e.preventDefault();
      const slot = wrap.querySelector('.ic-sarea.empty[data-key]:hover');
      if (slot) setSlot(ic.id, slot.dataset.key, slot.dataset.key === 'preview' ? 'Mevcut ikon' : 'Oyundan görüntü', fs);
      else addRefs(ic.id, fs);
    });
    // görsel kutularının boyu: alttaki tutamakla sürüklenir; bu bilgisayarda, görünüm başına (uygulama / pano / kenar) saklanır
    const IMGH_KEY = SK('sidenote-ic-imgh');
    const imgMode = () => (document.body.classList.contains('app-mode') ? 'app' : document.body.classList.contains('icons-board') ? 'board' : 'rail');
    function imgHPrefs() { try { const o = JSON.parse(localStorage.getItem(IMGH_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
    function savedImgH() { const v = Number(imgHPrefs()[imgMode()]); return v >= 80 && v <= 4000 ? v : 0; }
    function saveImgH(v) { const o = imgHPrefs(); if (v) o[imgMode()] = Math.round(v); else delete o[imgMode()]; try { localStorage.setItem(IMGH_KEY, JSON.stringify(o)); } catch {} }
    function applyImgH(box, v = savedImgH()) { if (v) box.style.setProperty('--imgh', Math.round(v) + 'px'); else box.style.removeProperty('--imgh'); }
    function imgGrip(box) {
      const g = el('div', 'ic-imgrs');
      g.tabIndex = 0; g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'horizontal'); g.setAttribute('aria-label', 'Görsellerin boyu');
      g.title = 'Sürükle: görselleri büyüt / küçült · Çift tık: varsayılan boy';
      const cur = () => { const a = box.querySelector('.ic-sarea'); return a ? a.getBoundingClientRect().height : 0; };
      const set = v => { v = Math.round(Math.max(90, Math.min(Math.max(160, window.innerHeight - 140), v))); applyImgH(box, v); return v; };
      // kaç satır kutu var: tutamak satır sayısı kadar hızlı ilerlediği için sürükleme satıra bölünür
      const rows = () => new Set([...box.querySelectorAll('.ic-sarea')].map(a => Math.round(a.getBoundingClientRect().top))).size || 1;
      g.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        const y0 = e.clientY, h0 = cur(), n = rows(); if (!h0) return;
        e.preventDefault();
        let h = h0;
        try { g.setPointerCapture(e.pointerId); } catch {}
        g.classList.add('drag'); document.body.classList.add('ic-resizing');
        const move = ev => { h = set(h0 + (ev.clientY - y0) / n); };
        const up = () => {
          g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
          g.classList.remove('drag'); document.body.classList.remove('ic-resizing');
          if (Math.round(h) !== Math.round(h0)) saveImgH(h);
        };
        g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
      });
      g.addEventListener('dblclick', () => { saveImgH(0); applyImgH(box, 0); });
      g.addEventListener('keydown', e => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const h = cur(); if (h) saveImgH(set(h + (e.key === 'ArrowDown' ? 20 : -20)));
      });
      return g;
    }
    function chooseFiles(cb, multiple) {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = !!multiple;
      inp.onchange = () => { if (inp.files.length) cb([...inp.files]); };
      inp.click();
    }

    // ---- genel ----
    function render() {
      if (!ctx.isReady() && ctx.gate) { ctx.gate(host); return; }
      if (!ctx.isReady()) {
        const e = el('div', 'empty ic-gate');
        e.innerHTML = '<b>İkonlar ekip verisinde.</b><br>Görmek için önce ekibe bağlan; sanatçı da aynı ekip koduyla katılır.';
        const b = el('button', 'btn primary', 'Ekip ayarına git'); b.type = 'button'; b.onclick = () => ctx.goTeam();
        e.append(document.createElement('br'), b);
        host.replaceChildren(e);
        return;
      }
      if (!loaded) { host.replaceChildren(el('div', 'empty', 'Yükleniyor…')); return; }
      if (mode === 'feed') { renderFeed(); return; }
      if (mode === 'trash') { renderTrash(); return; }
      if (mode === 'detail') {
        const ic = byId(openId);
        if (!ic) { mode = 'list'; openId = null; ctx.onChange(); }
        else { updateDetail(ic); return; }
      }
      renderList();
    }
    function setGroup(g) { filter.group = g; if (mode === 'detail' || mode === 'feed' || mode === 'trash') { flushPatches(); mode = 'list'; openId = null; } ctx.onChange(); render(); }
    function setList(l, tr) {
      list = Array.isArray(l) ? l : []; loaded = true;
      if (Array.isArray(tr)) trash = tr;
      if (restoreOpen && byId(restoreOpen)) { const id = restoreOpen; restoreOpen = null; if (ctx.isActive() && mode !== 'detail') { openIcon(id); return; } }
      if (pendingOpen && byId(pendingOpen)) { const id = pendingOpen; pendingOpen = null; if (ctx.isActive()) { openIcon(id, true); return; } }
      ctx.onChange();
      if (!ctx.isActive()) return;
      if (mode === 'list' && host.querySelector('.ic-list')) {
        // listede arama kutusu odaktaysa yalnızca satırları yenile
        const act = document.activeElement;
        if (act && act.closest && act.closest('.ic-top')) { renderRows(); return; }
      }
      render();
    }
    api.onIcons(setList);
    api.iconsGet().then(l => { if (Array.isArray(l) && (l.length || !loaded)) setList(l); }).catch(() => {});
    if (api.iconTrashGet) api.iconTrashGet().then(t => { if (!Array.isArray(t)) return; trash = t; ctx.onChange(); if (ctx.isActive() && mode === 'trash') render(); }).catch(() => {});
    api.iconFolder().then(f => { if (f) folder = f; }).catch(() => {});
    api.onIconFolder(f => {
      if (!f) return;
      folder = { folder: f.folder, missing: !!f.missing };
      if (f.saved) toast(`${f.saved} ikon dosyası klasöre kaydedildi`);
      if (ctx.isActive() && mode === 'detail') render();
    });
    api.onIconProgress(p => { if (p) toast(`İçe aktarılıyor… ${p.done}/${p.total}`, null, null, 4000); });
    api.onIconReveal(id => { ctx.show(); if (id === ':feed') openFeed(); else if (byId(id)) openIcon(id); else pendingOpen = id; });
    // ekip resmi indi: o resmi gösteren küçük resimleri yenile
    function imageReady(name) {
      host.querySelectorAll('img[data-name]').forEach(im => {
        if (im.dataset.name !== name) return;
        const u = thumbSrc(name);
        im.src = /^(blob|data):/.test(u) ? u : u + '?r=' + Date.now();   // blob/data adresine ek yapılmaz
      });
    }

    return {
      render, setGroup, imageReady,
      get mode() { return mode; },
      groups, groupColor, setGroupColor, counts: () => {
        const out = { all: list.length, unread: list.filter(ic => unread(ic)).length, events: list.reduce((n, ic) => n + unread(ic), 0), trash: trash.length };
        for (const g of groups()) out['g:' + g] = list.filter(ic => ic.group === g).length;
        return out;
      },
      get group() { return filter.group; },
      escape() { if (mode === 'detail' || mode === 'feed' || mode === 'trash') { flushPatches(); backToList(); return true; } return false; },
      openFeed, openTrash,
      flush: flushPatches,
      // önizleme/test için
      _state: () => ({ mode, openId, filter: { ...filter }, n: list.length })
    };
  }

  window.KenarIconView = { create, STEPS, stepOf };
})();
