import sys, os, io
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
T.span('function foundShow(key, text, pos, x, z, now) {', 'let BIRD_LBL = null;', '''function foundShow(key, text, pos, x, z, now) {   /* [S379] 改用網頁文字疊在畫面上：畫在 3D 裡會跟著低解析度變糊 */
  if (FOUND.done[key]) return; FOUND.done[key] = 1; foundEnd();
  const el = document.createElement('div'); el.id = 'foundTag'; el.setAttribute('role', 'status');
  el.innerHTML = '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.7l-5.6 3.1 1.3-6.2L3 9.3l6.3-.7z"/></svg><em></em></span>';
  el.querySelector('em').textContent = text; el.style.visibility = 'hidden'; document.body.appendChild(el);
  FOUND.cur = { key, el, pos: pos.clone(), foot: U(x, 0, z), x, z, t0: now, w: 0, h: 0 }; post({ tunein: 'found', who: key });
}
function foundEnd() { const f = FOUND.cur; if (!f) return; f.el.remove(); FOUND.cur = null; }
const FOUND_P = new THREE.Vector3();
function foundFx(now) {
  const f = FOUND.cur; if (!f) return; const t = now - f.t0; if (t > 3600 || cineOn) { foundEnd(); return; }
  cam.updateMatrixWorld(); FOUND_P.copy(f.pos).applyMatrix4(cam.matrixWorldInverse); const front = FOUND_P.z < 0; FOUND_P.copy(f.pos).project(cam);
  const show = front && Math.abs(FOUND_P.x) < 1.15 && Math.abs(FOUND_P.y) < 1.3;
  f.el.style.visibility = show ? 'visible' : 'hidden'; if (!show) return;
  if (!f.w) { f.w = f.el.offsetWidth; f.h = f.el.offsetHeight; }
  const x = Math.min(innerWidth - f.w / 2 - 8, Math.max(f.w / 2 + 8, (FOUND_P.x + 1) / 2 * innerWidth));
  let y = (1 - FOUND_P.y) / 2 * innerHeight; const under = y - f.h < 100;   /* 頭上會撞到上方按鈕時，改放腳下（不蓋臉） */
  if (under) { FOUND_P.copy(f.foot).project(cam); y = (1 - FOUND_P.y) / 2 * innerHeight + f.h + 4; }
  y = Math.min(innerHeight - 8, Math.max(f.h + 100, y)); f.el.classList.toggle('under', under);
  f.el.style.transform = 'translate(' + Math.round(x - f.w / 2) + 'px,' + Math.round(y - f.h) + 'px)';
  if (t > 3200) f.el.style.opacity = (3600 - t) / 400;
}
''')
T.sub("n.m.visible = !TK.on && !TALKED[n.id] && d < (n.m.visible ? 16 : 14) && d > CFG.talkRange + (n.m.visible ? .3 : 1.5); if",
      "n.want = !TK.on && !TALKED[n.id] && d < (n.want ? 16 : 14) && d > CFG.talkRange + (n.want ? .3 : 1.5); n.m.visible = n.want && !(n.id === 'flower' && FOUND.cur && FOUND.cur.key === 'owner') && !underHud(n); if")
T.sub("function checkNear() {\n", """const HUD_P = new THREE.Vector3();
function underHud(n) {   /* [S379] 「？」會被畫面上緣切掉、或鑽到左右兩排按鈕底下時先不顯示 */
  n.m.getWorldPosition(HUD_P); HUD_P.y += 1.06; HUD_P.project(cam); if (HUD_P.z > 1) return false;   /* 圖示最上緣 */
  const x = (HUD_P.x + 1) / 2, y = (1 - HUD_P.y) / 2 * innerHeight, on = n.m.visible;
  return y < (on ? 4 : 12) || (y < (on ? 90 : 100) && (x < .33 || x > .54));
}
function checkNear() {\n""")
T.sub("(n.m && n.m.visible ? 'question' : 'neutral')", "(n.want || (n.m && n.m.visible) ? 'question' : 'neutral')")
T.save()
C = F('css/town3d.css')
C.t = C.t.rstrip('\n') + '''
/* [S379] 「找到○○了！」名牌 */
#foundTag{position:fixed;left:0;top:0;z-index:4;pointer-events:none;white-space:nowrap;padding-bottom:10px;will-change:transform}
#foundTag span{position:relative;display:flex;align-items:center;gap:8px;min-height:44px;box-sizing:border-box;padding:0 18px;border:2px solid #3E2A5A;border-radius:999px;background:#FFF;color:#3E2A5A;font:700 17px/1 "jf-full","jf-openhuninn","PingFang TC","Microsoft JhengHei",sans-serif;animation:foundPop .36s ease-out}
#foundTag span::after{content:"";position:absolute;left:50%;bottom:-7px;width:12px;height:12px;margin-left:-6px;box-sizing:border-box;background:#FFF;border:solid #3E2A5A;border-width:0 2px 2px 0;transform:rotate(45deg)}
#foundTag svg{width:20px;height:20px;fill:#EE6F80;stroke:#EE6F80;stroke-width:2;stroke-linejoin:round}
#foundTag em{font-style:normal}
#foundTag.under{padding:10px 0 0}
#foundTag.under span::after{bottom:auto;top:-7px;transform:rotate(225deg)}
@keyframes foundPop{0%{transform:scale(.6)}70%{transform:scale(1.08)}100%{transform:scale(1)}}
@media (prefers-reduced-motion:reduce){#foundTag span{animation:none}}
'''
C.save()
H = F('town3d.html'); H.sub('js/town3d.js?v=401', 'js/town3d.js?v=402'); H.sub('css/town3d.css?v=3', 'css/town3d.css?v=4'); H.save()
M = F('js/play.main.js'); M.sub('town3d.html?v=445', 'town3d.html?v=446'); M.save()
P = F('play.html'); P.sub('var CUR = 543;', 'var CUR = 544;'); P.sub('play.main.js?v=543', 'play.main.js?v=544'); P.save()
V = F('ver.json'); V.sub('543', '544'); V.save()
print('S379 OK')
