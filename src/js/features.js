/* Advanced features: references, design themes, tables, mailings, proofing, history, protection, charts and more. */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const E = CW.Editor, UI = CW.UI, Store = CW.Store, Conv = CW.Convert;
  const esc = (s) => Conv.esc(s);
  const ed = () => E.el();
  const App = () => CW.App;
  const I = (n, c) => CW.icon(n, c);

  /* ---------- Small helpers ---------- */
  function wrapSelection(apply) {
    E.restoreSelection();
    const s = window.getSelection();
    if (!s.rangeCount || s.isCollapsed) { UI.toast('Select some text first'); return false; }
    const r = s.getRangeAt(0);
    const span = document.createElement('span');
    apply(span);
    try { r.surroundContents(span); } catch (e) { span.appendChild(r.extractContents()); r.insertNode(span); }
    const nr = document.createRange(); nr.selectNodeContents(span); s.removeAllRanges(); s.addRange(nr);
    E.changed();
    return true;
  }
  function selectedCells() {
    E.restoreSelection();
    const s = window.getSelection();
    if (!s.rangeCount) return [];
    const r = s.getRangeAt(0);
    const start = E.closest('td,th');
    const table = start ? start.closest('table') : null;
    if (!table) return [];
    const hit = [...table.querySelectorAll('td,th')].filter((c) => r.intersectsNode(c));
    return hit.length ? hit : [start];
  }
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === '\t' || c === ';') { row.push(cur.trim()); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur.trim()); if (row.some((x) => x)) rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    row.push(cur.trim()); if (row.some((x) => x)) rows.push(row);
    return rows;
  }

  /* ---------- Footnotes ---------- */
  const Footnotes = {
    insert() {
      E.restoreSelection();
      const id = 'fn' + Date.now().toString(36);
      const s = window.getSelection();
      if (!s.rangeCount || !E.inEditor()) { UI.toast('Click in the document where the footnote should go'); return; }
      const r = s.getRangeAt(0); r.collapse(false);
      const sup = document.createElement('sup');
      sup.className = 'fn-ref'; sup.dataset.fn = id; sup.setAttribute('contenteditable', 'false'); sup.textContent = '?';
      r.insertNode(sup);
      let sec = ed().querySelector('section.footnotes');
      if (!sec) { sec = document.createElement('section'); sec.className = 'footnotes'; sec.innerHTML = '<ol></ol>'; ed().appendChild(sec); }
      const li = document.createElement('li'); li.id = id; li.innerHTML = 'Footnote text';
      sec.querySelector('ol').appendChild(li);
      Footnotes.renumber();
      const nr = document.createRange(); nr.selectNodeContents(li); s.removeAllRanges(); s.addRange(nr); E.saveSelection();
      li.scrollIntoView({ block: 'center', behavior: 'smooth' });
      E.changed();
    },
    renumber() {
      const refs = [...ed().querySelectorAll('sup.fn-ref')];
      let sec = ed().querySelector('section.footnotes');
      if (!refs.length) { if (sec) sec.remove(); return; }
      if (!sec) { sec = document.createElement('section'); sec.className = 'footnotes'; sec.innerHTML = '<ol></ol>'; ed().appendChild(sec); }
      const ol = sec.querySelector('ol') || sec.appendChild(document.createElement('ol'));
      const seen = new Set();
      refs.forEach((ref, i) => {
        ref.textContent = String(i + 1);
        let li = ol.querySelector('#' + CSS.escape(ref.dataset.fn));
        if (!li) { li = document.createElement('li'); li.id = ref.dataset.fn; li.textContent = 'Footnote text'; }
        ol.appendChild(li); seen.add(ref.dataset.fn);
      });
      [...ol.children].forEach((li) => { if (!seen.has(li.id)) li.remove(); });
      if (ed().lastElementChild !== sec) ed().appendChild(sec);
    },
    /** Turn Mammoth's footnote markup into Codexus footnotes after a .docx import. */
    fromImport(html) {
      const d = document.createElement('div'); d.innerHTML = html;
      const notes = [...d.querySelectorAll('li[id^="footnote-"], li[id^="endnote-"]')];
      if (!notes.length) return html;
      const sec = document.createElement('section'); sec.className = 'footnotes'; const ol = document.createElement('ol'); sec.appendChild(ol);
      notes.forEach((li) => {
        const id = 'fn' + li.id.replace(/\W/g, '');
        li.querySelectorAll('a[href^="#footnote-ref"], a[href^="#endnote-ref"]').forEach((a) => a.remove());
        const n = document.createElement('li'); n.id = id; n.innerHTML = li.innerHTML.replace(/<\/?p>/g, ' ').trim(); ol.appendChild(n);
        const ref = d.querySelector('a[href="#' + li.id + '"]');
        if (ref) { const sup = document.createElement('sup'); sup.className = 'fn-ref'; sup.dataset.fn = id; sup.setAttribute('contenteditable', 'false'); sup.textContent = '1'; (ref.closest('sup') || ref).replaceWith(sup); }
        const list = li.parentElement; li.remove(); if (list && !list.children.length) list.remove();
      });
      d.appendChild(sec);
      return d.innerHTML;
    }
  };

  /* ---------- Header and footer fields, page numbers ---------- */
  const FIELD = (f) => '<span class="fld" data-f="' + f + '" contenteditable="false">' + (f === 'page' ? '1' : f === 'pages' ? (E.pageCount() || 1) : esc(App().doc.title)) + '</span>';
  const PageNumbers = {
    set(where, align, format) {
      const el = where === 'header' ? $('#pageHeader') : $('#pageFooter');
      el.innerHTML = format === 'of' ? 'Page ' + FIELD('page') + ' of ' + FIELD('pages') : format === 'title' ? FIELD('title') + '\u2003' + FIELD('page') : FIELD('page');
      el.style.textAlign = align;
      E.changed();
    },
    remove() { [$('#pageHeader'), $('#pageFooter')].forEach((el) => el.querySelectorAll('.fld[data-f=page], .fld[data-f=pages]').forEach((f) => f.remove())); E.changed(); },
    refresh() { document.querySelectorAll('.page-header .fld[data-f=pages], .page-footer .fld[data-f=pages]').forEach((f) => { f.textContent = E.pageCount(); }); document.querySelectorAll('.page-header .fld[data-f=title], .page-footer .fld[data-f=title]').forEach((f) => { f.textContent = App().doc.title; }); },
    /** CSS @page margin box rules so every printed page repeats the header and footer with live page numbers. */
    pageRules() {
      const box = (el, edge) => {
        if (!el.textContent.trim()) return '';
        let content = '';
        el.childNodes.forEach((n) => {
          if (n.nodeType === 3) content += JSON.stringify(n.nodeValue) + ' ';
          else if (n.classList && n.classList.contains('fld')) content += n.dataset.f === 'page' ? 'counter(page) ' : n.dataset.f === 'pages' ? 'counter(pages) ' : JSON.stringify(App().doc.title) + ' ';
          else content += JSON.stringify(n.textContent) + ' ';
        });
        const al = el.style.textAlign === 'right' ? 'right' : el.style.textAlign === 'center' ? 'center' : 'left';
        return '@' + edge + '-' + al + ' { content: ' + content + '; font: 9pt sans-serif; color: #6a7491; }';
      };
      return box($('#pageHeader'), 'top') + box($('#pageFooter'), 'bottom');
    }
  };

  /* ---------- Bookmarks and cross references ---------- */
  const Bookmarks = {
    add(name) {
      const id = 'bm-' + name.trim().replace(/[^\p{L}\p{N}_]+/gu, '_');
      if (ed().querySelector('#' + CSS.escape(id))) { UI.toast('A bookmark with that name already exists'); return; }
      E.restoreSelection();
      const s = window.getSelection();
      const a = document.createElement('a'); a.id = id; a.className = 'bm'; a.dataset.name = name.trim();
      const r = s.getRangeAt(0);
      if (s.isCollapsed) { a.innerHTML = '\u200b'; r.insertNode(a); }
      else { try { r.surroundContents(a); } catch (e) { a.appendChild(r.extractContents()); r.insertNode(a); } }
      E.changed(); UI.toast('Bookmark "' + name + '" added');
    },
    targets() {
      const hs = [...ed().querySelectorAll('h1,h2,h3')].filter((h) => h.textContent.trim());
      hs.forEach((h, i) => { if (!h.id) h.id = 'h' + Date.now().toString(36) + i; });
      return [...hs.map((h) => ({ id: h.id, label: h.textContent.trim(), kind: 'Heading' })), ...[...ed().querySelectorAll('a.bm')].map((b) => ({ id: b.id, label: b.dataset.name || b.id, kind: 'Bookmark' })), ...[...ed().querySelectorAll('figure[id], img[id], table[id]')].map((x) => ({ id: x.id, label: x.alt || x.id, kind: 'Object' }))];
    }
  };

  /* ---------- Design themes ---------- */
  const THEMES = {
    codexus: { name: 'Codexus', body: 'Calibri', head: 'Calibri', title: '18203A', h1: '1F3FA8', h2: '2F55D4', h3: '33415F', accent: '6A8CF4' },
    classic: { name: 'Classic', body: 'Cambria', head: 'Cambria', title: '111111', h1: '111111', h2: '333333', h3: '444444', accent: '555555' },
    modern: { name: 'Modern', body: 'Segoe UI', head: 'Segoe UI', title: '0B3D3A', h1: '0F766E', h2: '0D9488', h3: '115E59', accent: '14B8A6' },
    elegant: { name: 'Elegant', body: 'Georgia', head: 'Georgia', title: '3B0A1E', h1: '7A1F3D', h2: '9F2B52', h3: '5B1530', accent: 'C0567A' },
    fresh: { name: 'Fresh', body: 'Verdana', head: 'Trebuchet MS', title: '1B3A1B', h1: '2E7D32', h2: '43A047', h3: '33691E', accent: '7CB342' },
    sunset: { name: 'Sunset', body: 'Garamond', head: 'Garamond', title: '3E1F00', h1: 'C2410C', h2: 'EA580C', h3: '9A3412', accent: 'F59E0B' }
  };
  const Design = {
    THEMES,
    theme(L) { return THEMES[(L && L.theme) || 'codexus'] || THEMES.codexus; },
    apply(page, L) {
      const t = Design.theme(L);
      const st = page.style;
      st.setProperty('--doc-font', '"' + (L.font || t.body) + '", "Carlito", "Segoe UI", Arial, sans-serif');
      st.setProperty('--head-font', '"' + (L.font && L.theme === 'codexus' ? L.font : t.head) + '", "Carlito", "Segoe UI", Arial, sans-serif');
      st.setProperty('--doc-size', (L.fontSize || 11) + 'pt');
      ['title', 'h1', 'h2', 'h3', 'accent'].forEach((k) => st.setProperty('--c-' + k, '#' + t[k]));
      st.setProperty('--line-h', { compact: 1.2, normal: 1.5, relaxed: 1.8 }[L.spacing || 'normal']);
      st.setProperty('--para-gap', { compact: '.25em', normal: '.6em', relaxed: '1em' }[L.spacing || 'normal']);
      page.classList.toggle('page-border', !!L.border);
      page.classList.toggle('hyphenate', !!L.hyphen);
      page.dataset.dtheme = L.theme || 'codexus';
    }
  };

  /* ---------- Version history ---------- */
  const Versions = {
    key: () => 'ver_' + App().doc.id,
    async list() { const r = await Store.get(Versions.key()); return (r && r.versions) || []; },
    async snapshot(reason) {
      const d = App().doc;
      const html = ed().innerHTML;
      const list = await Versions.list();
      if (list[0] && list[0].html === html) return false;
      list.unshift({ t: Date.now(), title: $('#docTitle').value, html, header: $('#pageHeader').innerHTML, footer: $('#pageFooter').innerHTML, words: E.stats().words, reason: reason || 'Saved' });
      await Store.put({ id: Versions.key(), kind: 'versions', versions: list.slice(0, 40) });
      return true;
    },
    async restore(i) {
      const list = await Versions.list();
      const v = list[i]; if (!v) return;
      await Versions.snapshot('Before restoring a version');
      ed().innerHTML = Conv.sanitize(v.html);
      $('#pageHeader').innerHTML = Conv.sanitize(v.header || '');
      $('#pageFooter').innerHTML = Conv.sanitize(v.footer || '');
      E.changed();
      UI.toast('Version from ' + new Date(v.t).toLocaleString() + ' restored');
    }
  };

  /* ---------- AutoCorrect and AutoFormat as you type ---------- */
  const REPLACE = [['(c)', '©'], ['(r)', '®'], ['(tm)', '™'], ['->', '→'], ['<-', '←'], ['=>', '⇒'], ['...', '…'], ['1/2', '½'], ['1/4', '¼'], ['3/4', '¾'], ['+-', '±'], ['!=', '≠'], ['<=', '≤'], ['>=', '≥'], ['teh', 'the'], ['adn', 'and'], ['recieve', 'receive'], ['seperate', 'separate'], ['occured', 'occurred'], ['untill', 'until'], ['wich', 'which'], ['definately', 'definitely'], ['accomodate', 'accommodate'], ['alot', 'a lot'], ['i', 'I']];
  const AutoCorrect = {
    enabled() { return Store.pref('autocorrect') !== false; },
    beforeInput(e) {
      if (!AutoCorrect.enabled() || e.inputType !== 'insertText' || (CW.Track && CW.Track.on())) return;
      if (e.data === '"' || e.data === "'") {
        const s = window.getSelection(); if (!s.rangeCount) return;
        const r = s.getRangeAt(0); const n = r.startContainer;
        const prev = n.nodeType === 3 ? n.nodeValue.slice(0, r.startOffset).slice(-1) : '';
        const open = !prev || /[\s(\[{\u2014]/.test(prev);
        e.preventDefault();
        document.execCommand('insertText', false, e.data === '"' ? (open ? '\u201C' : '\u201D') : (open ? '\u2018' : '\u2019'));
      }
    },
    afterInput(e) {
      if (!AutoCorrect.enabled() || e.inputType !== 'insertText' || e.data !== ' ' || (CW.Track && CW.Track.on())) return;
      const s = window.getSelection(); if (!s.rangeCount) return;
      const r = s.getRangeAt(0); const node = r.startContainer;
      if (node.nodeType !== 3) return;
      const before = node.nodeValue.slice(0, r.startOffset);
      const blk = E.currentBlock();
      // Lists and headings from typed markers at the start of a paragraph
      if (blk && blk.tagName === 'P' && blk.firstChild === node && before.replace(/\u00a0/g, ' ').length <= 5) {
        const m = before.replace(/\u00a0/g, ' ').match(/^(\*|-|1\.|1\)|#{1,3}|>|\[\]) $/);
        if (m) {
          const sel = document.createRange(); sel.setStart(node, 0); sel.setEnd(node, r.startOffset);
          s.removeAllRanges(); s.addRange(sel); document.execCommand('delete');
          E.saveSelection();
          const k = m[1];
          if (k === '*' || k === '-') E.list('bullet');
          else if (k === '1.' || k === '1)') E.list('number');
          else if (k === '[]') E.list('check');
          else if (k === '>') E.setStyle('quote');
          else E.setStyle('h' + k.length);
          return;
        }
      }
      const word = before.slice(0, -1).match(/(\S+)$/);
      if (!word) return;
      const w = word[1];
      const hit = REPLACE.find(([a]) => a === w || (a.length > 3 && a === w.toLowerCase()));
      if (hit) {
        const start = r.startOffset - 1 - w.length;
        const sel = document.createRange(); sel.setStart(node, start); sel.setEnd(node, r.startOffset - 1);
        s.removeAllRanges(); s.addRange(sel);
        document.execCommand('insertText', false, hit[0] === w ? hit[1] : hit[1]);
        const after = document.createRange(); after.setStart(s.anchorNode, s.anchorOffset + 1 > s.anchorNode.length ? s.anchorNode.length : s.anchorOffset + 1); after.collapse(true);
        s.removeAllRanges(); s.addRange(after);
        return;
      }
      // Capitalise the first letter of a sentence
      const plain = before.slice(0, -1);
      const startIdx = plain.length - w.length;
      const lead = plain.slice(0, startIdx);
      const isFirst = (blk && blk.firstChild === node && !lead.trim()) || /[.!?]\s+$/.test(lead);
      if (isFirst && /^\p{Ll}[\p{L}']+$/u.test(w) && w.length > 1 && blk && !/^(PRE|CODE)$/.test(blk.tagName)) {
        const sel = document.createRange(); sel.setStart(node, startIdx); sel.setEnd(node, startIdx + 1);
        s.removeAllRanges(); s.addRange(sel);
        document.execCommand('insertText', false, w[0].toUpperCase());
        const after = document.createRange(); after.setStart(node, r.startOffset); after.collapse(true);
        s.removeAllRanges(); s.addRange(after);
      }
    }
  };

  /* ---------- Document checker (style and grammar hints) ---------- */
  const Checker = {
    run() {
      const issues = [];
      const blocks = [...ed().querySelectorAll('p,li,h1,h2,h3,h4,blockquote,td,th')].filter((b) => !b.querySelector('p,li') && !b.closest('section.footnotes,.toc'));
      const add = (b, type, msg, re, fix) => issues.push({ b, type, msg, re, fix });
      blocks.forEach((b) => {
        const t = b.textContent;
        let m;
        const rep = /\b(\p{L}+)\s+\1\b/giu;
        while ((m = rep.exec(t))) add(b, 'Repeated word', '"' + m[0] + '"', m[0], m[1]);
        if (/\S {2,}\S/.test(t.replace(/\u00a0/g, ' '))) add(b, 'Spacing', 'More than one space between words', '  ', ' ');
        if (/ [,.;:!?]/.test(t)) add(b, 'Spacing', 'Space before punctuation', null, null);
        const sentences = t.match(/[^.!?]+[.!?]+/g) || [];
        sentences.forEach((sn) => {
          const words = sn.trim().split(/\s+/).length;
          if (words > 35) add(b, 'Clarity', 'Long sentence (' + words + ' words). Consider splitting it.', null, null);
          const first = sn.trim()[0];
          if (first && /\p{Ll}/u.test(first) && !/^(PRE)$/.test(b.tagName)) add(b, 'Capitalisation', 'Sentence starts with a lowercase letter: "' + sn.trim().slice(0, 30) + '"', null, null);
          if (/\b(is|are|was|were|been|being|be)\s+\w+ed\b/i.test(sn)) add(b, 'Style', 'Possible passive voice: "' + sn.trim().slice(0, 50) + '…"', null, null);
        });
        [['very unique', 'unique'], ['could of', 'could have'], ['should of', 'should have'], ['would of', 'would have'], ['alot', 'a lot'], ['irregardless', 'regardless'], ['in order to', 'to'], ['at this point in time', 'now'], ['due to the fact that', 'because']].forEach(([bad, good]) => {
          if (new RegExp('\\b' + bad + '\\b', 'i').test(t)) add(b, bad === 'in order to' || bad.includes('point') || bad.includes('fact') ? 'Conciseness' : 'Grammar', 'Consider "' + good + '" instead of "' + bad + '"', bad, good);
        });
      });
      return issues;
    },
    fix(issue) {
      if (!issue.re) return false;
      const w = document.createTreeWalker(issue.b, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode;
        const i = n.nodeValue.toLowerCase().indexOf(issue.re.toLowerCase().replace(/\u00a0/g, ' '));
        if (i >= 0) { n.nodeValue = n.nodeValue.slice(0, i) + issue.fix + n.nodeValue.slice(i + issue.re.length); E.changed(); return true; }
      }
      return false;
    },
    readability(text) {
      const words = (text.match(/[\p{L}']+/gu) || []);
      const sentences = Math.max(1, (text.match(/[.!?]+/g) || []).length);
      const syl = words.reduce((a, w) => a + Math.max(1, (w.toLowerCase().replace(/e$/, '').match(/[aeiouy]+/g) || []).length), 0);
      if (!words.length) return null;
      const score = 206.835 - 1.015 * (words.length / sentences) - 84.6 * (syl / words.length);
      const s = Math.max(0, Math.min(100, Math.round(score)));
      return { score: s, label: s >= 80 ? 'Very easy' : s >= 60 ? 'Easy' : s >= 50 ? 'Fairly difficult' : s >= 30 ? 'Difficult' : 'Very difficult' };
    }
  };

  /* ---------- Protection: password encryption and mark as final ---------- */
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function deriveKey(password, salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const Protect = {
    available: () => !!(window.crypto && crypto.subtle),
    async encrypt(json, password) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(password, salt);
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json));
      return JSON.stringify({ format: 'codexus-write-encrypted', version: 1, kdf: 'PBKDF2-SHA256-250000', salt: b64(salt), iv: b64(iv), data: b64(data) });
    },
    async decrypt(obj, password) {
      const key = await deriveKey(password, unb64(obj.salt));
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.data));
      return JSON.parse(new TextDecoder().decode(plain));
    },
    askPassword(title) {
      return new Promise((resolve) => {
        let done = false;
        UI.modal({ title, body: '<div class="field"><label for="pw1">Password</label><input id="pw1" type="password" autocomplete="new-password"></div>', actions: [{ label: 'Cancel', run: () => { done = true; resolve(null); } }, { label: 'OK', primary: true, run: (m) => { done = true; resolve(m.querySelector('#pw1').value); } }], onOpen: (m) => { const obs = new MutationObserver(() => { if (!m.isConnected) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(document.getElementById('modalRoot'), { childList: true }); } });
      });
    },
    setFinal(on) {
      App().doc.final = on;
      Protect.applyFinal();
      E.changed();
    },
    applyFinal() {
      const on = !!App().doc.final;
      ed().setAttribute('contenteditable', on || App().view === 'read' ? 'false' : 'true');
      let bar = $('#infoBar');
      if (on) {
        if (!bar) { bar = document.createElement('div'); bar.id = 'infoBar'; bar.className = 'info-bar'; $('#canvas').prepend(bar); }
        bar.innerHTML = I('lock') + '<span><b>Marked as final.</b> The author has marked this document as final to discourage editing.</span><button class="btn" data-cmd="markFinal">Edit anyway</button>';
      } else if (bar) bar.remove();
    }
  };

  /* ---------- Charts ---------- */
  const PALETTE = ['#2f55d4', '#36c6e8', '#f5b400', '#0f9d8a', '#d93025', '#8e24aa', '#f57c00', '#6a8cf4'];
  const Charts = {
    render(spec) {
      const W = 900, H = 520, c = document.createElement('canvas');
      c.width = W * 2; c.height = H * 2;
      const x = c.getContext('2d'); x.scale(2, 2);
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      x.font = '600 22px Segoe UI, Inter, Arial, sans-serif'; x.fillStyle = '#18203a'; x.textAlign = 'center';
      x.fillText(spec.title || '', W / 2, 38);
      const data = spec.rows.filter((r) => !isNaN(r[1]));
      if (!data.length) return c.toDataURL('image/png');
      x.font = '14px Segoe UI, Inter, Arial, sans-serif';
      if (spec.type === 'pie') {
        const total = data.reduce((a, r) => a + Math.max(0, r[1]), 0) || 1;
        let a0 = -Math.PI / 2; const cx = 300, cy = 285, R = 180;
        data.forEach((r, i) => {
          const a1 = a0 + (Math.max(0, r[1]) / total) * Math.PI * 2;
          x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, a0, a1); x.closePath(); x.fillStyle = PALETTE[i % PALETTE.length]; x.fill();
          x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); a0 = a1;
        });
        x.textAlign = 'left';
        data.forEach((r, i) => { x.fillStyle = PALETTE[i % PALETTE.length]; x.fillRect(540, 140 + i * 32, 18, 18); x.fillStyle = '#33415f'; x.fillText(r[0] + '  ' + Math.round((r[1] / total) * 100) + '%', 568, 154 + i * 32); });
        return c.toDataURL('image/png');
      }
      const L = 80, T = 70, Rr = W - 40, B = H - 70;
      const max = Math.max(...data.map((r) => r[1]), 0), min = Math.min(...data.map((r) => r[1]), 0);
      const span = (max - min) || 1;
      const step = Math.pow(10, Math.floor(Math.log10(span / 5))); const nice = Math.ceil(span / 5 / step) * step;
      const top = Math.ceil(max / nice) * nice, bot = Math.floor(min / nice) * nice;
      const y = (v) => B - ((v - bot) / ((top - bot) || 1)) * (B - T);
      x.strokeStyle = '#e1e6f0'; x.fillStyle = '#7c86a2'; x.textAlign = 'right'; x.lineWidth = 1;
      for (let v = bot; v <= top + 1e-9; v += nice) { x.beginPath(); x.moveTo(L, y(v)); x.lineTo(Rr, y(v)); x.stroke(); x.fillText(+v.toFixed(6) + '', L - 10, y(v) + 5); }
      const bw = (Rr - L) / data.length;
      x.textAlign = 'center';
      if (spec.type === 'line') {
        x.strokeStyle = PALETTE[0]; x.lineWidth = 3; x.beginPath();
        data.forEach((r, i) => { const px = L + bw * i + bw / 2; i ? x.lineTo(px, y(r[1])) : x.moveTo(px, y(r[1])); }); x.stroke();
        data.forEach((r, i) => { const px = L + bw * i + bw / 2; x.fillStyle = '#fff'; x.beginPath(); x.arc(px, y(r[1]), 5, 0, 7); x.fill(); x.strokeStyle = PALETTE[0]; x.lineWidth = 2.5; x.stroke(); });
      } else {
        data.forEach((r, i) => { const px = L + bw * i + bw * 0.18; x.fillStyle = PALETTE[i % PALETTE.length]; const y0 = y(Math.max(0, bot)); x.fillRect(px, Math.min(y(r[1]), y0), bw * 0.64, Math.abs(y0 - y(r[1]))); });
      }
      x.fillStyle = '#48526e';
      data.forEach((r, i) => x.fillText(String(r[0]).slice(0, 16), L + bw * i + bw / 2, B + 24));
      return c.toDataURL('image/png');
    },
    dialog(existing) {
      const spec = existing || { type: 'bar', title: 'Sales by quarter', rows: [['Q1', 120], ['Q2', 180], ['Q3', 150], ['Q4', 220]] };
      E.saveSelection();
      UI.modal({
        title: existing ? 'Edit chart' : 'Insert chart', wide: true,
        body: '<div style="display:grid;grid-template-columns:1fr 1.3fr;gap:16px"><div><div class="field"><label>Chart type</label><select id="chType"><option value="bar">Column</option><option value="line">Line</option><option value="pie">Pie</option></select></div><div class="field"><label>Title</label><input id="chTitle"></div><div class="field"><label>Data, one row per line: label, value</label><textarea id="chData" style="min-height:160px"></textarea></div></div><div><img id="chPrev" style="width:100%;border:1px solid var(--line);border-radius:8px" alt="Chart preview"></div></div>',
        actions: [{ label: 'Cancel' }, { label: existing ? 'Update' : 'Insert', primary: true, run: (m) => { const sp = read(m); const src = Charts.render(sp); if (existing && existing.img) { existing.img.src = src; existing.img.dataset.chart = JSON.stringify(sp); E.changed(); } else E.insertHTML('<img src="' + src + '" alt="' + esc(sp.title || 'Chart') + '" data-chart="' + esc(JSON.stringify(sp)) + '" style="width: 100%;">'); } }],
        onOpen: (m) => {
          m.querySelector('#chType').value = spec.type; m.querySelector('#chTitle').value = spec.title; m.querySelector('#chData').value = spec.rows.map((r) => r.join(', ')).join('\n');
          const upd = () => { m.querySelector('#chPrev').src = Charts.render(read(m)); };
          m.querySelectorAll('select,input,textarea').forEach((el) => el.addEventListener('input', upd)); upd();
        }
      });
      function read(m) { return { type: m.querySelector('#chType').value, title: m.querySelector('#chTitle').value, rows: m.querySelector('#chData').value.split('\n').map((l) => { const p = l.split(','); return [p.slice(0, -1).join(',').trim() || p[0].trim(), parseFloat(p[p.length - 1])]; }).filter((r) => r[0] && !isNaN(r[1])) }; }
    }
  };

  /* ---------- Cover pages ---------- */
  const COVERS = {
    bold: (t) => '<div class="cover cover-bold"><p class="title">' + esc(t) + '</p><p class="subtitle">Document subtitle</p><p class="cover-meta">' + esc(App().doc.author || 'Author name') + ' · ' + new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) + '</p></div>',
    minimal: (t) => '<div class="cover cover-minimal"><p class="cover-kicker">REPORT</p><p class="title">' + esc(t) + '</p><hr><p class="cover-meta">Prepared by ' + esc(App().doc.author || 'Author name') + '</p></div>',
    centered: (t) => '<div class="cover cover-centered"><p class="title" style="text-align: center;">' + esc(t) + '</p><p class="subtitle" style="text-align: center;">Document subtitle</p><p class="cover-meta" style="text-align: center;">' + new Date().getFullYear() + '</p></div>'
  };

  /* ---------- Mail merge ---------- */
  const Merge = {
    data() { return App().doc.merge || null; },
    setData(rows) { if (rows.length < 2) { UI.toast('The list needs a header row and at least one record'); return false; } App().doc.merge = { headers: rows[0], rows: rows.slice(1), preview: false, idx: 0 }; E.changed(); return true; },
    field(name) { E.insertInline('<span class="mf" contenteditable="false" data-f="' + esc(name) + '">\u00AB' + esc(name) + '\u00BB</span>'); },
    preview(on, idx) {
      const m = Merge.data(); if (!m) return;
      m.preview = on; if (idx != null) m.idx = Math.max(0, Math.min(m.rows.length - 1, idx));
      ed().querySelectorAll('span.mf').forEach((s) => { const c = m.headers.indexOf(s.dataset.f); s.textContent = on ? (m.rows[m.idx][c] || '') : '\u00AB' + s.dataset.f + '\u00BB'; s.classList.toggle('preview', on); });
    },
    async finish() {
      const m = Merge.data(); if (!m) return;
      Merge.preview(false);
      const tpl = ed().innerHTML;
      const parts = m.rows.map((row) => { const d = document.createElement('div'); d.innerHTML = tpl; d.querySelectorAll('span.mf').forEach((s) => s.replaceWith(document.createTextNode(row[m.headers.indexOf(s.dataset.f)] || ''))); return d.innerHTML; });
      const doc = App().newDoc();
      doc.title = App().doc.title + ' (merged)';
      doc.html = parts.join('<div class="page-break" contenteditable="false"></div>');
      doc.layout = Object.assign({}, App().doc.layout);
      App().applyDoc(doc); E.changed();
      UI.toast(m.rows.length + ' letters created in a new document');
    }
  };

  /* ---------- Right pane: comments, changes and checker ---------- */
  const Pane = {
    mode: 'comments',
    show(mode) { Pane.mode = mode; $('#commentPane').hidden = false; Pane.render(); },
    render() {
      const seg = $('#rightSeg');
      if (seg) seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.r === Pane.mode));
      if (Pane.mode === 'comments') return UI.renderComments();
      const list = $('#commentList');
      if (Pane.mode === 'changes') {
        const ch = CW.Track.list();
        list.innerHTML = '<div class="pane-actions"><button class="btn" data-x="acc">Accept all</button><button class="btn" data-x="rej">Reject all</button></div>' + (ch.length ? ch.map((c) => '<div class="comment-card change-' + (c.kind === 'Inserted' ? 'ins' : 'del') + '" data-i="' + c.i + '"><div class="who">' + esc(c.author) + '<span class="when">' + UI.ago(c.time) + '</span></div><div class="body"><b>' + c.kind + ':</b> ' + esc(c.text.slice(0, 120)) + '</div><div class="acts"><button data-a="1">Accept</button><button data-a="0">Reject</button></div></div>').join('') : '<div class="empty-note">No tracked changes. Turn on Track Changes on the Review tab and every insertion and deletion will be recorded here.</div>');
        list.querySelector('[data-x=acc]').onclick = () => { CW.Track.acceptAll(); Pane.render(); };
        list.querySelector('[data-x=rej]').onclick = () => { CW.Track.rejectAll(); Pane.render(); };
        list.querySelectorAll('.comment-card').forEach((card) => card.onclick = (e) => {
          const c = ch[+card.dataset.i];
          if (e.target.dataset.a === '1') { CW.Track.accept(c.node); Pane.render(); }
          else if (e.target.dataset.a === '0') { CW.Track.reject(c.node); Pane.render(); }
          else c.node.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
        return;
      }
      if (Pane.mode === 'checker') {
        const issues = Checker.run();
        const rd = Checker.readability(ed().innerText || '');
        list.innerHTML = (rd ? '<div class="stat" style="margin-bottom:10px"><b>' + rd.score + '</b><span>Readability score: ' + rd.label + '</span></div>' : '') + (issues.length ? issues.map((x, i) => '<div class="comment-card check" data-i="' + i + '"><div class="who">' + esc(x.type) + '</div><div class="body">' + esc(x.msg) + '</div><div class="acts">' + (x.fix != null && x.re ? '<button data-f="1">Fix</button>' : '') + '<button data-f="0">Ignore</button></div></div>').join('') : '<div class="empty-note">No issues found. Nice writing!</div>');
        list.querySelectorAll('.comment-card').forEach((card) => card.onclick = (e) => {
          const x = issues[+card.dataset.i];
          if (e.target.dataset.f === '1') { Checker.fix(x); Pane.render(); return; }
          if (e.target.dataset.f === '0') { card.remove(); return; }
          x.b.scrollIntoView({ block: 'center', behavior: 'smooth' });
          const r = document.createRange(); r.selectNodeContents(x.b); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        });
      }
    }
  };

  /* ---------- Commands ---------- */
  const C = CW.Commands;
  const run = (n, a, el) => CW.run(n, a, el);
  Object.assign(C, {
    footnote: { label: 'Insert footnote', icon: 'footnote', keys: 'Ctrl+Alt+F', run: () => Footnotes.insert() },
    bookmark: { label: 'Bookmark', icon: 'bookmark', run: () => { E.saveSelection(); UI.prompt('Add bookmark', [{ label: 'Bookmark name' }], ([n]) => { if (n.trim()) Bookmarks.add(n); }); } },
    crossRef: { label: 'Cross reference', icon: 'link', run: (a, el) => {
      E.saveSelection();
      const ts = Bookmarks.targets();
      if (!ts.length) return UI.toast('Add headings or bookmarks first');
      UI.menu(el, [{ title: 'Link to' }, ...ts.slice(0, 30).map((t) => ({ label: t.label.slice(0, 50), hint: t.kind, run: () => { E.insertInline('<a href="#' + esc(t.id) + '" class="xref">' + esc(t.label) + '</a>'); } }))]);
    } },
    pageNumber: { label: 'Page numbers', icon: 'hash', run: (a, el) => UI.menu(el, [{ title: 'Bottom of page' }, { label: 'Bottom, centre', run: () => PageNumbers.set('footer', 'center') }, { label: 'Bottom, right', run: () => PageNumbers.set('footer', 'right') }, { label: 'Bottom, Page X of Y', run: () => PageNumbers.set('footer', 'center', 'of') }, { title: 'Top of page' }, { label: 'Top, right', run: () => PageNumbers.set('header', 'right') }, { label: 'Top, title and number', run: () => PageNumbers.set('header', 'right', 'title') }, '-', { label: 'Remove page numbers', icon: 'trash', run: () => PageNumbers.remove() }]) },
    equation: { label: 'Equation', icon: 'sigma', run: (a, el, existing) => {
      E.saveSelection();
      const tex0 = existing ? existing.dataset.tex : 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}';
      UI.modal({ title: existing ? 'Edit equation' : 'Insert equation', wide: true,
        body: '<div class="field"><label for="eqIn">Type the equation (LaTeX style, for example \\frac{a}{b}, x^2, \\sqrt{x}, \\alpha, \\sum_{i=1}^{n})</label><input id="eqIn" style="font-family:Consolas,monospace"></div><div class="eq-preview" id="eqPrev"></div><div class="menu-title">Examples</div><div class="eq-samples">' + CW.Equation.samples.map(([n, t], i) => '<button class="btn" data-s="' + i + '">' + esc(n) + '</button>').join('') + '</div>',
        actions: [{ label: 'Cancel' }, { label: existing ? 'Update' : 'Insert', primary: true, run: (m) => { const t = m.querySelector('#eqIn').value.trim(); if (!t) return; if (existing) { existing.outerHTML = CW.Equation.html(t); E.changed(); } else E.insertInline(CW.Equation.html(t)); } }],
        onOpen: (m) => { const inp = m.querySelector('#eqIn'); inp.value = tex0; const upd = () => { m.querySelector('#eqPrev').innerHTML = CW.Equation.toMathML(inp.value, true); }; inp.oninput = upd; upd(); m.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { inp.value = CW.Equation.samples[+b.dataset.s][1]; upd(); }); }
      });
    } },
    chart: { label: 'Chart', icon: 'chart', run: () => Charts.dialog() },
    coverPage: { label: 'Cover page', icon: 'cover', run: (a, el) => UI.menu(el, [{ label: 'Bold blue', run: () => cover('bold') }, { label: 'Minimal', run: () => cover('minimal') }, { label: 'Centred', run: () => cover('centered') }]) },

    designTheme: { label: 'Document theme', icon: 'palette', hidden: true, active: (a) => (App().doc.layout.theme || 'codexus') === a, run: (a) => setL('theme', a) },
    themeMenu: { label: 'Themes', icon: 'palette', run: (a, el) => UI.menu(el, Object.entries(THEMES).map(([k, t]) => ({ label: t.name, hint: t.head, icon: (App().doc.layout.theme || 'codexus') === k ? 'check' : null, run: () => setL('theme', k) }))) },
    docFont: { label: 'Document font', icon: 'type', run: (a, el) => UI.menu(el, [{ label: 'Theme font', icon: !App().doc.layout.font ? 'check' : null, run: () => setL('font', '') }, ...UI.FONTS.map((f) => ({ label: f, icon: App().doc.layout.font === f ? 'check' : null, run: () => setL('font', f) }))]) },
    docSize: { label: 'Document text size', icon: 'type', run: (a, el) => UI.menu(el, [10, 10.5, 11, 12, 13, 14].map((n) => ({ label: n + ' pt', icon: +(App().doc.layout.fontSize || 11) === n ? 'check' : null, run: () => setL('fontSize', n) }))) },
    docSpacing: { label: 'Paragraph spacing', icon: 'spacing', run: (a, el) => UI.menu(el, [['compact', 'Compact'], ['normal', 'Normal'], ['relaxed', 'Relaxed']].map(([k, l]) => ({ label: l, icon: (App().doc.layout.spacing || 'normal') === k ? 'check' : null, run: () => setL('spacing', k) }))) },
    pageBorder: { label: 'Page border', icon: 'margins', active: () => !!App().doc.layout.border, run: () => setL('border', !App().doc.layout.border) },
    hyphenation: { label: 'Automatic hyphenation', icon: 'hyphen', active: () => !!App().doc.layout.hyphen, run: () => { setL('hyphen', !App().doc.layout.hyphen); UI.toast('Hyphenation ' + (App().doc.layout.hyphen ? 'on' : 'off')); } },

    smallCaps: { label: 'Small caps', icon: 'smallcaps', run: () => wrapSelection((s) => { s.style.fontVariant = 'small-caps'; }) },
    allCaps: { label: 'All caps', icon: 'upper', run: () => wrapSelection((s) => { s.style.textTransform = 'uppercase'; }) },
    letterSpacing: { label: 'Character spacing', icon: 'spacingH', run: (a, el) => { E.saveSelection(); UI.menu(el, [['-0.5px', 'Condensed'], ['0', 'Normal'], ['1px', 'Expanded'], ['3px', 'Very wide']].map(([v, l]) => ({ label: l, run: () => wrapSelection((s) => { s.style.letterSpacing = v === '0' ? 'normal' : v; }) }))); } },
    textEffects: { label: 'Text effects', icon: 'sparkles', run: (a, el) => { E.saveSelection(); UI.menu(el, [{ label: 'Small caps', run: () => run('smallCaps') }, { label: 'All caps', run: () => run('allCaps') }, { label: 'Double underline', run: () => wrapSelection((s) => { s.style.textDecoration = 'underline double'; }) }, { label: 'Shadow', run: () => wrapSelection((s) => { s.style.textShadow = '1px 1px 2px rgba(0,0,0,.35)'; }) }, { label: 'Outline', run: () => wrapSelection((s) => { s.style.webkitTextStroke = '1px currentColor'; s.style.color = 'transparent'; }) }, '-', { label: 'Character spacing…', run: () => run('letterSpacing', null, el) }]); } },

    borders: { label: 'Borders and shading', icon: 'borders', run: (a, el) => { E.saveSelection(); UI.menu(el, [{ title: 'Borders' }, { label: 'Box', run: () => blocks((b) => { b.classList.remove('p-bottom'); b.classList.add('p-box'); }) }, { label: 'Bottom border', run: () => blocks((b) => { b.classList.remove('p-box'); b.classList.add('p-bottom'); }) }, { label: 'No border', run: () => blocks((b) => { b.classList.remove('p-box', 'p-bottom'); }) }, { title: 'Shading' }, ...[['', 'None'], ['#eef2fd', 'Blue'], ['#fff8e1', 'Yellow'], ['#e8f5e9', 'Green'], ['#fce4ec', 'Pink'], ['#f1f3f8', 'Grey']].map(([c, l]) => ({ label: l, run: () => blocks((b) => { b.style.backgroundColor = c; }) }))]); } },
    dropCap: { label: 'Drop cap', icon: 'dropcap', run: () => blocks((b) => b.classList.toggle('dropcap')) },

    tMerge: { label: 'Merge cells', icon: 'merge', run: () => {
      const cells = selectedCells();
      if (cells.length < 2) return UI.toast('Select two or more cells in one row to merge');
      const row = cells[0].parentElement;
      if (cells.some((c) => c.parentElement !== row)) return UI.toast('Select cells in a single row to merge');
      cells.sort((x, y) => x.cellIndex - y.cellIndex);
      const first = cells[0];
      first.colSpan = cells.reduce((n, c) => n + (c.colSpan || 1), 0);
      cells.slice(1).forEach((c) => { if (c.textContent.trim()) first.innerHTML += ' ' + c.innerHTML; c.remove(); });
      E.changed();
    } },
    tSplit: { label: 'Split cell', icon: 'split', run: () => {
      const c = E.closest('td,th'); if (!c || (c.colSpan || 1) < 2) return UI.toast('Click in a merged cell to split it');
      const n = c.colSpan; c.colSpan = 1;
      for (let i = 1; i < n; i++) { const x = document.createElement(c.tagName.toLowerCase()); x.innerHTML = '<br>'; c.after(x); }
      E.changed();
    } },
    tShade: { label: 'Cell shading', icon: 'droplet', run: (a, el) => { const cells = selectedCells(); if (!cells.length) return UI.toast('Click in a table first'); UI.colorPicker(el, 'highlight', (c) => { cells.forEach((x) => { x.style.backgroundColor = c === 'transparent' ? '' : c; }); E.changed(); }); } },
    tSortAsc: { label: 'Sort A to Z', icon: 'sort', run: () => sortTable(1) },
    tSortDesc: { label: 'Sort Z to A', icon: 'sort', run: () => sortTable(-1) },
    tAlign: { label: 'Cell alignment', icon: 'alignCenter', run: (a, el) => { const cells = selectedCells(); UI.menu(el, [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']].map(([v, l]) => ({ label: l, run: () => { cells.forEach((x) => { x.style.textAlign = v; }); E.changed(); } }))); } },

    trackChanges: { label: 'Track changes on or off', icon: 'track', active: () => App().doc && App().doc.track, keys: mod() + '+Shift+E', run: () => { const on = CW.Track.toggle(); UI.toast('Track Changes ' + (on ? 'on. Edits are now recorded.' : 'off')); CW.App.renderRibbon(); E.changed(); } },
    acceptChange: { label: 'Accept change', icon: 'check', run: (a, el) => UI.menu(el, [{ label: 'Accept this change', run: () => { if (!CW.Track.acceptCurrent()) UI.toast('Place the cursor in a tracked change'); Pane.render(); } }, { label: 'Accept all changes', run: () => { UI.toast(CW.Track.acceptAll() + ' changes accepted'); Pane.render(); } }]) },
    rejectChange: { label: 'Reject change', icon: 'x', run: (a, el) => UI.menu(el, [{ label: 'Reject this change', run: () => { if (!CW.Track.rejectCurrent()) UI.toast('Place the cursor in a tracked change'); Pane.render(); } }, { label: 'Reject all changes', run: () => { UI.toast(CW.Track.rejectAll() + ' changes rejected'); Pane.render(); } }]) },
    nextChange: { label: 'Next change', icon: 'chevronRight', run: () => { if (!CW.Track.next()) UI.toast('No tracked changes'); } },
    prevChange: { label: 'Previous change', icon: 'chevronLeft', run: () => { if (!CW.Track.prev()) UI.toast('No tracked changes'); } },
    showMarkup: { label: 'Show or hide markup', icon: 'eye', run: () => { document.body.classList.toggle('tc-final'); UI.toast(document.body.classList.contains('tc-final') ? 'Showing the final document without markup' : 'Showing all markup'); } },
    changesPane: { label: 'Reviewing pane', icon: 'sidebar', run: () => Pane.show('changes') },
    checkDoc: { label: 'Check document', icon: 'spell', tags: 'grammar editor proofread', run: () => Pane.show('checker') },

    history: { label: 'Version history', icon: 'clock', run: () => UI.openBackstage('history') },
    encrypt: { label: 'Protect with password', icon: 'lock', tags: 'encrypt security', run: async () => {
      if (!Protect.available()) return UI.toast('Password protection is not available on this device');
      const pw = await Protect.askPassword('Choose a password');
      if (!pw) return;
      if (pw.length < 6) return UI.toast('Use at least 6 characters');
      const pw2 = await Protect.askPassword('Type the password again');
      if (pw !== pw2) return UI.toast('The passwords do not match');
      const plain = await (await App().buildBlob('cxw')).text();
      const blob = new Blob([await Protect.encrypt(plain, pw)], { type: 'application/json' });
      const name = ($('#docTitle').value.trim() || 'Document') + ' (protected).cxw';
      const where = await CW.Platform.save(name.replace(/[^\p{L}\p{N} ._()-]+/gu, ''), blob, { saveAs: true });
      if (where) UI.toast('Encrypted copy saved. Keep the password safe: it cannot be recovered.', 4500);
    } },
    markFinal: { label: 'Mark as final', icon: 'lock', active: () => !!App().doc.final, run: () => { Protect.setFinal(!App().doc.final); App().renderRibbon(); UI.toast(App().doc.final ? 'Marked as final' : 'Editing enabled'); } },
    options: { label: 'Options', icon: 'settings', run: () => UI.openBackstage('options') },

    mmRecipients: { label: 'Select recipients', icon: 'users', run: () => {
      UI.modal({ title: 'Select recipients', wide: true, body: '<p style="margin-top:0;color:var(--ink-2)">Paste a list with a header row (comma or tab separated), or open a .csv file.</p><div class="field"><textarea id="mmData" style="min-height:180px;font-family:Consolas,monospace">Name,Company,City\nPriya Shah,Northwind Labs,Colombo\nDaniel Wong,Blue Harbor,Singapore\nMei Chen,Contoso,Sydney</textarea></div><input type="file" id="mmFile" accept=".csv,.txt">',
        actions: [{ label: 'Cancel' }, { label: 'Use this list', primary: true, run: (m) => { if (!Merge.setData(parseCSV(m.querySelector('#mmData').value))) return false; UI.toast(Merge.data().rows.length + ' recipients ready'); CW.App.renderRibbon(); } }],
        onOpen: (m) => { m.querySelector('#mmFile').onchange = async (e) => { const f = e.target.files[0]; if (f) m.querySelector('#mmData').value = await f.text(); }; } });
    } },
    mmField: { label: 'Insert merge field', icon: 'field', run: (a, el) => { const m = Merge.data(); if (!m) return UI.toast('Select recipients first'); E.saveSelection(); UI.menu(el, m.headers.map((h) => ({ label: h, run: () => Merge.field(h) }))); } },
    mmPreview: { label: 'Preview results', icon: 'eye', run: () => { const m = Merge.data(); if (!m) return UI.toast('Select recipients first'); Merge.preview(!m.preview); UI.toast(m.preview ? 'Previewing recipient ' + (m.idx + 1) + ' of ' + m.rows.length : 'Showing merge fields'); } },
    mmNext: { label: 'Next recipient', icon: 'chevronRight', run: () => { const m = Merge.data(); if (!m) return; Merge.preview(true, m.idx + 1); UI.toast('Recipient ' + (m.idx + 1) + ' of ' + m.rows.length); } },
    mmPrev: { label: 'Previous recipient', icon: 'chevronLeft', run: () => { const m = Merge.data(); if (!m) return; Merge.preview(true, m.idx - 1); UI.toast('Recipient ' + (m.idx + 1) + ' of ' + m.rows.length); } },
    mmFinish: { label: 'Finish and merge', icon: 'merge', run: () => { if (!Merge.data()) return UI.toast('Select recipients first'); Merge.finish(); } }
  });
  function mod() { return /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl'; }
  function setL(k, v) { App().doc.layout[k] = v; App().applyLayout(); App().renderRibbon(); E.changed(); }
  function blocks(fn) { E.restoreSelection(); const bs = E.selectedBlocks(); if (!bs.length) return UI.toast('Click in a paragraph first'); bs.forEach(fn); E.changed(); }
  function cover(kind) {
    const first = ed().firstElementChild;
    const html = COVERS[kind]($('#docTitle').value || 'Document title') + '<div class="page-break" contenteditable="false"></div>';
    const existing = ed().querySelector(':scope > .cover');
    if (existing) { const br = existing.nextElementSibling; if (br && br.classList.contains('page-break')) br.remove(); existing.remove(); }
    const t = document.createElement('div'); t.innerHTML = html;
    ed().prepend(...t.childNodes);
    E.changed(); ed().scrollIntoView({ block: 'start' });
  }
  function sortTable(dir) {
    const cell = E.closest('td,th'); if (!cell) return UI.toast('Click in the column you want to sort by');
    const table = cell.closest('table'); const idx = cell.cellIndex;
    const body = table.tBodies[0]; if (!body) return;
    const rows = [...body.rows].filter((r) => r.cells.length === table.rows[0].cells.length || true);
    rows.sort((a, b) => dir * String(a.cells[idx] ? a.cells[idx].textContent : '').localeCompare(String(b.cells[idx] ? b.cells[idx].textContent : ''), undefined, { numeric: true, sensitivity: 'base' }));
    rows.forEach((r) => body.appendChild(r));
    E.changed();
  }

  CW.Features = { Footnotes, PageNumbers, Bookmarks, Design, Versions, AutoCorrect, Checker, Protect, Charts, Merge, Pane, parseCSV, wrapSelection, THEMES };
})();
