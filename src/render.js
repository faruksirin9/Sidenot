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
  // Yazı ayarlarını belgeye CSS değişkeni olarak uygula
  function applyFont(doc, family, size) {
    const f = FONTS[family] || FONTS.ui;
    doc.documentElement.style.setProperty('--note-font', f.css);
    doc.documentElement.style.setProperty('--note-size', (Number(size) || 14) + 'px');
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

  return { render, taskStats, dropEmptyTasks, TASK_RE, FONTS, FONT_DEFAULTS, applyFont, PALETTE, isDark, tone };
})();
