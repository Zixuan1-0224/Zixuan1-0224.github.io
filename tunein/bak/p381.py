#!/usr/bin/env python3
# [S381] 不擋畫面的解鎖提示、說明文字縮短、減少閃爍、版號。用法：python3 -I p381.py <tunein資料夾>
import sys, os, re, json
root = sys.argv[1]
files = {}

def load(p):
    if p not in files:
        with open(os.path.join(root, p), 'rb') as f:
            files[p] = f.read().decode('utf-8')
    return files[p]

def rep(p, old, new, count=1):
    s = load(p)
    if '\r\n' in s:
        old, new = old.replace('\n', '\r\n'), new.replace('\n', '\r\n')
    n = s.count(old)
    if n != count:
        sys.exit('FAIL %s: expect %d got %d :: %s' % (p, count, n, old[:80]))
    files[p] = s.replace(old, new)

J = 'js/play.main.js'
# ── 1. 新功能解鎖：整頁遮罩大卡 → 下方一條小提示（不擋畫面、可直接按原本的鍵）
rep(J, "p: '按下去找聲音，嗶聲越快就越近。'", "p: '按下去找聲音。'")
rep(J, "p: '點這顆鍵打招呼，就能交換聲音。', go: '打開看看'", "p: '點它打招呼。', go: '打開'")
rep(J, "p: '按這顆鍵，把聲音種回小鎮。'", "p: '把聲音種回小鎮。'")
rep(J, "p: '看看哪些地方可以種花。', go: '打開看看'", "p: '看看哪裡能種。', go: '打開'")
rep(J, "p: '點一下開始跑，再點一下變回走路。'", "p: '點一下開始跑。'")
rep(J, "p: '收過的聲音都在這裡。', go: '打開看看'", "p: '收過的聲音在這。', go: '打開'")
rep(J, "!document.querySelector('.sdx-res') && Date.now() > (FI.wait || 0)", "!document.querySelector('.sdx-res') && !document.querySelector('.sdx-seeds') && Date.now() > (FI.wait || 0)")
rep(J, "function fiClose(done) { if (!FI.k) return; ", "function fiClose(done) { if (!FI.k) return; clearTimeout(FI.tm); ")
rep(J, """    const ch = c.offsetHeight, above = r.top - P;
    c.style.top = Math.round(above - ch >= 24 ? Math.max(12, (above - ch) / 2) : Math.min(innerHeight - ch - 12, r.bottom + P + 16)) + 'px';
""", """    /* [S381] 提示放在下方任務卡的位置，不再蓋畫面中間；會壓到目標鍵時改放在鍵的上方 */
    const ch = c.offsetHeight, g = $('#guide'), gq = g && !g.hidden ? g.getBoundingClientRect() : null, dk = $('#dockbar'), dq = dk && dk.getBoundingClientRect(), dt = dq && dq.height ? dq.top : innerHeight - 12;
    let y = (gq && gq.height > 2 ? gq.bottom : dt - 8) - ch;
    if (r.top - P < y + ch && r.bottom + P > y) y = r.top - P - 8 - ch;
    c.style.top = Math.round(Math.max(12, y)) + 'px';
""")
rep(J, """<div class="sdx-fic" role="dialog" aria-modal="true" aria-labelledby="fiH"><span class="sdx-fie">新功能解鎖</span><span class="sdx-fii" aria-hidden="true"></span><h3 class="sdx-tmh" id="fiH"></h3><p class="sdx-tmp"></p><button type="button" class="btn btn-ink btn-block" data-k="main"></button><button type="button" class="btn-text sdx-tms" data-k="ok">知道了</button></div>""",
    """<div class="sdx-fic" role="status"><span class="sdx-fii" aria-hidden="true"></span><div class="sdx-fit"><h3 class="sdx-tmh" id="fiH"></h3><p class="sdx-tmp"></p></div><button type="button" class="btn btn-ink" data-k="main"></button><button type="button" class="sdx-tms" data-k="ok" aria-label="先不要">×</button></div>""")
rep(J, "el.addEventListener('click', e => { if (e.target.closest('.sdx-fir')) { fiAct(true); return; } const b",
    "document.addEventListener('click', e => { if (FI.k && FI.t && FI.t.contains(e.target)) fiClose(true); }, true);   /* [S381] 直接按那顆鍵也算看過 */\n      el.addEventListener('click', e => { const b")
