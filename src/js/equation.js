/* Equations: a LaTeX style input language rendered as MathML on screen and as native Office Math in Word files. */
(function () {
  const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
  const OPS = { times: '×', div: '÷', pm: '±', mp: '∓', cdot: '·', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', infty: '∞', sum: '∑', prod: '∏', int: '∫', oint: '∮', partial: '∂', nabla: '∇', rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔', in: '∈', notin: '∉', subset: '⊂', supset: '⊃', cup: '∪', cap: '∩', forall: '∀', exists: '∃', degree: '°', prime: '′', ldots: '…', cdots: '⋯', propto: '∝', angle: '∠', perp: '⊥', parallel: '∥' };
  const FUNCS = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'log', 'ln', 'exp', 'lim', 'max', 'min', 'det'];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function parse(src) {
    let i = 0;
    const peek = () => src[i];
    function group() {
      while (src[i] === ' ') i++;
      if (src[i] === '{') { i++; const r = seq('}'); i++; return { t: 'row', c: r }; }
      return atom();
    }
    function atom() {
      while (src[i] === ' ') i++;
      const ch = src[i];
      if (ch == null) return { t: 'row', c: [] };
      if (ch === '\\') {
        i++;
        let name = '';
        while (i < src.length && /[a-zA-Z]/.test(src[i])) name += src[i++];
        if (!name) { const c = src[i++]; return { t: 'mo', v: c === ' ' ? ' ' : c }; }
        if (name === 'frac') { const n = group(); const d = group(); return { t: 'frac', n, d }; }
        if (name === 'sqrt') {
          let idx = null;
          if (src[i] === '[') { i++; idx = { t: 'row', c: seq(']') }; i++; }
          return { t: 'sqrt', c: group(), idx };
        }
        if (name === 'text' || name === 'mathrm') { i++; let v = ''; while (i < src.length && src[i] !== '}') v += src[i++]; i++; return { t: 'text', v }; }
        if (name === 'left' || name === 'right') return atom();
        if (GREEK[name]) return { t: 'mi', v: GREEK[name] };
        if (OPS[name]) return { t: 'mo', v: OPS[name], big: ['sum', 'prod', 'int', 'oint'].includes(name) };
        if (FUNCS.includes(name)) return { t: 'fn', v: name };
        return { t: 'mi', v: name };
      }
      if (ch === '{') return group();
      if (/[0-9.]/.test(ch)) { let v = ''; while (i < src.length && /[0-9.]/.test(src[i])) v += src[i++]; return { t: 'mn', v }; }
      if (/[a-zA-Z]/.test(ch)) { i++; return { t: 'mi', v: ch }; }
      i++;
      return { t: 'mo', v: ch === '*' ? '·' : ch === '-' ? '−' : ch };
    }
    function seq(end) {
      const out = [];
      while (i < src.length && src[i] !== end) {
        if (src[i] === ' ') { i++; continue; }
        let base = atom();
        let sub = null, sup = null;
        for (;;) {
          while (src[i] === ' ') i++;
          if (src[i] === '^') { i++; sup = group(); } else if (src[i] === '_') { i++; sub = group(); } else break;
        }
        if (sub && sup) base = { t: 'subsup', b: base, sub, sup };
        else if (sup) base = { t: 'sup', b: base, s: sup };
        else if (sub) base = { t: 'sub', b: base, s: sub };
        out.push(base);
      }
      return out;
    }
    return { t: 'row', c: seq(undefined) };
  }

  function mml(n) {
    switch (n.t) {
      case 'row': return n.c.length === 1 ? mml(n.c[0]) : '<mrow>' + n.c.map(mml).join('') + '</mrow>';
      case 'mi': return '<mi>' + esc(n.v) + '</mi>';
      case 'fn': return '<mi mathvariant="normal">' + n.v + '</mi><mo>⁡</mo>';
      case 'mn': return '<mn>' + esc(n.v) + '</mn>';
      case 'mo': return n.big ? '<mo largeop="true" movablelimits="false">' + esc(n.v) + '</mo>' : '<mo>' + esc(n.v) + '</mo>';
      case 'text': return '<mtext>' + esc(n.v) + '</mtext>';
      case 'frac': return '<mfrac>' + mml(n.n) + mml(n.d) + '</mfrac>';
      case 'sqrt': return n.idx ? '<mroot>' + mml(n.c) + mml(n.idx) + '</mroot>' : '<msqrt>' + mml(n.c) + '</msqrt>';
      case 'sup': return (n.b.big ? '<mover>' : '<msup>') + mml(n.b) + mml(n.s) + (n.b.big ? '</mover>' : '</msup>');
      case 'sub': return (n.b.big ? '<munder>' : '<msub>') + mml(n.b) + mml(n.s) + (n.b.big ? '</munder>' : '</msub>');
      case 'subsup': return (n.b.big ? '<munderover>' : '<msubsup>') + mml(n.b) + mml(n.sub) + mml(n.sup) + (n.b.big ? '</munderover>' : '</msubsup>');
    }
    return '';
  }

  const X = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  function omml(n) {
    const run = (v, plain) => '<m:r>' + (plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : '') + '<m:t xml:space="preserve">' + X(v) + '</m:t></m:r>';
    const e = (x) => '<m:e>' + omml(x) + '</m:e>';
    switch (n.t) {
      case 'row': return n.c.map(omml).join('');
      case 'mi': return run(n.v);
      case 'fn': return run(n.v, true);
      case 'mn': case 'mo': return run(n.v);
      case 'text': return run(n.v, true);
      case 'frac': return '<m:f><m:num>' + omml(n.n) + '</m:num><m:den>' + omml(n.d) + '</m:den></m:f>';
      case 'sqrt': return '<m:rad>' + (n.idx ? '<m:deg>' + omml(n.idx) + '</m:deg>' : '<m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>') + e(n.c) + '</m:rad>';
      case 'sup': return n.b.big ? '<m:nary><m:naryPr><m:chr m:val="' + X(n.b.v) + '"/><m:subHide m:val="1"/></m:naryPr><m:sub/><m:sup>' + omml(n.s) + '</m:sup><m:e/></m:nary>' : '<m:sSup>' + e(n.b) + '<m:sup>' + omml(n.s) + '</m:sup></m:sSup>';
      case 'sub': return n.b.big ? '<m:nary><m:naryPr><m:chr m:val="' + X(n.b.v) + '"/><m:supHide m:val="1"/></m:naryPr><m:sub>' + omml(n.s) + '</m:sub><m:sup/><m:e/></m:nary>' : '<m:sSub>' + e(n.b) + '<m:sub>' + omml(n.s) + '</m:sub></m:sSub>';
      case 'subsup': return n.b.big ? '<m:nary><m:naryPr><m:chr m:val="' + X(n.b.v) + '"/></m:naryPr><m:sub>' + omml(n.sub) + '</m:sub><m:sup>' + omml(n.sup) + '</m:sup><m:e/></m:nary>' : '<m:sSubSup>' + e(n.b) + '<m:sub>' + omml(n.sub) + '</m:sub><m:sup>' + omml(n.sup) + '</m:sup></m:sSubSup>';
    }
    return '';
  }

  const Equation = {
    toMathML(tex, block) { return '<math xmlns="http://www.w3.org/1998/Math/MathML"' + (block ? ' display="block"' : '') + '>' + mml(parse(tex)) + '</math>'; },
    toOMML(tex) { return '<m:oMath>' + omml(parse(tex)) + '</m:oMath>'; },
    html(tex) { return '<span class="eq" contenteditable="false" data-tex="' + esc(tex) + '">' + Equation.toMathML(tex) + '</span>'; },
    samples: [['Fraction', '\\frac{a+b}{c}'], ['Quadratic formula', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'], ['Pythagoras', 'a^2 + b^2 = c^2'], ['Sum', '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}'], ['Integral', '\\int_0^1 x^2 dx = \\frac{1}{3}'], ['Area of a circle', 'A = \\pi r^2'], ['Square root', '\\sqrt[3]{x}'], ['Energy', 'E = mc^2']]
  };

  window.CW = window.CW || {};
  CW.Equation = Equation;
})();
