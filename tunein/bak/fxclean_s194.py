# [S194] 特效圖案重製：去掉外圍白色光暈（去背乾淨）、換成她給的 4 組配色、縮小到 80%
import sys, glob, os, colorsys
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT = sys.argv[1], sys.argv[2:]
H = lambda s: np.array([int(s[i:i+2], 16) for i in (1, 3, 5)], float)
FAM = {   # (深=外框, 中=主色, 淺=高光)
 'pink':  (H('#F48FB1'), H('#F8BBD0'), H('#FFEAF1')),
 'peach': (H('#F3AAB1'), H('#F6CDC9'), H('#FFF2E9')),
 'yellow':(H('#EBD14F'), H('#FFF59D'), H('#FFFDE7')),
 'blue':  (H('#7FCDD9'), H('#B2EBF2'), H('#E0F7FA')),
 'lav':   (H('#93A9D6'), H('#B9CAE8'), H('#E6ECF8')),
}
WHITE = H('#FFFDF7')
def fam(h, s):
    if s < .10: return 'white'
    if h >= 290 or h < 12: return 'pink'
    if h < 42: return 'peach'
    if h < 75: return 'yellow'
    if h < 225: return 'blue'
    return 'lav'
SC = .8
for f in sorted(glob.glob(os.path.join(SRC, 'ic*.png'))):
    im = Image.open(f).convert('RGBA'); a = np.array(im).astype(float); al = a[..., 3] / 255
    core = (al > .8)
    m = Image.fromarray((core * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.9))
    m = np.clip((np.array(m) / 255 - .5) * 2.4 + .5, 0, 1)
    rgb = a[..., :3]
    mx, mn = rgb.max(2), rgb.min(2); s = (mx - mn) / np.maximum(mx, 1); L = (rgb @ [.299, .587, .114]) / 255
    hh = np.zeros_like(L)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]; d = np.maximum(mx - mn, 1e-6)
    hh = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    F = np.full(L.shape, 'white', dtype=object)
    for y, x in zip(*np.where(core)): F[y, x] = fam(hh[y, x], s[y, x])
    out = np.zeros_like(rgb)
    for k, (dk, md, pl) in FAM.items():
        sel = core & (F == k)
        if sel.sum() < 6: continue
        Ls = L[sel]; lo, hi, med = np.percentile(Ls, 3), np.percentile(Ls, 97), np.median(Ls)
        lo = min(lo, med - 1e-3); hi = max(hi, med + 1e-3)
        t = np.where(L <= med, (L - lo) / (med - lo) - 1, (L - med) / (hi - med))   # -1..0 深→中，0..1 中→淺
        t = np.clip(t, -1, 1)[..., None]
        col = np.where(t < 0, md + (md - dk) * t, md + (pl - md) * t)
        out = np.where(sel[..., None], col, out)
    wsel = core & (F == 'white'); out = np.where(wsel[..., None], H('#E0F7FA') if 'bubble' in f else WHITE, out)
    # 透明區塊的 RGB 沿邊緣延伸（避免縮放時邊緣出現黑／灰邊）
    mk = Image.fromarray((core * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)); mk = np.array(mk) / 255
    bl = np.stack([np.array(Image.fromarray(np.clip(out[..., c] * core, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))) / 255 for c in range(3)], -1) * 255
    bl = bl / np.maximum(mk[..., None], 1e-3)
    out = np.where(core[..., None], out, bl)
    res = np.dstack([np.clip(out, 0, 255), m * 255]).astype(np.uint8)
    img = Image.fromarray(res, 'RGBA'); n = int(round(192 * SC)); img = img.resize((n, n), Image.LANCZOS)
    canvas = Image.new('RGBA', (192, 192), (0, 0, 0, 0)); canvas.paste(img, ((192 - n) // 2, (192 - n) // 2))
    for o in OUT: canvas.save(os.path.join(o, os.path.basename(f)))
