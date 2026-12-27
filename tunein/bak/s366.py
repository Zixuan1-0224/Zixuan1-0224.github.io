import io
def sub(p, a, b, n=1):
    s = open(p, encoding='utf-8', newline='').read()
    assert s.count(a) == n, (p, a[:60], s.count(a))
    open(p, 'w', encoding='utf-8', newline='').write(s.replace(a, b))
T = 'js/town3d.js'
s = open(T, encoding='utf-8').read()
i = s.index('function stickSteer(dt) {'); j = s.index('const SM = { f: 0, t: 0 };', i)
new = '''function stickSteer(dt) {
  if (ctl.gid && ctl.gid !== me.sgid) { me.sgid = ctl.gid; me.yaw0 = me.yaw; }
  if (ctl.spin && ctl.gid) { me.tk = 0; me.spinTo = me.yaw0 + ctl.sw; spinStep(dt); return .45; }   // [S364] 繞圈：繞一圈角色也轉一圈
  me.spinTo = null;
  /* [S366] 轉向放柔：死區加大、推一半只微轉、最快每秒約 80 度、起步漸進 */
  const back = ctl.fwd < 0, dead = back ? .34 : (ctl.my > 0 ? .25 : 0), ax = Math.abs(ctl.mx);
  const raw = ax <= dead ? 0 : Math.sign(ctl.mx) * Math.pow((ax - dead) / (1 - dead), 1.6);
  me.tk = (me.tk || 0) + (raw - (me.tk || 0)) * (1 - Math.exp(-dt * 9));
  const k = me.tk;
  me.yaw += (back ? -1.1 : 1.4) * k * dt;
  return 1 - (back ? .3 : .45) * Math.abs(k);
}
function spinStep(dt) {   /* [S366] 面向追著手指畫的角度，限制最高轉速；手放開後繼續轉到畫到的角度 */
  const df = me.spinTo - me.yaw, m = 3.2 * dt;
  me.yaw += Math.max(-m, Math.min(m, df * Math.min(1, dt * 10)));
  if (Math.abs(df) < .02 || Math.abs(df) > 13) me.spinTo = null;
}
'''
open(T, 'w', encoding='utf-8', newline='').write(s[:i] + new + s[j:])
sub(T, "  if (stickOn()) turnK = stickSteer(Math.min(dt, .1));\n  else { me.yaw += t * (CFG.turnDeg * Math.PI / 180) * dt; }",
"  if (stickOn()) turnK = stickSteer(Math.min(dt, .1));\n  else { me.tk = 0; if (t || (me.lockUntil || 0) > performance.now()) me.spinTo = null; else if (me.spinTo != null) spinStep(Math.min(dt, .1)); me.yaw += t * (CFG.turnDeg * Math.PI / 180) * dt; }")
sub(T, "me.camYaw += wrapA(me.yaw - me.camYaw) * (1 - Math.exp(-Math.min(dt, .1) * 7));", "me.camYaw += wrapA(me.yaw - me.camYaw) * (1 - Math.exp(-Math.min(dt, .1) * 5));")
sub(T, "return { ok: 0, site: SITE, text: '這裡' + ({ mtn: '離山太遠了，山聽不到這個聲音。', fish: '離河太遠了，魚聽不到這個聲音。', chick: '離小雞太遠了，牠聽不到這個聲音。', mush: '離蘑菇太遠了，牠們聽不到這個聲音。' }[cat]) };",
"return { ok: 0, site: SITE, text: '這顆要種在' + SITE + '，' + ({ mtn: '山', fish: '魚', chick: '小雞', mush: '蘑菇' }[cat]) + '才聽得到。' };")

M = 'js/play.main.js'
s = open(M, encoding='utf-8').read()
i = s.index("      /* [S364] 沿著邊緣繞圈＝角色跟著轉。"); j = s.index("      if (g.sw != null) { v.sw =", i)
new = '''      /* [S364] 沿著邊緣繞圈＝角色跟著轉。[S366] 要連續畫超過 150 度才算繞圈；手指停住就重新起算，避免角色突然甩頭 */
      if (d < R * .35) g.sw = null;
      else if (d > R * .7 || g.sw != null) {
        const a = Math.atan2(dx, -dy), nw = Date.now(), gap = x => Math.atan2(Math.sin(a - x), Math.cos(a - x));
        if (g.sw != null && !g.spin && nw - g.tm > 220) g.sw = null;
        if (g.sw == null) { g.sw = 0; g.n = ++JOYN; g.spin = false; g.ma = a; g.tm = nw; } else { g.sw += gap(g.a); if (Math.abs(g.sw) >= 2.6) g.spin = true; if (Math.abs(gap(g.ma)) > .15) { g.ma = a; g.tm = nw; } }
        g.a = a;
      }
'''
open(M, 'w', encoding='utf-8', newline='').write(s[:i] + new + s[j:])
# 種花要種在哪
sub(M, "  function seedDot(k) {", "  /* [S366] 每顆種子標明要種在哪（和 town3d 的 rxCat 同一套分類） */\n  const SITEK = {}; [['山邊', 'owl wind bell down2 down3 odd2 odd4'], ['河邊', 'drop frog sea odd1 down4 down5 odd3'], ['小雞旁', 'chime chick cricket down1'], ['蘑菇旁', 'clock fire odd5']].forEach(a => a[1].split(' ').forEach(k => SITEK[k] = a[0]));\n  function seedDot(k) {")
sub(M, "seedDot(s.k) + SNAME[s.k] + '</button>'", "seedDot(s.k) + SNAME[s.k] + '<small class=\"sdx-at\">' + (SITEK[s.k] || '草地') + '</small></button>'")
sub(M, "{ h: '小鳥飛來了', p: '去找更多聲音，讓小鎮熱鬧起來。' }", "{ h: '小鳥飛來了', p: '別的聲音要種對地方，地圖有標記。' }")

open('css/play.css', 'a', encoding='utf-8').write("\n/* [S366] 種子上的「要種在哪」小標 */\n#seedTray .sdx-seed .sdx-at{margin-left:8px;padding:3px 8px;border-radius:999px;background:rgba(17,17,17,.08);font-size:14px;font-weight:700;white-space:nowrap}\n#seedTray .sdx-seed[aria-pressed=true] .sdx-at{background:#fff}\n")

sub('play.html', 'play.css?v=424', 'play.css?v=425'); sub('play.html', 'var CUR = 534', 'var CUR = 535'); sub('play.html', 'play.main.js?v=534', 'play.main.js?v=535')
sub(M, 'town3d.html?v=438', 'town3d.html?v=439'); sub('town3d.html', 'town3d.js?v=395', 'town3d.js?v=396'); sub('ver.json', '534', '535')

H = '../../../../../Assets/Scripts/PublicHud.cs'
sub(H, "float u = Mathf.Min(Screen.height / 1080f, Screen.width / 1500f) * 1.12f, W = Screen.width, Hh = Screen.height, m = 56f * u;",
"float fit = Mathf.Min(Screen.height / 1080f, Screen.width / 1500f), u = fit * .8f, W = Screen.width, Hh = Screen.height, m = 56f * fit;   // [S366] 卡片縮成原本約七成，邊距不變")
