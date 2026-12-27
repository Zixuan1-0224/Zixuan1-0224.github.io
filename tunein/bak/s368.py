def sub(p, a, b, n=1):
    s = open(p, encoding='utf-8', newline='').read()
    assert s.count(a) == n, (p, a[:70], s.count(a))
    open(p, 'w', encoding='utf-8', newline='').write(s.replace(a, b))
M, T = 'js/play.main.js', 'js/town3d.js'
# play：?move=free 試玩（推哪走哪）
sub(M, "  const TAPW = MVQ === 'disc';\n", "  const TAPW = MVQ === 'disc';\n  const MVF = MVQ === 'free';   /* [S368] 試玩：?move=free＝推哪走哪（以畫面方向為準），原本的網址不變 */\n")
sub(M, "if (CTL.joy) { if (T3) { const g = .55 + .45 * (CTL.joy.p == null ? 1 : CTL.joy.p);", "CTL.fm = MVF ? (CTL.joy && CTL.joy.f < 0 ? 2 : 1) : 0; if (CTL.joy) { if (T3) { const g = MVF ? .4 + .6 * CTL.joy.p : .55 + .45 * (CTL.joy.p == null ? 1 : CTL.joy.p);")
sub(M, "CTL.fwd = CTL.joy.y < -.5 && !CTL.joy.spin ?", "CTL.fwd = (MVF ? CTL.joy.f < 0 : CTL.joy.y < -.5 && !CTL.joy.spin) ?")
sub(M, "gid: CTL.gid || 0, spin: CTL.spin || 0 }, '*')", "gid: CTL.gid || 0, spin: CTL.spin || 0, fm: CTL.fm || 0 }, '*')")
sub(M, "  function mvInit() {\n", """  /* [S368] 推哪走哪：推越遠走越快；只有「從中心直接往正下拉」才是倒退，繞圈經過下方照樣跟著轉 */
  function freeCalc(g, dx, dy, R) {
    const m = Math.min(1, Math.hypot(dx, dy) / R); if (m < .16) { g.mode = null; return { f: 0, t: 0 }; }
    const a = Math.atan2(dx, -dy), aa = Math.abs(a) * 180 / Math.PI;
    if (!g.mode) g.mode = aa >= 145 ? 'back' : 'free'; else if (g.mode === 'back' && aa < 120) g.mode = 'free';
    return { f: g.mode === 'back' ? -1 : 1, t: 0, x: Math.round(Math.sin(a) * 50) / 50, y: Math.round(Math.cos(a) * 50) / 50, p: Math.round(Math.min(1, (m - .16) / .74) * 10) / 10 };
  }
  function mvInit() {
""")
sub(M, "const R = base.offsetWidth * .3; let dx = e.clientX - g.x, dy = e.clientY - g.y; const v = stickCalc(dx, dy, R);", "const R = base.offsetWidth * (MVF ? .34 : .3); let dx = e.clientX - g.x, dy = e.clientY - g.y; const v = MVF ? freeCalc(g, dx, dy, R) : stickCalc(dx, dy, R);")
sub(M, "      if (d < R * .35) g.sw = null;\n", "      if (MVF || d < R * .35) g.sw = null;\n")
sub(M, "/* 位置固定：按哪個方向就往哪走 */\n", "/* 位置固定：按哪個方向就往哪走 */\n      if (MVF && Math.hypot(e.clientX - g.x, e.clientY - g.y) < r.width * .3) { g.x = e.clientX; g.y = e.clientY; }   /* [S368] 按在中間附近：手指落點當中心，一按下不會突然衝出去 */\n")
sub(M, "{ h: '轉個彎', p: '左右推轉彎，往下拉倒退。' },", "{ h: '轉個彎', p: MVF ? '往哪推就往哪走，往正下拉倒退。' : '左右推轉彎，往下拉倒退。' },")
# town
sub(T, "ctl.spin = +d.spin || 0; CTLDBG.n++;", "ctl.spin = +d.spin || 0; ctl.fm = +d.fm || 0; CTLDBG.n++;")
sub(T, "const ctl = { fwd: 0, turn: 0, mx: 0, my: 0, sw: 0, gid: 0, spin: 0 };", "const ctl = { fwd: 0, turn: 0, mx: 0, my: 0, sw: 0, gid: 0, spin: 0, fm: 0 };")
sub(T, """  me.camYaw += wrapA(me.yaw - me.camYaw) * (1 - Math.exp(-Math.min(dt, .1) * 5));
  return me.camYaw;""", """  const d = Math.min(dt, .1), df = wrapA(me.yaw - me.camYaw);
  if (ctl.fm && stickOn()) me.camYaw += ctl.fm === 2 ? df * (1 - Math.exp(-d * 3)) : Math.sin(df) * 1.1 * d;   /* [S368] 推哪走哪：鏡頭只慢慢帶；朝鏡頭走時不翻轉 */
  else if (!ctl.fm || performance.now() - (me.freeT || 0) > 600) me.camYaw += df * (1 - Math.exp(-d * (ctl.fm ? 2.5 : 5)));   /* 放開一下子後才回到背後 */
  return me.camYaw;""")
sub(T, "function stickSteer(dt) {\n", """function freeSteer(dt) {   /* [S368] 試玩 ?move=free：面向＝鏡頭方向＋手指方向，幾乎立刻轉過去 */
  me.spinTo = null; me.tk = 0; me.freeT = performance.now();
  if (me.camYaw == null) me.camYaw = me.yaw;
  if (ctl.fm === 2) { if (Math.abs(ctl.mx) > .25) me.yaw -= 1.1 * ctl.mx * dt; return 1; }
  const df = wrapA(me.camYaw + Math.atan2(ctl.mx, ctl.my) - me.yaw), m = 9 * dt;
  me.yaw += Math.max(-m, Math.min(m, df * (1 - Math.exp(-dt * 16))));
  return 1;
}
function stickSteer(dt) {
  if (ctl.fm) return freeSteer(dt);
""")
sub('play.html', 'var CUR = 536', 'var CUR = 537'); sub('play.html', 'play.main.js?v=536', 'play.main.js?v=537')
sub(M, 'town3d.html?v=440', 'town3d.html?v=441'); sub('town3d.html', 'town3d.js?v=397', 'town3d.js?v=398'); sub('ver.json', '536', '537')
