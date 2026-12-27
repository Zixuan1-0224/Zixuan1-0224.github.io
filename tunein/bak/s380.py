import sys, os
web = sys.argv[1]
class F:
    def __init__(s, p):
        s.p = os.path.join(web, p); b = open(s.p, 'rb').read(); s.bom = b[:3] == b'\xef\xbb\xbf'
        t = b.decode('utf-8-sig'); s.crlf = '\r\n' in t; s.t = t.replace('\r\n', '\n')
    def sub(s, a, b):
        n = s.t.count(a); assert n == 1, (s.p, a[:60], n); s.t = s.t.replace(a, b)
    def span(s, a, z, new):
        assert s.t.count(a) == 1 and s.t.count(z) == 1, (s.p, a[:40]); i = s.t.index(a); j = s.t.index(z); assert i < j; s.t = s.t[:i] + new + s.t[j:]
    def save(s):
        t = s.t.replace('\n', '\r\n') if s.crlf else s.t
        open(s.p, 'wb').write(t.encode('utf-8-sig' if s.bom else 'utf-8'))

T = F('js/town3d.js')
T.span('function foundShow(key, text, pos, x, z, now) {', 'let BIRD_LBL = null;', '''function foundShow(key, text, pos, x, z, now) {   /* [S380] 畫面上不再跳名牌：文字交給下方任務卡，3D 裡只在腳下擴散一圈光環指出是誰 */
  if (FOUND.done[key]) return; FOUND.done[key] = 1; foundEnd();
  const rings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.8, 48), new THREE.MeshBasicMaterial({ color: '#FFE27A', transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.copy(U(x, .14, z)); m.renderOrder = 3; scene.add(m); return m; });
  FOUND.cur = { key, rings, t0: now }; post({ tunein: 'found', who: key });
}
function foundEnd() { const f = FOUND.cur; if (!f) return; f.rings.forEach(m => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }); FOUND.cur = null; }
function foundFx(now) {
  const f = FOUND.cur; if (!f) return; const t = now - f.t0; if (t > 2800 || cineOn) { foundEnd(); return; }
  f.rings.forEach((m, i) => { const q = (t - i * 450) / 1900, on = q > 0 && q < 1; m.visible = on; if (!on) return; m.scale.setScalar(1 + q * .7); m.material.opacity = (1 - q) * .95; });
}
''')
T.sub(" && !(n.id === 'flower' && FOUND.cur && FOUND.cur.key === 'owner') && !underHud(n)", " && !underHud(n)")
T.sub("(x < .33 || x > .54)", "(x < .33 || (x > .54 && !TUT.on && !BMARK.on))")
T.save()

C = F('css/town3d.css'); i = C.t.index('\n/* [S379]'); C.t = C.t[:i + 1]; C.save()

M = F('js/play.main.js')
M.sub("if (d.tunein === 'found') { try { if (sfx.got) sfx.got(); if (navigator.vibrate) navigator.vibrate(60); } catch (x) {} return; }",
      "if (d.tunein === 'found') { try { if (sfx.got) sfx.got(); if (navigator.vibrate) navigator.vibrate(60); } catch (x) {} try { foundCard(d.who); } catch (x) {} return; }")
M.sub("  function renderGuide() {\n", """  /* [S380] 「找到○○了！」放在下方任務卡（不在畫面上多疊一張）；卡片被藏起來時才用提示條 */
  let FND = null;
  function foundCard(who) {
    const h = who === 'bird' ? '找到小鳥了！' : '找到花店老闆了！'; FND = { h, until: Date.now() + 2800 }; renderGuide();
    const g = $('#guide'), r = g && g.getBoundingClientRect();
    if (!g || g.hidden || !r || r.height < 2 || getComputedStyle(g).visibility === 'hidden') toast(h, 'ok', 2600, true);
    setTimeout(() => { try { renderGuide(); } catch (e) {} }, 2850);
  }
  function renderGuide() {
""")
M.sub("if (g.__h !== html) { g.__h = html; g.innerHTML = html; }", """const fnd = FND && Date.now() < FND.until, out = fnd ? html.slice(0, html.indexOf('<div class="tk-main')) + '<div class="tk-main found" role="status"><svg class="tk-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.7l-5.6 3.1 1.3-6.2L3 9.3l6.3-.7z"/></svg><p class="tk-h">' + FND.h + '</p></div>' : html;
    g.classList.toggle('tk-found', !!fnd);
    if (g.__h !== out) { g.__h = out; g.innerHTML = out; }""")
M.sub('town3d.html?v=446', 'town3d.html?v=447')
M.save()

S = F('css/play.css')
S.t = S.t.rstrip('\n') + '''

/* ═════ [S380] 上方少放東西：教學中不顯示「聲音 n／N」，步驟數移進下方任務卡；找到角色的提示也放任務卡 ═════ */
html body.tut #chip{display:none !important}
body.tut #guide{position:relative}
html body.tut.ufull #dockbar>#guide .tk-top{position:absolute !important;left:auto !important;right:12px !important;top:6px !important;pointer-events:none}
html body.tut.ufull #dockbar>#guide .tk-top .tk-dots{height:auto !important;min-height:0 !important;padding:0 !important;background:none !important;box-shadow:none !important}
html body.tut.ufull #dockbar>#guide .tk-top .tk-dots i{display:none !important}
html body.tut.ufull #dockbar>#guide .tk-top .tk-dots b{font-size:12px !important;line-height:1 !important;margin:0 !important;opacity:.6}
html body.tut.ufull #dockbar>#guide.tk-found,html body.ufull #dockbar>#guide.tk-found{background:#FFF0B3 !important}
html body #guide .tk-main.found{display:flex !important;flex-direction:row !important;align-items:center !important;justify-content:center !important;gap:8px !important;animation:okPop .5s cubic-bezier(.22,1,.36,1) both}
html body #guide .tk-main.found .tk-h{display:block !important;flex:none !important;width:auto !important;margin:0 !important;white-space:nowrap !important}
#guide .tk-star{width:22px;height:22px;flex:none;fill:#EE6F80;stroke:#EE6F80;stroke-width:2;stroke-linejoin:round}
@media (prefers-reduced-motion:reduce){html body #guide .tk-main.found{animation:none}}
'''
S.save()
H = F('town3d.html'); H.sub('js/town3d.js?v=402', 'js/town3d.js?v=403'); H.sub('css/town3d.css?v=4', 'css/town3d.css?v=5'); H.save()
P = F('play.html'); P.sub('var CUR = 544;', 'var CUR = 545;'); P.sub('play.main.js?v=544', 'play.main.js?v=545'); P.sub('play.css?v=429', 'play.css?v=430'); P.save()
V = F('ver.json'); V.sub('544', '545'); V.save()
print('S380 OK')