rep(J, "el.querySelector('.sdx-tmh').textContent = it.h;", "el.querySelector('.sdx-tmh').textContent = '新功能：' + it.h;")
rep(J, "fiPlace(t);\n    try { sfx.pop();", "fiPlace(t);\n    clearTimeout(FI.tm); FI.tm = setTimeout(() => { if (FI.k === it.k) fiClose(true); }, 7000);   /* [S381] 7 秒自動收起 */\n    try { sfx.pop();")
rep(J, "if (!fiFree() || Date.now() - FI.at < 8000) return;", "if (!fiFree() || Date.now() - FI.at < 20000) return;")
rep(J, "!document.body.classList.contains('talking') && !FI.k && !(sx && sx.classList.contains('sdx-pre'))", "!document.body.classList.contains('talking') && !(sx && sx.classList.contains('sdx-pre'))")

# ── 2. 「種下」提示：從畫面上方移到下方任務卡位置
rep(J, "PLF.el.style.top = (r.top + 100) + 'px'; } }", "const g = $('#guide'), gq = g && !g.hidden ? g.getBoundingClientRect() : null; PLF.el.style.top = 'auto'; PLF.el.style.bottom = Math.round(Math.max(8, innerHeight - (gq && gq.height > 2 ? gq.bottom : dkT - 8))) + 'px'; } }")
rep(J, "PLF.el.style.left = (r.left + r.width / 2) + 'px'; PLF.el.style.bottom = 'auto';", "PLF.el.style.left = (r.left + r.width / 2) + 'px';")

# ── 3. 調頻：只留一句
rep(J, "'好棒，繼續！' + TN.hits + '／' + TN.need", "'繼續！' + TN.hits + '／' + TN.need")
rep(J, "(ok ? '' : '跟著發亮的光點移動！')", "(ok ? '' : '跟著光點走')")
rep(J, "(TN.c > .5 ? '接近了，慢慢轉' : hd ? (v < target ? '往右移一點 →' : '← 往左移一點') : '移動滑桿，找到聲音訊號。')", "(TN.c > .5 ? '快到了' : hd ? (v < target ? '往右移一點 →' : '← 往左移一點') : '拖滑桿找聲音')")
rep(J, "textContent = tutActive() ? '慢慢拖滑桿，停在最清楚的位置，就能收成種子。' : TN.probe ? TN_CLUE[TN.mode] : TN_HOW[TN.mode];", "textContent = TN.probe ? TN_CLUE[TN.mode] : '';   /* [S381] 上面那句提示就夠了，不再兩行同時講 */")
rep(J, "s.textContent = '就是這樣！' + TN_HOW[TN.mode];", "s.textContent = '就是這樣！';")
rep(J, "s.textContent = '有人也在抓！你一樣收得到。';", "s.textContent = '一起抓，你也收得到。';")
rep(J, "(TR.sel >= 0 ? '選好了，種下去' : '選一顆聲音')", "(TR.sel >= 0 ? '' : '選一顆聲音')")

# ── 4. Blip 聊天回覆
rep(J, "'嗯……我一時想不起來，等一下再聊。'", "'我想一下，等等再聊。'")
rep(J, "'我坐下來陪你聽！接下來 30 秒，記得把聲音調清楚，會比較容易收集。'", "'我陪你聽！30 秒內比較好收。'")
rep(J, "'再等 ' + Math.ceil(left / 1000) + ' 秒，我的耳朵還在休息。'", "'耳朵休息中，再等 ' + Math.ceil(left / 1000) + ' 秒。'")
rep(J, "'附近好像沒有聲音，換個地方找找看吧！'", "'附近沒聲音，換個地方吧。'")
rep(J, "'再等 ' + j.cd + ' 秒，我的耳朵還在休息。'", "'耳朵休息中，再等 ' + j.cd + ' 秒。'")
rep(J, "'我聽到了！聲音在你的' + a.dir + '，大概 ' + a.dist + ' 公尺。看，我的耳朵朝那邊豎起來了。'", "'聽到了！在你' + a.dir + '約 ' + a.dist + ' 公尺。'")

