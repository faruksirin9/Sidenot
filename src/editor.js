// Sidenote — not düzenleyici
// Not her zaman göründüğü gibi düzenlenir: tıklanan yere imleç gelir, sürükleyince seçilir.
// Yapılacaklar yazarken de onay kutusu olarak kalır; kod blokları kod olarak kalır.
// Notun metin biçimi değişmez (ekip, yapışkan not ve Claude aynı biçimi okur):
//   düz satır · [ ] madde · [x] bitmiş madde · ``` ile açılıp ``` ile kapanan kod bloğu
// Ctrl+Z / Ctrl+Y (ya da Ctrl+Shift+Z): geri al / yinele. Geçmiş not başına, uygulama açık kaldıkça saklanır.
(function (global) {
  'use strict';
  const TASK_RE = /^\s*\[([ xX])\]\s?(.*)$/;
  const FENCE_RE = /^\s*```(.*)$/;
  const URL_RE = /https?:\/\/[^\s<>"'`]+/g;
  const CB_ZONE = 24;          // madde satırının solundaki onay kutusu alanı (px; asıl değer CSS'teki sol boşluk)
  const HIST_MAX = 300;               // not başına en fazla adım
  const HIST_NOTE_CHARS = 2e6;        // not başına geçmişte tutulan en fazla karakter (büyük notta daha az adım)
  const HIST_TOTAL_CHARS = 8e6;       // bütün notların geçmişi toplamda
  const histories = new Map();  // geçmiş anahtarı → { stack: [{ text, caret }], idx, chars } — yalnızca düzenlenmiş notlar, en son kullanılan sonda

  // ---------- metin ↔ bloklar ----------
  function parse(text) {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const f = lines[i].match(FENCE_RE);
      if (f) {
        const body = [];
        let j = i + 1;
        while (j < lines.length && !FENCE_RE.test(lines[j])) body.push(lines[j++]);
        out.push({ type: 'code', lang: f[1].trim(), text: body.join('\n') });
        i = j;          // kapanış satırını atla (yoksa metnin sonuna kadar kod)
        continue;
      }
      const m = lines[i].match(TASK_RE);
      out.push(m ? { type: 'task', done: m[1] !== ' ', text: m[2] || '' } : { type: 'line', text: lines[i] });
    }
    return out.length ? out : [{ type: 'line', text: '' }];
  }
  const preOf = b => (b.type === 'task' ? (b.done ? '[x] ' : '[ ] ') : b.type === 'code' ? '```' + (b.lang || '') + '\n' : '');
  const postOf = b => (b.type === 'code' ? (b.text ? '\n```' : '```') : '');
  const serialOf = b => preOf(b) + b.text + postOf(b);
  const serialize = blocks => blocks.map(serialOf).join('\n');

  // ---------- çizim ----------
  const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const uiBr = () => { const b = document.createElement('br'); b.dataset.ui = '1'; return b; };
  // #etiket renkli görünür (metin aynen kalır)
  // #etiket ve @kişi (ekip arkadaşına bahsetme) renkli görünür
  const TOKEN_RE = /(^|[\s(\[{,;:!?])([#@])(\p{L}[\p{L}\p{N}_-]{0,29})(?![\p{L}\p{N}_-])/gu;
  function tagText(parent, s) {
    const R = global.KenarRender;
    if (!R || !R.TAG_RE || (s.indexOf('#') < 0 && s.indexOf('@') < 0)) { parent.appendChild(document.createTextNode(s)); return; }
    const re = TOKEN_RE;
    let last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(s))) {
      const start = m.index + m[1].length;
      if (start > last) parent.appendChild(document.createTextNode(s.slice(last, start)));
      let t;
      if (m[2] === '#') { t = mk('span', 'tag'); t.dataset.tag = R.tagKey(m[3]); t.style.setProperty('--tag', R.tagColor(m[3])); }
      else { t = mk('span', 'mention'); t.dataset.tag = '@' + R.tagKey(m[3]); }
      t.textContent = m[2] + m[3];
      parent.appendChild(t);
      last = start + 1 + m[3].length;
      re.lastIndex = last;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
  }
  function inline(parent, text) {
    // `kod` ve bağlantılar biçimli görünür; metin aynen kalır (ters tırnaklar dahil)
    for (const p of text.split(/(`[^`\n]+`)/g)) {
      if (!p) continue;
      if (/^`[^`\n]+`$/.test(p)) {
        const c = mk('code', 'icode'); c.title = 'Tıkla: kopyala · yazarken Ctrl+tıkla';
        const tick = () => { const t = mk('span', 'tk'); t.textContent = '`'; return t; };   // ters tırnaklar soluk
        c.append(tick(), document.createTextNode(p.slice(1, -1)), tick());
        parent.appendChild(c); continue;
      }
      let last = 0, m;
      URL_RE.lastIndex = 0;
      while ((m = URL_RE.exec(p))) {
        const url = m[0].replace(/[.,;:!?)\]]+$/, '');   // sondaki noktalama bağlantıya dahil değil
        if (m.index > last) tagText(parent, p.slice(last, m.index));
        const a = mk('a', 'lnk'); a.textContent = url; a.dataset.href = url; a.title = 'Tıkla: aç · yazarken Ctrl+tıkla';
        parent.appendChild(a);
        last = m.index + url.length;
        URL_RE.lastIndex = last;
      }
      if (last < p.length) tagText(parent, p.slice(last));
    }
  }
  function blockEl(b) {
    if (b.type === 'code') {
      const box = mk('div', 'blk code'); box.dataset.lang = b.lang || '';
      const tools = mk('div', 'code-tools'); tools.dataset.ui = '1'; tools.contentEditable = 'false';
      const lb = mk('span', 'lang'); lb.textContent = b.lang || 'kod';
      const cp = mk('button', 'code-copy'); cp.type = 'button'; cp.textContent = 'Kopyala'; cp.title = 'Kodu panoya kopyala'; cp.tabIndex = -1;
      tools.append(lb, cp);
      const pre = mk('pre'); pre.spellcheck = false;
      if (b.text) pre.appendChild(document.createTextNode(b.text));
      pre.appendChild(uiBr());     // son boş satır görünsün, boşken imleç yeri olsun
      box.append(tools, pre);
      return box;
    }
    const d = mk('div', 'blk' + (b.type === 'task' ? ' task' + (b.done ? ' done' : '') : ''));
    if (b.text) inline(d, b.text); else d.appendChild(uiBr());
    return d;
  }

  // ---------- DOM okuma ----------
  const isUi = n => n.nodeType === 1 && n.dataset && n.dataset.ui;
  function uiInside(node, stop) {
    for (let n = node; n && n !== stop; n = n.parentNode) if (isUi(n)) return true;
    return false;
  }
  function textWalker(host) {
    return document.createTreeWalker(host, NodeFilter.SHOW_TEXT, {
      acceptNode: t => (uiInside(t.parentNode, host) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
  }
  // bloğun metni: yalnızca metin düğümleri (araç öğeleri ve <br> sayılmaz); iç içe satır öğeleri satır sonu sayılır
  function textOf(host) {
    let s = '';
    const walk = n => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeType === 1 && !isUi(c) && c.tagName !== 'BR') {
          const blockish = c.tagName === 'DIV' || c.tagName === 'P';
          if (blockish && s && !s.endsWith('\n')) s += '\n';
          walk(c);
        }
      }
    };
    walk(host);
    return s.replace(/ /g, ' ').replace(/[​﻿]/g, '');
  }
  const hostOf = blockEl => (blockEl.classList.contains('code') ? (blockEl.querySelector('pre') || blockEl) : blockEl);
  function domBlocks(root) {
    const out = [];
    for (const c of root.children) {
      if (!c.classList.contains('blk')) continue;
      if (c.classList.contains('code')) out.push({ el: c, type: 'code', lang: c.dataset.lang || '', text: textOf(hostOf(c)) });
      else out.push({ el: c, type: c.classList.contains('task') ? 'task' : 'line', done: c.classList.contains('done'), text: textOf(c) });
    }
    return out;
  }
  // köke doğrudan düşen metinleri satıra al (hepsini silip yazınca vb.)
  function normalize(root) {
    let changed = false, cur = null;
    for (const c of [...root.childNodes]) {
      if (c.nodeType === 1 && c.classList.contains('blk')) { cur = null; continue; }
      if (c.nodeType === 3 && !c.nodeValue) { c.remove(); continue; }
      if (c.nodeType === 1 && c.tagName === 'BR') { c.remove(); changed = true; continue; }
      if (c.nodeType === 1 && (c.tagName === 'DIV' || c.tagName === 'P')) {   // tarayıcının açtığı satır
        c.className = 'blk'; c.removeAttribute('style'); cur = null; changed = true; continue;
      }
      if (!cur) { cur = mk('div', 'blk'); root.insertBefore(cur, c); }
      cur.appendChild(c); changed = true;
    }
    if (!root.querySelector(':scope > .blk')) { root.appendChild(blockEl({ type: 'line', text: '' })); changed = true; }
    return changed;
  }

  // satırın görünüm imzası: düz metin parçaları ve biçimli öğeler (kod, bağlantı) sırasıyla
  function sig(el) {
    let s = '', buf = '';
    const flush = () => { if (buf) { s += 't{' + buf + '}'; buf = ''; } };
    for (const c of el.childNodes) {
      if (c.nodeType === 3) buf += c.nodeValue;
      else if (c.nodeType === 1 && c.tagName !== 'BR') { flush(); s += c.tagName + '.' + c.className + (c.dataset && c.dataset.tag ? '#' + c.dataset.tag : '') + '{' + sig(c) + '}'; }
    }
    flush();
    return s;
  }

  // ---------- imleç: DOM konumu ↔ metindeki konum ----------
  function localOffset(host, node, offset) {
    if (uiInside(node, host)) return 0;
    const r = document.createRange();
    r.setStart(host, 0);
    try { r.setEnd(node, offset); } catch { return 0; }
    const tw = textWalker(host);
    let n = 0;
    for (let t = tw.nextNode(); t; t = tw.nextNode()) {
      if (t === node) return n + offset;
      if (r.comparePoint(t, 0) === 1) break;   // bu metin imleçten sonra
      n += t.nodeValue.length;
    }
    return n;
  }
  function pointToGlobal(root, node, offset, known) {
    if (!root.contains(node)) return null;
    const blocks = known || domBlocks(root);
    if (!blocks.length) return 0;
    let bi, local;
    if (node === root) {
      const child = root.childNodes[offset];
      bi = child ? blocks.findIndex(b => b.el === child) : -1;
      if (bi < 0) { bi = blocks.length - 1; local = blocks[bi].text.length; } else local = 0;
    } else {
      let n = node;
      while (n && n.parentNode !== root) n = n.parentNode;
      bi = blocks.findIndex(b => b.el === n);
      if (bi < 0) return null;
      local = localOffset(hostOf(blocks[bi].el), node, offset);
    }
    let g = 0;
    for (let i = 0; i < bi; i++) g += serialOf(blocks[i]).length + 1;
    return g + preOf(blocks[bi]).length + Math.min(local, blocks[bi].text.length);
  }
  function pointIn(blockEl, local) {
    const host = hostOf(blockEl);
    const tw = textWalker(host);
    const nodes = [];
    for (let t = tw.nextNode(); t; t = tw.nextNode()) nodes.push(t);
    let acc = 0;
    for (let i = 0; i < nodes.length; i++) {
      const L = nodes[i].nodeValue.length;
      // sınırda bir sonraki düğüme geç: bağlantının hemen ardına yazılan bağlantıya katılmasın
      if (local < acc + L || (local === acc + L && i === nodes.length - 1)) return [nodes[i], local - acc];
      acc += L;
    }
    const br = [...host.childNodes].find(c => c.nodeType === 1 && c.tagName === 'BR');
    return br ? [host, [...host.childNodes].indexOf(br)] : [host, host.childNodes.length];
  }
  function globalToPoint(root, g) {
    const blocks = domBlocks(root);
    let start = 0;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i], len = serialOf(b).length;
      if (g <= start + len || i === blocks.length - 1) {
        return pointIn(b.el, Math.max(0, Math.min(b.text.length, g - start - preOf(b).length)));
      }
      start += len + 1;
    }
    return [root, 0];
  }

  // geçmişi kaydet: en son kullanılan sona; toplam sınır aşılırsa en eski notların geçmişi bırakılır
  function rememberHist(key, hist) {
    if (!key) return;
    histories.delete(key); histories.set(key, hist);
    let total = 0;
    for (const h of histories.values()) total += h.chars || 0;
    for (const [k, h] of histories) {
      if (total <= HIST_TOTAL_CHARS) break;
      if (h === hist) continue;
      total -= h.chars || 0; histories.delete(k);
    }
  }

  // ---------- düzenleyici ----------
  function create(opts = {}) {
    const root = mk('div', 'note-body ed');
    root.spellcheck = false;
    root.setAttribute('role', 'textbox');
    root.setAttribute('aria-multiline', 'true');
    let text = String(opts.text == null ? '' : opts.text);
    let readOnly = !!opts.readOnly, focused = false, composing = false, dirty = false;
    // önizleme (pano kartı): yazı düzenlenmez ama onay kutuları, bağlantılar çalışır; tıklayınca düzenlemeye geçilir
    let preview = !!opts.preview;
    const editableNow = () => !(readOnly || preview);
    let lastCaret = null, commitT = null;
    const key = opts.historyKey || null;
    // geçmiş yalnızca not düzenlenince saklanır; dışarıdan değişmişse (ekip arkadaşı, Claude) eski geçmiş geçersiz
    let hist = key ? histories.get(key) : null;
    if (!hist || hist.idx < 0 || !hist.stack[hist.idx] || hist.stack[hist.idx].text !== text) {
      if (hist && key) histories.delete(key);
      hist = { stack: [{ text, caret: null }], idx: 0, chars: text.length };
    }

    function draw() {
      root.textContent = '';
      parse(text).forEach(b => root.appendChild(blockEl(b)));
      root.contentEditable = editableNow() ? 'true' : 'false';
      if (opts.onTag) root.dataset.tags = '1';
      root.classList.toggle('empty', !text);
      root.dataset.placeholder = opts.placeholder || '';
    }
    const domText = () => serialize(domBlocks(root));
    function selection(known) {
      const s = getSelection();
      if (!s || !s.rangeCount) return null;
      const r = s.getRangeAt(0);
      if (!root.contains(r.startContainer)) return null;
      const blocks = known || domBlocks(root);
      const a = pointToGlobal(root, r.startContainer, r.startOffset, blocks);
      const b = r.collapsed ? a : pointToGlobal(root, r.endContainer, r.endOffset, blocks);
      if (a == null || b == null) return null;
      return { start: Math.min(a, b), end: Math.max(a, b) };
    }
    function setCaret(g) {
      const [n, o] = globalToPoint(root, Math.max(0, Math.min(g, text.length)));
      const r = document.createRange();
      try { r.setStart(n, o); } catch { r.setStart(root, 0); }
      r.collapse(true);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      lastCaret = g;
    }
    // a..b arasını seç (metindeki konumlar)
    function setRange(a, b) {
      const [n1, o1] = globalToPoint(root, Math.max(0, Math.min(a, text.length)));
      const [n2, o2] = globalToPoint(root, Math.max(0, Math.min(b, text.length)));
      const r = document.createRange();
      try { r.setStart(n1, o1); r.setEnd(n2, o2); } catch { return; }
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      lastCaret = a;
    }
    const trackCaret = known => { if (focused) { const s = selection(known); if (s) lastCaret = s.start; } };
    const emit = kind => { if (opts.onChange) opts.onChange(text, kind); };

    // ---- geçmiş ----
    function pushHist() {
      const s = { text, caret: lastCaret };
      const top = hist.stack[hist.idx];
      if (top && top.text === s.text) { top.caret = s.caret; return; }
      hist.stack.splice(hist.idx + 1);
      hist.stack.push(s);
      let chars = 0;
      for (const x of hist.stack) chars += x.text.length;
      // en eski adımlar: adım sayısı ya da karakter sınırı aşılınca (en az son iki hâl kalır)
      while (hist.stack.length > 2 && (hist.stack.length > HIST_MAX || chars > HIST_NOTE_CHARS)) chars -= hist.stack.shift().text.length;
      hist.chars = chars;
      hist.idx = hist.stack.length - 1;
      rememberHist(key, hist);
    }
    function scheduleCommit() { clearTimeout(commitT); commitT = setTimeout(() => { commitT = null; pushHist(); }, 450); }
    function commitTyping() { if (commitT) { clearTimeout(commitT); commitT = null; pushHist(); } }
    // imleç, değişen yerin sonuna gelir (geri alınan yazının başladığı / geri gelen yazının bittiği yer)
    function changedEnd(from, to) {
      let p = 0;
      const n = Math.min(from.length, to.length);
      while (p < n && from[p] === to[p]) p++;
      let q = 0;
      while (q < n - p && from[from.length - 1 - q] === to[to.length - 1 - q]) q++;
      return to.length - q;
    }
    function restore(s) {
      const from = text;
      text = s.text; draw();
      if (focused) setCaret(changedEnd(from, text));
      dirty = true; emit('undo');
    }
    function undo() { commitTyping(); if (hist.idx <= 0) return false; hist.idx--; restore(hist.stack[hist.idx]); return true; }
    function redo() { commitTyping(); if (hist.idx >= hist.stack.length - 1) return false; hist.idx++; restore(hist.stack[hist.idx]); return true; }

    // ---- metin üzerinden değişiklik: yeniden çiz, imleci koy, geçmişe yaz ----
    function apply(t, caret, kind) {
      commitTyping();
      text = t; draw();
      if (focused && caret != null) setCaret(caret);
      dirty = true;
      pushHist();
      emit(kind || 'edit');
    }
    function blockAt(t, g) {
      const bl = parse(t);
      let start = 0;
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i], len = serialOf(b).length, pre = preOf(b).length;
        if (g <= start + len || i === bl.length - 1) {
          return { i, b, start, len, pre, local: Math.max(0, Math.min(b.text.length, g - start - pre)), blocks: bl };
        }
        start += len + 1;
      }
      return null;
    }

    // İmlecin olduğu satırı (ya da seçili satırları) yapılacak maddesine çevir; hepsi zaten maddeyse
    // düz satıra döndür. Satır başındaki "- " / "* " / "• " işareti madde olurken kalkar.
    function toggleTasks() {
      commitTyping();
      const t = domText();
      const sel = (focused && selection()) || { start: t.length, end: t.length };
      const bl = parse(t);
      let pos = 0;
      const rng = bl.map((b, i) => { const len = serialOf(b).length; const r = { i, b, start: pos, len }; pos += len + 1; return r; });
      const hit = rng.filter(r => r.b.type !== 'code' && r.start <= sel.end && sel.start <= r.start + r.len);
      const at = blockAt(t, sel.start);
      if (!hit.length) {                      // imleç kod bloğunda: bloğun ardına yeni madde
        const end = at ? at.start + at.len : t.length;
        apply(t.slice(0, end) + '\n[ ] ' + t.slice(end), end + 5);
        return true;
      }
      const toPlain = hit.every(r => r.b.type === 'task');
      const nb = bl.map(b => ({ ...b }));
      let shift = 0;                          // imlecin olduğu satırda yazının kayması (kalkan "- " gibi)
      for (const r of hit) {
        if (toPlain) nb[r.i] = { type: 'line', text: r.b.text };
        else if (r.b.type !== 'task') {
          const m = r.b.text.match(/^\s*[-*•]\s+/);
          if (m && r.i === at.i) shift = -Math.min(m[0].length, at.local);
          nb[r.i] = { type: 'task', done: false, text: m ? r.b.text.slice(m[0].length) : r.b.text };
        }
      }
      const nt = serialize(nb);
      const startOf = idx => { let st = 0; for (let i = 0; i < idx; i++) st += serialOf(nb[i]).length + 1; return st; };
      const local = Math.max(0, Math.min(nb[at.i].text.length, at.local + shift));
      apply(nt, startOf(at.i) + preOf(nb[at.i]).length + local);
      // birden çok satır seçiliydiyse seçim kalsın (tekrar basınca geri dönebilsin)
      if (focused && sel.start !== sel.end) {
        const f = hit[0].i, l = hit[hit.length - 1].i;
        setRange(startOf(f) + preOf(nb[f]).length, startOf(l) + preOf(nb[l]).length + nb[l].text.length);
      }
      return true;
    }
    // notun sonuna boş bir madde ekle ve imleci içine koy (sondaki boş satır varsa o madde olur)
    function addTask() {
      commitTyping();
      const t = domText();
      const bl = parse(t), last = bl[bl.length - 1];
      if (last.type === 'task' && !last.text) { setCaret(t.length); return true; }
      const nt = last.type === 'line' && !last.text ? t + '[ ] ' : (t ? t + '\n' : '') + '[ ] ';
      apply(nt, nt.length);
      return true;
    }

    function enter(shift) {
      const sel = selection(); if (!sel) return;
      const t0 = domText();
      let t = t0.slice(0, sel.start) + t0.slice(sel.end);
      const g = sel.start;
      const at = blockAt(t, g); if (!at) return;
      const b = at.b;
      if (b.type === 'code') {
        if (!shift && at.local === b.text.length && b.text.endsWith('\n')) {
          // kod bloğunun sonundaki boş satırda Enter: bloktan çık
          const nb = { ...b, text: b.text.slice(0, -1) };
          const ser = serialOf(nb);
          return apply(t.slice(0, at.start) + ser + '\n' + t.slice(at.start + at.len), at.start + ser.length + 1);
        }
        return apply(t.slice(0, g) + '\n' + t.slice(g), g + 1);
      }
      if (b.type === 'task') {
        if (!shift && !b.text.trim()) {   // boş madde: listeden çık
          return apply(t.slice(0, at.start) + t.slice(at.start + at.pre), at.start);
        }
        const ins = shift ? '\n' : '\n[ ] ';
        return apply(t.slice(0, g) + ins + t.slice(g), g + ins.length);
      }
      const fence = b.text.match(/^\s*```\s*(\S*)\s*$/);
      if (fence && !shift && at.local === b.text.length) {   // ``` yazıp Enter: kod bloğu aç
        const head = '```' + fence[1] + '\n';
        return apply(t.slice(0, at.start) + head + '```' + t.slice(at.start + at.len), at.start + head.length);
      }
      return apply(t.slice(0, g) + '\n' + t.slice(g), g + 1);
    }
    function backspace() {
      const sel = selection(); if (!sel || sel.start !== sel.end) return false;
      const t = domText();
      const at = blockAt(t, sel.start); if (!at || at.local > 0) return false;
      const b = at.b;
      if (b.type === 'task') { apply(t.slice(0, at.start) + t.slice(at.start + at.pre), at.start); return true; }   // onay kutusunu kaldır
      if (b.type === 'code') {
        if (!b.text) apply(t.slice(0, at.start) + t.slice(at.start + at.len), at.start);   // boş kod bloğunu sil
        return true;
      }
      if (at.i === 0) return true;
      const prev = at.blocks[at.i - 1];
      if (prev.type === 'code') {
        if (!b.text) apply(t.slice(0, at.start - 1) + t.slice(at.start + at.len), at.start - 1 - postOf(prev).length);
        return true;
      }
      apply(t.slice(0, at.start - 1) + t.slice(at.start), at.start - 1);   // önceki satırla birleştir
      return true;
    }
    function del() {
      const sel = selection(); if (!sel || sel.start !== sel.end) return false;
      const t = domText();
      const at = blockAt(t, sel.start); if (!at || at.local < at.b.text.length) return false;
      if (at.b.type === 'code') return true;
      const next = at.blocks[at.i + 1];
      if (!next || next.type === 'code') return true;
      const nextStart = at.start + at.len + 1;
      apply(t.slice(0, at.start + at.len) + t.slice(nextStart + preOf(next).length), at.start + at.len);
      return true;
    }
    function insertText(ins) {
      const sel = selection(); if (!sel) return;
      const t = domText();
      apply(t.slice(0, sel.start) + ins + t.slice(sel.end), sel.start + ins.length, 'paste');
    }
    // satır başında "[] ", "[ ] ", "[x] ", "- [ ] " → onay kutusu (maddenin içinde yazılırsa fazlalık silinir)
    const SHORTCUT_RE = /^\s*(?:[-*]\s+)?\[([ xX]?)\]\s/;
    function shortcut(known) {
      // önce yalnızca imlecin olduğu satıra bak: çoğu tuşta tüm notu ayrıştırmaya gerek yok
      const ds = getSelection();
      let n = ds && ds.anchorNode;
      while (n && n.parentNode !== root) n = n.parentNode;
      if (!n || n.nodeType !== 1 || !n.classList.contains('blk') || n.classList.contains('code') || !SHORTCUT_RE.test(textOf(n))) return false;
      const sel = selection(known); if (!sel || sel.start !== sel.end) return false;
      const t = text, at = blockAt(t, sel.start);
      if (!at || at.b.type === 'code') return false;
      const m = at.b.text.match(SHORTCUT_RE);
      if (!m || at.local < m[0].length) return false;
      const done = /[xX]/.test(m[1]) || (at.b.type === 'task' && at.b.done);
      const rest = at.b.text.slice(m[0].length);
      const ser = (done ? '[x] ' : '[ ] ') + rest;
      apply(t.slice(0, at.start) + ser + t.slice(at.start + at.len), at.start + 4 + (at.local - m[0].length), 'edit');
      return true;
    }
    // yazarken satırın biçimi güncellenir: `kod` ya da bağlantı yazılınca hemen öyle görünür,
    // kodun / bağlantının hemen ardına yazılan onların dışında kalır
    function refreshInline() {
      const s = getSelection();
      if (!s || !s.rangeCount || !s.isCollapsed) return;
      let n = s.anchorNode;
      while (n && n.parentNode !== root) n = n.parentNode;
      if (!n || n.nodeType !== 1 || !n.classList.contains('blk') || n.classList.contains('code')) return;
      const fresh = blockEl({ type: n.classList.contains('task') ? 'task' : 'line', done: n.classList.contains('done'), text: textOf(n) });
      if (sig(fresh) === sig(n)) return;
      const g = pointToGlobal(root, s.anchorNode, s.anchorOffset);
      n.replaceWith(fresh);
      if (g != null) setCaret(g);
    }
    function toggleTask(blk) {
      const blocks = domBlocks(root);
      const bi = blocks.findIndex(b => b.el === blk); if (bi < 0) return;
      const t = serialize(blocks);
      let start = 0;
      for (let i = 0; i < bi; i++) start += serialOf(blocks[i]).length + 1;
      const done = blocks[bi].done;
      const keep = focused ? (selection() || {}).start : null;
      apply(t.slice(0, start) + (done ? '[ ] ' : '[x] ') + t.slice(start + 4), keep, 'toggle');
    }

    // ---- olaylar ----
    root.addEventListener('focus', () => {
      if (focused) return;
      focused = true;
      if (opts.onFocus) opts.onFocus();
    });
    root.addEventListener('blur', () => {
      if (!focused) return;
      trackCaret();
      focused = false;
      commitTyping();
      if (opts.onBlur) opts.onBlur();
    });
    root.addEventListener('compositionstart', () => { composing = true; });
    root.addEventListener('compositionend', () => { composing = false; root.dispatchEvent(new Event('input')); });
    root.addEventListener('keydown', e => {
      if (readOnly) return;
      const k = e.key, mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && (k === 'z' || k === 'Z')) { e.preventDefault(); e.stopPropagation(); e.shiftKey ? redo() : undo(); return; }
      if (mod && e.shiftKey && !e.altKey && (k === 'l' || k === 'L')) { e.preventDefault(); e.stopPropagation(); if (!readOnly) toggleTasks(); return; }
      if (mod && !e.altKey && (k === 'y' || k === 'Y')) { e.preventDefault(); e.stopPropagation(); redo(); return; }
      if (mod && !e.altKey && /^[biu]$/i.test(k)) { e.preventDefault(); return; }   // kalın/italik yok
      if (k === 'Escape') {
        e.stopPropagation(); e.preventDefault();
        if (opts.onEscape && opts.onEscape() === true) return;
        root.blur(); return;
      }
      if (k === 'Tab' && !mod) {
        const sel = selection();
        if (sel) { const at = blockAt(domText(), sel.start); if (at && at.b.type === 'code') { e.preventDefault(); insertText('  '); } }
        return;
      }
      if (composing) return;
      if (k === 'Enter' && !mod && !e.altKey) { e.preventDefault(); enter(e.shiftKey); return; }
      if (k === 'Backspace' && !mod && !e.altKey) { if (backspace()) e.preventDefault(); return; }
      if (k === 'Delete' && !mod && !e.altKey) { if (del()) e.preventDefault(); return; }
    });
    root.addEventListener('keyup', e => { if (e.key.length !== 1) trackCaret(); });   // gezinme tuşları (yazı zaten girişte izlenir)
    root.addEventListener('mouseup', () => setTimeout(trackCaret, 0));
    root.addEventListener('beforeinput', e => {
      const t = e.inputType;
      if (readOnly) { e.preventDefault(); return; }
      if (t === 'historyUndo') { e.preventDefault(); undo(); return; }
      if (t === 'historyRedo') { e.preventDefault(); redo(); return; }
      if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); if (!composing) enter(t === 'insertLineBreak'); return; }
      if (/^format/.test(t) || t === 'insertFromDrop' || t === 'deleteByDrag' || t === 'insertFromPaste') e.preventDefault();
    });
    root.addEventListener('paste', e => {
      e.preventDefault();
      if (readOnly) return;
      const cd = e.clipboardData; if (!cd) return;
      if ([...cd.items].some(i => i.kind === 'file')) return;   // resimler: panelin yapıştırma işleyicisi
      const txt = cd.getData('text/plain');
      if (txt) insertText(txt.replace(/\r\n?/g, '\n'));
    });
    root.addEventListener('drop', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); });
    root.addEventListener('input', () => {
      if (composing || readOnly) return;
      const s = getSelection(), anchor = s && s.rangeCount ? [s.anchorNode, s.anchorOffset] : null;
      if (normalize(root) && anchor && root.contains(anchor[0])) {
        const r = document.createRange();
        try { r.setStart(anchor[0], anchor[1]); r.collapse(true); s.removeAllRanges(); s.addRange(r); } catch {}
      }
      const blocks = domBlocks(root);
      const t = serialize(blocks);
      root.classList.toggle('empty', !t);
      if (t === text) return;
      text = t; dirty = true;
      trackCaret(blocks);
      if (shortcut(blocks)) return;
      refreshInline();
      scheduleCommit();
      emit('type');
    });
    // tıklama: onay kutusu, bağlantı, kod kopyalama
    root.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      const act = controlAt(e, root, focused);
      if (!act) return;
      e.preventDefault();
      if (act.type === 'task') {
        if (readOnly) { if (opts.onBlocked) opts.onBlocked(); return; }
        toggleTask(act.el);
      } else if (act.type === 'link') { if (opts.openLink) opts.openLink(act.href); }
      else if (act.type === 'copy') { if (opts.copy) opts.copy(act.text); }
      else if (act.type === 'tag') { if (opts.onTag) opts.onTag(act.tag, act.label); }
    });

    draw();
    return {
      el: root,
      get text() { return text; },
      isFocused: () => focused,
      isDirty: () => dirty,
      focus(at) {
        if (readOnly) return;
        if (preview) { preview = false; root.contentEditable = 'true'; }
        root.focus({ preventScroll: true });
        setCaret(at === 'end' ? text.length : typeof at === 'number' ? at : (lastCaret == null ? text.length : lastCaret));
      },
      blur() { if (focused) root.blur(); },
      setReadOnly(v) { readOnly = !!v; root.contentEditable = editableNow() ? 'true' : 'false'; },
      setPreview(v) { preview = !!v; root.contentEditable = editableNow() ? 'true' : 'false'; },
      isPreview: () => preview,
      // tıklanan noktada yazmaya başla (pano kartı önizlemeden düzenlemeye geçerken)
      focusAt(x, y) {
        if (readOnly) return false;
        preview = false; root.contentEditable = 'true';
        root.focus({ preventScroll: true });
        const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
        if (r && root.contains(r.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); trackCaret(); }
        else setCaret(text.length);
        return true;
      },
      // dışarıdan metin (ör. kilit alınamadı, uzaktan güncelleme): geçmiş sıfırlanır
      // dışarıdan geri alınabilir değişiklik (ör. "Tamamlandı" düğmesi bütün maddeleri işaretler)
      replace(t) {
        t = String(t == null ? '' : t);
        if (readOnly || t === text) return false;
        apply(t, focused ? lastCaret : null, 'toggle');
        return true;
      },
      setText(t, keepHistory) {
        commitTyping();
        text = String(t == null ? '' : t); draw();
        if (focused) setCaret(Math.min(lastCaret == null ? text.length : lastCaret, text.length));
        if (!keepHistory) { hist.stack = [{ text, caret: null }]; hist.idx = 0; hist.chars = text.length; if (key) histories.delete(key); }
      },
      toggleTasks() { return readOnly ? false : toggleTasks(); },
      addTask() { return readOnly ? false : addTask(); },
      // imlecin olduğu bloğun ardına boş bir kod bloğu ekle ve içine geç
      insertCodeBlock() {
        const t = domText();
        const g = focused ? (selection() || { start: t.length }).start : t.length;
        const at = blockAt(t, g);
        const end = at ? at.start + at.len : t.length;
        const blank = at && at.b.type === 'line' && !at.b.text;
        if (blank) return apply(t.slice(0, at.start) + '```\n```' + t.slice(end), at.start + 4);
        return apply(t.slice(0, end) + '\n```\n```' + t.slice(end), end + 5);
      },
      // düzenleme bitince: boş maddeleri ve sondaki boş satırları temizle
      finalize() {
        commitTyping();
        if (!dirty) return text;
        const lines = text.split('\n');
        const kept = lines.filter(l => !/^\s*\[[ xX]\]\s*$/.test(l));
        while (kept.length > 1 && !kept[kept.length - 1].trim()) kept.pop();
        const t = kept.join('\n');
        if (t !== text) { text = t; draw(); pushHist(); emit('finalize'); }
        dirty = false;
        return text;
      },
      undo, redo
    };
  }

  // Tıklanan yer bir denetim mi? (onay kutusu, bağlantı, satır içi kod, kod kopyalama düğmesi)
  // Pencere odak yardımcısı da bunu kullanır: denetime tıklamak düzenlemeye geçirmez.
  function controlAt(e, root, focused) {
    const t = e.target;
    if (!t || !t.closest) return null;
    const cp = t.closest('.code-copy');
    if (cp && root.contains(cp)) return { type: 'copy', text: textOf(hostOf(cp.closest('.blk.code'))) };
    const blk = t.closest('.blk');
    if (blk && blk.parentNode === root && blk.classList.contains('task')) {
      const x = e.clientX - blk.getBoundingClientRect().left;
      const zone = parseFloat(getComputedStyle(blk).paddingLeft) || CB_ZONE;   // kutunun alanı yazı boyuna göre
      if (x >= 0 && x < zone) return { type: 'task', el: blk };
    }
    const mod = e.ctrlKey || e.metaKey;
    const a = t.closest('a.lnk');
    if (a && root.contains(a) && (!focused || mod)) return { type: 'link', href: a.dataset.href };
    const ic = t.closest('code.icode');
    if (ic && root.contains(ic) && (!focused || mod)) return { type: 'copy', text: ic.textContent.replace(/^`|`$/g, '') };
    // etiket: tıklayınca o etikete göre süz / ara (yalnızca bunu destekleyen pencerelerde)
    const tg = t.closest('span.tag');
    if (tg && root.contains(tg) && root.dataset.tags === '1' && (!focused || mod)) return { type: 'tag', tag: tg.dataset.tag, label: tg.textContent };
    return null;
  }
  function isControlClick(e) {
    const root = e.target && e.target.closest && e.target.closest('.note-body.ed');
    if (!root) return false;
    return !!controlAt(e, root, root === document.activeElement);
  }

  global.KenarEditor = { create, parse, serialize, isControlClick, _histories: histories };
})(typeof window !== 'undefined' ? window : globalThis);
