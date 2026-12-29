# [S393] 手機魚跳事件鏡頭太近：拉遠、抬高（河裡、池塘共用同一個鏡頭）
def rd(f): return open(f,'rb').read().decode('utf-8')
def sub(s,a,b):
    assert s.count(a)==1,(a,s.count(a)); return s.replace(a,b)
f='js/town3d.js'; s=rd(f)
s=sub(s,"dist = fj ? 4.2 : 7; camH = fj ? .8 : 1.7; dur = 5500;","dist = fj ? 7.5 : 9; camH = fj ? 2.1 : 2.4; dur = 5500;   /* [S393] 4.2 m 在直向手機上太貼臉、河魚往前跳 4 m 會出框 → 拉到 7.5 m、高 2.1 */")
s=sub(s,"lf = () => U(cx, fj ? 1.0 : .55, cz);","lf = () => U(cx, fj ? .7 : .55, cz);")
s=sub(s,"  let po = null;\n  if (cat === 'chick' || cat === 'mush') {","  let po = cat === 'fish' ? { ks: [1, 1.12, .92] } : null;   /* [S393] 被樹擋住時也不要縮回太近 */\n  if (cat === 'chick' || cat === 'mush') {") if "  let po = null;\n  if (cat === 'chick' || cat === 'mush') {" in s else sub(s,"  let po = null;\r\n  if (cat === 'chick' || cat === 'mush') {","  let po = cat === 'fish' ? { ks: [1, 1.12, .92] } : null;   /* [S393] 被樹擋住時也不要縮回太近 */\r\n  if (cat === 'chick' || cat === 'mush') {")
out={f:s}
def bump(f,a,b): out[f]=sub(out.get(f) or rd(f),a,b)
bump('town3d.html','js/town3d.js?v=410','js/town3d.js?v=411')
bump('js/play.main.js','town3d.html?v=455','town3d.html?v=456')
bump('play.html','js/play.main.js?v=557','js/play.main.js?v=558')
bump('play.html','var CUR = 557;','var CUR = 558;')
bump('ver.json','557','558')
for f,s in out.items(): open(f,'wb').write(s.encode('utf-8'))
print('ok',list(out))