# ── 5. 版面樣式
C = 'css/play.css'
s = load(C)
a = s.index('.sdx-fir{position:absolute'); b = s.index('.sdx-fii:empty{display:none}')
nl = '\r\n' if '\r\n' in s else '\n'
files[C] = s[:a] + nl.join([
    '.sdx-fi{pointer-events:none}   /* [S381] 解鎖提示不蓋畫面、不擋操作 */',
    '.sdx-fir{position:absolute;border:3px solid #F8B3D0;background:transparent;padding:0;pointer-events:none;box-shadow:0 0 0 3px #fff,0 0 16px rgba(243,170,177,.9)}',
    '.sdx-fic{position:absolute;left:50%;transform:translateX(-50%);width:min(360px,calc(100vw - 20px));box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:20px;background:#fff;box-shadow:0 6px 20px rgba(17,17,17,.2);text-align:left;pointer-events:auto;animation:sdxFiIn .25s ease}',
    '.sdx-fii{flex:none;width:40px;height:40px;border-radius:50%;background:var(--lilac);display:grid;place-items:center;color:var(--ink)}',
    '.sdx-fit{flex:1;min-width:0}',
    'html body .sdx-fic .sdx-tmh{margin:0;font-size:16px;line-height:1.3;text-align:left}',
    'html body .sdx-fic .sdx-tmp{margin:2px 0 0;padding:0;font-size:14px;line-height:1.4;text-align:left}',
    'html body .sdx-fic .btn{flex:none;width:auto;min-width:0;min-height:44px;margin:0;padding:0 16px;font-size:14px}',
    'html body .sdx-fic .sdx-tms{flex:none;width:44px;height:44px;margin:0 -8px 0 -6px;padding:0;border:0;background:none;font-size:22px;line-height:1;color:#6B6670}',
    'html body .sdx-fic .sdx-tms[hidden]{display:none}',
    '']) + s[b:]
rep(C, '.sdx-fii svg{width:30px;height:30px}', '.sdx-fii svg{width:24px;height:24px}')
s = load(C)
s2 = re.sub(r'\.sdx-fic \.sdx-tmp\{margin:0 0 4px\}\r?\n\.sdx-fic \.btn\{min-height:48px\}\r?\n\.sdx-fic \.sdx-tms\{margin:0 auto\}\r?\n\.sdx-fic \.sdx-tms\[hidden\]\{display:none\}\r?\n', '', s)
s2, n2 = re.subn(r'html body \.sdx-fic\{padding:20px\}\r?\nhtml body \.sdx-fic:has\(>\.sdx-tms:not\(\[hidden\]\)\)\{padding-bottom:6px\}[^\r\n]*\r?\n', '', s2)
if s2 == s or n2 != 1:
    sys.exit('FAIL css cleanup')
files[C] = s2 + ('' if s2.endswith('\n') else nl) + '.sdx-tn .tn-sub:empty{display:none}   /* [S381] */' + nl

# ── 6. 小鎮：居民／Blip 台詞縮短、影子對齊像素、遠處角色加緩衝
T = 'js/town3d.js'
rep(T, "known.forEach(o => out.push([(o.sp.clue || '小鎮的某處有聲音') + '（從這裡看，在你' + spotWhere(o) + '）', '']));",
    "known.forEach(o => { const c = o.sp.clue || '小鎮某處有聲音。', w = spotWhere(o); out.push([c + (/[。！？]$/.test(c) ? '' : '。') + (w ? '在你' + w + '。' : ''), '']); });")
