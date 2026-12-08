/* Codexus Write application controller: document state, commands, ribbon and lifecycle. */
(function () {
  const VERSION = '1.1.0';
  const $ = (s, r) => (r || document).querySelector(s);
  const E = CW.Editor, UI = CW.UI, Store = CW.Store, P = CW.Platform, Conv = CW.Convert;
  const I = (n, c) => CW.icon(n, c);
  const esc = (s) => Conv.esc(s);
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl';

  const App = { doc: null, tab: 'home', zoom: 1, painter: null, saveTimer: null, dirty: false };
  CW.App = App;
  CW.VERSION = VERSION;

  /* ---------- Document state ---------- */
  function defaultLayout() { return { size: 'A4', orient: 'portrait', margins: 'normal', columns: 1, pageColor: '', watermark: '', theme: 'codexus', font: '', fontSize: 11, spacing: 'normal', border: false, hyphen: false }; }
  const hfHtml = (v) => (v && /<[a-z]/i.test(v) ? Conv.sanitize(v) : esc(v || ''));
  function newDoc(tpl) {
    const t = (tpl || CW.Templates[0]).build();
    return {
      id: Store.uid(), title: t.title, html: t.html, header: '', footer: '',
      layout: Object.assign(defaultLayout(), t.layout || {}),
      comments: [], author: Store.pref('author') || '', created: Date.now(), updated: Date.now()
    };
  }
  function applyDoc(doc) {
    App.doc = doc;
    E.el().innerHTML = Conv.sanitize(doc.html || '<p><br></p>');
    $('#pageHeader').innerHTML = hfHtml(doc.header);
    $('#pageFooter').innerHTML = hfHtml(doc.footer);
    $('#docTitle').value = doc.title || 'Untitled document';
    doc.layout = Object.assign(defaultLayout(), doc.layout || {});
    applyLayout();
    document.body.classList.toggle('tracking', !!doc.track);
    if (doc.merge) doc.merge.preview = false;
    CW.Features.Protect.applyFinal();
    CW.Features.Footnotes.renumber();
    E.resetHistory();
    UI.renderComments();
    refreshPanes();
    updateStatus();
    setSaveState('saved');
    P.setWindowTitle((doc.title || 'Untitled') + ' · Codexus Write');
    Store.pref('lastDoc', doc.id);
  }
  function collect() {
    const d = App.doc;
    const clone = E.el().cloneNode(true);
    clone.querySelectorAll('mark.find-hit').forEach((m) => m.replaceWith(...m.childNodes));
    clone.querySelectorAll('img.sel').forEach((i) => i.classList.remove('sel'));
    d.html = clone.innerHTML;
    d.header = $('#pageHeader').innerHTML;
    d.footer = $('#pageFooter').innerHTML;
    d.title = $('#docTitle').value.trim() || 'Untitled document';
    const st = E.stats();
    d.words = st.words;
    d.preview = (E.el().innerText || '').slice(0, 140);
    if (d.merge && d.merge.preview) { const t = document.createElement('div'); t.innerHTML = d.html; t.querySelectorAll('span.mf').forEach((x) => { x.textContent = '\u00AB' + x.dataset.f + '\u00BB'; x.classList.remove('preview'); }); d.html = t.innerHTML; }
    return d;
  }
  async function persist() {
    collect();
    await Store.put(App.doc);
    App.dirty = false;
    setSaveState('saved');
  }
  function scheduleSave() {
    App.dirty = true;
    setSaveState('saving');
    clearTimeout(App.saveTimer);
    App.saveTimer = setTimeout(persist, 700);
  }
  function setSaveState(s) {
    const el = $('#saveState');
    el.innerHTML = s === 'saving' ? 'Saving…' : I('check') + 'Saved on this device';
  }
  App.loadFromLibrary = async (id) => {
    if (App.dirty) await persist();
    const d = await Store.get(id);
    if (d) { applyDoc(d); UI.toast('Opened ' + d.title); }
    UI.closeBackstage();
  };

  /* ---------- Layout ---------- */
  function applyLayout() {
    const L = App.doc.layout;
    const page = $('#page');
    page.dataset.size = L.size; page.dataset.orient = L.orient; page.dataset.margins = L.margins;
    page.classList.toggle('cols-2', +L.columns === 2);
    page.classList.toggle('cols-3', +L.columns === 3);
    page.style.background = L.pageColor || '';
    $('#watermark').innerHTML = L.watermark ? '<span>' + esc(L.watermark) + '</span>' : '';
    CW.Features.Design.apply(page, L);
    updateStatus();
  }
  function setLayout(k, v) { App.doc.layout[k] = v; applyLayout(); scheduleSave(); }
  function setZoom(z) {
    App.zoom = Math.max(0.5, Math.min(2, Math.round(z * 10) / 10));
    document.documentElement.style.setProperty('--zoom', App.zoom);
    $('#zoom').value = Math.round(App.zoom * 100);
    $('#zoomLabel').textContent = Math.round(App.zoom * 100) + '%';
  }
  function setView(v) {
    document.body.classList.toggle('web-layout', v === 'web');
    document.body.classList.toggle('read-mode', v === 'read');
    App.view = v;
    E.el().setAttribute('contenteditable', v === 'read' || (App.doc && App.doc.final) ? 'false' : 'true');
    document.querySelectorAll('[data-cmd=readMode],[data-cmd=printLayout],[data-cmd=webLayout]').forEach((b) => b.classList.toggle('on', b.dataset.cmd === { read: 'readMode', print: 'printLayout', web: 'webLayout' }[v]));
    updateStatus();
  }
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    document.body.dataset.theme = t;
    Store.pref('theme', t);
    renderRibbon();
  }

  /* ---------- Status and panes ---------- */
  let statusTimer = null;
  function updateStatus() {
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      const s = E.stats();
      $('#sbWords').textContent = s.words.toLocaleString() + ' word' + (s.words === 1 ? '' : 's');
      $('#sbRead').textContent = s.readMin + ' min read';
      $('#sbPages').textContent = 'Page ' + currentPage() + ' of ' + s.pages;
    }, 120);
  }
  function currentPage() {
    const page = $('#page'), canvas = $('#canvas');
    if (document.body.classList.contains('web-layout')) return 1;
    const ph = page.offsetHeight / E.pageCount();
    return Math.min(E.pageCount(), Math.max(1, Math.floor((canvas.scrollTop + canvas.clientHeight / 3) / (ph * App.zoom)) + 1));
  }
  function refreshPanes() {
    if ($('#navPane').hidden) return;
    const mode = $('#navSeg .on').dataset.nav;
    if (mode === 'outline') UI.renderOutline(); else UI.renderLibrary();
  }

  /* ---------- Export / import ---------- */
  function fileBase() { return ($('#docTitle').value.trim() || 'Untitled').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'Document'; }
  function cleanHtml() { collect(); const d = document.createElement('div'); d.innerHTML = App.doc.html; d.querySelectorAll('mark.cmt').forEach((m) => m.replaceWith(...m.childNodes)); CW.Track.finalize(d); return d; }
  async function buildBlob(fmt) {
    if (fmt === 'docx') {
      const L = App.doc.layout;
      const th = Object.assign({}, CW.Features.Design.theme(L));
      if (L.font) { th.body = L.font; if ((L.theme || 'codexus') === 'codexus') th.head = L.font; }
      const root = E.el().cloneNode(true);
      root.querySelectorAll('mark.cmt, mark.find-hit').forEach((m) => m.replaceWith(...m.childNodes));
      const live = [...E.el().querySelectorAll('img')]; root.querySelectorAll('img').forEach((im, i) => { const r = live[i] && live[i].getBoundingClientRect(); if (r && r.width) im.dataset.w = r.width / App.zoom; if (live[i]) { im.dataset.nw = live[i].naturalWidth; im.dataset.nh = live[i].naturalHeight; } });
      return CW.Docx.exportDocx(root, { title: App.doc.title, author: App.doc.author, size: L.size, orient: L.orient, margins: L.margins, columns: +L.columns, header: $('#pageHeader'), footer: $('#pageFooter'), zoom: App.zoom, theme: th, font: th.body, fontSizePt: +L.fontSize || 11, border: !!L.border, hyphen: !!L.hyphen, track: !!App.doc.track });
    }
    if (fmt === 'html') return new Blob([await Conv.standaloneHtml(App.doc.title, cleanHtml().innerHTML, App.doc.layout)], { type: 'text/html' });
    if (fmt === 'md') return new Blob([Conv.toMarkdown(cleanHtml())], { type: 'text/markdown' });
    if (fmt === 'txt') return new Blob([Conv.toText(cleanHtml())], { type: 'text/plain' });
    if (fmt === 'cxw') { collect(); return new Blob([JSON.stringify(Object.assign({ format: 'codexus-write', version: 1, app: VERSION }, App.doc), null, 1)], { type: 'application/json' }); }
  }
  async function exportAs(fmt, opts) {
    if (fmt === 'pdf') return exportPdf();
    try {
      const blob = await buildBlob(fmt);
      const name = fileBase() + '.' + fmt;
      const where = await P.save(name, blob, opts || { saveAs: true });
      if (where) {
        if ((fmt === 'docx' || fmt === 'cxw') && P.kind === 'desktop') { App.doc.path = where; scheduleSave(); }
        UI.toast('Saved ' + name);
      }
    } catch (e) { console.error(e); UI.toast('Export failed: ' + e.message, 4000); }
  }
  function injectPageRule() {
    const L = App.doc.layout;
    const m = { normal: '25.4mm', narrow: '12.7mm', moderate: '25.4mm 19.1mm', wide: '25.4mm 50.8mm' }[L.margins];
    let st = $('#pageRule');
    if (!st) { st = document.createElement('style'); st.id = 'pageRule'; document.head.appendChild(st); }
    const boxes = CW.Features.PageNumbers.pageRules();
    document.body.classList.toggle('print-boxes', !!boxes);
    st.textContent = '@page { size: ' + L.size + ' ' + L.orient + '; margin: ' + m + '; ' + boxes + ' }';
  }
  async function exportPdf() {
    injectPageRule();
    if (P.kind === 'desktop') {
      const where = await P.exportPdf(fileBase() + '.pdf');
      if (where) UI.toast('Saved ' + fileBase() + '.pdf');
      return;
    }
    if (P.kind === 'mobile') UI.toast('Choose Save as PDF in the print dialog', 3500);
    P.print();
  }
  async function openFile(f) {
    if (!f) return;
    const name = f.name || 'Document';
    const ext = (name.split('.').pop() || '').toLowerCase();
    try {
      if (App.dirty) await persist();
      let doc;
      if (ext === 'cxw') {
        let j = JSON.parse(await f.blob.text());
        if (j.format === 'codexus-write-encrypted') {
          if (!CW.Features.Protect.available()) throw new Error('password protected files cannot be opened on this device');
          const pw = await CW.Features.Protect.askPassword('Enter the password for ' + name);
          if (!pw) return;
          try { j = await CW.Features.Protect.decrypt(j, pw); } catch (e) { throw new Error('the password is not correct'); }
        }
        if (j.format !== 'codexus-write') throw new Error('Not a Codexus Write file');
        doc = Object.assign(newDoc(), j, { id: j.id || Store.uid() });
        delete doc.format; delete doc.version; delete doc.app;
      } else {
        let html;
        if (ext === 'docx') html = await CW.Docx.importDocx(f.blob);
        else if (ext === 'md' || ext === 'markdown') html = Conv.fromMarkdown(await f.blob.text());
        else if (ext === 'html' || ext === 'htm') { const d = new DOMParser().parseFromString(await f.blob.text(), 'text/html'); const a = d.querySelector('article.doc') || d.body; html = a.innerHTML; }
        else html = Conv.fromText(await f.blob.text());
        doc = newDoc();
        doc.html = html;
        doc.title = name.replace(/\.[^.]+$/, '');
      }
      if (f.path) doc.path = f.path;
      applyDoc(doc);
      await persist();
      UI.closeBackstage();
      UI.toast('Opened ' + name);
    } catch (e) { if (!/password/.test(e.message)) console.error(e); UI.toast('Could not open ' + name + ': ' + e.message, 4500); }
  }
  App.openFile = openFile;

  async function insertImageFile(file) {
    if (!file || !/^image\//.test(file.type)) return;
    const data = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
    const scaled = await downscale(data, 1600);
    E.insertImage(scaled, file.name);
  }
  function downscale(src, max) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        if (img.width <= max && img.height <= max) return res(src);
        const k = max / Math.max(img.width, img.height);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL(/png/.test(src.slice(0, 30)) ? 'image/png' : 'image/jpeg', 0.9));
      };
      img.onerror = () => res(src);
      img.src = src;
    });
  }

  /* ---------- Comments ---------- */
  App.focusComment = (id) => {
    document.querySelectorAll('mark.cmt').forEach((m) => m.classList.toggle('active', m.dataset.comment === id));
    document.querySelectorAll('.comment-card').forEach((c) => c.classList.toggle('active', c.dataset.c === id));
    const m = $('mark.cmt[data-comment="' + id + '"]');
    if (m) m.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  App.resolveComment = (id) => {
    E.removeComment(id);
    App.doc.comments = App.doc.comments.filter((c) => c.id !== id);
    UI.renderComments(); scheduleSave();
    UI.toast('Comment resolved');
  };

  /* ---------- Commands ---------- */
  const ex = (fn) => (arg, el) => fn(arg, el);
  const C = {
    new: { label: 'New document', icon: 'filePlus', keys: mod + '+N', run: () => UI.openBackstage('new') },
    open: { label: 'Open file', icon: 'open', keys: mod + '+O', run: async () => openFile(await P.open()) },
    save: { label: 'Save', icon: 'save', keys: mod + '+S', run: async () => {
      await persist();
      CW.Features.Versions.snapshot('Saved');
      if (P.kind === 'desktop') {
        const ext = App.doc.path && App.doc.path.split('.').pop().toLowerCase();
        if (ext === 'docx' || ext === 'cxw') { const b = await buildBlob(ext); await P.save(fileBase() + '.' + ext, b, { path: App.doc.path }); UI.toast('Saved'); }
        else await exportAs('docx');
      } else UI.toast('Saved to your library on this device');
    } },
    saveAs: { label: 'Save a copy (Codexus file)', icon: 'save', tags: 'cxw native', run: () => exportAs('cxw') },
    exportDocx: { label: 'Export as Word document (.docx)', icon: 'file', tags: 'word docx', run: () => exportAs('docx') },
    exportPdf: { label: 'Export as PDF', icon: 'file', tags: 'pdf', run: () => exportPdf() },
    exportHtml: { label: 'Export as web page (.html)', icon: 'globe', tags: 'html web', run: () => exportAs('html') },
    exportMd: { label: 'Export as Markdown (.md)', icon: 'code', tags: 'markdown md', run: () => exportAs('md') },
    exportTxt: { label: 'Export as plain text (.txt)', icon: 'file', tags: 'text txt', run: () => exportAs('txt') },
    print: { label: 'Print', icon: 'print', keys: mod + '+P', run: () => { injectPageRule(); P.print(); } },
    backstage: { label: 'File menu', icon: 'menu', run: () => UI.openBackstage('new'), hidden: true },
    properties: { label: 'Document properties', icon: 'info', run: () => UI.openBackstage('info') },
    about: { label: 'About Codexus Write', icon: 'sparkles', run: () => UI.openBackstage('about') },

    undo: { label: 'Undo', icon: 'undo', keys: mod + '+Z', run: () => { if (/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return document.execCommand('undo'); if (!E.undo()) UI.toast('Nothing to undo'); } },
    redo: { label: 'Redo', icon: 'redo', keys: mod + '+Y', run: () => { if (/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return document.execCommand('redo'); if (!E.redo()) UI.toast('Nothing to redo'); } },
    cut: { label: 'Cut', icon: 'cut', keys: mod + '+X', run: () => { E.restoreSelection(); if (!document.execCommand('cut')) UI.toast('Press ' + mod + '+X to cut'); } },
    copy: { label: 'Copy', icon: 'copy', keys: mod + '+C', run: () => { E.restoreSelection(); if (!document.execCommand('copy')) UI.toast('Press ' + mod + '+C to copy'); } },
    paste: { label: 'Paste', icon: 'paste', keys: mod + '+V', run: async () => {
      E.restoreSelection();
      if (P.kind === 'desktop' && window.codexusDesktop.paste) return window.codexusDesktop.paste();
      try { const t = await navigator.clipboard.readText(); E.restoreSelection(); document.execCommand('insertText', false, t); }
      catch (e) { UI.toast('Press ' + mod + '+V to paste'); }
    } },
    painter: { label: 'Format painter', icon: 'painter', run: () => {
      App.painter = E.captureFormat();
      document.body.classList.toggle('painter', !!App.painter);
      if (App.painter) UI.toast('Select text to apply the copied formatting');
    } },

    bold: { label: 'Bold', icon: 'bold', keys: mod + '+B', state: 'bold', run: () => E.toggle('bold') },
    italic: { label: 'Italic', icon: 'italic', keys: mod + '+I', state: 'italic', run: () => E.toggle('italic') },
    underline: { label: 'Underline', icon: 'underline', keys: mod + '+U', state: 'underline', run: () => E.toggle('underline') },
    strike: { label: 'Strikethrough', icon: 'strike', state: 'strikeThrough', run: () => E.toggle('strikeThrough') },
    sub: { label: 'Subscript', icon: 'sub', keys: mod + '+=', state: 'subscript', run: () => E.toggle('subscript') },
    sup: { label: 'Superscript', icon: 'sup', keys: mod + '+Shift+=', state: 'superscript', run: () => E.toggle('superscript') },
    fontColor: { label: 'Font colour', icon: 'fontColor', run: (a, el) => UI.colorPicker(el, 'font', (c) => { E.foreColor(c); const b = $('#fontColorBtn .bar'); if (b) b.style.background = c; }) },
    highlight: { label: 'Highlight', icon: 'highlight', run: (a, el) => UI.colorPicker(el, 'highlight', (c) => { E.highlight(c); const b = $('#highlightBtn .bar'); if (b && c !== 'transparent') b.style.background = c; }) },
    clearFormat: { label: 'Clear formatting', icon: 'eraser', run: () => E.clearFormat() },
    growFont: { label: 'Increase font size', icon: 'zoomIn', keys: mod + '+]', run: () => E.growFont(1), hidden: false },
    shrinkFont: { label: 'Decrease font size', icon: 'zoomOut', keys: mod + '+[', run: () => E.growFont(-1) },
    changeCase: { label: 'Change case', icon: 'upper', run: (a, el) => UI.menu(el, [
      { label: 'Sentence case.', run: () => E.changeCase('sentence') }, { label: 'lowercase', run: () => E.changeCase('lower') },
      { label: 'UPPERCASE', run: () => E.changeCase('upper') }, { label: 'Capitalise Each Word', run: () => E.changeCase('title') }]) },
    style: { label: 'Apply style', icon: 'layers', hidden: true, run: (a) => E.setStyle(a || 'normal') },
    heading1: { label: 'Heading 1', icon: 'layers', keys: mod + '+Alt+1', run: () => E.setStyle('h1') },
    heading2: { label: 'Heading 2', icon: 'layers', keys: mod + '+Alt+2', run: () => E.setStyle('h2') },
    heading3: { label: 'Heading 3', icon: 'layers', keys: mod + '+Alt+3', run: () => E.setStyle('h3') },
    normalText: { label: 'Normal text', icon: 'layers', keys: mod + '+Alt+0', run: () => E.setStyle('normal') },
    alignLeft: { label: 'Align left', icon: 'alignLeft', keys: mod + '+L', state: 'justifyLeft', run: () => E.align('left') },
    alignCenter: { label: 'Centre', icon: 'alignCenter', keys: mod + '+E', state: 'justifyCenter', run: () => E.align('center') },
    alignRight: { label: 'Align right', icon: 'alignRight', keys: mod + '+R', state: 'justifyRight', run: () => E.align('right') },
    alignJustify: { label: 'Justify', icon: 'alignJustify', keys: mod + '+J', state: 'justifyFull', run: () => E.align('justify') },
    bullets: { label: 'Bulleted list', icon: 'bullets', keys: mod + '+Shift+8', state: 'insertUnorderedList', run: () => E.list('bullet') },
    numbers: { label: 'Numbered list', icon: 'numbers', keys: mod + '+Shift+7', state: 'insertOrderedList', run: () => E.list('number') },
    checklist: { label: 'Checklist', icon: 'checklist', tags: 'todo tasks', run: () => E.list('check') },
    indent: { label: 'Increase indent', icon: 'indent', keys: 'Tab', run: () => E.indent(1) },
    outdent: { label: 'Decrease indent', icon: 'outdent', keys: 'Shift+Tab', run: () => E.indent(-1) },
    spacing: { label: 'Line and paragraph spacing', icon: 'spacing', run: (a, el) => UI.menu(el, [{ title: 'Line spacing' },
      ...['1.0', '1.15', '1.5', '2.0', '2.5', '3.0'].map((v) => ({ label: v, run: () => E.lineSpacing(v) })), '-', { title: 'Space after paragraph' },
      { label: 'None', run: () => E.paragraphSpacing('0') }, { label: 'Small', run: () => E.paragraphSpacing('.4em') }, { label: 'Normal', run: () => E.paragraphSpacing('.8em') }, { label: 'Large', run: () => E.paragraphSpacing('1.4em') }]) },
    find: { label: 'Find', icon: 'search', keys: mod + '+F', run: () => UI.findBar(false) },
    replace: { label: 'Replace', icon: 'replace', keys: mod + '+H', run: () => UI.findBar(true) },

    table: { label: 'Table', icon: 'table', run: (a, el) => UI.gridPicker(el, (r, c) => E.insertTable(r, c)) },
    image: { label: 'Picture', icon: 'image', tags: 'photo image', run: () => { E.saveSelection(); $('#fileImage').click(); } },
    link: { label: 'Link', icon: 'link', keys: mod + '+K', run: () => {
      E.saveSelection();
      const a = E.closest('a');
      UI.prompt(a ? 'Edit link' : 'Insert link', [{ label: 'Address', value: a ? a.getAttribute('href') : '', placeholder: 'https://example.com' }, { label: 'Text to display', value: a ? a.textContent : window.getSelection().toString() }], ([url, text]) => { if (url) E.insertLink(url.trim(), text); });
    } },
    unlink: { label: 'Remove link', icon: 'link', run: () => E.unlink() },
    hr: { label: 'Horizontal line', icon: 'hr', run: () => E.insertHr() },
    pageBreak: { label: 'Page break', icon: 'pageBreak', keys: mod + '+Enter', run: () => E.insertPageBreak() },
    symbol: { label: 'Symbol', icon: 'symbol', run: (a, el) => UI.symbolPicker(el, (s) => E.insertHTML(s)) },
    date: { label: 'Date and time', icon: 'calendar', run: (a, el) => UI.menu(el, [{ label: new Date().toLocaleDateString(), run: () => E.insertDate('short') }, { label: new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }), run: () => E.insertDate('long') }, { label: new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }), run: () => E.insertDate('time') }]) },
    toc: { label: 'Table of contents', icon: 'toc', run: () => { const r = E.insertToc(); UI.toast(r === 'updated' ? 'Table of contents updated' : 'Table of contents inserted'); } },
    callout: { label: 'Callout box', icon: 'callout', run: () => E.insertCallout() },
    textbox: { label: 'Text box', icon: 'textbox', run: () => E.insertTextbox() },
    codeBlock: { label: 'Code block', icon: 'code', run: () => E.insertCode() },
    quote: { label: 'Quote', icon: 'quote', run: () => E.setStyle('quote') },
    signature: { label: 'Signature line', icon: 'signature', run: () => { E.saveSelection(); UI.prompt('Signature line', [{ label: 'Name under the line', value: App.doc.author || '' }], ([n]) => E.insertSignature(n)); } },
    headerFooter: { label: 'Header and footer', icon: 'header', run: () => {
      const toTokens = (el) => [...el.childNodes].map((n) => n.nodeType === 3 ? n.nodeValue : n.classList && n.classList.contains('fld') ? '{' + n.dataset.f + '}' : n.textContent).join('');
      const fromTokens = (el, t) => { el.innerHTML = esc(t).replace(/\{(page|pages|title)\}/g, (m, f) => '<span class="fld" data-f="' + f + '" contenteditable="false">' + (f === 'page' ? '1' : f === 'pages' ? E.pageCount() : esc(App.doc.title)) + '</span>'); };
      UI.prompt('Header and footer', [{ label: 'Header text. Use {page}, {pages} or {title} for automatic fields.', value: toTokens($('#pageHeader')) }, { label: 'Footer text', value: toTokens($('#pageFooter')), placeholder: 'Page {page} of {pages}' }], ([h, f]) => { fromTokens($('#pageHeader'), h); fromTokens($('#pageFooter'), f); E.changed(); });
    } },

    tRowAbove: { label: 'Insert row above', icon: 'plus', run: () => E.tableOp('rowAbove') },
    tRowBelow: { label: 'Insert row below', icon: 'plus', run: () => E.tableOp('rowBelow') },
    tColLeft: { label: 'Insert column left', icon: 'plus', run: () => E.tableOp('colLeft') },
    tColRight: { label: 'Insert column right', icon: 'plus', run: () => E.tableOp('colRight') },
    tDelRow: { label: 'Delete row', icon: 'trash', run: () => E.tableOp('delRow') },
    tDelCol: { label: 'Delete column', icon: 'trash', run: () => E.tableOp('delCol') },
    tDelTable: { label: 'Delete table', icon: 'trash', run: () => E.tableOp('delTable') },
    tStriped: { label: 'Banded rows', icon: 'layers', run: () => E.tableOp('striped') },
    tHeader: { label: 'Header row', icon: 'header', run: () => E.tableOp('header') },

    pageSize: { label: 'Page size', icon: 'pageSize', run: (a, el) => UI.menu(el, [['A4', '210 × 297 mm'], ['Letter', '8.5 × 11 in'], ['Legal', '8.5 × 14 in'], ['A5', '148 × 210 mm'], ['A3', '297 × 420 mm']].map(([k, h]) => ({ label: k, hint: h, icon: App.doc.layout.size === k ? 'check' : null, run: () => setLayout('size', k) }))) },
    orientation: { label: 'Orientation', icon: 'orientation', run: (a, el) => UI.menu(el, [{ label: 'Portrait', icon: App.doc.layout.orient === 'portrait' ? 'check' : null, run: () => setLayout('orient', 'portrait') }, { label: 'Landscape', icon: App.doc.layout.orient === 'landscape' ? 'check' : null, run: () => setLayout('orient', 'landscape') }]) },
    margins: { label: 'Margins', icon: 'margins', run: (a, el) => UI.menu(el, [['normal', 'Normal', '2.54 cm all sides'], ['narrow', 'Narrow', '1.27 cm all sides'], ['moderate', 'Moderate', '2.54 cm and 1.91 cm'], ['wide', 'Wide', '5.08 cm left and right']].map(([k, l, h]) => ({ label: l, hint: h, icon: App.doc.layout.margins === k ? 'check' : null, run: () => setLayout('margins', k) }))) },
    columns: { label: 'Columns', icon: 'columns', run: (a, el) => UI.menu(el, [1, 2, 3].map((n) => ({ label: n === 1 ? 'One' : n === 2 ? 'Two' : 'Three', icon: +App.doc.layout.columns === n ? 'check' : null, run: () => setLayout('columns', n) }))) },
    pageColor: { label: 'Page colour', icon: 'droplet', run: (a, el) => UI.menu(el, [['', 'White'], ['#fbf8f1', 'Cream'], ['#f3f7ff', 'Sky'], ['#f2fbf5', 'Mint'], ['#fff5f7', 'Blush']].map(([c, l]) => ({ label: l, icon: App.doc.layout.pageColor === c ? 'check' : null, run: () => setLayout('pageColor', c) }))) },
    watermark: { label: 'Watermark', icon: 'stamp', run: (a, el) => UI.menu(el, [...['', 'DRAFT', 'CONFIDENTIAL', 'SAMPLE', 'DO NOT COPY'].map((w) => ({ label: w || 'None', icon: App.doc.layout.watermark === w ? 'check' : null, run: () => setLayout('watermark', w) })), '-', { label: 'Custom…', run: () => UI.prompt('Custom watermark', [{ label: 'Text', value: App.doc.layout.watermark }], ([w]) => setLayout('watermark', w.toUpperCase().slice(0, 24))) }]) },

    wordCount: { label: 'Word count', icon: 'stats', run: () => {
      const s = E.stats();
      UI.modal({ title: 'Word count', body: '<div class="stat-grid">' + [['Words', s.words], ['Characters', s.chars], ['Characters without spaces', s.charsNoSpace], ['Paragraphs', s.paras], ['Sentences', s.sentences], ['Pages', s.pages], ['Reading time', s.readMin + ' min'], ['Speaking time', s.speakMin + ' min'], ...(function () { const r = CW.Features.Checker.readability(E.el().innerText || ''); return r ? [['Readability ' + r.label.toLowerCase(), r.score + ' / 100']] : []; })()].map(([l, v]) => '<div class="stat"><b>' + (typeof v === 'number' ? v.toLocaleString() : v) + '</b><span>' + l + '</span></div>').join('') + '</div>', actions: [{ label: 'Close', primary: true }] });
    } },
    readAloud: { label: 'Read aloud', icon: 'speak', run: () => { const r = E.speak(); UI.toast(r === false ? 'Read aloud is not available on this device' : r === 'stopped' ? 'Stopped reading' : 'Reading aloud. Run again to stop.'); } },
    spellcheck: { label: 'Spelling check on or off', icon: 'spell', run: () => { const on = E.el().spellcheck = !E.el().spellcheck; Store.pref('spell', on); E.el().innerHTML = E.el().innerHTML; UI.toast('Spelling check ' + (on ? 'on' : 'off')); } },
    comment: { label: 'New comment', icon: 'comment', keys: mod + '+Alt+M', run: () => {
      E.saveSelection();
      if (window.getSelection().isCollapsed) return UI.toast('Select some text to comment on');
      UI.prompt('New comment', [{ label: 'Comment', type: 'textarea' }], ([text]) => {
        if (!text.trim()) return;
        const id = 'c' + Date.now().toString(36);
        const quote = E.addComment(id);
        if (quote === false) return;
        App.doc.comments.push({ id, text: text.trim(), quote, author: App.doc.author || Store.pref('author') || 'You', time: Date.now() });
        CW.Features.Pane.show('comments'); scheduleSave();
      });
    } },
    toggleComments: { label: 'Show comments', icon: 'comment', run: () => { const p = $('#commentPane'); if (!p.hidden && CW.Features.Pane.mode === 'comments') p.hidden = true; else CW.Features.Pane.show('comments'); } },
    stats: { label: 'Document statistics', icon: 'stats', hidden: true, run: () => C.wordCount.run() },

    zoomIn: { label: 'Zoom in', icon: 'zoomIn', run: () => setZoom(App.zoom + 0.1) },
    zoomOut: { label: 'Zoom out', icon: 'zoomOut', run: () => setZoom(App.zoom - 0.1) },
    zoomReset: { label: 'Zoom to 100%', icon: 'search', run: () => setZoom(1) },
    darkMode: { label: 'Dark mode on or off', icon: 'moon', tags: 'theme night', run: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') },
    focus: { label: 'Focus mode', icon: 'focus', keys: 'F11', run: () => { document.body.classList.toggle('focus-mode'); if (document.body.classList.contains('focus-mode')) UI.toast('Focus mode. Press Esc to exit.'); } },
    toggleNav: { label: 'Navigation pane', icon: 'sidebar', run: () => { $('#navPane').hidden = !$('#navPane').hidden; Store.pref('nav', !$('#navPane').hidden); refreshPanes(); } },
    readMode: { label: 'Read mode', icon: 'readMode', run: () => setView(App.view === 'read' ? 'print' : 'read') },
    printLayout: { label: 'Print layout', icon: 'pageSize', run: () => setView('print') },
    webLayout: { label: 'Web layout', icon: 'web', run: () => setView('web') },
    fullscreen: { label: 'Full screen', icon: 'fullscreen', run: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } },
    shortcuts: { label: 'Keyboard shortcuts', icon: 'keyboard', keys: mod + '+/', run: () => {
      const rows = Object.values(C).filter((c) => c.keys && c.label).map((c) => '<tr><td>' + esc(c.label) + '</td><td><kbd>' + esc(c.keys).replace(/\+/g, '</kbd> + <kbd>') + '</kbd></td></tr>').join('');
      UI.modal({ title: 'Keyboard shortcuts', wide: true, body: '<table class="kbd-table">' + rows + '<tr><td>Command search</td><td><kbd>' + mod + '</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd></td></tr></table>', actions: [{ label: 'Close', primary: true }] });
    } },
    palette: { label: 'Search commands', icon: 'search', keys: mod + '+Shift+P', run: () => UI.palette() },
    share: { label: 'Share', icon: 'share', run: () => UI.openBackstage('share') }
  };
  CW.Commands = C;
  CW.run = (name, arg, el) => {
    const c = C[name];
    if (!c) return;
    UI.closePopover();
    if (name !== 'undo' && name !== 'redo') E.record();
    try { const r = c.run(arg, el || document.querySelector('[data-cmd="' + name + '"]')); if (r && r.catch) r.catch((e) => { console.error(e); UI.toast(e.message || String(e)); }); }
    catch (e) { console.error(e); UI.toast(e.message || String(e)); }
    setTimeout(updateToggles, 0);
  };

  /* ---------- Ribbon layout ---------- */
  const TABS = [
    { id: 'home', label: 'Home', groups: [
      { label: 'Clipboard', items: [{ cmd: 'paste', big: true }, { col: [{ cmd: 'cut', wide: true, label: 'Cut' }, { cmd: 'copy', wide: true, label: 'Copy' }, { cmd: 'painter', wide: true, label: 'Painter' }] }] },
      { label: 'Font', items: [{ col: [{ row: [{ select: 'font' }, { select: 'size' }, { cmd: 'growFont' }, { cmd: 'shrinkFont' }, { cmd: 'changeCase', caret: true }] }, { row: [{ cmd: 'bold' }, { cmd: 'italic' }, { cmd: 'underline' }, { cmd: 'strike' }, { cmd: 'sub' }, { cmd: 'sup' }, { cmd: 'fontColor', color: true }, { cmd: 'highlight', color: true }, { cmd: 'textEffects', caret: true }, { cmd: 'clearFormat' }] }] }] },
      { label: 'Paragraph', items: [{ col: [{ row: [{ cmd: 'bullets' }, { cmd: 'numbers' }, { cmd: 'checklist' }, { cmd: 'outdent' }, { cmd: 'indent' }, { cmd: 'dropCap' }] }, { row: [{ cmd: 'alignLeft' }, { cmd: 'alignCenter' }, { cmd: 'alignRight' }, { cmd: 'alignJustify' }, { cmd: 'spacing', caret: true }, { cmd: 'borders', caret: true }] }] }] },
      { label: 'Styles', items: [{ styles: true }] },
      { label: 'Editing', items: [{ col: [{ cmd: 'find', wide: true, label: 'Find' }, { cmd: 'replace', wide: true, label: 'Replace' }, { cmd: 'palette', wide: true, label: 'Commands' }] }] }
    ] },
    { id: 'insert', label: 'Insert', groups: [
      { label: 'Pages', items: [{ cmd: 'coverPage', big: true, label: 'Cover page' }, { cmd: 'pageBreak', big: true, label: 'Page break' }] },
      { label: 'Tables', items: [{ cmd: 'table', big: true, label: 'Table' }] },
      { label: 'Illustrations', items: [{ cmd: 'image', big: true, label: 'Picture' }, { cmd: 'chart', big: true, label: 'Chart' }, { cmd: 'textbox', big: true, label: 'Text box' }] },
      { label: 'Links', items: [{ col: [{ cmd: 'link', wide: true, label: 'Link' }, { cmd: 'bookmark', wide: true, label: 'Bookmark' }, { cmd: 'crossRef', wide: true, label: 'Cross reference' }] }] },
      { label: 'Comments', items: [{ cmd: 'comment', big: true, label: 'Comment' }] },
      { label: 'Header and footer', items: [{ col: [{ cmd: 'headerFooter', wide: true, label: 'Header and footer' }, { cmd: 'pageNumber', wide: true, label: 'Page number', caret: true }] }] },
      { label: 'Blocks', items: [{ col: [{ cmd: 'callout', wide: true, label: 'Callout' }, { cmd: 'quote', wide: true, label: 'Quote' }, { cmd: 'codeBlock', wide: true, label: 'Code' }] }, { col: [{ cmd: 'hr', wide: true, label: 'Line' }, { cmd: 'signature', wide: true, label: 'Signature' }, { cmd: 'date', wide: true, label: 'Date' }] }] },
      { label: 'Symbols', items: [{ cmd: 'equation', big: true, label: 'Equation' }, { cmd: 'symbol', big: true, label: 'Symbol' }] }
    ] },
    { id: 'design', label: 'Design', groups: [
      { label: 'Document formatting', items: [{ htmlFn: () => '<div class="theme-gallery">' + Object.entries(CW.Features.THEMES).map(([k, t]) => '<button class="theme-chip" data-cmd="designTheme" data-arg="' + k + '" title="' + t.name + ' theme"><span class="tc-title" style="font-family:' + t.head + ';color:#' + t.title + '">Title</span><span class="tc-h" style="font-family:' + t.head + ';color:#' + t.h1 + '">Heading</span><span class="tc-bar" style="background:#' + t.accent + '"></span><span class="tc-name">' + t.name + '</span></button>').join('') + '</div>' }] },
      { label: 'Text', items: [{ col: [{ cmd: 'docFont', wide: true, label: 'Fonts', caret: true }, { cmd: 'docSize', wide: true, label: 'Text size', caret: true }, { cmd: 'docSpacing', wide: true, label: 'Paragraph spacing', caret: true }] }] },
      { label: 'Page background', items: [{ cmd: 'watermark', big: true, label: 'Watermark' }, { cmd: 'pageColor', big: true, label: 'Page colour' }, { cmd: 'pageBorder', big: true, label: 'Page border' }] }
    ] },
    { id: 'layout', label: 'Layout', groups: [
      { label: 'Page setup', items: [{ cmd: 'margins', big: true, label: 'Margins' }, { cmd: 'orientation', big: true, label: 'Orientation' }, { cmd: 'pageSize', big: true, label: 'Size' }, { cmd: 'columns', big: true, label: 'Columns' }] },
      { label: 'Breaks', items: [{ cmd: 'pageBreak', big: true, label: 'Page break' }, { cmd: 'hyphenation', big: true, label: 'Hyphenation' }] },
      { label: 'Paragraph', items: [{ col: [{ cmd: 'indent', wide: true, label: 'Indent' }, { cmd: 'outdent', wide: true, label: 'Outdent' }, { cmd: 'spacing', wide: true, label: 'Spacing', caret: true }] }] },
      { label: 'Header and footer', items: [{ cmd: 'headerFooter', big: true, label: 'Edit' }, { cmd: 'pageNumber', big: true, label: 'Page numbers' }] }
    ] },
    { id: 'references', label: 'References', groups: [
      { label: 'Table of contents', items: [{ cmd: 'toc', big: true, label: 'Contents' }] },
      { label: 'Footnotes', items: [{ cmd: 'footnote', big: true, label: 'Insert footnote' }] },
      { label: 'Links', items: [{ cmd: 'bookmark', big: true, label: 'Bookmark' }, { cmd: 'crossRef', big: true, label: 'Cross reference' }] },
      { label: 'Equations', items: [{ cmd: 'equation', big: true, label: 'Equation' }] }
    ] },
    { id: 'mailings', label: 'Mailings', groups: [
      { label: 'Start mail merge', items: [{ cmd: 'mmRecipients', big: true, label: 'Recipients' }] },
      { label: 'Write and insert fields', items: [{ cmd: 'mmField', big: true, label: 'Merge field' }] },
      { label: 'Preview results', items: [{ cmd: 'mmPreview', big: true, label: 'Preview' }, { col: [{ cmd: 'mmPrev', wide: true, label: 'Previous' }, { cmd: 'mmNext', wide: true, label: 'Next' }] }] },
      { label: 'Finish', items: [{ cmd: 'mmFinish', big: true, label: 'Finish and merge' }] }
    ] },
    { id: 'review', label: 'Review', groups: [
      { label: 'Proofing', items: [{ cmd: 'checkDoc', big: true, label: 'Check document' }, { cmd: 'spellcheck', big: true, label: 'Spelling' }, { cmd: 'wordCount', big: true, label: 'Word count' }] },
      { label: 'Speech', items: [{ cmd: 'readAloud', big: true, label: 'Read aloud' }] },
      { label: 'Comments', items: [{ cmd: 'comment', big: true, label: 'New comment' }, { cmd: 'toggleComments', big: true, label: 'Show all' }] },
      { label: 'Tracking', items: [{ cmd: 'trackChanges', big: true, label: 'Track changes' }, { col: [{ cmd: 'showMarkup', wide: true, label: 'Markup' }, { cmd: 'changesPane', wide: true, label: 'Reviewing pane' }] }] },
      { label: 'Changes', items: [{ cmd: 'acceptChange', big: true, label: 'Accept' }, { cmd: 'rejectChange', big: true, label: 'Reject' }, { col: [{ cmd: 'prevChange', wide: true, label: 'Previous' }, { cmd: 'nextChange', wide: true, label: 'Next' }] }] },
      { label: 'Protect', items: [{ cmd: 'encrypt', big: true, label: 'Password' }, { cmd: 'markFinal', big: true, label: 'Mark as final' }] }
    ] },
    { id: 'view', label: 'View', groups: [
      { label: 'Views', items: [{ cmd: 'readMode', big: true, label: 'Read mode' }, { cmd: 'printLayout', big: true, label: 'Print layout' }, { cmd: 'webLayout', big: true, label: 'Web layout' }] },
      { label: 'Immersive', items: [{ cmd: 'focus', big: true, label: 'Focus' }, { cmd: 'fullscreen', big: true, label: 'Full screen' }] },
      { label: 'Show', items: [{ cmd: 'toggleNav', big: true, label: 'Navigation' }, { cmd: 'toggleComments', big: true, label: 'Comments' }] },
      { label: 'Zoom', items: [{ cmd: 'zoomIn', big: true, label: 'Zoom in' }, { cmd: 'zoomOut', big: true, label: 'Zoom out' }, { cmd: 'zoomReset', big: true, label: '100%' }] },
      { label: 'Theme', items: [{ cmd: 'darkMode', big: true, label: 'Dark mode', icon: document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon' }] },
      { label: 'History', items: [{ cmd: 'history', big: true, label: 'Versions' }] },
      { label: 'Help', items: [{ cmd: 'shortcuts', big: true, label: 'Shortcuts' }, { cmd: 'options', big: true, label: 'Options' }, { cmd: 'about', big: true, label: 'About' }] }
    ] },
    { id: 'table', label: 'Table Design', contextual: true, visible: () => !!E.closest('table'), groups: [
      { label: 'Rows and columns', items: [{ col: [{ cmd: 'tRowAbove', wide: true, label: 'Row above' }, { cmd: 'tRowBelow', wide: true, label: 'Row below' }] }, { col: [{ cmd: 'tColLeft', wide: true, label: 'Column left' }, { cmd: 'tColRight', wide: true, label: 'Column right' }] }] },
      { label: 'Merge', items: [{ cmd: 'tMerge', big: true, label: 'Merge cells' }, { cmd: 'tSplit', big: true, label: 'Split cell' }] },
      { label: 'Delete', items: [{ col: [{ cmd: 'tDelRow', wide: true, label: 'Row' }, { cmd: 'tDelCol', wide: true, label: 'Column' }, { cmd: 'tDelTable', wide: true, label: 'Table' }] }] },
      { label: 'Data', items: [{ col: [{ cmd: 'tSortAsc', wide: true, label: 'Sort A to Z' }, { cmd: 'tSortDesc', wide: true, label: 'Sort Z to A' }] }] },
      { label: 'Style', items: [{ cmd: 'tHeader', big: true, label: 'Header row' }, { cmd: 'tStriped', big: true, label: 'Banded rows' }, { cmd: 'tShade', big: true, label: 'Shading' }, { cmd: 'tAlign', big: true, label: 'Align' }] }
    ] }
  ];
  function renderRibbon() {
    TABS.find((t) => t.id === 'view').groups.find((g) => g.label === 'Theme').items[0].icon = document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon';
    if (App.tab === 'table' && !E.closest('table')) App.tab = 'home';
    UI.renderRibbon(TABS, App.tab);
    const f = $('#selFont'), s = $('#selSize');
    if (f) { f.onfocus = () => E.saveSelection(); f.onchange = () => E.fontName(f.value); }
    document.querySelectorAll('#ribbon [data-cmd]').forEach((b) => { const c = C[b.dataset.cmd]; if (c && c.active) b.classList.toggle('on', !!c.active(b.dataset.arg)); });
    if (s) { s.value = '11'; s.onfocus = () => E.saveSelection(); s.onchange = () => E.fontSize(s.value); }
    updateToggles();
  }
  let lastInTable = false;
  function updateToggles() {
    if (!E.inEditor()) return;
    document.querySelectorAll('.rb[data-state]').forEach((b) => {
      const c = C[b.dataset.state];
      if (c && c.state) { try { b.classList.toggle('on', document.queryCommandState(c.state)); } catch (e) { /* ignore */ } }
    });
    const n = window.getSelection().anchorNode;
    const el = n && (n.nodeType === 3 ? n.parentNode : n);
    if (el && E.el().contains(el)) {
      const cs = getComputedStyle(el);
      const f = $('#selFont'), s = $('#selSize');
      if (f && document.activeElement !== f) { const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(); if (UI.FONTS.includes(fam)) f.value = fam; }
      if (s && document.activeElement !== s) { const pt = Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2; if (UI.SIZES.includes(pt)) s.value = pt; }
    }
    const inTable = !!E.closest('table');
    if (inTable !== lastInTable) { lastInTable = inTable; renderRibbon(); }
  }

  /* ---------- Backstage content ---------- */
  App.renderBackstage = async (section, main) => {
    if (section === 'new') {
      main.innerHTML = '<h2>New</h2><div class="tpl-grid">' + CW.Templates.map((t, i) => {
        const b = t.build();
        return '<button class="tpl" data-t="' + i + '"><div class="tpl-thumb"><div class="mini-doc doc">' + b.html + '</div></div><div class="tpl-name">' + esc(t.name) + '</div><div class="tpl-desc">' + esc(t.desc) + '</div></button>';
      }).join('') + '</div>';
      main.querySelectorAll('[data-t]').forEach((b) => b.onclick = async () => {
        UI.closeBackstage();
        if (App.dirty) await persist();
        const d = newDoc(CW.Templates[+b.dataset.t]);
        applyDoc(d); E.el().focus(); await persist();
      });
    } else if (section === 'recent') {
      const docs = await Store.list();
      main.innerHTML = '<h2>Recent</h2><div class="bs-list">' + (docs.map((d) => '<div class="bs-row" data-id="' + d.id + '" role="button" tabindex="0">' + I('file') + '<div class="grow"><div class="t">' + esc(d.title || 'Untitled') + '</div><div class="d">' + esc(UI.ago(d.updated)) + ' · ' + (d.words || 0) + ' words · ' + esc((d.preview || '').slice(0, 80)) + '</div></div><button class="icon-btn" data-del="' + d.id + '" title="Delete">' + I('trash') + '</button></div>').join('') || '<div class="empty-note">No documents yet.</div>') + '</div>';
      main.querySelectorAll('.bs-row').forEach((r) => r.onclick = (e) => {
        const del = e.target.closest('[data-del]');
        if (del) {
          e.stopPropagation();
          UI.modal({ title: 'Delete document', body: '<p>Delete this document from your library? This cannot be undone.</p>', actions: [{ label: 'Cancel' }, { label: 'Delete', primary: true, run: async () => { await Store.remove(del.dataset.del); if (App.doc.id === del.dataset.del) { applyDoc(newDoc()); } UI.openBackstage('recent'); } }] });
          return;
        }
        App.loadFromLibrary(r.dataset.id);
      });
    } else if (section === 'export') {
      const cards = [['exportDocx', 'file', 'Word document', 'Open and edit anywhere .docx files are used. Keeps headings, lists, tables, images and page setup.'], ['exportPdf', 'print', 'PDF', 'A fixed layout file that looks the same on every screen and printer.'], ['exportHtml', 'globe', 'Web page', 'A single self contained .html file ready to publish or email.'], ['exportMd', 'code', 'Markdown', 'Clean .md text for websites, wikis and developer tools.'], ['exportTxt', 'file', 'Plain text', 'Just the words, in a .txt file that opens everywhere.'], ['saveAs', 'save', 'Codexus file', 'The native .cxw format. Keeps comments, layout and every detail.']];
      main.innerHTML = '<h2>Export</h2><div class="bs-cards">' + cards.map(([c, i, t, d]) => '<button class="bs-card" data-c="' + c + '">' + I(i) + '<div class="t">' + t + '</div><div class="d">' + d + '</div></button>').join('') + '</div>';
      main.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { UI.closeBackstage(); CW.run(b.dataset.c); });
    } else if (section === 'share') {
      main.innerHTML = '<h2>Share</h2><div class="bs-cards">' +
        '<button class="bs-card" data-s="file">' + I('share') + '<div class="t">Share as Word file</div><div class="d">Send a .docx copy using your device share options or save it anywhere.</div></button>' +
        '<button class="bs-card" data-s="pdf">' + I('print') + '<div class="t">Share as PDF</div><div class="d">Create a PDF that anyone can open and read.</div></button>' +
        '<button class="bs-card" data-s="copy">' + I('copy') + '<div class="t">Copy formatted text</div><div class="d">Copy the whole document with formatting to paste into email or chat.</div></button>' +
        '<button class="bs-card" data-s="mail">' + I('callout') + '<div class="t">Email as text</div><div class="d">Start a new email with your document in the message body.</div></button></div>';
      main.querySelectorAll('[data-s]').forEach((b) => b.onclick = async () => {
        const s = b.dataset.s;
        UI.closeBackstage();
        if (s === 'file') return exportAs('docx', { saveAs: true });
        if (s === 'pdf') return exportPdf();
        if (s === 'copy') {
          const html = cleanHtml().innerHTML, txt = Conv.toText(cleanHtml());
          try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); UI.toast('Document copied'); }
          catch (e) { const r = document.createRange(); r.selectNodeContents(E.el()); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); document.execCommand('copy'); sel.removeAllRanges(); UI.toast('Document copied'); }
        }
        if (s === 'mail') window.open('mailto:?subject=' + encodeURIComponent(App.doc.title) + '&body=' + encodeURIComponent(Conv.toText(cleanHtml()).slice(0, 1800)));
      });
    } else if (section === 'info') {
      collect();
      const s = E.stats(), d = App.doc, L = d.layout;
      main.innerHTML = '<h2>Properties</h2><table class="prop-table"><tr><td>Title</td><td><input id="pTitle" value="' + esc(d.title) + '"></td></tr><tr><td>Author</td><td><input id="pAuthor" value="' + esc(d.author || '') + '" placeholder="Your name"></td></tr><tr><td>Created</td><td>' + new Date(d.created).toLocaleString() + '</td></tr><tr><td>Modified</td><td>' + new Date(d.updated).toLocaleString() + '</td></tr><tr><td>Words</td><td>' + s.words.toLocaleString() + '</td></tr><tr><td>Pages</td><td>' + s.pages + '</td></tr><tr><td>Page setup</td><td>' + L.size + ', ' + L.orient + ', ' + L.margins + ' margins</td></tr><tr><td>Comments</td><td>' + d.comments.length + '</td></tr>' + (d.path ? '<tr><td>Location</td><td>' + esc(d.path) + '</td></tr>' : '') + '</table>';
      $('#pTitle', main).onchange = (e) => { $('#docTitle').value = e.target.value; scheduleSave(); };
      $('#pAuthor', main).onchange = (e) => { d.author = e.target.value; Store.pref('author', e.target.value); scheduleSave(); };
    } else if (section === 'history') {
      const list = await CW.Features.Versions.list();
      main.innerHTML = '<h2>Version history</h2><p style="color:var(--ink-2);max-width:640px;line-height:1.6">Codexus Write keeps up to 40 earlier versions of this document: every time you save, every ten minutes while you write, and before a version is restored.</p><div class="bs-list">' + (list.map((v, i) => '<div class="bs-row">' + I('clock') + '<div class="grow"><div class="t">' + esc(new Date(v.t).toLocaleString()) + '</div><div class="d">' + esc(v.reason || '') + ' · ' + (v.words || 0) + ' words · ' + esc(v.title || '') + '</div></div><button class="btn" data-pv="' + i + '">Preview</button><button class="btn primary" data-rs="' + i + '">Restore</button></div>').join('') || '<div class="empty-note">No earlier versions yet. Press Save to create one.</div>') + '</div>';
      main.querySelectorAll('[data-rs]').forEach((b) => b.onclick = async () => { await CW.Features.Versions.restore(+b.dataset.rs); UI.closeBackstage(); });
      main.querySelectorAll('[data-pv]').forEach((b) => b.onclick = () => { const v = list[+b.dataset.pv]; UI.modal({ title: 'Version from ' + new Date(v.t).toLocaleString(), wide: true, body: '<div class="version-preview doc">' + Conv.sanitize(v.html) + '</div>', actions: [{ label: 'Close' }, { label: 'Restore this version', primary: true, run: async () => { await CW.Features.Versions.restore(+b.dataset.pv); UI.closeBackstage(); } }] }); });
    } else if (section === 'protect') {
      main.innerHTML = '<h2>Protect document</h2><div class="bs-cards"><button class="bs-card" data-p="encrypt">' + I('lock') + '<div class="t">Encrypt with password</div><div class="d">Save a copy locked with AES 256 encryption. Nobody can open it without the password.</div></button><button class="bs-card" data-p="markFinal">' + I('shield') + '<div class="t">' + (App.doc.final ? 'Remove Mark as final' : 'Mark as final') + '</div><div class="d">Let readers know this is the finished version and switch the document to read only.</div></button><button class="bs-card" data-p="trackChanges">' + I('track') + '<div class="t">' + (App.doc.track ? 'Stop tracking changes' : 'Track all changes') + '</div><div class="d">Record every insertion and deletion with the author name, ready to accept or reject.</div></button></div>';
      main.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => { UI.closeBackstage(); CW.run(b.dataset.p); });
    } else if (section === 'options') {
      const ac = Store.pref('autocorrect') !== false, sp = Store.pref('spell') !== false;
      main.innerHTML = '<h2>Options</h2><table class="prop-table"><tr><td>Your name</td><td><input id="oAuthor" value="' + esc(Store.pref('author') || '') + '" placeholder="Shown on comments and tracked changes"></td></tr><tr><td>AutoCorrect</td><td><label><input type="checkbox" id="oAC"' + (ac ? ' checked' : '') + '> Fix common typos, smart quotes, symbols, automatic lists and capital letters as you type</label></td></tr><tr><td>Spelling</td><td><label><input type="checkbox" id="oSP"' + (sp ? ' checked' : '') + '> Check spelling as you type</label></td></tr><tr><td>Theme</td><td><label><input type="checkbox" id="oDark"' + (document.documentElement.dataset.theme === 'dark' ? ' checked' : '') + '> Dark mode</label></td></tr></table>';
      $('#oAuthor', main).onchange = (e) => { Store.pref('author', e.target.value); App.doc.author = e.target.value; scheduleSave(); };
      $('#oAC', main).onchange = (e) => Store.pref('autocorrect', e.target.checked);
      $('#oSP', main).onchange = (e) => { Store.pref('spell', e.target.checked); E.el().spellcheck = e.target.checked; };
      $('#oDark', main).onchange = (e) => setTheme(e.target.checked ? 'dark' : 'light');
    } else if (section === 'about') {
      main.innerHTML = '<h2>About</h2><div class="about-hero"><img src="assets/icon-256.png" alt=""><div><h3>Codexus Write</h3><div>Version ' + VERSION + ' · ' + esc({ desktop: 'Desktop', mobile: 'Mobile', harmony: 'HarmonyOS', web: 'Web' }[P.kind]) + ' edition (' + esc(P.os) + ')</div><div style="color:var(--ink-3);margin-top:6px">Made with care by Codexus Technologies</div></div></div>' +
        '<h4>Privacy</h4><p style="max-width:640px;line-height:1.6">Your documents are stored privately on this device. Codexus Write works fully offline, has no tracking and never uploads your writing.</p>' +
        '<h4>Open source components</h4><p style="max-width:640px;line-height:1.6;color:var(--ink-2)">JSZip (MIT), Mammoth (BSD 2 Clause), DOMPurify (Apache 2.0 or MPL 2.0).</p>';
    }
  };

  /* ---------- Events ---------- */
  function bindEvents() {
    // Ribbon and global [data-cmd] buttons keep the editor selection
    document.addEventListener('mousedown', (e) => {
      const b = e.target.closest('[data-cmd], .rtab');
      if (b && !e.target.closest('select')) { E.saveSelection(); if (b.tagName === 'BUTTON') e.preventDefault(); }
    });
    document.addEventListener('click', (e) => {
      const tab = e.target.closest('.rtab');
      if (tab) {
        if (tab.dataset.tab === 'file') return UI.openBackstage('new');
        App.tab = tab.dataset.tab; Store.pref('tab', App.tab); renderRibbon(); return;
      }
      const b = e.target.closest('[data-cmd]');
      if (b) CW.run(b.dataset.cmd, b.dataset.arg, b);
    });
    $('#rightSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) CW.Features.Pane.show(b.dataset.r); };
    $('#navSeg').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $('#navSeg').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      refreshPanes();
    };

    const ed = E.el();
    ed.addEventListener('beforeinput', (e) => {
      if (App.doc && App.doc.final) { e.preventDefault(); return; }
      if (e.inputType === 'insertText' && /\s/.test(e.data || '')) E.record();
      if (!/^history/.test(e.inputType)) {
        CW.Features.AutoCorrect.beforeInput(e);
        if (!e.defaultPrevented) CW.Track.handle(e);
        if (e.defaultPrevented) return;
      }
      if (e.inputType === 'historyUndo') { e.preventDefault(); E.undo(); }
      else if (e.inputType === 'historyRedo') { e.preventDefault(); E.redo(); }
    });
    ed.addEventListener('input', (e) => {
      CW.Features.AutoCorrect.afterInput(e);
      if (e.inputType === 'insertParagraph' || /^delete|^insertFromPaste|^insertFromDrop/.test(e.inputType || '')) E.recordSoon(0);
      else E.recordSoon(600);
    });
    ed.addEventListener('input', () => { scheduleSave(); updateStatus(); clearTimeout(App._outline); App._outline = setTimeout(refreshPanes, 600); });
    document.addEventListener('cw:change', () => {
      scheduleSave(); updateStatus(); clearTimeout(App._outline);
      App._outline = setTimeout(() => {
        refreshPanes();
        if (E.el().querySelector('sup.fn-ref, section.footnotes')) CW.Features.Footnotes.renumber();
        CW.Features.PageNumbers.refresh();
        if (!$('#commentPane').hidden && CW.Features.Pane.mode === 'changes') CW.Features.Pane.render();
      }, 300);
    });
    $('#pageHeader').addEventListener('input', scheduleSave);
    $('#pageFooter').addEventListener('input', scheduleSave);
    $('#docTitle').addEventListener('input', () => { scheduleSave(); P.setWindowTitle($('#docTitle').value + ' · Codexus Write'); });
    $('#docTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } });
    document.addEventListener('selectionchange', () => { if (E.inEditor()) { E.saveSelection(); clearTimeout(App._tog); App._tog = setTimeout(updateToggles, 60); } });
    $('#canvas').addEventListener('scroll', updateStatus, { passive: true });

    ed.addEventListener('mouseup', () => {
      if (App.painter && !window.getSelection().isCollapsed) { E.applyFormat(App.painter); App.painter = null; document.body.classList.remove('painter'); }
    });
    ed.addEventListener('click', (e) => {
      ed.querySelectorAll('img.sel').forEach((i) => i !== e.target && i.classList.remove('sel'));
      const li = e.target.closest('ul.checklist > li');
      if (li && e.offsetX < 22 && e.target === li) { li.classList.toggle('done'); E.changed(); }
      const tocA = e.target.closest('.toc a');
      if (tocA) { e.preventDefault(); const t = document.getElementById(tocA.getAttribute('href').slice(1)); if (t) t.scrollIntoView({ behavior: 'smooth' }); }
      const a = e.target.closest('a');
      if (a && !tocA && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); }
      const eq = e.target.closest('span.eq');
      if (eq) { E.saveSelection(); C.equation.run(null, eq, eq); return; }
      const fnr = e.target.closest('sup.fn-ref');
      if (fnr) { const li = document.getElementById(fnr.dataset.fn); if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      const xref = e.target.closest('a.xref');
      if (xref) { e.preventDefault(); const t = document.getElementById(xref.getAttribute('href').slice(1)); if (t) t.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      const m = e.target.closest('mark.cmt');
      if (m) { CW.Features.Pane.show('comments'); App.focusComment(m.dataset.comment); }
      if (e.target.tagName === 'IMG') {
        const img = e.target;
        img.classList.add('sel');
        const setW = (w) => { img.style.width = w; img.style.height = 'auto'; E.changed(); };
        const wrap = (v) => { img.style.float = v; img.style.margin = v === 'left' ? '4px 14px 8px 0' : v === 'right' ? '4px 0 8px 14px' : ''; if (v) img.style.display = ''; E.changed(); };
        const rotate = () => { const c = document.createElement('canvas'); const im = new Image(); im.onload = () => { c.width = im.height; c.height = im.width; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(Math.PI / 2); x.drawImage(im, -im.width / 2, -im.height / 2); img.src = c.toDataURL(/png/.test(img.src.slice(0, 30)) ? 'image/png' : 'image/jpeg', 0.92); E.changed(); }; im.src = img.src; };
        const al = (v) => { img.style.float = ''; img.style.display = 'block'; img.style.marginLeft = v === 'left' ? '0' : 'auto'; img.style.marginRight = v === 'right' ? '0' : 'auto'; E.changed(); };
        UI.menu(img, [{ title: 'Picture size' }, { label: 'Small (25%)', run: () => setW('25%') }, { label: 'Medium (50%)', run: () => setW('50%') }, { label: 'Large (75%)', run: () => setW('75%') }, { label: 'Full width', run: () => setW('100%') }, '-', { title: 'Position' }, { label: 'Left', icon: 'alignLeft', run: () => al('left') }, { label: 'Centre', icon: 'alignCenter', run: () => al('center') }, { label: 'Right', icon: 'alignRight', run: () => al('right') }, '-', { title: 'Text wrapping' }, { label: 'In line with text', icon: 'wrap', run: () => wrap('') }, { label: 'Wrap, picture on the left', icon: 'wrap', run: () => wrap('left') }, { label: 'Wrap, picture on the right', icon: 'wrap', run: () => wrap('right') }, '-', { title: 'Style' }, { label: 'Border on or off', icon: 'borders', run: () => { img.classList.toggle('img-border'); E.changed(); } }, { label: 'Shadow on or off', icon: 'layers', run: () => { img.classList.toggle('img-shadow'); E.changed(); } }, { label: 'Rounded corners on or off', icon: 'image', run: () => { img.classList.toggle('img-round'); E.changed(); } }, { label: 'Rotate 90°', icon: 'rotate', run: () => rotate() }, ...(img.dataset.chart ? [{ label: 'Edit chart data', icon: 'chart', run: () => { const sp = JSON.parse(img.dataset.chart); sp.img = img; CW.Features.Charts.dialog(sp); } }] : []), '-', { label: 'Alternative text', icon: 'info', run: () => UI.prompt('Alternative text', [{ label: 'Describe the picture', value: img.alt }], ([t]) => { img.alt = t; E.changed(); }) }, { label: 'Delete picture', icon: 'trash', run: () => { img.remove(); E.changed(); } }]);
      }
    });
    ed.addEventListener('paste', async (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const file = [...cd.files].find((f) => /^image\//.test(f.type));
      if (file) { e.preventDefault(); E.saveSelection(); insertImageFile(file); return; }
      if (CW.Track.on()) return;
      const html = cd.getData('text/html');
      if (html) {
        e.preventDefault();
        const clean = Conv.sanitize(html.replace(/<!--[\s\S]*?-->/g, ''))
          .replace(/\sclass="(Mso|xl|gmail)[^"]*"/g, '');
        document.execCommand('insertHTML', false, clean);
      }
    });
    ed.addEventListener('drop', (e) => {
      const f = e.dataTransfer && [...e.dataTransfer.files][0];
      if (!f) return;
      e.preventDefault();
      if (/^image\//.test(f.type)) { const r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY); if (r) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); E.saveSelection(); } insertImageFile(f); }
      else openFile({ name: f.name, blob: f });
    });
    ed.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        E.saveSelection();
        if (E.closest('td,th')) {
          const cell = E.closest('td,th'); const cells = [...cell.closest('table').querySelectorAll('td,th')];
          let i = cells.indexOf(cell) + (e.shiftKey ? -1 : 1);
          if (i >= cells.length) { E.tableOp('rowBelow'); return; }
          const t = cells[Math.max(0, i)]; const r = document.createRange(); r.selectNodeContents(t); r.collapse(false); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        } else if (E.closest('li')) document.execCommand(e.shiftKey ? 'outdent' : 'indent');
        else document.execCommand('insertText', false, ' ');
      }
    });
    $('#fileImage').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; insertImageFile(f); };
    $('#zoom').oninput = (e) => setZoom(+e.target.value / 100);

    document.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      const m = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        if (document.body.classList.contains('focus-mode')) document.body.classList.remove('focus-mode');
        if (!$('#backstage').hidden) UI.closeBackstage();
        if (App.painter) { App.painter = null; document.body.classList.remove('painter'); }
      }
      if (e.key === 'F11') { e.preventDefault(); CW.run('focus'); return; }
      if (!m) return;
      const map = { s: 'save', o: 'open', n: 'new', p: 'print', f: 'find', h: 'replace', k: 'link', l: 'alignLeft', e: 'alignCenter', r: 'alignRight', j: 'alignJustify', ']': 'growFont', '[': 'shrinkFont', '/': 'shortcuts' };
      let cmd = null;
      if (k === 'z' && !e.altKey && !e.target.closest('input,textarea')) cmd = e.shiftKey ? 'redo' : 'undo';
      else if (k === 'y' && !e.shiftKey && !e.altKey && !e.target.closest('input,textarea')) cmd = 'redo';
      else if (e.shiftKey && k === 'p') cmd = 'palette';
      else if (e.shiftKey && (k === '8' || k === '*')) cmd = 'bullets';
      else if (e.shiftKey && (k === '7' || k === '&')) cmd = 'numbers';
      else if (e.shiftKey && (k === '=' || k === '+')) cmd = 'sup';
      else if (!e.shiftKey && k === '=') cmd = 'sub';
      else if (e.altKey && ['0', '1', '2', '3'].includes(e.code.replace('Digit', ''))) cmd = { 0: 'normalText', 1: 'heading1', 2: 'heading2', 3: 'heading3' }[e.code.replace('Digit', '')];
      else if (e.altKey && e.code === 'KeyM') cmd = 'comment';
      else if (e.altKey && e.code === 'KeyF') cmd = 'footnote';
      else if (e.shiftKey && k === 'e') cmd = 'trackChanges';
      else if (k === 'enter') cmd = 'pageBreak';
      else if (!e.shiftKey && !e.altKey && map[k]) cmd = map[k];
      if (k === 'k' && !E.inEditor()) cmd = 'palette';
      if (cmd) { e.preventDefault(); E.saveSelection(); CW.run(cmd); }
    });
    $('#btnCommand').onclick = () => UI.palette();
    window.addEventListener('beforeunload', () => { if (App.dirty) { collect(); Store.put(App.doc); } });
    window.addEventListener('resize', () => { if (P.isMobileLike() && App.view !== 'web' && window.innerWidth < 640 && !App.userView) setView('web'); });
    setInterval(() => { if (App.doc && App.editedSinceVersion) { App.editedSinceVersion = false; CW.Features.Versions.snapshot('Automatic'); } }, 10 * 60 * 1000);
    ed.addEventListener('input', () => { App.editedSinceVersion = true; });
    P.onMenu((cmd) => CW.run(cmd));
    P.onOpenFile((f) => openFile(f));
  }

  /* ---------- Boot ---------- */
  async function init() {
    const theme = Store.pref('theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    document.body.dataset.theme = theme;
    document.body.dataset.platform = P.kind;
    $('#btnMobileMenu').innerHTML = I('menu');
    $('#quickAccess').innerHTML = ['save', 'undo', 'redo'].map((c) => '<button class="icon-btn" data-cmd="' + c + '" title="' + C[c].label + ' (' + C[c].keys + ')">' + I(C[c].icon) + '</button>').join('');
    $('#titleActions').innerHTML = ['darkMode', 'share'].map((c) => '<button class="icon-btn" data-cmd="' + c + '" title="' + C[c].label + '">' + I(c === 'darkMode' ? 'moon' : C[c].icon) + '</button>').join('');
    $('#btnCommand').innerHTML = I('search') + '<span>Search commands</span><kbd>' + mod + '+Shift+P</kbd>';
    document.querySelectorAll('.pane-close').forEach((b) => b.innerHTML = I('x'));
    document.querySelectorAll('.statusbar [data-cmd]').forEach((b) => { const c = C[b.dataset.cmd]; if (c && b.classList.contains('icon-btn')) b.innerHTML = I(c.icon); });
    const fx = document.createElement('button'); fx.className = 'btn focus-exit'; fx.dataset.cmd = 'focus'; fx.textContent = 'Exit focus'; document.body.appendChild(fx);

    App.tab = Store.pref('tab') || 'home';
    if (App.tab === 'table') App.tab = 'home';
    E.el().spellcheck = Store.pref('spell') !== false;
    $('#navPane').hidden = !(Store.pref('nav') ?? window.innerWidth > 1180);
    $('#commentPane').hidden = true;
    renderRibbon();
    bindEvents();
    setZoom(1);

    let doc = null;
    const last = Store.pref('lastDoc');
    if (last) doc = await Store.get(last);
    if (!doc) { doc = newDoc(CW.Templates.find((t) => t.id === 'welcome')); await Store.put(doc); }
    applyDoc(doc);
    setView(P.isMobileLike() && window.innerWidth < 640 ? 'web' : 'print');

    const params = new URLSearchParams(location.search);
    if (params.get('tpl')) { const t = CW.Templates.find((x) => x.id === params.get('tpl')); if (t) applyDoc(newDoc(t)); }

    $('#app').hidden = false;
    const sp = $('#splash'); sp.classList.add('out'); setTimeout(() => sp.remove(), 400);
    if ('serviceWorker' in navigator && P.kind === 'web' && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
    document.dispatchEvent(new CustomEvent('cw:ready'));
  }

  App.setView = setView; App.setZoom = setZoom; App.setTheme = setTheme; App.applyDoc = applyDoc; App.newDoc = newDoc; App.buildBlob = buildBlob; App.renderRibbon = renderRibbon; App.applyLayout = applyLayout; App.persist = persist; App.collect = collect;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
