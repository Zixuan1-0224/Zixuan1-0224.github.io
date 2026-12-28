#!/usr/bin/env python3
# [S383] 解鎖卡改回畫面中間（一次一張、其他提示讓位），交朋友的時機也用同一款卡。用法：python3 -I bak/p383.py .
import os, re, sys
root = sys.argv[1]
out = {}
def load(p):
    if p not in out:
        out[p] = open(os.path.join(root, p), 'rb').read().decode('utf-8')
    return out[p]
def rep(p, old, new):
    s = load(p)
    if '\r\n' in s:
        old, new = old.replace('\n', '\r\n'), new.replace('\n', '\r\n')
    n = s.count(old)
    if n != 1: sys.exit('FAIL %s %d %s' % (p, n, old[:70]))
    out[p] = s.replace(old, new)
J, C = 'js/play.main.js', 'css/play.css'

# 1. 交朋友的三個時機：遇到朋友（原有）＋有人打招呼＋可以交換聲音
rep(J, "  const FI_LIST = [\n", """  const hiFrom = () => { try { return NET.on && S.tutDone ? (NET.list || []).find(q => q.gt === NET.pid && !((NET.me || {}).fr || []).includes(q.pid)) || null : null; } catch (e) { return null; } };   /* [S383] 正在跟我打招呼的人 */
  const FI_LIST = [
    { k: 'hi', q: '.tkb[data-open="s"]', h: '有人打招呼', p: '聽三個音，照著按。', go: '回應', urgent: 1, when: () => !!hiFrom(), act: () => { const q = hiFrom(); if (!q) return; grHide(q.pid); notiDrop(q.pid); greetPid(q.pid); } },
""")
rep(J, "when: () => guNear() || frtFriends() || !!(NET.me || {}).gt || notiList().length > 0 },\n",
    "when: () => guNear() || frtFriends() || !!(NET.me || {}).gt || notiList().length > 0 },\n    { k: 'swap', q: '.tkb[data-open=\"s\"]', h: '交換聲音', p: '和朋友各選一個聲音。', go: '打開', when: () => frtFriends() && (NET.list || []).length > 0 },\n")

# 2. 收起／按下
rep(J, "if (done) { FI.seen[FI.k] = 1; fiSave();", "if (done) { FI.seen[FI.k] = 1; if (FI.k === 'hi') FI.seen.s = 1; fiSave();")
rep(J, "function fiAct(use) { const t = FI.t;", "function fiAct(use) { const t = FI.t, cur = FI_LIST.find(x => x.k === FI.k);")
rep(J, "fiClose(true); if (use && t) t.click(); }", "fiClose(true); if (!use) return; if (cur && cur.act) cur.act(); else if (t) t.click(); }")

# 3. 位置：小鎮畫面正中間
s = load(J)
a = s.index('    /* [S381] 提示放在下方任務卡的位置')
b = s.index('  function fiShow(it, t) {')
nl = '\r\n' if '\r\n' in s else '\n'
new = """    /* [S383] 卡片放在小鎮畫面正中間（一次只出這一張，其他提示讓位） */
    const f = $('#uFrame'), fr = f && !f.hidden ? f.getBoundingClientRect() : null, mid = fr && fr.height > 100 ? fr.top + fr.height / 2 : innerHeight / 2;
    const ch = c.offsetHeight, cw = c.offsetWidth; let y = Math.max(12, mid - ch / 2);
    if (r.right > (innerWidth - cw) / 2 && r.left < (innerWidth + cw) / 2 && r.top - P < y + ch && r.bottom + P > y) y = r.top < mid ? r.bottom + P + 8 : r.top - P - 8 - ch;   /* 小手機：不蓋住要按的那顆鍵 */
    c.style.top = Math.round(y) + 'px';
  }
""".replace('\n', nl)
out[J] = s[:a] + new + s[b:]

# 4. 卡片內容
rep(J, '<div class="sdx-fit"><h3 class="sdx-tmh" id="fiH"></h3>', '<div class="sdx-fit"><b class="sdx-fie">新功能</b><h3 class="sdx-tmh" id="fiH"></h3>')
rep(J, "el.querySelector('.sdx-tmh').textContent = '新功能：' + it.h;", "el.querySelector('.sdx-tmh').textContent = it.h;")

