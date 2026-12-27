# S373：種子不提示種哪裡（看地圖）／奔跑鍵解鎖後一直在／找到花店老闆、小鳥時跳名牌
import sys, os, shutil, io
root = sys.argv[1]
W = os.path.join(root, "WebServer", "WebApp", "client", "public", "tunein")
B = os.path.join(W, "bak")
C = os.path.join(root, "Assets", "Scripts", "TownReactions.cs")
files = {"main": os.path.join(W, "js", "play.main.js"), "town": os.path.join(W, "js", "town3d.js"),
         "play": os.path.join(W, "play.html"), "thtml": os.path.join(W, "town3d.html"), "ver": os.path.join(W, "ver.json"), "cs": C}
src = {}
for k, p in files.items():
    with io.open(p, encoding="utf-8", newline="") as f: src[k] = f.read()

def nl(k, s): return s.replace("\n", "\r\n") if "\r\n" in src[k] else s
def sub(k, old, new, count=1):
    old, new = nl(k, old), nl(k, new)
    c = src[k].count(old)
    if (count is None and c < 1) or (count is not None and c != count): sys.exit("%s 找不到段落 (%d): %s" % (k, c, old[:90]))
    src[k] = src[k].replace(old, new)

# 1) 奔跑鍵：小鳥步驟不再藏起來
sub("main", "S.screen === 'explore' && !bdOn && !CINE.on && (typeof runOpen", "S.screen === 'explore' && !CINE.on && (typeof runOpen")

# 2) 不再提示「要種在哪裡」，改成看地圖
sub("main", "'<small class=\"sdx-at\">' + (SITEK[s.k] ? '種在' + SITEK[s.k] : '草地都行') + '</small></button>'", "'</button>'")
sub("main", "ENVH.site && !ENVH.ok ? '去' + ENVH.site + '種' : '種在這裡'", "ENVH.site && !ENVH.ok ? (tutActive() ? '去' + ENVH.site + '種' : '看地圖') : '種在這裡'")
sub("main", "toast('地圖上標了「' + (ENVH.site || '可以種') + '」的位置，走到那裡再種', 'info', 3000)", "toast('走到地圖上的標記再種。', 'info', 3000)")
sub("main", "toast('打開右上角的地圖，看「' + ENVH.site + '」在哪裡', 'info', 3200)", "toast('打開右上角的地圖找地方。', 'info', 3200)")
sub("main", "p: '走到種子指定的地方，再按這顆鍵。'", "p: '按這顆鍵，把聲音種回小鎮。'")
sub("main", "say('把聲音種回小鎮', '走到想種的地方，按「種花」。')", "say('把聲音種回小鎮', '打開地圖看看種哪裡。')")
sub("main", "['種在哪裡會有反應？', '種花時，我會告訴你。']", "['種在哪裡會有反應？', '打開地圖看看。']")
sub("town", "text: '這顆要種在小鳥旁，小鳥才聽得到。' }", "text: TUT.on ? '這顆要種在小鳥旁，小鳥才聽得到。' : '這裡沒有反應，看看地圖。' }")
sub("town", "text: '這顆要種在' + SITE + '，' + ({ mtn: '山', fish: '魚', chick: '小雞', mush: '蘑菇' }[cat]) + '才聽得到。' }", "text: '這裡沒有反應，看看地圖。' }")
sub("town", "'：口袋裡有聲音了！按「種花」，種在' + near + '吧。'", "'：口袋裡有聲音了！打開地圖，找地方種花吧。'")
for old in ["走近雞窩再種種看！", "走近蘑菇再種種看！", "走到水邊再種種看！", "走到山邊再種種看！", "走近山邊再種種看！"]:
    if nl("cs", old) in src["cs"]: sub("cs", '"' + old + '"', '"看看地圖，換個地方種！"')

