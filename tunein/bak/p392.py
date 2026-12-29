# [S392] 蘑菇走路卡卡：延遲自動調整、停下後起步不跳、拋物跳不中斷、被吸引／回家改成用走的
import sys
def rd(f): return open(f,'rb').read().decode('utf-8')
def sub(s,a,b):
    assert s.count(a)==1,(a,s.count(a)); return s.replace(a,b)
f='js/town3d.js'; s=rd(f)
# 1) 蘑菇快照：停著時記下時間，起步時從那一刻開始補間
s=sub(s,"if (!ls || Math.abs(r[2] - ls.x) + Math.abs(r[3] - ls.y) + Math.abs(r[4] - ls.z) > 1e-3 || Math.abs(r[5] - ls.r) > .05) { const tt = ACT.tS || now; sn.push({ t: ls && tt <= ls.t ? ls.t + 1 : tt, x: r[2], y: r[3], z: r[4], r: r[5] }); if (sn.length > 8) sn.shift(); } }",
      "const tt = ACT.tS || now; if (!ls || Math.abs(r[2] - ls.x) + Math.abs(r[3] - ls.y) + Math.abs(r[4] - ls.z) > 1e-3 || Math.abs(r[5] - ls.r) > .05) { if (ls && ls.h > ls.t && ls.h < tt) sn.push({ t: ls.h, x: ls.x, y: ls.y, z: ls.z, r: ls.r }); const le = sn[sn.length - 1]; sn.push({ t: le && tt <= le.t ? le.t + 1 : tt, x: r[2], y: r[3], z: r[4], r: r[5] }); while (sn.length > 8) sn.shift(); } else ls.h = tt; }")
# 2) 移動中的蹦跳不要跳到一半被切掉
s=sub(s,"L2.t > P2.t && now - L2.t < 700 &&","L2.t > P2.t && now - L2.t < ACT.dl + 250 &&")
# 3) 被聲音花吸引、走回原位：限制速度，不再 0.1 秒滑過去
s=sub(s,"st.x += (tx - st.x) * k; st.y += (ty - st.y) * k; st.z += (tz - st.z) * k; st.ry += dr * k;\n    const done",
      "let kx = k; if (lost || st.lure || !(st.sn && st.sn.length)) { const D = Math.hypot(tx - st.x, tz - st.z), vk = st.lure || 'home'; if (st.vk !== vk) { st.vk = vk; st.v = Math.max(3, D / 2.2); } kx = D > st.v * dt ? st.v * dt / D : 1; } else st.vk = null;   /* [S392] 用走的 */\n    st.x += (tx - st.x) * kx; st.y += (ty - st.y) * k; st.z += (tz - st.z) * kx; st.ry += dr * k;\n    const done")
# 4) 播放延遲跟著實際收到資料的間隔調整（450～1000 毫秒）
s=sub(s,"tS = now - age; ACT.tS = tS;",
      "tS = now - age; ACT.tS = tS;\n    if (j && j.a) { const gap = now - (ACT.rx || now); ACT.rx = now; if (gap > 0 && gap < 1500) { const want = Math.min(1000, Math.max(450, gap + 250)); ACT.dl += want > ACT.dl ? Math.min(12, want - ACT.dl) : -Math.min(3, ACT.dl - want); } }   /* [S392] 網路慢就多緩衝一點，順了再慢慢縮回 */")
# 5) 實驗一號、小雞同樣處理起步
s=sub(s,"if (!ls || Math.abs(p.x - ls.x) + Math.abs(p.z - ls.z) > 1e-3 || Math.abs(trN - ls.r) > 1e-3) { if (ls && Math.hypot(p.x - ls.x, p.z - ls.z) > 25) sn.length = 0; sn.push({ t: ls && tS <= ls.t ? ls.t + 1 : tS, x: p.x, y: p.y, z: p.z, r: trN }); if (sn.length > 8) sn.shift(); }",
      "if (!ls || Math.abs(p.x - ls.x) + Math.abs(p.z - ls.z) > 1e-3 || Math.abs(trN - ls.r) > 1e-3) { if (ls && Math.hypot(p.x - ls.x, p.z - ls.z) > 25) sn.length = 0; else if (ls && ls.h > ls.t && ls.h < tS) sn.push({ t: ls.h, x: ls.x, y: ls.y, z: ls.z, r: ls.r }); const le = sn[sn.length - 1]; sn.push({ t: le && tS <= le.t ? le.t + 1 : tS, x: p.x, y: p.y, z: p.z, r: trN }); while (sn.length > 8) sn.shift(); } else ls.h = tS;")
out={f:s}
def bump(f,a,b): out[f]=sub(out.get(f) or rd(f),a,b)
bump('town3d.html','js/town3d.js?v=409','js/town3d.js?v=410')
bump('js/play.main.js','town3d.html?v=454','town3d.html?v=455')
bump('play.html','js/play.main.js?v=556','js/play.main.js?v=557')
bump('play.html','var CUR = 556;','var CUR = 557;')
bump('ver.json','556','557')
for f,s in out.items(): open(f,'wb').write(s.encode('utf-8'))
print('ok',list(out))
