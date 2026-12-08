"""Compose the README banner and platform images from screenshots in docs/screenshots."""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = lambda n: Image.open(os.path.join(ROOT, 'docs', 'screenshots', n + '.png')).convert('RGB')
OUT = os.path.join(ROOT, 'docs', 'images')
os.makedirs(OUT, exist_ok=True)


def font(size, bold=True):
    for f in (f"/usr/share/fonts/opentype/inter/Inter-{'Bold' if bold else 'Regular'}.otf", '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def gradient(w, h, a=(99, 136, 242), b=(24, 46, 140)):
    g = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(g)
    for x in range(w):
        for_y = None
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    return g


def rounded(im, r):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    out = Image.new('RGBA', im.size)
    out.paste(im, (0, 0), m)
    return out


def shadowed(canvas, im, xy, r=18, blur=30, alpha=110):
    sh = Image.new('RGBA', (im.width + blur * 4, im.height + blur * 4), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((blur * 2, blur * 2, blur * 2 + im.width, blur * 2 + im.height), r, fill=(8, 16, 60, alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    canvas.alpha_composite(sh, (xy[0] - blur * 2, xy[1] - blur * 2 + 16))
    canvas.alpha_composite(rounded(im, r).convert('RGBA'), xy)


def phone(img, w):
    h = int(img.height * w / img.width)
    shot = img.resize((w, h), Image.LANCZOS)
    pad = int(w * 0.045)
    body = Image.new('RGBA', (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(body).rounded_rectangle((0, 0, body.width - 1, body.height - 1), int(w * 0.16), fill=(18, 22, 36, 255))
    body.alpha_composite(rounded(shot, int(w * 0.12)), (pad, pad))
    return body


# Banner
W, H = 2400, 1200
c = gradient(W, H).convert('RGBA')
d = ImageDraw.Draw(c)
for i, (x, y, r) in enumerate([(2150, 120, 420), (180, 1100, 360)]):
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, 22))
    c.alpha_composite(glow.filter(ImageFilter.GaussianBlur(60)))
logo = Image.open(os.path.join(ROOT, 'branding', 'codexus-write-icon-1024.png')).convert('RGBA').resize((150, 150), Image.LANCZOS)
c.alpha_composite(logo, (120, 110))
d.text((300, 112), 'Codexus Write', font=font(96), fill='white')
d.text((304, 228), 'The complete writing studio for every device you own', font=font(40, False), fill=(222, 231, 255))
desk = S('main-window').resize((1560, 975), Image.LANCZOS)
shadowed(c, desk, (120, 360), 22)
ph = phone(S('mobile-light'), 330)
shadowed(c, ph, (1760, 300), 60)
ph2 = phone(S('mobile-dark'), 300)
shadowed(c, ph2, (2010, 470), 55)
c.convert('RGB').save(os.path.join(OUT, 'banner.png'), optimize=True)

# Devices strip
W, H = 2400, 1100
c = gradient(W, H, (240, 244, 253), (214, 224, 250)).convert('RGBA')
tab = S('tablet')
tw = 1250
tab = tab.resize((tw, int(tab.height * tw / tab.width)), Image.LANCZOS)
frame = Image.new('RGBA', (tab.width + 60, tab.height + 60), (0, 0, 0, 0))
ImageDraw.Draw(frame).rounded_rectangle((0, 0, frame.width - 1, frame.height - 1), 48, fill=(18, 22, 36, 255))
frame.alpha_composite(rounded(tab, 22), (30, 30))
shadowed(c, frame, (90, 120), 48)
x = 1480
for n in ('mobile-light', 'mobile-templates', 'mobile-dark'):
    p = phone(S(n), 270)
    shadowed(c, p, (x, 150 + (60 if n == 'mobile-templates' else 0)), 50)
    x += 300
c.convert('RGB').save(os.path.join(OUT, 'devices.png'), optimize=True)
print('banner and devices images saved')