# 5. 出現時機：走路中不跳；有人打招呼可以插隊
rep(J, "if (FI.k) { const t = FI.t && FI.t.isConnected", "if (FI.k && FI.k !== 'hi' && !FI.seen.hi && hiFrom() && fiTarget('.tkb[data-open=\"s\"]')) fiClose(false);\n      if (FI.k === 'hi' && !hiFrom()) { fiClose(false); return; }\n      if (FI.k) { const t = FI.t && FI.t.isConnected")
rep(J, "if (!fiFree() || Date.now() - FI.at < 20000) return;", "if (!fiFree() || CTL.joy) return;   /* [S383] 手指還在推移動鍵就先不跳 */")
rep(J, "for (const it of FI_LIST) { if (FI.seen[it.k] || !it.when()) continue;", "for (const it of FI_LIST) { if (FI.seen[it.k] || !it.when() || (!it.urgent && Date.now() - FI.at < 20000)) continue;")

# 6. 樣式
s = load(C)
a = s.index('.sdx-fi{position:fixed;inset:0;z-index:96')
b = s.index('body.fi-on #gdChip,body.fi-on #toast')
nl = '\r\n' if '\r\n' in s else '\n'
css = """.sdx-fi{position:fixed;inset:0;z-index:96;overflow:hidden;pointer-events:none}
.sdx-fi[hidden]{display:none}
.sdx-fir{position:absolute;border:3px solid #F8B3D0;background:transparent;padding:0;pointer-events:none;box-shadow:0 0 0 3px #fff,0 0 0 9999px rgba(30,24,34,.42)}
.sdx-fic{position:absolute;left:50%;transform:translateX(-50%);width:min(280px,calc(100vw - 56px));box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:10px;padding:20px 20px 16px;border-radius:28px;background:#fff;box-shadow:0 12px 32px rgba(17,17,17,.28);text-align:center;pointer-events:auto;animation:sdxFiIn .25s ease}
.sdx-fii{flex:none;width:64px;height:64px;border-radius:50%;background:var(--lilac);display:grid;place-items:center;color:var(--ink)}
.sdx-fit{width:100%}
.sdx-fie{display:block;font-size:12px;line-height:1.3;font-weight:700;letter-spacing:.08em;color:#C2456B}
html body .sdx-fic .sdx-tmh{margin:4px 0 0;font-size:20px;line-height:1.3;text-align:center}
html body .sdx-fic .sdx-tmp{margin:6px 0 0;padding:0;font-size:16px;line-height:1.5;text-align:center}
html body .sdx-fic .btn{flex:none;width:100%;min-height:48px;margin:4px 0 0;padding:0 16px;font-size:16px}
html body .sdx-fic .sdx-tms{position:absolute;top:8px;right:8px;width:44px;height:44px;margin:0;padding:0;border:0;background:none;font-size:22px;line-height:1;color:#6B6670}
html body .sdx-fic .sdx-tms[hidden]{display:none}
.sdx-fii:empty{display:none}
.sdx-fii svg{width:34px;height:34px}
.sdx-fii svg.rw{fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
/* [S383] 新功能卡優先：其他浮在畫面上的東西先讓開 */
body.fi-on .grbn,body.fi-on #uq,body.fi-on #flwCard,body.fi-on #t3talk,body.fi-on #bchat,body.fi-on #bcall,body.fi-on .sdx-gp,body.fi-on .evcap,body.fi-on .gdchip,body.fi-on #bgmHint{visibility:hidden !important}
body.fi-on #stTint{background:#9C9799}
html body .sdx-fic .sdx-tms{text-decoration:none}
/* [S383] 打招呼／交換橫幅放到右上角朋友鍵下面，不互相蓋住 */
body.ufull .grbn{top:calc(env(safe-area-inset-top,0px) + 118px)}
""".replace('\n', nl)
out[C] = s[:a] + css + s[b:]

# 7. 版號
rep(J, 'const CUR = 547', 'const CUR = 548') if 'const CUR = 547' in load(J) else rep('play.html', 'CUR = 547', 'CUR = 548')
rep('play.html', 'play.main.js?v=547', 'play.main.js?v=548')
rep('play.html', 'play.css?v=432', 'play.css?v=433')
rep('ver.json', '547', '548')
for p, s in out.items():
    open(os.path.join(root, p), 'wb').write(s.encode('utf-8'))
print('OK', ', '.join(out))
