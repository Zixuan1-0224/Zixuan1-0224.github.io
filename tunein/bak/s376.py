# -*- coding: utf-8 -*-
# [S376] 問號出現時機、教學邊界改泡泡、小鎮畫面放大。用法：python3 -I s376.py <tunein 資料夾> <Assets/Scripts>
import sys, os
web, cs = sys.argv[1], sys.argv[2]
out = {}
def load(p):
    raw = open(p, 'rb').read()
    bom = raw.startswith(b'\xef\xbb\xbf')
    s = raw.decode('utf-8-sig')
    out[p] = [s.replace('\r\n', '\n'), '\r\n' in s, bom]
    return p
def sub(p, a, b):
    s = out[p][0]
    assert s.count(a) == 1, (os.path.basename(p), a[:70], s.count(a))
    out[p][0] = s.replace(a, b)

T = load(os.path.join(web, 'js/town3d.js'))
# 教學邊界：紅色大圓點 → 浮在草地上的小泡泡
s = out[T][0]
i = s.index('/* [S331] 教學邊界看得見'); j = s.index('window.__spot = {', i)
out[T][0] = s[:i] + r'''/* [S376] 教學邊界：一排浮在草地上的半透明小泡泡，快走到邊界才淡淡浮出來（大小兩組＝只畫 2 次，手機不吃力） */
const TRING = { m: null };
function tringTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const f = g.createRadialGradient(32, 32, 6, 32, 32, 29); f.addColorStop(0, 'rgba(255,255,255,.08)'); f.addColorStop(.75, 'rgba(255,255,255,.38)'); f.addColorStop(1, 'rgba(255,255,255,.7)');
  g.fillStyle = f; g.beginPath(); g.arc(32, 32, 29, 0, 6.29); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(22, 21, 7, 4.5, -.7, 0, 6.29); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function tringMake() {
  const map = tringTex(), tint = [new THREE.Color('#FFD3E6'), new THREE.Color('#CDECFF'), new THREE.Color('#FFFFFF')];
  return [{ n: 20, size: .68, off: 0 }, { n: 19, size: .38, off: .5 }].map(q => {
    const geo = new THREE.BufferGeometry(), col = new Float32Array(q.n * 4);
    for (let i = 0; i < q.n; i++) { const e = (i - (q.n - 1) / 2) / (q.n / 2), c = tint[(i + (q.off ? 1 : 0)) % 3]; col.set([c.r, c.g, c.b, Math.max(0, 1 - e * e)], i * 4); }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(q.n * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const m = new THREE.Points(geo, new THREE.PointsMaterial({ map, size: q.size, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    m.frustumCulled = false; m.renderOrder = 6; scene.add(m); return { m, n: q.n, off: q.off };
  });
}
setInterval(() => {
  try {
    const dx = me && TUT.on ? me.x - TUT.cx : 0, dz = me && TUT.on ? me.z - TUT.cz : 0, d = Math.hypot(dx, dz), near = me && TUT.on ? Math.min(1, (d - (TUT.R - 11)) / 7) : 0;
    if (!(near > 0) || document.hidden) { if (TRING.m) TRING.m.forEach(q => { q.m.visible = false; }); return; }
    if (!TRING.m) TRING.m = tringMake();
    const a0 = Math.atan2(dx, dz), step = 1.5 / TUT.R, t = performance.now() / 1000;
    TRING.m.forEach(q => {
      const p = q.m.geometry.attributes.position, base = Math.round(a0 / step);   /* 角度對齊固定格子：玩家走動時泡泡待在原地，不跟著滑 */
      for (let i = 0; i < q.n; i++) {
        const k = base + i - (q.n >> 1), a = (k + q.off) * step, h = ((k * 37 + (q.off ? 11 : 0)) % 7 + 7) % 7 / 7, r = TUT.R + (h - .5) * .8, x = TUT.cx + Math.sin(a) * r, z = TUT.cz + Math.cos(a) * r;
        const v = U(x, groundY(x, z) + (q.off ? .75 + h * .7 : .3 + h * .3) + Math.sin(t * 1.5 + k * 1.7 + q.off * 4) * .12, z); p.setXYZ(i, v.x, v.y, v.z);
      }
      p.needsUpdate = true; q.m.material.opacity = near * .85; q.m.visible = true;
    });
  } catch (e) {}
}, 66);
''' + s[j:]
# 問號：只在「走近了、但還沒聊過」出現；可以聊了（說話鈕出現）、正在聊、聊過了就收起
sub(T, "n.m.visible = d < 16; if (d < bd)", "n.m.visible = !TK.on && !TALKED[n.id] && d < (n.m.visible ? 16 : 14) && d > CFG.talkRange + (n.m.visible ? .3 : 1.5); if (d < bd)")
sub(T, "const n = nearId ? palOf(nearId) : null, want = n && n.obj && !TK.on ? qmEntry(n) : null;", "const want = null;   /* [S376] Blip／實驗一號：靠近時已經有「聊聊」鈕，不再同時掛「？」 */")
sub(T, "TK.on = true; TK.id = id;", "TALKED[id] = 1; if (n.m) n.m.visible = false;\n   TK.on = true; TK.id = id;")
sub(T, "const TK = { on: false, id: '', lines: [], i: 0, cnt: {} };", "const TK = { on: false, id: '', lines: [], i: 0, cnt: {} };\nconst TALKED = {};   /* [S376] 這次聊過的居民 */")

