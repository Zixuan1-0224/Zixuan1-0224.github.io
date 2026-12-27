def load(p): return open(p, encoding='utf-8', newline='').read()
def save(p, s): open(p, 'w', encoding='utf-8', newline='').write(s)
def sub(p, old, new, n=1):
    s = load(p); assert s.count(old) == n, (p, old[:70], s.count(old)); save(p, s.replace(old, new))
J='js/play.main.js'; T='js/town3d.js'; C='css/play.css'
# A 指示改成純文字
sub(J, "const a = Math.abs(I.ang), side = I.ang >= 0 ? '右' : '左'; ang = I.ang; ok = a < .35;", "const a = Math.abs(I.ang), side = I.ang >= 0 ? '右' : '左'; ang = I.ang; ok = a < .35; const way = ok ? '前面' : a > 2.6 ? '後面' : side + '邊';   /* [S364] 不畫箭頭，方向直接用字 */")
sub(J, "'<b>' + (ok ? '前面 ' : '') + I.d + ' 公尺</b>'", "'<b>' + way + ' ' + I.d + ' 公尺</b>'")
sub(J, "say('聲音變小了', '轉個方向，跟著箭頭走。') : say('跟著箭頭走', '嗶聲越快，就越靠近。')", "say('聲音變小了', '換個方向走走看。') : say('照著方向走', '嗶聲越快，就越靠近。')")
sub(J, "say('它躲開了', '跟著箭頭，再靠近一點。')", "say('它躲開了', '再靠近一點。')")
sub(J, "'先跟著箭頭找到聲音。'", "'先照著方向找到聲音。'")
sub(J, "{ h: '跟著箭頭走', p: '走進前面發光的圈。' }", "{ h: '照著方向走', p: '走進前面發光的圈。' }")
sub(T, "'箭頭指向哪裡，聲音就在那個方向。'", "'照著方向走，就能找到聲音。'")
sub(T, "打開下方的探測器，跟著箭頭走吧！", "打開下方的探測器，照著方向走吧！")
# B 探測器沒開不透露位置，卡很久才說
sub(T, "const VOICE = { npc: null, bi: 0, fi: 0, tB: 0, tF: 0, fishC: null };", "const VOICE = { npc: null, bi: 0, fi: 0, tB: 0, tF: 0, fishC: null, found: 0, act: 0 };")
sub(T, "  // [P109] 靜靜聽：探測器關著、站著不動 4 秒，會「隱約」聽到最近聲音的方向（不給距離、不給精確位置）＝關著也有事可做；每 14 秒最多一次，說 5 秒", "  // [S364] 靜靜聽：探測器關著時平常不透露聲音位置；只有 90 秒沒收到聲音、或 45 秒沒任何動作，才「隱約」說一次方向（不給距離），每 60 秒最多一次")
sub(T, "if (me.moving || DET.on || TUT.on || TK.on) VOICE.still = now; else if (now - (VOICE.still || (VOICE.still = now)) > 4000 && now - (VOICE.tQ || 0) > 14000) {", "if (!VOICE.found) VOICE.found = now; if (!VOICE.act || me.moving || DET.on || TUT.on || TK.on || document.hidden) VOICE.act = now; if (!DET.on && !TUT.on && !TK.on && (now - VOICE.found > 90000 || now - VOICE.act > 45000) && now - (VOICE.tQ || 0) > 60000) {")
sub(T, "'隱約聽到' + D[k] + '好像有聲音……打開探測器找找看吧！'", "'隱約聽到' + D[k] + '好像有聲音。'")
sub(T, "o.hop = null; o.got = true; o.tk = performance.now(); SPOT.got[id] = Date.now();", "o.hop = null; o.got = true; o.tk = performance.now(); VOICE.found = o.tk; SPOT.got[id] = Date.now();")
sub(T, "if (g.spot) {   /* [S157]", "if (g.spot) { if (auto && !DET.on) return;   /* [S157]")
sub(T, "if (d > HT.minD + 22 && d > 30 && now - HT.last > 25000) {", "if (DET.on && d > HT.minD + 22 && d > 30 && now - HT.last > 25000) {")
# C 搖桿繞圈＝角色跟著轉
sub(J, "const setJoy = v => { const k = v ? v.f + ',' + v.t + ',' + v.x + ',' + v.y + ',' + v.p : '';", "const setJoy = v => { const k = v ? v.f + ',' + v.t + ',' + v.x + ',' + v.y + ',' + v.p + ',' + v.sw + ',' + v.spin : '';")
sub(J, "      knob.style.transform = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)';\n".replace('\n', '\r\n' if '\r\n' in load(J) else '\n'),
 ("      knob.style.transform = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)';\n"
  "      /* [S364] 沿著邊緣繞圈＝角色跟著轉。從中間直接往下拉才是倒退 */\n"
  "      if (d < R * .35) g.sw = null;\n"
  "      else if (d > R * .7 || g.sw != null) {\n"
  "        const a = Math.atan2(dx, -dy), low = v.y < -.5;\n"
  "        if (g.sw == null) { g.sw = 0; g.n = ++JOYN; g.spin = false; } else { g.sw += Math.atan2(Math.sin(a - g.a), Math.cos(a - g.a)); if (Math.abs(g.sw) >= 1.75 || (low && !g.low && Math.abs(g.sw) >= .7)) g.spin = true; }\n"
  "        g.a = a; g.low = low;\n"
  "      }\n"
  "      if (g.sw != null) { v.sw = Math.round(g.sw * 25) / 25; v.gid = g.n; v.spin = g.spin ? 1 : 0; }\n").replace('\n', '\r\n' if '\r\n' in load(J) else '\n'))
