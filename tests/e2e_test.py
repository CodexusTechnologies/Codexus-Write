"""End to end tests for every Codexus Write command.

Run:  npm run serve   (in another terminal)
      python3 tests/e2e_test.py
Requires: pip install playwright python-docx && playwright install chromium
"""
import asyncio
import base64
import io
import json
import os
import sys
import traceback
from playwright.async_api import async_playwright

URL = os.environ.get('CW_URL', 'http://localhost:5173/index.html')
CHROME = os.environ.get('CHROME_PATH')
OUT = os.environ.get('CW_TEST_OUT', '/tmp/cw-test-out')
results = []

HELPERS = r"""
window.T = {
  set(html) { const d = CW.App.newDoc(); d.html = html; CW.App.applyDoc(d); CW.Editor.el().focus(); },
  sel(q, a, b) {
    const el = typeof q === 'string' ? document.querySelector('#editor ' + q) : q;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    const r = document.createRange();
    if (a == null) { r.selectNodeContents(el); }
    else { const pos = (off) => { let n = 0; for (const t of nodes) { if (n + t.length >= off) return [t, off - n]; n += t.length; } const l = nodes[nodes.length-1]; return [l, l.length]; };
      const [s1, o1] = pos(a), [s2, o2] = pos(b); r.setStart(s1, o1); r.setEnd(s2, o2); }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); CW.Editor.saveSelection();
  },
  caret(q, atEnd) { const el = document.querySelector('#editor ' + q); const r = document.createRange(); r.selectNodeContents(el); r.collapse(!atEnd); const s = getSelection(); s.removeAllRanges(); s.addRange(r); CW.Editor.saveSelection(); },
  html() { return CW.Editor.el().innerHTML; },
  run(c, a) { CW.run(c, a, document.querySelector('[data-cmd="' + c + '"]') || document.body); CW.UI.closePopover(); },
  menuPick(c, label) { CW.run(c, null, document.querySelector('[data-cmd="' + c + '"]') || document.body);
    const b = [...document.querySelectorAll('#popover .menu-item')].find(x => x.textContent.trim().startsWith(label)); if (!b) return false; b.click(); return true; }
};
"""


async def check(name, coro):
    try:
        r = await coro
        ok = r is True or (isinstance(r, tuple) and r[0])
        detail = '' if r is True else (r[1] if isinstance(r, tuple) else str(r))
        results.append((name, bool(ok), detail))
    except Exception as e:
        results.append((name, False, 'EXCEPTION ' + str(e).split('\n')[0][:300]))


