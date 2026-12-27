# S374 方向提示統一：白底膠囊＋藍色圓形箭頭（探測器／教學／種花指引），教學時不重複顯示
import shutil, sys
def rd(p): return open(p, 'rb').read().decode('utf-8')
files = ['js/play.main.js', 'css/play.css', 'play.html', 'ver.json']
for f in files:
    n = f.split('/')[-1]; a, b = n.rsplit('.', 1); shutil.copy2(f, 'bak/%s.s374.bak.%s' % (a, b))
out = {f: rd(f) for f in files}
def sub(f, old, new):
    s = out[f]
    if '\r\n' in s: old = old.replace('\n', '\r\n'); new = new.replace('\n', '\r\n')
    c = s.count(old)
    if c != 1: sys.exit('FAIL %s count=%d : %s' % (f, c, old[:60]))
    out[f] = s.replace(old, new)

J = 'js/play.main.js'
# 教學箭頭改用和探測器一樣的圖形
sub(J, 'M12 3l7 8h-4.500v10h-5V11H5z', 'M12 3 L19 20 L12 16 L5 20 Z') if 'M12 3l7 8h-4.500v10h-5V11H5z' in out[J] else sys.exit('FAIL arrow path')
sub(J, "el.classList.toggle('sdx-ok', ok);\n",
 "el.classList.toggle('sdx-ok', ok); el.classList.toggle('sdx-arw', ang !== null);\n    try { if (tutActive() && (bdOn || ownOn || (tutIdx() === 3 && (!I || (ang !== null && I.d > 6))))) { el.classList.remove('show'); return; } } catch (e) {}   /* [S374] 教學的方向提示出現時，探測器提示條讓位，畫面上只留一個方向 */\n")
sub(J, 'spotHintEl.textContent = txt; delete spotHintEl.dataset.dk;', "spotHintEl.classList.remove('sdx-arw', 'sdx-ok'); spotHintEl.textContent = txt; delete spotHintEl.dataset.dk;")

C = 'css/play.css'
s = out[C]; i = s.find('/* [S364] '); j = s.find('/* [S365] ')
if not (0 <= i < j) or s.count('/* [S364] ') != 1: sys.exit('FAIL s364 block')
block = """/* [S374] 方向提示統一（探測器／教學／種花指引）：白底＋梅紫框＋藍色圓形箭頭，白天也看得清楚 */
html body .sdx-sh.sdx-sh,html body .sdx-bd.sdx-bd,html body .gdchip.gdchip{background:rgba(255,255,255,.97) !important;color:#3E2A5A !important;border:2px solid #3E2A5A !important;border-radius:999px !important;box-shadow:0 4px 14px rgba(31,31,31,.28) !important;min-height:48px !important;min-width:0 !important;padding:4px 18px !important;gap:10px !important;text-shadow:none !important;pointer-events:none;box-sizing:border-box}
html body .gdchip.gdchip{pointer-events:auto;padding:4px 6px !important}
html body .sdx-sh.sdx-sh.sdx-arw,html body .sdx-bd.sdx-bd{padding:4px 18px 4px 4px !important}
html body .sdx-sh.sdx-sh .sdx-ar,html body .sdx-bd.sdx-bd i,html body .gdchip.gdchip .gd-ar{flex:none;width:36px !important;height:36px !important;border-radius:50%;background:#8CCBEF;color:#3E2A5A;border:0;place-items:center;box-sizing:border-box}
html body .sdx-sh.sdx-sh .sdx-ar{display:grid}
html body .sdx-bd.sdx-bd i{display:grid}
html body .sdx-sh.sdx-sh .sdx-ar svg,html body .sdx-bd.sdx-bd i svg{width:22px !important;height:22px !important}
html body .sdx-sh.sdx-sh .sdx-tx{text-align:center;justify-items:center}
html body .sdx-sh.sdx-sh.sdx-arw .sdx-tx{text-align:left;justify-items:start}
html body .sdx-sh.sdx-sh .sdx-tx b,html body .sdx-sh.sdx-sh .sdx-cl,html body .sdx-bd.sdx-bd b{color:inherit !important;opacity:1}
html body .sdx-bd.sdx-bd b,html body .sdx-sh.sdx-sh .sdx-tx b{font-size:17px !important;font-weight:700;line-height:1.3 !important}
html body .sdx-sh.sdx-sh .sdx-cl{max-width:18em}
html body .gdchip.gdchip .gd-t{color:#3E2A5A}
html body .sdx-sh.sdx-sh.sdx-ok,html body .gdchip.gdchip.ok{background:#E3F6DC !important;border-color:#2E7D3E !important;color:#1F5C2D !important}
html body .sdx-sh.sdx-sh.sdx-ok .sdx-ar{background:#2E7D3E;color:#fff}

"""
if '\r\n' in s: block = block.replace('\n', '\r\n')
out[C] = s[:i] + block + s[j:]

H = 'play.html'
sub(H, 'CUR = 539', 'CUR = 540'); sub(H, 'play.main.js?v=539', 'play.main.js?v=540'); sub(H, 'play.css?v=425', 'play.css?v=426')
sub('ver.json', '539', '540')
for f in files: open(f, 'wb').write(out[f].encode('utf-8'))
print('OK')