# 3) 找到花店老闆／小鳥：頭上跳名牌＋提示音
sub("town", "let BIRD_LBL = null;\n", """/* [S373] 找到重要角色：頭上跳出「找到○○了！」名牌＋提示音（每次開頁各一次） */
const FOUND = { done: {}, cur: null };
function foundShow(key, text, pos, x, z, now) {
  if (FOUND.done[key]) return; FOUND.done[key] = 1; foundEnd();
  const c = document.createElement('canvas'); c.width = 420; c.height = 104; const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,.97)'; g.strokeStyle = '#3E2A5A'; g.lineWidth = 5; g.beginPath(); g.roundRect(6, 6, 408, 68, 34); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(194, 74); g.lineTo(210, 96); g.lineTo(226, 74); g.fill(); g.stroke(); g.fillRect(197, 68, 26, 8);
  g.fillStyle = g.strokeStyle = '#EE6F80'; g.lineJoin = 'round'; g.lineWidth = 6; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 9 : 19; g[i ? 'lineTo' : 'moveTo'](48 + Math.cos(a) * r, 41 + Math.sin(a) * r); }
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#3E2A5A'; g.font = '700 34px "Noto Sans TC",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 232, 42);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); sp.renderOrder = 14; sp.position.copy(pos); sp.scale.set(.01, .01, 1); scene.add(sp);
  FOUND.cur = { sp, x, z, t0: now }; post({ tunein: 'found', who: key });
}
function foundEnd() { const f = FOUND.cur; if (!f) return; scene.remove(f.sp); f.sp.material.map.dispose(); f.sp.material.dispose(); FOUND.cur = null; }
function foundFx(now) {
  const f = FOUND.cur; if (!f) return; const t = now - f.t0; if (t > 3600 || cineOn) { foundEnd(); return; }
  const d = me ? Math.hypot(me.x - f.x, me.z - f.z) : 10, k = Math.min(4.2, Math.max(1.8, d * .26)), p = Math.min(1, t / 360), s = p < 1 ? p * (2 - p) + Math.sin(p * Math.PI) * .18 : 1;
  f.sp.scale.set(k * s, k * s * 104 / 420, 1); f.sp.material.opacity = t > 3200 ? (3600 - t) / 400 : 1;
}
let BIRD_LBL = null;
""")
# 老闆：走近、看得到就跳
sub("town", "    post({ tunein: 'birdDir', vis: d0 < 8 || (rel0.z < 0 && Math.abs(v0.x) < .85 && Math.abs(v0.y) < .85), ang: dirAng(on.x, on.z), dist: Math.round(d0), who: '老闆' }); return;\n",
"""    if (!FOUND.done.owner && d0 < 10) {
      const w = U(on.x, 4.2, on.z); if (on.m) { on.m.getWorldPosition(w); w.y += .9; }
      const q = w.clone().project(cam);
      if (rel0.z < 0 && (d0 < 5 || (Math.abs(q.x) < .85 && Math.abs(q.y) < .92))) foundShow('owner', '找到花店老闆了！', w, on.x, on.z, now);
    }
    post({ tunein: 'birdDir', vis: d0 < 8 || (rel0.z < 0 && Math.abs(v0.x) < .85 && Math.abs(v0.y) < .85), ang: dirAng(on.x, on.z), dist: Math.round(d0), who: '老闆' }); return;
""")
# 小鳥：原本的「小鳥在這裡」改成找到時才跳
a = src["town"].index(nl("town", "  if (!BIRD_LBL) birdLabel(0);\n"))
mark = nl("town", "  if (now - BMARK.t < 150) return; BMARK.t = now;\n  cam.updateMatrixWorld();")
b = src["town"].index(mark, a)
src["town"] = src["town"][:a] + nl("town", "  const p = U(BIRD_HOME.x, 2.3, BIRD_HOME.z), dist = Math.hypot(me.x - BIRD_HOME.x, me.z - BIRD_HOME.z);\n") + src["town"][b:]
sub("town", "  post({ tunein: 'birdDir', vis, ang: dirAng(BIRD_HOME.x, BIRD_HOME.z), dist: Math.round(dist) });\n",
    "  if (!FOUND.done.bird && vis && dist < 13) foundShow('bird', '找到小鳥了！', U(BIRD_HOME.x, 2.9, BIRD_HOME.z), BIRD_HOME.x, BIRD_HOME.z, now);\n  post({ tunein: 'birdDir', vis, ang: dirAng(BIRD_HOME.x, BIRD_HOME.z), dist: Math.round(dist) });\n")
sub("town", "function birdFx(now) {\n", "function birdFx(now) {\n  foundFx(now);\n")
sub("main", "    if (d.tunein === 'birdDir') { birdDir(d); return; }\n",
    "    if (d.tunein === 'found') { try { if (sfx.got) sfx.got(); if (navigator.vibrate) navigator.vibrate(60); } catch (x) {} return; }\n    if (d.tunein === 'birdDir') { birdDir(d); return; }\n")

# 版本號
sub("play", "var CUR = 538;", "var CUR = 539;")
sub("play", "js/play.main.js?v=538", "js/play.main.js?v=539")
sub("thtml", "js/town3d.js?v=399", "js/town3d.js?v=400")
sub("main", "town3d.html?v=442", "town3d.html?v=443", None)
if "town3d.html?v=442" in src["play"]: sub("play", "town3d.html?v=442", "town3d.html?v=443", None)
if "town3d.js?v=399" in src["play"]: sub("play", "town3d.js?v=399", "town3d.js?v=400", None)
sub("ver", "538", "539")

names = {"main": "play.main.s373.bak.js", "town": "town3d.s373.bak.js", "play": "play.s373.bak.html", "thtml": "town3d.s373.bak.html", "ver": "ver.s373.bak.json", "cs": "TownReactions.s373.bak.cs"}
for k, p in files.items():
    bk = os.path.join(B, names[k])
    if not os.path.exists(bk): shutil.copy2(p, bk)
    with io.open(p, "w", encoding="utf-8", newline="") as f: f.write(src[k])
print("OK")
