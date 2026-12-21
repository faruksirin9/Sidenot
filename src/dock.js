// NomadApp — ray ve panel (tasarım: Odak)
(() => {
  Icons.hydrate();   // data-icon taşıyan butonlara SVG ikonları yerleştir (satır içi script CSP'ye takılır)
  const COLORS = KenarRender.PALETTE;
  const tone = c => KenarRender.tone(c);   // eski canlı renkler yumuşak karşılığıyla görünür
  const TAB_MIME = 'application/x-kenar-tab';
  const $ = id => document.getElementById(id);
  const uid = () => Math.random().toString(36).slice(2, 10);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TASK_RE = /^\s*\[([ xX])\]\s?(.*)$/;
  // Pano penceresi aynı paneli açar (dock.html?board=1&space=…&tab=…): aynı not kartları, üç dikey sütunda
  const BQ = new URLSearchParams(location.search);
  const BOARD = BQ.get('board') === '1';
  // 2.0: uygulama penceresi (dock.html?app=1): solda menü, sağda her sekme bir sütun; kenardaki rayın yerine
  const APP = !BOARD && BQ.get('app') === '1';
  const BOARD_SPACE = ['company', 'icons'].includes(BQ.get('space')) ? BQ.get('space') : 'personal';
  let boardTab = BQ.get('tab') || null;

  // Tarayıcı önizlemesinde resimler bellekte tutulur
  const previewImgs = {};
  // Electron dışında (tarayıcıda önizleme) çalışabilmesi için yedek API
  const rawApi = window.api || (() => {
    const K = 'kenar-preview';
    let d = null; try { d = JSON.parse(localStorage.getItem(K)); } catch {}
    const noop = () => {};
    return {
      getData: async () => d, saveData: x => { try { localStorage.setItem(K, JSON.stringify(x)); } catch {} },
      listFonts: async () => (window.__fonts || ['Arial', 'Comic Sans MS', 'Consolas', 'Courier New', 'Georgia', 'Impact', 'Segoe Script', 'Times New Roman', 'Trebuchet MS', 'Verdana']),
      onData: noop, getSettings: async () => ({ version: '1.3.0', update: (window.__upState || { state: 'none' }), autoHide: false, openAtLogin: false, hotkeyToggle: 'Control+Alt+Space', hotkeyQuick: 'Control+Alt+N', mode: 'left',
        displays: [{ index: 1, id: 1, w: 2560, h: 1440, primary: true, current: true }, { index: 2, id: 2, w: 1920, h: 1080 }, { index: 3, id: 3, w: 1920, h: 1080 }] }),
      setSetting: noop, onSettings: noop,
      checkUpdates: () => { window.__upChecked = (window.__upChecked || 0) + 1; }, installUpdate: () => { window.__upInstalled = true; },
      onUpdateReady: cb => { window.__upReady = cb; },
      getLayout: async () => { let o = null; try { o = JSON.parse(localStorage.getItem('kenar-preview-layout')); } catch {} return { side: 'right', mode: 'left', barCenterY: Math.round(innerHeight / 2), barCenterX: Math.round(innerWidth / 2), autoHide: false, ...(o || {}) }; },
      onLayout: noop, action: noop, setIgnore: noop, focus: async () => {}, release: noop,
      dragStart: noop, dragEnd: noop, onBlur: noop, onCursor: noop, onToggle: noop,
      saveImage: async (bytes, ext) => {
        const name = 'p' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        previewImgs[name] = URL.createObjectURL(new Blob([bytes], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) }));
        return name;
      },
      clipboardImage: async () => null,
      // önizleme: ekip resmi (gönderildi sayılır; __teamImgOffline ile çevrimdışı denenir)
      companyImage: async (bytes, ext) => {
        const name = 'tm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
        previewImgs[name] = URL.createObjectURL(new Blob([bytes], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) }));
        (window.__teamImgs = window.__teamImgs || []).push(name);
        return { name, uploaded: !window.__teamImgOffline };
      },
      companyClipboardImage: async () => null,
      copyText: async t => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } },
      openLink: u => { window.__lastLink = u; }, openSticky: id => { window.__lastSticky = id; }, openBoard: (sp, id) => { window.__lastBoard = [sp, id]; },
      openRef: src => { window.__lastRef = src; },
      // önizleme: sahte şirket bağlantısı (gerçeği ana süreçte, Firebase ile)
      ...(() => {
        const co = { st: { status: 'unconfigured', configured: false, user: null, isOwner: false, owner: null, pending: 0, loaded: false, code: null },
          data: { tabs: [], ver: 1 }, locks: {}, members: [], cbs: {} };
        window.__co = co;
        const cp = x => JSON.parse(JSON.stringify(x));
        const login = (email, name) => {
          co.st = { ...co.st, user: { uid: 'u1', email, name }, status: 'online', loaded: true, isOwner: true, owner: { email, name }, verified: true };
          setTimeout(() => { co.cbs.data && co.cbs.data(cp(co.data)); co.cbs.locks && co.cbs.locks(cp(co.locks)); });
          return { ...co.st };
        };
        return {
          companyGet: async () => ({ ...co.st }),
          companyConfigure: async (t, n) => {
            if (/^SN1:/.test(t || '')) { co.st = { ...co.st, configured: true, keyMode: false, status: 'signedOut', code: 'SN1:onizleme' }; return { ...co.st }; }
            if (!/SN2:|apiKey|firebaseio|firebasedatabase/.test(t || '')) return { error: 'Bu metinde ekip kodu ya da Firebase bilgisi bulunamadı. Arkadaşından aldığın SN2: ile başlayan kodu ya da Firebase’deki firebaseConfig kodunu yapıştır.' };
            if (!n) return { error: 'Adını yaz; notlarda kimin yazdığı böyle görünecek.' };
            co.st = { ...co.st, configured: true, keyMode: true, code: 'SN2:onizlemeKodu', downloadUrl: 'https://github.com/ornek/Sidenot/releases/latest/download/NomadApp-Setup.exe' };
            const r = login('', n); r.isOwner = false; co.st.isOwner = false; r.created = !/SN2:/.test(t); return r;
          },
          companyJoin: async n => (n ? login('', n) : { error: 'Adını yaz; notlarda görünecek.' }),
          companyToKeyMode: async n => { if (!n) return { error: 'Adını yaz; notlarda kimin yazdığı böyle görünecek.' }; co.st = { ...co.st, keyMode: true, code: 'SN2:onizlemeKodu' }; return { ...login('', n), created: true }; },
          companySignIn: async (e, p) => (p.length < 6 ? { error: 'E-posta ya da şifre yanlış.' } : login(e, e.split('@')[0])),
          companySignUp: async (e, p, n) => (p.length < 6 ? { error: 'Şifre en az 6 karakter olmalı.' } : login(e, n)),
          companySignOut: async () => (co.st = { ...co.st, user: null, status: 'signedOut', loaded: false }, { ...co.st }),
          companySendVerification: async () => true,
          companyResetPassword: async e => (e ? true : { error: 'Önce e-postanı yaz.' }),
          companyRetry: async () => ({ ...co.st }),
          companyDisconnect: async () => (co.st = { ...co.st, user: null, configured: false, status: 'unconfigured', loaded: false, code: null }, { ...co.st }),
          companySetName: async n => (co.st.user.name = n, { ...co.st }),
          companySave: ui => { co.data = cp({ tabs: ui.tabs, ver: ui.ver }); },
          companyLock: async id => (co.locks[id] ? { ok: false, by: co.locks[id].name } : { ok: true }),
          companyUnlock: noop,
          companyMembers: async () => co.members,
          companyAddMember: async e => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? (co.members.push({ key: e, email: e }), co.members) : { error: 'Geçerli bir e-posta yaz.' }),
          companyRemoveMember: async k => (co.members = co.members.filter(m => m.key !== k)),
          onCompanyData: cb => { co.cbs.data = cb; }, onCompanyStatus: cb => { co.cbs.status = cb; }, onCompanyLocks: cb => { co.cbs.locks = cb; }, onCompanyPresence: cb => { co.cbs.presence = cb; }
        };
      })()
    };
  })();

  // Pano penceresinde kenar paneline özgü işler (tıklama geçirgenliği, ray, odak, ayarlar) yapılmaz;
  // kişisel notlardaki değişiklikler bütün hâliyle değil, yalnızca bu pencerede değişenler olarak gider.
  const api = BOARD ? (() => {
    const noop = () => {};
    const over = {
      setIgnore: noop, focus: async () => {}, release: noop, raise: noop, dragStart: noop, dragEnd: noop, action: noop,
      getLayout: async () => null, onLayout: noop, onCursor: noop, onBlur: noop, onToggle: noop, onToast: noop, onReveal: noop,
      onUpdateReady: noop, setSetting: noop, openBoard: noop, checkUpdates: noop, installUpdate: noop
    };
    if (window.api) over.saveData = () => boardSync();
    // Electron'un verdiği api nesnesi dondurulmuştur: üstüne Proxy kurulamaz (değişmeyen özellik kuralı),
    // o yüzden boş bir nesne üzerinden yönlendir
    return new Proxy({}, { get: (_, k) => (k in over ? over[k] : rawApi[k]), has: (_, k) => k in over || k in rawApi });
  })() : APP ? (() => {
    // uygulama penceresi normal bir penceredir: ray kipinin fare geçirgenliği, kenara yaslama, sürükleme yok
    const noop = () => {};
    const over = { setIgnore: noop, release: noop, raise: noop, dragStart: noop, dragEnd: noop,
      getLayout: async () => null, onLayout: noop, onCursor: noop, onBlur: noop, onToggle: noop };
    return new Proxy({}, { get: (_, k) => (k in over ? over[k] : rawApi[k]), has: (_, k) => k in over || k in rawApi });
  })() : rawApi;

  // ---------- durum ----------
  let state = { tabs: [], active: null };
  // İki sayfa: kişisel notlar (bu bilgisayarda) ve ekip notları (Firebase, herkeste ortak)
  let space = 'personal';
  const spaces = { personal: state, company: { tabs: [], active: null } };
  let company = { status: 'unconfigured', configured: false, user: null, isOwner: false, pending: 0 };
  let companyLocks = {}, presence = [];
  const isCompany = () => space === 'company';
  const isIcons = () => space === 'icons' || space === 'picons';   // İkon sayfası (ekip ya da İkonlarım): notlar yok (liste + ikon sayfası)
  const isPicons = () => space === 'picons';   // İkonlarım: kişisel ikonlar, veriler Google Drive'da
  let iconView = null;   // aşağıda kurulur (ekip İkonlar)
  let piconView = null;  // İkonlarım (kişisel, Google Drive)
  const curIcons = () => (space === 'picons' ? piconView : iconView);
  const companyLive = () => !!(company.user && ['online', 'offline', 'connecting'].includes(company.status));
  const companyReady = () => companyLive() && !!company.loaded;
  let settings = {};
  let layout = { side: 'right', mode: 'left', barCenterY: 300 };
  let panelOpen = false, pinned = false, searching = false, dragging = false;
  let view = 'notes', section = 'look';
  let special = null;   // sol sütundaki özel sayfa: 'urgent' (Acil) ya da 'trash' (Çöp kutusu)   // panelde notlar mı, ayarlar mı (ve hangi bölüm)
  let inside = false, onRail = false, lastInside = 0, ignoring = null, menuTabId = null;
  let editing = null;   // { note, tab, el, ed, bar, lockId } — o an metni düzenlenen not
  // Fare tuşu basılıyken sol menüyü / kartları yeniden çizme: basılan düğme silinip yenisi gelirse tarayıcı
  // tıklamayı saymaz ve ilk tık boşa gider. Çizim tuş bırakılıp tıklama işlendikten hemen sonra yapılır.
  let ptrHeld = false; const heldJobs = new Map();
  function whenFree(key, fn) { if (ptrHeld) heldJobs.set(key, fn); else fn(); }
  function runHeld() {
    if (ptrHeld) return;
    const jobs = [...heldJobs.values()]; heldJobs.clear();
    for (const fn of jobs) { try { fn(); } catch (e) { console.error(e); } }
    if (typeof bFlush === 'function') bFlush();
  }
  const releasePtr = () => { if (!ptrHeld) return; ptrHeld = false; setTimeout(runHeld, 0); };
  document.addEventListener('pointerdown', e => { if (e.button === 0) ptrHeld = true; }, true);
  document.addEventListener('pointerup', releasePtr, true);
  document.addEventListener('pointercancel', releasePtr, true);
  window.addEventListener('blur', releasePtr);
  document.addEventListener('pointermove', e => { if (ptrHeld && !(e.buttons & 1)) releasePtr(); }, true);
  let missedRedraw = false;   // düzenlerken gelen değişiklikler: bitince çizilir
  let busy = false;     // dosya seçme penceresi açıkken panel kapanmasın

  const body = document.body, rail = $('rail'), panel = $('panel'), railTabs = $('railTabs'),
        tabsEl = $('tabs'), notesEl = $('notes'), tabMenu = $('tabMenu'), moreMenu = $('moreMenu'), noteMenu = $('noteMenu'),
        modalBg = $('modalBg'), modal = $('modal'), composer = $('composer'), searchInput = $('searchInput'),
        fontMenu = $('fontMenu'), colorMenu = $('colorMenu');
  const MENUS = [tabMenu, moreMenu, noteMenu, fontMenu, colorMenu, $('bTabMenu'), $('tplMenu'), $('icMenu')];

  const tabById = id => state.tabs.find(t => t.id === id);
  let saveT;
  // kayıt, o an hangi sayfadaysak oraya gider (sayfa değişse de bekleyen kayıt doğru yere gider)
  const saveTs = {};
  const sendSave = (sp, st) => { if (sp === 'company' || sp === 'icons') { if (api.companySave) api.companySave(st); } else api.saveData(st); };
  const save = () => { const sp = space, st = state; clearTimeout(saveTs[sp]); saveTs[sp] = setTimeout(() => sendSave(sp, st), 200); };
  const saveNow = () => { const sp = space; clearTimeout(saveTs[sp]); sendSave(sp, state); };
  // belirli bir alanı hemen kaydet (yanıtı sonradan gelen işlemler için: o arada alan değişmiş olabilir)
  const saveSpaceNow = sp => { clearTimeout(saveTs[sp]); sendSave(sp, spaces[sp]); };
  const baseName = p => String(p || '').split(/[\\/]/).pop();
  const imgSrc = name => window.api ? 'kref://img/' + encodeURIComponent(name) : (previewImgs[name] || '');
  // notta küçük kopya gösterilir; büyük pencerede orijinal açılır
  const thumbSrc = name => window.api ? 'kref://thumb/' + encodeURIComponent(name) : (previewImgs[name] || '');
  const hasRefs = n => !!(n.images && n.images.length);
  const hasContent = n => !!(n.text.trim() || hasRefs(n));

  // ---------- yerleşim ----------
  const PANEL_W = 480, RAIL_W = 20, GAP = 8;
  function applyClasses() {
    ['left', 'right', 'float', 'top'].forEach(m => body.classList.toggle('mode-' + m, layout.mode === m));
    body.classList.toggle('side-left', layout.side === 'left');
    body.classList.toggle('side-right', layout.side !== 'left');
    body.classList.toggle('dragging', dragging);
    body.classList.toggle('panel-open', panelOpen);
    body.classList.toggle('searching', panelOpen && searching && view === 'notes');
    panel.classList.toggle('open', panelOpen);
    panel.classList.toggle('hit', panelOpen);
    panel.classList.toggle('view-settings', view === 'settings');
    $('settingsBtn').classList.toggle('on', panelOpen && view === 'settings');
  }

  function position() {
    if (BOARD || APP) return;   // pano ve uygulama: panel bütün pencereyi kaplar (board.css, app.css)
    const W = innerWidth, H = innerHeight, maxH = layout.panelMaxH || 720;
    if (layout.mode === 'top') {
      // yatay ray tepede, panel altında; ikisi de rayın ortasına hizalı
      const cx = layout.barCenterX || W / 2, rw = rail.offsetWidth;
      rail.style.left = clamp(cx - rw / 2, 0, Math.max(0, W - rw)) + 'px';
      rail.style.top = '0px';
      const top = RAIL_W + GAP, ph = Math.max(320, Math.min(maxH, H - top - 12));
      panel.style.top = top + 'px'; panel.style.height = ph + 'px';
      panel.style.left = clamp(cx - PANEL_W / 2, 12, Math.max(12, W - PANEL_W - 12)) + 'px';
      return;
    }
    const railX = layout.railX != null ? layout.railX : 0;
    const panelX = layout.panelX != null ? layout.panelX : railX + RAIL_W + GAP;
    const cy = layout.barCenterY || H / 2, rh = rail.offsetHeight;
    rail.style.left = railX + 'px';
    rail.style.top = clamp(cy - rh / 2, 10, Math.max(10, H - rh - 10)) + 'px';
    const ph = Math.max(320, Math.min(maxH, H - 20));
    panel.style.height = ph + 'px';
    panel.style.top = clamp(cy - ph / 2, 10, Math.max(10, H - ph - 10)) + 'px';
    panel.style.left = panelX + 'px';
  }

  function refreshLayout() { applyClasses(); position(); }

  // ---------- fare geçirgenliği ve açılış ----------
  // Ray her zaman görünür; fare üzerinde kısa bir süre durunca panel açılır.
  // Oyun modunda bu süre uzar ve panel açılana kadar tıklamalar alttaki oyuna geçer.
  function setIgnore(v) { if (v !== ignoring) { ignoring = v; api.setIgnore(v); } }
  const overlayOpen = () => MENUS.some(m => m.classList.contains('show')) || modalBg.classList.contains('show');
  const HOVER_OPEN = 280, GAME_DELAY = 1500;
  const gameMode = () => !!settings.gameMode;
  let armT = null;
  function disarm() { if (armT) { clearTimeout(armT); armT = null; } body.classList.remove('arming'); }
  function armOpen() {
    if (armT || panelOpen || dragging) return;
    body.classList.add('arming');
    armT = setTimeout(() => {
      armT = null; body.classList.remove('arming');
      if (onRail && !panelOpen && !dragging) { openPanel(); setIgnore(false); }
    }, gameMode() ? GAME_DELAY : HOVER_OPEN);
  }

  function updateInside(el) {
    inside = !!(el && el.closest && el.closest('.hit'));
    onRail = !!(el && el.closest && el.closest('#rail'));
    if (inside) lastInside = Date.now();
    if (onRail && !panelOpen) armOpen(); else if (!onRail) disarm();
    if (!dragging) {
      const passThrough = gameMode() && !panelOpen;
      setIgnore((passThrough || !inside) && !overlayOpen());
    }
  }
  document.addEventListener('mousemove', e => updateInside(e.target));
  api.onCursor(({ x, y, w, h }) => {
    if (dragging) return;
    const inWin = x >= 0 && y >= 0 && x < w && y < h;
    updateInside(inWin ? document.elementFromPoint(x, y) : null);
  });

  // Fare çekilince paneli kapatma denetimi: yalnızca panel açıkken çalışır
  let hideT = null;
  function hideCheck() {
    if (dragging) return;
    if (inside || busy) lastInside = Date.now();
    const away = Date.now() - lastInside;
    if (overlayOpen()) return;
    if (panelOpen && !pinned && !document.hasFocus() && away > 900) closePanel();
  }
  const startHideCheck = () => { if (!hideT) hideT = setInterval(hideCheck, 150); };
  const stopHideCheck = () => { clearInterval(hideT); hideT = null; };

  // input'a tıklanınca pencereyi odaklanabilir yap
  document.addEventListener('mousedown', e => {
    const f = e.target.closest && e.target.closest('input:not([type=checkbox]),textarea,.note-body.ed[contenteditable="true"]');
    if (!f || document.hasFocus()) return;
    if (f.classList.contains('ed') && (e.button !== 0 || KenarEditor.isControlClick(e))) return;   // onay kutusu, bağlantı: düzenlemeye geçmez
    // pencere odak alınca imleç tıklanan yerde kalsın
    const pt = f.classList.contains('ed') && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
    api.focus().then(() => {
      if (f.classList.contains('ed')) {
        if (document.activeElement !== f) f.focus({ preventScroll: true });
        const s = getSelection();
        if (pt && s && (s.isCollapsed || !f.contains(s.anchorNode))) { s.removeAllRanges(); s.addRange(pt); }
      } else f.focus();
    });
  }, true);
  async function focusEl(el) { if (!document.hasFocus()) await api.focus(); el && el.focus(); }

  // ---------- sürükleyerek taşıma ----------
  const grip = $('grip');
  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    hideMenus(); disarm();
    if (panelOpen) closePanel();
    dragging = true; setIgnore(false); refreshLayout();
    grip.setPointerCapture(e.pointerId);
    const r = rail.getBoundingClientRect();
    api.dragStart({ x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false; api.dragEnd(); lastInside = Date.now(); refreshLayout();
  };
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('lostpointercapture', endDrag);

  // ---------- sekmeler ----------
  function taskStats(tab) {
    let total = 0, done = 0;
    tab.notes.forEach(n => { const st = KenarRender.taskStats(n.text); total += st.total; done += st.done; });
    return { total, done };
  }
  // Soldaki ilerleme: tamamlanan not / toplam not. Hiç tamamlanan ya da yapılacak listesi olan not yoksa yalnızca not sayısı.
  const isComplete = n => KenarRender.isComplete(n);
  const tabProgress = tab => {
    const total = tab.notes.length, done = tab.notes.filter(isComplete).length;
    const tracked = done > 0 || tab.notes.some(n => KenarRender.taskStats(n.text).total);
    return { total, done, tracked };
  };
  const tabCount = tab => { const p = tabProgress(tab); return !p.total ? '' : p.tracked ? `${p.done}/${p.total}` : String(p.total); };
  const tabAllDone = tab => { const p = tabProgress(tab); return p.total > 0 && p.done === p.total; };

  function tabDropHandlers(b, tab) {
    b.draggable = true;
    b.ondragstart = e => { b.classList.add('dragging'); e.dataTransfer.setData(TAB_MIME, tab.id); e.dataTransfer.effectAllowed = 'move'; };
    b.ondragend = () => b.classList.remove('dragging');
    b.ondragover = e => { e.preventDefault(); b.classList.add('drop-target'); };
    b.ondragleave = () => b.classList.remove('drop-target');
    b.ondrop = e => {
      e.preventDefault(); b.classList.remove('drop-target');
      const fromId = e.dataTransfer.getData(TAB_MIME);
      if (fromId) {
        const from = state.tabs.findIndex(t => t.id === fromId), to = state.tabs.indexOf(tab);
        if (from < 0 || from === to) return;
        const [m] = state.tabs.splice(from, 1); state.tabs.splice(to, 0, m);
        save(); renderTabs(); return;
      }
      const files = imageFiles(e.dataTransfer.files);
      if (files.length) { addImageFiles(files, null, tab, null); return; }
      const text = (e.dataTransfer.getData('text/plain') || '').trim();
      if (text) { addNote(tab, text); toast(`“${tab.name}” sekmesine eklendi`); }
    };
  }

  function renderTabs() {
    const showActive = !searching && view === 'notes';
    if (APP) { renderAppSide(); return; }
    tabsSig = curTabsSig();
    if (isIcons()) { renderIconSide(); position(); return; }
    // ray: her sekme küçük bir nokta
    railTabs.innerHTML = '';
    state.tabs.forEach(tab => {
      const b = document.createElement('button');
      if (state.active === tab.id) b.className = 'on';
      b.title = tab.name; b.setAttribute('aria-label', tab.name);
      const i = document.createElement('i'); i.style.background = tone(tab.color); b.appendChild(i);
      b.onclick = () => openTab(tab.id);
      b.oncontextmenu = e => { e.preventDefault(); openTabMenu(tab.id, e.clientX, e.clientY); };
      railTabs.appendChild(b);
    });
    // panelin sol sütunu: Acil, sekmeler (ad + sayı), Çöp kutusu
    tabsEl.innerHTML = '';
    const specialRow = (key, icon, name, cnt, title) => {
      const b = document.createElement('button');
      b.className = 'side-row special ' + key + (!searching && view === 'notes' && special === key ? ' on' : '');
      b.title = title;
      b.innerHTML = Icons.svg(icon) + '<span class="name"></span><span class="cnt"></span>';
      b.querySelector('.name').textContent = name;
      b.querySelector('.cnt').textContent = cnt || '';
      b.onclick = () => openSpecial(key);
      tabsEl.appendChild(b);
    };
    if (!BOARD) specialRow('urgent', 'flag', 'Acil', urgentList().filter(([n]) => !isComplete(n)).length, 'Bütün sekmelerdeki acil işaretli notlar');
    state.tabs.forEach(tab => {
      const b = document.createElement('button');
      b.className = 'side-row' + (showActive && state.active === tab.id ? ' on' : '');
      b.title = tab.name;
      b.innerHTML = '<i class="dot"></i><span class="name"></span><span class="cnt"></span>';
      b.querySelector('.dot').style.background = tone(tab.color);
      b.querySelector('.name').textContent = tab.name;
      b.querySelector('.cnt').textContent = tabCount(tab);
      b.querySelector('.cnt').classList.toggle('all-done', tabAllDone(tab));
      b.onclick = () => openTab(tab.id);
      b.oncontextmenu = e => { e.preventDefault(); openTabMenu(tab.id, e.clientX, e.clientY); };
      tabDropHandlers(b, tab);
      tabsEl.appendChild(b);
    });
    if (!BOARD) specialRow('trash', 'trash', 'Çöp kutusu', trashList().length, 'Silinen notlar 30 gün burada durur, geri getirilebilir');
    position();
  }

  // gelen veride: sekme listesi (ad, renk, sayı, seçili) değiştiyse yeniden kur
  let tabsSig = '';   // ekranda çizili sekme listesinin imzası (renderTabs her çizimde günceller)
  const curTabsSig = () => APP ? appSideSig() : JSON.stringify([space, !searching && view === 'notes', state.active, special, isIcons() ? [curIcons().group, curIcons().mode, curIcons().counts()] : 0, state.tabs.map(t => [t.id, t.name, t.color, tabCount(t)]),
    urgentList().filter(([n]) => !isComplete(n)).length, trashList().length]);
  function renderTabsIfChanged() {
    if (curTabsSig() === tabsSig && (APP || isIcons() || railTabs.childElementCount === state.tabs.length)) return;
    renderTabs();
  }
  // yalnızca sekme sayılarını güncelle (yazarken her tuşta bütün sekme listesi yeniden kurulmasın)
  function updateTabCounts() {
    if (APP) { renderTabsIfChanged(); return; }
    const rows = tabsEl.querySelectorAll(':scope > .side-row');
    if (rows.length !== state.tabs.length) { renderTabs(); return; }
    state.tabs.forEach((tab, i) => {
      const c = rows[i].querySelector('.cnt'), v = tabCount(tab);
      if (c && c.textContent !== v) c.textContent = v;
      if (c) c.classList.toggle('all-done', tabAllDone(tab));
    });
  }
  function openTab(id) {
    if (APP) { appShowColumn(id); return; }
    searching = false; searchInput.value = ''; view = 'notes'; special = null;
    state.active = id; save();
    if (!panelOpen) openPanel(); else { renderPanel(); renderTabs(); refreshLayout(); }
  }
  function openPanel() {
    if (BOARD) { panelOpen = true; renderPanel(); applyClasses(); return; }
    if (APP) { panelOpen = true; renderPanel(); renderTabs(); applyClasses(); return; }
    panelOpen = true; lastInside = Date.now(); disarm(); startHideCheck(); if (settings.stayBehind && api.raise) api.raise(); renderPanel(); renderTabs(); refreshLayout(); }
  function closePanel() {
    if (BOARD || APP || !panelOpen) return;
    const a = document.activeElement;
    if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.isContentEditable)) a.blur();   // düzenlenen not kaydedilsin, kilit bırakılsın
    panelOpen = false; searching = false; searchInput.value = ''; view = 'notes';
    stopHideCheck();
    hideMenus(); closeModal();
    if (document.hasFocus()) api.release();
    renderTabs(); refreshLayout();
  }

  // ---------- panel ----------
  // sekme adı kutusu yazısı kadar geniş olsun (yanındaki sayıya yer kalsın)
  let titleCanvas = null;
  function fitTitle() {
    const t = $('pTitle');
    try {
      titleCanvas = titleCanvas || document.createElement('canvas').getContext('2d');
      const cs = getComputedStyle(t);
      titleCanvas.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const w = Math.ceil(titleCanvas.measureText(t.value || ' ').width) + 10;
      t.style.width = Math.max(36, Math.min(170, w)) + 'px';
    } catch {}
  }
  const noteCountText = tab => {
    if (!tab.notes.length) return '';
    const done = tab.notes.filter(isComplete).length;
    return done ? `${done}/${tab.notes.length} ✓` : tab.notes.length + ' not';
  };
  function renderPanel() {
    if (editing) editing.finish();   // kartlar yeniden çizilecek: düzenleme kaydedilsin, kilit bırakılsın
    applyClasses();
    if (view === 'settings') { body.classList.remove('gated'); renderSettings(); return; }
    $('pPin').classList.toggle('on', pinned);
    $('pPin').title = pinned ? 'Panel açık kalıyor (kapatmak için ✕ ya da Esc)' : 'Paneli açık tut';
    composer.placeholder = isCompany() ? 'Ekibe not yaz…' : 'Bir şey yaz…';
    const gated = isCompany() && !companyReady();
    body.classList.toggle('gated', gated);
    if (isIcons()) { body.classList.remove('gated'); if (APP) renderAppBar(false); curIcons().render(); return; }
    if (BOARD) { renderBoard(gated); return; }
    if (APP) { renderApp(gated); return; }
    if (gated) { renderCompanyGate(); return; }
    if (searching) { renderSearch(); return; }
    if (special) { renderSpecial(); return; }
    const title = $('pTitle');
    let tab = tabById(state.active);
    if (!tab) { tab = state.tabs[0]; if (tab) state.active = tab.id; }
    if (!tab) {
      title.value = isCompany() ? 'Ekip notları' : 'Notlar'; title.readOnly = true; fitTitle();
      $('pSwatch').style.background = 'var(--muted)'; $('pCount').textContent = '';
      $('pTools').style.display = 'none'; $('pMenu').style.display = 'none'; $('pBoard').style.display = 'none';
      notesEl.innerHTML = ''; cardCache = new Map();
      const e = document.createElement('div'); e.className = 'empty';
      e.innerHTML = isCompany() ? '<b>Ekip panosu boş.</b><br>İlk sekmeyi aç; ekipteki herkes görecek.' : '<b>Henüz sekme yok.</b><br>İlk sekmeni oluşturarak başla.';
      const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = 'Yeni sekme'; b.onclick = () => addTabDialog();
      e.append(document.createElement('br'), b);
      if (isCompany() && company.code) {
        const c = document.createElement('button'); c.className = 'btn share-code';
        c.textContent = company.keyMode ? 'Davet mesajını kopyala' : 'Ekip kodunu kopyala';
        c.title = 'Arkadaşlarına gönder; indirme bağlantısı ve ekip kodu içinde';
        c.style.marginLeft = '8px';
        c.onclick = () => copyText(company.keyMode ? inviteText() : company.code);
        e.appendChild(c);
      }
      notesEl.appendChild(e);
      return;
    }
    $('pTools').style.display = ''; $('pMenu').style.display = ''; $('pBoard').style.display = '';
    title.readOnly = false;
    if (document.activeElement !== title) title.value = tab.name;
    fitTitle();
    $('pSwatch').style.background = tone(tab.color);
    $('pCount').textContent = noteCountText(tab);
    if (!tab.notes.length) {
      cardCache = new Map();
      notesEl.innerHTML = isCompany()
        ? '<div class="empty">Bu sekmede henüz not yok.<br>Yukarıya yazıp <b>Enter</b>’a bas; ekipteki herkes anında görür.</div>'
        : '<div class="empty">Bu sekmede henüz not yok.<br>Yukarıya yazıp <b>Enter</b>’a bas ya da buraya metin veya resim sürükle.</div>';
      return;
    }
    const next = new Map(), card = themeCard();
    const els = sorted(tab.notes).map(n => cardFor(n, tab, false, next, card));
    cardCache = next;
    setNoteList(els);
  }
  // not listesini yerleştir: kartlar ve sıraları aynıysa hiçbir şey yapılmaz (gereksiz yerleşim hesabı olmasın)
  function setNoteList(els) {
    const cur = [...notesEl.children];
    if (cur.length === els.length) {
      const diff = [];
      for (let i = 0; i < els.length; i++) if (cur[i] !== els[i]) diff.push(i);
      if (!diff.length) return;
      // yalnızca birkaç kart yerinde değiştiyse sadece onları değiştir
      if (diff.length <= 3 && diff.every(i => !cur.includes(els[i]))) { diff.forEach(i => cur[i].replaceWith(els[i])); return; }
    }
    notesEl.replaceChildren(...els);
  }
  const refreshNotes = () => { if (view !== 'notes') return; searching ? renderSearch() : renderPanel(); };

  // Not kartları önbelleği: içeriği (metin, görünüm, kilit, resimler…) değişmeyen kart yeniden
  // oluşturulmaz, olduğu gibi yerine konur. Ekipte biri yazarken yalnızca o not çizilir.
  let cardCache = new Map();
  function cardSig(note, tab, showCat, card) {
    return JSON.stringify([space, showCat ? 1 : 0, tab.id, tab.name, tab.color, note.text, !!note.pinned, !!note.done, note.size,
      note.font || '', note.bg || '', note.ink || '', note.by || '', note.t, note.images || [], lockedBy(note) || '', note.col || '', remindOf(note), !!note.urgent, note.who || '', note.due || 0, isLate(note), card]);
  }
  function cardFor(note, tab, showCat, next, card) {
    const key = space + (showCat ? ':s:' : ':') + note.id;
    const sig = cardSig(note, tab, showCat, card);
    const old = cardCache.get(key);
    // kart yerinde değiştirildiyse (touch) imzası silinir: o zaman yeniden çizilir
    const el = old && old.sig === sig && old.el._sig === sig && old.note === note && old.tab === tab && !old.el.classList.contains('editing')
      ? old.el : noteEl(note, tab, showCat);
    el._sig = sig;
    next.set(key, { sig, note, tab, el });
    return el;
  }
  const touch = el => { if (el) el._sig = null; };   // kart yerinde değişti: önbellekteki hâli artık geçersiz

  const sorted = notes => [...notes].sort((a, b) => (b.pinned - a.pinned) || (b.t - a.t));

  function fmt(t) {
    const s = (Date.now() - t) / 1000;
    if (s < 60) return 'az önce';
    if (s < 3600) return Math.floor(s / 60) + ' dk önce';
    if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
    return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  }

  // Not gövdesi: her zaman göründüğü gibi düzenlenir (tıklanan yere imleç, onay kutuları kutu olarak kalır)
  function renderBody(note, tab, el) {
    const ed = KenarEditor.create({
      text: note.text,
      historyKey: (isCompany() ? 'c:' : 'p:') + note.id,
      placeholder: hasRefs(note) ? 'Açıklama ekle…' : 'Yazmak için tıkla…',
      readOnly: !!lockedBy(note),
      preview: BOARD || APP,   // panoda kart tutulup sürüklenebilsin; tıklayınca tıklanan yerde yazılır
      onFocus: () => startEditing(note, tab, el, ed),
      onBlur: () => finishEditing(note, tab, el, ed),
      onChange: (txt, kind) => noteChanged(note, tab, el, txt, kind),
      onBlocked: () => toast((lockedBy(note) || 'Biri') + ' bu notu düzenliyor, birazdan tekrar dene'),
      onEscape: () => { if (overlayOpen()) { hideMenus(); return true; } return false; },
      openLink: url => api.openLink(url),
      copy: txt => copyText(txt),
      onTag: (tag, label) => {   // etikete tıkla: panelde o etiketi ara, panoda o etikete göre süz
        if (BOARD || APP) { bToggleTag(tag); return; }
        searchInput.value = label || '#' + tag; setSearch(searchInput.value);
      }
    });
    ed.el._ed = ed;
    return ed.el;
  }
  const editorOf = el => { const b = el && el.querySelector('.note-body.ed'); return b ? b._ed : null; };

  // ekip arkadaşına gönderilecek hazır mesaj: indirme bağlantısı + 3 adım + ekip kodu
  function inviteText() {
    const link = company.downloadUrl;
    const apk = link ? link.replace(/[^/]+$/, 'NomadApp.apk') : '';   // aynı sürümdeki Android dosyası
    return [
      'NomadApp ekip notlarına davetlisin.',
      link ? `1) Bilgisayar (Windows): ${link}` : '1) NomadApp kurulum dosyasını benden iste ve kur.',
      '   Windows uyarı verirse: Ek bilgi → Yine de çalıştır.',
      apk ? `   Telefon (Android): ${apk}` : '',
      apk ? '   Telefonda indirip aç; “bilinmeyen uygulamalara izin ver” sorarsa izin ver.' : '',
      '2) NomadApp açılınca Ekip’e gir (bilgisayarda soldaki menü, telefonda ilk ekran).',
      '3) Aşağıdaki kodu yapıştır, adını yaz ve Bağlan de:',
      company.code || ''
    ].filter(Boolean).join('\n');
  }
  async function copyText(txt) {
    let ok = false;
    try { ok = await api.copyText(txt); } catch {}
    toast(ok ? 'Kopyalandı' : 'Kopyalanamadı');
  }

  // şirket notunda başkası düzenliyorsa onun adı
  const lockedBy = note => (isCompany() && companyLocks[note.id] ? companyLocks[note.id].name || 'Biri' : null);

  // Notun düzenlenmesi: imleç nota girince başlar, çıkınca biter.
  // Ekip notu düzenlenirken kilitlenir; kilit gelene kadar yazılanlar bekletilir, başkası almışsa geri alınır.
  function startEditing(note, tab, el, ed) {
    if (editing && editing.note === note) return;             // seçiciden geri dönüş
    if (editing) editing.finish();                            // başka not açık kalmışsa bitir
    if (lockedBy(note)) { ed.blur(); toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    el.classList.add('editing');
    if (APP) { setCardOpen(note.id, true); el.classList.add('aopen'); }   // yazdığın kart bitince kısalmasın
    const bar = makeStyleBar(noteStyleTarget(note, el), { onTasks: () => ed.toggleTasks() });
    ed.el.after(bar);
    const sp = space;
    const e = editing = { note, tab, el, ed, bar, sp, lockId: null, pending: null, denied: false };
    e.finish = () => finishEditing(note, tab, el, ed, true);
    if (!isCompany()) return;
    api.companyLock(note.id).then(r => {
      const ok = !!(r && !r.error && r.ok);
      if (editing !== e) {                                    // bu arada düzenleme bitti
        if (ok) {
          if (e.pending != null) {
            note.text = e.pending; note.t = Date.now();
            if (!hasContent(note)) tab.notes = tab.notes.filter(n => n !== note);   // hepsi silinmişti
            saveSpaceNow(sp);                                 // hemen: gelen eski veri üstüne yazmasın
            if (space === sp) { renderTabs(); if (!editing && panelOpen) refreshNotes(); }
          }
          setTimeout(() => api.companyUnlock(note.id), 300);
        } else if (e.pending != null) {                       // başkası almış: yazılanlar kaydedilemedi
          toast(r && r.by ? r.by + ' bu notu düzenliyor, yazdıkların kaydedilmedi' : 'Not şu an düzenlenemiyor, yazdıkların kaydedilmedi', null, null, 5000);
          if (space === sp && !editing && panelOpen) refreshNotes();
        }
        return;
      }
      if (!ok) {
        e.denied = true; e.pending = null;
        ed.setText(note.text);                                  // yazılanlar kaydedilmedi, son kayıtlı hâl
        toast(r && r.by ? r.by + ' bu notu düzenliyor' : (r && (r.reason || r.error)) || 'Not şu an düzenlenemiyor');
        e.finish();
        return;
      }
      e.lockId = note.id;
      if (e.pending != null) { note.text = e.pending; note.t = Date.now(); e.pending = null; save(); renderTabs(); }
    });
  }
  function finishEditing(note, tab, el, ed, force) {
    if (!force && stylePop && stylePop.owner === note) return;   // yazı tipi / renk seçiliyor: düzenleme sürsün
    const e = editing;
    if (!e || e.note !== note || e.finishing) return;
    e.finishing = true;
    if (ed.isFocused()) ed.blur();
    if (!e.denied) ed.finalize();                              // boş maddeler, sondaki boş satırlar (kilit beklenirken de doğru yere yazılır)
    editing = null;
    el.classList.remove('editing');
    e.bar.remove();
    if (BOARD || APP) ed.setPreview(true);
    const waiting = e.sp === 'company' && !e.lockId && !e.denied;   // kilit yanıtı gelince kaydedilecek
    const empty = !e.denied && !waiting && !hasContent(note);   // hepsi silindiyse not da silinir
    if (empty) tab.notes = tab.notes.filter(n => n !== note);
    if (!e.denied && !waiting) saveSpaceNow(e.sp);              // son yazılanlar bekletilmeden gitsin (gelen eski veri üstüne yazmasın)
    if (e.lockId) setTimeout(() => api.companyUnlock(e.lockId), 300);   // kayıt gittikten sonra kilidi bırak
    if (empty) { whenFree('panel', () => { renderPanel(); renderTabs(); }); return; }
    whenFree('tabs', renderTabs);
    const m = el.querySelector('.note-meta'); if (m) fillMeta(m, note);
    if (BOARD || APP) { missedRedraw = false; boardRefreshSoon(); return; }   // kart sütun değiştirmiş olabilir
    if (missedRedraw) { missedRedraw = false; setTimeout(() => whenFree('notes', () => { if (!editing && panelOpen) refreshNotes(); }), 0); }
  }
  function noteChanged(note, tab, el, txt, kind) {
    touch(el);
    if (lockedBy(note)) return;
    const e = editing && editing.note === note ? editing : null;
    if (e && e.denied) return;
    // ekip notu: kilit gelmeden yazılanlar bekler (işaretleme kilitsiz de olur)
    if (isCompany() && e && !e.lockId) {
      if (kind !== 'toggle') { e.pending = txt; return; }
      if (e.pending != null) e.pending = txt;
    }
    note.text = txt;
    if (kind !== 'toggle') note.t = Date.now();
    if (note.done && KenarRender.taskStats(txt).total) delete note.done;   // maddeli notta tamamlanma maddelerden gelir
    if (kind !== 'toggle' && kind !== 'finalize') beforeDone.delete(note.id);
    // yazarken kayıt biraz bekletilir; tek seferlik değişiklikler (işaretleme, bitirme) hemen gider:
    // düzenleme dışındayken gelen eski veri bekleyen değişikliğin üstüne yazmasın
    if (kind === 'toggle' || kind === 'finalize' || !e) saveNow(); else save();
    updateCompleteUi(note, tab, el);
    const m = el.querySelector('.note-meta'); if (m) fillMeta(m, note);
  }
  // notu düzenlemeye aç (yeni not, kod bloğu ekleme vb.)
  function editNote(note, tab, el, caret) {
    const ed = editorOf(el); if (!ed) return;
    focusEl(ed.el).then(() => ed.focus(caret == null ? 'end' : caret));
  }

  // ---------- not kartı ----------
  function fillMeta(meta, note) {
    if (APP) { fillBadges(meta, note); return; }
    meta.textContent = '';
    if (isCompany() && note.by) { const b = document.createElement('b'); b.textContent = note.by; meta.append(b, ' · '); }
    const st = document.createElement('span'); st.className = 'stamp'; st.dataset.t = note.t; st.textContent = fmt(note.t);
    meta.appendChild(st);
    const s = KenarRender.taskStats(note.text);
    if (s.total) meta.append(` · ${s.done}/${s.total} tamam`);
    // panoda "Yapılıyor" sütunundaysa
    if (!BOARD && note.col === 'doing' && !isComplete(note)) { const d = document.createElement('span'); d.className = 'doing'; d.textContent = 'Yapılıyor'; meta.prepend(d, ' · '); }
    if (note.who) {
      const w = document.createElement('span'); w.className = 'who'; w.title = 'Yapan: ' + note.who;
      const [bg, fg] = avatarColors(note.who);
      const i = document.createElement('i'); i.textContent = initials(note.who); i.style.background = bg; i.style.color = fg;
      w.append(i, note.who);
      meta.prepend(w, ' · ');
    }
    if (note.due) {
      const d = document.createElement('span'); d.className = 'due' + (isLate(note) ? ' late' : '');
      d.title = 'Son tarih';
      d.innerHTML = Icons.svg('clock'); d.append(isLate(note) ? 'gecikti · ' + KenarRender.fmtReminder(note.due) : KenarRender.fmtReminder(note.due));
      meta.append(' · ', d);
    }
    const rem = remindOf(note);
    if (rem) { const r = document.createElement('span'); r.className = 'rem'; r.title = 'Hatırlatıcı'; r.innerHTML = Icons.svg('bell'); r.append(KenarRender.fmtReminder(rem)); meta.append(' · ', r); }
  }
  // uygulamada kartın altı: yalnızca işe yarayan rozetler; "ne zaman değişti" üzerine gelince görünür
  const sameDay = (a, b = Date.now()) => new Date(a).toDateString() === new Date(b).toDateString();
  function fillBadges(meta, note) {
    meta.textContent = '';
    const add = (cls, icon, text, title) => {
      const b = document.createElement('span'); b.className = 'bdg ' + cls;
      if (icon) b.innerHTML = Icons.svg(icon);
      if (text) b.append(text);
      if (title) b.title = title;
      meta.appendChild(b); return b;
    };
    const done = isComplete(note);   // biten kartın sağ üstünde onay simgesi var; ayrıca yazmaya gerek yok
    if (!done && note.col === 'doing') add('doing', null, 'Yapılıyor', 'Durum panosunda “Yapılıyor” sütununda');
    if (note.due && !done) {
      const late = isLate(note), today = !late && sameDay(note.due);
      add('due' + (late ? ' late' : today ? ' soon' : ''), 'clock', (late ? 'gecikti · ' : '') + KenarRender.fmtReminder(note.due), late ? 'Son tarih geçti' : 'Son tarih');
    }
    const rem = remindOf(note);
    if (rem && !done) add('rem', 'bell', KenarRender.fmtReminder(rem), 'Hatırlatıcı');
    const st = KenarRender.taskStats(note.text);
    if (st.total && !done) {
      const b = add('prog' + (st.done ? '' : ' zero'), null, `${st.done}/${st.total}`, `${st.done}/${st.total} madde tamam`);
      const bar = document.createElement('i'), fill = document.createElement('b');
      fill.style.width = Math.round(st.done / st.total * 100) + '%'; bar.appendChild(fill); b.prepend(bar);
    }
    if (note.who) {
      const w = document.createElement('span'); w.className = 'bdg who'; w.title = 'Yapan: ' + note.who;
      const [bg, fg] = avatarColors(note.who); w.textContent = initials(note.who); w.style.background = bg; w.style.color = fg;
      meta.appendChild(w);
    }
    meta.title = (isCompany() && note.by ? note.by + ' · ' : '') + 'son değişiklik: ' + fmt(note.t);
  }
  // ---------- hatırlatıcı ----------
  // Kişisel notta notun kendisinde (remind); ekip notunda yalnız bu bilgisayarda (senin hatırlatıcın, herkesin değil)
  let teamRem = {};
  const remindOf = note => (isCompany() ? teamRem[note.id] : note.remind) || 0;
  function setReminder(note, at) {
    if (window.api && api.setReminder) api.setReminder(space, note.id, at || null);
    else { if (at) note.remind = at; else delete note.remind; refreshNotes(); }   // tarayıcı önizlemesi
    toast(at ? 'Hatırlatıcı kuruldu: ' + KenarRender.fmtReminder(at) : 'Hatırlatıcı kaldırıldı');
  }
  function openReminderMenu(note, el, anchor) {
    hideMenus();
    noteMenu.innerHTML = '';
    const cur = remindOf(note);
    const item = (icon, label, fn, cls = '') => {
      const b = document.createElement('button'); b.className = 'item' + (cls ? ' ' + cls : '');
      b.innerHTML = Icons.svg(icon); b.append(label);
      b.onclick = () => { hideMenus(); fn(); };
      noteMenu.appendChild(b);
    };
    const lb = document.createElement('div'); lb.className = 'label';
    lb.textContent = cur ? 'Hatırlatıcı: ' + KenarRender.fmtReminder(cur) : 'Ne zaman hatırlatayım?';
    noteMenu.appendChild(lb);
    const presets = KenarRender.reminderPresets();
    presets.forEach(p => item('bell', p.label, () => setReminder(note, p.at)));
    const row = document.createElement('div'); row.className = 'rem-row';
    const inp = document.createElement('input'); inp.type = 'datetime-local'; inp.setAttribute('aria-label', 'Tarih ve saat');
    inp.value = KenarRender.toLocalInput(cur || (presets.find(p => p.label.startsWith('Yarın')) || presets[0]).at);
    const ok = document.createElement('button'); ok.className = 'btn'; ok.type = 'button'; ok.textContent = 'Kur';
    const set = () => {
      const t = KenarRender.fromLocalInput(inp.value);
      if (!t || t < Date.now() - 60e3) { toast('Geçmiş bir zaman seçilemez'); return; }
      hideMenus(); setReminder(note, t);
    };
    ok.onclick = set;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); set(); } });
    row.append(inp, ok); noteMenu.appendChild(row);
    if (cur) { const sep = document.createElement('div'); sep.className = 'sep'; noteMenu.appendChild(sep); item('x', 'Hatırlatıcıyı kaldır', () => setReminder(note, null), 'danger'); }
    const acts = el && el.querySelector('.note-actions'); if (acts) acts.classList.add('keep');
    const r = anchor.getBoundingClientRect();
    place(noteMenu, r.right - 230, r.bottom + 4);
    if (noteMenu.getBoundingClientRect().bottom > innerHeight - 8) place(noteMenu, r.right - 230, r.top - noteMenu.offsetHeight - 4);
  }
  // bildirimden gelince: notu göster ve kısa süre vurgula
  function revealNote(sp, id) {
    if (APP) { aView = 'all'; special = null; bClearFilter(true); view = 'notes'; }
    if (sp && sp !== space) setSpace(sp, true);
    const tab = state.tabs.find(t => (t.notes || []).some(n => n.id === id));
    if (tab) state.active = tab.id;
    if (APP && tab && pageId()) setPageId(tab.id);
    searching = false; searchInput.value = ''; view = 'notes';
    if (!panelOpen) openPanel(); else { renderPanel(); renderTabs(); }
    if (api.focus) api.focus();
    if (!tab) return;
    requestAnimationFrame(() => {
      const el = $('notes').querySelector(`.note[data-id="${CSS.escape(id)}"]`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800);
    });
  }

  function noteEl(note, tab, showCat) {
    const el = document.createElement('div');
    el.className = 'note' + (note.pinned ? ' pinned' : '') + (isComplete(note) ? ' complete' : '');
    el._note = note; el._tab = tab; el.dataset.id = note.id;
    if (showCat) {
      const h = document.createElement('div'); h.className = 'hit-cat';
      const d = document.createElement('i'); d.style.background = tone(tab.color);
      h.append(d, tab.name); el.appendChild(h);
    } else if ((note.pinned || note.urgent) && APP) {
      // uygulamada ayrı satır yerine köşede küçük simgeler (üzerine gelince yerini düğmelere bırakır)
      const c = document.createElement('div'); c.className = 'corner';
      if (note.urgent) c.insertAdjacentHTML('beforeend', '<span class="urg" title="Acil">' + Icons.svg('flag') + '</span>');
      if (note.pinned) c.insertAdjacentHTML('beforeend', '<span title="Sabit (sütunun üstünde durur)">' + Icons.svg('pin') + '</span>');
      el.appendChild(c);
    } else if (note.pinned || note.urgent) {
      const p = document.createElement('div'); p.className = 'pin-label';
      if (note.urgent) p.insertAdjacentHTML('beforeend', '<span class="urg">' + Icons.svg('flag') + 'ACİL</span>');
      if (note.pinned) p.insertAdjacentHTML('beforeend', '<span>' + Icons.svg('pin') + 'SABİT</span>');
      el.appendChild(p);
    }
    if (note.urgent) el.classList.add('urgent');
    if (isLate(note)) el.classList.add('overdue');
    if (lockedBy(note)) {
      el.classList.add('locked');
      const lk = document.createElement('div'); lk.className = 'lock-badge'; lk.innerHTML = Icons.svg('pencil');
      lk.append(lockedBy(note) + ' düzenliyor…');
      el.appendChild(lk);
    }
    el.appendChild(renderBody(note, tab, el));
    if (hasStyle(note)) KenarRender.applyNoteVars(el, note, themeCard());
    if (hasRefs(note)) el.appendChild(refsEl(note, tab, el));
    const foot = document.createElement('div'); foot.className = 'note-foot';
    const meta = document.createElement('div'); meta.className = 'note-meta';
    fillMeta(meta, note);
    const acts = document.createElement('div'); acts.className = 'note-actions';
    acts.setAttribute('role', 'toolbar'); acts.setAttribute('aria-label', 'Not işlemleri');
    const mk = (icon, tip, fn, cls = '') => {
      const b = document.createElement('button'); b.innerHTML = Icons.svg(icon); b.title = tip; b.setAttribute('aria-label', tip);
      if (cls) b.className = cls;
      b.onmousedown = e => e.preventDefault();
      b.onclick = e => { e.stopPropagation(); fn(e); };
      acts.appendChild(b); return b;
    };
    const doneBtn = mk('done', '', () => toggleComplete(note, tab, el), 'done-btn');
    setDoneBtn(doneBtn, note);
    mk('flag', note.urgent ? 'Acil işaretini kaldır' : 'Acil olarak işaretle (Acil sayfasında da görünür)', () => toggleUrgent(note, tab, el), 'urgent-btn' + (note.urgent ? ' on' : ''));
    mk('pin', note.pinned ? 'Sabitlemeyi kaldır' : 'En üste sabitle', () => { note.pinned = !note.pinned; save(); refreshNotes(); }, note.pinned ? 'on' : '');
    mk('copy', 'Metni kopyala', () => copyText(note.text));
    mk('sticky', 'Yapışkan not olarak ekrana al', () => { saveNow(); api.openSticky(note.id, space); if (!window.api) toast('Not ayrı pencerede açılır'); });
    mk('more', 'Diğer: kod bloğu, resim, taşı, sil', e => openNoteMenu(note, tab, el, e.currentTarget));
    foot.append(meta, acts); el.appendChild(foot);
    return el;
  }

  // ---------- tamamlandı ----------
  // Maddeli notta: bütün maddeler işaretliyse tamamlanmıştır; düğme hepsini işaretler (tekrar basınca önceki
  // hâline döner). Biri işaretsiz kalırsa tamamlanmamış olur. Maddesiz notta düğme "done" işaretini açıp kapatır.
  const beforeDone = new Map();   // not id → "Tamamlandı"ya basmadan önceki metin (geri dönebilmek için)
  function setDoneBtn(b, note) {
    const on = isComplete(note);
    b.classList.toggle('on', on);
    const tip = on ? 'Tamamlandı · tıkla: tamamlanmadı yap' : 'Tamamlandı olarak işaretle';
    b.title = tip; b.setAttribute('aria-label', tip); b.setAttribute('aria-pressed', String(on));
  }
  function updateCompleteUi(note, tab, el) {
    touch(el);
    if (el) {
      el.classList.toggle('complete', isComplete(note));
      const b = el.querySelector('.done-btn'); if (b) setDoneBtn(b, note);
    }
    updateTabCounts();
    if (!searching && view === 'notes' && tab && state.active === tab.id) $('pCount').textContent = noteCountText(tab);
    if ((BOARD || APP) && !editing) boardRefreshSoon();
  }
  function toggleComplete(note, tab, el) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    const on = isComplete(note);
    if (KenarRender.taskStats(note.text).total) {
      let next;
      if (!on) { beforeDone.set(note.id, note.text); next = KenarRender.setAllTasks(note.text, true); }
      else {
        const prev = beforeDone.get(note.id);
        next = prev && KenarRender.setAllTasks(prev, true) === note.text && prev !== note.text ? prev : KenarRender.setAllTasks(note.text, false);
        beforeDone.delete(note.id);
      }
      const ed = editorOf(el);
      if (!(ed && ed.replace(next))) { note.text = next; saveNow(); updateCompleteUi(note, tab, el); if (!ed) refreshNotes(); }
    } else {
      if (on) delete note.done; else note.done = true;
      saveNow();
      updateCompleteUi(note, tab, el);
    }
  }

  function openNoteMenu(note, tab, el, anchor) {
    hideMenus();
    noteMenu.innerHTML = '';
    const item = (icon, label, fn, cls = '') => {
      const b = document.createElement('button'); b.className = 'item' + (cls ? ' ' + cls : '');
      b.innerHTML = Icons.svg(icon); b.append(label);
      b.onclick = () => { hideMenus(); fn(); };
      noteMenu.appendChild(b);
    };
    // uygulamada kartın üzerinde yalnızca tamamlandı ve ⋯ durur; öteki hızlı işlemler burada
    if (APP) {
      if (!isComplete(note)) item('progress', note.col === 'doing' ? 'Yapılıyor’dan çıkar' : 'Yapılıyor olarak işaretle', () => aSetStatus(note, note.col === 'doing' ? 'todo' : 'doing'));
      item('pin', note.pinned ? 'Sabitlemeyi kaldır' : 'Sütunun üstüne sabitle', () => { note.pinned = !note.pinned; save(); refreshNotes(); });
      item('copy', 'Metni kopyala', () => copyText(note.text));
      item('sticky', 'Yapışkan not olarak ekrana al', () => { saveNow(); api.openSticky(note.id, space); if (!window.api) toast('Not ayrı pencerede açılır'); });
      const s0 = document.createElement('div'); s0.className = 'sep'; noteMenu.appendChild(s0);
    }
    if (!lockedBy(note)) {
      item('type', 'Yazı tipi…', () => openStyleFont(anchor, noteStyleTarget(note, el)));
      item('palette', 'Not rengi ve yazı rengi…', () => openStyleColor(anchor, noteStyleTarget(note, el)));
    }
    if (!lockedBy(note)) item('check', 'Yapılacak maddesi ekle', () => addTaskToNote(note, tab, el));
    item('code', 'Kod bloğu ekle', () => addCodeBlock(note, tab, el));
    if (!lockedBy(note)) item('image', 'Panodaki resmi ekle', () => pasteFromClipboard(note, tab, el));
    { const cur = remindOf(note); item('bell', cur ? 'Hatırlatıcı: ' + KenarRender.fmtReminder(cur) : 'Hatırlatıcı kur…', () => openReminderMenu(note, el, anchor)); }
    const others = state.tabs.filter(t => t !== tab);
    if (others.length) {
      const lb = document.createElement('div'); lb.className = 'label'; lb.textContent = APP ? 'Başka sütuna taşı' : 'Başka sekmeye taşı'; noteMenu.appendChild(lb);
      others.slice(0, 8).forEach(t => {
        const b = document.createElement('button'); b.className = 'item';
        const d = document.createElement('i'); Object.assign(d.style, { width: '8px', height: '8px', borderRadius: '50%', background: tone(t.color), flexShrink: '0', margin: '0 4px' });
        b.append(d, t.name);
        b.onclick = () => { hideMenus(); moveNote(note, tab, t); };
        noteMenu.appendChild(b);
      });
    }
    const sep = document.createElement('div'); sep.className = 'sep'; noteMenu.appendChild(sep);
    item('flag', note.urgent ? 'Acil işaretini kaldır' : 'Acil olarak işaretle', () => toggleUrgent(note, tab, el));
    item('user', note.who || note.due ? 'Kişi ve son tarih: ' + [note.who, note.due && KenarRender.fmtReminder(note.due)].filter(Boolean).join(' · ') : 'Kişi ve son tarih…', () => openAssignMenu(note, tab, el, anchor));
    if (!(BOARD && !isCompany())) item('template', 'Şablon olarak kaydet', () => saveTemplate(note));
    if (isCompany()) {
      item('history', 'Geçmiş (eski hâller)…', () => openHistory(note, tab));
      item('send', 'Ekip arkadaşının ekranına gönder…', () => openSendMenu(note, el, anchor));
    }
    item('trash', 'Notu sil (çöp kutusuna)', () => deleteNote(note, tab), 'danger');
    const acts = el.querySelector('.note-actions'); if (acts) acts.classList.add('keep');
    const r = anchor.getBoundingClientRect();
    place(noteMenu, r.right - 210, r.bottom + 4);
    if (noteMenu.getBoundingClientRect().bottom > innerHeight - 8) place(noteMenu, r.right - 210, r.top - noteMenu.offsetHeight - 4);
  }
  function moveNote(note, from, to) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    from.notes = from.notes.filter(n => n !== note); to.notes.push(note); save(); refreshNotes(); renderTabs();
    toast(`“${to.name}” ${APP ? 'sütununa' : 'sekmesine'} taşındı`, 'Geri al', () => { to.notes = to.notes.filter(n => n !== note); from.notes.push(note); save(); refreshNotes(); renderTabs(); });
  }
  function deleteNote(note, tab) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    const idx = tab.notes.indexOf(note); if (idx < 0) return;
    tab.notes.splice(idx, 1);
    if (hasContent(note)) addToTrash([note], tab);
    save(); refreshNotes(); renderTabs();
    toast('Not çöp kutusuna taşındı', 'Geri al', () => {
      state.trash = (state.trash || []).filter(e => e.id !== note.id);
      tab.notes.splice(Math.min(idx, tab.notes.length), 0, note); save(); refreshNotes(); renderTabs();
    });
  }

  // ---------- kişi ve son tarih ----------
  // who: kim yapıyor (ad), due: son tarih. Geciken (tamamlanmamış) kart kırmızı çerçeveli.
  const isLate = n => !!(n.due && n.due < Date.now() && !isComplete(n));
  const myName = () => (isCompany() && company.user ? company.user.name || '' : '');
  const normName = v => String(v || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').trim();
  function duePresets(now = Date.now()) {
    const at = (d, h) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x.getTime(); };
    const day = n => { const d = new Date(now); d.setDate(d.getDate() + n); return d; };
    const out = [];
    if (now < at(now, 17)) out.push({ label: 'Bugün 18:00', at: at(now, 18) });
    out.push({ label: 'Yarın 18:00', at: at(day(1), 18) });
    const fri = (5 - new Date(now).getDay() + 7) % 7 || 7;
    out.push({ label: 'Cuma 18:00', at: at(day(fri), 18) });
    const mon = (8 - new Date(now).getDay()) % 7 || 7;
    out.push({ label: 'Gelecek hafta (Pzt 18:00)', at: at(day(mon), 18) });
    return out;
  }
  function setAssign(note, tab, el, patch, msg) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    for (const [k, v] of Object.entries(patch)) { if (v === null || v === undefined || v === '') delete note[k]; else note[k] = v; }
    touch(el); saveNow(); refreshNotes(); renderTabs();
    if (msg) toast(msg);
  }
  function openAssignMenu(note, tab, el, anchor) {
    hideMenus();
    noteMenu.innerHTML = '';
    const item = (icon, label, fn, cls = '') => {
      const b = document.createElement('button'); b.className = 'item' + (cls ? ' ' + cls : ''); b.type = 'button';
      if (icon) b.innerHTML = Icons.svg(icon); b.append(label);
      b.onclick = () => { hideMenus(); fn(); };
      noteMenu.appendChild(b); return b;
    };
    const label = t => { const l = document.createElement('div'); l.className = 'label'; l.textContent = t; noteMenu.appendChild(l); };
    label(note.who ? 'Kim yapıyor: ' + note.who : 'Kim yapıyor?');
    const people = isCompany() ? (spaces.company.roster || []) : [];
    for (const m of people) {
      const b = item(null, m.me ? m.name + ' (ben)' : m.name, () => setAssign(note, tab, el, { who: m.name }, m.name + ' yapacak'), normName(m.name) === normName(note.who) ? 'on' : '');
      const [bg, fg] = avatarColors(m.name);
      const i = document.createElement('i'); i.className = 'av'; i.textContent = initials(m.name); i.style.background = bg; i.style.color = fg;
      b.prepend(i);
    }
    const row = document.createElement('div'); row.className = 'rem-row';
    const inp = document.createElement('input'); inp.placeholder = people.length ? 'Başka bir ad yaz' : 'Ad yaz'; inp.maxLength = 40; inp.value = people.some(m => normName(m.name) === normName(note.who)) ? '' : (note.who || '');
    const ok = document.createElement('button'); ok.className = 'btn'; ok.type = 'button'; ok.textContent = 'Ata';
    const assign = () => { const v = inp.value.trim(); if (!v) { inp.focus(); return; } hideMenus(); setAssign(note, tab, el, { who: v }, v + ' yapacak'); };
    ok.onclick = assign; inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); assign(); } });
    row.append(inp, ok); noteMenu.appendChild(row);
    if (note.who) item('x', 'Kişiyi kaldır', () => setAssign(note, tab, el, { who: null }, 'Kişi kaldırıldı'), 'danger');
    const sep = document.createElement('div'); sep.className = 'sep'; noteMenu.appendChild(sep);
    label(note.due ? 'Son tarih: ' + KenarRender.fmtReminder(note.due) : 'Son tarih');
    const remind = document.createElement('label'); remind.className = 'rem-check';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = true;
    remind.append(cb, 'Son tarihte bana hatırlat');
    const setDue = t => {
      const rem = cb.checked && t > Date.now();
      if (rem) { if (window.api && api.setReminder) api.setReminder(space, note.id, t); else note.remind = t; }
      setAssign(note, tab, el, { due: t }, 'Son tarih: ' + KenarRender.fmtReminder(t) + (rem ? ' · hatırlatıcı kuruldu' : ''));
    };
    for (const pr of duePresets()) item('clock', pr.label, () => setDue(pr.at));
    const row2 = document.createElement('div'); row2.className = 'rem-row';
    const din = document.createElement('input'); din.type = 'datetime-local'; din.setAttribute('aria-label', 'Son tarih');
    din.value = KenarRender.toLocalInput(note.due || duePresets()[0].at);
    const ok2 = document.createElement('button'); ok2.className = 'btn'; ok2.type = 'button'; ok2.textContent = 'Kur';
    ok2.onclick = () => { const t = KenarRender.fromLocalInput(din.value); if (!t) return; hideMenus(); setDue(t); };
    row2.append(din, ok2); noteMenu.appendChild(row2);
    noteMenu.appendChild(remind);
    if (note.due) item('x', 'Son tarihi kaldır', () => {
      if (remindOf(note) === note.due) { if (window.api && api.setReminder) api.setReminder(space, note.id, null); else delete note.remind; }
      setAssign(note, tab, el, { due: null }, 'Son tarih kaldırıldı');
    }, 'danger');
    const acts = el && el.querySelector('.note-actions'); if (acts) acts.classList.add('keep');
    const r = anchor.getBoundingClientRect();
    place(noteMenu, r.right - 250, r.bottom + 4);
    if (noteMenu.getBoundingClientRect().bottom > innerHeight - 8) place(noteMenu, r.right - 250, r.top - noteMenu.offsetHeight - 4);
  }

  // ---------- ekip arkadaşının ekranına gönder ----------
  function openSendMenu(note, el, anchor) {
    hideMenus();
    noteMenu.innerHTML = '';
    const lb = document.createElement('div'); lb.className = 'label'; lb.textContent = 'Kimin ekranına açılsın?'; noteMenu.appendChild(lb);
    const online = new Set((presence || []).flatMap(p => p.uids || [p.uid]));
    const isOn = m => (m.uids || [m.uid]).some(u => online.has(u));   // kişinin herhangi bir cihazı (bilgisayar, telefon)
    const others = (spaces.company.roster || []).filter(m => !m.me).sort((a, b) => isOn(b) - isOn(a) || a.name.localeCompare(b.name, 'tr'));
    if (!others.length) {
      const e = document.createElement('div'); e.className = 'label'; e.style.fontWeight = '400';
      e.textContent = 'Ekipte henüz başka kimse görünmüyor. Arkadaşın NomadApp\'u açıp ekibe bağlanınca burada çıkar.';
      noteMenu.appendChild(e);
    }
    for (const m of others) {
      const b = document.createElement('button'); b.className = 'item'; b.type = 'button';
      const [bg, fg] = avatarColors(m.name);
      const i = document.createElement('i'); i.className = 'av'; i.textContent = initials(m.name); i.style.background = bg; i.style.color = fg;
      b.append(i, m.name + (isOn(m) ? '' : ' · çevrimdışı'));
      b.onclick = async () => {
        hideMenus();
        saveNow();
        const ok = window.api && api.companySendSticky ? await api.companySendSticky(m.uid, note.id) : (window.__sent = [m.uid, note.id], true);
        toast(ok ? (isOn(m) ? m.name + '\'nin ekranında açılıyor' : m.name + ' bağlanınca ekranında açılacak') : 'Gönderilemedi');
      };
      noteMenu.appendChild(b);
    }
    const acts = el && el.querySelector('.note-actions'); if (acts) acts.classList.add('keep');
    const r = anchor.getBoundingClientRect();
    place(noteMenu, r.right - 230, r.bottom + 4);
    if (noteMenu.getBoundingClientRect().bottom > innerHeight - 8) place(noteMenu, r.right - 230, r.top - noteMenu.offsetHeight - 4);
  }

  // ---------- ekip notu geçmişi ----------
  async function openHistory(note, tab) {
    modal.innerHTML = '<h3>Notun geçmişi</h3><p class="hist-wait">Yükleniyor…</p>';
    showModal();
    const r = window.api && api.companyHistory ? await api.companyHistory(note.id) : { list: window.__hist || [] };
    if (!modalBg.classList.contains('show')) return;
    modal.innerHTML = '<h3>Notun geçmişi</h3>';
    const box = document.createElement('div'); box.className = 'hist';
    if (!r || r.error) { const p = document.createElement('p'); p.textContent = (r && r.error) || 'Geçmiş okunamadı'; box.appendChild(p); }
    const versions = [{ text: note.text, by: note.by || '', at: note.t || 0, now: true }, ...((r && r.list) || [])];
    if (versions.length === 1) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'Henüz eski hâl yok. Not değiştikçe önceki hâller burada birikir (en fazla 30).'; box.appendChild(p); }
    for (const v of versions) {
      const it = document.createElement('div'); it.className = 'hv' + (v.now ? ' now' : '');
      const h = document.createElement('div'); h.className = 'hh';
      h.textContent = (v.now ? 'Şimdiki hâli' : (v.by || 'Biri')) + (v.at ? ' · ' + fmt(v.at) : '') + (v.now && v.by ? ' · son yazan ' + v.by : '');
      const t = document.createElement('div'); t.className = 'ht'; t.textContent = v.text;
      it.append(h, t);
      if (!v.now && v.text !== note.text) {
        const b = document.createElement('button'); b.className = 'btn'; b.type = 'button'; b.textContent = 'Bu hâle döndür';
        b.onclick = () => {
          if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
          const before = note.text;
          if (api.companyHistoryMark) api.companyHistoryMark(note.id);   // şimdiki hâl de geçmişe yazılsın
          note.text = v.text; note.t = Date.now();
          saveNow(); closeModal(); refreshNotes(); renderTabs();
          toast('Not eski hâline döndü', 'Geri al', () => { note.text = before; note.t = Date.now(); saveNow(); refreshNotes(); });
        };
        it.appendChild(b);
      }
      box.appendChild(it);
    }
    const row = document.createElement('div'); row.className = 'row';
    const x = document.createElement('button'); x.className = 'btn'; x.type = 'button'; x.textContent = 'Kapat'; x.onclick = closeModal;
    row.appendChild(x);
    modal.append(box, row);
  }

  // ---------- şablonlar ----------
  const BUILTIN_TEMPLATES = [
    { id: 'b-build', name: 'Build kontrol listesi', text: 'Build kontrol listesi\n[ ] Sürüm numarası güncellendi\n[ ] Shader derlemesi temiz\n[ ] Shipping paketi alındı\n[ ] Kurulum temiz bilgisayarda denendi\n[ ] Değişiklik notları yazıldı', builtin: true },
    { id: 'b-release', name: 'Sürüm çıkışı', text: 'Sürüm çıkışı\n[ ] Build yüklendi\n[ ] Mağaza sayfası güncellendi\n[ ] Discord duyurusu hazır\n[ ] Hata bildirme kanalı açık\n[ ] Geri dönüş planı hazır', builtin: true },
    { id: 'b-bug', name: 'Hata kaydı', text: 'Hata: \nNasıl oluyor: \n[ ] Tekrarlandı\n[ ] Düzeltildi\n[ ] Test edildi #bug', builtin: true }
  ];
  const templatesOf = () => [...(state.templates || []), ...BUILTIN_TEMPLATES];
  function saveTemplate(note) {
    askName('Şablon olarak kaydet', KenarRender && note.text.split('\n')[0].replace(/^\s*\[[ xX]\]\s?/, '').slice(0, 24) || 'Şablon', name => {
      const st = {}; for (const k of ['font', 'bg', 'ink']) if (note[k]) st[k] = note[k];
      state.templates = [...(state.templates || []), { id: uid(), name: name.slice(0, 40), text: note.text, ...st }];
      saveNow();
      toast(`“${name}” şablonu kaydedildi${isCompany() ? ' · ekipte herkes kullanabilir' : ''}`);
    });
    const inp = modal.querySelector('input'); if (inp) { inp.placeholder = 'Şablon adı'; inp.maxLength = 40; }
  }
  function useTemplate(t) {
    if (APP) { const st = {}; for (const k of ['font', 'bg', 'ink']) if (t[k]) st[k] = t[k]; aAddCard(tabById(state.active) || state.tabs[0], t.text, st); return; }
    const tab = tabById(BOARD ? boardTab : state.active);
    if (!tab) { toast('Önce bir sekme seç'); return; }
    if (isCompany() && !companyReady()) return;
    const st = {}; for (const k of ['font', 'bg', 'ink']) if (t[k]) st[k] = t[k];
    if (BOARD) {
      bClearFilter(true);
      const ord = tab.notes.filter(n => colKey(n) === 'todo' && ordIn(n, 'todo')).reduce((m, n) => Math.max(m, n.ord), 0) + 1;
      addNote(tab, t.text, true, st, { ord });
    } else addNote(tab, t.text, true, st);
  }
  function openTemplateMenu(anchor) {
    const m = $('tplMenu');
    if (m.classList.contains('show')) { hideMenus(); return; }
    hideMenus();
    m.innerHTML = '';
    const lb = document.createElement('div'); lb.className = 'label'; lb.textContent = 'Şablondan yeni not'; m.appendChild(lb);
    const own = state.templates || [];
    for (const t of templatesOf()) {
      const b = document.createElement('div'); b.className = 'item tpl';
      b.innerHTML = Icons.svg('template'); b.append(t.name);
      b.onclick = () => { hideMenus(); useTemplate(t); };
      if (!t.builtin) {
        const x = document.createElement('button'); x.className = 'mini'; x.type = 'button'; x.title = 'Şablonu sil'; x.setAttribute('aria-label', 'Şablonu sil'); x.innerHTML = Icons.svg('x');
        x.onclick = e => { e.stopPropagation(); hideMenus(); confirmBox(`“${t.name}” şablonu silinsin mi?`, () => { state.templates = own.filter(o => o.id !== t.id); saveNow(); }, { title: 'Şablonu sil' }); };
        b.appendChild(x);
      }
      m.appendChild(b);
    }
    const hint = document.createElement('div'); hint.className = 'label hint';
    hint.textContent = 'Kendi şablonun için: bir notun ⋯ menüsü › Şablon olarak kaydet';
    m.appendChild(hint);
    const r = anchor.getBoundingClientRect();
    place(m, r.right - 240, r.bottom + 4);
  }

  // ---------- acil ----------
  // Acil işaretli not kendi sekmesinde kalır; sol sütundaki Acil sayfası bütün sekmelerden onları toplar.
  // Orada yapılan düzeltme ve tamamlama notun kendisinde yapılır (aynı not).
  function toggleUrgent(note, tab, el) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    if (note.urgent) delete note.urgent; else note.urgent = true;
    touch(el); saveNow(); refreshNotes(); renderTabs();
    toast(note.urgent ? 'Acil olarak işaretlendi · Acil sayfasında da görünür' : 'Acil işareti kaldırıldı');
  }
  function urgentList() {
    const out = [];
    for (const t of state.tabs) for (const n of t.notes) if (n.urgent) out.push([n, t]);
    // açık olanlar önce, sonra en son değişen
    return out.sort((a, b) => (isComplete(a[0]) - isComplete(b[0])) || (!!b[0].pinned - !!a[0].pinned) || ((b[0].t || 0) - (a[0].t || 0)));
  }

  // ---------- çöp kutusu ----------
  // Silinen not 30 gün burada durur (ekipte herkes görür ve geri getirebilir), sonra tamamen silinir.
  const TRASH_DAYS = 30;
  const trashList = () => {
    const cut = Date.now() - TRASH_DAYS * 864e5;
    return (state.trash || []).filter(e => e && e.id && Number(e.at) > cut).sort((a, b) => b.at - a.at);
  };
  function addToTrash(notes, tab) {
    if (!notes.length) return;
    const ids = new Set(notes.map(n => n.id)), at = Date.now();
    const by = isCompany() && company.user ? company.user.name || '' : '';
    state.trash = [...notes.map(n => ({ ...n, tab: tab.id, tabName: tab.name, at, ...(by ? { delBy: by } : {}) })),
      ...trashList().filter(e => !ids.has(e.id))];
  }
  function restoreTrash(e) {
    const tab = tabById(e.tab) || tabById(state.active) || state.tabs[0];
    if (!tab) { toast('Önce bir sekme oluştur, not oraya geri gelsin'); return; }
    const { tab: _t, tabName, at, delBy, ...note } = e;
    if (state.tabs.some(t => t.notes.some(n => n.id === note.id))) note.id = uid();
    tab.notes.push(note);
    state.trash = trashList().filter(x => x.id !== e.id);
    saveNow(); renderTabs(); refreshNotes();
    toast(tab.id === e.tab ? `“${tab.name}” sekmesine geri getirildi` : `Eski sekmesi yok; “${tab.name}” sekmesine geri getirildi`, 'Göster', () => openTab(tab.id));
  }
  function purgeTrashEntry(e) {
    confirmBox('Bu not kalıcı olarak silinsin mi? Geri getirilemez.', () => {
      state.trash = trashList().filter(x => x.id !== e.id);   // süresi dolanlar da gider
      saveNow(); renderTabs(); refreshNotes();
    }, { title: 'Kalıcı olarak sil', ok: 'Kalıcı sil' });
  }
  function emptyTrash() {
    const n = trashList().length; if (!n) return;
    confirmBox(`Çöp kutusundaki ${n} not kalıcı olarak silinsin mi? Geri getirilemez.`, () => {
      state.trash = []; saveNow(); renderTabs(); refreshNotes();
    }, { title: 'Çöp kutusunu boşalt', ok: 'Boşalt' });
  }
  const agoDays = t => { const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? fmt(t) : d === 1 ? 'dün' : d + ' gün önce'; };

  // ---------- özel sayfalar: Acil, Çöp kutusu ----------
  function openSpecial(key) {
    searching = false; searchInput.value = ''; view = 'notes'; special = key;
    if (!panelOpen) openPanel(); else { renderPanel(); renderTabs(); refreshLayout(); }
  }
  function renderSpecial() {
    const title = $('pTitle');
    title.readOnly = true;
    $('pTools').style.display = 'none'; $('pMenu').style.display = 'none'; $('pBoard').style.display = 'none';
    if (special === 'urgent') {
      title.value = 'Acil'; fitTitle();
      $('pSwatch').style.background = 'var(--danger)';
      const list = urgentList(), open = list.filter(([n]) => !isComplete(n)).length;
      $('pCount').textContent = list.length ? `${open} açık · ${list.length} not` : '';
      // eskiden "Acil" adlı bir sekme açılmışsa: notlarını tek tıkla acil işaretle (sekme yerinde kalır)
      const old = state.tabs.find(t => /^acil$/i.test(t.name.trim()) && t.notes.some(n => !n.urgent));
      let tip = null;
      if (old) {
        tip = document.createElement('div'); tip.className = 'trash-head urgent-tip';
        const cnt = old.notes.filter(n => !n.urgent).length;
        tip.innerHTML = `<span>“${old.name.replace(/[<>&]/g, '')}” sekmendeki ${cnt} not acil olarak işaretli değil. İşaretlersen burada da görünürler.</span>`;
        const b = document.createElement('button'); b.className = 'btn'; b.type = 'button'; b.textContent = 'Hepsini işaretle';
        b.onclick = () => { old.notes.forEach(n => { if (!lockedBy(n)) n.urgent = true; }); saveNow(); renderTabs(); refreshNotes(); toast(`${cnt} not acil olarak işaretlendi`); };
        tip.appendChild(b);
      }
      if (!list.length) {
        cardCache = new Map();
        notesEl.innerHTML = '<div class="empty"><b>Acil işaretli not yok.</b><br>Herhangi bir sekmedeki notun bayrak düğmesiyle ya da <b>⋯</b> menüsünden işaretle; burada toplanır. Buraya yeni not eklenmez, notlar kendi sekmelerinde kalır.</div>';
        if (tip) notesEl.prepend(tip);
        return;
      }
      const next = new Map(), card = themeCard();
      const els = list.map(([n, t]) => cardFor(n, t, true, next, card));
      cardCache = next;
      setNoteList(tip ? [tip, ...els] : els);
      return;
    }
    // çöp kutusu
    title.value = 'Çöp kutusu'; fitTitle();
    $('pSwatch').style.background = 'var(--muted)';
    const items = trashList();
    $('pCount').textContent = items.length ? items.length + ' not' : '';
    cardCache = new Map();
    const head = document.createElement('div'); head.className = 'trash-head';
    head.innerHTML = '<span>Silinen notlar ' + TRASH_DAYS + ' gün burada kalır, sonra tamamen silinir.' + (isCompany() ? ' Ekipte herkes görür ve geri getirebilir.' : '') + '</span>';
    if (items.length) { const b = document.createElement('button'); b.className = 'btn'; b.type = 'button'; b.textContent = 'Boşalt'; b.onclick = emptyTrash; head.appendChild(b); }
    const els = [head];
    if (!items.length) {
      const e = document.createElement('div'); e.className = 'empty'; e.innerHTML = '<b>Çöp kutusu boş.</b><br>Sildiğin notlar burada görünür.';
      els.push(e);
    }
    for (const e of items) {
      const row = document.createElement('div'); row.className = 'titem';
      const txt = document.createElement('div'); txt.className = 'tt';
      txt.textContent = e.text.trim() || (e.images && e.images.length ? `(${e.images.length} resim)` : '(boş)');
      const meta = document.createElement('div'); meta.className = 'tm';
      const left = Math.max(1, Math.ceil((e.at + TRASH_DAYS * 864e5 - Date.now()) / 864e5));
      meta.textContent = [e.tabName || 'Sekme', (e.delBy ? e.delBy + ' sildi · ' : '') + agoDays(e.at), left + ' gün sonra tamamen silinir'].join(' · ');
      const acts = document.createElement('div'); acts.className = 'ta';
      const back = document.createElement('button'); back.className = 'btn primary'; back.type = 'button'; back.textContent = 'Geri getir';
      back.onclick = () => restoreTrash(e);
      const del = document.createElement('button'); del.className = 'icon-btn'; del.type = 'button'; del.innerHTML = Icons.svg('trash');
      del.title = 'Kalıcı olarak sil'; del.setAttribute('aria-label', 'Kalıcı olarak sil');
      del.onclick = () => purgeTrashEntry(e);
      acts.append(back, del);
      row.append(txt, meta, acts);
      els.push(row);
    }
    notesEl.replaceChildren(...els);
  }

  // notun sonuna yeni boş madde ekle, içine yazmaya başla
  function addTaskToNote(note, tab, el) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    const ed = editorOf(el); if (!ed) return;
    focusEl(ed.el).then(() => { ed.focus('end'); ed.addTask(); });
  }
  function addCodeBlock(note, tab, el) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return; }
    const ed = editorOf(el); if (!ed) return;
    if (editing && editing.note === note) { ed.insertCodeBlock(); return; }
    focusEl(ed.el).then(() => { ed.focus(); ed.insertCodeBlock(); });   // en son imlecin olduğu yere
  }


  function addNote(tab, text = '', edit = false, style = null, extra = null) {
    const n = { id: uid(), text, pinned: false, t: Date.now() };
    if (style) patchStyle(n, style);
    if (extra) Object.assign(n, extra);
    tab.notes.push(n); save();
    if (panelOpen && !searching && view === 'notes' && (APP || state.active === tab.id)) {
      renderPanel();
      if (edit) {
        const target = [...notesEl.querySelectorAll('.note')].find(x => x._note === n);
        if (target) editNote(n, tab, target);
      }
    }
    renderTabs();
    return n;
  }

  // ---------- nota özel görünüm: yazı tipi, not rengi, yazı rengi ----------
  let themeCardV = null;   // tema değişince sıfırlanır (her çizimde stil hesaplatmamak için)
  const themeCard = () => themeCardV || (themeCardV = getComputedStyle(body).getPropertyValue('--card').trim());
  const STYLE_KEYS = ['font', 'bg', 'ink'];
  const styleOf = n => ({ font: (n && n.font) || '', bg: (n && n.bg) || '', ink: (n && n.ink) || '' });
  const hasStyle = n => !!(n && (n.font || n.bg || n.ink));
  function patchStyle(obj, patch) {
    for (const k of STYLE_KEYS) {
      if (!(k in patch)) continue;
      const v = patch[k] == null || patch[k] === '' ? null : (k === 'font' ? KenarRender.cleanFont(patch[k]) : KenarRender.hex6(patch[k]));
      if (v) obj[k] = v; else delete obj[k];
    }
  }
  function setNoteStyle(note, el, patch) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return false; }
    patchStyle(note, patch);
    save();
    touch(el);
    if (el && el.isConnected) KenarRender.applyNoteVars(el, note, themeCard());
    else refreshNotes();
    return true;
  }

  // Açık olan yazı tipi / renk seçicisinin sahibi (düzenlenen not ya da yazma kutusu).
  // Seçici açıkken yazı kutusu odağı kaybetse de düzenleme bitmez; kapanınca odak geri verilir.
  let stylePop = null;
  function closeStylePop() {
    if (!stylePop) return;
    const sp = stylePop; stylePop = null;
    setTimeout(() => {
      if (stylePop) return;                                   // hemen başka bir seçici açıldı
      const a = document.activeElement;
      if (sp.input && a === sp.input) return;                 // odak zaten yazı kutusunda
      if (!panelOpen) { if (sp.finish) sp.finish(); return; }
      const free = !a || a === body || fontMenu.contains(a) || colorMenu.contains(a);
      if (free && sp.refocus) sp.refocus(); else if (sp.finish) sp.finish();
    }, 0);
  }

  // ---------- bilgisayardaki yazı tipleri ----------
  // Ana süreçteki Windows listesi + Chromium'un kendi listesi (izin varsa) birleştirilir.
  let chromeFontsP = null;
  function loadFonts(gesture, fresh) {
    if (!chromeFontsP && gesture && typeof window.queryLocalFonts === 'function') {
      try { chromeFontsP = window.queryLocalFonts().then(l => l.map(f => f.family)).catch(() => []); } catch { chromeFontsP = null; }
    }
    const fromMain = api.listFonts ? Promise.resolve().then(() => api.listFonts(!!fresh)).catch(() => []) : Promise.resolve([]);
    return Promise.all([fromMain, chromeFontsP || Promise.resolve([])]).then(([a, b]) => {
      const seen = new Map();
      for (const n of [...(a || []), ...(b || [])]) {
        const c = KenarRender.cleanFont(n);
        if (!c || c.startsWith('@')) continue;
        const k = c.toLocaleLowerCase('tr');
        if (!seen.has(k)) seen.set(k, c);
      }
      const list = seen.size ? [...seen.values()] : KenarRender.WINDOWS_FONTS.slice();
      return list.sort((x, y) => x.localeCompare(y, 'tr', { sensitivity: 'base' }));
    });
  }

  // ---------- yazı tipi seçici ----------
  let fontPick = null;
  function openFontPicker(anchor, opts) {
    const reopen = fontMenu.classList.contains('show') && fontPick && fontPick.anchor === anchor;
    hideMenus();
    if (reopen) return;                                        // aynı düğmeye tekrar basınca kapanır
    const fp = fontPick = { ...opts, anchor };
    if (opts.owner) stylePop = { owner: opts.owner, refocus: opts.refocus, finish: opts.finish, input: opts.input };
    fontMenu.innerHTML = `<div class="fp-search">${Icons.svg('search')}<input type="text" placeholder="Yazı tipi ara…" spellcheck="false" aria-label="Yazı tipi ara"></div><div class="fp-list" role="listbox" aria-label="Yazı tipleri"></div>`;
    const input = fontMenu.querySelector('input'), list = fontMenu.querySelector('.fp-list');
    let items = [], sel = -1, system = null;
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.querySelector('.nm').style.fontFamily = KenarRender.fontCss(en.target.dataset.spec);
      io.unobserve(en.target);
    }), { root: list, rootMargin: '160px 0px' }) : null;
    const label = txt => { const d = document.createElement('div'); d.className = 'label'; d.textContent = txt; list.appendChild(d); };
    const note = txt => { const d = document.createElement('div'); d.className = 'fp-empty'; d.textContent = txt; list.appendChild(d); };
    const item = (spec, name, hint) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'item fp-item'; b.dataset.spec = spec;
      b.setAttribute('role', 'option');
      const cur = (opts.current || '') === spec;
      b.innerHTML = '<span class="nm"></span>' + (hint ? '<small></small>' : '') + (cur ? Icons.svg('tick', 'ok') : '');
      b.querySelector('.nm').textContent = name;
      if (hint) b.querySelector('small').textContent = hint;
      if (cur) { b.classList.add('cur'); b.setAttribute('aria-selected', 'true'); }
      if (spec) { if (io) io.observe(b); else b.querySelector('.nm').style.fontFamily = KenarRender.fontCss(spec); }
      b.onmousemove = () => { if (items[sel] !== b) setSel(items.indexOf(b), false); };
      b.onclick = () => pick(spec);
      list.appendChild(b); items.push(b);
    };
    const setSel = (i, scroll = true) => {
      if (items[sel]) items[sel].classList.remove('sel');
      if (!items.length) { sel = -1; return; }
      sel = Math.max(0, Math.min(items.length - 1, i));
      const b = items[sel];
      b.classList.add('sel');
      if (scroll) b.scrollIntoView({ block: 'nearest' });
      if (opts.onPreview) opts.onPreview(b.dataset.spec);
    };
    const build = () => {
      const q = input.value.trim().toLocaleLowerCase('tr');
      const match = n => !q || String(n).toLocaleLowerCase('tr').includes(q);
      if (io) io.disconnect();
      list.innerHTML = ''; items = []; sel = -1;
      if (opts.withDefault && (match('varsayılan') || match(opts.defaultHint || ''))) item('', 'Varsayılan', opts.defaultHint || 'ayarlardaki yazı tipi');
      const presets = opts.presets ? Object.keys(KenarRender.FONTS).filter(k => match(KenarRender.FONTS[k].name)) : [];
      if (presets.length) { label('Hazır'); presets.forEach(k => item(k, KenarRender.FONTS[k].name)); }
      if (system === null) { label('Bu bilgisayardakiler'); note('Yazı tipleri yükleniyor…'); }
      else {
        const sys = system.filter(match);
        label(`Bu bilgisayardakiler (${system.length})`);
        sys.forEach(n => item(n, n));
        if (!sys.length) note(q ? `“${input.value.trim()}” bulunamadı` : 'Liste alınamadı');
      }
      const ci = items.findIndex(b => b.classList.contains('cur'));
      if (!q && ci >= 0) { sel = ci; items[ci].classList.add('sel'); requestAnimationFrame(() => { if (items[ci]) items[ci].scrollIntoView({ block: 'center' }); }); }
      else if (q && items.length) { sel = 0; items[0].classList.add('sel'); }
    };
    const pick = spec => { fontPick = null; hideMenus(); opts.onPick(spec); };
    input.addEventListener('input', build);
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel(sel + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(sel - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); const b = items[sel] || items[0]; if (b) pick(b.dataset.spec); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideMenus(); }
    });
    list.addEventListener('mouseleave', () => { if (opts.onPreview) opts.onPreview(null); });
    build();
    const r = anchor.getBoundingClientRect();
    place(fontMenu, r.left, r.bottom + 6);
    if (fontMenu.getBoundingClientRect().bottom > innerHeight - 8) place(fontMenu, r.left, r.top - fontMenu.offsetHeight - 6);
    focusEl(input);
    loadFonts(true).then(l => {
      if (fontPick !== fp) return;
      system = l; build();
      // bu açılışta ilk kez: Windows'tan taze liste (yeni kurulan yazı tipleri) gelince güncelle
      loadFonts(false, true).then(l2 => { if (fontPick === fp && l2.join('\n') !== system.join('\n')) { system = l2; build(); } });
    });
  }

  // ---------- renk seçici: not rengi + yazı rengi ----------
  const INKS = ['#1C1B18', '#F6F4F0', '#5B4636', '#1F3A5F', '#7A2E2E', '#1E4D3A', '#4B2E6B'];
  let colorPick = null;
  function openColorPicker(anchor, opts) {
    const reopen = colorMenu.classList.contains('show') && colorPick && colorPick.anchor === anchor;
    hideMenus();
    if (reopen) return;
    colorPick = { ...opts, anchor };
    if (opts.owner) stylePop = { owner: opts.owner, refocus: opts.refocus, finish: opts.finish, input: opts.input };
    const sw = (k, c, title) => `<button type="button" class="sw${c ? '' : ' none'}" data-k="${k}" data-c="${c}" title="${title}" aria-label="${title}"${c ? ` style="background:${c}"` : ''}></button>`;
    const custom = (k, title) => `<label class="sw custom" title="${title}"><input type="color" data-k="${k}" aria-label="${title}"></label>`;
    colorMenu.innerHTML = opts.only === 'bg'
      ? `<div class="label">${esc(opts.label || 'Renk')}</div><div class="sw-row">${sw('bg', '', opts.resetTitle || 'Varsayılan')}${COLORS.map(c => sw('bg', c, c)).join('')}${custom('bg', 'İstediğin renk')}</div>` :
      `<div class="label">Not rengi</div><div class="sw-row">${sw('bg', '', 'Varsayılan (temanın rengi)')}${COLORS.map(c => sw('bg', c, c)).join('')}${custom('bg', 'İstediğin not rengi')}</div>` +
      `<div class="label">Yazı rengi</div><div class="sw-row">${sw('ink', '', 'Otomatik (her zaman okunaklı)')}${INKS.map(c => sw('ink', c, c)).join('')}${custom('ink', 'İstediğin yazı rengi')}</div>`;
    const mark = () => {
      const st = opts.get();
      colorMenu.querySelectorAll('button.sw').forEach(b => b.classList.toggle('sel', (b.dataset.c || '').toUpperCase() === String(st[b.dataset.k] || '').toUpperCase()));
      colorMenu.querySelectorAll('input[type=color]').forEach(inp => {
        const v = String(st[inp.dataset.k] || '').toUpperCase(), lab = inp.parentElement;
        const isCustom = !!v && !colorMenu.querySelector(`button.sw[data-k="${inp.dataset.k}"][data-c="${v}"]`);
        lab.classList.toggle('sel', isCustom);
        lab.style.setProperty('--cur', isCustom ? v : 'transparent');
        inp.value = (/^#[0-9A-F]{6}$/.test(v) ? v : (inp.dataset.k === 'bg' ? '#D9BA7A' : '#1C1B18')).toLowerCase();
      });
    };
    colorMenu.onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); };   // yazı kutusundan odak kaçmasın
    colorMenu.onclick = e => {
      const b = e.target.closest('button.sw'); if (!b) return;
      opts.onChange({ [b.dataset.k]: b.dataset.c || null }); mark();
    };
    colorMenu.querySelectorAll('input[type=color]').forEach(inp => {
      let t;
      inp.addEventListener('mousedown', () => { busy = true; });
      inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { opts.onChange({ [inp.dataset.k]: inp.value }); mark(); }, 60); });
      inp.addEventListener('change', () => { clearTimeout(t); opts.onChange({ [inp.dataset.k]: inp.value }); mark(); busy = false; lastInside = Date.now(); });
      inp.addEventListener('blur', () => { busy = false; });
    });
    mark();
    const r = anchor.getBoundingClientRect();
    place(colorMenu, r.left, r.bottom + 6);
    if (colorMenu.getBoundingClientRect().bottom > innerHeight - 8) place(colorMenu, r.left, r.top - colorMenu.offsetHeight - 6);
  }

  // ikon grubunun (alt kategori) rengi: tek satır renk paleti; "Varsayılan" rengi kaldırır
  function openGroupColor(anchor, iv, g) {
    openColorPicker(anchor, {
      only: 'bg', label: g + ' rengi', resetTitle: 'Varsayılan renk',
      get: () => ({ bg: iv.groupColor(g) }),
      onChange: p => { if ('bg' in p) iv.setGroupColor(g, p.bg); }
    });
  }

  // Bir notun (ya da yazma kutusunun) görünüm hedefi
  function noteStyleTarget(note, el) {
    const ed = () => (editing && editing.note === note ? editing : null);
    return {
      owner: note,
      input: () => { const e = ed(); return e ? e.ed.el : null; },
      refocus: () => { const e = ed(); if (e && e.ed.el.isConnected) e.ed.focus(); },
      finish: () => { const e = ed(); if (e) e.finish(); },
      get: () => styleOf(note),
      set: patch => { setNoteStyle(note, el, patch); const e = ed(); if (e && e.bar) e.bar.refresh(); },
      preview: p => { if (el.isConnected) KenarRender.applyNoteVars(el, p ? { ...note, ...p } : note, themeCard()); }
    };
  }
  function openStyleFont(anchor, target) {
    openFontPicker(anchor, {
      withDefault: true, presets: true, current: target.get().font || '',
      owner: target.owner, refocus: target.refocus, finish: target.finish, input: target.input(),
      onPreview: spec => target.preview(spec === null ? null : { font: spec || undefined }),
      onPick: spec => { target.preview(null); target.set({ font: spec || null }); },
      onCancel: () => target.preview(null)
    });
  }
  function openStyleColor(anchor, target) {
    openColorPicker(anchor, {
      owner: target.owner, refocus: target.refocus, finish: target.finish, input: target.input(),
      get: target.get, onChange: patch => target.set(patch)
    });
  }
  // Yazarken görünen küçük çubuk: [Aa yazı tipi ▾] [● Renk ▾]
  function makeStyleBar(target, extra = {}) {
    const bar = document.createElement('div'); bar.className = 'style-bar';
    bar.innerHTML = `<button type="button" class="sb-btn sb-font" title="Bu notun yazı tipi">${Icons.svg('type')}<span class="nm"></span>${Icons.svg('chev', 'chev')}</button>` +
      `<button type="button" class="sb-btn sb-color" title="Not rengi ve yazı rengi"><i class="dot"></i><span>Renk</span>${Icons.svg('chev', 'chev')}</button>` +
      (extra.onTasks ? `<button type="button" class="sb-btn sb-tasks" title="Satırı yapılacak maddesine çevir · tekrar basınca düz yazı (Ctrl+Shift+L)">${Icons.svg('check')}<span>Madde</span></button>` : '');
    if (extra.onTasks) bar.querySelector('.sb-tasks').onclick = () => extra.onTasks();
    bar.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });   // yazı kutusundan odak kaçmasın
    bar.refresh = () => {
      const st = target.get(), nm = bar.querySelector('.nm'), dot = bar.querySelector('.dot');
      nm.textContent = st.font ? KenarRender.fontLabel(st.font) : 'Varsayılan yazı';
      nm.style.fontFamily = st.font ? KenarRender.fontCss(st.font) : '';
      dot.classList.toggle('none', !st.bg);
      dot.style.background = st.bg || '';
      dot.style.boxShadow = st.ink ? `inset 0 0 0 3px ${st.bg || 'transparent'}, inset 0 0 0 9px ${st.ink}` : '';
    };
    bar.querySelector('.sb-font').onclick = e => openStyleFont(e.currentTarget, target);
    bar.querySelector('.sb-color').onclick = e => openStyleColor(e.currentTarget, target);
    bar.refresh();
    return bar;
  }

  // yazma kutusunun görünümü: yeni not bu yazı tipi ve renkle oluşur
  const composerBox = $('pTools'), composerOwner = { composer: true };
  let composerStyle = {};
  const composerTarget = {
    owner: composerOwner,
    input: () => composer,
    refocus: () => composer.focus(),
    finish: null,
    get: () => styleOf(composerStyle),
    set: patch => { patchStyle(composerStyle, patch); applyComposerStyle(); },
    preview: p => KenarRender.applyNoteVars(composerBox, p ? { ...composerStyle, ...p } : composerStyle, themeCard())
  };
  const composerBar = makeStyleBar(composerTarget);
  composerBar.querySelector('.sb-font').title = 'Yeni notun yazı tipi';
  composerBox.appendChild(composerBar);
  function applyComposerStyle() {
    KenarRender.applyNoteVars(composerBox, composerStyle, themeCard());
    composerBar.refresh(); syncComposerBar();
  }
  function syncComposerBar() {
    composerBox.classList.toggle('active', document.activeElement === composer || !!composer.value || hasStyle(composerStyle)
      || !!(stylePop && stylePop.owner === composerOwner));
  }
  composer.addEventListener('focus', syncComposerBar);
  composer.addEventListener('blur', () => setTimeout(syncComposerBar, 0));
  composer.addEventListener('input', syncComposerBar);
  function takeComposerStyle() { const st = { ...composerStyle }; composerStyle = {}; applyComposerStyle(); return st; }

  // ayarlardaki yazı tipi düğmeleri (not yazısı / yapışkan not)
  function openSettingsFont(anchor, which) {
    const key = which + 'Family';
    openFontPicker(anchor, {
      withDefault: false, presets: true, current: fonts()[key],
      onPreview: spec => { if (which === 'panel') KenarRender.applyFont(document, spec === null ? fonts().panelFamily : spec, fonts().panelSize); },
      onPick: spec => changeFont({ [key]: spec }),
      onCancel: () => KenarRender.applyFont(document, fonts().panelFamily, fonts().panelSize)
    });
  }

  // ---------- yazma kutusu: yaz, Enter → not ----------
  function growComposer() { composer.style.height = 'auto'; composer.style.height = Math.min(160, composer.scrollHeight) + 'px'; }
  composer.addEventListener('input', growComposer);
  composer.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitComposer(); }
    else if (e.key === 'Escape') {
      if (overlayOpen()) { e.stopPropagation(); hideMenus(); }                        // önce açık seçici kapanır
      else if (composer.value) { e.stopPropagation(); composer.value = ''; growComposer(); syncComposerBar(); }
      else composer.blur();                                                              // boşken Esc paneli kapatır
    }
  });
  function submitComposer() {
    const text = composer.value.replace(/\s+$/, '').replace(/^\s*\n/, '');
    if (!text.trim()) return;
    const tab = tabById(state.active); if (!tab) return;
    addNote(tab, text, false, takeComposerStyle());
    composer.value = ''; growComposer(); syncComposerBar();
    notesEl.scrollTop = 0;
  }
  $('newTask').onclick = () => {
    const t = tabById(state.active); if (!t) return;
    const v = composer.value.trim();
    if (v) {
      addNote(t, v.split('\n').map(l => l.trim()).filter(Boolean).map(l => (TASK_RE.test(l) ? l : '[ ] ' + l)).join('\n'), false, takeComposerStyle());
      composer.value = ''; growComposer(); syncComposerBar();
    } else addNote(t, '[ ] ', true, takeComposerStyle());
  };
  $('newImage').onclick = () => { const t = tabById(state.active); if (t) pasteFromClipboard(null, t, null); };

  // panele metin sürükle-bırak
  const dropCol = e => (APP && e.target.closest ? e.target.closest('.acol, .apage') : null);
  const clearDropCols = () => notesEl.querySelectorAll('.acol.file-over, .apage.file-over').forEach(c => c.classList.remove('file-over'));
  notesEl.addEventListener('dragover', e => {
    if (searching || e.dataTransfer.types.includes(TAB_MIME)) return;
    if (APP) { const c = dropCol(e); if (!c || (isCompany() && !companyReady())) return; e.preventDefault(); if (!c.classList.contains('file-over')) { clearDropCols(); c.classList.add('file-over'); } return; }
    e.preventDefault(); notesEl.classList.add('drop');
  });
  notesEl.addEventListener('dragleave', e => { notesEl.classList.remove('drop'); if (APP && !notesEl.contains(e.relatedTarget)) clearDropCols(); });
  notesEl.addEventListener('drop', e => {
    notesEl.classList.remove('drop');
    const col = dropCol(e); clearDropCols();
    if (searching) return;
    if (APP && !col) return;
    const colTab = col ? tabById(col.dataset.tab) : null;
    const files = imageFiles(e.dataTransfer.files);
    if (files.length) {
      e.preventDefault();
      const noteNode = e.target.closest && e.target.closest('.note');
      const tab = noteNode ? noteNode._tab : colTab || tabById(state.active);
      if (tab) addImageFiles(files, noteNode ? noteNode._note : null, tab, noteNode);
      return;
    }
    const tab = colTab || tabById(state.active), text = (e.dataTransfer.getData('text/plain') || '').trim();
    if (tab && text) { e.preventDefault(); if (APP) aAddCard(tab, text, null, false); else addNote(tab, text); }
  });

  // ---------- resimler ----------
  const imageFiles = list => [...(list || [])].filter(f => /^image\/(png|jpe?g|webp|gif|bmp)$/.test(f.type));
  const SIZES = [5, 3, 2, 1];               // satırdaki küçük resim sayısı: küçük → büyük
  const sizeOf = n => (n.size >= 0 && n.size < SIZES.length) ? n.size : 1;

  // ekip notuna resim: önce küçültülüp ekibe gönderilir (çevrimdışıysa bağlanınca); herkes bir kez indirir
  let teamOffline = false;
  const teamImageNote = r => {
    if (!r || r.error) { toast((r && r.error) || 'Resim eklenemedi'); return null; }
    if (!r.uploaded) teamOffline = true;
    return r.name;
  };
  const imageBlocked = note => { if (note && lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); return true; } return false; };
  async function addImageFiles(files, note, tab, el) {
    if (imageBlocked(note)) return;
    busy = true; teamOffline = false;
    try {
      const names = [];
      for (const f of files) {
        const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        const bytes = new Uint8Array(await f.arrayBuffer());
        const n = isCompany() ? teamImageNote(await api.companyImage(bytes, ext)) : await api.saveImage(bytes, ext);
        if (n) names.push(n);
      }
      if (!names.length) { if (!isCompany()) toast('Resim eklenemedi'); return; }
      addImageNames(names, note, tab, el);
    } finally { busy = false; lastInside = Date.now(); }
  }

  function addImageNames(names, note, tab, el) {
    if (!note) {
      note = { id: uid(), text: '', pinned: false, t: Date.now(), images: [] };
      tab.notes.push(note); el = null;
    }
    (note.images = note.images || []).push(...names);
    note.t = Date.now(); saveNow();
    afterRefChange(note, tab, el);
    const msg = names.length === 1 ? 'Resim eklendi' : `${names.length} resim eklendi`;
    if (isCompany() && teamOffline) toast(msg + '; ekibe bağlanınca gönderilecek', null, null, 4000); else toast(msg);
  }

  async function pasteFromClipboard(note, tab, el) {
    if (imageBlocked(note)) return;
    busy = true; teamOffline = false;
    try {
      const r = isCompany() ? await api.companyClipboardImage() : await api.clipboardImage();
      if (!r) { toast('Panoda resim yok — önce bir resim ya da ekran görüntüsü kopyala'); return; }
      const n = isCompany() ? teamImageNote(r) : r;
      if (n) addImageNames([n], note, tab, el);
    } finally { busy = false; lastInside = Date.now(); }
  }

  // Not düzenlenirken bütün paneli yeniden çizmeden sadece resim bölümünü güncelle
  function afterRefChange(note, tab, el) {
    touch(el);
    if (el && el.isConnected) {
      const old = el.querySelector('.refs');
      const nu = hasRefs(note) ? refsEl(note, tab, el) : null;
      if (old && nu) old.replaceWith(nu);
      else if (old) old.remove();
      else if (nu) el.insertBefore(nu, el.querySelector('.note-foot'));
      const b = el.querySelector('.note-body');
      if (b && !editing) b.replaceWith(renderBody(note, tab, el));
    } else if (panelOpen) {
      searching ? renderSearch() : renderPanel();
    }
    renderTabs();
  }

  function refsEl(note, tab, el) {
    const box = document.createElement('div'); box.className = 'refs';
    box.onclick = e => e.stopPropagation();
    const size = sizeOf(note);

    const head = document.createElement('div'); head.className = 'ref-head';
    const lb = document.createElement('span'); lb.innerHTML = Icons.svg('image') + `<span>${note.images.length} resim</span>`;
    const mkBtn = (txt, tip, fn, disabled) => {
      const b = document.createElement('button'); b.innerHTML = Icons.svg(txt === '+' ? 'plus' : 'minus'); b.title = tip; b.disabled = !!disabled;
      b.onmousedown = e => e.preventDefault();
      b.onclick = e => { e.stopPropagation(); fn(); };
      return b;
    };
    const resize = d => { if (imageBlocked(note)) return; note.size = Math.max(0, Math.min(SIZES.length - 1, size + d)); save(); afterRefChange(note, tab, el); };
    head.append(lb,
      mkBtn('−', 'Küçük resimleri küçült', () => resize(-1), size === 0),
      mkBtn('+', 'Küçük resimleri büyüt', () => resize(1), size === SIZES.length - 1));
    box.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'grid' + (SIZES[size] === 1 ? ' single' : '');
    grid.style.gridTemplateColumns = `repeat(${SIZES[size]}, 1fr)`;
    note.images.forEach((name, idx) => {
      const t = document.createElement('div'); t.className = 'thumb';
      t.title = 'Tıkla: büyük aç · Sağ tık: kaldır';
      const img = document.createElement('img');
      img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false; img.src = thumbSrc(name);
      img.dataset.name = name;
      // ekip resmi bu bilgisayara henüz inmediyse "indiriliyor" görünür; inince yenilenir
      img.onerror = () => t.classList.add(isCompany() ? 'pending' : 'broken');
      img.onload = () => t.classList.remove('pending', 'broken');
      t.appendChild(img);
      t.onclick = e => { e.stopPropagation(); api.openRef(imgSrc(name)); if (!window.api) toast('Resim büyük pencerede açılır'); };
      t.oncontextmenu = e => {
        e.preventDefault(); e.stopPropagation();
        if (imageBlocked(note)) return;
        const i = note.images.indexOf(name);
        note.images.splice(i, 1); saveNow(); afterRefChange(note, tab, el);
        toast('Resim kaldırıldı', 'Geri al', () => { note.images.splice(i, 0, name); saveNow(); afterRefChange(note, tab, el); });
      };
      grid.appendChild(t);
    });
    box.appendChild(grid);
    return box;
  }

  // Ctrl+V: panodaki resmi düzenlenen nota, yoksa yeni nota ekle
  document.addEventListener('paste', e => {
    if (!panelOpen || searching || isIcons()) return;   // ikon sayfası kendi yapıştırmasını yapar (iconview.js)
    const files = [...((e.clipboardData && e.clipboardData.items) || [])]
      .filter(i => i.kind === 'file' && /^image\//.test(i.type)).map(i => i.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault();
    if (editing) addImageFiles(files, editing.note, editing.tab, editing.el);
    else { const tab = tabById(state.active); if (tab) addImageFiles(files, null, tab, null); }
  });


  // ---------- arama ----------
  function renderSearch() {
    if (editing) editing.finish();
    const q = searchInput.value.trim().toLocaleLowerCase('tr');
    const els = [];
    const next = new Map(), card = themeCard();
    state.tabs.forEach(tab => sorted(tab.notes).forEach(n => {
      if (n.text.toLocaleLowerCase('tr').includes(q)) els.push(cardFor(n, tab, true, next, card));
    }));
    cardCache = next;
    const hits = els.length;
    const headText = hits ? `${hits} sonuç · ${isCompany() ? 'ekip notlarında' : 'tüm sekmelerde'}` : 'Sonuç bulunamadı.';
    const cur = notesEl.firstElementChild;
    const h = cur && cur.dataset.head === '1' && cur.textContent === headText ? cur : document.createElement('div');
    h.className = hits ? 'results-head' : 'empty'; h.dataset.head = '1'; h.textContent = headText;
    setNoteList([h, ...els]);
  }
  function setSearch(q) {
    searching = !!String(q).trim();
    applyClasses(); renderTabs();
    searching ? renderSearch() : renderPanel();
  }
  searchInput.addEventListener('input', () => setSearch(searchInput.value));
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (overlayOpen()) { e.stopPropagation(); hideMenus(); } else if (searchInput.value) { e.stopPropagation(); searchInput.value = ''; setSearch(''); } else searchInput.blur(); }
  });
  $('searchClear').onclick = e => { e.preventDefault(); searchInput.value = ''; setSearch(''); searchInput.focus(); };
  function openSearch() {
    if (APP) { focusAppSearch(); return; }
    view = 'notes';
    if (!panelOpen) openPanel(); else { renderPanel(); refreshLayout(); }
    setTimeout(() => focusEl(searchInput).then(() => searchInput.select()), 30);
  }

  // ---------- başlık ----------
  $('pTitle').oninput = e => { fitTitle(); const t = tabById(state.active); if (!t || searching) return; t.name = e.target.value || 'Sekme'; save(); renderTabs(); };
  $('pTitle').onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.blur(); } };
  $('pClose').onclick = closePanel;
  $('setClose').onclick = () => (APP ? closeSettings() : closePanel());
  function setPinned(v) {
    pinned = !!v; settings.panelPinned = pinned;
    api.setSetting('panelPinned', pinned);
    $('pPin').classList.toggle('on', pinned);
    toast(pinned ? 'Panel açık kalacak (✕ ya da Esc ile kapanır)' : 'Panel fare çekilince kapanacak');
  }
  $('pPin').onclick = () => setPinned(!pinned);
  $('pMenu').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); openTabMenu(state.active, r.right - 222, r.bottom + 6); };
  // pano: sekmenin notları Yapılacak / Yapılıyor / Bitti sütunlarında, ayrı pencerede
  function openBoard(tabId) {
    if (!tabById(tabId)) return;
    saveNow();
    api.openBoard(space, tabId);
    if (!window.api) toast('Pano ayrı pencerede açılır');
  }
  $('pBoard').onclick = () => openBoard(state.active);

  // ---------- menüler ----------
  function place(menu, x, y) {
    menu.classList.add('show'); setIgnore(false);
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = clamp(x, 6, Math.max(6, innerWidth - w - 6)) + 'px';
    menu.style.top = clamp(y, 6, Math.max(6, innerHeight - h - 6)) + 'px';
  }
  function hideMenus() {
    MENUS.forEach(m => m.classList.remove('show'));
    document.querySelectorAll('.note-actions.keep').forEach(a => a.classList.remove('keep'));
    if (fontPick) { const fp = fontPick; fontPick = null; if (fp.onCancel) fp.onCancel(); }
    colorPick = null;
    closeStylePop();
  }

  function openTabMenu(id, x, y) {
    hideMenus(); menuTabId = id;
    const tab = tabById(id); if (!tab) return;
    const row = $('colorRow'); row.innerHTML = '';
    const apply = c => { tab.color = c; save(); renderTabs(); if (panelOpen && !searching && (APP || state.active === tab.id)) renderPanel(); };
    COLORS.forEach(c => {
      const s = document.createElement('span'); s.style.background = c; s.title = c;
      if (c.toLowerCase() === tone(tab.color).toLowerCase()) s.className = 'sel';
      s.onclick = () => { apply(c); hideMenus(); };
      row.appendChild(s);
    });
    // özel renk: istediğin rengi seç
    const custom = document.createElement('label');
    custom.className = 'custom' + (COLORS.some(c => c.toLowerCase() === tone(tab.color).toLowerCase()) ? '' : ' sel');
    custom.title = 'Özel renk seç';
    if (!custom.classList.contains('sel')) custom.style.setProperty('--cur', 'transparent'); else custom.style.setProperty('--cur', tone(tab.color));
    const inp = document.createElement('input'); inp.type = 'color';
    inp.value = /^#[0-9a-f]{6}$/i.test(tone(tab.color)) ? tone(tab.color) : COLORS[0];
    let liveT;
    inp.addEventListener('mousedown', () => { busy = true; });
    inp.addEventListener('input', () => { clearTimeout(liveT); liveT = setTimeout(() => apply(inp.value), 60); });
    inp.addEventListener('change', () => { clearTimeout(liveT); apply(inp.value); busy = false; hideMenus(); });
    inp.addEventListener('blur', () => { busy = false; });
    custom.appendChild(inp);
    row.appendChild(custom);
    place(tabMenu, x, y);
  }
  tabMenu.addEventListener('click', e => {
    const act = e.target.closest('[data-act]') && e.target.closest('[data-act]').dataset.act; if (!act) return;
    const tab = tabById(menuTabId); hideMenus(); if (!tab) return;
    if (act === 'board') { openBoard(tab.id); return; }
    if (act === 'rename') askName('Sekmeyi yeniden adlandır', tab.name, v => { tab.name = v; save(); renderTabs(); if (panelOpen) renderPanel(); });
    if (act === 'delete') {
      // boş sekme sorusuz silinir (geri alınabilir); dolu sekmede önce sorulur
      if (!tab.notes.length) deleteTab(tab);
      else confirmBox(`“${tab.name}” sekmesi ve içindeki ${tab.notes.length} not silinsin mi?${isCompany() ? ' Ekip sekmesi olduğu için herkesten silinir.' : ''}`, () => deleteTab(tab), { ok: 'Sil' });
    }
  });
  function deleteTab(tab) {
    const idx = state.tabs.indexOf(tab), wasActive = state.active === tab.id;
    state.tabs = state.tabs.filter(t => t !== tab);
    const trashed = tab.notes.filter(hasContent);
    addToTrash(trashed, tab);   // sekmedeki notlar da çöp kutusuna
    if (wasActive) state.active = state.tabs[0] ? state.tabs[0].id : null;
    save(); renderTabs();
    if (panelOpen && view === 'notes') renderPanel();
    toast(`“${tab.name}” silindi`, 'Geri al', () => {
      const ids = new Set(trashed.map(n => n.id));
      state.trash = (state.trash || []).filter(e => !ids.has(e.id));
      state.tabs.splice(Math.min(idx, state.tabs.length), 0, tab);
      if (wasActive) state.active = tab.id;
      save(); renderTabs();
      if (panelOpen && view === 'notes') renderPanel();
    }, 8000);
  }


  // ---------- "diğer" menüsü ----------
  function quitConfirm() {
    confirmBox('Notların kayıtlı. Tekrar açmak için Başlat menüsündeki ya da masaüstündeki NomadApp kısayolunu kullan.',
      () => api.action('quit'), { title: 'NomadApp kapatılsın mı?', ok: 'Kapat' });
  }
  $('moreBtn').onclick = e => {
    if (moreMenu.classList.contains('show')) { hideMenus(); return; }
    hideMenus(); moreMenu.innerHTML = '';
    const item = (icon, label, fn, cls = '') => {
      const b = document.createElement('button'); b.className = 'item' + (cls ? ' ' + cls : '');
      b.innerHTML = Icons.svg(icon); b.append(label);
      b.onclick = () => { hideMenus(); fn(); };
      moreMenu.appendChild(b);
    };
    const u = settings.update || {};
    if (u.state === 'ready') item('download', `Yeni sürümü kur (${u.version})`, () => api.installUpdate(), 'accent');
    item('search', 'Notlarda ara', openSearch);
    item('sliders', 'Ayarlar', () => openSettings());
    item(APP ? 'edgeR' : 'board', APP ? 'Kenar çubuğuna geç (eski görünüm)' : 'Uygulama penceresine geç', switchView);
    { const kb = document.createElement('span'); kb.className = 'kb'; kb.textContent = VIEW_KEY; moreMenu.lastChild.appendChild(kb); }
    item('monitor', 'Ekran numaralarını göster', () => api.action('identify'));
    item('folder', 'Veri klasörünü aç', () => api.action('openDataDir'));
    const sep = document.createElement('div'); sep.className = 'sep'; moreMenu.appendChild(sep);
    item('power', 'NomadApp’ı kapat', quitConfirm, 'danger');
    const r = e.currentTarget.getBoundingClientRect();
    place(moreMenu, r.left, r.top);
    place(moreMenu, r.left, r.top - moreMenu.offsetHeight - 6);
  };

  // ---------- uygulama penceresi ↔ kenar çubuğu (eski görünüm): Ctrl+Shift+G, ⋯ menüsü, sol alttaki düğme ----------
  const VIEW_KEY = 'Ctrl+Shift+G';
  function switchView() {
    if (editing) editing.finish();
    saveNow();
    const to = !APP;
    try { localStorage.setItem('sidenote-switched', to ? 'app' : 'rail'); } catch {}   // yeni görünüm açılınca nasıl dönüleceğini söylesin
    toast(to ? 'Uygulama penceresi açılıyor…' : 'Kenar çubuğuna geçiliyor…', null, null, 3000);
    api.setSetting('appMode', to);
    if (!window.api) { settings.appMode = to; window.__appMode = to; }
  }
  function switchedHint() {
    let v = null; try { v = localStorage.getItem('sidenote-switched'); localStorage.removeItem('sidenote-switched'); } catch {}
    if (APP && v === 'app') toast(`Uygulama penceresi · eski görünüme (kenar çubuğu) dönmek için ${VIEW_KEY}`, null, null, 6000);
    else if (!APP && !BOARD && v === 'rail') toast(`Kenar çubuğu · uygulama penceresine dönmek için ${VIEW_KEY} ya da ⋯ menüsü`, null, null, 6000);
  }
  if (!BOARD) $('railBtn').onclick = () => switchView();

  // ---------- oyun modu ----------
  function setGameMode(on) {
    settings.gameMode = !!on;
    api.setSetting('gameMode', settings.gameMode);
    applyGameBtn(); applyBehindBtn();
    if (view === 'settings') renderSettings();
    toast(on ? 'Oyun modu açık: panel, fare rayda 1,5 sn bekleyince açılır' : 'Oyun modu kapalı', null, null, 3500);
  }
  function applyGameBtn() {
    const b = $('gameBtn');
    b.classList.toggle('on', gameMode());
    b.setAttribute('aria-pressed', String(gameMode()));
    b.title = gameMode() ? 'Oyun modunu kapat' : 'Oyun modu: panel ancak fare rayda 1,5 sn bekleyince açılsın, kazara açılmasın';
    body.classList.toggle('game-mode', gameMode());
  }
  $('gameBtn').onclick = () => setGameMode(!gameMode());

  // ---------- arkada kalabilir (her zaman üstte değil) ----------
  function setStayBehind(on) {
    settings.stayBehind = !!on;
    api.setSetting('stayBehind', settings.stayBehind);
    applyBehindBtn();
    if (view === 'settings') renderSettings();
    toast(on ? 'Arkada kalabilir: başka pencereye tıklayınca NomadApp arkada kalır; kısayol ya da tepsi simgesi öne getirir' : 'Her zaman üstte', null, null, 4000);
  }
  function applyBehindBtn() {
    const b = $('behindBtn'), on = !!settings.stayBehind;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Arkada kalabilir açık · tıkla: her zaman üstte olsun' : 'Arkada kalabilir: NomadApp her zaman üstte durmasın, diğer pencerelerin arkasında kalabilsin';
  }
  $('behindBtn').onclick = () => setStayBehind(!settings.stayBehind);

  $('addTab').onclick = () => {
    if (isCompany() && !companyReady()) { openPanel(); return; }
    addTabDialog();
  };
  const addTabDialog = () => askName(isCompany() ? 'Yeni ekip sekmesi' : 'Yeni sekme', '', v => {
    const used = state.tabs.map(t => tone(t.color));
    const color = COLORS.find(c => !used.includes(c)) || COLORS[state.tabs.length % COLORS.length];
    const t = { id: uid(), name: v, color, notes: [] };
    state.tabs.push(t); state.active = t.id; searching = false; save(); openPanel();
  });


  // ---------- ayarlar (panelin içinde) ----------
  const SECTIONS = [['look', 'Görünüm', 'sliders'], ['behavior', 'Davranış', 'game'], ['notify', 'Bildirimler', 'bell'], ['team', 'Ekip', 'users'], ['claude', 'Claude', 'code'], ['about', 'Hakkında', 'info']];
  function openSettings(sec) {
    if (sec) section = sec;
    view = 'settings'; searching = false; searchInput.value = ''; hideMenus();
    if (!panelOpen) openPanel(); else { renderPanel(); renderTabs(); refreshLayout(); }
  }
  function closeSettings() { view = 'notes'; renderPanel(); renderTabs(); refreshLayout(); }
  $('settingsBtn').onclick = () => (panelOpen && view === 'settings' ? closeSettings() : openSettings());
  $('backBtn').onclick = closeSettings;

  const theme = () => (['night', 'light', 'system', 'custom'].includes(settings.theme) ? settings.theme : (settings.theme === 'paper' ? 'light' : 'night'));
  const darkMq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  const CT_DEFAULT = KenarRender.THEME_PRESETS['Grafit'];
  const customTheme = () => ({ ...CT_DEFAULT, ...(settings.customTheme || {}) });
  let themeInline = [], themeSig = '';
  function applyTheme() {
    applyStatusColors();
    const sig = theme() + JSON.stringify(theme() === 'custom' ? customTheme() : '') + (darkMq && darkMq.matches);
    if (sig === themeSig) return;
    themeSig = sig; themeCardV = null;
    themeInline.forEach(k => body.style.removeProperty(k)); themeInline = [];
    if (theme() === 'custom') {
      // özel tema: seçilen 4 renkten bütün renkler (yazılar okunaklı kalacak şekilde) türetilir
      const { vars, dark } = KenarRender.themeVars(customTheme());
      body.classList.toggle('theme-light', !dark); body.classList.toggle('theme-night', dark);
      body.classList.add('theme-custom');
      for (const [k, v] of Object.entries(vars)) { body.style.setProperty(k, v); themeInline.push(k); }
    } else {
      body.classList.remove('theme-custom');
      const t = theme() === 'system' ? (darkMq && !darkMq.matches ? 'light' : 'night') : theme();
      body.classList.toggle('theme-light', t === 'light');
      body.classList.toggle('theme-night', t === 'night');
    }
    // yalnız yazı rengi seçilmiş notlar temanın kart rengine göre ayarlanır
    if (hasStyle(composerStyle)) KenarRender.applyNoteVars(composerBox, composerStyle, themeCard());
    if (BOARD || APP) boardChrome();
    if (panelOpen && view === 'notes' && !editing) refreshNotes();
  }
  if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', () => { if (theme() === 'system') applyTheme(); });
  // durum renkleri: seçilmişse body'ye yazılır (yoksa temanın renkleri: gri, vurgu / ekip rengi, yeşil)
  const ST_KEYS = ['todo', 'doing', 'done'];
  let stSig = '';
  function applyStatusColors() {
    const sc = settings.statusColors || {}, sig = JSON.stringify(sc);
    if (sig === stSig) return; stSig = sig;
    for (const k of ST_KEYS) { if (sc[k]) body.style.setProperty('--st-' + k, sc[k]); else body.style.removeProperty('--st-' + k); }
  }
  // herhangi bir CSS rengi → #rrggbb (renk seçici için)
  function toHex(c) {
    c = String(c || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
    const t = document.createElement('i'); t.style.color = c; t.style.display = 'none'; body.appendChild(t);
    const m = getComputedStyle(t).color.match(/[\d.]+/g); t.remove();
    return m && m.length >= 3 ? '#' + m.slice(0, 3).map(v => Math.round(+v).toString(16).padStart(2, '0')).join('') : '#888888';
  }
  const stColor = k => toHex(getComputedStyle(body).getPropertyValue('--st-' + k));
  const fonts = () => ({ ...KenarRender.FONT_DEFAULTS, ...(settings.fonts || {}) });
  const pretty = k => (k || '').replace('Control', 'Ctrl').split('+').join(' + ');

  function renderSettings() {
    const list = $('secList'); list.innerHTML = '';
    SECTIONS.forEach(([k, name, ic]) => {
      const b = document.createElement('button'); b.className = 'side-row' + (k === section ? ' on' : '');
      b.innerHTML = Icons.svg(ic) + '<span class="name"></span>';
      b.querySelector('.name').textContent = name;
      b.onclick = () => { section = k; renderSettings(); };
      list.appendChild(b);
    });
    const sec = SECTIONS.find(s => s[0] === section) || SECTIONS[0];
    $('setTitle').textContent = sec[1];
    $('setBody').innerHTML = ({ look: setLook, behavior: setBehavior, notify: setNotify, team: setTeam, claude: setClaude, about: setAbout })[sec[0]]();
    $('setBody').querySelectorAll('[data-fontpick] .nm').forEach(n => { n.style.fontFamily = KenarRender.fontCss(fonts()[n.parentElement.dataset.fontpick + 'Family']); });
  }

  const yes = v => (v ? 'true' : 'false');
  const toggleHtml = (key, title, desc, on) =>
    `<button class="toggle" role="switch" aria-checked="${yes(on)}" data-toggle="${key}"><span class="tx"><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</span><span class="switch"></span></button>`;
  function stepperHtml(which) {
    const size = fonts()[which + 'Size'];
    return `<div class="stepper"><button data-step="${which}:-1" aria-label="Küçült">A−</button><span class="val">${String(size).replace('.', ',')} px</span><button data-step="${which}:1" aria-label="Büyüt">A+</button></div>`;
  }
  function fontOptions(which) {
    const f = fonts()[which + 'Family'];
    return Object.entries(KenarRender.FONTS).map(([k, v]) => `<option value="${k}"${k === f ? ' selected' : ''}>${esc(v.name)}</option>`).join('');
  }
  function customThemeHtml() {
    const ct = customTheme();
    const row = (k, label) => `<div class="set-row"><span>${label}</span><label class="ct-sw" style="background:${ct[k]}" title="${label}: değiştirmek için tıkla"><input type="color" data-ct="${k}" value="${ct[k].toLowerCase()}" aria-label="${label}"></label></div>`;
    const presets = Object.entries(KenarRender.THEME_PRESETS).map(([n, p]) =>
      `<button class="ct-preset" data-ctpreset="${esc(n)}" aria-pressed="${yes(['bg', 'side', 'card', 'accent'].every(k => p[k] === ct[k]))}"><span class="pv"><i style="background:${p.bg}"></i><i style="background:${p.card}"></i><i style="background:${p.accent}"></i></span>${esc(n)}</button>`).join('');
    const low = KenarRender.themeVars(ct).minContrast < 4.5;
    return `<section class="set-sec"><h2>ÖZEL TEMA</h2>
        ${row('bg', 'Arka plan')}${row('side', 'Kenar sütunu')}${row('card', 'Not kartı')}${row('accent', 'Vurgu rengi')}
        <p class="hint ct-warn"${low ? '' : ' hidden'}>Bu renklerde yazılar zor okunabilir. Arka planı, kenar sütununu ve not kartını birbirine daha yakın (hepsi koyu ya da hepsi açık) seçmeyi dene.</p>
        <div class="ct-presets">${presets}</div>
        <p class="hint">Yazı renkleri seçtiğin renklere göre kendiliğinden ayarlanır.</p></section>`;
  }
  function statusColorsHtml() {
    const custom = !!(settings.statusColors && Object.keys(settings.statusColors).length);
    const row = k => { const c = stColor(k); return `<div class="set-row"><span class="st-lbl"><i class="stdot" style="background:${c}"></i>${ST_LABEL[k]}</span><label class="ct-sw" style="background:${c}" title="${ST_LABEL[k]}: değiştirmek için tıkla"><input type="color" data-stc="${k}" value="${c}" aria-label="${ST_LABEL[k]} rengi"></label></div>`; };
    return `<section class="set-sec"><h2>DURUM RENKLERİ</h2>
        ${row('todo')}${row('doing')}${row('done')}
        <p class="hint">Durum panosunda, sütun sayfasındaki bölümlerde ve kartlardaki “Yapılıyor” etiketinde kullanılır. Yalnız bu bilgisayarda.</p>
        ${custom ? '<button class="btn" data-streset="1">Varsayılan renklere dön</button>' : ''}</section>`;
  }
  function setLook() {
    const s = settings;
    const ct = customTheme();
    const tiles = [['night', 'Gece', ['#1E222B', '#2C323E', '#2C323E']], ['light', 'Açık', ['#EFEAE1', '#FFFFFF', '#FFFFFF']], ['system', 'Sistem', null],
      ['custom', 'Özel', [ct.bg, ct.side, ct.card, ct.accent]]].map(([k, n, c]) =>
      `<button class="tile" data-theme="${k}" aria-pressed="${yes(theme() === k)}">` +
      (c ? `<span class="pv" style="background:${c[0]}"><i style="background:${c[1]}"></i><i style="background:${c[2]}${c[3] ? `;box-shadow:inset 0 -5px 0 ${c[3]}` : ''}"></i></span>`
         : '<span class="pv split"><i style="background:#1E222B"></i><i style="background:#EFEAE1"></i></span>') +
      `<span>${n}</span></button>`).join('');
    const fontBtn = (which, label) => `<button class="select fontpick" data-fontpick="${which}" aria-label="${label}"><span class="nm">${esc(KenarRender.fontLabel(fonts()[which + 'Family']))}</span>${Icons.svg('chev', 'chev')}</button>`;
    const disp = (s.displays || []).map(d =>
      `<button data-display="${d.id}" aria-pressed="${yes(d.current)}" title="${d.w}×${d.h}${d.primary ? ' (birincil)' : ''}">${d.index}</button>`).join('');
    const edge = (k, label, ic) => `<button data-edge="${k}" aria-pressed="${yes(s.mode === k)}">${Icons.svg(ic)}${label}</button>`;
    return `<section class="set-sec"><h2>TEMA</h2><div class="tiles">${tiles}</div></section>
      ${theme() === 'custom' ? customThemeHtml() : ''}
      ${statusColorsHtml()}
      <section class="set-sec"><h2>NOT YAZISI</h2>
        <div class="set-row"><span>Yazı tipi</span>${fontBtn('panel', 'Not yazı tipi')}</div>
        <div class="set-row"><span>Boyut</span>${stepperHtml('panel')}</div>
        <p class="hint">Listede bilgisayarındaki bütün yazı tipleri var. Tek bir notun yazı tipini ve rengini, notu yazarken altında çıkan çubuktan değiştirebilirsin.</p></section>
      <section class="set-sec"><h2>YAPIŞKAN NOT</h2>
        <div class="set-row"><span>Yazı tipi</span>${fontBtn('sticky', 'Yapışkan not yazı tipi')}</div>
        <div class="set-row"><span>Boyut</span>${stepperHtml('sticky')}</div></section>
      ${APP ? `<section class="set-sec"><h2>PENCERE</h2>
        <div class="set-row"><span>Sütun genişliği</span><div class="chips">${Object.entries(COLW).map(([k, v]) => `<button data-colw="${k}" aria-pressed="${yes(colW() === k)}">${v}</button>`).join('')}</div></div>
        ${toggleHtml('appMode', 'Kenar çubuğu olarak kullan (eski görünüm)', 'NomadApp ekranın kenarında ince bir ray olarak durur; fare üzerine gelince panel açılır. Bu pencere kapanır. Kısayol: Ctrl+Shift+G (geri dönmek için de).', false)}
        <p class="hint">Pencereyi istediğin ekrana taşıyıp boyutlandırabilirsin; yeri ve boyutu hatırlanır. Kapatınca NomadApp tepside çalışmaya devam eder.</p></section>`
      : `<section class="set-sec"><h2>KONUM</h2>
        <div class="seg3">${edge('left', 'Sol', 'edgeL')}${edge('right', 'Sağ', 'edgeR')}${edge('top', 'Üst', 'edgeT')}</div>
        ${disp ? `<div class="set-row"><span>Ekran</span><div class="chips">${disp}</div></div>` : ''}
        <button class="link-btn" data-act="identify">Ekran numaralarını göster</button>
        <p class="hint">Rayı üstündeki tutamaçtan sürükleyerek de taşıyabilirsin; kenara yakın bırakınca yapışır.${s.mode === 'float' ? ' Şu an <b>serbest</b> konumda.' : ''}</p>
        ${toggleHtml('appMode', 'Uygulama penceresi olarak kullan', 'NomadApp normal bir pencere olur: solda menü, sağda her sekmenin bir sütun olduğu pano. Kısayol: Ctrl+Shift+G.', false)}</section>`}`;
  }
  // bildirimler: ekip ve ikon ayrı ayrı (main.js ile aynı varsayılanlar); hatırlatıcılar her zaman gelir
  const NOTIFY_DEF = { team: true, mention: true, sticky: true, icons: true, iconSteps: true, iconRevise: true, iconChat: true, iconFiles: true, silent: false, gameMute: false, snoozeUntil: 0 };
  const notifyPrefs = () => ({ ...NOTIFY_DEF, ...(settings.notify || {}) });
  const morningAt = (h = 9) => { const d = new Date(); if (d.getHours() >= h) d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d.getTime(); };
  function snoozeEnd(t) {
    const d = new Date(t), hm = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const day = x => new Date(x).toDateString();
    return day(t) === day(Date.now()) ? hm : day(t) === day(Date.now() + 864e5) ? 'yarın ' + hm : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }) + ' ' + hm;
  }
  function setNotify() {
    const p = notifyPrefs();
    // alt seçenek: ana anahtar kapalıyken soluk ve kapalı görünür (ayarı saklanır)
    const tg = (k, title, desc, master) => {
      const off = !!master && !p[master];
      return `<button class="toggle${master ? ' sub' : ''}" role="switch" aria-checked="${yes(p[k] && !off)}" data-toggle="n.${k}"${off ? ' disabled' : ''}><span class="tx"><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</span><span class="switch"></span></button>`;
    };
    const sn = p.snoozeUntil > Date.now();
    return `<section class="set-sec"><h2>EKİP</h2>
        ${tg('team', 'Ekip bildirimleri', 'Ekip notlarında seni ilgilendiren bir şey olunca Windows bildirimi gelir.')}
        ${tg('mention', '@bahsetmeler', 'Biri bir kartta senden bahsedince.', 'team')}
        ${tg('sticky', 'Sana gönderilen notlar', 'Biri bir notu ekranına gönderince not ekranda açılır, bildirim gelir. Kapalıyken not açılmaz.', 'team')}</section>
      <section class="set-sec"><h2>İKONLAR</h2>
        ${tg('icons', 'İkon bildirimleri', 'Başkaları ikonlarda bir şey yapınca Windows bildirimi gelir. Kapalıyken de hepsi İkonlar › Bildirimler’de görünür.')}
        ${tg('iconSteps', 'Adımlar', 'Referans iletildi, Başlandı, Çizildi, Boyandı, Oyuna eklendi', 'icons')}
        ${tg('iconRevise', 'Revize istekleri', '', 'icons')}
        ${tg('iconChat', 'Yazışma mesajları', '', 'icons')}
        ${tg('iconFiles', 'Yeni final dosyalar', '', 'icons')}</section>
      <section class="set-sec"><h2>SUSTUR</h2>
        <div class="set-row snooze"><span>${sn ? `<b>Susturuldu</b> · bitiş ${esc(snoozeEnd(p.snoozeUntil))}` : 'Bir süre ekip ve ikon bildirimi gelmesin'}</span><div class="chips">${sn
          ? '<button data-snooze="off">Şimdi aç</button>'
          : '<button data-snooze="1h">1 saat</button><button data-snooze="morning">Sabaha kadar</button>'}</div></div>
        ${APP ? '' : tg('gameMute', 'Oyun modunda sustur', 'Oyun modu açıkken ekip ve ikon bildirimi gelmez.')}
        ${tg('silent', 'Sessiz bildirim', 'Bildirimler ses çıkarmadan gelir.')}
        <p class="hint">Hatırlatıcılar her zaman gelir; susturmak onları etkilemez. Tepsideki simgeye sağ tıklayıp <b>Bildirimler</b>’den de açıp kapatabilir, susturabilirsin.</p></section>`;
  }
  function setBehavior() {
    const s = settings;
    if (APP) return `<section class="set-sec"><h2>AÇILIŞ</h2>
        ${toggleHtml('openAtLogin', 'Windows açılışında başlat', '', s.openAtLogin)}
        <p class="hint">Pencereyi kapatınca NomadApp tepside çalışmaya devam eder: hatırlatıcılar, ekip bildirimleri ve yapışkan notlar sürer. Tamamen kapatmak için tepsideki simgeye sağ tıkla › Çıkış.</p></section>
      <section class="set-sec"><h2>KISAYOLLAR</h2><div class="keys">
        <kbd class="k">${esc(pretty(s.hotkeyToggle))}</kbd><span>NomadApp’ı öne getir / gizle</span>
        <kbd class="k">${esc(pretty(s.hotkeyQuick))}</kbd><span>Hızlı not penceresi</span>
        <kbd class="k">Ctrl + K</kbd><span>Kartlarda ara</span>
        <kbd class="k">Ctrl + N</kbd><span>Yeni kart (son kullandığın sütuna)</span>
        <kbd class="k">Ctrl + V</kbd><span>Resmi yapıştır (yazdığın karta ya da son sütuna)</span>
        <kbd class="k">Ctrl + Shift + G</kbd><span>Kenar çubuğuna geç (eski görünüm)</span></div>
        <p class="hint">Kartta <b>[ ]</b> ile yapılacak maddesi, <b>\`\`\`</b> ile kod bloğu başlatabilirsin. Sütunu başlığından tutup sürükleyerek yerini değiştirebilirsin.</p></section>`;
    return `<section class="set-sec"><h2>AÇILIŞ</h2>
        ${toggleHtml('gameMode', 'Oyun modu', 'Panel, fare rayın üzerinde 1,5 sn bekleyince açılır; o zamana kadar tıklamalar alttaki oyuna geçer.', s.gameMode)}
        ${toggleHtml('stayBehind', 'Arkada kalabilir', 'NomadApp ve yapışkan notlar her zaman üstte durmaz; başka pencereye tıklayınca arkada kalır. Kısayol ya da tepsi simgesi öne getirir.', s.stayBehind)}
        ${toggleHtml('panelPinned', 'Paneli açık tut', 'Açıkken panel fare çekilince kapanmaz; ✕ ya da Esc ile kapanır.', pinned)}
        ${toggleHtml('openAtLogin', 'Windows açılışında başlat', '', s.openAtLogin)}</section>
      <section class="set-sec"><h2>KISAYOLLAR</h2><div class="keys">
        <kbd class="k">${esc(pretty(s.hotkeyToggle))}</kbd><span>Paneli aç / kapat</span>
        <kbd class="k">${esc(pretty(s.hotkeyQuick))}</kbd><span>Hızlı not penceresi</span>
        <kbd class="k">Ctrl + K</kbd><span>Notlarda ara</span>
        <kbd class="k">Enter</kbd><span>Yazdığını not olarak kaydet</span>
        <kbd class="k">Shift + Enter</kbd><span>Yeni satır</span>
        <kbd class="k">Ctrl + V</kbd><span>Resmi nota yapıştır</span>
        <kbd class="k">Ctrl + Shift + G</kbd><span>Uygulama penceresine geç</span></div>
        <p class="hint">Notta <b>[ ]</b> ile yapılacak maddesi, <b>\`\`\`</b> ile kod bloğu başlatabilirsin.</p></section>`;
  }
  function setTeam() {
    const c = company;
    if (!c.configured) {
      return `<section class="set-sec"><h2>EKİP NOTLARI</h2><p class="hint">Ekibinle ortak notlar için bağlan. Ekip kodunu arkadaşından al ya da ekibi kendin kur.</p>
        <div class="btn-row"><button class="btn primary" data-co="open">Ekibe bağlan</button></div></section>`;
    }
    if (!c.user) {
      return `<section class="set-sec"><h2>EKİP NOTLARI</h2><div class="info"><span>${c.keyMode ? 'Ekipten çıkıldı.' : 'Giriş yapılmadı.'}</span></div>
        <div class="btn-row"><button class="btn primary" data-co="open">${c.keyMode ? 'Ekibe katıl' : 'Giriş yap'}</button><button class="btn danger" data-co="disconnect">Bağlantıyı kaldır</button></div></section>`;
    }
    const pend = c.pending ? ` · ${c.pending} değişiklik gönderilmeyi bekliyor` : '';
    const who = c.keyMode ? 'ekip koduyla' : esc(c.user.email) + (c.isOwner ? ' · ekip sahibi' : '');
    return `<section class="set-sec"><h2>BAĞLANTI</h2>
        <div class="info"><b>${esc(c.user.name || c.user.email)}</b><span>${who}</span><span>Durum: ${statusText()}${pend}</span></div>
        <div class="btn-row"><button class="btn" data-co="name">Adımı değiştir</button></div></section>
      <section class="set-sec"><h2>DAVET</h2>
        <p class="hint">${c.keyMode ? 'Davet mesajında indirme bağlantısı, 3 adımlık kurulum ve ekip kodu var. Kodu yalnızca ekibinle paylaş.' : 'Ekip kodunu arkadaşlarına gönder; ekip sahibi onları üye olarak eklemeli.'}</p>
        <div class="btn-row">${c.keyMode ? '<button class="btn primary" data-co="invite">Davet mesajını kopyala</button>' : ''}
          <button class="btn" data-co="code">${c.keyMode ? 'Yalnızca kodu kopyala' : 'Ekip kodunu kopyala'}</button>
          ${c.keyMode ? '' : `<button class="btn" data-co="members">${c.isOwner ? 'Üyeleri yönet' : 'Üyeler'}</button>`}</div></section>
      <section class="set-sec"><h2>ÇIKIŞ</h2><div class="btn-row"><button class="btn" data-co="signOut">${c.keyMode ? 'Ekipten çık' : 'Çıkış yap'}</button><button class="btn danger" data-co="disconnect">Bağlantıyı kaldır</button></div></section>`;
  }
  function setClaude() {
    const on = !!settings.claudeAccess;
    return `<section class="set-sec"><h2>CLAUDE BAĞLANTISI</h2>
        ${toggleHtml('claudeAccess', 'Claude notlarıma erişebilsin', on ? 'Açık: Claude masaüstü uygulaması kişisel notlarını okuyup düzenleyebilir.' : 'Kapalı: Claude notlarına erişemez.', on)}
        <p class="hint">Açıp kapattıktan sonra Claude uygulamasını bir kez kapatıp açman gerekebilir. Ekip notları Claude’a açık değildir.</p></section>`;
  }
  function updateSection() {
    const u = (settings && settings.update) || {};
    if (u.state === 'ready') return `<div class="info"><b>Yeni sürüm ${esc(u.version)} hazır</b><span>Kurmak için NomadApp kendini yeniden başlatır.</span></div><div class="btn-row"><button class="btn primary" data-up="install">Şimdi kur</button></div>`;
    if (u.state === 'downloading') return `<div class="info"><b>Yeni sürüm ${esc(u.version || '')} iniyor… %${u.percent || 0}</b></div>`;
    if (u.state === 'checking') return '<div class="info"><b>Denetleniyor…</b></div>';
    if (u.state === 'unsupported') return `<div class="info"><span>${esc(u.error)}</span></div>`;
    const note = u.state === 'none' ? 'Güncel.' : u.state === 'error' ? 'Son denetim yapılamadı (internet bağlantısı?).' : 'Yeni sürümler kendiliğinden iner.';
    return `<div class="info"><span>${note}</span></div><div class="btn-row"><button class="btn" data-up="check">Güncellemeleri denetle</button></div>`;
  }
  function setAbout() {
    const s = settings;
    return `<section class="set-sec"><h2>SÜRÜM ${esc(s.version || '')}</h2>${updateSection()}</section>
      <section class="set-sec"><h2>VERİLER</h2><div class="info"><b>Notların burada</b><span class="path">${esc(s.dataDir || '')}</span></div>
        <div class="btn-row"><button class="btn" data-act="openDataDir">Klasörü aç</button><button class="btn" data-act="chooseDataDir">Değiştir…</button><button class="btn" data-act="openBackups">Yedekler</button></div></section>
      <section class="set-sec"><h2>KAPAT</h2><p class="hint">${APP ? 'NomadApp tamamen kapanır; hatırlatıcılar ve ekip bildirimleri gelmez. Notların kayıtlı kalır.' : 'NomadApp kapanınca ray ekrandan kalkar; notların kayıtlı kalır.'}</p>
        <div class="btn-row"><button class="btn danger" data-act="quitAsk">NomadApp’ı kapat</button></div></section>`;
  }
  function applyUpdateDot() {
    const ready = !!(settings && settings.update && settings.update.state === 'ready');
    $('settingsBtn').classList.toggle('has-update', ready);
  }
  function changeFont(patch) {
    settings.fonts = { ...fonts(), ...patch };
    KenarRender.applyFont(document, settings.fonts.panelFamily, settings.fonts.panelSize);
    api.setSetting('fonts', patch);
    renderSettings();
  }
  $('setBody').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (d.colw) { setColW(d.colw); t.parentNode.querySelectorAll('[data-colw]').forEach(b => b.setAttribute('aria-pressed', yes(b === t))); return; }
    if (d.up === 'install') { api.installUpdate(); return; }
    if (d.up === 'check') { api.checkUpdates(); toast('Güncellemeler denetleniyor…'); return; }
    if (d.co) { companyAction(d.co); return; }
    if (d.fontpick) { openSettingsFont(t, d.fontpick); return; }
    if (d.ctpreset) {
      const p = KenarRender.THEME_PRESETS[d.ctpreset]; if (!p) return;
      settings.customTheme = { ...p }; api.setSetting('customTheme', settings.customTheme); applyTheme(); renderSettings(); return;
    }
    if (d.theme) {
      if (d.theme === 'custom' && !settings.customTheme) {   // ilk kez: o anki temaya yakın bir başlangıç
        settings.customTheme = { ...(body.classList.contains('theme-light') ? KenarRender.THEME_PRESETS['Kum'] : CT_DEFAULT) };
        api.setSetting('customTheme', settings.customTheme);
      }
      settings.theme = d.theme; applyTheme(); api.setSetting('theme', d.theme); renderSettings(); return;
    }
    if (d.step) {
      const [w, n] = d.step.split(':'), key = w + 'Size';
      changeFont({ [key]: Math.max(10, Math.min(28, fonts()[key] + Number(n))) }); return;
    }
    if (d.display) { api.setSetting('display', Number(d.display)); return; }
    if (d.edge) { api.setSetting('edge', d.edge); settings.mode = d.edge; renderSettings(); return; }
    if (d.snooze) {
      const until = d.snooze === '1h' ? Date.now() + 3600e3 : d.snooze === 'morning' ? morningAt(9) : 0;
      settings.notify = { ...notifyPrefs(), snoozeUntil: until };
      api.setSetting('notify', { snoozeUntil: until }); renderSettings();
      toast(until ? `Bildirimler susturuldu · bitiş ${snoozeEnd(until)}` : 'Bildirimler yeniden açık'); return;
    }
    if (d.toggle) {
      const k = d.toggle;
      if (k.startsWith('n.')) {   // bildirim tercihleri
        const nk = k.slice(2), p = notifyPrefs();
        settings.notify = { ...p, [nk]: !p[nk] }; api.setSetting('notify', { [nk]: !p[nk] }); renderSettings(); return;
      }
      if (k === 'panelPinned') { setPinned(!pinned); renderSettings(); return; }
      if (k === 'gameMode') { setGameMode(!gameMode()); return; }
      if (k === 'stayBehind') { setStayBehind(!settings.stayBehind); return; }
      if (k === 'appMode') {   // pencere kapanır, öteki görünümde yeniden açılır
        t.setAttribute('aria-checked', 'true');
        switchView();
        return;
      }
      settings[k] = !settings[k]; api.setSetting(k, settings[k]); renderSettings(); return;
    }
    if (d.act === 'quitAsk') { quitConfirm(); return; }
    if (d.act) api.action(d.act);
  });
  $('setBody').addEventListener('change', e => {
    const ci = e.target.closest('input[data-ct]');
    if (ci) { busy = false; lastInside = Date.now(); clearTimeout(ctSaveT); api.setSetting('customTheme', settings.customTheme); renderSettings(); return; }
    const s = e.target.closest('select[data-font]'); if (!s) return;
    changeFont({ [s.dataset.font + 'Family']: s.value });
  });
  // özel tema renkleri: seçerken canlı uygula, kısa bir aradan sonra kaydet
  let ctSaveT;
  $('setBody').addEventListener('input', e => {
    const inp = e.target.closest('input[data-ct]'); if (!inp) return;
    settings.customTheme = { ...customTheme(), [inp.dataset.ct]: inp.value.toUpperCase() };
    inp.parentElement.style.background = inp.value;
    applyTheme();
    const w = $('setBody').querySelector('.ct-warn'); if (w) w.hidden = KenarRender.themeVars(customTheme()).minContrast >= 4.5;
    clearTimeout(ctSaveT); ctSaveT = setTimeout(() => api.setSetting('customTheme', settings.customTheme), 300);
  });
  $('setBody').addEventListener('mousedown', e => { if (e.target.closest('input[data-ct], input[data-stc]')) busy = true; });
  let stSaveT;
  $('setBody').addEventListener('input', e => {
    const inp = e.target.closest('input[data-stc]'); if (!inp) return;
    settings.statusColors = { ...(settings.statusColors || {}), [inp.dataset.stc]: inp.value.toUpperCase() };
    inp.parentElement.style.background = inp.value;
    const dot = inp.closest('.set-row').querySelector('.stdot'); if (dot) dot.style.background = inp.value;
    applyStatusColors();
    clearTimeout(stSaveT); stSaveT = setTimeout(() => api.setSetting('statusColors', settings.statusColors), 300);
  });
  $('setBody').addEventListener('change', e => {
    if (!e.target.closest('input[data-stc]')) return;
    busy = false; lastInside = Date.now(); clearTimeout(stSaveT); api.setSetting('statusColors', settings.statusColors); renderSettings();
  });
  $('setBody').addEventListener('click', e => {
    if (!e.target.closest('[data-streset]')) return;
    settings.statusColors = null; applyStatusColors(); api.setSetting('statusColors', null); renderSettings();
  });

  // ---------- şirket / kişisel sayfa ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function statusText() {
    return ({ online: 'bağlı', offline: 'çevrimdışı', connecting: 'bağlanıyor', denied: 'erişim yok',
      signedOut: 'giriş yapılmadı', unconfigured: 'kurulmadı' })[company.status] || company.status;
  }
  function setSpace(sp, silent) {
    if (sp === space) return;
    if (editing) editing.finish();   // düzenlenen not kaydedilsin, kilit bırakılsın
    hideMenus(); closeModal();
    if (isIcons() && curIcons()) curIcons().flush();
    space = sp; state = spaces[sp === 'icons' ? 'company' : sp === 'picons' ? 'personal' : sp]; searching = false; searchInput.value = ''; special = null;
    if (!BOARD) try { localStorage.setItem('sidenote-space', sp); } catch {}
    applySpaceUi(); renderTabs();
    if (panelOpen) renderPanel();
    else if (!silent && sp === 'company' && (!companyReady() || !state.tabs.length)) openPanel();
  }
  function applySpaceUi() {
    const co = isCompany();
    document.querySelectorAll('#spaceSeg [data-space]').forEach(b => b.setAttribute('aria-pressed', yes(b.dataset.space === space)));
    $('coDot').className = 'st-dot' + (!company.configured ? '' : company.status === 'online' ? ' online'
      : (company.status === 'offline' || company.status === 'connecting') ? ' wait' : ' off');
    const pend = company.pending ? ` · ${company.pending} değişiklik gönderilmeyi bekliyor` : '';
    $('spaceSeg').querySelector('[data-space="company"]').title = company.configured ? `Ekip notları (${statusText()}${pend})` : 'Ekip notları: ekibinle ortak notlar';
    body.classList.toggle('space-company', co);
    body.classList.toggle('space-icons', isIcons());
    $('tabsLabel').textContent = isIcons() ? 'GRUPLAR' : 'SEKMELER';
    updateIconDot();
    // raydaki düğme: şu an hangi notlar gösteriliyor (tek kişi = kişisel, iki kişi = ekip)
    const rs = $('railSpace');
    rs.innerHTML = Icons.svg(co ? 'users' : 'user');
    rs.title = co ? 'Ekip notları gösteriliyor · tıkla: kişisel notlara geç' : 'Kişisel notlar gösteriliyor · tıkla: ekip notlarına geç';
    rs.setAttribute('aria-label', rs.title);
    renderOnline();
    updateIconDot();
  }
  $('spaceSeg').addEventListener('click', e => { const b = e.target.closest('[data-space]'); if (b) { setSpace(b.dataset.space); if (b.dataset.space === 'icons' && !panelOpen) openPanel(); } });

  // ---------- İkon sayfası (iconview.js) ----------
  iconView = KenarIconView.create({
    api, $, esc, imgSrc, thumbSrc, toast, Icons, BOARD: BOARD || APP, sideGroups: APP,
    host: $('iconView'), menuEl: $('icMenu'), hideMenus,
    showMenu: (m, anchor) => { const r = anchor.getBoundingClientRect(); place(m, r.right - 250, r.bottom + 4); },
    myUid: () => (company.user && company.user.uid) || '',
    myName: () => (company.user && company.user.name) || '',   // aynı adla bağlı telefonum da "ben"
    isReady: () => companyReady(),
    isActive: () => space === 'icons' && panelOpen && view === 'notes',
    goTeam: () => openSettings('team'),
    confirm: (msg, cb, o) => confirmBox(msg, cb, o),
    show: () => { if (space !== 'icons') setSpace('icons', true); view = 'notes'; if (!panelOpen) openPanel(); else renderPanel(); },
    openBig: () => api.openBoard('icons', 'icons'),
    onChange: () => { updateIconDot(); if (isIcons() || APP) renderTabsIfChanged(); }
  });

  // ---------- İkonlarım: kişisel ikon takibi, veriler kullanıcının Google Drive'ında ----------
  let piconState = { available: false, connected: false, email: '', connecting: false, ready: false, sync: null };
  const piconReady = () => !window.api || piconState.ready;   // tarayıcı önizlemesinde sahte veriyle hep hazır
  const piconApi = window.api ? {
    iconsGet: api.piconsGet, onIcons: api.onPicons, onIconReveal: () => {}, onIconFolder: () => {}, onIconProgress: () => {},
    iconPatch: api.piconPatch, iconGroupColor: api.piconGroupColor, iconCreate: api.piconCreate, iconDelete: api.piconDelete, iconTrashGet: api.piconTrashGet,
    iconRestore: api.piconRestore, iconPurge: api.piconPurge, iconChat: api.piconChat, iconChatDelete: api.piconChatDelete,
    iconChatRestore: api.piconChatRestore, iconUpload: api.piconUpload, iconFileDelete: api.piconFileDelete,
    iconFileRestore: api.piconFileRestore, iconPickUpload: api.piconPickUpload, iconOpenFile: api.piconOpenFile,
    iconFolder: async () => null, iconPickFolder: async () => null, iconOpenFolder: () => {}, iconImport: async () => null,
    companyImage: api.piconImage, openRef: api.openRef, openLink: api.openLink
  } : api;
  const piconSyncText = sy => !sy ? '' : sy.status === 'syncing' ? 'Eşitleniyor…'
    : sy.noScope ? 'Drive izni eksik: çıkış yapıp tekrar gir, bütün izinleri ver'
    : sy.status === 'offline' ? (sy.dirty ? 'Drive’a ulaşılamadı · değişiklikler bekliyor' : 'Drive’a ulaşılamadı')
    : sy.lastSync ? 'Drive ile eşit · ' + fmt(sy.lastSync) : 'Henüz eşitlenmedi';
  function renderPiconGate(host) {
    const st = piconState;
    const e = document.createElement('div'); e.className = 'empty ic-gate pic-gate';
    const btnEl = (label, cls, fn) => { const b = document.createElement('button'); b.className = 'btn' + (cls ? ' ' + cls : ''); b.type = 'button'; b.textContent = label; b.onclick = fn; return b; };
    if (!window.api || !st.available) {
      e.innerHTML = '<b>İkonlarım</b><br>Kişisel ikon takibi: liste, notlar ve dosyalar senin Google Drive’ında durur.<br><br>Google bağlantısı bu sürümde henüz ayarlı değil.';
    } else if (st.connected) {
      e.innerHTML = '<b>Yükleniyor…</b><br>Google Drive’ından ikon listen getiriliyor.';
    } else if (st.connecting) {
      e.innerHTML = '<b>Tarayıcıda Google izin sayfası açıldı.</b><br>Hesabını seçip izin verince buraya kendiliğinden döner.';
      e.append(document.createElement('br'), btnEl('Sayfayı yeniden aç', '', () => googleConnect()));
    } else {
      e.innerHTML = '<b>İkonlarım Google Drive’ında durur.</b><br>İkon listen, notların ve dosyaların kendi Google Drive’ına kaydedilir; bilgisayarında ve telefonunda aynı görünür.'
        + '<br><small>NomadApp yalnızca kendi oluşturduğu dosyaları görebilir, Drive’ının geri kalanına erişemez.</small>';
      e.append(document.createElement('br'), btnEl('Google ile bağlan', 'primary', () => googleConnect()));
    }
    host.replaceChildren(e);
  }
  // ---- Google ile giriş: NomadApp'te kimlik Google hesabı (bilgisayar ve telefon aynı kişi) ----
  function updateLoginGate() {
    let g = document.getElementById('loginGate');
    const need = !!(window.api && piconState.available && !piconState.connected);
    if (!need) { if (g) g.remove(); document.body.classList.remove('login-need'); return; }
    document.body.classList.add('login-need');
    if (!g) { g = document.createElement('div'); g.id = 'loginGate'; document.body.appendChild(g); }
    g.innerHTML = `<div class="lg-in"><img src="logo.png" alt="" width="64" height="74"><h2>NomadApp</h2>
      <p>${piconState.connecting ? 'Tarayıcıda Google izin sayfası açıldı. Hesabını seçip izin verince buraya kendiliğinden döner.'
        : 'Google hesabınla giriş yap. Bilgisayarda ve telefonda aynı hesapla girince aynı kişi olursun; kişisel notların ve İkonlarım Google Drive’ında eşitlenir.'}</p>
      <button class="btn primary" type="button">${piconState.connecting ? 'Sayfayı yeniden aç' : 'Google ile giriş yap'}</button>
      <small>NomadApp Drive’ında yalnızca kendi oluşturduğu dosyaları görebilir.</small></div>`;
    g.querySelector('button').onclick = () => googleConnect();
  }
  async function googleConnect() {
    if (!window.api || !api.googleConnect) return;
    piconState = { ...piconState, connecting: true };
    updateLoginGate();
    if (isPicons()) renderPanel();
    const r = await api.googleConnect().catch(() => null);
    if (r) piconState = { ...piconState, ...r };
    piconState.connecting = false;
    updateLoginGate();
    if (r && r.error) toast(r.error, null, null, 6000);
    else if (r && r.connected) toast('Google hesabınla giriş yapıldı: ' + r.email);
    if (isPicons()) renderPanel();
    renderTabsIfChanged();
  }
  function piconAccountMenu(m, item) {
    const st = piconState;
    const lab = document.createElement('div'); lab.className = 'label'; lab.textContent = 'GOOGLE HESABI'; m.appendChild(lab);
    const info = document.createElement('div'); info.className = 'ic-folder-info'; info.textContent = st.email || '—'; m.appendChild(info);
    const line = document.createElement('div'); line.className = 'ic-folder-info pic-sync'; line.textContent = piconSyncText(st.sync); m.appendChild(line);
    item('history', 'Şimdi eşitle', () => { if (api.piconSyncNow) api.piconSyncNow(); toast('Eşitleniyor…'); });
    item('external', 'Drive’da aç', () => api.openLink && api.openLink('https://drive.google.com/drive/search?q=NomadApp'));
    item('x', 'Google bağlantısını kes', () => confirmBox('Google bağlantısı kesilsin mi? İkonların Drive’ında kalır; tekrar bağlanınca geri gelir.', async () => {
      const r = await api.googleDisconnect().catch(() => null);
      piconState = { ...piconState, ...(r || {}), ready: false };
      updateLoginGate();
      if (isPicons()) renderPanel();
      renderTabsIfChanged();
    }, { title: 'Bağlantıyı kes', ok: 'Kes' }), 'danger');
  }
  piconView = KenarIconView.create({
    api: piconApi, $, esc, imgSrc, thumbSrc, toast, Icons, BOARD: BOARD || APP, sideGroups: APP,
    host: $('iconView'), menuEl: $('icMenu'), hideMenus,
    showMenu: (m, anchor) => { const r = anchor.getBoundingClientRect(); place(m, r.right - 250, r.bottom + 4); },
    personal: true, storePrefix: 'p:', fileMax: 200 * 1024 * 1024,
    myUid: () => '',
    myName: () => (company.user && company.user.name) || (piconState.email || '').split('@')[0] || 'Ben',
    isReady: () => piconReady(),
    isActive: () => space === 'picons' && panelOpen && view === 'notes',
    goTeam: () => googleConnect(),
    gate: renderPiconGate,
    accountMenu: window.api ? piconAccountMenu : null,
    confirm: (msg, cb, o) => confirmBox(msg, cb, o),
    show: () => { if (space !== 'picons') setSpace('picons', true); view = 'notes'; if (!panelOpen) openPanel(); else renderPanel(); },
    openBig: () => {},
    onChange: () => { if (isPicons() || APP) renderTabsIfChanged(); }
  });
  if (window.api && api.onPiconStatus) {
    api.onPiconStatus(st => {
      if (!st) return;
      const was = piconState.ready;
      piconState = { ...piconState, ...st };
      updateLoginGate();
      if (isPicons() && view === 'notes' && (was !== piconState.ready || !piconState.ready)) renderPanel();
      renderTabsIfChanged();
    });
    api.googleStatus().then(st => { if (st) { piconState = { ...piconState, ...st }; updateLoginGate(); if (isPicons()) renderPanel(); renderTabsIfChanged(); } }).catch(() => {});
    if (api.onPiconImgReady) api.onPiconImgReady(name => piconView.imageReady(name));
  }
  function updateIconDot() {
    const c = iconView ? iconView.counts() : { unread: 0 };
    const b = $('spaceSeg').querySelector('[data-space="icons"]');
    b.classList.toggle('has-unread', !!c.unread);
    b.title = c.events ? `İkonlar · ${c.events} yeni bildirim` : 'İkonlar: ikon sanatçısıyla çalışma (ekipte ortak)';
    // panel kapalıyken de görünsün: raydaki düğmede küçük kırmızı nokta
    const rs = $('railSpace');
    rs.classList.toggle('ic-alert', !!c.events);
    if (c.events) { rs.title = `İkonlarda ${c.events} yeni bildirim · tıkla: göster`; rs.setAttribute('aria-label', rs.title); }
  }
  function renderIconSide() {
    railTabs.innerHTML = '';
    tabsEl.innerHTML = '';
    const c = iconView.counts(), cur = iconView.group;
    const row = (key, label, cnt, icon) => {
      const b = document.createElement('button');
      b.className = 'side-row' + (view === 'notes' && cur === key && iconView.mode !== 'feed' && iconView.mode !== 'trash' ? ' on' : '');
      b.title = label;
      b.innerHTML = (icon ? Icons.svg(icon) : '<i class="dot"></i>') + '<span class="name"></span><span class="cnt"></span>';
      b.querySelector('.name').textContent = label;
      b.querySelector('.cnt').textContent = cnt || '';
      b.onclick = () => { if (view !== 'notes') { view = 'notes'; } iconView.setGroup(key); if (!panelOpen) openPanel(); else renderPanel(); };
      tabsEl.appendChild(b);
    };
    row('all', 'Tümü', c.all, 'palette');
    iconView.groups().forEach(g => row(g, g, c['g:' + g]));
    // bildirimler: başkalarının işaretlediği, yüklediği, yazdığı
    const f = document.createElement('button');
    f.className = 'side-row special ic-side-feed' + (view === 'notes' && iconView.mode === 'feed' ? ' on' : '') + (c.events ? ' has' : '');
    f.title = 'Bildirimler';
    f.innerHTML = Icons.svg('bell') + '<span class="name">Bildirimler</span><span class="cnt"></span>';
    f.querySelector('.cnt').textContent = c.events || '';
    f.onclick = () => { view = 'notes'; if (!panelOpen) openPanel(); iconView.openFeed(); };
    tabsEl.appendChild(f);
    // çöp kutusu: silinen ikonlar 30 gün
    const tr = document.createElement('button');
    tr.className = 'side-row special ic-side-trash' + (view === 'notes' && iconView.mode === 'trash' ? ' on' : '');
    tr.title = 'Silinen ikonlar 30 gün burada durur, geri getirilebilir';
    tr.innerHTML = Icons.svg('trash') + '<span class="name">Çöp kutusu</span><span class="cnt"></span>';
    tr.querySelector('.cnt').textContent = c.trash || '';
    tr.onclick = () => { view = 'notes'; if (!panelOpen) openPanel(); iconView.openTrash(); };
    tabsEl.appendChild(tr);
  }
  $('railSpace').addEventListener('click', () => {
    // ikonlarda yenilik varsa kırmızı noktalı düğme bildirimleri açar
    if ($('railSpace').classList.contains('ic-alert') && !(space === 'icons' && panelOpen && iconView.mode === 'feed')) {
      if (space !== 'icons') setSpace('icons', true);
      view = 'notes';
      if (!panelOpen) openPanel();
      iconView.openFeed();
      return;
    }
    setSpace(isCompany() ? 'personal' : 'company', true);
    if (!panelOpen) openPanel();
  });

  // kim çevrimiçi (ekip koduyla kullanımda)
  const AV = [['#E2B062', '#2A1E0B'], ['#76C6B5', '#0F2A25'], ['#86AED6', '#0F2238'], ['#D69AA0', '#3A1518'], ['#AE9FD6', '#221A3A'], ['#93C29B', '#132A17']];
  const avatarColors = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV[h % AV.length]; };
  const initials = n => (String(n || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2) || '?').toLocaleUpperCase('tr');
  function renderOnline() {
    const box = $('online');
    box.innerHTML = '';
    if (!isCompany() || !companyReady() || !presence.length) return;
    const lb = document.createElement('div'); lb.className = 'side-label'; lb.textContent = 'ÇEVRİMİÇİ'; box.appendChild(lb);
    presence.slice(0, 6).forEach(p => {
      const r = document.createElement('div'); r.className = 'who';
      const av = document.createElement('span'); av.className = 'av'; av.textContent = initials(p.name);
      const [bg, fg] = avatarColors(p.uid); av.style.background = bg; av.style.color = fg;
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = p.name + (p.me ? ' (sen)' : '');
      r.append(av, nm); box.appendChild(r);
    });
    if (presence.length > 6) { const m = document.createElement('div'); m.className = 'who'; m.textContent = `+${presence.length - 6} kişi`; box.appendChild(m); }
  }

  // giriş yapılmadıysa / bağlanmadıysa panelde gösterilen ekran
  let gateMode = 'signin';
  // yeni ekip kurulunca kodu hemen paylaşmayı öner
  function afterConnect(r) {
    company = r; applySpaceUi(); renderPanel();
    if (r.created) toast('Ekip hazır. Arkadaşlarına davet mesajını gönder', 'Davet mesajını kopyala', () => copyText(inviteText()), 9000);
  }
  function renderCompanyGate() {
    notesEl.innerHTML = '';
    const box = document.createElement('div'); box.className = 'gate';
    const head = (h, p) => `<div class="gate-ic">${Icons.svg('users')}</div><h4>${h}</h4>${p ? `<p>${p}</p>` : ''}`;
    const nameInput = `<input data-f="name" type="text" maxlength="40" placeholder="Adın (notlarda görünür)" spellcheck="false" value="${esc((company.user && company.user.name) || piconState.profileName || lastName())}">`;
    const st = company.status;
    const wire = (fn, label) => {
      const go = box.querySelector('[data-go]'), err = box.querySelector('.err');
      const run = async () => {
        err.textContent = ''; go.disabled = true; go.textContent = 'Bekle…';
        let r; try { r = await fn(); } catch (e) { r = { error: String(e && e.message || e) }; }
        go.disabled = false; go.textContent = label;
        if (!r) return;
        if (r.error) { err.textContent = r.error; return; }
        afterConnect(r);
      };
      go.onclick = run;
      box.querySelectorAll('input').forEach(i => { i.onkeydown = e => { if (e.key === 'Enter') run(); }; });
    };
    const val = k => { const el = box.querySelector(`[data-f="${k}"]`); return el ? el.value.trim() : ''; };
    if (!company.configured) {
      box.innerHTML = head('Ekip notlarına bağlan',
        'Ekip arkadaşından aldığın <b>SN2:</b> ile başlayan kodu yapıştır. Ekibi ilk kuran sensen Firebase’deki <b>firebaseConfig</b> kodunu yapıştır; ekip kodu senin için oluşturulur.') +
        `<textarea rows="4" spellcheck="false" placeholder="SN2:…   ya da   const firebaseConfig = { … }"></textarea>
         ${nameInput}
         <button class="btn primary" data-go>Bağlan</button><div class="err"></div>`;
      const ta = box.querySelector('textarea');
      wire(async () => { rememberName(val('name')); return api.companyConfigure(ta.value, val('name')); }, 'Bağlan');
    } else if (!company.user && company.keyMode) {
      box.innerHTML = head('Ekibe katıl', 'Notların altında kimin yazdığı bu adla görünür.') +
        `${nameInput}<button class="btn primary" data-go>Katıl</button><div class="err"></div>
         <button class="link subtle" data-reset>Bağlantıyı değiştir</button>`;
      wire(async () => { rememberName(val('name')); return api.companyJoin(val('name')); }, 'Katıl');
      box.querySelector('[data-reset]').onclick = () => companyAction('disconnect');
      setTimeout(() => { const i = box.querySelector('input'); if (i) focusEl(i); }, 50);
    } else if (!company.user && gateMode === 'tokey') {
      box.innerHTML = head('Hesapsız kullan', 'Hesap açmadan, gizli bir ekip koduyla çalışırsınız. Kodu bilen herkes ekibe girer; kodu yalnızca ekibinle paylaş.') +
        `${nameInput}<button class="btn primary" data-go>Ekip kodu oluştur</button><div class="err"></div>
         <button class="link subtle" data-back>Geri</button>`;
      wire(async () => { rememberName(val('name')); const r = await api.companyToKeyMode(val('name')); if (r && !r.error) gateMode = 'signin'; return r; }, 'Ekip kodu oluştur');
      box.querySelector('[data-back]').onclick = () => { gateMode = 'signin'; renderPanel(); };
      setTimeout(() => { const i = box.querySelector('input'); if (i) focusEl(i); }, 50);
    } else if (!company.user) {
      const up = gateMode === 'signup';
      box.innerHTML = head(up ? 'Hesap oluştur' : 'Giriş yap',
        company.detail ? esc(company.detail) : (up ? 'Adın, ekip notlarında kimin yazdığını göstermek için kullanılır.' : 'Ekip notlarını görmek için ekip hesabınla giriş yap.')) +
        (up ? '<input data-f="name" type="text" maxlength="40" placeholder="Adın (ör. Faruk)" spellcheck="false">' : '') +
        `<input data-f="email" type="email" placeholder="E-posta" spellcheck="false">
         <input data-f="pw" type="password" placeholder="${up ? 'Şifre (en az 6 karakter)' : 'Şifre'}">
         <button class="btn primary" data-go>${up ? 'Hesap oluştur' : 'Giriş yap'}</button><div class="err"></div>
         <button class="btn" data-tokey>Hesapsız kullan (ekip koduyla)</button>
         <button class="link" data-swap>${up ? 'Hesabın var mı? Giriş yap' : 'Hesabın yok mu? Hesap oluştur'}</button>
         ${up ? '' : '<button class="link subtle" data-forgot>Şifremi unuttum</button>'}
         <button class="link subtle" data-reset>Bağlantıyı değiştir</button>`;
      const err = box.querySelector('.err');
      wire(async () => {
        const email = val('email'), pw = (box.querySelector('[data-f="pw"]') || {}).value || '';
        if (!email || !pw) return { error: 'E-posta ve şifreyi yaz.' };
        if (up && !val('name')) return { error: 'Adını yaz; notlarda görünecek.' };
        return up ? api.companySignUp(email, pw, val('name')) : api.companySignIn(email, pw);
      }, up ? 'Hesap oluştur' : 'Giriş yap');
      box.querySelector('[data-tokey]').onclick = () => { gateMode = 'tokey'; renderPanel(); };
      box.querySelector('[data-swap]').onclick = () => { gateMode = up ? 'signin' : 'signup'; renderPanel(); };
      box.querySelector('[data-reset]').onclick = () => companyAction('disconnect');
      const fg = box.querySelector('[data-forgot]');
      if (fg) fg.onclick = async () => {
        err.textContent = '';
        const r = await api.companyResetPassword(val('email'));
        if (r && r.error) { err.textContent = r.error; return; }
        toast('Şifre sıfırlama bağlantısı e-postana gönderildi', null, null, 4000);
      };
    } else if (st === 'denied' && company.keyMode) {
      box.innerHTML = head('Ekibe bağlanılamadı', esc(company.detail)) +
        `<button class="btn primary" data-retry>Tekrar dene</button>
         <button class="link subtle" data-reset>Bağlantıyı değiştir</button>`;
      box.querySelector('[data-retry]').onclick = async () => { const r = await api.companyRetry(); if (r && !r.error) company = r; applySpaceUi(); renderPanel(); };
      box.querySelector('[data-reset]').onclick = () => companyAction('disconnect');
    } else if (st === 'denied') {
      const v = company.verified;
      box.innerHTML = head(v ? 'Ekibe henüz eklenmedin' : 'E-postanı doğrula', esc(company.detail || 'Ekip sahibinden e-postanı eklemesini iste.')) +
        `<p class="muted">Giriş yapılan hesap: <b>${esc(company.user.email)}</b><br>Hazır olunca notlar kendiliğinden açılır.</p>
         <button class="btn primary" data-retry>${v ? 'Tekrar dene' : 'Doğruladım, tekrar dene'}</button>
         ${v ? '' : '<button class="link" data-resend>Doğrulama e-postasını tekrar gönder</button>'}
         <button class="link subtle" data-out>Çıkış yap</button>`;
      box.querySelector('[data-out]').onclick = () => companyAction('signOut');
      box.querySelector('[data-retry]').onclick = async () => { const r = await api.companyRetry(); if (r && !r.error) company = r; applySpaceUi(); renderPanel(); };
      const rs = box.querySelector('[data-resend]');
      if (rs) rs.onclick = async () => {
        const r = await api.companySendVerification();
        toast(r && r.error ? r.error : 'Doğrulama e-postası gönderildi (gereksiz kutusuna da bak)', null, null, 4000);
      };
    } else {
      box.innerHTML = head(st === 'offline' ? 'Bağlantı yok' : 'Bağlanıyor…',
        st === 'offline' ? esc(company.detail || 'İnternet bağlantısı bekleniyor, yeniden deneniyor…') : 'Ekip notları yükleniyor.');
      box.classList.add('wait');
    }
    notesEl.appendChild(box);
    if (!company.configured) setTimeout(() => { const t = box.querySelector('textarea'); if (t) focusEl(t); }, 50);
  }
  // son yazılan ad, bir sonraki formda hazır gelsin
  const lastName = () => { try { return localStorage.getItem('sidenote-name') || ''; } catch { return ''; } };
  const rememberName = n => { try { if (n) localStorage.setItem('sidenote-name', n); } catch {} };

  async function companyAction(act) {
    if (act === 'open') { view = 'notes'; setSpace('company', true); openPanel(); renderPanel(); refreshLayout(); return; }
    if (act === 'signOut') {
      confirmBox(company.keyMode ? 'Bu bilgisayar ekipten çıksın mı? Notlar ekipte kalır; tekrar katılmak için adını yazman yeterli.' : 'Ekip notlarından çıkış yapılsın mı? Kişisel notların etkilenmez.', async () => {
        const r = await api.companySignOut(); if (r && !r.error) company = r;
        spaces.company.tabs = []; applySpaceUi(); renderTabs(); if (panelOpen) renderPanel();
      }, { title: company.keyMode ? 'Ekipten çık' : 'Çıkış yap', ok: company.keyMode ? 'Çık' : 'Çıkış yap' });
      return;
    }
    if (act === 'disconnect') {
      confirmBox('Bu bilgisayardaki ekip bağlantısı silinir. Ekipteki notlar silinmez' + (company.keyMode ? '; geri dönmek için ekip kodunu yeniden yapıştırman gerekir.' : '.'), async () => {
        const r = await api.companyDisconnect(); if (r && !r.error) company = r;
        spaces.company.tabs = []; gateMode = 'signin'; applySpaceUi(); renderTabs(); if (panelOpen) renderPanel();
      }, { title: 'Bağlantıyı kaldır', ok: 'Kaldır' });
      return;
    }
    if (act === 'code') { if (company.code) copyText(company.code); else toast('Ekip kodu yok'); return; }
    if (act === 'invite') { if (company.code) copyText(inviteText()); else toast('Ekip kodu yok'); return; }
    if (act === 'name') {
      askName('Notlarda görünen adın', (company.user && company.user.name) || '', async v => {
        const r = await api.companySetName(v); if (r && !r.error) company = r;
        if (panelOpen && view === 'settings') renderSettings();
        toast('Adın güncellendi');
      });
      const inp = modal.querySelector('input'); if (inp) { inp.maxLength = 40; inp.placeholder = 'Adın'; }
      return;
    }
    if (act === 'members') return showMembers();
  }
  async function showMembers() {
    const list = await api.companyMembers();
    if (list && list.error) { toast(list.error); return; }
    const own = company.isOwner, o = company.owner;
    modal.innerHTML = `<h3>Ekip üyeleri</h3>
      ${o ? `<p>Sahip: <b>${esc(o.name || o.email)}</b>${o.name ? ' · ' + esc(o.email) : ''}</p>` : ''}
      <div class="members"></div>
      ${own ? `<div class="add-member"><input type="email" placeholder="ekip@arkadasi.com" spellcheck="false"><button class="btn primary" data-add>Ekle</button></div>
      <div class="err"></div>
      <p class="muted">Eklediğin kişi NomadApp’ta bu e-postayla hesap oluşturunca ekip notlarını görür. Ona ayarlardaki <b>ekip kodunu</b> gönder.</p>` : ''}
      <div class="row"><button class="btn" data-x>Kapat</button></div>`;
    const box = modal.querySelector('.members'), err = modal.querySelector('.err');
    const draw = items => {
      box.innerHTML = items.length ? '' : '<p class="muted">Henüz üye yok.</p>';
      items.forEach(m => {
        const row = document.createElement('div'); row.className = 'member';
        row.innerHTML = `<span>${esc(m.email)}</span>`;
        if (own) {
          const x = document.createElement('button'); x.className = 'mini'; x.title = 'Ekipten çıkar'; x.innerHTML = Icons.svg('x');
          x.onclick = async () => { const r = await api.companyRemoveMember(m.key); if (r && r.error) { err.textContent = r.error; return; } draw(r); };
          row.appendChild(x);
        }
        box.appendChild(row);
      });
    };
    draw(Array.isArray(list) ? list : []);
    modal.querySelector('[data-x]').onclick = closeModal;
    if (own) {
      const inp = modal.querySelector('.add-member input');
      const add = async () => {
        err.textContent = '';
        const r = await api.companyAddMember(inp.value);
        if (r && r.error) { err.textContent = r.error; return; }
        inp.value = ''; draw(r); toast('Eklendi');
      };
      modal.querySelector('[data-add]').onclick = add;
      inp.onkeydown = e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') { e.stopPropagation(); closeModal(); } };
      showModal(); focusEl(inp);
    } else showModal();
  }


  // ---------- diyaloglar ----------
  function showModal() {
    // diyalog panelin üstünde açılır
    if (!panelOpen) openPanel();
    const r = panel.getBoundingClientRect();
    Object.assign(modalBg.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    modalBg.classList.add('show'); setIgnore(false);
  }
  function closeModal() { modalBg.classList.remove('show'); }
  modalBg.onclick = e => { if (e.target === modalBg) closeModal(); };
  function askName(title, val, cb) {
    modal.innerHTML = `<h3></h3><input maxlength="24" placeholder="Sekme adı" spellcheck="false"><div class="row"><button class="btn" data-x>Vazgeç</button><button class="btn primary" data-ok>Kaydet</button></div>`;
    modal.querySelector('h3').textContent = title;
    const inp = modal.querySelector('input'); inp.value = val;
    const ok = () => { const v = inp.value.trim(); if (!v) { inp.focus(); return; } closeModal(); cb(v); };
    modal.querySelector('[data-ok]').onclick = ok;
    modal.querySelector('[data-x]').onclick = closeModal;
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { e.stopPropagation(); closeModal(); } };
    showModal();
    focusEl(inp).then(() => inp.select());
  }
  function confirmBox(msg, cb, { title = 'Emin misin?', ok = 'Sil' } = {}) {
    modal.innerHTML = `<h3></h3><p></p><div class="row"><button class="btn" data-x>Vazgeç</button><button class="btn danger" data-ok></button></div>`;
    modal.querySelector('h3').textContent = title;
    modal.querySelector('p').textContent = msg;
    modal.querySelector('[data-ok]').textContent = ok;
    modal.querySelector('[data-ok]').onclick = () => { closeModal(); cb(); };
    modal.querySelector('[data-x]').onclick = closeModal;
    showModal();
  }

  let toastT;
  function toast(msg, actionLabel, action, duration) {
    const t = $('toast'); t.innerHTML = ''; t.append(document.createTextNode(msg));
    t.classList.toggle('action', !!action); t.classList.toggle('hit', !!action);
    if (action) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = actionLabel; b.onclick = () => { action(); t.classList.remove('show', 'hit'); }; t.appendChild(b); }
    t.style.left = '0px'; t.style.top = '0px';   // eski konum genişliği daraltmasın
    t.classList.add('show');
    // panel açıksa altında, değilse rayın yanında
    const r = (panelOpen ? panel : rail).getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
    let x, y;
    if (panelOpen) { x = r.left + (r.width - w) / 2; y = r.bottom - h - 16; }
    else if (layout.mode === 'top') { x = r.left + (r.width - w) / 2; y = r.bottom + 10; }
    else { x = r.left < innerWidth / 2 ? r.right + 10 : r.left - w - 10; y = r.top + r.height / 2 - h / 2; }
    t.style.left = clamp(x, 6, Math.max(6, innerWidth - w - 6)) + 'px';
    t.style.top = clamp(y, 6, Math.max(6, innerHeight - h - 6)) + 'px';
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show', 'hit'), duration || (action ? 5000 : 2000));
  }

  // ---------- klavye ----------
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isIcons() && view === 'notes' && !modalBg.classList.contains('show') && !overlayOpen() && curIcons().escape()) { e.preventDefault(); return; }
    if (e.key === 'Escape' && APP && bDrag) { e.preventDefault(); (bDrag.app ? aEndDrag : bEndDrag)(true); return; }
    if (e.key === 'Escape') {
      if ((BOARD || APP) && isIcons() && !modalBg.classList.contains('show') && !overlayOpen()) return;
      if (modalBg.classList.contains('show')) closeModal();
      else if (overlayOpen()) hideMenus();
      else if (view === 'settings' && panelOpen) closeSettings();
      else closePanel();
    }
    if (BOARD) { if (!isIcons()) boardKeys(e); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'g') { e.preventDefault(); switchView(); return; }
    if (APP) { appKeys(e); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !isIcons()) { e.preventDefault(); openSearch(); }
  });
  document.addEventListener('mousedown', e => {
    if (!e.target.closest('.menu') && !e.target.closest('#moreBtn') && !e.target.closest('#pMenu') && !e.target.closest('#bTabPick') && !e.target.closest('#newTpl') && !e.target.closest('#bTpl') && !e.target.closest('#aTpl') && !e.target.closest('.note-actions')
        && !e.target.closest('.style-bar') && !e.target.closest('[data-fontpick]')) hideMenus();
  });

  // ---------- ana süreçten gelenler ----------
  api.onBlur(() => { hideMenus(); if (panelOpen && !pinned) closePanel(); });
  api.onToggle(() => {
    if (panelOpen) { closePanel(); return; }
    searching = false; view = 'notes';
    if (!tabById(state.active)) state.active = state.tabs[0] && state.tabs[0].id;
    openPanel();
    // kısayolla açılınca hemen yazılabilsin
    if (!body.classList.contains('gated')) focusEl(composer); else api.focus();
  });
  // Gelen veriyi mevcut nesnelerin üstüne birleştir: düzenlenen notun nesnesi ve metni korunur
  function mergeState(d, target = spaces.personal) {
    const oldTabs = new Map(target.tabs.map(t => [t.id, t]));
    const oldNotes = new Map(target.tabs.flatMap(t => t.notes).map(n => [n.id, n]));
    target.tabs = d.tabs.map(t => {
      const notes = (t.notes || []).map(n => {
        const o = oldNotes.get(n.id);
        if (!o) return n;
        if (editing && editing.note === o) { const keep = o.text; Object.assign(o, n); o.text = keep; }
        else {
          // gelen notta olmayan alanlar (kaldırılan renk, yazı tipi, resim, "tamamlandı"…) burada da kalksın
          for (const k of Object.keys(o)) if (!(k in n)) delete o[k];
          Object.assign(o, n);
        }
        return o;
      });
      const tab = oldTabs.get(t.id) || t;
      Object.assign(tab, t); tab.notes = notes;
      return tab;
    });
    if (d.active !== undefined && !BOARD) target.active = d.active;   // panoda gösterilen sekme panelinkine göre değişmez
    if (d.trash !== undefined) target.trash = Array.isArray(d.trash) ? d.trash : [];
    if (d.templates !== undefined) target.templates = Array.isArray(d.templates) ? d.templates : [];
    if (Array.isArray(d.roster)) target.roster = d.roster;
    if (d.rev !== undefined) target.rev = d.rev;   // ana süreçte yapılan değişikliklerden haberdarız
    if (d.ver !== undefined) target.ver = d.ver;   // şirket verisinin hangi sürümünü gördük
  }
  api.onData(d => {
    if (!d || !Array.isArray(d.tabs)) return;
    if (BOARD) boardSync();
    mergeState(d, spaces.personal);
    if (BOARD) { boardSynced = JSON.stringify(spaces.personal.tabs); boardTplSynced = JSON.stringify(spaces.personal.templates || []); }
    if (space !== 'personal') return;
    renderTabsIfChanged();
    if (panelOpen && !editing) refreshNotes(); else if (editing) missedRedraw = true;
  });
  if (api.onCompanyData) api.onCompanyData(d => {
    if (!d || !Array.isArray(d.tabs)) return;
    mergeState(d, spaces.company);
    whenFree('cdata', () => {
      if (!isCompany()) return;
      renderTabsIfChanged();
      if (panelOpen && !editing) refreshNotes(); else if (editing) missedRedraw = true;
    });
  });
  if (api.onCompanyStatus) api.onCompanyStatus(st => {
    const wasReady = companyReady();
    company = st || company;
    applySpaceUi();
    if (APP) renderTabsIfChanged();
    if (panelOpen && view === 'settings' && section === 'team') renderSettings();
    if ((isCompany() || isIcons()) && panelOpen && view === 'notes' && !editing && (wasReady !== companyReady() || !companyReady())) renderPanel();
  });
  // ekip resmi bu bilgisayara indi: o resmi gösteren küçük resimleri yenile
  if (api.onCompanyImage) api.onCompanyImage(name => {
    if (iconView) iconView.imageReady(name);
    notesEl.querySelectorAll('img[data-name]').forEach(img => {
      if (img.dataset.name === name) img.src = thumbSrc(name) + '?r=' + Date.now();
    });
  });
  let locksSig = '{}';
  if (api.onCompanyLocks) api.onCompanyLocks(l => {
    const sig = JSON.stringify(l || {});
    if (sig === locksSig) return;
    locksSig = sig;
    companyLocks = l || {};
    whenFree('locks', () => { if (isCompany() && panelOpen && !editing) refreshNotes(); else if (editing) missedRedraw = true; });
  });
  if (api.onCompanyPresence) api.onCompanyPresence(list => { presence = Array.isArray(list) ? list : []; renderOnline(); if (APP) { renderTabsIfChanged(); renderAppPeople(); } });
  api.onSettings(s => {
    settings = s;
    pinned = settings.panelPinned !== false;
    applyUpdateDot();
    KenarRender.applyFont(document, fonts().panelFamily, fonts().panelSize);
    applyTheme();
    applyGameBtn(); applyBehindBtn();
    if (panelOpen && view === 'settings' && !busy) renderSettings();   // renk penceresi açıkken çizme
    else if (panelOpen) $('pPin').classList.toggle('on', pinned);
  });
  api.onLayout(l => { layout = l; refreshLayout(); });
  if (api.onToast) api.onToast(msg => toast(msg, null, null, 6000));
  if (api.onReveal) api.onReveal(r => { if (r && r.settings) { openSettings(r.settings); return; } if (r && r.id) revealNote(r.space, r.id); });
  if (api.onReminders) api.onReminders(m => { teamRem = m || {}; whenFree('rem', () => { if (isCompany() && panelOpen && view === 'notes' && !editing) refreshNotes(); }); });
  if (api.getReminders) Promise.resolve(api.getReminders()).then(m => { teamRem = m || {}; if (isCompany() && panelOpen && view === 'notes' && !editing) refreshNotes(); }).catch(() => {});
  // büyük resimleri ana süreç adına küçült (çözme ve sıkıştırma tarayıcının arka plan iş parçacıklarında: hiçbir pencere donmaz)
  if (window.api && api.onShrink && !BOARD) {
    let queue = Promise.resolve();   // sırayla: çok resim birden bellek şişirmesin
    const shrink = async (bytes, ext, o) => {
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) }));
      try {
        const draw = async (k, type, q) => {
          const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k))), g = c.getContext('2d');
          g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
          return new Uint8Array(await (await c.convertToBlob({ type, quality: q })).arrayBuffer());
        };
        const thumb = await draw(Math.min(1, o.thumb / bmp.width), 'image/jpeg', .82);
        if (!o.max) return { thumb };
        const k = Math.min(1, o.max / Math.max(bmp.width, bmp.height));
        if (k === 1 && bytes.length <= o.keep && ext !== 'bmp') return { thumb, bytes, ext };   // zaten uygun
        if (ext === 'png') { const p = await draw(k, 'image/png'); if (p.length <= o.keep) return { thumb, bytes: p, ext: 'png' }; }
        return { thumb, bytes: await draw(k, 'image/jpeg', .88), ext: 'jpg' };
      } finally { bmp.close(); }
    };
    api.onShrink((id, bytes, ext, o) => { queue = queue.then(() => shrink(bytes, ext, o)).then(r => api.shrunk(id, r), () => api.shrunk(id, null)); });
  }
  if (api.onUpdateReady) api.onUpdateReady(v => { toast(`NomadApp ${v || ''} hazır`, 'Yeniden başlat', () => api.installUpdate(), 20000); });
  addEventListener('resize', position);
  // "az önce / 5 dk önce" yazılarını dakikada bir tazele (sadece panel açıkken)
  setInterval(() => {
    if (!panelOpen) return;
    document.querySelectorAll('.stamp[data-t]').forEach(s => { s.textContent = fmt(Number(s.dataset.t)); });
  }, 60000);

  // ---------- pano kipi: panelin not kartları üç dikey sütunda ----------
  // Sütun: tamamlanan not Bitti'de; değilse panoda bırakıldığı sütun (Yapılıyor) ya da Yapılacak.
  // Elle dizilen kartların sırası (ord) yalnızca bırakıldıkları sütunda geçerli; dizilmemişler sütunun üstünde
  // panelin sırasıyla durur ve bu pencere açıkken yer değiştirmez.
  const BCOLS = [
    { key: 'todo', name: 'Yapılacak', empty: 'Kart yok', add: true },
    { key: 'doing', name: 'Yapılıyor', empty: 'Üzerinde çalışılan kartı buraya sürükle', add: true },
    { key: 'done', name: 'Bitti', empty: 'Biten kartlar burada görünür', add: false }
  ];
  const COLVAL = { todo: null, doing: 'doing', done: 'done' };
  const COLV = v => (v === 'doing' || v === 'done' ? v : null);
  const colKey = n => (isComplete(n) ? 'done' : n.col === 'doing' ? 'doing' : 'todo');
  const hasOrd = n => typeof n.ord === 'number' && isFinite(n.ord);
  const ordIn = (n, key) => hasOrd(n) && (COLV(n.col) || 'todo') === key;
  const lowTr = s => String(s || '').toLocaleLowerCase('tr');
  const bSeen = new Map(); let bRankTop = 0;
  const bFilter = { q: '', tags: new Set(), mine: false };
  let boardSynced = null, boardTplSynced = null, bCols = null, bPressing = null, bDrag = null, bQueued = false, bRefreshT = null, bTagSig = '';

  function boardRefreshSoon() {
    clearTimeout(bRefreshT);
    bRefreshT = setTimeout(() => { if (editing || bDrag || bPressing || ptrHeld) { bQueued = true; return; } refreshNotes(); }, 0);
  }
  function bFlush() { if (bQueued && !editing && !bDrag && !bPressing && !ptrHeld) { bQueued = false; refreshNotes(); } }
  function bRankNew(list, key) {
    const fresh = list.filter(n => { const r = bSeen.get(n.id); return !r || r.col !== key; });
    if (!fresh.length) return;
    // panelin sırasının tersiyle numarala: panelde en üstteki en küçük numarayı (en üstü) alsın
    fresh.sort((a, b) => (!!a.pinned - !!b.pinned) || ((a.t || 0) - (b.t || 0)) || (a.id < b.id ? 1 : -1));
    for (const n of fresh) bSeen.set(n.id, { col: key, rank: --bRankTop });
  }
  function bSort(list, key) {
    bRankNew(list.filter(n => !ordIn(n, key)), key);
    return list.slice().sort((a, b) => {
      const ao = ordIn(a, key), bo = ordIn(b, key);
      if (ao !== bo) return ao ? 1 : -1;
      if (ao) return (a.ord - b.ord) || (a.id < b.id ? -1 : 1);
      return bSeen.get(a.id).rank - bSeen.get(b.id).rank;
    });
  }
  function ensureBoardCols() {
    if (bCols && bCols.todo.root.parentNode === notesEl) return;
    notesEl.textContent = '';
    bCols = {};
    for (const c of BCOLS) {
      const col = document.createElement('section'); col.className = 'bcol'; col.dataset.col = c.key; col.setAttribute('aria-label', c.name);
      const head = document.createElement('div'); head.className = 'bcol-head';
      const mark = document.createElement('span'); mark.className = 'mark';
      const name = document.createElement('span'); name.textContent = c.name;
      const count = document.createElement('span'); count.className = 'n'; count.textContent = '0';
      head.append(mark, name, count);
      const list = document.createElement('div'); list.className = 'blist'; list.dataset.empty = c.empty;
      const foot = document.createElement('div'); foot.className = 'bcol-foot';
      if (c.add) {
        const add = document.createElement('button'); add.type = 'button'; add.className = 'badd';
        add.innerHTML = Icons.svg('plus') + '<span>Kart ekle</span>';
        add.onclick = () => bAddCard(c.key);
        foot.appendChild(add);
      }
      col.append(head, list, foot);
      notesEl.appendChild(col);
      bCols[c.key] = { root: col, list, count };
    }
  }
  function bPlace(list, els) {
    const kids = list.children;
    if (kids.length === els.length && els.every((el, i) => kids[i] === el)) return;
    const want = new Set(els);
    for (const k of [...kids]) if (!want.has(k)) k.remove();
    for (const el of els) list.appendChild(el);
  }
  function renderBoardBar(tab) {
    const name = tab ? tab.name : 'Pano';
    $('bTabName').textContent = name;
    $('bDot').style.background = tab ? tone(tab.color) : 'var(--muted)';
    $('bSpace').textContent = isCompany() ? 'EKİP' : 'KİŞİSEL';
    const all = tab ? tab.notes : [], done = all.filter(isComplete).length;
    $('bProgBar').style.width = all.length ? (done / all.length * 100).toFixed(1) + '%' : '0';
    $('bProgText').textContent = all.length ? `${done}/${all.length} tamamlandı` : '';
    $('bProg').style.display = all.length ? '' : 'none';
    $('bNet').textContent = isCompany() && company.user && company.status !== 'online'
      ? (company.status === 'connecting' ? 'Bağlanıyor…' : 'Çevrimdışı · bağlanınca gönderilir') : '';
    document.title = 'Pano · ' + name;
  }
  function renderBoard(gated) {
    if (bDrag || bPressing) { bQueued = true; return; }
    bQueued = false;
    const tab = gated ? null : tabById(boardTab);
    renderBoardBar(tab);
    if (!tab) {
      bCols = null; cardCache = new Map(); bTagSig = ''; $('bTags').textContent = '';
      const e = document.createElement('div'); e.className = 'empty';
      e.innerHTML = gated ? 'Ekip notlarına bağlı değilsin.<br>Paneldeki <b>Ekip</b> bölümünden bağlanabilirsin.'
        : isCompany() && !state.tabs.length ? 'Ekip notları yükleniyor…' : 'Bu sekme artık yok.<br>Yukarıdaki sekme adına tıklayıp başka bir sekme seç.';
      notesEl.replaceChildren(e);
      return;
    }
    ensureBoardCols();
    const next = new Map(), card = themeCard();
    const groups = { todo: [], doing: [], done: [] };
    for (const n of tab.notes) groups[colKey(n)].push(n);
    const filtering = !!(bFilter.q || bFilter.tags.size || bFilter.mine);
    for (const c of BCOLS) {
      let shown = 0;
      const els = bSort(groups[c.key], c.key).map(n => {
        const el = cardFor(n, tab, false, next, card);
        const hide = filtering && !bMatches(n);
        el.classList.toggle('filtered', hide);
        if (!hide) shown++;
        return el;
      });
      bPlace(bCols[c.key].list, els);
      bCols[c.key].count.textContent = filtering ? `${shown}/${els.length}` : String(els.length);
      bCols[c.key].list.classList.toggle('none', filtering && !shown && els.length > 0);
    }
    cardCache = next;
    bRenderTags(tab);
  }

  // ---------- pano: arama ve etiket süzgeci ----------
  function bMatches(n) {
    if (bFilter.mine && normName(n.who) !== normName(myName())) return false;
    if (bFilter.q) { const t = lowTr(n.text); if (!bFilter.q.split(/\s+/).every(w => t.includes(w))) return false; }
    if (bFilter.tags.size) { const ts = KenarRender.tagsOf(n.text); if (![...bFilter.tags].some(t => ts.includes(t))) return false; }
    return true;
  }
  function bToggleTag(tag) {
    const k = KenarRender.tagKey(tag);
    if (bFilter.tags.has(k)) bFilter.tags.delete(k); else bFilter.tags.add(k);
    refreshNotes();
  }
  function bClearFilter(silent) {
    bFilter.q = ''; bFilter.tags.clear(); bFilter.mine = false;
    $('bFindInput').value = ''; $('bFind').classList.remove('has');
    if (silent !== true) refreshNotes();
  }
  function bRenderTags(tab) {
    const counts = new Map(), labels = new Map();
    for (const n of tab.notes) for (const e of KenarRender.tagEntries(n.text)) { counts.set(e.key, (counts.get(e.key) || 0) + 1); if (!labels.has(e.key)) labels.set(e.key, e.label); }
    for (const t of bFilter.tags) if (!counts.has(t)) counts.set(t, 0);   // seçili etiket kartlardan silinse de bırakılabilsin
    const list = [...counts].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'tr'));
    const mineOn = !APP && isCompany() && !!myName() && tab.notes.some(n => n.who);
    const sig = JSON.stringify([list, [...labels], [...bFilter.tags], !!bFilter.q, bFilter.mine, mineOn]);
    if (sig === bTagSig) return;
    bTagSig = sig;
    const bar = $('bTags');
    bar.textContent = '';
    if (mineOn) {
      const me = document.createElement('button'); me.type = 'button'; me.className = 'chip mine' + (bFilter.mine ? ' on' : '');
      me.innerHTML = Icons.svg('user'); me.append('Bana atananlar');
      me.setAttribute('aria-pressed', yes(bFilter.mine));
      me.onclick = () => { bFilter.mine = !bFilter.mine; refreshNotes(); };
      bar.appendChild(me);
    }
    if (!list.length) { if (bFilter.mine) { const x = document.createElement('button'); x.type = 'button'; x.className = 'chip clear'; x.textContent = 'Süzgeci temizle'; x.onclick = bClearFilter; bar.appendChild(x); } return; }
    const lb = document.createElement('span'); lb.className = 'lbl'; lb.textContent = 'Etiketler'; bar.appendChild(lb);
    for (const [t, n] of list) {
      const on = bFilter.tags.has(t), label = '#' + (labels.get(t) || t);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (on ? ' on' : '');
      b.style.setProperty('--tag', KenarRender.tagColor(t));
      b.setAttribute('aria-pressed', yes(on));
      b.title = on ? 'Süzgeçten çıkar' : 'Yalnızca ' + label + ' etiketli kartları göster';
      const dot = document.createElement('i'), cnt = document.createElement('span');
      cnt.className = 'n'; cnt.textContent = String(n);
      b.append(dot, label, cnt);
      b.onclick = () => bToggleTag(t);
      bar.appendChild(b);
    }
    if (bFilter.tags.size || bFilter.q || bFilter.mine) {
      const x = document.createElement('button'); x.type = 'button'; x.className = 'chip clear'; x.textContent = 'Süzgeci temizle';
      x.onclick = bClearFilter; bar.appendChild(x);
    }
  }

  // ---------- pano: kart ekle, tamamla, taşı ----------
  function bAddCard(key) {
    const tab = tabById(boardTab); if (!tab) return;
    if (isCompany() && !companyReady()) return;
    bClearFilter(true);   // süzgeç açıkken yeni kart gizli kalmasın
    // yeni kart sütunun en altına; boş bırakılırsa panelde olduğu gibi silinir
    const ord = tab.notes.filter(n => colKey(n) === key && ordIn(n, key)).reduce((m, n) => Math.max(m, n.ord), 0) + 1;
    const n = addNote(tab, '', true, null, { ...(COLVAL[key] ? { col: COLVAL[key] } : {}), ord });
    requestAnimationFrame(() => { const el = notesEl.querySelector(`.note[data-id="${CSS.escape(n.id)}"]`); if (el) el.scrollIntoView({ block: 'nearest' }); });
  }
  function bSetComplete(note, on) {
    if (KenarRender.taskStats(note.text).total) {
      if (on) { beforeDone.set(note.id, note.text); note.text = KenarRender.setAllTasks(note.text, true); }
      else {
        const prev = beforeDone.get(note.id);
        note.text = prev && KenarRender.setAllTasks(prev, true) === note.text && prev !== note.text ? prev : KenarRender.setAllTasks(note.text, false);
        beforeDone.delete(note.id);
      }
      delete note.done;
    } else if (on) note.done = true; else delete note.done;
  }
  function bMoveCard(note, tab, to, order) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); refreshNotes(); return; }
    const from = colKey(note);
    if (to === 'done' && from !== 'done') bSetComplete(note, true);
    else if (from === 'done' && to !== 'done') bSetComplete(note, false);
    // hedef sütunu baştan numarala: bırakılan sıra kalıcı olsun
    order.forEach((id, i) => {
      const m = tab.notes.find(x => x.id === id); if (!m) return;
      const cv = COLVAL[to];
      if (COLV(m.col) !== cv) { if (cv) m.col = cv; else delete m.col; }
      m.ord = i + 1;
    });
    saveNow();
    refreshNotes(); renderTabs();
  }

  // ---------- pano: tıklama ve sürükleme ----------
  notesEl.addEventListener('mousedown', e => {
    if (!(BOARD || APP) || e.button !== 0 || bDrag || bPressing) return;
    const el = e.target.closest('.blist > .note, .alist > .note');
    if (!el || !el._note) return;
    if (e.target.closest('.note-actions, .refs, .style-bar, button, input, textarea')) return;
    const ed = editorOf(el);
    const control = e.defaultPrevented;                // düzenleyici bir denetimi işledi (kutu, bağlantı, etiket, kopyala)
    const inText = !!(ed && ed.el.contains(e.target));
    if (ed && ed.isFocused() && inText) return;       // yazarken: yazı seçimi, imleç
    if (!control) e.preventDefault();                 // yazı seçilmesin, kart sürüklenebilsin
    if (APP) state.active = el._tab.id;   // Ctrl+N, şablon, yapıştırma bu sütuna
    bPressing = { el, note: el._note, tab: el._tab, x: e.clientX, y: e.clientY, control, inText, app: APP };
    addEventListener('mousemove', bOnMove);
    addEventListener('mouseup', bOnUp);
  });
  function bStopPress() { removeEventListener('mousemove', bOnMove); removeEventListener('mouseup', bOnUp); }
  function bOnMove(e) {
    if (!bPressing) return;
    if (!bDrag) {
      if (Math.abs(e.clientX - bPressing.x) + Math.abs(e.clientY - bPressing.y) < 6) return;
      if (bPressing.control || !(bPressing.app ? aStartDrag : bStartDrag)(bPressing)) { bPressing = null; bStopPress(); bFlush(); return; }
    }
    (bDrag.app ? aMoveDrag : bMoveDrag)(e.clientX, e.clientY);
  }
  function bOnUp(e) {
    bStopPress();
    const p = bPressing; bPressing = null;
    if (bDrag) { (bDrag.app ? aEndDrag : bEndDrag)(false); return; }
    bFlush();
    if (!p || p.control || e.button !== 0) return;
    // tıklama: tıklanan yerde yazmaya başla (kart bu arada yeniden çizildiyse yenisi)
    const el = notesEl.querySelector(`.note[data-id="${CSS.escape(p.note.id)}"]`) || p.el;
    if (lockedBy(p.note)) { toast(lockedBy(p.note) + ' bu notu düzenliyor'); return; }
    const ed = editorOf(el);
    if (!ed || !el.isConnected) return;
    if (p.inText) ed.focusAt(e.clientX, e.clientY); else ed.focus('end');
  }
  function bStartDrag(p) {
    if (!p.el.isConnected) return false;
    if (lockedBy(p.note)) { toast(lockedBy(p.note) + ' bu notu düzenliyor'); return false; }
    hideMenus();
    const ae = document.activeElement;
    if (ae && ae !== body && ae.blur) ae.blur();       // yazılan not bitsin
    if (!p.el.isConnected || !p.tab.notes.includes(p.note)) return false;
    const r = p.el.getBoundingClientRect();
    const ghost = p.el.cloneNode(true);
    ghost.classList.add('ghost'); ghost.classList.remove('editing');
    ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
    body.appendChild(ghost);
    const list = p.el.parentNode;
    bDrag = { ...p, ghost, dx: p.x - r.left, dy: p.y - r.top, raf: 0, v: 0, list: null,
      fromCol: p.el.closest('.bcol').dataset.col, fromOrder: [...list.children].map(x => x.dataset.id) };
    p.el.classList.add('placeholder');
    body.classList.add('bdragging');
    return true;
  }
  function bColAt(x) {
    let best = 'todo', dist = Infinity;
    for (const c of BCOLS) {
      const r = bCols[c.key].root.getBoundingClientRect();
      const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      if (d < dist) { dist = d; best = c.key; }
    }
    return best;
  }
  function bCardBelow(list, y, skip) {
    for (const el of list.children) {
      if (el === skip || !el.classList.contains('note') || el.classList.contains('filtered') || el.classList.contains('folded')) continue;
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) return el;
    }
    return null;
  }
  function bMoveDrag(x, y) {
    const d = bDrag; if (!d || !bCols) return;
    d.x = x; d.y = y;
    d.ghost.style.transform = `translate(${Math.round(x - d.dx)}px, ${Math.round(y - d.dy)}px) rotate(2deg)`;
    const key = bColAt(x);
    for (const c of BCOLS) bCols[c.key].root.classList.toggle('over', c.key === key);
    const list = bCols[key].list;
    const next = bCardBelow(list, y, d.el);
    if (next) { if (d.el.nextSibling !== next || d.el.parentNode !== list) list.insertBefore(d.el, next); }
    else if (d.el.parentNode !== list || d.el.nextSibling) list.appendChild(d.el);
    // listenin üst / alt kenarına gelince kendiliğinden kaydır
    const r = list.getBoundingClientRect(), edge = 40;
    const v = y < r.top + edge ? -(r.top + edge - y) / 3 : y > r.bottom - edge ? (y - r.bottom + edge) / 3 : 0;
    d.v = Math.max(-24, Math.min(24, Math.round(v))); d.list = list;
    if (d.v && !d.raf) d.raf = requestAnimationFrame(bStepScroll);
  }
  function bStepScroll() {
    const d = bDrag; if (!d) return;
    d.raf = 0;
    if (!d.v || !d.list) return;
    const before = d.list.scrollTop;
    d.list.scrollTop += d.v;
    if (d.list.scrollTop !== before) bMoveDrag(d.x, d.y);
  }
  function bEndDrag(cancel) {
    const d = bDrag; if (!d) return;
    bDrag = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.el.classList.remove('placeholder');
    body.classList.remove('bdragging');
    if (bCols) for (const c of BCOLS) bCols[c.key].root.classList.remove('over');
    const colEl = d.el.closest('.bcol');
    if (cancel || !colEl || !d.tab.notes.includes(d.note)) { bQueued = false; refreshNotes(); return; }
    const to = colEl.dataset.col;
    const order = [...d.el.parentNode.children].map(x => x.dataset.id).filter(Boolean);
    if (to === d.fromCol && order.length === d.fromOrder.length && order.every((id, i) => id === d.fromOrder[i])) { bQueued = false; refreshNotes(); return; }
    bQueued = false;
    bMoveCard(d.note, d.tab, to, order);
  }

  // ---------- pano: sekme seçimi, kısayollar ----------
  function bOpenTabMenu() {
    const m = $('bTabMenu');
    if (m.classList.contains('show')) { hideMenus(); return; }
    hideMenus();
    m.textContent = '';
    for (const t of state.tabs) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'item' + (t.id === boardTab ? ' on' : '');
      const dot = document.createElement('i'); dot.style.background = tone(t.color);
      const name = document.createElement('span'); name.className = 'name'; name.textContent = t.name;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = t.notes.length + ' kart';
      b.append(dot, name, n);
      b.onclick = () => { hideMenus(); bShowTab(t.id); };
      m.appendChild(b);
    }
    if (!m.children.length) return;
    const r = $('bTabPick').getBoundingClientRect();
    place(m, r.left, r.bottom + 6);
  }
  function bShowTab(id) {
    if (id === boardTab) return;
    if (editing) editing.finish();
    boardTab = id; state.active = id;
    bSeen.clear(); bFilter.tags.clear(); bTagSig = '';
    if (rawApi.boardShow) rawApi.boardShow(id);   // yeniden açılınca bu sekmeyle gelsin
    refreshNotes();
  }
  function boardKeys(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (bDrag && e.key === 'Escape') { e.preventDefault(); bEndDrag(true); return; }
    if (mod && !e.shiftKey && !e.altKey && /^[fFkK]$/.test(e.key)) { e.preventDefault(); $('bFindInput').focus(); $('bFindInput').select(); }
    else if (mod && !e.shiftKey && !e.altKey && /^[nN]$/.test(e.key)) { e.preventDefault(); bAddCard('todo'); }
  }
  // pencere düğmelerinin (Windows) rengi üst çubuğa uysun
  function boardChrome() {
    if (!rawApi.boardChrome) return;
    const hex = c => { const m = String(c || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/); return m ? '#' + [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('') : null; };
    const bar = getComputedStyle($(APP ? 'aTop' : 'bBar'));
    const c = { color: hex(bar.backgroundColor), symbol: hex(bar.color), bg: hex(getComputedStyle(body).backgroundColor) };
    if (c.color && c.symbol) rawApi.boardChrome(c);
  }

  // ---------- pano: kişisel notlarda yalnızca bu pencerede değişenler gider ----------
  // Panel bütün notları kaydeder; pano da öyle yapsaydı biri ötekinin az önceki değişikliğini ezebilirdi.
  function boardDiff(before, after) {
    const ops = [];
    const bt = new Map(before.map(t => [t.id, t]));
    for (const t of after) {
      const o = bt.get(t.id);
      if (o && (o.name !== t.name || o.color !== t.color)) ops.push({ tab: t.id, name: t.name, color: t.color });
    }
    const idx = tabs => { const m = new Map(); for (const t of tabs) for (const n of t.notes || []) m.set(n.id, { tab: t.id, n }); return m; };
    const B = idx(before), A = idx(after);
    for (const [id, a] of A) {
      const b = B.get(id);
      if (!b) { ops.push({ id, add: true, tab: a.tab, note: a.n }); continue; }
      const set = {}, unset = [];
      for (const k of Object.keys(a.n)) if (k !== 'id' && JSON.stringify(a.n[k]) !== JSON.stringify(b.n[k])) set[k] = a.n[k];
      for (const k of Object.keys(b.n)) if (!(k in a.n)) unset.push(k);
      const op = { id };
      if (a.tab !== b.tab) op.moveTo = a.tab;
      if (Object.keys(set).length) op.set = set;
      if (unset.length) op.unset = unset;
      if (Object.keys(op).length > 1) ops.push(op);
    }
    for (const id of B.keys()) if (!A.has(id)) ops.push({ id, del: true });
    return ops;
  }
  function boardSync() {
    if (!BOARD || BOARD_SPACE !== 'personal' || !window.api) return;
    const now = JSON.stringify(spaces.personal.tabs);
    if (boardSynced === null || (now === boardSynced && JSON.stringify(spaces.personal.templates || []) === boardTplSynced)) { boardSynced = now; if (boardTplSynced === null) boardTplSynced = JSON.stringify(spaces.personal.templates || []); return; }
    const ops = boardDiff(JSON.parse(boardSynced), JSON.parse(now));
    boardSynced = now;
    const tpl = JSON.stringify(spaces.personal.templates || []);
    if (boardTplSynced !== null && tpl !== boardTplSynced) ops.push({ templates: spaces.personal.templates || [] });
    boardTplSynced = tpl;
    if (ops.length && rawApi.boardSync) rawApi.boardSync(ops);
  }
  function startBoard() {
    body.classList.add('board-mode');
    if (BOARD_SPACE === 'icons') {
      body.classList.add('icons-board');
      document.title = 'İkonlar';
      setSpace('icons', true);
      applySpaceUi(); applyTheme();
      KenarRender.applyFont(document, fonts().panelFamily, fonts().panelSize);
      openPanel();
      return;
    }
    if (BOARD_SPACE === 'company') setSpace('company', true);
    if (!boardTab && state.tabs[0]) boardTab = state.tabs[0].id;
    state.active = boardTab;
    boardSynced = JSON.stringify(spaces.personal.tabs);
    boardTplSynced = JSON.stringify(spaces.personal.templates || []);
    $('bTabPick').onclick = bOpenTabMenu;
    $('bTpl').onclick = e => openTemplateMenu(e.currentTarget);
    $('bAdd').onclick = () => bAddCard('todo');
    const fi = $('bFindInput');
    fi.addEventListener('input', () => { bFilter.q = lowTr(fi.value).trim(); $('bFind').classList.toggle('has', !!fi.value); refreshNotes(); });
    fi.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      if (fi.value) { fi.value = ''; bFilter.q = ''; $('bFind').classList.remove('has'); refreshNotes(); } else fi.blur();
    });
    $('bFindClear').onmousedown = e => e.preventDefault();
    $('bFindClear').onclick = () => { fi.value = ''; bFilter.q = ''; $('bFind').classList.remove('has'); refreshNotes(); fi.focus(); };
    // pencere arkaya geçti: yarım kalan sürüklemeyi bırak; kapanırken yazılan kaydedilsin
    addEventListener('blur', () => { if (bDrag) bEndDrag(true); if (bPressing) { bPressing = null; bStopPress(); bFlush(); } });
    addEventListener('beforeunload', () => { if (editing) editing.finish(); boardSync(); });
    applySpaceUi();
    applyTheme();
    KenarRender.applyFont(document, fonts().panelFamily, fonts().panelSize);
    openPanel();
  }


  // ---------- uygulama penceresi (dock.html?app=1): solda menü, sağda her sekme bir sütun ----------
  // Panelin kendisi; ray kipindeki panelin yerine geçer ve notları panel gibi kaydeder.
  // Kart sırası (pos) yalnızca bu görünümde; sürüklenmemiş kartlar sütunun üstünde, en son değişen önce durur
  // ve pencere açıkken yer değiştirmez. Biten kartlar sütunun altında toplanır (istenirse gizlenir).
  const AVIEWS = [['all', 'Tümü', 'board'], ['urgent', 'Acil', 'flag'], ['mine', 'Bana atananlar', 'user'], ['today', 'Bugün', 'clock']];
  let aView = 'all';
  // bitenler sütunun altında katlanır, sütun daraltılabilir: ikisi de bu bilgisayarda hatırlanır
  const lsSet = k => { try { return new Set(JSON.parse(localStorage.getItem(k)) || []); } catch { return new Set(); } };
  const lsSave = (k, set) => { try { localStorage.setItem(k, JSON.stringify([...set])); } catch {} };
  const aFoldOpen = lsSet('sidenote-fold-open'), aCollapsed = lsSet('sidenote-collapsed');
  // uzun kart: açtığın (ya da içine yazdığın) kart sen "Daralt" diyene kadar açık kalır; bu bilgisayarda hatırlanır
  const aOpenCards = lsSet('sidenote-open-cards');
  function setCardOpen(id, on) {
    if (!id) return;
    if (on) { aOpenCards.delete(id); aOpenCards.add(id); while (aOpenCards.size > 400) aOpenCards.delete(aOpenCards.values().next().value); }
    else if (!aOpenCards.delete(id)) return;
    lsSave('sidenote-open-cards', aOpenCards);
  }
  const COLW = { dar: 'Dar', orta: 'Orta', genis: 'Geniş' };
  const colW = () => { try { const v = localStorage.getItem('sidenote-colw'); return COLW[v] ? v : 'orta'; } catch { return 'orta'; } };
  function setColW(v) { if (!COLW[v]) return; try { localStorage.setItem('sidenote-colw', v); } catch {} body.dataset.colw = v; aClipSoon(); }
  let aCols = null, aAddEl = null, aEmptyEl = null;
  // başlık sayfası: soldaki menüde bir sütunun adına tıklayınca o sütunun kartları yan yana dizilir.
  // Hangi sayfanın açık olduğu pano başına bu bilgisayarda hatırlanır (yoksa Tümü: bütün sütunlar).
  const APAGE = 'sidenote-apage';
  const aPageBy = (() => { try { const v = JSON.parse(localStorage.getItem(APAGE)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } })();
  const pageId = () => { const id = isIcons() ? null : aPageBy[space]; return id && tabById(id) ? id : null; };
  function setPageId(id) { if (isIcons()) return; aPageBy[space] = id || null; try { localStorage.setItem(APAGE, JSON.stringify(aPageBy)); } catch {} }
  const curPage = () => (!special && aView === 'all' ? tabById(pageId()) || null : null);
  let aPg = null;
  const aSeen = new Map(); let aRankTop = 0;
  const hasPos = n => typeof n.pos === 'number' && isFinite(n.pos);
  const endOfDay = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
  const isToday = n => { if (isComplete(n)) return false; const e = endOfDay(), r = remindOf(n); return !!((n.due && n.due <= e) || (r && r <= e)); };
  const isMine = n => !!myName() && normName(n.who) === normName(myName());
  function appCounts() {
    const open = state.tabs.flatMap(t => t.notes).filter(n => !isComplete(n));
    return { all: open.length, urgent: open.filter(n => n.urgent).length, mine: isCompany() ? open.filter(isMine).length : 0,
      today: open.filter(isToday).length, trash: trashList().length };
  }
  const appSideSig = () => JSON.stringify([space, view, aView, special, pageId(), company.status, !!company.configured, companyReady(), presence.length,
    company.user ? company.user.name : '', iconView ? [iconView.group, iconView.mode, iconView.counts(), iconView.groups().map(iconView.groupColor)] : 0, piconView ? [piconView.group, piconView.mode, piconView.counts(), piconView.groups().map(piconView.groupColor), piconState.connected, piconState.ready] : 0, appCounts(),
    state.tabs.map(t => [t.id, t.name, t.color, t.notes.filter(n => !isComplete(n)).length, aCollapsed.has(t.id)])]);
  // sol altta: kim olduğun ve ekip bağlantısı (tıklayınca ekip ayarı)
  function renderAppProfile() {
    const me = company.user && company.user.name;
    const av = $('aProfAv');
    av.innerHTML = '';
    if (me) av.textContent = initials(me); else av.innerHTML = Icons.svg('users');
    const [bg, fg] = me ? avatarColors(company.user.uid || me) : ['var(--seg)', 'var(--muted)'];
    av.style.background = bg; av.style.color = fg;
    $('aProfName').textContent = me || (company.configured ? 'Ekip' : 'Ekip kurulmadı');
    const st = $('aProfSt');
    // kaç kişinin çevrimiçi olduğu Ekip satırında ve başlıkta yazar; burada kısa durum (sol alttaki düğmelere yer kalsın)
    st.textContent = !company.configured ? 'Kur ya da katıl' : companyReady() ? 'Çevrimiçi' : statusText();
    st.classList.toggle('ok', companyReady());
    $('aProf').title = 'Ekip ve ayarlar' + (companyReady() && presence.length ? ` · ${presence.length} kişi çevrimiçi` : '');
  }
  // ekip panosunun başlığında çevrimiçi olanlar
  function renderAppPeople() {
    const box = $('aPeople'); box.textContent = '';
    if (!isCompany() || !companyReady() || !presence.length) return;
    for (const p of presence.slice(0, 5)) {
      const a = document.createElement('span'); a.className = 'av'; a.textContent = initials(p.name);
      const [bg, fg] = avatarColors(p.uid); a.style.background = bg; a.style.color = fg;
      a.title = p.name + (p.me ? ' (sen)' : '') + ' · çevrimiçi';
      box.appendChild(a);
    }
    if (presence.length > 5) { const m = document.createElement('span'); m.className = 'av more'; m.textContent = '+' + (presence.length - 5); m.title = presence.slice(5).map(p => p.name).join(', '); box.appendChild(m); }
  }

  // ---- sol menü ----
  function renderAppSide() {
    tabsSig = curTabsSig();
    const box = tabsEl, notesView = view === 'notes';
    box.textContent = '';
    const row = (cls, lead, label, cnt, on, fn, title) => {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'side-row ' + cls + (on ? ' on' : '');
      b.innerHTML = lead + '<span class="name"></span><span class="cnt"></span>';
      b.querySelector('.name').textContent = label;
      if (cnt !== '' && cnt != null && cnt !== 0) b.querySelector('.cnt').textContent = cnt;
      if (title) b.title = title;
      b.onclick = fn;
      box.appendChild(b);
      return b;
    };
    const lb = document.createElement('div'); lb.className = 'side-label'; lb.textContent = 'PANOLAR'; box.appendChild(lb);
    const board = (sp, label, color, cnt, title) => {
      const cur = space === sp || (sp === 'personal' && space === 'picons');   // İkonlarım Kişisel'in altında
      const b = row('aboard' + (cur ? ' cur' : ''), '<i class="dot"></i>', label, cnt, false, () => appOpenBoard(sp), title);
      b.querySelector('.dot').style.background = color;
      b.dataset.board = sp;
      if (cur) b.setAttribute('aria-current', 'page');
      return b;
    };
    // ikon alt kategorisi (grup): seçilen renkte nokta; sağ tık ya da noktaya tıklama: renk seç
    const groupRow = (iv, r, g) => {
      const dot = r.querySelector('.dot'), col = iv.groupColor(g);
      if (col) dot.style.background = col;
      r.dataset.group = g;
      r.title = `${g} · sağ tık ya da noktaya tıkla: renk seç`;
      const pick = (anchor, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } openGroupColor(anchor, iv, g); };
      r.oncontextmenu = e => pick(dot, e);
      dot.onclick = e => pick(dot, e);
      return r;
    };
    // İkonlarım (kişisel ikonlar, Google Drive): Kişisel panonun altında; açıkken grupları ve çöp kutusu
    const piconRows = () => {
      const on = space === 'picons', pc = piconView && piconReady() ? piconView.counts() : null;
      if (space === 'personal') { const sep = document.createElement('div'); sep.className = 'side-sep'; box.appendChild(sep); }
      row('asub picons-row', Icons.svg('palette'), 'İkonlarım', pc ? pc.all : '', on && notesView && (!pc || (piconView.group === 'all' && piconView.mode !== 'trash')),
        () => { if (!on) appOpenBoard('picons'); else { view = 'notes'; applyClasses(); piconView.setGroup('all'); renderPanel(); renderTabs(); } },
        piconState.connected ? 'Kişisel ikon takibi · Google Drive’ında (' + piconState.email + ')' : 'Kişisel ikon takibi: liste ve dosyalar kendi Google Drive’ında');
      if (!on || !pc) return;
      const open = g => { view = 'notes'; applyClasses(); piconView.setGroup(g); renderPanel(); renderTabs(); };
      for (const g of piconView.groups()) groupRow(piconView, row('asub asub2', '<i class="dot sm"></i>', g, pc['g:' + g], notesView && piconView.group === g && piconView.mode !== 'trash', () => open(g)), g);
      row('asub asub2 ic-side-trash', Icons.svg('trash'), 'Çöp kutusu', pc.trash, notesView && piconView.mode === 'trash',
        () => { view = 'notes'; applyClasses(); renderPanel(); piconView.openTrash(); renderTabs(); }, 'Silinen ikonlar 30 gün burada durur, geri getirilebilir');
    };
    const views = () => {
      const c = appCounts(), pg = notesView && !special && aView === 'all' ? pageId() : null;
      row('asub v-all', Icons.svg('board'), 'Tümü', c.all, notesView && !special && aView === 'all' && !pg, () => appSetView('all'), 'Bütün sütunlar yan yana');
      // panonun sütunları başlık olarak: tıklayınca o sütunun kartları yan yana açılır; kart buraya sürüklenince bu sütuna taşınır
      for (const t of state.tabs) {
        const open = t.notes.filter(n => !isComplete(n)).length;
        const r = row('asub atabrow' + (aCollapsed.has(t.id) ? ' folded' : ''), '<i class="dot sm"></i>', t.name, open, pg === t.id, () => appOpenPage(t.id),
          `${t.name}: kartları yan yana göster · kartı buraya sürükle: bu sütuna taşı · sağ tık: seçenekler`);
        r.dataset.tab = t.id;
        r.querySelector('.dot').style.background = tone(t.color);
        r.oncontextmenu = e => { e.preventDefault(); openTabMenu(t.id, e.clientX, e.clientY); };
      }
      row('asub aaddtab', Icons.svg('plus'), 'Sütun ekle', '', false, () => aAddColumn(), 'Yeni sütun (yeni başlık)');
      const sep = document.createElement('div'); sep.className = 'side-sep'; box.appendChild(sep);
      for (const [k, name, icon] of AVIEWS.slice(1)) {
        if (k === 'mine' && !isCompany()) continue;
        row('asub v-' + k, Icons.svg(icon), name, c[k], notesView && !special && aView === k, () => appSetView(k));
      }
      row('asub v-trash', Icons.svg('trash'), 'Çöp kutusu', c.trash, notesView && special === 'trash', () => appSetView('trash'), 'Silinen notlar 30 gün burada durur, geri getirilebilir');
    };
    board('personal', 'Kişisel', 'var(--accent)', '', 'Kişisel notların (Google bağlıysa Drive’la ve telefonla eşitlenir)');
    if (space === 'personal') views();
    if (space === 'personal' || space === 'picons') piconRows();
    const coCnt = !company.configured ? '' : companyReady() ? (presence.length ? presence.length + ' çevrimiçi' : '') : statusText();
    board('company', 'Ekip', 'var(--team)', coCnt, company.configured ? `Ekip notları (${statusText()})` : 'Ekip notları: ekibinle ortak notlar');
    if (space === 'company' && companyReady()) views();
    const ic = iconView ? iconView.counts() : { events: 0 };
    const ib = board('icons', 'İkonlar', 'var(--icons, #8E6FD8)', ic.events ? ic.events + ' yeni' : '', 'İkon sanatçısıyla çalışma (ekipte ortak)');
    ib.classList.toggle('alert', !!ic.events);
    renderAppProfile();
    if (space === 'icons' && companyReady() && iconView) {
      const cur = iconView.group, mode = iconView.mode;
      const open = g => { view = 'notes'; applyClasses(); iconView.setGroup(g); renderPanel(); renderTabs(); };
      const listMode = mode !== 'feed' && mode !== 'trash';
      row('asub', Icons.svg('palette'), 'Tümü', ic.all, notesView && cur === 'all' && listMode, () => open('all'));
      for (const g of iconView.groups()) groupRow(iconView, row('asub', '<i class="dot sm"></i>', g, ic['g:' + g], notesView && cur === g && listMode, () => open(g)), g);
      row('asub ic-side-feed' + (ic.events ? ' has' : ''), Icons.svg('bell'), 'Bildirimler', ic.events, notesView && mode === 'feed',
        () => { view = 'notes'; applyClasses(); renderPanel(); iconView.openFeed(); renderTabs(); });
      row('asub ic-side-trash', Icons.svg('trash'), 'Çöp kutusu', ic.trash, notesView && mode === 'trash',
        () => { view = 'notes'; applyClasses(); renderPanel(); iconView.openTrash(); renderTabs(); }, 'Silinen ikonlar 30 gün burada durur, geri getirilebilir');
    }
  }
  // başka panoya geçince o panoda en son açık sayfa (ya da Tümü) gelir; açık panonun adına tıklamak Tümü'ye döner
  function appOpenBoard(sp) {
    if (editing) editing.finish();
    view = 'notes'; special = null; aView = 'all';
    if (sp !== space) { bClearFilter(true); $('aFindInput').value = ''; $('aFind').classList.remove('has'); setSpace(sp); }
    else { setPageId(null); renderPanel(); renderTabs(); }
    notesEl.scrollLeft = 0; notesEl.scrollTop = 0;
  }
  function appSetView(k) {
    if (editing) editing.finish();
    view = 'notes';
    setPageId(null);
    if (k === 'trash') special = 'trash'; else { special = null; aView = k; }
    renderPanel(); renderTabs();
    notesEl.scrollLeft = 0; notesEl.scrollTop = 0;
  }
  // bir sütunun sayfası: kartları yan yana
  function appOpenPage(id) {
    if (!tabById(id)) return;
    if (editing) editing.finish();
    view = 'notes'; special = null; aView = 'all'; state.active = id;
    setPageId(id);
    renderPanel(); renderTabs();
    notesEl.scrollLeft = 0; notesEl.scrollTop = 0;
  }
  // bir sütunu göster (çöp kutusundan geri getirilen notun sekmesi vb.): sayfa açıksa o sütunun sayfası
  function appShowColumn(id) {
    if (pageId() && !special && aView === 'all') { appOpenPage(id); return; }
    view = 'notes'; special = null; aView = 'all'; state.active = id;
    if (aCollapsed.delete(id)) lsSave('sidenote-collapsed', aCollapsed);
    renderPanel(); renderTabs();
    requestAnimationFrame(() => {
      const c = aCols && aCols.get(id); if (!c) return;
      c.root.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
      c.root.classList.remove('flash'); void c.root.offsetWidth; c.root.classList.add('flash');
      setTimeout(() => c.root.classList.remove('flash'), 1400);
    });
  }
  function focusAppSearch() {
    if (view !== 'notes') { view = 'notes'; renderPanel(); renderTabs(); }
    if (isIcons()) {
      if (curIcons().mode !== 'list') curIcons().escape();
      requestAnimationFrame(() => { const i = document.querySelector('#iconView .ic-find input'); if (i) { i.focus(); i.select(); } });
      return;
    }
    if (special) { special = null; renderPanel(); renderTabs(); }
    if (isCompany() && !companyReady()) return;
    const i = $('aFindInput'); i.focus(); i.select();
  }
  function appKeys(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.shiftKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'k' || k === 'f') { e.preventDefault(); focusAppSearch(); }
    else if (k === 'n' && view === 'notes' && !isIcons() && !special) { e.preventDefault(); aAddCard(curPage() || tabById(state.active) || state.tabs[0]); }
  }

  // ---- başlık ----
  function renderAppBar(gated) {
    const sp = space;
    const ic = sp === 'icons' || sp === 'picons';
    const title = sp === 'company' ? 'Ekip' : sp === 'icons' ? 'İkonlar' : sp === 'picons' ? 'Kişisel' : 'Kişisel';
    const pg = !gated && !ic ? curPage() : null;
    const vname = sp === 'picons' ? 'İkonlarım' : ic ? '' : special === 'trash' ? 'Çöp kutusu' : aView !== 'all' ? (AVIEWS.find(v => v[0] === aView) || [])[1] || '' : pg ? pg.name : '';
    $('aDot').style.background = pg ? tone(pg.color) : sp === 'company' ? 'var(--team)' : sp === 'icons' ? 'var(--icons, #8E6FD8)' : 'var(--accent)';
    // sütun sayfasında: "Ekip ›" (tıklayınca Tümü) ve sütunun adı (çift tıkla: yeniden adlandır)
    $('aUp').hidden = !pg; $('aUpName').textContent = title;
    const ttl = $('aTitle');
    if (!ttl.querySelector('input')) ttl.textContent = pg ? pg.name : title;
    ttl.title = pg ? 'Çift tıkla: yeniden adlandır' : '';
    ttl.classList.toggle('renamable', !!pg);
    $('aViewChip').hidden = !vname || !!pg;
    $('aViewName').textContent = vname;
    $('aCrumb').textContent = vname ? `${title} › ${vname}` : title;
    document.title = 'NomadApp · ' + (vname ? `${title} › ${vname}` : title);
    const plain = !!gated || special === 'trash' || ic;
    body.classList.toggle('app-plain', plain);
    $('aAddCol').hidden = !!pg; $('aAddCard').hidden = !pg; $('aPageMore').hidden = !pg;
    const all = ic ? [] : pg ? pg.notes : state.tabs.flatMap(t => t.notes), done = all.filter(isComplete).length;
    $('aProgBar').style.width = all.length ? (done / all.length * 100).toFixed(1) + '%' : '0';
    $('aProgText').textContent = all.length ? `${done}/${all.length} tamamlandı` : '';
    $('aProg').style.display = all.length && !plain ? '' : 'none';
    $('aNet').textContent = sp === 'company' && company.user && company.status !== 'online'
      ? (company.status === 'connecting' ? 'Bağlanıyor…' : 'Çevrimdışı · bağlanınca gönderilir') : '';
    renderAppPeople();
  }

  // ---- sütunlar ----
  function renderApp(gated) {
    renderAppBar(gated);
    if (gated || special === 'trash') {
      aCols = null; aAddEl = null; aEmptyEl = null; aPg = null;
      notesEl.dataset.mode = 'page'; notesEl.classList.add('alist-page');
      if (gated) renderCompanyGate(); else renderSpecial();
      return;
    }
    const pg = curPage();
    if (pg) { renderAppPage(pg); return; }
    renderAppBoard();
  }
  const aFiltering = () => !!(bFilter.q || bFilter.tags.size || aView !== 'all');
  const aSearching = () => !!(bFilter.q || bFilter.tags.size);
  function aMatches(n) {
    if (aView === 'urgent' && !(n.urgent && !isComplete(n))) return false;
    if (aView === 'mine' && !(isMine(n) && !isComplete(n))) return false;
    if (aView === 'today' && !isToday(n)) return false;
    return bMatches(n);
  }
  // sabitler üstte; sonra sürüklenmemiş (yeni) kartlar, sonra sürüklenip dizilenler; bitenler en altta
  function aSort(tab) {
    const fresh = tab.notes.filter(n => !hasPos(n) && !aSeen.has(n.id))
      .sort((a, b) => ((a.t || 0) - (b.t || 0)) || (a.id < b.id ? 1 : -1));
    for (const n of fresh) aSeen.set(n.id, --aRankTop);
    const grp = n => (isComplete(n) ? 2 : n.pinned ? 0 : 1);
    return tab.notes.slice().sort((a, b) => {
      const ga = grp(a), gb = grp(b); if (ga !== gb) return ga - gb;
      const pa = hasPos(a), pb = hasPos(b);
      if (pa !== pb) return pa ? 1 : -1;
      if (pa) return (a.pos - b.pos) || (a.id < b.id ? -1 : 1);
      return (aSeen.get(a.id) || 0) - (aSeen.get(b.id) || 0);
    });
  }
  function makeAppCol(tab) {
    const root = document.createElement('section'); root.className = 'acol'; root.dataset.tab = tab.id;
    const head = document.createElement('div'); head.className = 'acol-head'; head.draggable = true;
    head.title = 'Sütunu tutup sürükleyerek yerini değiştir · adına çift tıkla: yeniden adlandır';
    const name = document.createElement('span'); name.className = 'aname';
    const count = document.createElement('span'); count.className = 'n';
    const fold1 = document.createElement('button'); fold1.type = 'button'; fold1.className = 'acollapse'; fold1.innerHTML = Icons.svg('collapse');
    fold1.title = 'Sütunu daralt'; fold1.setAttribute('aria-label', 'Sütunu daralt');
    const more = document.createElement('button'); more.type = 'button'; more.className = 'amore'; more.innerHTML = Icons.svg('more');
    more.title = 'Sütun seçenekleri: renk, ad, durum panosu, sil'; more.setAttribute('aria-label', 'Sütun seçenekleri');
    head.append(name, count, fold1, more);
    const list = document.createElement('div'); list.className = 'alist'; list.dataset.empty = 'Kart yok';
    // bitenler: sütunun altında katlanır
    const fold = document.createElement('button'); fold.type = 'button'; fold.className = 'afold';
    fold.innerHTML = Icons.svg('chev') + '<span>Bitenler</span><span class="n"></span>';
    fold.onclick = () => {
      if (aFoldOpen.has(c.tabId)) aFoldOpen.delete(c.tabId); else aFoldOpen.add(c.tabId);
      lsSave('sidenote-fold-open', aFoldOpen); refreshNotes();
    };
    const foot = document.createElement('div'); foot.className = 'acol-foot';
    const add = document.createElement('button'); add.type = 'button'; add.className = 'badd';
    add.innerHTML = Icons.svg('plus') + '<span>Kart ekle</span>';
    foot.appendChild(add);
    root.append(head, list, foot);
    const c = { root, head, name, count, more, list, foot, add, fold, foldN: fold.querySelector('.n'), tabId: tab.id };
    more.onclick = e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); openTabMenu(c.tabId, r.right - 222, r.bottom + 6); };
    fold1.onclick = e => { e.stopPropagation(); aCollapsed.add(c.tabId); lsSave('sidenote-collapsed', aCollapsed); refreshNotes(); renderTabs(); };
    // daraltılmış sütun: tıklayınca açılır
    root.addEventListener('click', e => {
      if (!root.classList.contains('collapsed') || e.target.closest('.amore')) return;
      aCollapsed.delete(c.tabId); lsSave('sidenote-collapsed', aCollapsed); refreshNotes(); renderTabs();
    });
    add.onclick = () => aAddCard(tabById(c.tabId));
    name.ondblclick = () => aRenameCol(c);
    head.oncontextmenu = e => { e.preventDefault(); openTabMenu(c.tabId, e.clientX, e.clientY); };
    // sütunu sürükleyerek sırasını değiştir
    head.addEventListener('dragstart', e => {
      if (e.target.closest && e.target.closest('input') || (isCompany() && !companyReady())) { e.preventDefault(); return; }
      e.dataTransfer.setData(TAB_MIME, c.tabId); e.dataTransfer.effectAllowed = 'move';
      root.classList.add('col-dragging');
    });
    head.addEventListener('dragend', () => { root.classList.remove('col-dragging'); aClearColDrop(); });
    root.addEventListener('dragover', e => {
      if (!e.dataTransfer.types.includes(TAB_MIME)) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const r = root.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
      if (!root.classList.contains(after ? 'drop-after' : 'drop-before')) { aClearColDrop(); root.classList.add(after ? 'drop-after' : 'drop-before'); }
    });
    root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) root.classList.remove('drop-before', 'drop-after'); });
    root.addEventListener('drop', e => {
      const fromId = e.dataTransfer.getData(TAB_MIME);
      if (!fromId) return;
      e.preventDefault(); e.stopPropagation();
      const after = root.classList.contains('drop-after');
      aClearColDrop();
      aMoveColumn(fromId, c.tabId, after);
    });
    aCols.set(tab.id, c);
    return c;
  }
  const aClearColDrop = () => notesEl.querySelectorAll('.acol.drop-before, .acol.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
  function aMoveColumn(fromId, toId, after) {
    if (fromId === toId) return;
    const from = state.tabs.findIndex(t => t.id === fromId);
    if (from < 0 || !tabById(toId)) return;
    const [m] = state.tabs.splice(from, 1);
    let to = state.tabs.findIndex(t => t.id === toId);
    if (after) to++;
    state.tabs.splice(to, 0, m);
    save(); renderPanel(); renderTabs();
  }
  function aRenameCol(c) {
    const tab = tabById(c.tabId); if (!tab || !c.name.isConnected) return;
    if (isCompany() && !companyReady()) return;
    const inp = document.createElement('input'); inp.className = 'aname-in'; inp.value = tab.name; inp.maxLength = 24; inp.spellcheck = false;
    inp.setAttribute('aria-label', 'Sütun adı');
    c.head.draggable = false;
    c.name.replaceWith(inp);
    focusEl(inp).then(() => inp.select());
    let done = false;
    const finish = ok => {
      if (done) return; done = true;
      const v = inp.value.trim();
      if (ok && v && v !== tab.name) { tab.name = v; save(); }
      if (inp.isConnected) inp.replaceWith(c.name);
      c.head.draggable = true;
      renderTabs(); refreshNotes();
    };
    inp.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    };
    inp.onblur = () => finish(true);
    inp.onmousedown = e => e.stopPropagation();
  }
  function makeAddCol() {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'acol-add';
    b.innerHTML = Icons.svg('plus') + '<span>Sütun ekle</span>';
    b.title = 'Yeni sütun (yeni sekme)';
    b.onclick = () => aAddColumn();
    return b;
  }
  function aAddColumn() {
    if (isCompany() && !companyReady()) return;
    askName(isCompany() ? 'Yeni ekip sütunu' : 'Yeni sütun', '', v => {
      const used = state.tabs.map(t => tone(t.color));
      const color = COLORS.find(c => !used.includes(c)) || COLORS[state.tabs.length % COLORS.length];
      const t = { id: uid(), name: v, color, notes: [] };
      const onPage = !!pageId() && aView === 'all' && !special;
      state.tabs.push(t); state.active = t.id; save();
      view = 'notes'; aView = 'all'; special = null;
      if (onPage) setPageId(t.id);
      renderPanel(); renderTabs();
      requestAnimationFrame(() => { const c = aCols && aCols.get(t.id); if (c) c.root.scrollIntoView({ inline: 'nearest', block: 'nearest' }); });
    });
    const inp = modal.querySelector('input'); if (inp) inp.placeholder = 'Sütun adı';
  }
  function updateAppColHead(c, tab) {
    c.root.style.setProperty('--colc', tone(tab.color));
    c.name.textContent = tab.name;
    c.root.setAttribute('aria-label', tab.name);
    c.root.classList.toggle('all-done', tabAllDone(tab));
  }
  function ensureAppCols() {
    if (notesEl.dataset.mode !== 'cols' || !aCols) {
      notesEl.textContent = ''; notesEl.dataset.mode = 'cols';
      aCols = new Map(); aAddEl = null; aEmptyEl = null; aPg = null;
    }
    notesEl.classList.remove('alist-page');
    const ids = new Set(state.tabs.map(t => t.id));
    for (const [id, c] of aCols) if (!ids.has(id)) { c.root.remove(); aCols.delete(id); }
    const want = state.tabs.map(t => (aCols.get(t.id) || makeAppCol(t)).root);
    if (!aAddEl) aAddEl = makeAddCol();
    aAddEl.hidden = aView !== 'all';
    want.push(aAddEl);
    bPlace(notesEl, aEmptyEl && aEmptyEl.isConnected ? [aEmptyEl, ...want] : want);
  }
  function aEmpty(kind) {
    if (!kind) { if (aEmptyEl) { aEmptyEl.remove(); aEmptyEl = null; } return; }
    if (!aEmptyEl) { aEmptyEl = document.createElement('div'); aEmptyEl.className = 'empty aempty'; }
    const text = {
      none: isCompany() ? '<b>Ekip panosu boş.</b><br>İlk sütunu ekle; ekipteki herkes görecek.' : '<b>Henüz sütun yok.</b><br>İlk sütunu ekleyerek başla.',
      urgent: '<b>Acil işaretli açık kart yok.</b><br>Kartın bayrak düğmesiyle ya da <b>⋯</b> menüsünden işaretle.',
      mine: '<b>Sana atanmış açık kart yok.</b><br>Kartın <b>⋯</b> menüsü › Kişi ve son tarih.',
      today: '<b>Bugün için kart yok.</b><br>Son tarihi ya da hatırlatıcısı bugün olan (ya da geçmiş) açık kartlar burada görünür.',
      search: '<b>Eşleşen kart yok.</b>'
    }[kind] || '';
    if (aEmptyEl.dataset.kind !== kind) { aEmptyEl.innerHTML = text; aEmptyEl.dataset.kind = kind; }
    if (notesEl.firstChild !== aEmptyEl) notesEl.prepend(aEmptyEl);
  }
  function renderAppBoard() {
    if (bDrag || bPressing) { bQueued = true; return; }
    bQueued = false;
    ensureAppCols();
    const next = new Map(), card = themeCard();
    const filtering = aFiltering();
    let shownAll = 0, total = 0;
    for (const tab of state.tabs) {
      const c = aCols.get(tab.id); if (!c) continue;
      updateAppColHead(c, tab);
      // açık kartlar, altında katlanan bitenler (arama/etiket süzerken bitenler de açılır)
      const showDone = aFoldOpen.has(tab.id) || aSearching();
      let shown = 0, doneShown = 0;
      const act = [], fin = [];
      for (const n of aSort(tab)) {
        const el = cardFor(n, tab, false, next, card);
        el.classList.toggle('aopen', aOpenCards.has(n.id));
        const doneN = isComplete(n), hide = !aMatches(n);
        el.classList.toggle('filtered', hide);
        el.classList.toggle('folded', doneN && !showDone);
        if (!hide) { if (doneN) doneShown++; else shown++; }
        (doneN ? fin : act).push(el);
      }
      c.fold.hidden = !doneShown;
      c.fold.classList.toggle('open', showDone);
      c.fold.setAttribute('aria-expanded', yes(showDone));
      c.fold.title = showDone ? 'Biten kartları katla' : 'Biten kartları göster';
      c.foldN.textContent = doneShown;
      bPlace(c.list, [...act, c.fold, ...fin]);
      const els = act.length + fin.length;
      shownAll += shown + doneShown; total += els;
      c.count.textContent = shown || '';
      c.count.title = `${shown} açık kart` + (doneShown ? ` · ${doneShown} biten` : '');
      c.root.classList.toggle('collapsed', aCollapsed.has(tab.id) && aView === 'all' && !aSearching());
      c.root.classList.toggle('vhide', aView !== 'all' && !shown);
      c.list.classList.toggle('empty', !els);
      c.list.classList.toggle('none', filtering && !shown && !doneShown && els > 0);
      c.foot.hidden = aView === 'today';
    }
    cardCache = next;
    aEmpty(!state.tabs.length ? 'none' : aView !== 'all' && !shownAll ? aView : filtering && total && !shownAll ? 'search' : '');
    bRenderTags({ notes: state.tabs.flatMap(t => t.notes) });
    aClipSoon();
  }
  // ---- sütun sayfası: kartlar durumlarına göre üç bölümde (Yapılıyor, Yapılacak, Bitti), her bölümde yan yana ----
  // Kartı bir bölüme sürükleyince durumu değişir (durum panosundaki gibi). Genişlik: Ayarlar › Sütun genişliği.
  const ST_LABEL = { todo: 'Yapılacak', doing: 'Yapılıyor', done: 'Bitti' };
  function makeAppPage() {
    const root = document.createElement('section'); root.className = 'apage';
    const mkSec = (st, foldable) => {
      const sec = document.createElement('div'); sec.className = 'apsec'; sec.dataset.st = st;
      const head = document.createElement(foldable ? 'button' : 'div');
      head.className = foldable ? 'afold apshead' : 'apshead';
      if (foldable) head.type = 'button';
      head.innerHTML = (foldable ? Icons.svg('chev') : '') + '<i class="stdot"></i><span class="l"></span><span class="n"></span>';
      head.querySelector('.l').textContent = ST_LABEL[st];
      const grid = document.createElement('div'); grid.className = 'alist agrid' + (st === 'done' ? ' adone' : st === 'doing' ? ' adoing' : ''); grid.dataset.st = st;
      sec.append(head, grid);
      return { st, root: sec, head, n: head.querySelector('.n'), grid };
    };
    const doing = mkSec('doing'), todo = mkSec('todo'), done = mkSec('done', true);
    doing.grid.dataset.empty = 'Üzerinde çalıştığın kartı buraya sürükle';
    const add = document.createElement('button'); add.type = 'button'; add.className = 'agadd';
    add.innerHTML = Icons.svg('plus') + '<span>Kart ekle</span>'; add.title = 'Yeni kart (Ctrl+N)';
    const none = document.createElement('div'); none.className = 'apnone'; none.hidden = true;
    root.append(doing.root, todo.root, none, done.root);
    const pg = { root, secs: [doing, todo, done], doing, todo, done, add, none, tabId: null };
    add.onclick = () => aAddCard(tabById(pg.tabId));
    done.head.onclick = () => {
      if (aFoldOpen.has(pg.tabId)) aFoldOpen.delete(pg.tabId); else aFoldOpen.add(pg.tabId);
      lsSave('sidenote-fold-open', aFoldOpen); refreshNotes();
    };
    none.onclick = e => { if (e.target.closest('[data-act="all"]')) appSetView('all'); };
    return pg;
  }
  function renderAppPage(tab) {
    if (bDrag || bPressing) { bQueued = true; return; }
    bQueued = false;
    if (notesEl.dataset.mode !== 'grid' || !aPg) {
      notesEl.textContent = ''; notesEl.dataset.mode = 'grid';
      aCols = null; aAddEl = null; aEmptyEl = null;
      aPg = makeAppPage(); notesEl.appendChild(aPg.root);
    }
    notesEl.classList.remove('alist-page');
    if (aPg.tabId !== tab.id) { aPg.tabId = tab.id; notesEl.scrollTop = 0; }
    aPg.root.dataset.tab = tab.id;
    aPg.root.style.setProperty('--colc', tone(tab.color));
    aPg.root.setAttribute('aria-label', tab.name);
    const next = new Map(), card = themeCard();
    const searching = aSearching(), showDone = aFoldOpen.has(tab.id) || searching;
    const parts = { doing: [], todo: [], done: [] }, cnt = { doing: 0, todo: 0, done: 0 };
    for (const n of aSort(tab)) {
      const el = cardFor(n, tab, false, next, card);
      el.classList.toggle('aopen', aOpenCards.has(n.id));
      const st = colKey(n), hide = !aMatches(n);
      el.classList.toggle('filtered', hide);
      el.classList.toggle('folded', st === 'done' && !showDone);
      if (!hide) cnt[st]++;
      parts[st].push(el);
    }
    cardCache = next;
    aPg.add.hidden = searching;
    bPlace(aPg.doing.grid, parts.doing);
    bPlace(aPg.todo.grid, [...parts.todo, aPg.add]);
    bPlace(aPg.done.grid, parts.done);
    for (const sc of aPg.secs) sc.n.textContent = cnt[sc.st];
    // ararken boş bölümler görünmez; Bitti katlıyken yalnız başlığı (karta bırakılabilir)
    aPg.doing.root.hidden = searching && !cnt.doing;
    aPg.todo.root.hidden = searching && !cnt.todo;
    aPg.done.root.hidden = searching && !cnt.done;
    aPg.done.head.classList.toggle('open', showDone);
    aPg.done.head.setAttribute('aria-expanded', yes(showDone));
    aPg.done.head.title = showDone ? 'Biten kartları katla' : 'Biten kartları göster (kartı buraya bırakınca biter)';
    aPg.done.grid.hidden = !cnt.done || !showDone;
    // arama bu sütunda bir şey bulmadı: öteki sütunlarda varsa oraya geç
    let msg = '';
    if (searching && !cnt.doing && !cnt.todo && !cnt.done) {
      const others = state.tabs.filter(t => t !== tab).reduce((m, t) => m + t.notes.filter(bMatches).length, 0);
      msg = '<b>Bu sütunda eşleşen kart yok.</b>' + (others ? `<br><button type="button" class="linkbtn" data-act="all">Öteki sütunlarda ${others} kart var · göster</button>` : '');
    }
    if (aPg.none.dataset.msg !== msg) { aPg.none.innerHTML = msg; aPg.none.dataset.msg = msg; }
    aPg.none.hidden = !msg;
    bRenderTags({ notes: tab.notes });
    aClipSoon();
  }
  // kartın durumu (Yapılacak / Yapılıyor / Bitti); geri alınabilir
  const noteLabel = n => (String(n.text || '').split('\n').map(l => l.replace(/^\s*\[[ xX]?\]\s*/, '').trim()).find(Boolean) || 'Kart').slice(0, 40);
  function aSetStatus(note, st, opts = {}) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); refreshNotes(); return false; }
    const was = colKey(note);
    if (was === st) return false;
    const prev = { col: note.col, done: note.done, text: note.text };
    if (st === 'done') bSetComplete(note, true); else if (was === 'done') bSetComplete(note, false);
    const cv = COLVAL[st]; if (cv) note.col = cv; else delete note.col;
    if (opts.order) opts.order();
    saveNow(); refreshNotes(); renderTabs();
    toast(`“${noteLabel(note)}”: ${ST_LABEL[st]}`, 'Geri al', () => {
      note.text = prev.text;
      if (prev.done) note.done = prev.done; else delete note.done;
      if (prev.col) note.col = prev.col; else delete note.col;
      saveNow(); refreshNotes(); renderTabs();
    }, 7000);
    return true;
  }
  // sayfada bırakılan kart: durumu bölüme göre; sıra sayfadaki gibi (Yapılıyor ve Yapılacak tek sırada, Bitti ardından)
  function aPageDrop(d, tab) {
    const ids = g => [...g.children].map(x => x.dataset.id).filter(Boolean);
    const st = d.secOnly || d.el.parentNode.dataset.st || d.fromSt;
    let active = [...ids(aPg.doing.grid), ...ids(aPg.todo.grid)], fin = ids(aPg.done.grid);
    if (d.secOnly) { active = active.filter(id => id !== d.note.id); fin = fin.filter(id => id !== d.note.id); }
    const order = () => [...active, ...fin].forEach((id, i) => { const m = tab.notes.find(x => x.id === id); if (m && m.pos !== i + 1) m.pos = i + 1; });
    if (st !== d.fromSt) { aSetStatus(d.note, st, { order: d.secOnly ? null : order }); return; }
    const now = d.el.parentNode ? ids(d.el.parentNode) : [];
    if (now.length === d.fromOrder.length && now.every((id, i) => id === d.fromOrder[i])) { refreshNotes(); return; }
    if (lockedBy(d.note)) { toast(lockedBy(d.note) + ' bu notu düzenliyor'); refreshNotes(); return; }
    order(); saveNow(); refreshNotes(); renderTabs();
  }
  // uzun kart sütunda kısaltılır (tıklayınca bütünü açılır). Önce hepsi ölçülür, sonra işaretlenir:
  // ölçüm ve değişiklik iç içe olursa her kartta sayfa yeniden hesaplanır.
  let aClipQueued = false;
  function aClipSoon() { if (aClipQueued) return; aClipQueued = true; requestAnimationFrame(() => { aClipQueued = false; aClip(); }); }
  // kısaltma sınırı: 9 satır (app.css'teki max-height ile aynı)
  const clipLimit = b => { const cs = getComputedStyle(b); return parseFloat(cs.fontSize) * (parseFloat(cs.getPropertyValue('--lh')) || 1.5) * 9; };
  function aClip() {
    const mode = notesEl.dataset.mode;
    if (mode !== 'cols' && mode !== 'grid') return;
    const cards = [];
    for (const list of notesEl.querySelectorAll('.alist')) {
      const off = !!list.closest('.acol.collapsed') || list.hidden;
      for (const el of list.children) if (el.classList.contains('note')) cards.push([el, off]);
    }
    for (const [el] of cards) {   // önce yaz: açık bırakılan kartlar tam boy
      const open = !!(el._note && aOpenCards.has(el._note.id));
      if (el.classList.contains('aopen') !== open) el.classList.toggle('aopen', open);
    }
    const want = [];
    for (const [el, off] of cards) {   // sonra ölç
      if (off || el.classList.contains('editing') || el.classList.contains('filtered') || el.classList.contains('folded')) { want.push([el, null]); continue; }
      const b = el.querySelector(':scope > .note-body');
      if (!b) { want.push([el, false]); continue; }
      want.push([el, el.classList.contains('aopen') ? b.scrollHeight > clipLimit(b) + 4 : b.scrollHeight > b.clientHeight + 4]);
    }
    for (const [el, long] of want) {   // en son işaretle
      if (long === null) { if (el.classList.contains('clipped')) el.classList.remove('clipped'); continue; }
      const clip = long && !el.classList.contains('aopen');
      if (el.classList.contains('clipped') !== clip) el.classList.toggle('clipped', clip);
      if (el.classList.contains('long') !== long) el.classList.toggle('long', long);
      if (long) cardExpander(el);
    }
  }
  // uzun kartın altında: "Devamı" açar, "Daralt" kısaltır (seçim kalıcı)
  function cardExpander(el) {
    let x = el._aexp;
    if (!x) {
      x = document.createElement('button'); x.type = 'button'; x.className = 'aexp';
      x.onclick = e => {
        e.stopPropagation();
        const n = el._note; if (!n) return;
        const open = !el.classList.contains('aopen');
        setCardOpen(n.id, open);
        el.classList.toggle('aopen', open);
        aClip();
        if (!open) el.scrollIntoView({ block: 'nearest' });
      };
      el._aexp = x;
    }
    const b = el.querySelector(':scope > .note-body');
    if (b && b.nextSibling !== x) b.after(x);
    const open = el.classList.contains('aopen'), label = open ? 'Daralt' : 'Devamı';
    if (x.dataset.label !== label) {
      x.innerHTML = Icons.svg('chev') + '<span>' + label + '</span>'; x.dataset.label = label;
      x.title = open ? 'Kartı kısalt' : 'Kartın hepsini göster (sen daraltana kadar açık kalır)';
      x.setAttribute('aria-expanded', yes(open));
    }
    return x;
  }
  function aAddCard(tab, text = '', style = null, edit = true) {
    if (!tab) { toast('Önce bir sütun ekle'); return null; }
    if (isCompany() && !companyReady()) return null;
    if (special) special = null;
    bClearFilter(true); $('aFindInput').value = ''; $('aFind').classList.remove('has');
    const pos = tab.notes.filter(hasPos).reduce((m, n) => Math.max(m, n.pos), 0) + 1;
    const extra = { pos };
    if (aView === 'urgent') extra.urgent = true;
    else if (aView === 'mine' && myName()) extra.who = myName();
    else if (aView === 'today') aView = 'all';
    state.active = tab.id;
    const n = addNote(tab, text, edit, style, extra);
    if (!edit) { renderPanel(); toast(`“${tab.name}” sütununa eklendi`); }
    requestAnimationFrame(() => { const el = notesEl.querySelector(`.note[data-id="${CSS.escape(n.id)}"]`); if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    return n;
  }

  // ---- kart sürükleme: sütun içinde sıra, sütunlar arasında sekme değiştirir ----
  function aStartDrag(p) {
    if (!p.el.isConnected) return false;
    if (lockedBy(p.note)) { toast(lockedBy(p.note) + ' bu notu düzenliyor'); return false; }
    hideMenus();
    const ae = document.activeElement;
    if (ae && ae !== body && ae.blur) ae.blur();       // yazılan not bitsin
    if (!p.el.isConnected || !p.tab.notes.includes(p.note)) return false;
    const col = p.el.closest('.acol, .apage'); if (!col) return false;
    const r = p.el.getBoundingClientRect();
    const ghost = p.el.cloneNode(true);
    ghost.classList.add('ghost'); ghost.classList.remove('editing');
    ghost.style.width = r.width + 'px'; ghost.style.height = Math.min(r.height, 360) + 'px';
    body.appendChild(ghost);
    const list = p.el.parentNode;
    bDrag = { ...p, app: true, ghost, dx: p.x - r.left, dy: Math.min(p.y - r.top, 300), raf: 0, v: 0, hv: 0, list: null,
      fromTab: col.dataset.tab, fromOrder: [...list.children].map(x => x.dataset.id), home: list, side: null, movedAt: 0,
      fromSt: colKey(p.note), secOnly: null };
    p.el.classList.add('placeholder');
    body.classList.add('bdragging');
    return true;
  }
  function aColAt(x) {
    let best = null, dist = Infinity;
    for (const c of aCols.values()) {
      if (c.root.classList.contains('vhide') || c.root.classList.contains('collapsed') || !c.root.isConnected) continue;
      const r = c.root.getBoundingClientRect();
      const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      if (d < dist) { dist = d; best = c; }
    }
    return best;
  }
  // soldaki menüde bir sütunun adı: kart oraya bırakılınca o sütuna taşınır
  function aSideTarget(x, y, fromTab) {
    const box = tabsEl.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
    for (const r of tabsEl.querySelectorAll('.side-row.atabrow')) {
      if (r.dataset.tab === fromTab) continue;
      const b = r.getBoundingClientRect();
      if (y >= b.top && y < b.bottom) return r;
    }
    return null;
  }
  const aClearSideDrop = () => tabsEl.querySelectorAll('.side-row.atabrow.drop').forEach(r => r.classList.remove('drop'));
  function aMoveDrag(x, y) {
    const d = bDrag; if (!d) return;
    d.x = x; d.y = y;
    const side = aSideTarget(x, y, d.fromTab);
    if (side !== d.side) { aClearSideDrop(); if (side) side.classList.add('drop'); d.side = side; }
    // menüdeki bir adın üstündeyken kart, tutulduğu noktanın çevresinde küçülür
    d.ghost.classList.toggle('to-side', !!side);
    d.ghost.style.transformOrigin = `${Math.round(d.dx)}px ${Math.round(d.dy)}px`;
    d.ghost.style.transform = `translate(${Math.round(x - d.dx)}px, ${Math.round(y - d.dy)}px) rotate(2deg)${side ? ' scale(.45)' : ''}`;
    if (side) { d.v = d.hv = 0; return; }
    if (notesEl.dataset.mode === 'grid') { aMoveGrid(d, x, y); return; }
    if (!aCols) return;
    const c = aColAt(x); if (!c) return;
    for (const o of aCols.values()) o.root.classList.toggle('over', o === c);
    const list = c.list;
    const next = bCardBelow(list, y, d.el);
    if (next) { if (d.el.nextSibling !== next || d.el.parentNode !== list) list.insertBefore(d.el, next); }
    else if (d.el.parentNode !== list || d.el.nextSibling) list.appendChild(d.el);
    // sütunun üst / alt kenarında dikey, panonun sol / sağ kenarında yatay kendiliğinden kaydır
    const r = list.getBoundingClientRect(), edge = 40;
    const v = y < r.top + edge ? -(r.top + edge - y) / 3 : y > r.bottom - edge ? (y - r.bottom + edge) / 3 : 0;
    const R = notesEl.getBoundingClientRect(), hedge = 70;
    const hv = x < R.left + hedge ? -(R.left + hedge - x) / 3 : x > R.right - hedge ? (x - R.right + hedge) / 3 : 0;
    d.v = Math.max(-24, Math.min(24, Math.round(v))); d.hv = Math.max(-28, Math.min(28, Math.round(hv))); d.list = list;
    if ((d.v || d.hv) && !d.raf) d.raf = requestAnimationFrame(aStepScroll);
  }
  // sayfada: imlecin altındaki bölüm (Yapılıyor / Yapılacak / Bitti) kartın yeni durumu olur;
  // bölümün içinde kartın soluna gelince önüne, sağına gelince arkasına geçer (satır satır sıra)
  function aMoveGrid(d, x, y) {
    if (!aPg) return;
    let sec = null;
    for (const sc of aPg.secs) {
      if (sc.root.hidden) continue;
      const r = sc.root.getBoundingClientRect();
      if (x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 6 && y <= r.bottom + 6) { sec = sc; break; }
    }
    for (const sc of aPg.secs) sc.root.classList.toggle('over', sc === sec && sc.st !== d.fromSt);
    const now = performance.now();
    if (sec && sec.grid.hidden) d.secOnly = sec.st;   // katlı Bitti: başlığına bırakılır
    else {
      d.secOnly = null;
      const grid = sec ? sec.grid : d.el.parentNode;
      if (grid && grid !== d.el.parentNode && now - d.movedAt > 60) {
        grid.insertBefore(d.el, grid === aPg.todo.grid ? aPg.add : null);
        d.movedAt = now;
      } else if (grid && now - d.movedAt > 60) {
        let target = null, after = false, last = null;
        for (const el of grid.children) {
          if (!el.classList.contains('note') || el.classList.contains('filtered') || el.classList.contains('folded')) continue;
          last = el;
          if (el === d.el) continue;
          const r = el.getBoundingClientRect();
          if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) { target = el; after = x > r.left + r.width / 2; break; }
        }
        let ref;
        if (target) ref = after ? target.nextSibling : target;
        else if (last && last !== d.el) {
          // son kartın sağında ya da altında: en sona
          const r = last.getBoundingClientRect();
          if (y > r.bottom + 6 || (y >= r.top && x > r.right + 6)) ref = last.nextSibling;
        }
        if (ref !== undefined && ref !== d.el && d.el.nextSibling !== ref) { grid.insertBefore(d.el, ref); d.movedAt = now; }
      }
    }
    // pencerenin üst / alt kenarında kendiliğinden kaydır
    const R = notesEl.getBoundingClientRect(), edge = 50;
    const v = y < R.top + edge ? -(R.top + edge - y) / 3 : y > R.bottom - edge ? (y - R.bottom + edge) / 3 : 0;
    d.v = Math.max(-24, Math.min(24, Math.round(v))); d.hv = 0; d.list = notesEl;
    if (d.v && !d.raf) d.raf = requestAnimationFrame(aStepScroll);
  }
  function aStepScroll() {
    const d = bDrag; if (!d) return;
    d.raf = 0;
    let moved = false;
    if (d.v && d.list) { const b = d.list.scrollTop; d.list.scrollTop += d.v; moved = d.list.scrollTop !== b; }
    if (d.hv) { const b = notesEl.scrollLeft; notesEl.scrollLeft += d.hv; moved = moved || notesEl.scrollLeft !== b; }
    if (moved) aMoveDrag(d.x, d.y);
  }
  function aEndDrag(cancel) {
    const d = bDrag; if (!d) return;
    bDrag = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.el.classList.remove('placeholder');
    body.classList.remove('bdragging');
    if (aCols) for (const o of aCols.values()) o.root.classList.remove('over');
    aClearSideDrop();
    if (d.side && !cancel) {
      const to = tabById(d.side.dataset.tab), from = tabById(d.fromTab);
      bQueued = false;
      if (to && from && to !== from && from.notes.includes(d.note)) aSendToTab(d.note, from, to);
      else refreshNotes();
      return;
    }
    if (aPg) for (const sc of aPg.secs) sc.root.classList.remove('over');
    const colEl = d.el.closest('.acol, .apage');
    const to = colEl && tabById(colEl.dataset.tab), from = tabById(d.fromTab);
    if (cancel || !to || !from || !from.notes.includes(d.note)) { bQueued = false; refreshNotes(); return; }
    if (colEl.classList.contains('apage') && aPg) { bQueued = false; aPageDrop(d, to); return; }
    const order = [...d.el.parentNode.children].map(x => x.dataset.id).filter(Boolean);
    if (to === from && order.length === d.fromOrder.length && order.every((id, i) => id === d.fromOrder[i])) { bQueued = false; refreshNotes(); return; }
    bQueued = false;
    aMoveCard(d.note, from, to, order);
  }
  function aMoveCard(note, from, to, order) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); refreshNotes(); return; }
    if (from !== to) { from.notes = from.notes.filter(n => n !== note); to.notes.push(note); }
    order.forEach((id, i) => { const m = to.notes.find(x => x.id === id); if (m) m.pos = i + 1; });
    state.active = to.id;
    saveNow(); refreshNotes(); renderTabs();
  }
  // soldaki menüde bir sütunun adına bırakılan kart: o sütunun sonuna (geri alınabilir)
  function aSendToTab(note, from, to) {
    if (lockedBy(note)) { toast(lockedBy(note) + ' bu notu düzenliyor'); refreshNotes(); return; }
    const had = hasPos(note), old = note.pos;
    note.pos = to.notes.filter(hasPos).reduce((m, n) => Math.max(m, n.pos), 0) + 1;
    from.notes = from.notes.filter(n => n !== note); to.notes.push(note);
    saveNow(); refreshNotes(); renderTabs();
    toast(`“${to.name}” sütununa taşındı`, 'Geri al', () => {
      if (!to.notes.includes(note)) return;
      to.notes = to.notes.filter(n => n !== note); from.notes.push(note);
      if (had) note.pos = old; else delete note.pos;
      saveNow(); refreshNotes(); renderTabs();
    });
  }
  // sayfanın başlığına çift tıkla: sütunu yeniden adlandır
  function aRenameTitle() {
    const tab = curPage(); if (!tab) return;
    if (isCompany() && !companyReady()) return;
    const h = $('aTitle'); if (h.querySelector('input')) return;
    const inp = document.createElement('input'); inp.className = 'atitle-in'; inp.value = tab.name; inp.maxLength = 24; inp.spellcheck = false;
    inp.setAttribute('aria-label', 'Sütun adı');
    h.textContent = ''; h.appendChild(inp);
    focusEl(inp).then(() => inp.select());
    let done = false;
    const finish = ok => {
      if (done) return; done = true;
      const v = inp.value.trim();
      if (ok && v && v !== tab.name) { tab.name = v; save(); }
      inp.remove();
      renderTabs(); renderAppBar(false);
    };
    inp.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    };
    inp.onblur = () => finish(true);
  }
  // panonun boş yerinde tekerlek: yana kaydır (sütunun içinde dikey kalır)
  // panoda tekerlek: kartın ya da düğmenin üstündeyken de sütunlar arasında yana kayar.
  // Düzenlenen kartın sütununda aşağı-yukarı kayar; Shift+tekerlek imlecin altındaki sütunu aşağı-yukarı kaydırır.
  // Pano yana taşmıyorsa (bütün sütunlar sığıyorsa) tekerlek sütunu aşağı-yukarı kaydırır.
  notesEl.addEventListener('wheel', e => {
    if (!APP || e.ctrlKey || notesEl.dataset.mode !== 'cols') return;
    if (!e.shiftKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;   // dokunmatik yüzeyde yana kaydırma: tarayıcı kaydırır
    const dy = e.deltaY || (e.shiftKey ? e.deltaX : 0);
    if (!dy) return;
    const list = e.target.closest ? e.target.closest('.alist') : null;
    if (list && editing && editing.el && list.contains(editing.el)) return;   // düzenlenen kartın sütunu
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? notesEl.clientWidth : 1;
    if (e.shiftKey) {
      if (!list || list.scrollHeight <= list.clientHeight + 1) return;
      e.preventDefault(); list.scrollTop += dy * unit;
      return;
    }
    if (notesEl.scrollWidth <= notesEl.clientWidth + 1) return;
    e.preventDefault();
    notesEl.scrollLeft += dy * unit;
  }, { passive: false });

  function startApp() {
    body.classList.add('app-mode');
    document.title = 'NomadApp';
    let last = null; try { last = localStorage.getItem('sidenote-space'); } catch {}
    if (last === 'company' || last === 'icons' || last === 'picons') setSpace(last, true);
    // sekme menüsü uygulamada sütun menüsü
    const tb = tabMenu.querySelector('[data-act="board"]'); if (tb && tb.lastChild) tb.lastChild.textContent = 'Durum panosunda aç';
    const td = tabMenu.querySelector('[data-act="delete"]'); if (td && td.lastChild) td.lastChild.textContent = 'Sütunu sil';
    const fi = $('aFindInput');
    fi.addEventListener('input', () => { bFilter.q = lowTr(fi.value).trim(); $('aFind').classList.toggle('has', !!fi.value); refreshNotes(); });
    fi.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      if (fi.value) { fi.value = ''; bFilter.q = ''; $('aFind').classList.remove('has'); refreshNotes(); } else fi.blur();
    });
    $('aFindClear').onmousedown = e => e.preventDefault();
    $('aFindClear').onclick = () => { fi.value = ''; bFilter.q = ''; $('aFind').classList.remove('has'); refreshNotes(); fi.focus(); };
    $('aProf').onclick = () => openSettings('team');
    body.dataset.colw = colW();
    $('aTpl').onclick = e => openTemplateMenu(e.currentTarget);
    $('aAddCol').onclick = () => aAddColumn();
    $('aViewChip').onclick = () => appSetView('all');
    $('aUp').onclick = () => appSetView('all');
    $('aAddCard').onclick = () => aAddCard(curPage());
    $('aPageMore').onclick = e => { const pg = curPage(); if (!pg) return; const r = e.currentTarget.getBoundingClientRect(); openTabMenu(pg.id, r.right - 222, r.bottom + 6); };
    $('aTitle').ondblclick = () => aRenameTitle();
    // sayfada kartlar pencere genişliğine yayılır: boy değişince uzun kartlar yeniden ölçülsün
    addEventListener('resize', () => { if (notesEl.dataset.mode === 'grid') aClipSoon(); });
    // pencere arkaya geçti: yarım kalan sürüklemeyi bırak
    addEventListener('blur', () => { if (bDrag) (bDrag.app ? aEndDrag : bEndDrag)(true); if (bPressing) { bPressing = null; bStopPress(); bFlush(); } });
    applySpaceUi();
    applyUpdateDot();
    applyTheme();
    KenarRender.applyFont(document, fonts().panelFamily, fonts().panelSize);
    openPanel();
    switchedHint();
  }

  $('newTpl').onclick = e => openTemplateMenu(e.currentTarget);
  // son tarihi geçen kart kırmızıya dönsün (dakikada bir)
  let lateSig = '';
  setInterval(() => {
    if (!panelOpen || editing || view !== 'notes') return;
    const sig = state.tabs.map(t => t.notes.filter(isLate).map(n => n.id).join()).join('|');
    if (sig !== lateSig) { const first = !lateSig && !sig; lateSig = sig; if (!first) refreshNotes(); }
  }, 60000);

  // ---------- başlangıç ----------
  (async () => {
    const [d, s, l] = await Promise.all([api.getData(), api.getSettings(), api.getLayout()]);
    if (d && Array.isArray(d.tabs)) state = d;
    else state = { tabs: [{ id: uid(), name: 'Notlar', color: COLORS[0], notes: [] }], active: null };
    spaces.personal = state;
    if (api.companyGet) { try { const st = await api.companyGet(); if (st && !st.error) company = st; } catch {} }
    settings = s || {}; layout = l || layout;
    pinned = settings.panelPinned !== false;
    if (BOARD) { startBoard(); return; }
    if (APP) { startApp(); return; }
    let last = null; try { last = localStorage.getItem('sidenote-space'); } catch {}
    if (last === 'company' || last === 'icons') setSpace(last, true);
    applySpaceUi();
    applyUpdateDot();
    applyTheme();
    applyGameBtn(); applyBehindBtn();
    KenarRender.applyFont(document, fonts().panelFamily, fonts().panelSize);
    renderTabs(); refreshLayout();
    setIgnore(true);
    setTimeout(switchedHint, 400);   // uygulama penceresinden geçildiyse: nasıl dönüleceği
  })();
})();