sub(J, "const toTown = o => { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage(o, '*'); } catch (e) {} };\r\n    const setJoy" if '\r\n' in load(J) else "const toTown = o => { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage(o, '*'); } catch (e) {} };\n    const setJoy",
    "const toTown = o => { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage(o, '*'); } catch (e) {} };\r\n    let JOYN = Date.now() % 100000;\r\n    const setJoy" if '\r\n' in load(J) else "const toTown = o => { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage(o, '*'); } catch (e) {} };\n    let JOYN = Date.now() % 100000;\n    const setJoy")
sub(J, "CTL.fwd = CTL.joy.y < -.5 ? -", "CTL.fwd = CTL.joy.y < -.5 && !CTL.joy.spin ? -")
sub(J, "CTL.mx = CTL.joy.x; CTL.my = CTL.joy.y; }", "CTL.mx = CTL.joy.x; CTL.my = CTL.joy.y; CTL.sw = CTL.joy.sw || 0; CTL.gid = CTL.joy.gid || 0; CTL.spin = CTL.joy.spin || 0; }")
sub(J, "CTL.mx = CTL.my = 0; if (CTL.joy) {", "CTL.mx = CTL.my = 0; CTL.sw = CTL.gid = CTL.spin = 0; if (CTL.joy) {")
sub(J, "mx: CTL.mx || 0, my: CTL.my || 0 }, '*')", "mx: CTL.mx || 0, my: CTL.my || 0, sw: CTL.sw || 0, gid: CTL.gid || 0, spin: CTL.spin || 0 }, '*')")
sub(T, "const ctl = { fwd: 0, turn: 0, mx: 0, my: 0 };", "const ctl = { fwd: 0, turn: 0, mx: 0, my: 0, sw: 0, gid: 0, spin: 0 };")
sub(T, "ctl.mx = +d.mx || 0; ctl.my = +d.my || 0; CTLDBG.n++;", "ctl.mx = +d.mx || 0; ctl.my = +d.my || 0; ctl.sw = +d.sw || 0; ctl.gid = +d.gid || 0; ctl.spin = +d.spin || 0; CTLDBG.n++;")
sub(T, "function stickSteer(dt) {", "function stickSteer(dt) {\n  if (ctl.gid && ctl.gid !== me.sgid) { me.sgid = ctl.gid; me.yaw0 = me.yaw; }\n  if (ctl.spin && ctl.gid) {   // [S364] 繞圈：面向跟著手指走，繞一圈角色也轉一圈（小步走）\n    const df = me.yaw0 + ctl.sw - me.yaw; me.yaw += Math.atan2(Math.sin(df), Math.cos(df)) * Math.min(1, dt * 12);\n    return .45;\n  }".replace('\n', '\r\n' if '\r\n' in load(T) else '\n'))
# 樣式
nl = '\r\n' if '\r\n' in load(C) else '\n'
save(C, load(C) + """
/* [S364] 聲音方向：只顯示文字（不要白底、箭頭，看起來才不像按鈕） */
html body .sdx-sh,html body .sdx-sh.sdx-ok,html body .sdx-bd{background:transparent !important;border:0 !important;box-shadow:none !important;padding:0 !important;min-width:0 !important;min-height:0 !important;color:#fff !important;text-shadow:0 1px 2px rgba(20,24,40,.95),0 0 6px rgba(20,24,40,.8),0 0 14px rgba(20,24,40,.55);pointer-events:none}
html body .sdx-sh .sdx-ar,html body .sdx-bd i{display:none !important}
html body .sdx-sh .sdx-tx{text-align:center;justify-items:center}
html body .sdx-sh .sdx-tx b,html body .sdx-sh .sdx-cl,html body .sdx-bd b{color:inherit !important;opacity:1}
html body .sdx-sh .sdx-cl{max-width:18em}
html body .sdx-sh.sdx-ok .sdx-tx b{color:#D9FFC8 !important}
""".replace('\n', nl))
sub('play.html','css/play.css?v=422','css/play.css?v=423')
sub('play.html','js/play.main.js?v=532','js/play.main.js?v=533')
sub('play.html','var CUR = 532','var CUR = 533')
sub('ver.json','532','533')
sub('town3d.html','js/town3d.js?v=394','js/town3d.js?v=395')
sub(J,'town3d.html?v=437','town3d.html?v=438')
t = load('修改指南.md'); nl = '\r\n' if '\r\n' in t else '\n'
save('修改指南.md', t + """
## [S364] v533 方向提示、沒開探測器不透露位置、搖桿繞圈
- 聲音方向提示改成純文字（play.css 末段、play.main.js detHint）。「跟著箭頭」文字一併改掉。
- 探測器關著：90 秒沒收到聲音或 45 秒沒動作才提示方向（town3d.js voiceTick）；自動引路與走偏提醒也要探測器開著。
- 搖桿沿邊緣繞圈，角色跟著轉（play.main.js move()、town3d.js stickSteer）。調整門檻：1.75（約 100 度）。
- 備份：bak/*.s364.bak.*
""".replace('\n', nl))
