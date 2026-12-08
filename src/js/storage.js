/* Local document library backed by IndexedDB, with a localStorage fallback. */
(function () {
  const DB_NAME = 'codexus-write';
  const STORE = 'documents';
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbp;
  }

  function lsAll() {
    try { return JSON.parse(localStorage.getItem('cw.docs') || '[]'); } catch (e) { return []; }
  }
  function lsWrite(list) {
    try { localStorage.setItem('cw.docs', JSON.stringify(list)); } catch (e) { /* storage full */ }
  }

  async function tx(mode, fn) {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      const r = fn(s);
      t.oncomplete = () => resolve(r && r.result);
      t.onerror = () => reject(t.error);
    });
  }

  const Store = {
    async list() {
      const db = await open();
      let items;
      if (!db) items = lsAll();
      else items = await new Promise((resolve) => {
        const out = [];
        const req = db.transaction(STORE).objectStore(STORE).openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (c) { const v = c.value; out.push({ id: v.id, title: v.title, updated: v.updated, words: v.words, preview: v.preview }); c.continue(); }
          else resolve(out);
        };
        req.onerror = () => resolve(out);
      });
      return items.sort((a, b) => b.updated - a.updated);
    },
    async get(id) {
      const db = await open();
      if (!db) return lsAll().find((d) => d.id === id) || null;
      return tx('readonly', (s) => s.get(id));
    },
    async put(doc) {
      doc.updated = Date.now();
      const db = await open();
      if (!db) {
        const list = lsAll().filter((d) => d.id !== doc.id);
        list.push(doc); lsWrite(list); return doc;
      }
      await tx('readwrite', (s) => s.put(doc));
      return doc;
    },
    async remove(id) {
      const db = await open();
      if (!db) { lsWrite(lsAll().filter((d) => d.id !== id)); return; }
      await tx('readwrite', (s) => s.delete(id));
    },
    pref(key, val) {
      const k = 'cw.pref.' + key;
      try {
        if (val === undefined) { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); }
        localStorage.setItem(k, JSON.stringify(val));
      } catch (e) { return null; }
      return val;
    },
    uid() { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  };

  window.CW = window.CW || {};
  CW.Store = Store;
})();
