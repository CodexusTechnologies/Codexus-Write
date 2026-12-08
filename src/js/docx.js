/* Native DOCX (Office Open XML) writer for Codexus Write documents. */
(function () {
  const X = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const MM_TWIP = 56.6929;

  function rgbToHex(c) {
    if (!c) return null;
    if (c[0] === '#') { let h = c.slice(1); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); return h.toUpperCase(); }
    const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
    if (!m) return null;
    if (m[4] !== undefined && +m[4] === 0) return null;
    return [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function sizeToHalfPts(v) {
    if (!v) return null;
    const n = parseFloat(v);
    if (/pt$/.test(v)) return Math.round(n * 2);
    if (/px$/.test(v)) return Math.round(n * 0.75 * 2);
    if (/em$/.test(v)) return Math.round(n * 22);
    const map = { 'x-small': 15, small: 20, medium: 24, large: 28, 'x-large': 36, 'xx-large': 48, 'xxx-large': 64 };
    return map[v] || null;
  }

  class Writer {
    constructor(opts) {
      this.opts = opts;
      this.rels = [];
      this.media = [];
      this.nums = [];
      this.relId = 10;
      this.imgId = 1;
      this.footnotes = [];
      this.fnMap = {};
      this.bmId = 1;
      this.chgId = 1;
      this.noLinks = false;
      this.cellAlign = null;
    }
    addRel(type, target, external) {
      const id = 'rId' + (this.relId++);
      this.rels.push({ id, type, target, external });
      return id;
    }

    runProps(f) {
      let p = '';
      if (f.font) p += '<w:rFonts w:ascii="' + X(f.font) + '" w:hAnsi="' + X(f.font) + '" w:cs="' + X(f.font) + '"/>';
      if (f.b) p += '<w:b/><w:bCs/>';
      if (f.i) p += '<w:i/><w:iCs/>';
      if (f.caps) p += '<w:caps/>';
      if (f.smallCaps) p += '<w:smallCaps/>';
      if (f.s || f.del) p += f.del ? '' : '<w:strike/>';
      if (f.color) p += '<w:color w:val="' + f.color + '"/>';
      if (f.spacing) p += '<w:spacing w:val="' + f.spacing + '"/>';
      if (f.size) p += '<w:sz w:val="' + f.size + '"/><w:szCs w:val="' + f.size + '"/>';
      if (f.u) p += '<w:u w:val="' + (f.u === 'double' ? 'double' : 'single') + '"/>';
      if (f.bg) p += '<w:shd w:val="clear" w:color="auto" w:fill="' + f.bg + '"/>';
      if (f.va) p += '<w:vertAlign w:val="' + f.va + '"/>';
      if (f.link) p = '<w:rStyle w:val="Hyperlink"/>' + p;
      return p ? '<w:rPr>' + p + '</w:rPr>' : '';
    }

    textRun(text, f) {
      if (!text) return '';
      const parts = text.split('\n');
      const tag = f.del ? 'w:delText' : 'w:t';
      return parts.map((t, i) => (i ? '<w:r>' + this.runProps(f) + '<w:br/></w:r>' : '') + (t ? '<w:r>' + this.runProps(f) + '<' + tag + ' xml:space="preserve">' + X(t) + '</' + tag + '></w:r>' : '')).join('');
    }

    inherit(el, f) {
      const n = Object.assign({}, f);
      const t = el.tagName;
      const st = el.style;
      if (t === 'B' || t === 'STRONG' || st.fontWeight === 'bold' || +st.fontWeight >= 600) n.b = true;
      if (t === 'I' || t === 'EM' || st.fontStyle === 'italic') n.i = true;
      if (t === 'U' || (st.textDecoration || '').includes('underline') || (st.textDecorationLine || '').includes('underline')) n.u = true;
      if (t === 'S' || t === 'STRIKE' || t === 'DEL' || (st.textDecoration || '').includes('line-through')) n.s = true;
      if (t === 'SUB') n.va = 'subscript';
      if (t === 'SUP') n.va = 'superscript';
      if (t === 'CODE') n.font = 'Consolas';
      if (t === 'MARK' && !el.classList.contains('cmt') && !el.classList.contains('find-hit')) n.bg = 'FFF59D';
      if (t === 'FONT') {
        if (el.getAttribute('color')) n.color = rgbToHex(el.getAttribute('color'));
        if (el.getAttribute('face')) n.font = el.getAttribute('face').split(',')[0].replace(/["']/g, '').trim();
        const sz = { 1: 16, 2: 20, 3: 24, 4: 28, 5: 36, 6: 48, 7: 72 }[el.getAttribute('size')];
        if (sz) n.size = sz;
      }
      if (st.fontVariant === 'small-caps') n.smallCaps = true;
      if (st.textTransform === 'uppercase') n.caps = true;
      if (st.letterSpacing && st.letterSpacing !== 'normal') n.spacing = Math.round(parseFloat(st.letterSpacing) * 15);
      if ((st.textDecoration || '').includes('double')) n.u = 'double';
      if (st.color) n.color = rgbToHex(st.color) || n.color;
      if (st.backgroundColor) n.bg = rgbToHex(st.backgroundColor) || n.bg;
      if (st.fontSize) n.size = sizeToHalfPts(st.fontSize) || n.size;
      if (st.fontFamily) n.font = st.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      return n;
    }

    inline(node, f) {
      let out = '';
      node.childNodes.forEach((n) => {
        if (n.nodeType === 3) { out += this.textRun(n.nodeValue.replace(/ /g, ' ').replace(/[\r\n\t]+/g, ' '), f); return; }
        if (n.nodeType !== 1) return;
        const t = n.tagName;
        if (t === 'BR') { out += '<w:r><w:br/></w:r>'; return; }
        if (t === 'IMG') { out += this.image(n); return; }
        if (t === 'INS' && n.classList.contains('tc')) { out += '<w:ins w:id="' + (this.chgId++) + '" w:author="' + X(n.dataset.a || 'Author') + '" w:date="' + new Date(+n.dataset.t || Date.now()).toISOString().replace(/\.\d+Z$/, 'Z') + '">' + this.inline(n, f) + '</w:ins>'; return; }
        if (t === 'DEL' && n.classList.contains('tc')) { out += '<w:del w:id="' + (this.chgId++) + '" w:author="' + X(n.dataset.a || 'Author') + '" w:date="' + new Date(+n.dataset.t || Date.now()).toISOString().replace(/\.\d+Z$/, 'Z') + '">' + this.inline(n, Object.assign({}, f, { del: true })) + '</w:del>'; return; }
        if (t === 'SUP' && n.classList.contains('fn-ref')) { out += this.footnoteRef(n); return; }
        if (t === 'SPAN' && n.classList.contains('eq')) { out += CW.Equation ? CW.Equation.toOMML(n.dataset.tex || '') : ''; return; }
        if (t === 'SPAN' && n.classList.contains('fld')) {
          const instr = n.dataset.f === 'page' ? 'PAGE' : n.dataset.f === 'pages' ? 'NUMPAGES' : 'TITLE';
          out += '<w:fldSimple w:instr=" ' + instr + ' "><w:r>' + this.runProps(f) + '<w:t>' + X(n.textContent || '1') + '</w:t></w:r></w:fldSimple>'; return;
        }
        if (t === 'A' && n.classList.contains('bm') && n.id) {
          const id = this.bmId++;
          out += '<w:bookmarkStart w:id="' + id + '" w:name="' + X(n.id.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 40)) + '"/>' + this.inline(n, f).replace(/\u200b/g, '') + '<w:bookmarkEnd w:id="' + id + '"/>';
          return;
        }
        if (t === 'A' && n.getAttribute('href')) {
          const href = n.getAttribute('href');
          if (href[0] === '#' && href.length > 1 && !this.noLinks) { out += '<w:hyperlink w:anchor="' + X(href.slice(1).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 40)) + '">' + this.inline(n, Object.assign(this.inherit(n, f), { link: true })) + '</w:hyperlink>'; return; }
          if (href[0] === '#' || this.noLinks) { out += this.inline(n, this.inherit(n, f)); return; }
          const id = this.addRel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', href, true);
          out += '<w:hyperlink r:id="' + id + '">' + this.inline(n, Object.assign(this.inherit(n, f), { link: true })) + '</w:hyperlink>';
          return;
        }
        out += this.inline(n, this.inherit(n, f));
      });
      return out;
    }

    image(img) {
      const src = img.getAttribute('src') || '';
      const m = src.match(/^data:image\/(png|jpe?g|gif|bmp|webp);base64,(.+)$/i);
      if (!m) return '';
      let ext = m[1].toLowerCase().replace('jpeg', 'jpg');
      if (ext === 'webp') return '';
      const name = 'image' + this.imgId + '.' + ext;
      this.media.push({ name, data: m[2] });
      const rid = this.addRel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', 'media/' + name);
      let w = +img.dataset.nw || img.naturalWidth || img.width || 400;
      let h = +img.dataset.nh || img.naturalHeight || img.height || 300;
      const shownW = +img.dataset.w || (img.isConnected ? img.getBoundingClientRect().width / (this.opts.zoom || 1) : 0);
      if (shownW && shownW < w) { h = h * shownW / w; w = shownW; }
      const maxW = this.opts.contentWidthPx || 600;
      if (w > maxW) { h = h * maxW / w; w = maxW; }
      const cx = Math.round(w * 9525), cy = Math.round(h * 9525);
      const id = this.imgId++;
      return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + id + '" name="Picture ' + id + '" descr="' + X(img.alt || '') + '"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    }

    para(el, style, extra, prefix) {
      let ppr = '';
      if (style) ppr += '<w:pStyle w:val="' + style + '"/>';
      extra = extra || '';
      if (extra.startsWith('<w:numPr')) ppr += extra;
      const cls = el && el.classList;
      if (cls && (cls.contains('p-box') || cls.contains('p-bottom'))) {
        const b = (side) => '<w:' + side + ' w:val="single" w:sz="8" w:space="4" w:color="8A93AD"/>';
        ppr += '<w:pBdr>' + (cls.contains('p-box') ? b('top') + b('left') + b('bottom') + b('right') : b('bottom')) + '</w:pBdr>';
      }
      const bg = el && el.style && rgbToHex(el.style.backgroundColor);
      if (bg) ppr += '<w:shd w:val="clear" w:color="auto" w:fill="' + bg + '"/>';
      if (extra && !extra.startsWith('<w:numPr')) ppr += extra;
      if (el && el.style && el.style.marginLeft && !extra.includes('<w:ind')) {
        const px = parseFloat(el.style.marginLeft);
        if (px) ppr += '<w:ind w:left="' + Math.round(px * 15) + '"/>';
      }
      const align = (el && el.style && el.style.textAlign) || this.cellAlign;
      const jc = { center: 'center', right: 'right', justify: 'both', left: 'left' }[align];
      if (jc) ppr += '<w:jc w:val="' + jc + '"/>';
      let body = (prefix ? this.textRun(prefix, {}) : '') + (el ? this.inline(el, {}) : '');
      if (el && el.id && /^H[1-6]$/.test(el.tagName)) { const id = this.bmId++; body = '<w:bookmarkStart w:id="' + id + '" w:name="' + X(el.id.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 40)) + '"/>' + body + '<w:bookmarkEnd w:id="' + id + '"/>'; }
      return '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + body + '</w:p>';
    }

    footnoteRef(sup) {
      const key = sup.dataset.fn;
      if (!this.fnMap[key]) {
        const id = this.footnotes.length + 1;
        this.fnMap[key] = id;
        const li = this.root && this.root.querySelector('section.footnotes li#' + CSS.escape(key));
        this.footnotes.push({ id, el: li });
      }
      return '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="' + this.fnMap[key] + '"/></w:r>';
    }
    footnotesXml() {
      const prevLinks = this.noLinks; this.noLinks = true;
      const body = this.footnotes.map((f) => '<w:footnote w:id="' + f.id + '"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>' + (f.el ? this.inline(f.el, {}) : '') + '</w:p></w:footnote>').join('');
      this.noLinks = prevLinks;
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>' + body + '</w:footnotes>';
    }

    newNum(ordered) {
      const id = this.nums.length + 1;
      this.nums.push({ id, abs: ordered ? 2 : 1 });
      return id;
    }

    list(el, depth, numId) {
      const ordered = el.tagName === 'OL';
      const check = el.classList.contains('checklist');
      if (!numId) numId = check ? 0 : this.newNum(ordered);
      let out = '';
      el.querySelectorAll(':scope > li').forEach((li) => {
        const clone = li.cloneNode(true);
        clone.querySelectorAll('ul,ol').forEach((x) => x.remove());
        if (check) out += this.para(clone, 'ListParagraph', '<w:ind w:left="' + (360 + depth * 360) + '" w:hanging="360"/>', (li.classList.contains('done') ? '☒ ' : '☐ '));
        else out += this.para(clone, 'ListParagraph', '<w:numPr><w:ilvl w:val="' + Math.min(depth, 8) + '"/><w:numId w:val="' + numId + '"/></w:numPr>');
        li.querySelectorAll(':scope > ul, :scope > ol').forEach((sub) => { out += this.list(sub, depth + 1, sub.tagName === el.tagName && !check ? numId : null); });
      });
      return out;
    }

    table(tbl) {
      const rows = [...tbl.rows];
      if (!rows.length) return '';
      const cols = Math.max(...rows.map((r) => [...r.cells].reduce((a, c) => a + (c.colSpan || 1), 0)));
      const total = this.opts.contentWidthTwips || 9026;
      const cw = Math.floor(total / cols);
      let out = '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="' + total + '" w:type="dxa"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>' + ('<w:gridCol w:w="' + cw + '"/>').repeat(cols) + '</w:tblGrid>';
      rows.forEach((r) => {
        const header = [...r.cells].every((c) => c.tagName === 'TH');
        out += '<w:tr>' + (header ? '<w:trPr><w:tblHeader/></w:trPr>' : '');
        [...r.cells].forEach((c) => {
          const span = c.colSpan || 1;
          const bg = c.tagName === 'TH' ? 'EEF2FD' : rgbToHex(c.style.backgroundColor);
          out += '<w:tc><w:tcPr><w:tcW w:w="' + (cw * span) + '" w:type="dxa"/>' + (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') + (bg ? '<w:shd w:val="clear" w:color="auto" w:fill="' + bg + '"/>' : '') + '</w:tcPr>';
          this.cellAlign = c.style.textAlign || null;
          const blocks = this.blocks(c, true);
          this.cellAlign = null;
          out += blocks || '<w:p/>';
          out += '</w:tc>';
        });
        out += '</w:tr>';
      });
      return out + '</w:tbl><w:p/>';
    }

    blocks(root, inCell) {
      let out = '';
      let loose = null;
      const flush = () => { if (loose && loose.textContent.trim()) out += this.para(loose, null); loose = null; };
      root.childNodes.forEach((n) => {
        if (n.nodeType === 3 || (n.nodeType === 1 && /^(B|STRONG|I|EM|U|S|SPAN|A|FONT|CODE|SUB|SUP|MARK|IMG|BR|INS|DEL|SMALL|DFN|ABBR|Q|CITE)$/.test(n.tagName))) {
          if (!loose) loose = document.createElement('p');
          loose.appendChild(n.cloneNode(true));
          return;
        }
        flush();
        if (n.nodeType !== 1) return;
        const t = n.tagName;
        const cls = n.classList;
        if (t === 'SECTION' && cls.contains('footnotes')) return;
        if (cls.contains('page-break')) out += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        else if (cls.contains('toc')) out += this.toc(n);
        else if (cls.contains('title')) out += this.para(n, 'Title');
        else if (cls.contains('subtitle')) out += this.para(n, 'Subtitle');
        else if (cls.contains('callout') || cls.contains('textbox')) out += this.blocks(n, inCell).replace(/<w:p>(?!<w:pPr><w:pStyle)(<w:pPr>)?/g, (m, has) => '<w:p><w:pPr><w:pStyle w:val="Callout"/>' + (has ? '' : '</w:pPr>'));
        else if (cls.contains('signature')) out += this.para(n, 'Signature');
        else if (/^H[1-6]$/.test(t)) out += this.para(n, 'Heading' + Math.min(+t[1], 4));
        else if (t === 'P') out += this.para(n, inCell ? null : null);
        else if (t === 'BLOCKQUOTE') out += this.para(n, 'Quote');
        else if (t === 'PRE') out += '<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr>' + this.textRun(n.textContent.replace(/\n$/, ''), { font: 'Consolas' }) + '</w:p>';
        else if (t === 'UL' || t === 'OL') out += this.list(n, 0);
        else if (t === 'TABLE') out += this.table(n);
        else if (t === 'HR') out += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="D3D9E8"/></w:pBdr></w:pPr></w:p>';
        else if (t === 'FIGURE' || t === 'DIV' || t === 'SECTION' || t === 'ARTICLE') out += this.blocks(n, inCell);
        else out += this.para(n, null);
      });
      flush();
      return out;
    }

    toc(n) {
      let out = '<w:p><w:pPr><w:pStyle w:val="TOCHeading"/></w:pPr>' + this.textRun('Contents', {}) + '</w:p>';
      out += '<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r></w:p>';
      n.querySelectorAll('a').forEach((a) => {
        const lvl = a.classList.contains('t3') ? 3 : a.classList.contains('t2') ? 2 : 1;
        const txt = [...a.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join('').trim();
        out += '<w:p><w:pPr><w:pStyle w:val="TOC' + lvl + '"/></w:pPr>' + this.textRun(txt, {}) + '</w:p>';
      });
      out += '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
      return out;
    }
  }

  const STYLES = (font, sizeHalf, th) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + X(font) + '" w:hAnsi="' + X(font) + '" w:eastAsia="' + X(font) + '" w:cs="' + X(font) + '"/><w:sz w:val="' + sizeHalf + '"/><w:szCs w:val="' + sizeHalf + '"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="40"/></w:pPr><w:rPr><w:rFonts w:ascii="' + X(th.head) + '" w:hAnsi="' + X(th.head) + '"/><w:b/><w:color w:val="' + th.title + '"/><w:sz w:val="60"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:color w:val="6A7491"/><w:sz w:val="28"/></w:rPr></w:style>' +
    [['1', th.h1, 40, 360], ['2', th.h2, 30, 280], ['3', th.h3, 25, 220], ['4', '5B6685', 22, 200]].map(([n, c, s, b]) => '<w:style w:type="paragraph" w:styleId="Heading' + n + '"><w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="' + b + '" w:after="100"/><w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr><w:rPr><w:rFonts w:ascii="' + X(th.head) + '" w:hAnsi="' + X(th.head) + '"/><w:b/><w:color w:val="' + c + '"/><w:sz w:val="' + s + '"/></w:rPr></w:style>').join('') +
    '<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="18"/></w:rPr></w:style>' +
    '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="6A8CF4"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F0F3FE"/><w:ind w:left="360"/></w:pPr><w:rPr><w:i/><w:color w:val="3A4565"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="0F1629"/><w:spacing w:line="260" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:color w:val="DBE4FF"/><w:sz w:val="19"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Callout"><w:name w:val="Callout"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="CFDCFF"/><w:left w:val="single" w:sz="6" w:space="4" w:color="CFDCFF"/><w:bottom w:val="single" w:sz="6" w:space="4" w:color="CFDCFF"/><w:right w:val="single" w:sz="6" w:space="4" w:color="CFDCFF"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="EEF4FF"/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Signature"><w:name w:val="Signature"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="8A93AD"/></w:pBdr><w:spacing w:before="480"/><w:ind w:right="3600"/></w:pPr><w:rPr><w:color w:val="5B6685"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/><w:contextualSpacing/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Heading1"/><w:next w:val="Normal"/></w:style>' +
    [1, 2, 3].map((n) => '<w:style w:type="paragraph" w:styleId="TOC' + n + '"><w:name w:val="toc ' + n + '"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:ind w:left="' + ((n - 1) * 240) + '"/></w:pPr></w:style>').join('') +
    '<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="8A93AD"/><w:sz w:val="18"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="8A93AD"/><w:sz w:val="18"/></w:rPr></w:style>' +
    '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="2F55D4"/><w:u w:val="single"/></w:rPr></w:style>' +
    '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CDD4E4"/><w:left w:val="single" w:sz="4" w:color="CDD4E4"/><w:bottom w:val="single" w:sz="4" w:color="CDD4E4"/><w:right w:val="single" w:sz="4" w:color="CDD4E4"/><w:insideH w:val="single" w:sz="4" w:color="CDD4E4"/><w:insideV w:val="single" w:sz="4" w:color="CDD4E4"/></w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    '</w:styles>';

  function numberingXml(nums) {
    const bullets = ['•', '◦', '▪'];
    const fmts = ['decimal', 'lowerLetter', 'lowerRoman'];
    let abs = '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>';
    for (let l = 0; l < 9; l++) abs += '<w:lvl w:ilvl="' + l + '"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="' + bullets[l % 3] + '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (720 + l * 360) + '" w:hanging="360"/></w:pPr></w:lvl>';
    abs += '</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>';
    for (let l = 0; l < 9; l++) abs += '<w:lvl w:ilvl="' + l + '"><w:start w:val="1"/><w:numFmt w:val="' + fmts[l % 3] + '"/><w:lvlText w:val="%' + (l + 1) + '."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (720 + l * 360) + '" w:hanging="360"/></w:pPr></w:lvl>';
    abs += '</w:abstractNum>';
    const ns = nums.map((n) => '<w:num w:numId="' + n.id + '"><w:abstractNumId w:val="' + n.abs + '"/>' + (n.abs === 2 ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : '') + '</w:num>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' + abs + ns + '</w:numbering>';
  }

  const PAGE_MM = { A4: [210, 297], Letter: [215.9, 279.4], Legal: [215.9, 355.6], A5: [148, 210], A3: [297, 420] };
  const MARGIN_MM = { normal: [25.4, 25.4, 25.4, 25.4], narrow: [12.7, 12.7, 12.7, 12.7], moderate: [25.4, 19.1, 25.4, 19.1], wide: [25.4, 50.8, 25.4, 50.8] };

  /**
   * Build a .docx Blob.
   * @param {HTMLElement} root  live editor element (so images have sizes)
   * @param {object} meta  { title, author, size, orient, margins, columns, header, footer, font, fontSizePt, zoom }
   */
  async function exportDocx(root, meta) {
    const [pw, ph] = PAGE_MM[meta.size] || PAGE_MM.A4;
    const land = meta.orient === 'landscape';
    const W = (land ? ph : pw), H = (land ? pw : ph);
    const [mt, mr, mb, ml] = MARGIN_MM[meta.margins] || MARGIN_MM.normal;
    const contentWidthTwips = Math.round((W - ml - mr) * MM_TWIP);
    const w = new Writer({ contentWidthTwips, contentWidthPx: Math.round((W - ml - mr) * 3.7795), zoom: meta.zoom || 1 });
    w.root = root;
    const body = w.blocks(root, false);
    const th = meta.theme || { head: meta.font || 'Calibri', title: '18203A', h1: '1F3FA8', h2: '2F55D4', h3: '33415F' };

    let hdrRef = '', ftrRef = '';
    const zip = new JSZip();
    const hf = (tag, src) => {
      let inner;
      w.noLinks = true;
      if (typeof src === 'string') inner = w.textRun(src, {});
      else inner = w.inline(src, {});
      w.noLinks = false;
      const al = typeof src === 'string' ? null : { center: 'center', right: 'right' }[src.style.textAlign];
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:' + tag + ' xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:p><w:pPr><w:pStyle w:val="' + (tag === 'hdr' ? 'Header' : 'Footer') + '"/>' + (al ? '<w:jc w:val="' + al + '"/>' : '') + '</w:pPr>' + inner + '</w:p></w:' + tag + '>';
    };
    const hasText = (x) => x && (typeof x === 'string' ? x.trim() : x.textContent.trim());
    if (!hasText(meta.header)) meta.header = null;
    if (!hasText(meta.footer)) meta.footer = null;
    if (meta.header) { const id = w.addRel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/header', 'header1.xml'); zip.file('word/header1.xml', hf('hdr', meta.header)); hdrRef = '<w:headerReference w:type="default" r:id="' + id + '"/>'; }
    if (meta.footer) { const id = w.addRel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer', 'footer1.xml'); zip.file('word/footer1.xml', hf('ftr', meta.footer)); ftrRef = '<w:footerReference w:type="default" r:id="' + id + '"/>'; }

    const t = (mm) => Math.round(mm * MM_TWIP);
    const borders = meta.border ? '<w:pgBorders w:offsetFrom="page">' + ['top', 'left', 'bottom', 'right'].map((s) => '<w:' + s + ' w:val="single" w:sz="12" w:space="24" w:color="' + (th.accent || '6A8CF4') + '"/>').join('') + '</w:pgBorders>' : '';
    const sect = '<w:sectPr>' + hdrRef + ftrRef + '<w:pgSz w:w="' + t(W) + '" w:h="' + t(H) + '"' + (land ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="' + t(mt) + '" w:right="' + t(mr) + '" w:bottom="' + t(mb) + '" w:left="' + t(ml) + '" w:header="709" w:footer="709" w:gutter="0"/>' + borders + (meta.columns > 1 ? '<w:cols w:num="' + meta.columns + '" w:space="567"/>' : '<w:cols w:space="708"/>') + '</w:sectPr>';

    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>' + (body || '<w:p/>') + sect + '</w:body></w:document>';

    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' + (w.footnotes.length ? '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>' : '') +
      w.rels.map((r) => '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + X(r.target) + '"' + (r.external ? ' TargetMode="External"' : '') + '/>').join('') + '</Relationships>';

    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Default Extension="bmp" ContentType="image/bmp"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' + (w.footnotes.length ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' : '') + (meta.header ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') + (meta.footer ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
    zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + X(meta.title || '') + '</dc:title><dc:creator>' + X(meta.author || '') + '</dc:creator><cp:lastModifiedBy>' + X(meta.author || '') + '</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>');
    zip.file('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Codexus Write</Application><Company>Codexus Technologies</Company></Properties>');
    zip.file('word/settings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' + (meta.track ? '<w:trackRevisions/>' : '') + '<w:defaultTabStop w:val="720"/>' + (meta.hyphen ? '<w:autoHyphenation/>' : '') + '<w:updateFields w:val="true"/>' + (w.footnotes.length ? '<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr>' : '') + '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>');
    zip.file('word/document.xml', doc);
    zip.file('word/styles.xml', STYLES(meta.font || th.body || 'Calibri', Math.round((meta.fontSizePt || 11) * 2), th));
    if (w.footnotes.length) zip.file('word/footnotes.xml', w.footnotesXml());
    zip.file('word/numbering.xml', numberingXml(w.nums));
    zip.file('word/_rels/document.xml.rels', rels);
    w.media.forEach((m) => zip.file('word/media/' + m.name, m.data, { base64: true }));
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
  }

  async function importDocx(blob) {
    const buf = await blob.arrayBuffer();
    const res = await mammoth.convertToHtml({ arrayBuffer: buf }, {
      styleMap: ["p[style-name='Title'] => p.title:fresh", "p[style-name='Subtitle'] => p.subtitle:fresh", "p[style-name='Quote'] => blockquote:fresh", "p[style-name='Intense Quote'] => blockquote:fresh", "p[style-name='Code'] => pre:fresh", "p[style-name='Callout'] => div.callout > p:fresh", "u => u", "strike => s"],
      convertImage: mammoth.images.imgElement((img) => img.read('base64').then((b) => ({ src: 'data:' + img.contentType + ';base64,' + b })))
    });
    return CW.Features ? CW.Features.Footnotes.fromImport(res.value) : res.value;
  }

  window.CW = window.CW || {};
  CW.Docx = { exportDocx, importDocx };
})();
