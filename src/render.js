// Not metnini görünüme çevirir (dock ve yapışkan not ortak kullanır)
//  - "[ ] madde" / "[x] madde"  → tıklanabilir yapılacak satırı
//  - ``` ile başlayıp ``` ile biten satırlar → kopyala butonlu kod bloğu
//  - `satır içi kod`
//  - http(s) linkleri → tıklanınca tarayıcıda açılır
window.KenarRender = (() => {
  const TASK_RE = /^\s*\[([ xX])\]\s?(.*)$/;
  const FENCE_RE = /^\s*```(.*)$/;
  const URL_RE = /https?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/g;

  function linkify(text, opts, parent) {
    let last = 0;
    text.replace(URL_RE, (url, idx) => {
      if (idx > last) parent.appendChild(document.createTextNode(text.slice(last, idx)));
      const a = document.createElement('a');
      a.className = 'link'; a.textContent = url; a.href = '#'; a.title = url + '\n(tarayıcıda aç)';
      a.onclick = e => { e.preventDefault(); e.stopPropagation(); opts.openLink && opts.openLink(url); };
      parent.appendChild(a);
      last = idx + url.length;
      return url;
    });
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function inline(text, opts) {
    const frag = document.createDocumentFragment();
    const parts = text.split(/(`[^`]+`)/g);
    parts.forEach(p => {
      if (/^`[^`]+`$/.test(p)) {
        const c = document.createElement('code'); c.className = 'inline-code'; c.textContent = p.slice(1, -1);
        c.title = 'Tıkla: kopyala';
        c.onclick = e => { e.stopPropagation(); opts.copy && opts.copy(c.textContent); };
        frag.appendChild(c);
      } else if (p) linkify(p, opts, frag);
    });
    return frag;
  }

  function codeBlock(lang, content, opts) {
    const box = document.createElement('div'); box.className = 'code-block';
    const head = document.createElement('div'); head.className = 'code-head';
    const lb = document.createElement('span'); lb.textContent = lang || 'kod';
    const btn = document.createElement('button'); btn.textContent = 'Kopyala'; btn.title = 'Kodu panoya kopyala';
    btn.onmousedown = e => e.preventDefault();
    btn.onclick = e => { e.stopPropagation(); opts.copy && opts.copy(content); };
    head.append(lb, btn);
    const pre = document.createElement('pre'); const code = document.createElement('code');
    code.textContent = content; pre.appendChild(code);
    box.append(head, pre);
    return box;
  }

  function render(note, opts = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'note-body';
    const text = note.text || '';
    if (!text.trim()) {
      const d = document.createElement('div'); d.className = 'line muted'; d.textContent = opts.emptyHint || ' ';
      wrap.appendChild(d);
      wrap.onclick = () => opts.onEdit && opts.onEdit();
      return wrap;
    }
    const lines = text.split('\n');
    // idx numaralı satırın sonunun metindeki konumu (imleci oraya koymak için)
    const endOf = idx => lines.slice(0, idx + 1).join('\n').length;
    let lastTaskRow = null, lastTaskIdx = -1;
    let end = lines.length;
    while (end > 1 && !lines[end - 1].trim()) end--;   // sondaki boş satırları gösterme
    for (let i = 0; i < end; i++) {
      const ln = lines[i];
      const fence = ln.match(FENCE_RE);
      if (fence) {
        const body = [];
        let j = i + 1;
        while (j < end && !FENCE_RE.test(lines[j])) body.push(lines[j++]);
        wrap.appendChild(codeBlock(fence[1].trim(), body.join('\n'), opts));
        i = j; // kapanış satırını atla (yoksa metin sonuna kadar blok)
        continue;
      }
      const m = ln.match(TASK_RE);
      if (m) {
        const idx = i;
        // onay kutusu işaretler; madde yazısına tıklamak o satırda düzenlemeye geçer
        const row = document.createElement('div');
        row.className = 'task' + (m[1] !== ' ' ? ' done' : '');
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = m[1] !== ' ';
        const sp = document.createElement('span'); sp.appendChild(inline(m[2] || ' ', opts));
        cb.onclick = e => e.stopPropagation();
        cb.onchange = () => {
          lines[idx] = lines[idx].replace(/\[([ xX])\]/, cb.checked ? '[x]' : '[ ]');
          row.classList.toggle('done', cb.checked);
          opts.onToggle && opts.onToggle(lines.join('\n'));
        };
        sp.onclick = e => {
          e.stopPropagation();
          if (!getSelection().toString()) opts.onEdit && opts.onEdit(endOf(idx));
        };
        row.append(cb, sp); wrap.appendChild(row);
        lastTaskRow = row; lastTaskIdx = idx;
      } else {
        const d = document.createElement('div'); d.className = 'line';
        if (ln) d.appendChild(inline(ln, opts)); else d.textContent = ' ';
        wrap.appendChild(d);
      }
    }
    // listenin sonuna "+ Madde ekle": yeni boş madde açıp doğrudan yazmaya geçer
    if (lastTaskRow && opts.onAddTask) {
      const add = document.createElement('button');
      add.className = 'add-task'; add.type = 'button';
      add.innerHTML = '<span class="plus">+</span> Madde ekle';
      add.onmousedown = e => e.preventDefault();
      add.onclick = e => {
        e.stopPropagation();
        const next = lines.slice(); next.splice(lastTaskIdx + 1, 0, '[ ] ');
        const caret = next.slice(0, lastTaskIdx + 2).join('\n').length;
        opts.onAddTask(next.join('\n'), caret);
      };
      lastTaskRow.after(add);
    }
    wrap.onclick = () => { if (!getSelection().toString()) opts.onEdit && opts.onEdit(); };
    return wrap;
  }

  // Düzenleme bitince içi boş kalan maddeleri ("[ ]") temizle
  function dropEmptyTasks(text) {
    return String(text || '').split('\n').filter(l => !/^\s*\[[ xX]\]\s*$/.test(l)).join('\n');
  }

  // Görev sayımı: kod blokları içindeki satırlar sayılmaz
  function taskStats(text) {
    let total = 0, done = 0, inCode = false;
    (text || '').split('\n').forEach(l => {
      if (FENCE_RE.test(l)) { inCode = !inCode; return; }
      if (inCode) return;
      const m = l.match(TASK_RE); if (m) { total++; if (m[1] !== ' ') done++; }
    });
    return { total, done };
  }

  // Yazı tipleri (Windows'ta hazır gelenler). key → { ad, CSS font-family }
  const FONTS = {
    ui:      { name: 'Segoe',     css: '"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif' },
    print:   { name: 'El yazısı', css: '"Segoe Print","Ink Free","Segoe UI",sans-serif' },
    ink:     { name: 'Ink Free',  css: '"Ink Free","Segoe Print","Segoe UI",sans-serif' },
    georgia: { name: 'Georgia',   css: 'Georgia,"Times New Roman",serif' },
    bahn:    { name: 'Bahnschrift', css: 'Bahnschrift,"Segoe UI",sans-serif' },
    mono:    { name: 'Cascadia',  css: '"Cascadia Mono",Consolas,monospace' }
  };
  const FONT_DEFAULTS = { panelFamily: 'ui', panelSize: 14, stickyFamily: 'print', stickySize: 15 };
  // Yazı tipi: hazır anahtarlardan biri (ui, print…) ya da bilgisayarda kurulu bir yazı tipinin adı
  const cleanFont = v => String(v || '').replace(/[\u0000-\u001f"'\\;{}<>]/g, '').trim().slice(0, 80);
  const isPreset = spec => Object.prototype.hasOwnProperty.call(FONTS, spec);
  function fontCss(spec) {
    if (isPreset(spec)) return FONTS[spec].css;
    const name = cleanFont(spec);
    return name ? `"${name}","Segoe UI",system-ui,sans-serif` : FONTS.ui.css;
  }
  const fontLabel = spec => (isPreset(spec) ? FONTS[spec].name : cleanFont(spec) || FONTS.ui.name);
  // Yazı ayarlarını belgeye CSS değişkeni olarak uygula
  function applyFont(doc, family, size) {
    doc.documentElement.style.setProperty('--note-font', fontCss(family || 'ui'));
    doc.documentElement.style.setProperty('--note-size', (Number(size) || 14) + 'px');
  }
  // Yazı tipi listesi alınamazsa: Windows 10/11 ile gelenler
  const WINDOWS_FONTS = ['Arial', 'Arial Black', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Cascadia Code', 'Cascadia Mono',
    'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Ebrima', 'Franklin Gothic Medium', 'Gabriola', 'Gadugi',
    'Georgia', 'Impact', 'Ink Free', 'Javanese Text', 'Leelawadee UI', 'Lucida Console', 'Lucida Sans Unicode', 'Malgun Gothic',
    'Microsoft Sans Serif', 'MV Boli', 'Palatino Linotype', 'Segoe Print', 'Segoe Script', 'Segoe UI', 'Segoe UI Light',
    'Segoe UI Semibold', 'Sitka Text', 'Sylfaen', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];

  // ---------- renk yardımcıları ----------
  const hex6 = c => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '').trim());
    if (!m) return null;
    let h = m[1]; if (h.length === 3) h = h.split('').map(x => x + x).join('');
    return '#' + h.toUpperCase();
  };
  const rgbOf = c => { const h = hex6(c) || '#000000'; return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const toHex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const mix = (a, b, t) => { const x = rgbOf(a), y = rgbOf(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = c => {
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const [r, g, b] = rgbOf(c); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const INK_DARK = '#1C1B18', INK_LIGHT = '#F6F4F0';
  const inkFor = bg => (contrast(INK_LIGHT, bg) > contrast(INK_DARK, bg) ? INK_LIGHT : INK_DARK);
  // fg rengini zemine doğru olabildiğince yumuşat ama her zeminde en az `min` kontrast kalsın
  function soften(fg, bgs, min) {
    const ok = c => bgs.every(b => contrast(c, b) >= min);
    if (!ok(fg)) {   // yazı rengi zaten yetmiyorsa en okunaklı uca çek (tüm zeminlerde en kötü durumu en iyi olan)
      const worst = c => Math.min(...bgs.map(b => contrast(c, b)));
      const strong = worst('#000000') >= worst('#FFFFFF') ? '#000000' : '#FFFFFF';
      for (let t = 0.1; t <= 1.0001; t += 0.1) { const c = mix(fg, strong, t); if (ok(c)) return c; }
      return strong;
    }
    let lo = 0, hi = 0.9, target = bgs[0];
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (ok(mix(fg, target, m))) lo = m; else hi = m; }
    return mix(fg, target, lo);
  }
  const rgba = (c, a) => { const [r, g, b] = rgbOf(c); return `rgba(${r},${g},${b},${a})`; };

  // Nota özel görünüm: yazı tipi, not rengi (zemin) ve yazı rengi → kartın CSS değişkenleri
  function noteVars(note, themeCard) {
    const v = {};
    if (note && note.font) v['--note-font'] = fontCss(note.font);
    const bg = note && hex6(note.bg), ink = note && hex6(note.ink);
    if (bg) {
      // seçilen yazı rengi zeminde okunmuyorsa aynı tonu koruyup okunur hâle getir
      const text = ink ? (contrast(ink, bg) >= 4.5 ? ink : soften(ink, [bg], 4.5)) : inkFor(bg), darkBg = inkFor(bg) === INK_LIGHT;
      const code = mix(bg, '#000000', darkBg ? 0.22 : 0.07);
      Object.assign(v, {
        '--card': bg, '--card-line': mix(bg, text, 0.16), '--text': text, '--text2': text,
        '--muted': soften(text, [bg], 4.6), '--done': soften(text, [bg], 4.6), '--icon': soften(text, [bg], 3.2),
        '--hover': rgba(text, 0.08), '--toolbar': mix(bg, text, 0.06), '--seg': mix(bg, text, 0.1),
        '--code': code, '--code-text': contrast(text, code) >= 4.5 ? text : inkFor(code),
        '--link': soften(darkBg ? '#CFE3FA' : '#1E4C86', [bg], 4.6),
        '--accent-text': text, '--team-text': text
      });
    } else if (ink) {
      const card = hex6(themeCard) || '#252A34';
      const text = contrast(ink, card) >= 4.5 ? ink : soften(ink, [card], 4.5);
      Object.assign(v, { '--text': text, '--text2': text, '--code-text': text });
    }
    return v;
  }
  const NOTE_VARS = ['--note-font', '--card', '--card-line', '--text', '--text2', '--muted', '--done', '--icon', '--hover', '--toolbar',
    '--seg', '--code', '--code-text', '--link', '--accent-text', '--team-text'];
  function applyNoteVars(el, note, themeCard) {
    NOTE_VARS.forEach(k => el.style.removeProperty(k));
    const v = noteVars(note, themeCard);
    for (const [k, val] of Object.entries(v)) el.style.setProperty(k, val);
    el.classList.toggle('tinted', !!(note && hex6(note.bg)));
  }

  // Özel tema: 4 renkten (arka plan, kenar sütunu, not kartı, vurgu) tüm tema renklerini türet
  const THEME_PRESETS = {
    'Grafit':   { bg: '#1E222B', side: '#191C23', card: '#252A34', accent: '#E2B062' },
    'Orman':    { bg: '#1D2621', side: '#18201B', card: '#243029', accent: '#9CCB8A' },
    'Okyanus':  { bg: '#1B2430', side: '#161E28', card: '#223042', accent: '#7FB8E6' },
    'Mor gece': { bg: '#221F2E', side: '#1B1926', card: '#2B2839', accent: '#C3A6F0' },
    'Kahve':    { bg: '#2A231E', side: '#231D19', card: '#342B25', accent: '#E0A877' },
    'Kum':      { bg: '#F3EDE2', side: '#EAE2D4', card: '#FFFDF8', accent: '#C9963F' },
    'Nane':     { bg: '#EAF3EE', side: '#DEEBE4', card: '#FFFFFF', accent: '#3E9A7A' },
    'Gül':      { bg: '#F6ECEE', side: '#EFE1E4', card: '#FFFFFF', accent: '#C2697A' }
  };
  function themeVars(t) {
    const bg = hex6(t && t.bg) || '#1E222B', side = hex6(t && t.side) || mix(bg, '#000000', 0.15);
    const card = hex6(t && t.card) || mix(bg, '#FFFFFF', 0.05), accent = hex6(t && t.accent) || '#E2B062';
    const dark = inkFor(bg) === INK_LIGHT;
    const base = dark ? '#E1E5EB' : '#2A2824';
    const text = [bg, side, card].every(c => contrast(base, c) >= 7) ? base : soften(dark ? '#FFFFFF' : '#000000', [bg, side, card], 7);
    const seg = mix(side, text, 0.08);
    const teal = dark ? '#76C6B5' : '#2F8C7E';
    const v = {
      '--panel': bg, '--side': side, '--card': card,
      '--line': mix(bg, text, 0.1), '--card-line': mix(card, text, 0.12),
      '--seg': seg, '--row-on': mix(side, text, 0.1), '--hover': rgba(text, 0.06),
      '--code': mix(card, '#000000', dark ? 0.25 : 0.05), '--toolbar': mix(card, text, 0.07),
      '--text': text, '--text2': soften(text, [card, bg], 9),
      '--muted': soften(text, [bg, side, card, seg], 4.6), '--icon': soften(text, [bg, side, card], 3.4),
      '--done': soften(text, [card], 4.6), '--seg-text': soften(text, [seg, side], 4.6),
      '--accent': accent, '--on-accent': inkFor(accent), '--accent-text': soften(accent, [bg, side, card], 4.6),
      '--accent-soft': mix(bg, accent, dark ? 0.16 : 0.2),
      '--team': teal, '--on-team': inkFor(teal), '--team-text': soften(teal, [bg, side, card], 4.6), '--team-soft': mix(bg, teal, dark ? 0.16 : 0.18),
      '--rail': side, '--rail-line': mix(side, text, 0.14),
      '--danger': soften(dark ? '#E58A80' : '#B3261E', [card, bg], 4.6), '--danger-soft': rgba(dark ? '#E58A80' : '#B3261E', dark ? 0.14 : 0.08),
      '--link': soften(dark ? '#9CC3F0' : '#2F5D9A', [card], 4.6),
      '--shadow': dark ? '0 18px 44px rgba(0,0,0,.5)' : '0 16px 36px rgba(40,30,20,.18)',
      '--menu-shadow': dark ? '0 12px 30px rgba(0,0,0,.45)' : '0 12px 28px rgba(40,30,20,.18)',
      '--ok': soften(dark ? '#7BC98F' : '#3E8E57', [side], 3.2), '--wait': soften(accent, [side], 3.2), '--off': soften(text, [side], 2.2),
      '--kbd': rgba(text, 0.08)
    };
    v['--code-text'] = soften(text, [v['--code']], 7);
    // en zor okunan yüzey (kullanıcıya uyarı göstermek için)
    const minContrast = Math.min(...[bg, side, card].map(c => contrast(text, c)));
    return { vars: v, dark, minContrast };
  }

  // 16 hazır renk: göz yormayan, hem koyu hem açık temada seçilebilen yumuşak tonlar
  const PALETTE = ['#D69AA0', '#D9BA7A', '#93C29B', '#86AED6', '#AE9FD6', '#D29E7E', '#7FC4B8', '#9AA6B8',
                   '#E3A98C', '#C9B06B', '#B5B77C', '#6FB3A6', '#7EA0C8', '#C98DB4', '#A58AB8', '#B9A992'];
  // Arka plan koyuysa yazı açık renk olmalı mı? (iki yazı rengiyle kontrast karşılaştırması)
  // 1.4 öncesi canlı renkler ekranda yumuşak karşılıklarıyla gösterilir (kayıtlı veri değişmez;
  // ekip panosunda herkese yazma olmasın diye dönüşüm yalnızca görüntüde)
  const OLD = ['#f2b8d6', '#f2d64b', '#9fd8a8', '#9ec9f2', '#c5b3f2', '#f5a97f', '#e8e2dc', '#7fe0d6',
               '#ff9e8a', '#ffcf70', '#cde67c', '#8fd3c8', '#a7b4f5', '#e7a6e0', '#c9b49a', '#9aa7b1', '#8aa4ff'];
  const NEW = ['#D69AA0', '#D9BA7A', '#93C29B', '#86AED6', '#AE9FD6', '#D29E7E', '#B9A992', '#7FC4B8',
               '#E3A98C', '#C9B06B', '#B5B77C', '#6FB3A6', '#7EA0C8', '#C98DB4', '#B9A992', '#9AA6B8', '#7EA0C8'];
  function tone(c) {
    const k = String(c || '').trim().toLowerCase();
    const i = OLD.indexOf(k);
    return i >= 0 ? NEW[i] : (c || PALETTE[0]);
  }
  function isDark(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return false;
    let h = m[1]; if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(parseInt(h.slice(0, 2), 16)) + 0.7152 * lin(parseInt(h.slice(2, 4), 16)) + 0.0722 * lin(parseInt(h.slice(4, 6), 16));
    const darkText = (L + 0.05) / 0.062, lightText = 0.99 / (L + 0.05);
    return lightText > darkText;
  }

  return { render, taskStats, dropEmptyTasks, TASK_RE, FONTS, FONT_DEFAULTS, applyFont, PALETTE, isDark, tone,
    fontCss, fontLabel, isPreset, cleanFont, WINDOWS_FONTS, hex6, mix, contrast, inkFor, soften,
    noteVars, applyNoteVars, NOTE_VARS, themeVars, THEME_PRESETS };
})();
