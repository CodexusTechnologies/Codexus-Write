/* User interface: ribbon, popovers, dialogs, backstage, command palette and panes. */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const I = (n, c) => CW.icon(n, c);
  const esc = (s) => CW.Convert.esc(s);

  const FONTS = ['Calibri', 'Arial', 'Aptos', 'Cambria', 'Georgia', 'Garamond', 'Helvetica', 'Inter', 'Segoe UI', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'Courier New', 'Consolas'];
  const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];
  const COLORS = ['#000000', '#434a5c', '#7c86a2', '#b8c0d4', '#ffffff', '#1f3fa8', '#2f55d4', '#6a8cf4', '#36c6e8', '#0f9d8a',
    '#1e8e3e', '#7cb342', '#f5b400', '#f57c00', '#d93025', '#c2185b', '#8e24aa', '#5e35b1', '#6d4c41', '#455a64'];
  const HILITES = ['#fff59d', '#c5f7c3', '#b3e5fc', '#f8bbd0', '#ffe0b2', '#e1bee7', '#cfd8dc', '#ffccbc', '#dcedc8', 'transparent'];
  const SYMBOLS = '© ® ™ ° ± × ÷ ≠ ≈ ≤ ≥ ∞ √ ∑ π µ Ω α β γ δ λ σ θ € £ ¥ ₹ ¢ § ¶ † ‡ • … ‹ › « » ← → ↑ ↓ ↔ ⇒ ✓ ✗ ★ ☆ ♥ ☎ ✉ ☀ ☁ ☂ ♪ ½ ¼ ¾ ¹ ² ³ ‰ ℃ ℉ № ∆ ∂ ∫ ∏ ∈ ∩ ∪ ⊂ ⊃'.split(' ');

  const UI = {
    FONTS, SIZES,

    toast(msg, ms) {
      const t = $('#toast');
      t.textContent = msg; t.classList.add('show');
      clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms || 2400);
    },

    /* Popover anchored to an element */
    popover(anchor, html, onReady) {
      const p = $('#popover');
      p.innerHTML = html; p.hidden = false;
      const r = anchor.getBoundingClientRect();
      const pw = p.offsetWidth, ph = p.offsetHeight;
      let left = Math.min(r.left, window.innerWidth - pw - 8);
      let top = r.bottom + 4;
      if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 4);
      p.style.left = Math.max(8, left) + 'px'; p.style.top = top + 'px';
      if (onReady) onReady(p);
      setTimeout(() => {
        const close = (e) => { if (!p.contains(e.target) || e.target.closest('[data-close]')) { UI.closePopover(); document.removeEventListener('mousedown', close, true); } };
        p._close = close;
        document.addEventListener('mousedown', close, true);
      });
      return p;
    },
    closePopover() {
      const p = $('#popover');
      if (p._close) document.removeEventListener('mousedown', p._close, true);
      p.hidden = true; p.innerHTML = '';
    },
    menu(anchor, items) {
      const html = items.map((it, i) => it === '-' ? '<div class="menu-sep"></div>' : it.title ? '<div class="menu-title">' + esc(it.title) + '</div>' :
        '<button class="menu-item" data-i="' + i + '">' + (it.icon ? I(it.icon) : '') + '<span>' + esc(it.label) + '</span>' + (it.hint ? '<span class="hint">' + esc(it.hint) + '</span>' : '') + '</button>').join('');
      UI.popover(anchor, html, (p) => {
        p.querySelectorAll('.menu-item').forEach((b) => {
          b.addEventListener('mousedown', (e) => e.preventDefault());
          b.addEventListener('click', () => { UI.closePopover(); items[+b.dataset.i].run(); });
        });
      });
    },
    colorPicker(anchor, kind, apply) {
      const list = kind === 'highlight' ? HILITES : COLORS;
      const html = '<div class="menu-title">' + (kind === 'highlight' ? 'Highlight colour' : 'Font colour') + '</div><div class="swatches">' +
        list.map((c) => '<button data-c="' + c + '" title="' + (c === 'transparent' ? 'No colour' : c) + '" style="background:' + (c === 'transparent' ? 'linear-gradient(135deg,#fff 45%,#d93025 47%,#d93025 53%,#fff 55%)' : c) + '"></button>').join('') +
        '</div><div class="menu-sep"></div><label class="menu-item">' + I('droplet') + '<span>Custom colour</span><input type="color" style="margin-left:auto;width:28px;height:22px;border:0;background:none"></label>';
      UI.popover(anchor, html, (p) => {
        p.querySelectorAll('[data-c]').forEach((b) => {
          b.addEventListener('mousedown', (e) => e.preventDefault());
          b.addEventListener('click', () => { UI.closePopover(); apply(b.dataset.c); });
        });
        p.querySelector('input[type=color]').addEventListener('change', (e) => { UI.closePopover(); apply(e.target.value); });
      });
    },
    gridPicker(anchor, apply) {
      let html = '<div class="menu-title">Insert table</div><div class="grid-picker">';
      for (let r = 0; r < 8; r++) for (let c = 0; c < 10; c++) html += '<span data-r="' + (r + 1) + '" data-c="' + (c + 1) + '"></span>';
      html += '</div><div class="grid-label">Hover to choose size</div>';
      UI.popover(anchor, html, (p) => {
        const label = p.querySelector('.grid-label');
        p.querySelectorAll('.grid-picker span').forEach((s) => {
          s.addEventListener('mouseenter', () => {
            const R = +s.dataset.r, C = +s.dataset.c;
            p.querySelectorAll('.grid-picker span').forEach((x) => x.classList.toggle('hi', +x.dataset.r <= R && +x.dataset.c <= C));
            label.textContent = C + ' × ' + R + ' table';
          });
          s.addEventListener('mousedown', (e) => e.preventDefault());
          s.addEventListener('click', () => { UI.closePopover(); apply(+s.dataset.r, +s.dataset.c); });
        });
      });
    },
    symbolPicker(anchor, apply) {
      const html = '<div class="menu-title">Symbols</div><div class="symbol-grid">' + SYMBOLS.map((s) => '<button data-s="' + s + '">' + s + '</button>').join('') + '</div>';
      UI.popover(anchor, html, (p) => {
        p.querySelectorAll('[data-s]').forEach((b) => {
          b.addEventListener('mousedown', (e) => e.preventDefault());
          b.addEventListener('click', () => { UI.closePopover(); apply(b.dataset.s); });
        });
      });
    },

    /* Modal dialog */
    modal({ title, body, actions, wide, onOpen }) {
      const root = $('#modalRoot');
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = '<div class="modal' + (wide ? ' wide' : '') + '" role="dialog" aria-modal="true"><div class="modal-head"><h3>' + esc(title) + '</h3><button class="icon-btn" data-x title="Close">' + I('x') + '</button></div><div class="modal-body">' + body + '</div>' +
        (actions && actions.length ? '<div class="modal-foot">' + actions.map((a, i) => '<button class="btn' + (a.primary ? ' primary' : '') + '" data-a="' + i + '">' + esc(a.label) + '</button>').join('') + '</div>' : '') + '</div>';
      root.appendChild(back);
      const close = () => { back.remove(); document.removeEventListener('keydown', key); };
      const key = (e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') { const p = (actions || []).findIndex((a) => a.primary); if (p >= 0) back.querySelector('[data-a="' + p + '"]').click(); }
      };
      document.addEventListener('keydown', key);
      back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
      back.querySelector('[data-x]').onclick = close;
      (actions || []).forEach((a, i) => { back.querySelector('[data-a="' + i + '"]').onclick = () => { if (a.run && a.run(back) === false) return; close(); }; });
      const first = back.querySelector('input,textarea,select');
      if (first) setTimeout(() => first.focus(), 30);
      if (onOpen) onOpen(back, close);
      return { el: back, close };
    },
    prompt(title, fields, onOk) {
      const body = fields.map((f, i) => '<div class="field"><label for="pf' + i + '">' + esc(f.label) + '</label>' +
        (f.type === 'textarea' ? '<textarea id="pf' + i + '">' + esc(f.value || '') + '</textarea>' : '<input id="pf' + i + '" type="' + (f.type || 'text') + '" value="' + esc(f.value || '') + '" placeholder="' + esc(f.placeholder || '') + '">') + '</div>').join('');
      UI.modal({
        title, body, actions: [{ label: 'Cancel' }, { label: 'OK', primary: true, run: (m) => onOk(fields.map((f, i) => m.querySelector('#pf' + i).value)) }]
      });
    },

    /* Ribbon */
    renderRibbon(tabs, active) {
      const tabBar = $('#ribbonTabs');
      tabBar.innerHTML = '<button class="rtab file" data-tab="file">File</button>' +
        tabs.filter((t) => !t.contextual || t.visible()).map((t) => '<button class="rtab' + (t.id === active ? ' on' : '') + '" data-tab="' + t.id + '" role="tab">' + esc(t.label) + '</button>').join('');
      const tab = tabs.find((t) => t.id === active) || tabs[0];
      $('#ribbon').innerHTML = '<div class="ribbon-panel" data-panel="' + tab.id + '">' + tab.groups.map((g) =>
        '<div class="rgroup"><div class="rgroup-body">' + g.items.map(UI.renderItem).join('') + '</div><div class="rgroup-label">' + esc(g.label) + '</div></div>').join('') + '</div>';
    },
    renderItem(it) {
      const C = CW.Commands;
      if (it.col) return '<div class="rcol">' + it.col.map(UI.renderItem).join('') + '</div>';
      if (it.row) return '<div class="rrow">' + it.row.map(UI.renderItem).join('') + '</div>';
      if (it.html) return it.html;
      if (it.htmlFn) return it.htmlFn();
      if (it.select === 'font') return '<select class="rsel font" id="selFont" title="Font">' + FONTS.map((f) => '<option style="font-family:' + f + '">' + f + '</option>').join('') + '</select>';
      if (it.select === 'size') return '<select class="rsel size" id="selSize" title="Font size">' + SIZES.map((s) => '<option>' + s + '</option>').join('') + '</select>';
      if (it.styles) return '<div class="styles-gallery">' + [['normal', 'Normal', 'font-size:12px'], ['title', 'Title', 'font-size:17px;font-weight:700'], ['h1', 'Heading 1', 'font-size:15px;font-weight:650;color:#1f3fa8'], ['h2', 'Heading 2', 'font-size:13.5px;font-weight:650;color:#2f55d4'], ['h3', 'Heading 3', 'font-size:12.5px;font-weight:650'], ['quote', 'Quote', 'font-style:italic;font-size:12px;color:#55607e']].map(([id, n, st]) => '<button class="style-chip" data-cmd="style" data-arg="' + id + '" title="' + n + '"><span class="s-prev" style="' + st + '">AaBbCc</span><span class="s-name">' + n + '</span></button>').join('') + '</div>';
      const c = C[it.cmd] || {};
      const label = it.label || c.label || '';
      const ic = it.icon || c.icon;
      const title = (c.label || label) + (c.keys ? ' (' + c.keys + ')' : '');
      const arg = it.arg != null ? ' data-arg="' + esc(it.arg) + '"' : '';
      if (it.big) return '<button class="rb big" data-cmd="' + it.cmd + '"' + arg + ' title="' + esc(title) + '">' + I(ic) + '<span>' + esc(label) + '</span></button>';
      if (it.color) return '<button class="rb color-btn" data-cmd="' + it.cmd + '" title="' + esc(title) + '" id="' + it.cmd + 'Btn">' + I(ic) + '<span class="bar" style="background:' + (it.cmd === 'fontColor' ? '#d93025' : '#fff59d') + '"></span></button>';
      if (it.wide) return '<button class="rb wide" data-cmd="' + it.cmd + '"' + arg + ' title="' + esc(title) + '">' + I(ic) + '<span>' + esc(label) + '</span>' + (it.caret ? I('chevronDown', 'caret') : '') + '</button>';
      return '<button class="rb" data-cmd="' + it.cmd + '"' + arg + ' title="' + esc(title) + '" data-state="' + (c.state ? it.cmd : '') + '">' + I(ic) + (it.caret ? I('chevronDown', 'caret') : '') + '</button>';
    },

    /* Backstage (File tab) */
    openBackstage(section) {
      const bs = $('#backstage');
      bs.hidden = false;
      const nav = [['new', 'filePlus', 'New'], ['open', 'open', 'Open'], ['recent', 'clock', 'Recent'], ['-'], ['save', 'save', 'Save'], ['export', 'download', 'Export'], ['print', 'print', 'Print'], ['share', 'share', 'Share'], ['history', 'clock', 'Version history'], ['-'], ['info', 'info', 'Properties'], ['protect', 'lock', 'Protect'], ['options', 'settings', 'Options'], ['about', 'sparkles', 'About']];
      bs.innerHTML = '<div class="bs-nav"><button class="bs-back" data-bs="close">' + I('undo') + '<span>Back to document</span></button>' +
        nav.map((n) => n[0] === '-' ? '<div class="bs-sep"></div>' : '<button class="bs-item' + (n[0] === section ? ' on' : '') + '" data-bs="' + n[0] + '">' + I(n[1]) + '<span>' + n[2] + '</span></button>').join('') +
        '</div><div class="bs-main" id="bsMain"></div>';
      bs.querySelectorAll('[data-bs]').forEach((b) => b.onclick = () => {
        const s = b.dataset.bs;
        if (s === 'close') return UI.closeBackstage();
        if (s === 'save') { UI.closeBackstage(); return CW.run('save'); }
        if (s === 'print') { UI.closeBackstage(); return CW.run('print'); }
        if (s === 'open') return CW.run('open');
        UI.openBackstage(s);
      });
      CW.App.renderBackstage(section, $('#bsMain'));
    },
    closeBackstage() { $('#backstage').hidden = true; CW.Editor.restoreSelection(); },

    /* Command palette */
    palette() {
      const cmds = Object.entries(CW.Commands).filter(([, c]) => c.label && !c.hidden);
      const el = document.createElement('div');
      el.className = 'palette';
      el.innerHTML = '<div class="palette-box"><input placeholder="Type a command, for example: table, dark, export PDF" aria-label="Command"><div class="palette-list"></div></div>';
      document.body.appendChild(el);
      const input = el.querySelector('input'), list = el.querySelector('.palette-list');
      let sel = 0, shown = [];
      const draw = () => {
        const q = input.value.toLowerCase().trim();
        shown = cmds.filter(([k, c]) => !q || (c.label + ' ' + k + ' ' + (c.tags || '')).toLowerCase().includes(q)).slice(0, 40);
        sel = Math.min(sel, shown.length - 1);
        list.innerHTML = shown.map(([k, c], i) => '<button class="menu-item' + (i === sel ? ' sel' : '') + '" data-k="' + k + '">' + I(c.icon || 'bolt') + '<span>' + esc(c.label) + '</span>' + (c.keys ? '<span class="hint">' + esc(c.keys) + '</span>' : '') + '</button>').join('') || '<div class="empty-note">No matching commands</div>';
        list.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => go(b.dataset.k));
        const s = list.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
      };
      const close = () => el.remove();
      const go = (k) => { close(); CW.Editor.restoreSelection(); CW.run(k, null, document.querySelector('[data-cmd="' + k + '"]') || $('#btnCommand')); };
      input.oninput = () => { sel = 0; draw(); };
      input.onkeydown = (e) => {
        if (e.key === 'ArrowDown') { sel = Math.min(shown.length - 1, sel + 1); draw(); e.preventDefault(); }
        else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
        else if (e.key === 'Enter' && shown[sel]) go(shown[sel][0]);
        else if (e.key === 'Escape') close();
      };
      el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
      draw(); input.focus();
    },

    /* Find and replace bar */
    findBar(replace) {
      const bar = $('#findBar');
      const wasOpen = !bar.hidden;
      bar.hidden = false;
      if (!wasOpen) {
        const sel = window.getSelection().toString();
        bar.innerHTML = '<div class="row"><input type="text" id="findQ" placeholder="Find in document" value="' + esc(sel.length < 80 ? sel : '') + '"><span class="count" id="findCount"></span><button class="icon-btn" id="findPrev" title="Previous">' + I('chevronDown', '') + '</button><button class="icon-btn" id="findNext" title="Next">' + I('chevronDown') + '</button><button class="icon-btn" id="findClose" title="Close">' + I('x') + '</button></div>' +
          '<div class="row" id="replRow"><input type="text" id="replQ" placeholder="Replace with"><button class="mini" id="replOne">Replace</button><button class="mini" id="replAll">Replace all</button></div>' +
          '<div class="opts"><label><input type="checkbox" id="findCase"> Match case</label><label><input type="checkbox" id="findWord"> Whole words</label></div>';
        $('#findPrev svg').style.transform = 'rotate(180deg)';
        let hits = [], cur = -1;
        const opts = () => ({ matchCase: $('#findCase').checked, wholeWord: $('#findWord').checked });
        const focusHit = () => {
          hits.forEach((h, i) => h.classList.toggle('cur', i === cur));
          if (hits[cur]) hits[cur].scrollIntoView({ block: 'center', behavior: 'smooth' });
          $('#findCount').textContent = hits.length ? (cur + 1) + ' of ' + hits.length : ($('#findQ').value ? 'No results' : '');
        };
        const run = () => { hits = CW.Editor.find($('#findQ').value, opts()); cur = hits.length ? 0 : -1; focusHit(); };
        $('#findQ').oninput = run; $('#findCase').onchange = run; $('#findWord').onchange = run;
        $('#findQ').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (hits.length) { cur = (cur + (e.shiftKey ? hits.length - 1 : 1)) % hits.length; focusHit(); } } if (e.key === 'Escape') close(); };
        $('#findNext').onclick = () => { if (hits.length) { cur = (cur + 1) % hits.length; focusHit(); } };
        $('#findPrev').onclick = () => { if (hits.length) { cur = (cur + hits.length - 1) % hits.length; focusHit(); } };
        $('#replOne').onclick = () => {
          if (!hits[cur]) return;
          hits[cur].replaceWith(document.createTextNode($('#replQ').value));
          CW.Editor.changed(); run();
        };
        $('#replAll').onclick = () => {
          const n = hits.length;
          hits.forEach((h) => h.replaceWith(document.createTextNode($('#replQ').value)));
          CW.Editor.el().normalize(); CW.Editor.changed(); run();
          UI.toast(n + ' replacement' + (n === 1 ? '' : 's') + ' made');
        };
        const close = () => { CW.Editor.clearFind(); bar.hidden = true; CW.Editor.el().focus(); };
        $('#findClose').onclick = close;
        if ($('#findQ').value) run();
      }
      $('#replRow').style.display = replace ? '' : 'none';
      (replace && wasOpen ? $('#replQ') : $('#findQ')).focus();
      $('#findQ').select();
    },

    /* Panes */
    renderOutline() {
      const body = $('#navBody');
      const hs = CW.Editor.headings();
      body.innerHTML = hs.length ? hs.map((h, i) => '<button class="outline-item l' + (h.classList.contains('title') ? 1 : Math.min(3, +h.tagName[1] || 1)) + '" data-i="' + i + '">' + esc(h.textContent.trim()) + '</button>').join('') :
        '<div class="empty-note">Headings you add will appear here so you can jump around long documents.<br><br>Use the Styles gallery on the Home tab to create headings.</div>';
      body.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => hs[+b.dataset.i].scrollIntoView({ behavior: 'smooth', block: 'start' }));
    },
    async renderLibrary() {
      const body = $('#navBody');
      const docs = await CW.Store.list();
      const cur = CW.App.doc && CW.App.doc.id;
      body.innerHTML = '<button class="btn" style="width:100%;margin-bottom:10px" data-lib="new">' + 'New document</button>' + (docs.map((d) => '<div class="lib-item' + (d.id === cur ? ' current' : '') + '" data-id="' + d.id + '">' + I('file') + '<div class="meta"><div class="t">' + esc(d.title || 'Untitled') + '</div><div class="d">' + UI.ago(d.updated) + ' · ' + (d.words || 0) + ' words</div></div></div>').join('') || '<div class="empty-note">Your saved documents appear here.</div>');
      body.querySelector('[data-lib=new]').onclick = () => CW.run('new');
      body.querySelectorAll('.lib-item').forEach((el) => el.onclick = () => CW.App.loadFromLibrary(el.dataset.id));
    },
    renderComments() {
      const list = $('#commentList');
      const cs = (CW.App.doc && CW.App.doc.comments) || [];
      list.innerHTML = cs.length ? cs.map((c) => '<div class="comment-card" data-c="' + c.id + '"><div class="who">' + esc(c.author || 'You') + '<span class="when">' + UI.ago(c.time) + '</span></div><div class="quote">' + esc(c.quote || '') + '</div><div class="body">' + esc(c.text) + '</div><div class="acts"><button data-resolve="' + c.id + '">Resolve</button></div></div>').join('') :
        '<div class="empty-note">Select some text and choose Review, New comment to start a conversation about your document.</div>';
      list.querySelectorAll('.comment-card').forEach((card) => card.onclick = (e) => {
        if (e.target.dataset.resolve) { CW.App.resolveComment(e.target.dataset.resolve); return; }
        CW.App.focusComment(card.dataset.c);
      });
    },
    ago(t) {
      if (!t) return '';
      const s = (Date.now() - t) / 1000;
      if (s < 60) return 'just now';
      if (s < 3600) return Math.floor(s / 60) + ' min ago';
      if (s < 86400) return Math.floor(s / 3600) + ' h ago';
      return new Date(t).toLocaleDateString();
    }
  };

  window.CW = window.CW || {};
  CW.UI = UI;
})();
