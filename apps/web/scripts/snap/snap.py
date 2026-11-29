"""Picture checks, step 2: turns render.tsx's HTML pages into PNGs.

Each page is laid out by WeasyPrint at the phone (390 x 844) or desktop (1280 x 800) size, printed
to PDF and rasterised at 2x with pypdfium2. The app's real CSS is inlined; media queries are worked
out here for the page's width and height, since WeasyPrint does not apply width queries itself.

    python3 apps/web/scripts/snap/snap.py <outdir>
"""
import io
import json
import os
import re
import sys

import cairosvg
import pypdfium2 as pdfium
from PIL import Image, ImageDraw, ImageFont
from weasyprint import CSS, HTML

SCALE = 2
VIEWPORTS = {'phone': (390, 844), 'desktop': (1280, 800)}
GROUND = '#D8D4CA'


def read_css(web):
    styles = os.path.join(web, 'src', 'styles')
    css = open(os.path.join(styles, 'app.css'), encoding='utf-8').read()
    tokens = open(os.path.join(styles, 'tokens.css'), encoding='utf-8').read()
    css = re.sub(r"@import\s+['\"]\./tokens\.css['\"];", lambda _: tokens, css)
    fonts = 'file://' + os.path.join(web, 'public', 'fonts') + '/'
    return css.replace("url('/fonts/", "url('" + fonts)


def media_ok(query, w, h, scheme='light'):
    """True when every feature in the query holds for a w x h screen (in the given scheme, motion allowed)."""
    for name, value in re.findall(r'\(\s*([a-z-]+)\s*:\s*([^)]+?)\s*\)', query):
        if name in ('min-width', 'max-width', 'min-height', 'max-height'):
            v = float(re.match(r'[\d.]+', value).group(0))
            have = w if name.endswith('width') else h
            if name.startswith('min') and not have >= v:
                return False
            if name.startswith('max') and not have <= v:
                return False
        elif name == 'prefers-reduced-motion':
            if value != 'no-preference':
                return False
        elif name == 'prefers-color-scheme':
            if value != scheme:
                return False
    return True


def split_layers(value):
    out, depth, cur = [], 0, ''
    for ch in value:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            out.append(cur.strip())
            cur = ''
        else:
            cur += ch
    if cur.strip():
        out.append(cur.strip())
    return out


def flat_shadows(css):
    """WeasyPrint draws blurred shadows as heavy blocks with seams. Keep the crisp layers, and stand in
    a hairline for each soft one, so the pictures show the layout rather than the renderer."""
    def fix(m):
        name, value = m.group(1), m.group(2)
        if 'var(' in value and 'rgba' not in value:
            return m.group(0)
        keep, soft = [], False
        for layer in split_layers(value):
            nums = re.findall(r'(?<![\w.-])(-?[\d.]+)(?:px)?(?![\w.%])', re.sub(r'rgba?\([^)]*\)|inset', '', layer))
            if len(nums) >= 3 and float(nums[2]) > 0:
                soft = True
            else:
                keep.append(layer)
        if soft:
            keep.append('0 1px 0 rgba(30, 29, 26, 0.08)')
        return f'{name}: {", ".join(keep) if keep else "none"};'
    return re.sub(r'(box-shadow|--shadow-[a-z-]+|--oa-shadow-card)\s*:\s*([^;]+);', fix, css)


def css_for(base, w, h, scheme='light'):
    css = re.sub(r'@media\s*([^{]+)\{', lambda m: '@media ' + ('all' if media_ok(m.group(1), w, h, scheme) else 'not all') + ' {', base)
    # Values WeasyPrint does not know: safe areas are 0, and the viewport is the page.
    css = re.sub(r'env\(safe-area-inset-[a-z]+\)', '0px', css)
    css = re.sub(r'max\(\s*([\d.]+px)\s*,\s*0px\s*\)', r'\1', css)
    css = re.sub(r'([\d.]+)dvh', lambda m: f'{float(m.group(1)) * h / 100:g}px', css)
    css = re.sub(r'([\d.]+)vh', lambda m: f'{float(m.group(1)) * h / 100:g}px', css)
    css = re.sub(r'([\d.]+)vw', lambda m: f'{float(m.group(1)) * w / 100:g}px', css)
    css = flat_shadows(css)
    extra = f"""
@page {{ size: {w}px {{H}}px; margin: 0; }}
html, body {{ background: {GROUND if scheme == 'light' else '#1F1C18'}; }}
.screen {{ animation: none; }}
input[data-ph] {{ color: var(--text-3); }}
.still img {{ display: block; width: 100%; height: 100%; object-fit: cover; }}
"""
    return css + extra


def svg_to_png(out, assets):
    for a in assets:
        dst = os.path.join(out, a['png'])
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(os.path.join(out, a['svg'])):
            continue
        cairosvg.svg2png(url=os.path.join(out, a['svg']), write_to=dst, output_width=a['w'] * SCALE, output_height=a['h'] * SCALE)