rep(T, "'我好像聽說附近有個聲音……先去問問 Blip 吧？'", "'附近好像有聲音，去問問 Blip。'")
rep(T, "t = (s.blip || ('我剛剛聽到「' + s.name + '」……' + s.desc)) + '　' + (nm[s.npc] || '') + '好像知道在哪裡。';", "t = (s.bub || '聽到「' + s.name + '」了嗎？') + (nm[s.npc] ? '去問' + nm[s.npc] + '。' : '');")
rep(T, "got: ['哇，你收到了！它聽起來好像在笑。', '又一個！你的耳朵越來越靈了。', '把它種下去，小鎮也會給你一些回應喔！'],", "got: ['收到了！它好像在笑。', '又一個！耳朵越來越靈了。', '種下去，小鎮會回應喔！'],")
rep(T, "night: ['晚上的聲音比較小，要靠近一點才聽得清楚。', '你看，路燈亮起來了。'],", "night: ['晚上聲音小，靠近聽。', '路燈亮起來了。'],")
rep(T, "idle: ['不用走動也能聽到聲音，試著停下來、閉上眼睛聽聽看。', '要打開探測器嗎？我陪你一起找。', '今天的小鎮好安靜，我們到處走走，找找聲音吧！'],", "idle: ['停下來，閉眼聽聽看。', '打開探測器，我陪你找。', '小鎮好安靜，去找聲音吧！'],")
rep(T, "'嘿，怎麼戳我啦～要不要一起去找聲音？', '我的耳朵動了一下，附近好像有東西。'", "'嘿，怎麼戳我啦～', '附近好像有東西。'")

rep(T, "if (!sk || ch === me.obj || (BLIP && ch === BLIP.obj)) continue;", "if (!sk || ch === me.obj || (BLIP && ch === BLIP.obj)) continue;", 1)
rep(T, "else if (ch.userData.__cul) { ch.visible = true; ch.userData.__cul = false; }", "else if (ch.userData.__cul && d < R - 4) { ch.visible = true; ch.userData.__cul = false; }   /* [S381] 4 公尺緩衝：站在邊界不再忽隱忽現 */")
s = load(T)
m = re.search(r"^const SUN_DIR = new THREE\.Vector3\([^\r\n]*", s, re.M)
if not m:
    sys.exit('FAIL SUN_DIR')
tnl = '\r\n' if '\r\n' in s else '\n'
files[T] = s[:m.end()] + tnl + 'const SH_R = new THREE.Vector3(), SH_V = new THREE.Vector3(), SH_UP = new THREE.Vector3(0, 1, 0);   // [S381] 影子對齊用' + s[m.end():]
rep(T, "{ const p = me.obj.position; sun.target.position.set(Math.round(p.x / 2) * 2, 0, Math.round(p.z / 2) * 2); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 90); }",
    """{ const p = me.obj.position, c = sun.shadow.camera, tx = (c.right - c.left) / sun.shadow.mapSize.x, st = Math.max(1, Math.round(2 / tx)) * tx;   /* [S381] 影子範圍照光的方向、一次移動整數個陰影像素：原本照地面每 2 公尺跳一次，像素對不齊＝影子邊緣閃 */
    SH_R.crossVectors(SH_UP, SUN_DIR).normalize(); SH_V.crossVectors(SUN_DIR, SH_R);
    const q = a => Math.round((p.x * a.x + p.z * a.z) / st) * st, u = q(SH_R), v = q(SH_V); SH.cell = u + ',' + v;
    sun.target.position.set(0, 0, 0).addScaledVector(SH_R, u).addScaledVector(SH_V, v).addScaledVector(SUN_DIR, q(SUN_DIR)); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 90); }""")
rep(T, "const tk = sun.target.position.x + ',' + sun.target.position.z, mv = tk !== SH.k;", "const tk = SH.cell, mv = tk !== SH.k;")

