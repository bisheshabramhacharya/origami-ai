"""Contact sheets for moves.tsx: python3 moves.py <outdir> [columns] [rows per sheet]"""
import io, json, os, sys
import cairosvg
from PIL import Image, ImageDraw
out = sys.argv[1]
cols = int(sys.argv[2]) if len(sys.argv) > 2 else 4
per = int(sys.argv[3]) if len(sys.argv) > 3 else 3
cells = json.load(open(os.path.join(out, 'cells.json')))
W, H, L = 350, 420, 18
n = cols * per
for k in range(0, len(cells), n):
    part = cells[k:k + n]
    rows = (len(part) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * W, rows * (H + L)), '#D8D4CA')
    d = ImageDraw.Draw(sheet)
    for i, c in enumerate(part):
        png = cairosvg.svg2png(url=os.path.join(out, c['file']), output_width=W)
        im = Image.open(io.BytesIO(png)).convert('RGB')
        x, y = (i % cols) * W, (i // cols) * (H + L)
        sheet.paste(im, (x, y + L))
        d.text((x + 4, y + 3), c['label'], fill='#000')
    path = os.path.join(out, f'sheet-{k // n + 1}.png')
    sheet.save(path)
    print(path)