async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await (p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch())
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        await ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
        pg = await ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL)
        await pg.wait_for_selector('#app:not([hidden])')
        await pg.evaluate(HELPERS)
        ev = pg.evaluate

        async def fmt(cmd, test):
            await ev("T.set('<p>Hello brave new world</p>')")
            await ev("T.sel('p', 6, 11)")
            await ev(f"T.run('{cmd}')")
            h = await ev("T.html()")
            return (await ev(test, h), h)

        # ---------- Character formatting ----------
        for cmd, js in [
            ('bold', "h => /font-weight: ?(bold|700)|<b>|<strong>/.test(h)"),
            ('italic', "h => /font-style: ?italic|<i>|<em>/.test(h)"),
            ('underline', "h => /underline|<u>/.test(h)"),
            ('strike', "h => /line-through|<s>|<strike>/.test(h)"),
            ('sub', "h => /<sub>|vertical-align: ?sub/.test(h)"),
            ('sup', "h => /<sup>|vertical-align: ?super/.test(h)"),
        ]:
            await check('format ' + cmd, fmt(cmd, js))

        async def toggle_off():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11); T.run('bold'); T.sel('p', 6, 11); T.run('bold')")
            h = await ev("T.html()")
            return ('bold' not in h and '<b>' not in h, h)
        await check('bold toggles off', toggle_off())

        async def font_name():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11); CW.Editor.fontName('Georgia')")
            h = await ev("T.html()"); return ('Georgia' in h, h)
        await check('font family', font_name())

        async def font_size():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11); CW.Editor.fontSize(24)")
            h = await ev("T.html()"); return ('24pt' in h and '<font' not in h, h)
        await check('font size', font_size())

        async def grow():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11); T.run('growFont')")
            h = await ev("T.html()"); return ('12pt' in h, h)
        await check('grow font', grow())

        async def shrink():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11); T.run('shrinkFont')")
            h = await ev("T.html()"); return ('10.5pt' in h, h)
        await check('shrink font', shrink())

        async def color():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11); CW.Editor.foreColor('#d93025')")
            h = await ev("T.html()"); return ('217, 48, 37' in h or 'd93025' in h.lower(), h)
        await check('font colour', color())

        async def hilite():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11); CW.Editor.highlight('#fff59d')")
            h = await ev("T.html()"); return ('background-color' in h, h)
        await check('highlight', hilite())

        async def color_picker_ui():
            await ev("T.set('<p>Hello brave world</p>'); T.sel('p', 6, 11)")
            await pg.click('#fontColorBtn')
            await pg.click('#popover [data-c="#2f55d4"]')
            h = await ev("T.html()"); return ('47, 85, 212' in h, h)
        await check('font colour picker (click)', color_picker_ui())

        async def clear():
            await ev("T.set('<p><b>Hello</b> <span style=\"color: red\">brave</span> world</p>'); T.sel('p'); T.run('clearFormat')")
            h = await ev("T.html()"); return ('<b>' not in h and 'red' not in h, h)
        await check('clear formatting', clear())

        for mode, label, expect in [('upper', 'UPPERCASE', 'BRAVE NEW'), ('lower', 'lowercase', 'brave new'), ('title', 'Capitalise', 'Brave New'), ('sentence', 'Sentence', 'Brave new')]:
            async def case(mode=mode, label=label, expect=expect):
                await ev("T.set('<p>Hello bRAVE nEW world</p>'); T.sel('p', 6, 15)")
                ok = await ev(f"T.menuPick('changeCase', '{label}')")
                h = await ev("T.html()"); return (ok and expect in h, h)
            await check('change case ' + mode, case())

        async def painter():
            await ev("T.set('<p><b>Bold</b> plain text</p>'); T.sel('b', 1, 2); T.run('painter')")
            await ev("T.sel('p', 5, 10)")
            await pg.dispatch_event('#editor', 'mouseup')
            h = await ev("T.html()"); return (h.count('bold') + h.count('<b>') >= 2, h)
        await check('format painter', painter())

        # ---------- Paragraph ----------
        for st, js in [('h1', "h => h.includes('<h1')"), ('h2', "h => h.includes('<h2')"), ('h3', "h => h.includes('<h3')"),
                       ('title', "h => h.includes('class=\"title\"')"), ('subtitle', "h => h.includes('subtitle')"),
                       ('quote', "h => h.includes('<blockquote')"), ('code', "h => h.includes('<pre')"), ('normal', "h => h.startsWith('<p')")]:
            async def style(st=st, js=js):
                await ev("T.set('<h2>Some heading text</h2>'); T.caret('h2')")
                await ev(f"T.run('style', '{st}')")
                h = await ev("T.html()"); return (await ev(js, h), h)
            await check('style ' + st, style())

        async def title_to_h1():
            await ev("T.set('<p class=\"title\">Big</p>'); T.caret('p'); T.run('style','h1')")
            h = await ev("T.html()"); return ('title' not in h and '<h1' in h, h)
        await check('style title to heading clears class', title_to_h1())

        for al, css in [('alignCenter', 'center'), ('alignRight', 'right'), ('alignJustify', 'justify'), ('alignLeft', 'left')]:
            async def align(al=al, css=css):
                await ev("T.set('<p style=\"text-align: center\">Line one</p>'); T.caret('p')")
                await ev(f"T.run('{al}')")
                h = await ev("T.html()")
                return ((css in h) if css != 'left' else ('center' not in h), h)
            await check('align ' + css, align())

        async def bullets():
            await ev("T.set('<p>One</p><p>Two</p>'); T.sel('p'); T.run('bullets')")
            h = await ev("T.html()"); return ('<ul' in h and '<li' in h, h)
        await check('bulleted list', bullets())

        async def numbers():
            await ev("T.set('<p>One</p>'); T.caret('p'); T.run('numbers')")
            h = await ev("T.html()"); return ('<ol' in h, h)
        await check('numbered list', numbers())

        async def checklist():
            await ev("T.set('<p>Task</p>'); T.caret('p'); T.run('checklist')")
            h = await ev("T.html()"); return ('checklist' in h, h)
        await check('checklist', checklist())

        async def checklist_tick():
            await ev("T.set('<ul class=\"checklist\"><li>Task</li></ul>')")
            box = await pg.locator('#editor li').bounding_box()
            await pg.mouse.click(box['x'] + 6, box['y'] + box['height'] / 2)
            h = await ev("T.html()"); return ('done' in h, h)
        await check('checklist tick by click', checklist_tick())

        async def checklist_off():
            await ev("T.set('<ul class=\"checklist\"><li>Task</li></ul>'); T.caret('li'); T.run('checklist')")
            h = await ev("T.html()"); return ('<li' not in h, h)
        await check('checklist toggles off', checklist_off())

        async def bullets_to_numbers():
            await ev("T.set('<ul><li>A</li></ul>'); T.caret('li'); T.run('numbers')")
            h = await ev("T.html()"); return ('<ol' in h and '<ul' not in h, h)
        await check('bullets to numbers', bullets_to_numbers())

        async def indent_p():
            await ev("T.set('<p>Para</p>'); T.caret('p'); T.run('indent')")
            h = await ev("T.html()"); return ('margin-left: 36px' in h, h)
        await check('indent paragraph', indent_p())

        async def outdent_p():
            await ev("T.set('<p style=\"margin-left: 36px\">Para</p>'); T.caret('p'); T.run('outdent')")
            h = await ev("T.html()"); return ('margin-left' not in h, h)
        await check('outdent paragraph', outdent_p())

        async def indent_li():
            await ev("T.set('<ul><li>A</li><li>B</li></ul>'); T.caret('li:nth-child(2)'); T.run('indent')")
            h = await ev("T.html()"); return (h.count('<ul') == 2, h)
        await check('indent list item', indent_li())

        async def spacing():
            await ev("T.set('<p>Para</p>'); T.caret('p')")
            ok = await ev("T.menuPick('spacing', '2.0')")
            h = await ev("T.html()"); return (ok and 'line-height: 2' in h, h)
        await check('line spacing', spacing())

        async def para_spacing():
            await ev("T.set('<p>Para</p>'); T.caret('p')")
            ok = await ev("T.menuPick('spacing', 'Large')")
            h = await ev("T.html()"); return (ok and 'margin-bottom: 1.4em' in h, h)
        await check('paragraph spacing', para_spacing())

        # ---------- Insert ----------
        async def table():
            await ev("T.set('<p>Before</p>'); T.caret('p', true)")
            await pg.click('.rtab[data-tab=insert]')
            await pg.click('[data-cmd=table]')
            await pg.click('#popover .grid-picker span[data-r="3"][data-c="4"]')
            h = await ev("T.html()"); n = await ev("document.querySelector('#editor table').rows.length + 'x' + document.querySelector('#editor table').rows[0].cells.length")
            return (n == '3x4', n)
        await check('insert table 3x4 (click)', table())

        tbl = '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>'
        for op, js in [('tRowAbove', "() => document.querySelectorAll('#editor tr').length === 3"),
                       ('tRowBelow', "() => document.querySelectorAll('#editor tr').length === 3"),
                       ('tColLeft', "() => document.querySelector('#editor table').rows[0].cells.length === 3 && document.querySelector('#editor table').rows[1].cells[0].textContent === ''"),
                       ('tColRight', "() => document.querySelector('#editor table').rows[1].cells.length === 3 && document.querySelector('#editor table').rows[1].cells[1].textContent === ''"),
                       ('tDelRow', "() => document.querySelectorAll('#editor tr').length === 1"),
                       ('tDelCol', "() => document.querySelector('#editor table').rows[0].cells.length === 1"),
                       ('tDelTable', "() => !document.querySelector('#editor table')"),
                       ('tStriped', "() => document.querySelector('#editor table').classList.contains('striped')"),
                       ('tHeader', "() => !document.querySelector('#editor th')")]:
            async def top(op=op, js=js):
                await ev(f"T.set('{tbl}'); T.caret('td'); T.run('{op}')")
                return (await ev(js), await ev("T.html()"))
            await check('table ' + op, top())

        async def table_tab():
            await ev(f"T.set('{tbl}')")
            await pg.click('#editor td')
            await pg.wait_for_timeout(200)
            return (await ev("!!document.querySelector('.rtab[data-tab=table]')"), 'contextual tab missing')
        await check('table design tab appears', table_tab())

        async def tab_in_table():
            await ev(f"T.set('{tbl}')")
            await pg.click('#editor tbody td:last-child')
            await pg.keyboard.press('End')
            await pg.keyboard.press('Tab')
            return (await ev("document.querySelectorAll('#editor tr').length === 3"), await ev("T.html()"))
        await check('tab at table end adds row', tab_in_table())

        async def image():
            await ev("T.set('<p>Pic</p>'); T.caret('p', true)")
            png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
            open(os.path.join(OUT, 'dot.png'), 'wb').write(png)
            await pg.click('.rtab[data-tab=insert]')
            async with pg.expect_file_chooser() as fc:
                await pg.click('[data-cmd=image]')
            await (await fc.value).set_files(os.path.join(OUT, 'dot.png'))
            await pg.wait_for_timeout(400)
            h = await ev("T.html()"); return ('<img' in h and 'data:image/png' in h, h[:200])
        await check('insert picture (file chooser)', image())

        async def image_resize():
            await ev("T.set('<p><img src=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==\" style=\"width:50px\"></p>')")
            await pg.click('#editor img')
            await pg.click('#popover .menu-item:has-text("Medium")')
            h = await ev("T.html()"); return ('50%' in h, h[-120:])
        await check('picture resize menu', image_resize())

        async def link():
            await ev("T.set('<p>Visit our site</p>'); T.sel('p', 10, 14); T.run('link')")
            await pg.fill('#pf0', 'example.com')
            await pg.click('.modal .btn.primary')
            h = await ev("T.html()"); return ('href="https://example.com"' in h and '>site</a>' in h, h)
        await check('insert link on selection', link())

        async def link_empty():
            await ev("T.set('<p>Go </p>'); T.caret('p', true); T.run('link')")
            await pg.fill('#pf0', 'https://codexus.dev')
            await pg.fill('#pf1', 'Codexus')
            await pg.click('.modal .btn.primary')
            h = await ev("T.html()"); return ('>Codexus</a>' in h, h)
        await check('insert link at caret', link_empty())

        async def unlink():
            await ev("T.set('<p>A <a href=\"https://x.com\">link</a></p>'); T.sel('a'); T.run('unlink')")
            h = await ev("T.html()"); return ('<a' not in h, h)
        await check('remove link', unlink())

        for cmd, js in [('hr', "h => h.includes('<hr')"), ('pageBreak', "h => h.includes('page-break')"),
                        ('callout', "h => h.includes('callout')"), ('textbox', "h => h.includes('textbox')"),
                        ('codeBlock', "h => h.includes('<pre')"), ('quote', "h => h.includes('<blockquote')")]:
            async def ins(cmd=cmd, js=js):
                await ev("T.set('<p>Text</p>'); T.caret('p', true)")
                await ev(f"T.run('{cmd}')")
                h = await ev("T.html()"); return (await ev(js, h), h)
            await check('insert ' + cmd, ins())

        async def block_mid():
            await ev("T.set('<p>Alpha Beta</p>'); T.sel('p', 5, 5); T.run('callout')")
            h = await ev("T.html()"); return (h.startswith('<p>Alpha Beta</p><div class=\"callout\">'), h)
        await check('block insert keeps paragraph intact', block_mid())

        async def undo_cmd():
            await ev("T.set('<p>Alpha</p>'); T.caret('p', true); T.run('hr'); T.run('undo')")
            h = await ev("T.html()"); await ev("T.run('redo')"); h2 = await ev("T.html()")
            return ('<hr' not in h and '<hr' in h2, [h, h2])
        await check('undo and redo of a command', undo_cmd())

        async def symbol():
            await ev("T.set('<p>Price </p>'); T.caret('p', true)")
            await pg.click('.rtab[data-tab=insert]')
            await pg.click('[data-cmd=symbol]')
            await pg.click('#popover [data-s="€"]')
            h = await ev("T.html()"); return ('€' in h, h)
        await check('insert symbol (click)', symbol())

        async def date():
            await ev("T.set('<p>Date: </p>'); T.caret('p', true)")
            ok = await ev("(() => { CW.run('date', null, document.body); const b = document.querySelector('#popover .menu-item'); b.click(); return true })()")
            h = await ev("document.querySelector('#editor p').textContent"); return (len(h) > 8, h)
        await check('insert date', date())

        async def toc():
            await ev("T.set('<h1>One</h1><p>x</p><h2>Two</h2><h3>Three</h3>'); T.caret('h1'); T.run('toc')")
            n = await ev("document.querySelectorAll('#editor .toc a').length"); return (n == 3, n)
        await check('table of contents', toc())

        async def toc_update():
            await ev("T.set('<div class=\"toc\" contenteditable=\"false\"></div><h1>One</h1><h1>Two</h1>'); T.caret('h1'); T.run('toc')")
            n = await ev("[document.querySelectorAll('#editor .toc').length, document.querySelectorAll('#editor .toc a').length]"); return (n == [1, 2], n)
        await check('table of contents update', toc_update())

        async def signature():
            await ev("T.set('<p>Sign</p>'); T.caret('p', true); T.run('signature')")
            await pg.fill('#pf0', 'Jane Doe'); await pg.click('.modal .btn.primary')
            h = await ev("T.html()"); return ('signature' in h and 'Jane Doe' in h, h)
        await check('signature line', signature())

        async def header_footer():
            await ev("T.set('<p>x</p>'); T.run('headerFooter')")
            await pg.fill('#pf0', 'Head'); await pg.fill('#pf1', 'Foot'); await pg.click('.modal .btn.primary')
            r = await ev("[document.getElementById('pageHeader').textContent, document.getElementById('pageFooter').textContent]")
            return (r == ['Head', 'Foot'], r)
        await check('header and footer', header_footer())

        # ---------- Layout ----------
        for cmd, label, js in [('pageSize', 'Letter', "document.getElementById('page').dataset.size === 'Letter'"),
                               ('orientation', 'Landscape', "document.getElementById('page').dataset.orient === 'landscape'"),
                               ('margins', 'Narrow', "document.getElementById('page').dataset.margins === 'narrow'"),
                               ('columns', 'Two', "document.getElementById('page').classList.contains('cols-2')"),
                               ('pageColor', 'Cream', "document.getElementById('page').style.background.includes('251')"),
                               ('watermark', 'DRAFT', "document.getElementById('watermark').textContent === 'DRAFT'")]:
            async def lay(cmd=cmd, label=label, js=js):
                await ev("T.set('<p>x</p>')")
                ok = await ev(f"T.menuPick('{cmd}', '{label}')")
                return (ok and await ev(js), label)
            await check('layout ' + cmd, lay())

        async def landscape_width():
            await ev("T.set('<p>x</p>'); T.menuPick('orientation', 'Landscape')")
            w = await ev("document.getElementById('page').offsetWidth"); return (w > 1000, w)
        await check('landscape page is wide', landscape_width())

        # ---------- Review ----------
        async def comment():
            await ev("T.set('<p>Please review this sentence.</p>'); T.sel('p', 7, 13); T.run('comment')")
            await pg.fill('#pf0', 'Looks good'); await pg.click('.modal .btn.primary')
            r = await ev("[document.querySelectorAll('#editor mark.cmt').length, CW.App.doc.comments.length, document.querySelectorAll('.comment-card').length]")
            return (r == [1, 1, 1], r)
        await check('add comment', comment())

        async def resolve():
            await pg.click('.comment-card [data-resolve]')
            r = await ev("[document.querySelectorAll('#editor mark.cmt').length, CW.App.doc.comments.length]")
            return (r == [0, 0], r)
        await check('resolve comment', resolve())

        async def find():
            await ev("T.set('<p>cat Cat cat dog</p>')")
            await pg.keyboard.press('Control+f')
            await pg.fill('#findQ', 'cat')
            c = await ev("document.getElementById('findCount').textContent"); return (c == '1 of 3', c)
        await check('find all matches', find())

        async def find_case():
            await pg.check('#findCase')
            c = await ev("document.getElementById('findCount').textContent"); return (c == '1 of 2', c)
        await check('find match case', find_case())

        async def replace_all():
            await pg.uncheck('#findCase')
            await pg.keyboard.press('Control+h')
            await pg.fill('#replQ', 'bird')
            await pg.click('#replAll')
            t = await ev("document.querySelector('#editor p').textContent"); return (t == 'bird bird bird dog', t)
        await check('replace all', replace_all())

        async def replace_one():
            await ev("T.set('<p>a x a</p>')")
            await pg.fill('#findQ', 'a'); await pg.dispatch_event('#findQ', 'input')
            await pg.fill('#replQ', 'b'); await pg.click('#replOne')
            t = await ev("document.querySelector('#editor p').textContent"); return (t == 'b x a', t)
        await check('replace one', replace_one())

        async def find_whole():
            await pg.fill('#findQ', 'art'); await ev("T.set('<p>art start art</p>')"); await pg.check('#findWord'); await pg.dispatch_event('#findQ', 'input')
            c = await ev("document.getElementById('findCount').textContent"); await pg.click('#findClose')
            return (c == '1 of 2', c)
        await check('find whole words', find_whole())

        async def find_clean():
            h = await ev("T.html()"); return ('find-hit' not in h, h)
        await check('find highlights removed on close', find_clean())

        async def stats():
            await ev("T.set('<h1>Title here</h1><p>One two three. Four five!</p>')")
            s = await ev("CW.Editor.stats()"); return (s['words'] == 7 and s['sentences'] == 2 and s['paras'] == 2, s)
        await check('word count numbers', stats())

        async def wc_dialog():
            await ev("T.run('wordCount')")
            ok = await ev("!!document.querySelector('.modal .stat-grid')"); await pg.keyboard.press('Escape'); return (ok, 'no dialog')
        await check('word count dialog', wc_dialog())

        async def spell():
            await ev("T.set('<p>Keep <b>me</b></p>')")
            before = await ev("CW.Editor.el().spellcheck"); await ev("T.run('spellcheck')")
            after = await ev("CW.Editor.el().spellcheck"); h = await ev("T.html()"); await ev("T.run('spellcheck')")
            return (before != after and '<b>me</b>' in h, h)
        await check('spelling toggle keeps content', spell())

        # ---------- View ----------
        async def zoom():
            await ev("T.run('zoomReset'); T.run('zoomIn'); T.run('zoomIn')")
            z = await ev("document.getElementById('zoomLabel').textContent"); await ev("T.run('zoomReset')"); return (z == '120%', z)
        await check('zoom', zoom())

        async def zoom_slider():
            await pg.fill('#zoom', '150')
            await pg.dispatch_event('#zoom', 'input')
            z = await ev("document.getElementById('zoomLabel').textContent"); await ev("T.run('zoomReset')"); return (z == '150%', z)
        await check('zoom slider', zoom_slider())

        async def dark():
            await ev("T.run('darkMode')"); t = await ev("document.documentElement.dataset.theme"); await ev("T.run('darkMode')")
            t2 = await ev("document.documentElement.dataset.theme"); return (t == 'dark' and t2 == 'light', [t, t2])
        await check('dark mode toggle', dark())

        async def focus():
            await ev("T.run('focus')"); a = await ev("document.body.classList.contains('focus-mode')")
            await pg.keyboard.press('Escape'); b2 = await ev("document.body.classList.contains('focus-mode')"); return (a and not b2, [a, b2])
        await check('focus mode and Esc', focus())

        async def views():
            await ev("T.run('readMode')"); r = await ev("CW.Editor.el().getAttribute('contenteditable')")
            await ev("T.run('webLayout')"); w = await ev("document.body.classList.contains('web-layout') && CW.Editor.el().isContentEditable")
            await ev("T.run('printLayout')"); p2 = await ev("!document.body.classList.contains('web-layout')")
            return (r == 'false' and w and p2, [r, w, p2])
        await check('read, web and print layouts', views())

        async def nav():
            await ev("T.set('<h1>Alpha</h1><h2>Beta</h2>'); document.getElementById('navPane').hidden = false; CW.UI.renderOutline()")
            n = await ev("document.querySelectorAll('.outline-item').length"); return (n == 2, n)
        await check('navigation outline', nav())

        async def palette():
            await ev("T.set('<p>x</p>')")
            await pg.keyboard.press('Control+Shift+P')
            await pg.keyboard.type('dark mode')
            await pg.keyboard.press('Enter')
            t = await ev("document.documentElement.dataset.theme"); await ev("CW.App.setTheme('light')"); return (t == 'dark', t)
        await check('command search runs command', palette())

        async def shortcuts_dialog():
            await ev("T.run('shortcuts')"); n = await ev("document.querySelectorAll('.kbd-table tr').length"); await pg.keyboard.press('Escape'); return (n > 20, n)
        await check('shortcuts dialog', shortcuts_dialog())

        # ---------- Keyboard shortcuts ----------
        async def keys():
            await ev("T.set('<p>Hello brave world</p>')")
            await ev("T.sel('p', 6, 11)"); await pg.keyboard.press('Control+b')
            await ev("T.sel('p', 6, 11)"); await pg.keyboard.press('Control+i')
            await ev("T.caret('p')"); await pg.keyboard.press('Control+e')
            await ev("T.caret('p')"); await pg.keyboard.press('Control+Alt+Digit2')
            h = await ev("T.html()")
            return (('bold' in h or '<b>' in h) and ('italic' in h or '<i>' in h) and 'center' in h and '<h2' in h, h)
        await check('keyboard shortcuts B I E Alt+2', keys())

        async def key_list():
            await ev("T.set('<p>Item</p>'); T.caret('p')"); await pg.keyboard.press('Control+Shift+Digit8')
            h = await ev("T.html()"); return ('<ul' in h, h)
        await check('Ctrl+Shift+8 bullets', key_list())

        async def key_break():
            await ev("T.set('<p>Item</p>'); T.caret('p', true)"); await pg.keyboard.press('Control+Enter')
            h = await ev("T.html()"); return ('page-break' in h, h)
        await check('Ctrl+Enter page break', key_break())

        async def undo_redo():
            await ev("T.set('<p>Hello</p>'); T.caret('p', true)")
            await pg.keyboard.type(' world')
            await ev("T.run('undo')"); a = await ev("document.querySelector('#editor p').textContent")
            await ev("T.run('redo')"); b2 = await ev("document.querySelector('#editor p').textContent")
            return (a == 'Hello' and b2 == 'Hello world', [a, b2])
        await check('undo and redo', undo_redo())

        async def typing():
            await ev("T.set('<p><br></p>'); T.caret('p')")
            await pg.keyboard.type('Typed text')
            await pg.keyboard.press('Enter'); await pg.keyboard.type('Second')
            h = await ev("T.html()"); return ('Typed text' in h and 'Second' in h, h)
        await check('typing and Enter', typing())

        # ---------- Paste ----------
        async def paste_html():
            await ev("T.set('<p>X</p>'); T.caret('p', true)")
            await ev("""(() => { const dt = new DataTransfer(); dt.setData('text/html', '<b>Safe</b><script>window.HACK=1<\\/script><img src=x onerror="window.HACK=2">');
                      CW.Editor.el().dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()""")
            await pg.wait_for_timeout(200)
            h = await ev("T.html()"); hack = await ev("window.HACK || 0")
            return ('Safe' in h and '<script' not in h and 'onerror' not in h and hack == 0, h)
        await check('paste is sanitised', paste_html())

        # ---------- Files and persistence ----------
        async def export(fmt):
            b64 = await ev("async f => CW.Platform.blobToBase64(await CW.App.buildBlob(f))", fmt)
            return base64.b64decode(b64)

        rich = ('<p class="title">Report</p><h1>Section</h1><p>Some <b>bold</b>, <i>italic</i>, <u>underline</u> and a <a href="https://example.com">link</a>.</p>'
                '<ul><li>One</li><li>Two<ul><li>Nested</li></ul></li></ul><ol><li>First</li></ol><ul class="checklist"><li class="done">Done</li></ul>'
                '<table><thead><tr><th>H1</th><th>H2</th></tr></thead><tbody><tr><td>a</td><td>b</td></tr></tbody></table>'
                '<blockquote>Quote</blockquote><pre><code>code()</code></pre><div class="callout"><p>Note</p></div><div class="page-break" contenteditable="false"></div><p style="text-align: center">Centered</p>')

        async def docx_valid():
            await ev(f"T.set({json.dumps(rich)})")
            data = await export('docx')
            open(os.path.join(OUT, 'rich.docx'), 'wb').write(data)
            import docx
            d = docx.Document(io.BytesIO(data))
            styles = [p.style.name for p in d.paragraphs]
            ok = 'Title' in styles and 'Heading 1' in styles and len(d.tables) == 1 and 'Quote' in styles
            return (ok, styles)
        await check('DOCX export opens and keeps styles', docx_valid())

        async def docx_roundtrip():
            data = await export('docx')
            html = await ev("async b64 => { const r = await fetch('data:application/octet-stream;base64,' + b64); return CW.Docx.importDocx(await r.blob()); }", base64.b64encode(data).decode())
            ok = all(x in html for x in ['<h1>', '<strong>bold</strong>', '<em>italic</em>', '<table>', 'https://example.com', '<ol>'])
            return (ok, html[:500])
        await check('DOCX round trip', docx_roundtrip())

        async def md_roundtrip():
            md = (await export('md')).decode()
            html = await ev("m => CW.Convert.fromMarkdown(m)", md)
            ok = '# Section' in md and '**bold**' in md and '| H1 | H2 |' in md and '- [x] Done' in md and '<table>' in html and '<h1>' in html
            return (ok, md)
        await check('Markdown export and import', md_roundtrip())

        async def html_export():
            h = (await export('html')).decode()
            return ('<h1>Section</h1>' in h and '<style>' in h and '.doc' in h, h[:300])
        await check('HTML export is styled', html_export())

        async def txt_export():
            t = (await export('txt')).decode()
            return ('Section' in t and 'Some bold' in t and '<' not in t, t)
        await check('TXT export', txt_export())

        async def cxw_roundtrip():
            await ev("CW.App.doc.layout.watermark='SECRET'; CW.App.doc.comments=[{id:'c9',text:'hi',quote:'x',time:1}]")
            data = await export('cxw')
            await ev("T.set('<p>other</p>')")
            await ev("async b64 => { const r = await fetch('data:application/json;base64,' + b64); await CW.App.openFile({ name: 'x.cxw', blob: await r.blob() }); }", base64.b64encode(data).decode())
            r = await ev("[CW.App.doc.layout.watermark, CW.App.doc.comments.length, !!document.querySelector('#editor table')]")
            return (r == ['SECRET', 1, True], r)
        await check('Codexus .cxw round trip', cxw_roundtrip())

        async def open_types():
            out = []
            for name, content, js in [('a.txt', 'Line one\n\nLine two', "document.querySelectorAll('#editor p').length === 2"),
                                      ('a.md', '# Head\n\n- item', "!!document.querySelector('#editor h1') && !!document.querySelector('#editor li')"),
                                      ('a.html', '<html><body><h2>Web</h2><script>window.HACK=3</script></body></html>', "!!document.querySelector('#editor h2') && !window.HACK")]:
                await ev("async ([n, c]) => CW.App.openFile({ name: n, blob: new Blob([c]) })", [name, content])
                out.append((name, await ev(js), await ev("CW.App.doc.title")))
            return (all(o[1] for o in out), out)
        await check('open TXT, MD and HTML files', open_types())

        async def open_ui():
            open(os.path.join(OUT, 'note.md'), 'w').write('# From disk\n\nHello')
            async with pg.expect_file_chooser() as fc:
                await ev("T.run('open')")
            await (await fc.value).set_files(os.path.join(OUT, 'note.md'))
            await pg.wait_for_timeout(500)
            t = await ev("document.querySelector('#editor h1') && document.querySelector('#editor h1').textContent"); return (t == 'From disk', t)
        await check('File, Open (file chooser)', open_ui())

        async def download():
            await ev("T.set('<p>Download me</p>')")
            async with pg.expect_download() as dl:
                await ev("T.run('exportDocx')")
            d = await dl.value
            return (d.suggested_filename.endswith('.docx'), d.suggested_filename)
        await check('export downloads a file', download())

        async def persist():
            await ev("T.set('<p>Persist me 123</p>'); document.getElementById('docTitle').value = 'Persist test'")
            await ev("CW.Editor.changed()")
            await pg.wait_for_timeout(1200)
            await pg.reload(); await pg.wait_for_selector('#app:not([hidden])'); await pg.evaluate(HELPERS)
            r = await ev("[document.getElementById('docTitle').value, CW.Editor.el().textContent]")
            return (r == ['Persist test', 'Persist me 123'], r)
        await check('autosave survives reload', persist())

        async def library():
            await ev("CW.UI.openBackstage('recent')"); await pg.wait_for_timeout(300)
            n = await ev("document.querySelectorAll('.bs-row').length"); await ev("CW.UI.closeBackstage()"); return (n >= 2, n)
        await check('recent documents list', library())

        async def templates():
            out = []
            for i in range(9):
                await ev("CW.UI.openBackstage('new')")
                await pg.click(f'[data-t="{i}"]', force=True)
                out.append(await ev("[CW.App.doc.title, CW.Editor.el().textContent.length > 0]"))
            return (all(o[1] for o in out[1:]) and out[0][0] == 'Untitled document' and len(out) == 9, out)
        await check('all 9 templates open', templates())

        async def props():
            await ev("CW.UI.openBackstage('info')"); await pg.fill('#pAuthor', 'Jane'); await pg.dispatch_event('#pAuthor', 'change')
            a = await ev("CW.App.doc.author"); await ev("CW.UI.closeBackstage()"); return (a == 'Jane', a)
        await check('document properties', props())

        for sec in ['export', 'share', 'about']:
            async def bs(sec=sec):
                await ev(f"CW.UI.openBackstage('{sec}')"); n = await ev("document.getElementById('bsMain').textContent.length"); await ev("CW.UI.closeBackstage()"); return (n > 50, n)
            await check('backstage ' + sec, bs())

        async def ribbon_buttons():
            missing = await ev("""(() => { const bad = []; for (const t of ['home','insert','layout','review','view']) { CW.App.tab = t; CW.App.renderRibbon();
              document.querySelectorAll('#ribbon [data-cmd]').forEach(b => { if (!CW.Commands[b.dataset.cmd]) bad.push(b.dataset.cmd); }); } CW.App.tab='home'; CW.App.renderRibbon(); return bad; })()""")
            return (not missing, missing)
        await check('every ribbon button has a command', ribbon_buttons())

        async def print_rule():
            await ev("T.menuPick('pageSize','Letter'); T.menuPick('margins','Wide')")
            await ev("window.print = () => { window.PRINTED = 1 }; T.run('print')")
            r = await ev("[document.getElementById('pageRule') && document.getElementById('pageRule').textContent, window.PRINTED]")
            return (r[1] == 1 and 'Letter' in r[0] and '50.8mm' in r[0], r)
        await check('print uses page setup', print_rule())

        async def pdf_print():
            await pg.emulate_media(media='print')
            path = os.path.join(OUT, 'print.pdf')
            await pg.pdf(path=path, prefer_css_page_size=True)
            await pg.emulate_media(media='screen')
            return (os.path.getsize(path) > 2000, os.path.getsize(path))
        await check('PDF printing renders', pdf_print())

        # ---------- Advanced features ----------
        import zipfile
        from xml.dom import minidom

        def docx_parts(data):
            z = zipfile.ZipFile(io.BytesIO(data))
            bad = []
            for n in z.namelist():
                if n.endswith('.xml') or n.endswith('.rels'):
                    try: minidom.parseString(z.read(n))
                    except Exception as e: bad.append((n, str(e)))
            return z, bad

        async def track_insert():
            await ev("T.set('<p>Hello world</p>'); CW.App.doc.track = false; T.run('trackChanges'); T.caret('p', true)")
            await pg.keyboard.type(' again')
            h = await ev("T.html()"); return ('<ins class="tc"' in h and 'again' in h, h)
        await check('track changes records typing', track_insert())

        async def track_delete():
            await ev("T.caret('p')")
            await pg.keyboard.press('Delete'); await pg.keyboard.press('Delete')
            h = await ev("T.html()"); return ('<del class="tc"' in h and 'Hello' in await ev("CW.Editor.el().textContent"), h)
        await check('track changes keeps deleted text', track_delete())

        async def track_own_delete():
            await ev("T.caret('ins', true)")
            await pg.keyboard.press('Backspace')
            t = await ev("document.querySelector('#editor ins.tc') ? document.querySelector('#editor ins.tc').textContent : ''"); return (t == ' agai', t)
        await check('deleting your own tracked insertion removes it', track_own_delete())

        async def track_docx():
            data = await export('docx')
            z, bad = docx_parts(data)
            x = z.read('word/document.xml').decode()
            return ('<w:ins ' in x and '<w:del ' in x and '<w:delText' in x and not bad, bad or x[:200])
        await check('tracked changes exported to Word', track_docx())

        async def track_accept():
            n = await ev("CW.Track.acceptAll()")
            h = await ev("T.html()"); return (n >= 2 and 'tc' not in h and h.startswith('<p>llo world agai'), h)
        await check('accept all changes', track_accept())

        async def track_reject():
            await ev("T.set('<p>Keep this</p>'); CW.App.doc.track = true; T.caret('p', true)")
            await pg.keyboard.type(' extra')
            await ev("T.caret('p')"); await pg.keyboard.press('Delete')
            await ev("CW.Track.rejectAll(); CW.App.doc.track = false")
            t = await ev("CW.Editor.el().textContent"); return (t == 'Keep this', t)
        await check('reject all changes', track_reject())

        async def track_pane():
            await ev("T.set('<p>a</p>'); CW.App.doc.track = true; T.caret('p', true)"); await pg.keyboard.type('bc')
            await ev("T.run('changesPane')")
            n = await ev("document.querySelectorAll('#commentList .comment-card').length"); await ev("CW.App.doc.track = false"); return (n == 1, n)
        await check('reviewing pane lists changes', track_pane())

        async def footnotes():
            await ev("T.set('<p>First claim.</p><p>Second claim.</p>'); T.caret('p', true); T.run('footnote')")
            await pg.keyboard.type('Source one')
            await ev("T.caret('p:nth-of-type(2)', true); T.run('footnote')")
            await pg.keyboard.type('Source two')
            r = await ev("[[...document.querySelectorAll('#editor sup.fn-ref')].map(x=>x.textContent).join(','), [...document.querySelectorAll('#editor section.footnotes li')].map(x=>x.textContent).join('|')]")
            return (r == ['1,2', 'Source one|Source two'], r)
        await check('footnotes insert and number', footnotes())

        async def footnote_docx():
            data = await export('docx'); z, bad = docx_parts(data)
            names = z.namelist(); fx = z.read('word/footnotes.xml').decode() if 'word/footnotes.xml' in names else ''
            ok = 'Source one' in fx and 'Source two' in fx and 'footnoteReference' in z.read('word/document.xml').decode() and not bad
            open(os.path.join(OUT, 'footnotes.docx'), 'wb').write(data)
            html = await ev("async b64 => { const r = await fetch('data:application/octet-stream;base64,' + b64); return CW.Docx.importDocx(await r.blob()); }", base64.b64encode(data).decode())
            return (ok and 'fn-ref' in html and 'Source two' in html, [bad, html[-300:]])
        await check('footnotes in Word export and import', footnote_docx())

        async def footnote_renumber():
            await ev("document.querySelector('#editor sup.fn-ref').remove(); CW.Editor.changed(); CW.Features.Footnotes.renumber()")
            r = await ev("[[...document.querySelectorAll('#editor sup.fn-ref')].map(x=>x.textContent).join(','), document.querySelectorAll('#editor section.footnotes li').length]")
            return (r == ['1', 1], r)
        await check('footnotes renumber after delete', footnote_renumber())

        async def footnote_md():
            md = (await export('md')).decode(); return ('[^1]' in md and '[^1]: Source two' in md, md)
        await check('footnotes in Markdown', footnote_md())

        async def page_numbers():
            await ev("T.set('<p>x</p>')")
            ok = await ev("T.menuPick('pageNumber', 'Bottom, Page X of Y')")
            await ev("window.print = () => {}; T.run('print')")
            rule = await ev("document.getElementById('pageRule').textContent")
            data = await export('docx'); z, bad = docx_parts(data)
            ftr = z.read('word/footer1.xml').decode() if 'word/footer1.xml' in z.namelist() else ''
            return (ok and 'counter(page)' in rule and 'counter(pages)' in rule and 'PAGE' in ftr and 'NUMPAGES' in ftr and not bad, [rule, ftr[:300], bad])
        await check('page numbers on screen, print and Word', page_numbers())

        async def header_tokens():
            await ev("T.run('headerFooter')")
            await pg.fill('#pf0', 'Report {title} page {page}'); await pg.click('.modal .btn.primary')
            n = await ev("document.querySelectorAll('#pageHeader .fld').length"); return (n == 2, n)
        await check('header fields from tokens', header_tokens())

        async def equation():
            await ev("T.set('<p>Formula: </p>'); T.caret('p', true); T.run('equation')")
            await pg.fill('#eqIn', 'E = mc^2 + \\frac{a}{b}')
            await pg.click('.modal .btn.primary')
            h = await ev("T.html()")
            data = await export('docx'); z, bad = docx_parts(data); x = z.read('word/document.xml').decode()
            md = (await export('md')).decode()
            return ('<math' in h and '<mfrac>' in h and '<m:oMath>' in x and '<m:f>' in x and '$E = mc^2' in md and not bad, [h[:200], bad])
        await check('equation insert, Word and Markdown', equation())

        async def equation_edit():
            await pg.click('#editor span.eq')
            await pg.fill('#eqIn', '\\sqrt{x}'); await pg.click('.modal .btn.primary')
            h = await ev("T.html()"); return ('<msqrt>' in h and 'mfrac' not in h, h[:200])
        await check('equation edit on click', equation_edit())

        async def chart():
            await ev("T.set('<p>x</p>'); T.caret('p', true); T.run('chart')")
            await pg.click('.modal .btn.primary')
            h = await ev("T.html()"); return ('data-chart' in h and 'data:image/png' in h, h[:120])
        await check('insert chart', chart())

        async def cover():
            await ev("T.set('<p>Body</p>'); document.getElementById('docTitle').value = 'My Report'")
            ok = await ev("T.menuPick('coverPage', 'Bold')")
            r = await ev("[CW.Editor.el().firstElementChild.className, CW.Editor.el().children[1].className]")
            return (ok and r == ['cover cover-bold', 'page-break'], r)
        await check('cover page', cover())

        async def bookmarks():
            await ev("T.set('<h1>Intro</h1><p>See section here.</p><p>Target text</p>'); T.sel('p:nth-of-type(2)', 0, 6); T.run('bookmark')")
            await pg.fill('#pf0', 'Target'); await pg.click('.modal .btn.primary')
            await ev("T.caret('p', true)")
            ok = await ev("T.menuPick('crossRef', 'Target')")
            data = await export('docx'); z, bad = docx_parts(data); x = z.read('word/document.xml').decode()
            return (ok and 'a class="xref"' in await ev("T.html()") or 'class="xref"' in await ev("T.html()"), [ 'bookmarkStart' in x, 'w:anchor' in x, bad])
        await check('bookmark and cross reference', bookmarks())

        async def bookmark_docx():
            data = await export('docx'); z, bad = docx_parts(data); x = z.read('word/document.xml').decode()
            return ('bookmarkStart' in x and 'w:anchor="bm_Target"' in x and not bad, x[x.find('bookmark')-50:x.find('bookmark')+200])
        await check('bookmarks and links in Word', bookmark_docx())

        async def themes():
            await ev("T.set('<h1>Head</h1>'); T.run('designTheme', 'elegant')")
            c = await ev("getComputedStyle(document.querySelector('#editor h1')).color")
            data = await export('docx'); z, bad = docx_parts(data); st = z.read('word/styles.xml').decode()
            await ev("T.run('designTheme', 'codexus')")
            return (c == 'rgb(122, 31, 61)' and '7A1F3D' in st and not bad, [c, bad])
        await check('design themes on page and in Word', themes())

        async def doc_font():
            await ev("T.set('<p>x</p>')"); ok = await ev("T.menuPick('docFont', 'Georgia')")
            f = await ev("getComputedStyle(document.querySelector('#editor p')).fontFamily"); await ev("T.menuPick('docFont', 'Theme font')")
            return (ok and 'Georgia' in f, f)
        await check('document font', doc_font())

        async def merge_cells():
            await ev("T.set('<table><tbody><tr><td>A</td><td>B</td><td>C</td></tr><tr><td>1</td><td>2</td><td>3</td></tr></tbody></table>'); T.sel('tr', 0, 2); T.run('tMerge')")
            r = await ev("[document.querySelector('#editor tr').cells.length, document.querySelector('#editor td').colSpan, document.querySelector('#editor td').textContent]")
            data = await export('docx'); z, bad = docx_parts(data); x = z.read('word/document.xml').decode()
            return (r == [2, 2, 'A B'] and 'gridSpan w:val="2"' in x and not bad, r)
        await check('merge cells (and Word gridSpan)', merge_cells())

        async def split_cell():
            await ev("T.caret('td'); T.run('tSplit')"); n = await ev("document.querySelector('#editor tr').cells.length"); return (n == 3, n)
        await check('split cell', split_cell())

        async def sort_table():
            await ev("T.set('<table><thead><tr><th>N</th></tr></thead><tbody><tr><td>10</td></tr><tr><td>2</td></tr><tr><td>33</td></tr></tbody></table>'); T.caret('tbody td'); T.run('tSortAsc')")
            r = await ev("[...document.querySelectorAll('#editor tbody td')].map(x=>x.textContent).join(',')"); return (r == '2,10,33', r)
        await check('sort table numerically', sort_table())

        async def shade():
            await ev("T.set('<table><tbody><tr><td>A</td></tr></tbody></table>'); T.caret('td'); CW.run('tShade', null, document.body)")
            await pg.click('#popover [data-c="#b3e5fc"]')
            h = await ev("T.html()"); return ('background-color' in h, h)
        await check('cell shading', shade())

        async def borders():
            await ev("T.set('<p>Boxed</p>'); T.caret('p')"); ok = await ev("T.menuPick('borders', 'Box')"); await ev("T.caret('p')"); ok2 = await ev("T.menuPick('borders', 'Yellow')")
            h = await ev("T.html()"); data = await export('docx'); z, bad = docx_parts(data); x = z.read('word/document.xml').decode()
            return (ok and ok2 and 'p-box' in h and '<w:pBdr>' in x and 'FFF8E1' in x and not bad, h)
        await check('paragraph borders and shading', borders())

        async def effects():
            await ev("T.set('<p>Hello world</p>'); T.sel('p', 0, 5); T.run('smallCaps')")
            h = await ev("T.html()"); data = await export('docx'); z, bad = docx_parts(data); x = z.read('word/document.xml').decode()
            return ('small-caps' in h and '<w:smallCaps/>' in x and not bad, h)
        await check('small caps text effect', effects())

        async def dropcap():
            await ev("T.set('<p>Once upon a time</p>'); T.caret('p'); T.run('dropCap')"); h = await ev("T.html()"); return ('dropcap' in h, h)
        await check('drop cap', dropcap())

        async def img_wrap():
            await ev("T.set('<p><img src=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==\" style=\"width:60px\">Text beside</p>')")
            await pg.click('#editor img'); await pg.click('#popover .menu-item:has-text("picture on the left")')
            h = await ev("T.html()"); return ('float: left' in h, h[-150:])
        await check('picture text wrapping', img_wrap())

        async def autocorrect():
            await ev("T.set('<p><br></p>'); T.caret('p')")
            await pg.keyboard.type('* first item')
            a = await ev("T.html()")
            await ev("T.set('<p><br></p>'); T.caret('p')")
            await pg.keyboard.type('this is teh best (c) deal. it works "well" ')
            b2 = await ev("CW.Editor.el().textContent")
            ok = '<ul' in a and 'first item' in a and 'This is the best © deal. It works “well”' in b2
            return (ok, [a, b2])
        await check('AutoCorrect and AutoFormat', autocorrect())

        async def autocorrect_heading():
            await ev("T.set('<p><br></p>'); T.caret('p')"); await pg.keyboard.type('## Section')
            h = await ev("T.html()"); return ('<h2' in h and 'Section' in h, h)
        await check('AutoFormat heading from ##', autocorrect_heading())

        async def checker():
            await ev("T.set('<p>This is is a test.  Done</p>'); T.run('checkDoc')")
            n = await ev("document.querySelectorAll('#commentList .comment-card').length")
            await pg.click('#commentList .comment-card:has-text(\"Repeated\") [data-f=\"1\"]')
            t = await ev("CW.Editor.el().textContent"); return (n >= 2 and t.startswith('This is a test.'), [n, t])
        await check('document checker finds and fixes issues', checker())

        async def readability():
            await ev("T.set('<p>The cat sat on the mat. It was happy.</p>'); T.run('wordCount')")
            t = await ev("document.querySelector('.modal').textContent"); await pg.keyboard.press('Escape'); return ('Readability' in t, t[:200])
        await check('readability score', readability())

        async def versions():
            await ev("T.set('<p>Version one</p>')"); await ev("T.run('save')"); await pg.wait_for_timeout(600)
            await ev("T.set2 = null; CW.Editor.el().innerHTML = '<p>Version two</p>'; CW.Editor.changed()")
            n = await ev("(async () => (await CW.Features.Versions.list()).length)()")
            await ev("(async () => CW.Features.Versions.restore(0))()"); await pg.wait_for_timeout(300)
            t = await ev("CW.Editor.el().textContent"); return (n >= 1 and t == 'Version one', [n, t])
        await check('version history save and restore', versions())

        async def encrypt():
            await ev("T.set('<p>Top secret plan</p>')")
            enc = await ev("(async () => CW.Features.Protect.encrypt(await (await CW.App.buildBlob('cxw')).text(), 'correct horse'))()")
            plain_leak = 'Top secret' in enc
            await ev("T.set('<p>other</p>')")
            pr = asyncio.ensure_future(pg.evaluate("e => CW.App.openFile({ name: 'locked.cxw', blob: new Blob([e]) })", enc))
            await pg.wait_for_selector('#pw1'); await pg.fill('#pw1', 'wrong'); await pg.click('.modal .btn.primary')
            await pr
            t1 = await ev("CW.Editor.el().textContent")
            pr = asyncio.ensure_future(pg.evaluate("e => CW.App.openFile({ name: 'locked.cxw', blob: new Blob([e]) })", enc))
            await pg.wait_for_selector('#pw1'); await pg.fill('#pw1', 'correct horse'); await pg.click('.modal .btn.primary')
            await pr
            t2 = await ev("CW.Editor.el().textContent")
            return (not plain_leak and t1 == 'other' and t2 == 'Top secret plan', [plain_leak, t1, t2])
        await check('password encryption (wrong and right password)', encrypt())

        async def final():
            await ev("T.set('<p>Final text</p>'); T.run('markFinal'); T.caret('p', true)")
            await pg.keyboard.type('zzz')
            t = await ev("CW.Editor.el().textContent"); bar = await ev("!!document.getElementById('infoBar')")
            await ev("T.run('markFinal')")
            return (t == 'Final text' and bar, [t, bar])
        await check('mark as final blocks editing', final())

        async def mailmerge():
            await ev("T.set('<p>Dear </p>'); T.run('mmRecipients')"); await pg.click('.modal .btn.primary')
            await ev("T.caret('p', true)"); ok = await ev("T.menuPick('mmField', 'Name')")
            await ev("T.run('mmPreview')"); pv = await ev("document.querySelector('#editor span.mf').textContent")
            await ev("T.run('mmFinish')")
            r = await ev("[CW.Editor.el().querySelectorAll('.page-break').length, /Dear\\s+Priya Shah/.test(CW.Editor.el().textContent), /Dear\\s+Mei Chen/.test(CW.Editor.el().textContent)]")
            return (ok and pv == 'Priya Shah' and r == [2, True, True], [pv, r])
        await check('mail merge', mailmerge())

        async def hyphen():
            await ev("T.set('<p>x</p>'); T.run('hyphenation')"); c = await ev("document.getElementById('page').classList.contains('hyphenate')"); await ev("T.run('hyphenation')"); return (c, c)
        await check('hyphenation toggle', hyphen())

        async def big_docx():
            await ev(f"T.set({json.dumps(rich)})")
            await ev("T.caret('p', true); T.run('footnote')"); await pg.keyboard.type('A note')
            await ev("T.caret('h1', true); CW.Editor.insertHTML(CW.Equation.html('\\\\sum_{i=1}^{n} i^2'))")
            data = await export('docx'); z, bad = docx_parts(data)
            path = os.path.join(OUT, 'everything.docx'); open(path, 'wb').write(data)
            import docx, subprocess, shutil
            docx.Document(path)
            if not shutil.which('soffice'):
                return (not bad, bad)
            r = subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', OUT, path], capture_output=True, timeout=120)
            pdf = os.path.join(OUT, 'everything.pdf')
            return (not bad and os.path.exists(pdf) and os.path.getsize(pdf) > 5000, [bad, r.stderr[-200:]])
        await check('full document opens in Word engines (python-docx, LibreOffice)', big_docx())

        async def ribbon_all():
            missing = await ev("""(() => { const bad = []; for (const t of ['home','insert','design','layout','references','mailings','review','view']) { CW.App.tab = t; CW.App.renderRibbon();
              document.querySelectorAll('#ribbon [data-cmd]').forEach(b => { if (!CW.Commands[b.dataset.cmd]) bad.push(b.dataset.cmd); }); } CW.App.tab='home'; CW.App.renderRibbon(); return bad; })()""")
            return (not missing, missing)
        await check('every ribbon button on every tab has a command', ribbon_all())

        # ---------- Mobile ----------
        mctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
        mp = await mctx.new_page()
        merr = []
        mp.on('pageerror', lambda e: merr.append(str(e)))
        await mp.goto(URL); await mp.wait_for_selector('#app:not([hidden])')

        async def mobile():
            r = await mp.evaluate("[document.body.classList.contains('web-layout'), document.getElementById('page').offsetWidth <= 390, document.documentElement.scrollWidth <= 390]")
            return (all(r), r)
        await check('mobile layout fits phone', mobile())

        async def mobile_tap():
            await mp.tap('#editor')
            await mp.tap('.rtab[data-tab=insert]')
            await mp.tap('[data-cmd=hr]')
            h = await mp.evaluate("CW.Editor.el().innerHTML"); return ('<hr' in h, h[-100:])
        await check('mobile tap ribbon command', mobile_tap())

        async def mobile_menu():
            await mp.tap('#btnMobileMenu')
            v = await mp.evaluate("!document.getElementById('backstage').hidden"); return (v, v)
        await check('mobile menu opens file menu', mobile_menu())
        await mctx.close()

        errs = [e for e in errors + merr if 'favicon' not in e and '404' not in e]
        results.append(('no console errors', not errs, errs[:5]))
        await b.close()

    passed = sum(1 for r in results if r[1])
    for name, ok, detail in results:
        print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else '  ->  ' + str(detail)[:400]))
    print(f'\n{passed}/{len(results)} passed')
    sys.exit(0 if passed == len(results) else 1)


asyncio.run(main())
