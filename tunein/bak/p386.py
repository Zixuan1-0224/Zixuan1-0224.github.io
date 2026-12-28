import sys
R=sys.argv[1]
def patch(f,pairs):
    s=open(R+'/'+f,'rb').read().decode('utf-8')
    for a,b,n in pairs:
        assert s.count(a)==n,(f,a[:70],s.count(a)); s=s.replace(a,b)
    open(R+'/'+f,'wb').write(s.encode('utf-8'))
s=open(R+'/js/play.main.js','rb').read().decode('utf-8'); nl='\r\n' if '\r\n' in s else '\n'
BOX=r"""    window.__tlog = add;
    /* [S386] 黑盒子：每秒存一次「狀態＋最後幾次點擊」（只存在這支手機）。當機重開後，網址加 ?debug=1 看上一次停在哪 */
    const KEY = 'tunein.box', HANG = 'tunein.hang';
    const rd = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const hms = t => new Date(t).toLocaleTimeString('zh-TW', { hour12: false });
    const prev = rd(KEY);
    if (prev && !prev.end) { try { localStorage.setItem(HANG, JSON.stringify(prev)); } catch (e) {} }   // 上一次沒有正常離開＝當掉或被強制關閉：另外留一份
    const rec = { t0: Date.now(), t: Date.now(), end: 0, st: '', perf: '', taps: [], log: LOG };
    const get = (k, f) => { try { const v = f(); return v ? k + '=' + v + ' ' : ''; } catch (e) { return ''; } };
    const save = () => { rec.t = Date.now(); rec.st = get('教學完', () => S.tutDone ? 1 : '') + get('對話', () => S.talkOn ? 1 : '') + get('調頻', () => TN.on ? TN.mode : '') + get('清單開', () => TR.open ? 1 : '') + get('引導', () => GDE.on ? 1 : '') + get('本輪結束', () => S.ended ? 1 : ''); try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch (e) {} };
    const name = el => { if (!el || !el.tagName) return '?'; const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : ''; return el.tagName.toLowerCase() + (el.id ? '#' + el.id : c ? '.' + c : ''); };
    const tap = (e, w) => { rec.taps.push(hms(Date.now()) + ' ' + w + name(e.target)); if (rec.taps.length > 6) rec.taps.shift(); save(); };
    document.addEventListener('pointerdown', e => tap(e, ''), true);
    window.addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'perf') rec.perf = '畫質lv' + d.lv + ' fps' + d.fps; });
    window.addEventListener('pagehide', () => { rec.end = 1; save(); });
    document.addEventListener('visibilitychange', () => { rec.end = document.hidden ? 1 : 0; save(); });
    setInterval(() => { try { const f = document.querySelector('iframe'), d = f && f.contentDocument; if (d && !d.__box) { d.__box = 1; d.addEventListener('pointerdown', e => tap(e, '小鎮 '), true); } } catch (e) {} save(); }, 1000);
    if (dbg) {
      const h = rd(HANG), b = document.createElement('pre');
      b.style.cssText = 'position:fixed;left:6px;top:6px;z-index:99;margin:0;max-width:92vw;font:12px/1.5 monospace;background:rgba(17,17,17,.9);color:#fff;padding:8px;border-radius:10px;white-space:pre-wrap;pointer-events:none';
      b.textContent = h ? '上次沒正常結束 ' + hms(h.t0) + '–' + hms(h.t) + '（' + Math.round((h.t - h.t0) / 60000) + ' 分鐘）\n狀態：' + (h.st || '一般走動') + ' ' + (h.perf || '') + '\n最後點擊：\n' + (h.taps || []).join('\n') + '\n紀錄：\n' + (h.log || []).join('\n') : '沒有當機紀錄';
      const put = () => { document.body.appendChild(b); setTimeout(() => b.remove(), 30000); };   // 30 秒後收掉，才不會一直擋畫面
      if (document.body) put(); else addEventListener('DOMContentLoaded', put);
    }
"""
BOX=BOX.replace('\n',nl)
patch('js/play.main.js',[
 ('    window.__tlog = add;'+nl,BOX,1),
 ('      while (now >= TN.nb) {','      if (now - TN.nb > TN.iv * 2) TN.nb = now;   /* [S386] 切出去再回來：不要一次補播幾百聲節拍 */'+nl+'      while (now >= TN.nb) {',1),
])
patch('play.html',[("CUR = 550","CUR = 551",1),("play.main.js?v=550","play.main.js?v=551",1)])
patch('ver.json',[("550","551",1)])
