/* Platform bridge: one API for desktop (Electron), mobile (Capacitor), HarmonyOS (ArkWeb) and the browser. */
(function () {
  const cap = window.Capacitor;
  const desktop = window.codexusDesktop;
  const harmony = window.codexusHarmony;

  const kind = desktop ? 'desktop' : (cap && cap.isNativePlatform && cap.isNativePlatform()) ? 'mobile' : harmony ? 'harmony' : 'web';
  const os = desktop ? desktop.os : (cap && cap.getPlatform) ? cap.getPlatform() : harmony ? 'harmonyos' : 'web';

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }
  function base64ToBlob(b64, type) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: type || 'application/octet-stream' });
  }
  function browserDownload(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  const Platform = {
    kind, os,
    isMobileLike: () => kind === 'mobile' || kind === 'harmony' || window.matchMedia('(max-width: 640px)').matches,

    /** Save a Blob under a suggested name. Returns a label for where it went, or null if cancelled. */
    async save(name, blob, opts) {
      opts = opts || {};
      if (kind === 'desktop') {
        const data = await blobToBase64(blob);
        return desktop.saveFile({ name, data, path: opts.path || null, saveAs: !!opts.saveAs });
      }
      if (kind === 'mobile') {
        const FS = cap.Plugins.Filesystem;
        const Share = cap.Plugins.Share;
        const data = await blobToBase64(blob);
        const res = await FS.writeFile({ path: 'Codexus Write/' + name, data, directory: 'DOCUMENTS', recursive: true })
          .catch(() => FS.writeFile({ path: name, data, directory: 'CACHE', recursive: true }));
        if (opts.share !== false && Share) {
          try { await Share.share({ title: name, files: [res.uri], dialogTitle: 'Save or share ' + name }); } catch (e) { /* user closed sheet */ }
        }
        return 'Documents/Codexus Write/' + name;
      }
      if (kind === 'harmony') {
        const data = await blobToBase64(blob);
        return harmony.saveFile(name, data);
      }
      browserDownload(name, blob);
      return 'Downloads/' + name;
    },

    /** Ask the user for a file. Resolves to a File like object { name, blob } or null. */
    async open(accept) {
      if (kind === 'desktop') {
        const r = await desktop.openFile();
        if (!r) return null;
        return { name: r.name, path: r.path, blob: base64ToBlob(r.data) };
      }
      const input = document.getElementById('fileOpen');
      if (accept) input.accept = accept;
      return new Promise((resolve) => {
        input.value = '';
        input.onchange = () => { const f = input.files[0]; resolve(f ? { name: f.name, blob: f } : null); };
        input.click();
      });
    },

    async print() {
      if (kind === 'desktop') return desktop.print();
      if (kind === 'harmony' && harmony.print) return harmony.print();
      window.print();
    },

    async exportPdf(name) {
      if (kind === 'desktop') return desktop.printToPDF(name);
      return Platform.print();
    },

    setWindowTitle(t) { if (kind === 'desktop' && desktop.setTitle) desktop.setTitle(t); else document.title = t; },
    onMenu(cb) { if (kind === 'desktop' && desktop.onMenu) desktop.onMenu(cb); },
    onOpenFile(cb) { if (kind === 'desktop' && desktop.onOpenFile) desktop.onOpenFile((r) => cb({ name: r.name, path: r.path, blob: base64ToBlob(r.data) })); },
    blobToBase64, base64ToBlob
  };

  window.CW = window.CW || {};
  CW.Platform = Platform;
})();
