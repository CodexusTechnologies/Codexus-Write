"""Capture the README screenshots from the real app.

Usage: npm run serve   (in another terminal)
       python3 scripts/screenshots.py
Requires: pip install playwright && playwright install chromium
"""
import asyncio
import os
import sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'screenshots')
URL = os.environ.get('CW_URL', 'http://localhost:5173/index.html')
CHROME = os.environ.get('CHROME_PATH')


async def fresh(browser, w=1440, h=900, theme='light', mobile=False, scale=1.25):
    ctx = await browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale if not mobile else 3,
                                    is_mobile=mobile, has_touch=mobile, color_scheme=theme)
    page = await ctx.new_page()
    await page.add_init_script("localStorage.setItem('cw.pref.theme', JSON.stringify('%s')); localStorage.setItem('cw.pref.author', JSON.stringify('Codexus Team'));" % theme)
    return ctx, page


async def open_doc(page, tpl=None):
    await page.add_init_script("localStorage.setItem('cw.pref.tab', JSON.stringify('home'))")
    await page.goto(URL + ('?tpl=' + tpl if tpl else ''))
    await page.wait_for_selector('#app:not([hidden])')
    await page.wait_for_timeout(700)


async def shot(page, name):
    await page.wait_for_timeout(1000)
    await page.screenshot(path=os.path.join(OUT, name + '.png'))
    print('saved', name)


