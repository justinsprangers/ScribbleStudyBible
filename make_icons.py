"""Draws the app icon (a Bible and a pencil on navy) as icon.svg and the PNGs in icons/.
Run: python make_icons.py   (needs Pillow). Edit the shapes below, then re-run."""
from PIL import Image, ImageDraw

NAVY, BROWN, SPINE, CROSS, PENCIL, WOOD = '#1f2a44', '#8a5a2b', '#6e4520', '#f6e7c8', '#f2c94c', '#fffdf8'
# Everything on a 512 x 512 grid.
SHAPES = [
    ('rect', (128, 88, 358, 408), 20, BROWN),        # book
    ('rect', (146, 88, 160, 408), 0, SPINE),         # spine
    ('rect', (246, 140, 268, 260), 4, CROSS),        # cross, upright
    ('rect', (214, 170, 300, 192), 4, CROSS),        # cross, bar
    ('poly', [(286, 410), (404, 240), (436, 262), (318, 432), (278, 444)], None, PENCIL),
    ('poly', [(278, 444), (286, 410), (318, 432)], None, WOOD),
]

def svg():
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">', f'<rect width="512" height="512" rx="112" fill="{NAVY}"/>']
    for kind, g, r, c in SHAPES:
        if kind == 'rect':
            out.append(f'<rect x="{g[0]}" y="{g[1]}" width="{g[2]-g[0]}" height="{g[3]-g[1]}"{f" rx={chr(34)}{r}{chr(34)}" if r else ""} fill="{c}"/>')
        else:
            out.append(f'<path d="M{" L".join(f"{x} {y}" for x, y in g)} Z" fill="{c}"/>')
    return ''.join(out) + '</svg>\n'

def png(size, corner=True, scale=1.0):
    S = 4 * size; k = S / 512
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if corner: d.rounded_rectangle((0, 0, S - 1, S - 1), radius=112 * k, fill=NAVY)
    else: d.rectangle((0, 0, S, S), fill=NAVY)
    off = 256 * (1 - scale)                     # shrink toward the center (maskable safe zone)
    P = lambda x, y: (off * k + x * scale * k, off * k + y * scale * k)
    for kind, g, r, c in SHAPES:
        if kind == 'rect': d.rounded_rectangle((*P(g[0], g[1]), *P(g[2], g[3])), radius=r * scale * k, fill=c)
        else: d.polygon([P(x, y) for x, y in g], fill=c)
    return im.resize((size, size), Image.LANCZOS)

open('icon.svg', 'w', newline='\n').write(svg())
png(192).save('icons/icon-192.png'); png(512).save('icons/icon-512.png')
png(512).save('icons/icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])   # Windows shortcuts
png(180, corner=False).save('icons/apple-touch-icon.png')          # iPhone rounds the corners itself
png(512, corner=False, scale=0.8).save('icons/maskable-512.png')   # Android crops to its own shape
print('icons written')
