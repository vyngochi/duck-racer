# Ghép ảnh nền đường đua cho màn host.
# Dùng: python tools/compose-bg.py bac=duong/dan/anh-bac.webp trung=... nam=...
# Ảnh vào: tranh ngang có 1 dải đường đất màu cam ở giữa (như bộ ảnh gốc 2000x667).
# Ảnh ra: public/assets/bg/<tên>.webp 3056 x 955 (ảnh 1528 + bản lật gương, lặp ngang liền mạch)
#         cao = phong cảnh 329px + đường đất 540px (10 làn) + hàng rào 86px.
import sys, os
from PIL import Image, ImageOps

sys.stdout.reconfigure(encoding='utf-8')  # console Windows mặc định không in được tiếng Việt
W, SKY_H, ROAD_H, FENCE_H = 1528, 329, 540, 86
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'bg')

def is_dirt(p):
    return p[0] > 180 and 100 < p[1] < 170 and p[2] < 120

def dirt_band(im):
    W0, H0 = im.size
    xs = range(0, W0, 20)
    rows = [y for y in range(H0) if sum(is_dirt(im.getpixel((x, y))) for x in xs) > len(xs) * 0.9]
    if not rows or rows[-1] - rows[0] < 80:
        raise SystemExit('Không tìm thấy dải đường đất màu cam trong ảnh')
    return rows[0], rows[-1]

def compose(src):
    im = Image.open(src).convert('RGB')
    top, bottom = dirt_band(im)
    s = W / im.width
    sky_end, fence_start = top + 8, bottom - 6
    sky = im.crop((0, 0, im.width, sky_end)).resize((W, round(sky_end * s)), Image.LANCZOS)
    sky = sky.crop((0, sky.height - SKY_H, W, sky.height)) if sky.height >= SKY_H else sky
    # vân đất: lấy giữa đường (bỏ 15% mỗi mép có lá cây), ghép với bản lật dọc để nối liền mạch
    m = im.width * 15 // 100
    tile = im.crop((m, top + 18, im.width - m, top + 18 + 75)).resize((W, round(75 * s)), Image.LANCZOS)
    tile2 = Image.new('RGB', (W, tile.height * 2))
    tile2.paste(tile, (0, 0)); tile2.paste(ImageOps.flip(tile), (0, tile.height))
    fence = im.crop((0, fence_start, im.width, im.height)).resize((W, round((im.height - fence_start) * s)), Image.LANCZOS)
    fence = fence.crop((0, 0, W, FENCE_H)) if fence.height >= FENCE_H else fence.resize((W, FENCE_H), Image.LANCZOS)
    out = Image.new('RGB', (W, SKY_H + ROAD_H + FENCE_H))
    out.paste(sky, (0, SKY_H - sky.height))
    for y in range(0, ROAD_H, tile2.height):
        out.paste(tile2.crop((0, 0, W, min(tile2.height, ROAD_H - y))), (0, SKY_H + y))
    out.paste(fence, (0, SKY_H + ROAD_H))
    # nối thêm bản lật ngang -> ảnh rộng 2W lặp ngang liền mạch, để camera cuộn nền mãi không lộ mối nối
    wide = Image.new('RGB', (W * 2, out.height))
    wide.paste(out, (0, 0)); wide.paste(ImageOps.mirror(out), (W, 0))
    return wide, (top, bottom)

if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__ or 'Dùng: python tools/compose-bg.py bac=anh.webp [trung=...] [nam=...]')
    for arg in sys.argv[1:]:
        name, src = arg.split('=', 1)
        assert name in ('bac', 'trung', 'nam'), 'tên phải là bac, trung hoặc nam'
        out, band = compose(src)
        out.save(os.path.join(OUT, name + '.webp'), quality=82, method=6)
        print(f'{name}: {src} -> {out.size}, đường đất ở y={band}')