async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME) if CHROME else await p.chromium.launch()

        # 1. Main window
        ctx, pg = await fresh(b)
        await open_doc(pg)
        await shot(pg, 'main-window')

        # 2. Templates
        await pg.evaluate("CW.UI.openBackstage('new')")
        await shot(pg, 'templates')

        # 3. Export
        await pg.evaluate("CW.UI.openBackstage('export')")
        await shot(pg, 'export')
        await pg.evaluate("CW.UI.closeBackstage()")

        # 4. Business report with the Insert tab and a table in focus
        await open_doc(pg, 'report')
        await pg.click('.rtab[data-tab=insert]')
        await pg.click('#editor table td')
        await pg.wait_for_timeout(300)
        await pg.click('.rtab[data-tab=table]')
        await pg.evaluate("document.getElementById('canvas').scrollTop = 330")
        await shot(pg, 'tables')

        # 5. Comments and review
        await open_doc(pg, 'proposal')
        await pg.click('.rtab[data-tab=review]')
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('#editor p')].find(x => x.textContent.includes('rebuilding'));
          const r = document.createRange(); const t = p.firstChild; const i = t.nodeValue.indexOf('rebuilding'); r.setStart(t, i); r.setEnd(t, i + 'rebuilding the customer portal'.length);
          const s = getSelection(); s.removeAllRanges(); s.addRange(r); CW.Editor.saveSelection();
          const id = 'c1'; const q = CW.Editor.addComment(id);
          CW.App.doc.comments.push({ id, text: 'Can we add a short line about mobile users here? They are 60 percent of our traffic.', quote: q, author: 'Priya Shah', time: Date.now() - 1000 * 60 * 14 });
          const p2 = [...document.querySelectorAll('#editor li')][1]; const r2 = document.createRange(); r2.selectNodeContents(p2);
          s.removeAllRanges(); s.addRange(r2); CW.Editor.saveSelection();
          const q2 = CW.Editor.addComment('c2');
          CW.App.doc.comments.push({ id: 'c2', text: 'Agreed. Design will share responsive mockups on Friday.', quote: q2, author: 'Daniel Wong', time: Date.now() - 1000 * 60 * 3 });
          s.removeAllRanges();
          document.getElementById('commentPane').hidden = false; CW.UI.renderComments(); CW.App.focusComment('c1');
        }""")
        await pg.wait_for_timeout(1200)
        await shot(pg, 'comments')

        # 6. Layout: newsletter in two columns with a watermark
        await open_doc(pg, 'newsletter')
        await pg.click('.rtab[data-tab=layout]')
        await pg.evaluate("CW.App.doc.layout.watermark = 'DRAFT'; CW.App.doc.layout.pageColor = '#fbf8f1'; CW.App.applyDoc(CW.App.doc)")
        await shot(pg, 'page-layout')

        # 7. Find and replace
        await open_doc(pg, 'essay')
        await pg.keyboard.press('Control+h')
        await pg.fill('#findQ', 'energy')
        await pg.fill('#replQ', 'power')
        await pg.dispatch_event('#findQ', 'input')
        await shot(pg, 'find-replace')
        await pg.click('#findClose')

        # 8. Command search
        await pg.evaluate("document.getElementById('editor').focus()")
        await pg.keyboard.press('Control+Shift+P')
        await pg.keyboard.type('export')
        await shot(pg, 'command-search')
        await pg.keyboard.press('Escape')

        # 9. Word count
        await pg.evaluate("CW.run('wordCount')")
        await shot(pg, 'word-count')
        await pg.keyboard.press('Escape')

        # 9b. Track changes, footnotes and equations
        await open_doc(pg, 'report')
        await pg.evaluate("""() => { CW.App.doc.author = 'Priya Shah'; const p = document.querySelectorAll('#editor p')[2]; const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r); CW.Editor.saveSelection(); CW.Features.Footnotes.insert(); }""")
        await pg.keyboard.type('Source: internal finance data, December 2026.')
        await pg.evaluate("""() => { const h = document.querySelector('#editor h1'); const p = h.nextElementSibling; const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r); CW.Editor.saveSelection(); CW.Editor.insertInline(CW.Equation.html('g = \\\\frac{R_{2026} - R_{2025}}{R_{2025}}')); CW.App.doc.track = true; document.body.classList.add('tracking'); }""")
        await pg.keyboard.type(' Growth was the strongest in five years.')
        await pg.evaluate("""() => { const p = document.querySelectorAll('#editor p')[2]; const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); w.nextNode(); const t = w.currentNode; const i = t.nodeValue.indexOf('across every region'); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 'across every region'.length); getSelection().removeAllRanges(); getSelection().addRange(r); }""")
        await pg.keyboard.press('Delete')
        await pg.evaluate("CW.App.tab = 'review'; CW.App.renderRibbon(); CW.Features.Pane.show('changes'); document.getElementById('canvas').scrollTop = 200")
        await shot(pg, 'track-changes')
        await pg.evaluate("CW.App.tab = 'references'; CW.App.renderRibbon(); document.getElementById('commentPane').hidden = true; document.getElementById('canvas').scrollTop = 99999")
        await shot(pg, 'footnotes-equations')

        # 9c. Design themes
        await open_doc(pg, 'proposal')
        await pg.evaluate("CW.App.tab = 'design'; CW.run('designTheme', 'elegant'); CW.App.renderRibbon()")
        await shot(pg, 'design-themes')
        await pg.evaluate("CW.run('designTheme', 'codexus')")

        # 9d. Mail merge
        await open_doc(pg, 'letter')
        await pg.evaluate("""() => { CW.Features.Merge.setData(CW.Features.parseCSV('Name,Company\\nPriya Shah,Northwind Labs\\nDaniel Wong,Blue Harbor')); const ps = document.querySelectorAll('#editor p'); const p = [...ps].find(x => x.textContent.startsWith('Dear')); p.innerHTML = 'Dear '; const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r); CW.Editor.saveSelection(); CW.Features.Merge.field('Name'); CW.App.tab = 'mailings'; CW.App.renderRibbon(); }""")
        await shot(pg, 'mail-merge')
        await ctx.close()

        # 10. Dark mode
        ctx, pg = await fresh(b, theme='dark')
        await open_doc(pg, 'resume')
        await pg.click('.rtab[data-tab=view]')
        await shot(pg, 'dark-mode')
        await ctx.close()

        # 11. Focus mode
        ctx, pg = await fresh(b)
        await open_doc(pg, 'essay')
        await pg.evaluate("document.body.classList.add('focus-mode')")
        await shot(pg, 'focus-mode')
        await ctx.close()

        # 12. Phones
        for theme in ('light', 'dark'):
            ctx, pg = await fresh(b, 390, 844, theme, mobile=True)
            await open_doc(pg, 'meeting' if theme == 'light' else 'welcome')
            await shot(pg, 'mobile-' + theme)
            await ctx.close()
        ctx, pg = await fresh(b, 390, 844, 'light', mobile=True)
        await open_doc(pg)
        await pg.evaluate("CW.UI.openBackstage('new')")
        await shot(pg, 'mobile-templates')
        await ctx.close()

        # 13. Tablet
        ctx, pg = await fresh(b, 1180, 820, 'light', scale=2)
        await open_doc(pg, 'report')
        await shot(pg, 'tablet')
        await ctx.close()
        await b.close()


asyncio.run(main())
