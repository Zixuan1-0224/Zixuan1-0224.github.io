import re
def rd(f): return open(f,'rb').read().decode('utf-8')
def sub(s,a,b,f):
    assert s.count(a)==1,(f,a,s.count(a)); return s.replace(a,b)
out={}
f='js/town3d.js'; s=rd(f)
s=sub(s,"kind: 'frog', h: 4, r: 1.2, obj: g, m: { visible: false } });",
 "kind: 'frog', h: 4, r: 1.2, obj: g, m: { visible: false, getWorldPosition: v => { g.getWorldPosition(v); v.y += 3; return v; } } });",f)
s=sub(s,"postMove(now); checkNear();","postMove(now); try { checkNear(); } catch (e) { if (fr % 300 === 0) console.warn('[near]', e); }   /* [S391] 找附近居民出錯也不能讓整個畫面停住 */",f)
out[f]=s
def bump(f,a,b):
    s=out.get(f) or rd(f); out[f]=sub(s,a,b,f)
bump('town3d.html','js/town3d.js?v=408','js/town3d.js?v=409')
bump('js/play.main.js','town3d.html?v=453','town3d.html?v=454')
bump('play.html','js/play.main.js?v=555','js/play.main.js?v=556') if 'js/play.main.js?v=555' in rd('play.html') else bump('play.html','js/play.main.js?v=554','js/play.main.js?v=556')
bump('play.html','var CUR = 555;','var CUR = 556;')
bump('ver.json','555','556')
for f,s in out.items(): open(f,'wb').write(s.encode('utf-8'))
print('ok',list(out))
