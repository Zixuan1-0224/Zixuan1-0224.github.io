# -*- coding: utf-8 -*-
# [S375] 圓角元件左右／上下留白一致；多人時「打招呼」卡不擠版
import sys, os
root = sys.argv[1] if len(sys.argv) > 1 else '.'
out = {}
def load(f):
    s = open(os.path.join(root, f), 'rb').read().decode('utf-8')
    out[f] = [s.replace('\r\n', '\n'), '\r\n' in s]
def sub(f, a, b):
    s = out[f][0]
    assert s.count(a) == 1, (f, a[:60], s.count(a))
    out[f][0] = s.replace(a, b)
for f in ['css/play.css', 'js/play.main.js', 'play.html', 'ver.json']:
    load(f)

# 種子膠囊：兩行排版 → 一行置中
s = out['css/play.css'][0]
i = s.index('/* [S366] 種子分兩行'); k = s.index('.sdx-seed .sdx-at{', i); j = s.index('\n', k) + 1
out['css/play.css'][0] = s[:i] + '''/* [S375] 種子膠囊只剩名字：一行、上下左右置中（原本兩行排版讓字偏上） */
body.ufull #seedTray.open .sdx-seed{display:flex;align-items:center;justify-content:center;gap:8px;height:48px;min-height:48px;padding:0 16px;border-radius:999px;font-size:15px;line-height:1.3;white-space:nowrap}
body.ufull #seedTray.open .sdx-seed .sdx-dot{margin:0}
''' + s[j:]

sub('css/play.css', 'text-align:right;padding-right:4px}', 'text-align:right;padding-right:0}')

out['css/play.css'][0] = out['css/play.css'][0].rstrip('\n') + '''

/* [S375] 圓角元件：左右留白一致、上下留白一致；多人時不擠版 */
@media (orientation:portrait) and (max-width:600px){
  body.tmove:not(.tut) #tmStick .tm-base{width:92px;height:92px}   /* 原本 104px 放不進 100px 高度，下緣被切掉 */
  body.tmove:not(.tut) #tmStick .tm-knob{width:46px;height:46px;margin:-23px 0 0 -23px}
}
html body .sdx-sh.sdx-sh.sdx-arw,html body .sdx-bd.sdx-bd{padding:6px 14px !important}
html body .sdx-sh.sdx-sh .sdx-ar,html body .sdx-bd.sdx-bd i{width:32px !important;height:32px !important}
html body .sdx-fic{padding:20px}
html body .sdx-fic:has(>.sdx-tms:not([hidden])){padding-bottom:6px}   /* 「知道了」本身有 44px 觸控高度，看起來的下方留白才會等於上方 */
.qn,#sheetBody .qn{padding:12px}
body.ufull .dockbar #btnDet.sdx-det.on{padding:0 10px 4px !important}
body.lk-plant #seedTray#seedTray .sdx-go.sdx-go[data-open="1"]{padding:0 34px 0 10px !important;background-position:calc(50% + 39px) center !important}
body.lk-det #btnDet#btnDet.sdx-det{padding:0 34px 0 10px !important;background-position:calc(50% + 48px) center !important}
#jp2 .ccol #ccH::-webkit-slider-thumb{margin-top:-4px}
#sheet.dlgmode.xsmode #sheetBody{padding-bottom:16px}
#sheetBody .xsc>.xsr{margin-top:-6px}
html body #guide:has(.tk-skip){position:relative}
html body #guide .tk-skip{position:absolute;top:0;right:4px;margin:0;min-height:44px}
body.ufull #dockbar #seedTray.open,body.ufull #seedTray.open{padding-top:12px !important}
/* 句尾全形「。」右半邊是空白，置中的字看起來會偏左：往右補一點 */
body.ufull:not(.tut) #guide .tk-main .tk-p,.sdx-fic .sdx-tmp{padding-left:.28em}
html body .toast{padding-left:12px;padding-right:8px}
html body .sdx-tmc{padding-bottom:20px}
html body .sdx-tmc:has(>.btn-text.sdx-tms:not([hidden])){padding-bottom:6px}   /* 「跳過教學？」卡：上下留白一致 */
body[data-screen="join"] #main{margin-left:-12px;margin-right:-12px;padding-left:12px;padding-right:12px}   /* 卡片和按鈕的陰影原本左右被裁成直線 */
'''

sub('js/play.main.js', "p: '往他走近一點' }", "p: '往他走近一點。' }")
sub('js/play.main.js', "p: '打個招呼就能交換聲音：點右上角「朋友」。' }", "p: '點右上角的「朋友」。' }")

# 頂部提示：一句一行，不在句子中間斷開
sub('js/play.main.js', "el.lastChild.innerHTML = nb(t);", "el.lastChild.innerHTML = (String(t).match(/[^。！？]*[。！？]+[」』）]?|[^。！？]+$/g) || [t]).map(nb).join('<br>');")
sub('js/play.main.js', "toast('小鎮第 ' + NET.acc.day + ' 天，大家已種下 ' + NET.acc.total + ' 個聲音。'", "toast('小鎮第 ' + NET.acc.day + ' 天。大家種下了 ' + NET.acc.total + ' 個聲音。'")

# Blip 天氣話：兩句分兩次講，不一次塞一大段
sub('js/play.main.js', "toast('Blip：' + WX_SAY[w.kind] + (WXA.say() ? '　' + WXA.say() : ''), 'info'); }", "const wt = 'Blip：' + WX_SAY[w.kind], ws = WXA.say(); toast(wt, 'info', 3200); if (ws) setTimeout(() => { if (toast.last && toast.last[0] === wt) toast('Blip：' + ws + '。', 'info', 3000); }, 3600); }")

sub('play.html', '牠會代表你在小鎮裡走動，其他玩家也看得到牠。', '牠代表你在小鎮裡走動。<br>大家都看得到牠。')
sub('play.html', '最多 6 個字，其他玩家看得到</span>', '最多 6 個字。</span>')
sub('play.html', 'play.css?v=426', 'play.css?v=427')
s = out['play.html'][0]
assert s.count('540') >= 2
out['play.html'][0] = s.replace('play.main.js?v=540', 'play.main.js?v=541')
import re
h = out['play.html'][0]
h2, n = re.subn(r'(CUR\s*=\s*[\'"]?)540', r'\g<1>541', h)
assert n == 1, n
out['play.html'][0] = h2
sub('ver.json', '540', '541')

for f, (s, crlf) in out.items():
    if crlf: s = s.replace('\n', '\r\n')
    open(os.path.join(root, f), 'wb').write(s.encode('utf-8'))
print('S375 OK')
