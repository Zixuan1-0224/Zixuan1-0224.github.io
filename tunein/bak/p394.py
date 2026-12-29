# [S394] 河魚一閃一閃：游的魚整隻沉到水面下（壓扁一點），拿掉切過魚身的白圈、尾波和暗影
def rd(f): return open(f,'rb').read().decode('utf-8')
def sub(s,a,b):
    assert s.count(a)==1,(a,s.count(a)); return s.replace(a,b)
f='js/town3d.js'; s=rd(f)
s=sub(s,"inner.scale.setScalar(1.9 / len);\n" if "inner.scale.setScalar(1.9 / len);\n" in s else "inner.scale.setScalar(1.9 / len);",
      ("inner.scale.setScalar(1.9 / len); g.userData.top = Math.max(.3, bb.max.y * 1.9 / len);   /* [S394] 魚的高度（原點到背頂），沉水用 */\n" if "inner.scale.setScalar(1.9 / len);\n" in s else "inner.scale.setScalar(1.9 / len); g.userData.top = Math.max(.3, bb.max.y * 1.9 / len);"))
# 河裡游的魚
s=sub(s,"let y = f.wy + FSH.sub + Math.sin(now / 300 + f.ph) * .012;",
      "let y = f.wy + FSH.sub + Math.sin(now / 300 + f.ph) * .012; if (!f.cue && f.g.userData.top) { y = f.wy - f.g.userData.top * .45 - .08 + Math.sin(now / 300 + f.ph) * .012; f.g.scale.y = .45; }   /* [S394] 整隻在水面下（原本一大半浮出水面） */")
s=sub(s,"f.sh.visible = !!WATER.on;\n    if (f.rt >= 0)" if "f.sh.visible = !!WATER.on;\n    if (f.rt >= 0)" in s else "f.sh.visible = !!WATER.on;\r\n    if (f.rt >= 0)",
      "f.sh.visible = !!WATER.on && f.cue;" + ("\n" if "f.sh.visible = !!WATER.on;\n    if (f.rt >= 0)" in s else "\r\n") + "    if (f.rt >= 0)")
s=sub(s,"f.wl.visible = !!WATER.on && k > .02 && !f.cue;","f.wl.visible = false && k > .02;   /* [S394] 魚在水下不該有水面白圈／尾波（切過魚身、忽隱忽現） */")
# 池塘魚
s=sub(s,"const SUBP = -.6; let yy = f.wy + SUBP + Math.sin(now / 300 + f.ph) * .02, pit = 0;",
      "const SUBP = -.6, TOP = f.g.userData.top, under = TOP ? f.wy - TOP * .45 - .08 : f.wy + SUBP; let yy = under + Math.sin(now / 300 + f.ph) * .02, pit = 0, lift = 0;")
s=sub(s,"yy = f.wy + 1.7 * 4 * kj * (1 - kj) - .15; pit = (kj - .5) * 1.4;",
      "lift = Math.max(0, Math.min(1, kj * 6, (1 - kj) * 6)); yy = under + (f.wy + 1.7 * 4 * kj * (1 - kj) - .15 - under) * lift; pit = (kj - .5) * 1.4 * lift;")
s=sub(s,"f.g.position.set(f.x, yy, -f.z);","if (TOP) f.g.scale.y = .45 + .55 * lift;   /* [S394] 平常壓扁沉在水下，跳起來才恢復原形 */\n    f.g.position.set(f.x, yy, -f.z);")
out={f:s}
def bump(f,a,b): out[f]=sub(out.get(f) or rd(f),a,b)
bump('town3d.html','js/town3d.js?v=411','js/town3d.js?v=412')
bump('js/play.main.js','town3d.html?v=456','town3d.html?v=457')
bump('play.html','js/play.main.js?v=558','js/play.main.js?v=559')
bump('play.html','var CUR = 558;','var CUR = 559;')
bump('ver.json','558','559')
for f,s in out.items(): open(f,'wb').write(s.encode('utf-8'))
print('ok',list(out))