# ── 7. 聲音說明文字（只換文字，不動 id 與設定）
Q = 'sound_spots.json'
data = json.loads(load(Q))
NEW = {
 's01': ('是樹上的小鳥！小鎮有聲音了。', '樹上好像有小鳥飛過！', '小鳥一聲接一聲地叫。'),
 's03': ('小草口渴時，會啵啵叫。', '草地那邊有啵啵聲。', '小小的「啵啵」聲。'),
 's04': ('蘑菇們在偷偷傳話。', '雨後的蘑菇在傳訊息。', '兩短一長，像在傳訊息。'),
 's08': ('是螞蟻在打招呼！', '地底下好像有人聊天。', '輕輕的「沙、咚」聲。'),
 's06': ('大樹喝水的聲音，山也跟著唱！', '曬太陽的大樹在哼歌。', '低低的聲音慢慢往上。'),
 's05': ('是水草在太陽下吐泡泡。', '浮標旁一直有啵啵聲。', '氣泡一顆顆往上飄。'),
 's02': ('花聽到蜜蜂聲，小雞都跑來了！', '店門口的花很愛聽聲音。', '兩個音一起響，暖暖的。'),
 's07': ('風聲放快，像雲在唱歌。', '抬頭聽，風在唱旋律。', '像八音盒，輕輕起落。'),
 's21': ('是蟋蟀！天越暖叫得越快。', '花叢裡有誰在唱歌？', '細細的「唧唧」聲。'),
 's22': ('小雞在蛋裡就會叫媽媽。', '起司屋旁有啾啾聲。', '蛋裡傳來輕輕的啾啾。'),
 's23': ('樹葉一起響，像森林在呼吸。', '松樹那邊一直沙沙響。', '一陣一陣的沙沙聲。'),
 's24': ('是鯨魚的歌！小魚都跳起來了。', '水邊有很低的歌聲。', '低沉又悠長的歌聲。'),
}
enc = lambda v: json.dumps(v, ensure_ascii=False)
for sp in data['spots']:
    if sp['id'] not in NEW:
        continue
    for key, val in zip(('egg', 'clue', 'desc'), NEW[sp['id']]):
        s = load(Q); old = enc(sp[key])
        pat = re.compile(r'("%s"\s*:\s*)%s' % (key, re.escape(old)))
        s, n = pat.subn(lambda m: m.group(1) + enc(val), s)
        if n != 1:
            sys.exit('FAIL json %s %s %d' % (sp['id'], key, n))
        files[Q] = s
for old, new in ((data['_npc_hello']['花店老闆'], '歡迎！今天小鎮聽起來如何？'), (data['_npc_hello']['老鼠奶奶'], '你也聽到草在聊天了嗎？'), (data['_npc_hello']['釣魚的青蛙'], '噓，仔細聽水面。')):
    rep(Q, enc(old), enc(new))
json.loads(files[Q])

# ── 9. 「種下」提示蓋在任務卡正中間（任務卡暫時讓位）；解鎖小提示不再把重要通知藏起來
rep(J, "PLF.el.style.bottom = Math.round(Math.max(8, innerHeight - (gq && gq.height > 2 ? gq.bottom : dkT - 8))) + 'px'; } }", "PLF.el.style.bottom = Math.round(Math.max(8, innerHeight - (gq && gq.height > 2 ? (gq.top + gq.bottom) / 2 + 20 : dkT - 8))) + 'px'; } }")
rep(J, "{ const big = !!document.querySelector('.sdx-tm:not([hidden]):not(.out),.sdx-fi:not([hidden])'); let shown = false;", "{ const big = !!document.querySelector('.sdx-tm:not([hidden]):not(.out)'), fiOn = !!document.querySelector('.sdx-fi:not([hidden])'); let shown = false;")
rep(J, "if (big || shown) hide.add(it.el); else shown = true; }); }", "if (big || shown || (fiOn && it.el.id !== 'toast')) hide.add(it.el); else shown = true; }); }")
files['css/play.css'] = load('css/play.css') + ('\r\n' if '\r\n' in load('css/play.css') else '\n') + '/* [S381] 「種下」提示出現時，任務卡先讓位（不重疊） */\nbody:has(.sdx-pf:not([hidden]):not(.ovh)) #guide{visibility:hidden}\n'.replace('\n', '\r\n' if '\r\n' in load('css/play.css') else '\n')

# ── 8. 版號（手機才會拿到新檔案）
rep('town3d.html', 'town3d.js?v=403', 'town3d.js?v=404')
rep('play.html', 'town3d.html?v=447', 'town3d.html?v=448') if 'town3d.html?v=447' in load('play.html') else rep(J, 'town3d.html?v=447', 'town3d.html?v=448')
rep('play.html', 'play.main.js?v=545', 'play.main.js?v=546')
rep('play.html', 'play.css?v=430', 'play.css?v=431')
rep(J, 'const CUR = 545', 'const CUR = 546') if 'const CUR = 545' in load(J) else rep('play.html', 'CUR = 545', 'CUR = 546')
rep('ver.json', '545', '546')
rep('sw.js', "'tunein-assets-v297'", "'tunein-assets-v298'")

for p, s in files.items():
    with open(os.path.join(root, p), 'wb') as f:
        f.write(s.encode('utf-8'))
print('OK', ', '.join(sorted(files)))