H = load(os.path.join(web, 'town3d.html')); sub(H, 'js/town3d.js?v=400', 'js/town3d.js?v=401')
# 下緣圓角：在小鎮頁裡用兩個米色角蓋上去（直拿手機、嵌在遊戲頁時才開）
sub(H, '</head><body>', """<style>/* [S376] 下緣圓角 */html.rc body::before,html.rc body::after{content:'';position:fixed;bottom:0;width:24px;height:24px;pointer-events:none;z-index:9}html.rc body::before{left:0;background:radial-gradient(circle at 100% 0,transparent 23.5px,#F7F3EF 24px)}html.rc body::after{right:0;background:radial-gradient(circle at 0 0,transparent 23.5px,#F7F3EF 24px)}</style>
<script>try{if(parent!==window&&parent.matchMedia('(orientation:portrait) and (max-width:600px)').matches)document.documentElement.classList.add('rc')}catch(e){}</script></head><body>""")
M = load(os.path.join(web, 'js/play.main.js')); sub(M, 'town3d.html?v=443', 'town3d.html?v=444')
P = load(os.path.join(web, 'play.html')); sub(P, 'js/play.main.js?v=541', 'js/play.main.js?v=542'); sub(P, 'play.css?v=427', 'play.css?v=428'); sub(P, 'var CUR = 541;', 'var CUR = 542;')
V = load(os.path.join(web, 'ver.json')); sub(V, '541', '542')
C = load(os.path.join(web, 'css/play.css'))
out[C][0] = out[C][0].rstrip('\n') + '''

/* ═════ [S376] 直拿：小鎮畫面左右貼齊螢幕、上下留白收窄（按鍵仍在畫面外，不蓋畫面） ═════ */
@media (orientation:portrait) and (max-width:600px){
  body.ufull #main{margin-inline:-10px !important;padding:max(12px,env(safe-area-inset-top,0px)) 10px 0 !important}   /* main 會裁掉超出的部分，所以它自己先撐到螢幕邊 */
  body.ufull #mapWrap,body.ufull #mapWrap.ufull{margin-inline:-10px !important;border-radius:0 !important}
  body.ufull #uFrame,body.ufull #mapWrap.ufull #uFrame{border-radius:0 !important}   /* 下緣圓角改由 town3d.html 自己畫，不用裁切畫面 */
  body.ufull #mapWrap .dpad{padding-left:24px !important;padding-right:24px !important}
  body.ufull .dockbar{margin-top:8px !important;margin-bottom:max(10px,env(safe-area-inset-bottom,0px)) !important}
}
'''

R = load(os.path.join(cs, 'RowanReactions.cs'))
sub(R, 'Transform gMarker; SpriteRenderer gMarkR;', 'float flowerChatAt = -999f, houseChatAt = -999f;   // [S376] 最近一次有人跟他說話的時間\n    static void LiftOverTags(Transform m, Vector3 at) { float top = WorldTags.TagTopNear(at, 1.6f) + 0.6f; var p = m.position; if (p.y < top) { p.y = top; m.position = p; } }\n    Transform gMarker; SpriteRenderer gMarkR;')
sub(R, 'bool chatting = TalkFacing.Partner("flower") != null;   // [S342]', 'bool chatting = TalkFacing.Partner("flower") != null;   // [S342]\n        if (chatting) flowerChatAt = Time.time;')
sub(R, '&& !done && dflat.magnitude <= markerShowRange', '&& !done && dflat.magnitude <= markerShowRange\n                    && !chatting && !(det.NeedTalk && !det.ReportPending && Time.time - flowerChatAt < 30f)   // [S376] 有人在聊就收起；聊完 30 秒內不再冒「？」')
sub(R, 'bool gwant = questMarker && gn != null && !det.inIntro && gflat.magnitude <= markerShowRange;', 'if (TalkFacing.Partner("house") != null) houseChatAt = Time.time;\n            bool gwant = questMarker && gn != null && !det.inIntro && gflat.magnitude <= markerShowRange && Time.time - houseChatAt > 30f;')
sub(R, 'marker.position = npc.position + Vector3.up * (markerTop + markerGap + 0.12f * Mathf.Sin(Time.time * 3.2f));', 'marker.position = npc.position + Vector3.up * (markerTop + markerGap + 0.12f * Mathf.Sin(Time.time * 3.2f));\n            LiftOverTags(marker, npc.position);   // [S376] 下面有名牌就往上讓')
sub(R, 'float gd = cam != null ? Vector3.Distance(cam.transform.position, gMarker.position) : 8f;', 'LiftOverTags(gMarker, gn.position);\n                float gd = cam != null ? Vector3.Distance(cam.transform.position, gMarker.position) : 8f;')
B = load(os.path.join(cs, 'BirdHint.cs'))
sub(B, 'marker.position = bird.position + Vector3.up * (topY + gap + 0.08f * Mathf.Sin(Time.time * 3.2f));', 'marker.position = bird.position + Vector3.up * (topY + gap + 0.08f * Mathf.Sin(Time.time * 3.2f));\n            { float tt = WorldTags.TagTopNear(bird.position, 1.6f) + 0.6f; var mp = marker.position; if (mp.y < tt) { mp.y = tt; marker.position = mp; } }   // [S376] 下面有名牌就往上讓')

for p, (s, crlf, bom) in out.items():
    if crlf: s = s.replace('\n', '\r\n')
    open(p, 'wb').write((b'\xef\xbb\xbf' if bom else b'') + s.encode('utf-8'))
print('S376 OK')