def render(path, css, w, h, full):
    base = 'file://' + path
    src = open(path, encoding='utf-8').read()
    # WeasyPrint shows no placeholders: show an empty field's placeholder as its text, in its colour.
    # WeasyPrint lays a <button> out full width whatever its CSS; a span with the same classes is laid out as a browser would.
    src = re.sub(r'<button\b', '<span data-button=""', src).replace('</button>', '</span>')
    src = re.sub(r'<input([^>]*?)placeholder="([^"]*)"([^>]*?)value=""', r'<input\1placeholder="\2"\3value="\2" data-ph=""', src)
    def doc(height, measure=False):
        page_css = css.replace('{H}', str(height)) + ('html, body { min-height: 0; }' if measure else '')
        html = src.replace('/*CSS*/', page_css)
        return HTML(string=html, base_url=base).render()
    height = h
    if full:
        # Lay it out on a tall page first, to find how long the screen is.
        html_box = doc(20000, True).pages[0]._page_box.children[0]
        height = max(h, int(html_box.margin_height() + 0.999))
    pdf = doc(height).write_pdf()
    pdoc = pdfium.PdfDocument(pdf)
    img = pdoc[0].render(scale=SCALE * 96 / 72).to_pil().convert('RGB')
    return img


def contact_sheet(images, title, dst, cols, cell_w):
    if not images:
        return
    font = None
    for f in ('/usr/share/fonts/truetype/inter/Inter-Medium.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        if os.path.exists(f):
            font = ImageFont.truetype(f, 22)
            break
    font = font or ImageFont.load_default()
    thumbs = []
    for name, im in images:
        s = cell_w / im.width
        thumbs.append((name, im.resize((cell_w, int(im.height * s)), Image.LANCZOS)))
    label = 36
    gap = 24
    rows = [thumbs[i:i + cols] for i in range(0, len(thumbs), cols)]
    heights = [max(t.height for _, t in r) + label for r in rows]
    W = cols * cell_w + (cols + 1) * gap
    H = sum(heights) + (len(rows) + 1) * gap + 50
    sheet = Image.new('RGB', (W, H), '#C9C4B8')
    d = ImageDraw.Draw(sheet)
    d.text((gap, 14), title, fill='#1E1D1A', font=font)
    y = 50 + gap
    for r, rh in zip(rows, heights):
        x = gap
        for name, t in r:
            d.text((x, y), name, fill='#1E1D1A', font=font)
            sheet.paste(t, (x, y + label))
            x += cell_w + gap
        y += rh + gap
    sheet.save(dst, optimize=True)


def main():
    out = os.path.abspath(sys.argv[1])
    only = sys.argv[2] if len(sys.argv) > 2 else None
    man = json.load(open(os.path.join(out, 'manifest.json')))
    svg_to_png(out, man['assets'])
    base = read_css(man['web'])
    css = {(vp, sc): css_for(base, *size, sc) for vp, size in VIEWPORTS.items() for sc in ('light', 'dark')}
    groups = {}
    for p in man['pages']:
        if only and not re.search(only, p['viewport'] + '-' + p['name']):
            continue
        w, h = VIEWPORTS[p['viewport']]
        img = render(os.path.join(out, p['html']), css[(p['viewport'], p.get('scheme', 'light'))], w, h, p['full'])
        folder = os.path.join(out, p['viewport'])
        os.makedirs(folder, exist_ok=True)
        img.save(os.path.join(folder, p['name'] + '.png'), optimize=True)
        if p['full'] and img.height > h * SCALE:
            img.crop((0, 0, img.width, h * SCALE)).save(os.path.join(folder, p['name'] + '-top.png'), optimize=True)
        print(p['viewport'], p['name'], img.size, flush=True)
    # Contact sheets from every picture on disk, so a filtered run keeps the whole set.
    for p in man['pages']:
        f = os.path.join(out, p['viewport'], p['name'] + '.png')
        if os.path.exists(f):
            groups.setdefault((p['group'], p['viewport']), []).append((p['name'], Image.open(f).convert('RGB')))
    sheets = os.path.join(out, 'sheets')
    os.makedirs(sheets, exist_ok=True)
    for (group, vp), images in groups.items():
        cols = 6 if vp == 'phone' else 2
        cell = 300 if vp == 'phone' else 900
        if group in ('screens', 'dark'):
            images = [(n, im.crop((0, 0, im.width, min(im.height, VIEWPORTS[vp][1] * SCALE * 3)))) for n, im in images]
        contact_sheet(images, f'{group} ({vp})', os.path.join(sheets, f'{group}-{vp}.png'), cols, cell)


if __name__ == '__main__':
    main()
