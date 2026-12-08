"""Generate every platform icon and splash screen from branding/codexus-write-icon-1024.png.

Usage: python3 scripts/make_icons.py   (requires Pillow)
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = Image.open(os.path.join(ROOT, 'branding', 'codexus-write-icon-1024.png')).convert('RGBA')
TOP, BOTTOM = (99, 136, 242), (31, 63, 176)


def p(*parts):
    path = os.path.join(ROOT, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return path


def icon(n):
    return SRC.resize((n, n), Image.LANCZOS)


def gradient(w, h):
    g = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(g)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3)))
    return g


def full_bleed(n):
    """Square, opaque icon for stores that apply their own mask (iOS, HarmonyOS)."""
    big = int(n * 1.08)
    off = (big - n) // 2
    bg = gradient(big, big).convert('RGBA')
    bg.alpha_composite(icon(big))
    return bg.crop((off, off, off + n, off + n)).convert('RGB')


def splash(w, h, scale=0.22):
    bg = gradient(w, h).convert('RGBA')
    s = int(min(w, h) * scale)
    ic = icon(s)
    x, y = (w - s) // 2, (h - s) // 2 - int(s * 0.18)
    bg.alpha_composite(ic, (x, y))
    font = None
    for f in ('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', '/usr/share/fonts/truetype/inter/Inter-SemiBold.ttf',
              'C:/Windows/Fonts/segoeuib.ttf', '/System/Library/Fonts/SFNS.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        try:
            font = ImageFont.truetype(f, max(14, int(s * 0.16)))
            break
        except OSError:
            continue
    font = font or ImageFont.load_default()
    d = ImageDraw.Draw(bg)
    text = 'Codexus Write'
    tw = d.textlength(text, font=font)
    d.text(((w - tw) / 2, y + s + int(s * 0.12)), text, font=font, fill=(255, 255, 255, 255))
    return bg.convert('RGB')


# Web and desktop
for n in (192, 256, 512):
    icon(n).save(p('src', 'assets', f'icon-{n}.png'))
SRC.save(p('build', 'icon.png'))
SRC.save(p('build', 'icon.icns'))
icon(256).save(p('build', 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

# Android
res = os.path.join('android', 'app', 'src', 'main', 'res')
if os.path.isdir(os.path.join(ROOT, res)):
    for name, n in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
        icon(n).save(p(res, f'mipmap-{name}', 'ic_launcher.png'))
        rnd = Image.new('RGBA', (n, n), (0, 0, 0, 0))
        mask = Image.new('L', (n, n), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, n - 1, n - 1), fill=255)
        rnd.paste(full_bleed(n).convert('RGBA'), (0, 0), mask)
        rnd.save(p(res, f'mipmap-{name}', 'ic_launcher_round.png'))
        fg_size = int(n * 108 / 48)
        fg = Image.new('RGBA', (fg_size, fg_size), (0, 0, 0, 0))
        inner = int(fg_size * 0.62)
        fg.alpha_composite(icon(inner), ((fg_size - inner) // 2, (fg_size - inner) // 2))
        fg.save(p(res, f'mipmap-{name}', 'ic_launcher_foreground.png'))
    for root, _, files in os.walk(os.path.join(ROOT, res)):
        for f in files:
            if f == 'splash.png':
                path = os.path.join(root, f)
                w, h = Image.open(path).size
                splash(w, h).save(path)
    with open(p(res, 'values', 'ic_launcher_background.xml'), 'w') as fh:
        fh.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#EEF1F8</color>\n</resources>\n')

# iOS
assets = os.path.join('ios', 'App', 'App', 'Assets.xcassets')
if os.path.isdir(os.path.join(ROOT, assets)):
    full_bleed(1024).save(p(assets, 'AppIcon.appiconset', 'AppIcon-512@2x.png'))
    for f in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
        splash(2732, 2732, 0.14).save(p(assets, 'Splash.imageset', f))

# HarmonyOS
hm = os.path.join(ROOT, 'harmonyos')
if os.path.isdir(hm):
    full_bleed(1024).save(p('harmonyos', 'AppScope', 'resources', 'base', 'media', 'app_icon.png'))
    full_bleed(1024).save(p('harmonyos', 'entry', 'src', 'main', 'resources', 'base', 'media', 'icon.png'))
    icon(512).save(p('harmonyos', 'entry', 'src', 'main', 'resources', 'base', 'media', 'startIcon.png'))

print('Icons generated')
