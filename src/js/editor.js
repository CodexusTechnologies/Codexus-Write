/* Editing engine: selection handling and every document command. */
(function () {
  const ed = () => document.getElementById('editor');
  let savedRange = null;

  const Editor = {
    el: ed,

    /* Selection helpers */
    saveSelection() {
      const s = window.getSelection();
      if (s.rangeCount && ed().contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange();
    },
    restoreSelection() {
      const e = ed();
      if (document.activeElement !== e && !e.contains(document.activeElement)) e.focus({ preventScroll: true });
      if (savedRange) {
        const s = window.getSelection();
        s.removeAllRanges(); s.addRange(savedRange);
      }
    },
    inEditor() {
      const s = window.getSelection();
      return s.rangeCount && ed().contains(s.anchorNode);
    },
    currentBlock() {
      const s = window.getSelection();
      if (!s.rangeCount) return null;
      let n = s.anchorNode;
      const root = ed();
      if (!root.contains(n)) return null;
      while (n && n.parentNode !== root) n = n.parentNode;
      return n && n.nodeType === 1 ? n : null;
    },
    closest(sel) {
      const s = window.getSelection();
      if (!s.rangeCount) return null;
      let n = s.anchorNode;
      if (n && n.nodeType === 3) n = n.parentNode;
      const hit = n && n.closest ? n.closest(sel) : null;
      return hit && ed().contains(hit) ? hit : null;
    },
    selectedBlocks() {
      const s = window.getSelection();
      if (!s.rangeCount) return [];
      const r = s.getRangeAt(0);
      const root = ed();
      const blocks = [...root.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,div.callout')];
      const hit = blocks.filter((b) => r.intersectsNode(b) && !b.querySelector('p,li'));
      if (!hit.length) { const b = this.currentBlock(); return b ? [b] : []; }
      return hit;
    },

    exec(cmd, val) {
      this.restoreSelection();
      document.execCommand('styleWithCSS', false, true);
      const ok = document.execCommand(cmd, false, val == null ? null : val);
      this.changed();
      return ok;
    },
    changed() { this.record(); document.dispatchEvent(new CustomEvent('cw:change')); },

    insertHTML(html) {
      this.restoreSelection();
      document.execCommand('styleWithCSS', false, false);
      document.execCommand('insertHTML', false, html);
      this.changed();
    },
    /** Insert inline content (equations, fields, references) exactly at the caret, keeping surrounding spaces. */
    insertInline(html) {
      this.restoreSelection();
      const s = window.getSelection();
      if (!s.rangeCount || !this.inEditor()) { ed().focus(); return this.insertHTML(html); }
      const r = s.getRangeAt(0);
      r.deleteContents();
      const t = document.createElement('template'); t.innerHTML = html;
      const frag = t.content; const last = frag.lastChild;
      const after = document.createTextNode('\u00a0');
      r.insertNode(frag);
      if (last && last.parentNode) last.after(after);
      const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true);
      s.removeAllRanges(); s.addRange(nr); this.saveSelection();
      this.changed();
    },
    /** Insert block level content (tables, boxes, breaks) after the current paragraph without merging it into the text. */
    insertBlock(html, focusInside) {
      this.restoreSelection();
      const root = ed();
      let blk = this.currentBlock();
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const nodes = [...tmp.childNodes].filter((n) => n.nodeType === 1 || n.nodeValue.trim());
      if (!nodes.length) return;
      if (!blk) root.append(...nodes);
      else if (blk.tagName === 'P' && !blk.textContent.trim() && !blk.querySelector('img,table')) blk.replaceWith(...nodes);
      else {
        const s = window.getSelection();
        let atStart = false;
        if (s.rangeCount) { const r = document.createRange(); r.selectNodeContents(blk); r.setEnd(s.getRangeAt(0).startContainer, s.getRangeAt(0).startOffset); atStart = !r.toString().trim(); }
        if (atStart && blk.textContent.trim()) blk.before(...nodes); else blk.after(...nodes);
      }
      const last = nodes[nodes.length - 1];
      if (!last.nextElementSibling) { const p = document.createElement('p'); p.innerHTML = '<br>'; last.after(p); }
      let target = focusInside ? nodes[0] : last.nextElementSibling;
      if (target && target.isContentEditable === false) target = last.nextElementSibling;
      if (target) {
        const leaf = target.querySelector && (target.querySelector('td,th,p,li,code') || target);
        const r = document.createRange(); r.selectNodeContents(leaf || target); r.collapse(!focusInside ? true : false);
        if (focusInside) { r.selectNodeContents(leaf || target); }
        const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); this.saveSelection();
      }
      this.changed();
    },

    /* Undo history: snapshots of the document with the caret position */
    history: { stack: [], idx: -1, timer: null, lock: false },
    _path(node) {
      const root = ed(); const path = [];
      while (node && node !== root) { const p = node.parentNode; if (!p) return null; path.unshift([...p.childNodes].indexOf(node)); node = p; }
      return node === root ? path : null;
    },
    _node(path) { let n = ed(); for (const i of path || []) { if (!n.childNodes[i]) return null; n = n.childNodes[i]; } return n; },
    snapshot() {
      const s = window.getSelection();
      let sel = null;
      if (s.rangeCount && ed().contains(s.anchorNode)) { const r = s.getRangeAt(0); sel = [this._path(r.startContainer), r.startOffset, this._path(r.endContainer), r.endOffset]; }
      return { html: ed().innerHTML, sel };
    },
    record() {
      const H = this.history;
      if (H.lock) return;
      clearTimeout(H.timer);
      const snap = this.snapshot();
      const top = H.stack[H.idx];
      if (top && top.html === snap.html) { top.sel = snap.sel; return; }
      H.stack.splice(H.idx + 1);
      H.stack.push(snap);
      if (H.stack.length > 300) H.stack.shift();
      H.idx = H.stack.length - 1;
    },
    recordSoon(ms) { const H = this.history; clearTimeout(H.timer); H.timer = setTimeout(() => this.record(), ms == null ? 500 : ms); },
    resetHistory() { this.history.stack = []; this.history.idx = -1; this.record(); },
    _restore(snap) {
      const H = this.history; H.lock = true;
      ed().innerHTML = snap.html;
      ed().querySelectorAll('mark.find-hit').forEach((m) => m.replaceWith(...m.childNodes));
      try {
        if (snap.sel) {
          const a = this._node(snap.sel[0]), b = this._node(snap.sel[2]);
          if (a && b) { const r = document.createRange(); r.setStart(a, Math.min(snap.sel[1], a.length != null ? a.length : a.childNodes.length)); r.setEnd(b, Math.min(snap.sel[3], b.length != null ? b.length : b.childNodes.length)); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); savedRange = r.cloneRange(); }
        }
      } catch (e) { /* caret restore is best effort */ }
      H.lock = false;
      document.dispatchEvent(new CustomEvent('cw:change', { detail: { history: true } }));
    },
    undo() {
      const H = this.history;
      this.record();
      if (H.idx <= 0) return false;
      H.idx--; this._restore(H.stack[H.idx]); return true;
    },
    redo() {
      const H = this.history;
      if (H.idx >= H.stack.length - 1) return false;
      H.idx++; this._restore(H.stack[H.idx]); return true;
    },

    /* Text formatting */
    toggle(cmd) { this.exec(cmd); },
    fontName(name) { this.exec('fontName', name); },
    fontSize(pt) {
      this.restoreSelection();
      document.execCommand('styleWithCSS', false, false);
      document.execCommand('fontSize', false, '7');
      ed().querySelectorAll('font[size="7"]').forEach((f) => {
        const span = document.createElement('span');
        span.style.fontSize = pt + 'pt';
        while (f.firstChild) span.appendChild(f.firstChild);
        f.replaceWith(span);
      });
      ed().querySelectorAll('span[style*="xxx-large"]').forEach((s) => { s.style.fontSize = pt + 'pt'; });
      this.changed();
    },
    growFont(dir) {
      const cur = Math.round(parseFloat(getComputedStyle(this.closest('*') || ed()).fontSize) * 0.75) || 11;
      const steps = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];
      let i = steps.findIndex((s) => s >= cur);
      if (i < 0) i = steps.length - 1;
      this.fontSize(steps[Math.max(0, Math.min(steps.length - 1, i + dir))]);
    },
    foreColor(c) { this.exec('foreColor', c); },
    highlight(c) { this.exec('hiliteColor', c === 'transparent' ? 'transparent' : c); },
    clearFormat() {
      this.exec('removeFormat');
      this.selectedBlocks().forEach((b) => { b.removeAttribute('style'); });
      this.changed();
    },
    changeCase(mode) {
      this.restoreSelection();
      const s = window.getSelection();
      const text = s.toString();
      if (!text) return;
      let out = text;
      if (mode === 'upper') out = text.toUpperCase();
      else if (mode === 'lower') out = text.toLowerCase();
      else if (mode === 'title') out = text.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
      else if (mode === 'sentence') out = text.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
      document.execCommand('insertText', false, out);
      this.changed();
    },

    /* Paragraph formatting */
    setStyle(style) {
      this.restoreSelection();
      const map = { normal: 'P', h1: 'H1', h2: 'H2', h3: 'H3', h4: 'H4', quote: 'BLOCKQUOTE', code: 'PRE', title: 'P', subtitle: 'P' };
      document.execCommand('formatBlock', false, map[style] || 'P');
      this.selectedBlocks().forEach((b) => {
        b.classList.remove('title', 'subtitle');
        if (style === 'title' || style === 'subtitle') b.classList.add(style);
        if (!b.className) b.removeAttribute('class');
      });
      this.changed();
    },
    align(where) {
      this.exec({ left: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight', justify: 'justifyFull' }[where]);
    },
    lineSpacing(v) {
      this.restoreSelection();
      this.selectedBlocks().forEach((b) => { b.style.lineHeight = v; });
      this.changed();
    },
    paragraphSpacing(after) {
      this.restoreSelection();
      this.selectedBlocks().forEach((b) => { b.style.marginBottom = after; });
      this.changed();
    },
    list(kind) {
      this.restoreSelection();
      const inUl = this.closest('ul');
      if (kind === 'check') {
        if (inUl && inUl.classList.contains('checklist')) { document.execCommand('insertUnorderedList'); }
        else {
          if (!inUl) document.execCommand('insertUnorderedList');
          const ul = this.closest('ul');
          if (ul) ul.classList.add('checklist');
        }
      } else if (kind === 'bullet') {
        if (inUl && inUl.classList.contains('checklist')) inUl.classList.remove('checklist');
        else document.execCommand('insertUnorderedList');
      } else document.execCommand('insertOrderedList');
      this.changed();
    },
    indent(dir) {
      this.restoreSelection();
      if (this.closest('li')) { document.execCommand(dir > 0 ? 'indent' : 'outdent'); this.changed(); return; }
      this.selectedBlocks().forEach((b) => {
        const cur = parseFloat(b.style.marginLeft) || 0;
        const next = Math.max(0, cur + dir * 36);
        b.style.marginLeft = next ? next + 'px' : '';
      });
      this.changed();
    },

    /* Insert */
    insertTable(rows, cols) {
      let h = '<table><thead><tr>' + '<th><br></th>'.repeat(cols) + '</tr></thead><tbody>';
      for (let r = 1; r < rows; r++) h += '<tr>' + '<td><br></td>'.repeat(cols) + '</tr>';
      this.insertBlock(h + '</tbody></table>', true);
    },
    tableOp(op) {
      this.restoreSelection();
      const cell = this.closest('td,th');
      if (!cell) return;
      const row = cell.parentElement;
      const table = cell.closest('table');
      const idx = [...row.cells].indexOf(cell);
      const mkCell = (tag) => { const c = document.createElement(tag); c.innerHTML = '<br>'; return c; };
      if (op === 'rowAbove' || op === 'rowBelow') {
        const nr = document.createElement('tr');
        [...row.cells].forEach(() => nr.appendChild(mkCell('td')));
        if (op === 'rowAbove' && row.parentElement.tagName !== 'THEAD') row.before(nr);
        else if (row.parentElement.tagName === 'THEAD') { const tb = table.tBodies[0] || table.createTBody(); tb.prepend(nr); }
        else row.after(nr);
      } else if (op === 'colLeft' || op === 'colRight') {
        [...table.rows].forEach((r) => {
          const ref = r.cells[idx];
          const c = mkCell(ref ? ref.tagName.toLowerCase() : 'td');
          if (!ref) r.appendChild(c); else if (op === 'colLeft') ref.before(c); else ref.after(c);
        });
      } else if (op === 'delRow') {
        if (table.rows.length <= 1) table.remove(); else row.remove();
      } else if (op === 'delCol') {
        if (row.cells.length <= 1) table.remove(); else [...table.rows].forEach((r) => r.cells[idx] && r.cells[idx].remove());
      } else if (op === 'delTable') {
        table.remove();
      } else if (op === 'striped') {
        table.classList.toggle('striped');
      } else if (op === 'header') {
        const first = table.rows[0];
        const toTh = first.cells[0].tagName === 'TD';
        [...first.cells].forEach((c) => {
          const n = document.createElement(toTh ? 'th' : 'td');
          n.innerHTML = c.innerHTML; c.replaceWith(n);
        });
      }
      this.changed();
    },
    insertImage(src, alt) {
      this.insertHTML('<img src="' + src + '" alt="' + CW.Convert.esc(alt || '') + '">');
    },
    insertLink(url, text) {
      this.restoreSelection();
      const s = window.getSelection();
      const safe = /^(https?:|mailto:|tel:|#)/i.test(url) ? url : 'https://' + url;
      const existing = this.closest('a');
      if (existing) { existing.href = safe; if (text) existing.textContent = text; this.changed(); return; }
      if (s.toString()) document.execCommand('createLink', false, safe);
      else this.insertHTML('<a href="' + CW.Convert.esc(safe) + '">' + CW.Convert.esc(text || url) + '</a>&nbsp;');
      this.changed();
    },
    unlink() { this.exec('unlink'); },
    insertPageBreak() { this.insertBlock('<div class="page-break" contenteditable="false"></div>'); },
    insertHr() { this.insertBlock('<hr>'); },
    insertCallout() { this.insertBlock('<div class="callout"><p><strong>Note:</strong> Type your note here.</p></div>', true); },
    insertTextbox() { this.insertBlock('<div class="textbox"><p>Text box</p></div>', true); },
    insertCode() { this.insertBlock('<pre><code>// Your code here</code></pre>', true); },
    insertSignature(name) { this.insertBlock('<p class="signature">' + CW.Convert.esc(name || 'Signature') + '</p>'); },
    insertDate(fmt) {
      const d = new Date();
      const s = fmt === 'long' ? d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
        : fmt === 'time' ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
          : d.toLocaleDateString();
      this.insertHTML(CW.Convert.esc(s));
    },
    headings() {
      return [...ed().querySelectorAll('h1,h2,h3,p.title')].filter((h) => h.textContent.trim());
    },
    buildToc() {
      const hs = [...ed().querySelectorAll('h1,h2,h3')].filter((h) => h.textContent.trim());
      const pageH = document.getElementById('page').offsetHeight / Math.max(1, Editor.pageCount());
      let h = '<div class="toc" contenteditable="false"><div class="toc-title">Contents</div>';
      hs.forEach((x, i) => {
        if (!x.id) x.id = 'h' + Date.now().toString(36) + i;
        const pg = Math.max(1, Math.ceil((x.offsetTop + 1) / pageH));
        h += '<a href="#' + x.id + '" class="t' + x.tagName[1] + '">' + CW.Convert.esc(x.textContent.trim()) + '<span>' + pg + '</span></a>';
      });
      if (!hs.length) h += '<p>Add headings to build the table of contents.</p>';
      return h + '</div>';
    },
    insertToc() {
      const existing = ed().querySelector('.toc');
      if (existing) { existing.outerHTML = this.buildToc(); this.changed(); return 'updated'; }
      this.insertBlock(this.buildToc());
      return 'inserted';
    },

    /* Comments */
    addComment(id) {
      this.restoreSelection();
      const s = window.getSelection();
      if (!s.rangeCount || s.isCollapsed) return false;
      const r = s.getRangeAt(0);
      const mark = document.createElement('mark');
      mark.className = 'cmt'; mark.dataset.comment = id;
      try { r.surroundContents(mark); }
      catch (e) { mark.appendChild(r.extractContents()); r.insertNode(mark); }
      this.changed();
      return mark.textContent;
    },
    removeComment(id) {
      ed().querySelectorAll('mark.cmt[data-comment="' + id + '"]').forEach((m) => m.replaceWith(...m.childNodes));
      this.changed();
    },

    /* Find and replace */
    clearFind() {
      ed().querySelectorAll('mark.find-hit').forEach((m) => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); });
    },
    find(q, opts) {
      this.clearFind();
      if (!q) return [];
      const flags = opts.matchCase ? 'g' : 'gi';
      const src = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(opts.wholeWord ? '\\b' + src + '\\b' : src, flags);
      const walker = document.createTreeWalker(ed(), NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      const hits = [];
      nodes.forEach((node) => {
        const text = node.nodeValue;
        const matches = [...text.matchAll(re)];
        if (!matches.length) return;
        let cur = node;
        let offset = 0;
        matches.forEach((m) => {
          const start = m.index - offset;
          const mid = cur.splitText(start);
          const after = mid.splitText(m[0].length);
          const mark = document.createElement('mark');
          mark.className = 'find-hit';
          mid.replaceWith(mark); mark.appendChild(mid);
          hits.push(mark);
          cur = after; offset = m.index + m[0].length;
        });
      });
      return hits;
    },

    /* Format painter */
    captureFormat() {
      this.restoreSelection();
      const s = window.getSelection();
      let n = s.anchorNode; if (n && n.nodeType === 3) n = n.parentNode;
      if (!n || !ed().contains(n)) return null;
      const cs = getComputedStyle(n);
      return { bold: +cs.fontWeight >= 600, italic: cs.fontStyle === 'italic', underline: cs.textDecorationLine.includes('underline'), strike: cs.textDecorationLine.includes('line-through'), color: cs.color, font: cs.fontFamily, size: cs.fontSize };
    },
    applyFormat(f) {
      const s = window.getSelection();
      if (!f || s.isCollapsed) return;
      document.execCommand('removeFormat');
      document.execCommand('styleWithCSS', false, true);
      if (f.bold) document.execCommand('bold');
      if (f.italic) document.execCommand('italic');
      if (f.underline) document.execCommand('underline');
      if (f.strike) document.execCommand('strikeThrough');
      document.execCommand('foreColor', false, f.color);
      document.execCommand('fontName', false, f.font);
      this.changed();
    },

    /* Statistics */
    stats() {
      const src = ed().querySelector('del.tc') ? (() => { const c = ed().cloneNode(true); c.querySelectorAll('del.tc').forEach((d) => d.remove()); c.style.position = 'absolute'; c.style.left = '-99999px'; document.body.appendChild(c); const t = c.innerText; c.remove(); return t; })() : ed().innerText;
      const text = (src || '').replace(/\u00a0/g, ' ');
      const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
      const chars = text.replace(/\n/g, '').length;
      const charsNoSpace = text.replace(/\s/g, '').length;
      const paras = [...ed().querySelectorAll('p,h1,h2,h3,h4,li,blockquote,pre')].filter((p) => p.textContent.trim()).length;
      const sentences = (text.match(/[^.!?]+[.!?]+/g) || []).length;
      return { words, chars, charsNoSpace, paras, sentences, readMin: Math.max(words ? 1 : 0, Math.round(words / 230)), speakMin: Math.max(words ? 1 : 0, Math.round(words / 140)), pages: this.pageCount() };
    },
    pageCount() {
      const page = document.getElementById('page');
      if (!page || document.body.classList.contains('web-layout')) return 1;
      const ph = parseFloat(getComputedStyle(page).getPropertyValue('--ph')) || 297;
      const pxPerMm = 3.7795;
      return Math.max(1, Math.ceil((page.offsetHeight - 2) / (ph * pxPerMm)));
    },

    /* Read aloud */
    speak() {
      if (!('speechSynthesis' in window)) return false;
      if (speechSynthesis.speaking) { speechSynthesis.cancel(); return 'stopped'; }
      const sel = window.getSelection().toString();
      const u = new SpeechSynthesisUtterance(sel || ed().innerText);
      u.rate = 1;
      speechSynthesis.speak(u);
      return 'speaking';
    }
  };

  window.CW = window.CW || {};
  CW.Editor = Editor;
})();
