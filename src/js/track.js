/* Track Changes: records insertions and deletions with author and time, then lets reviewers accept or reject them. */
(function () {
  const ed = () => document.getElementById('editor');
  const now = () => Date.now();

  function author() { return (CW.App.doc && CW.App.doc.author) || CW.Store.pref('author') || 'You'; }
  function on() { return !!(CW.App.doc && CW.App.doc.track); }

  function mkIns() {
    const n = document.createElement('ins');
    n.className = 'tc'; n.dataset.a = author(); n.dataset.t = now();
    return n;
  }
  function mkDel() {
    const n = document.createElement('del');
    n.className = 'tc'; n.dataset.a = author(); n.dataset.t = now();
    n.setAttribute('contenteditable', 'false');
    return n;
  }
  function placeCaret(node, offset) {
    const r = document.createRange(); r.setStart(node, offset); r.collapse(true);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  function ownIns(n) {
    const el = n && (n.nodeType === 3 ? n.parentNode : n);
    const ins = el && el.closest && el.closest('ins.tc');
    return ins && ins.dataset.a === author() ? ins : null;
  }

  /** Mark everything in the range as deleted (or truly remove text the author inserted). Returns the caret anchor. */
  function markDeleted(range) {
    const root = ed();
    const nodes = [];
    const w = document.createTreeWalker(range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n = w.currentNode;
    while (n) {
      if (root.contains(n) && range.intersectsNode(n) && (n.nodeType === 3 || n.tagName === 'IMG')) nodes.push(n);
      n = w.nextNode();
    }
    let first = null, last = null;
    nodes.forEach((node) => {
      if (node.nodeType === 3) {
        let start = node === range.startContainer ? range.startOffset : 0;
        let end = node === range.endContainer ? range.endOffset : node.length;
        if (end <= start) return;
        if (node.parentNode.closest('del.tc')) { first = first || node.parentNode.closest('del.tc'); last = node.parentNode.closest('del.tc'); return; }
        let mid = node;
        if (start > 0) mid = node.splitText(start);
        if (end - start < mid.length) mid.splitText(end - start);
        const own = ownIns(mid);
        if (own) {
          const marker = document.createTextNode('');
          mid.replaceWith(marker);
          if (!own.textContent) own.replaceWith(marker);
          first = first || marker; last = marker;
          return;
        }
        const del = mkDel();
        mid.replaceWith(del); del.appendChild(mid);
        first = first || del; last = del;
      } else if (!node.closest('del.tc')) {
        const del = mkDel(); node.replaceWith(del); del.appendChild(node); first = first || del; last = del;
      }
    });
    // Merge neighbouring deletions by the same author
    root.querySelectorAll('del.tc + del.tc').forEach((d) => {
      const prev = d.previousSibling;
      if (prev && prev.tagName === 'DEL' && prev.dataset.a === d.dataset.a) { while (d.firstChild) prev.appendChild(d.firstChild); if (last === d) last = prev; d.remove(); }
    });
    return { first, last };
  }

  function insertTracked(text) {
    const s = window.getSelection();
    if (!s.rangeCount) return;
    let r = s.getRangeAt(0);
    if (!r.collapsed) { const m = markDeleted(r); if (m.last) { r = document.createRange(); m.last.nodeType === 3 ? r.setStart(m.last, 0) : r.setStartAfter(m.last); r.collapse(true); } }
    let node = r.startContainer;
    // Typing at the end of the author's own insertion just extends it
    const insHere = ownIns(node);
    if (insHere && node.nodeType === 3) {
      node.insertData(r.startOffset, text); placeCaret(node, r.startOffset + text.length); return;
    }
    // Never type inside a deletion: move after it
    const inDel = (node.nodeType === 3 ? node.parentNode : node).closest && (node.nodeType === 3 ? node.parentNode : node).closest('del.tc');
    if (inDel) { r = document.createRange(); r.setStartAfter(inDel); r.collapse(true); }
    const ins = mkIns();
    const t = document.createTextNode(text);
    ins.appendChild(t);
    r.insertNode(ins);
    placeCaret(t, t.length);
  }

  function handle(e) {
    if (!on()) return;
    const t = e.inputType;
    const s = window.getSelection();
    if (t === 'insertText' || t === 'insertReplacementText' || t === 'insertFromPaste' || t === 'insertFromDrop') {
      let text = e.data;
      if (text == null && e.dataTransfer) text = e.dataTransfer.getData('text/plain');
      if (text == null) return;
      e.preventDefault();
      insertTracked(text.replace(/\r?\n/g, ' '));
      CW.Editor.changed();
      return;
    }
    if (/^delete/.test(t) && t !== 'deleteByDrag') {
      e.preventDefault();
      if (s.isCollapsed) {
        const dir = /Backward/.test(t) ? 'backward' : 'forward';
        const unit = /Word/.test(t) ? 'word' : /Line|Soft|Hard/.test(t) ? 'lineboundary' : 'character';
        s.modify('extend', dir, unit);
        if (s.isCollapsed) return;
      }
      const backward = /Backward/.test(t);
      const r = s.getRangeAt(0).cloneRange();
      const m = markDeleted(r);
      const anchor = backward ? m.first : m.last;
      if (anchor) {
        const rr = document.createRange();
        if (anchor.nodeType === 3) rr.setStart(anchor, 0); else if (backward) rr.setStartBefore(anchor); else rr.setStartAfter(anchor);
        rr.collapse(true); s.removeAllRanges(); s.addRange(rr);
      }
      CW.Editor.changed();
    }
  }

  function all() { return [...ed().querySelectorAll('ins.tc, del.tc')]; }
  function acceptNode(n) { if (n.tagName === 'INS') n.replaceWith(...n.childNodes); else n.remove(); }
  function rejectNode(n) { if (n.tagName === 'DEL') { n.removeAttribute('contenteditable'); n.replaceWith(...n.childNodes); } else n.remove(); }
  function current() {
    const s = window.getSelection();
    if (!s.rangeCount) return null;
    const r = s.getRangeAt(0);
    let n = r.startContainer; n = n.nodeType === 3 ? n.parentNode : n;
    let hit = n.closest && n.closest('ins.tc, del.tc');
    if (hit) return hit;
    return all().find((c) => r.intersectsNode(c)) || null;
  }
  function select(n) {
    const r = document.createRange(); r.selectNode(n);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    n.scrollIntoView({ block: 'center', behavior: 'smooth' });
    CW.Editor.saveSelection();
  }

  const Track = {
    on,
    toggle() { CW.App.doc.track = !CW.App.doc.track; document.body.classList.toggle('tracking', CW.App.doc.track); return CW.App.doc.track; },
    handle,
    count() { return all().length; },
    list() { return all().map((n, i) => ({ i, kind: n.tagName === 'INS' ? 'Inserted' : 'Deleted', text: n.textContent || (n.querySelector('img') ? '[picture]' : ''), author: n.dataset.a, time: +n.dataset.t, node: n })); },
    acceptAll() { const n = all().length; all().forEach(acceptNode); ed().normalize(); CW.Editor.changed(); return n; },
    rejectAll() { const n = all().length; all().forEach(rejectNode); ed().normalize(); CW.Editor.changed(); return n; },
    acceptCurrent() { const c = current(); if (!c) return false; acceptNode(c); CW.Editor.changed(); Track.next(); return true; },
    rejectCurrent() { const c = current(); if (!c) return false; rejectNode(c); CW.Editor.changed(); Track.next(); return true; },
    accept(n) { acceptNode(n); CW.Editor.changed(); },
    reject(n) { rejectNode(n); CW.Editor.changed(); },
    next() {
      const list = all(); if (!list.length) return false;
      const s = window.getSelection(); const r = s.rangeCount ? s.getRangeAt(0) : null;
      const after = r ? list.find((n) => { const x = document.createRange(); x.selectNode(n); return x.compareBoundaryPoints(Range.START_TO_END, r) > 0 && !r.intersectsNode(n); }) : null;
      select(after || list[0]); return true;
    },
    prev() {
      const list = all(); if (!list.length) return false;
      const s = window.getSelection(); const r = s.rangeCount ? s.getRangeAt(0) : null;
      const before = r ? [...list].reverse().find((n) => { const x = document.createRange(); x.selectNode(n); return x.compareBoundaryPoints(Range.END_TO_START, r) < 0 && !r.intersectsNode(n); }) : null;
      select(before || list[list.length - 1]); return true;
    },
    /** Remove tracked markup for plain exports (shows the document as if every change were accepted). */
    finalize(root) {
      root.querySelectorAll('del.tc').forEach((n) => n.remove());
      root.querySelectorAll('ins.tc').forEach((n) => n.replaceWith(...n.childNodes));
      return root;
    }
  };

  window.CW = window.CW || {};
  CW.Track = Track;
})();
