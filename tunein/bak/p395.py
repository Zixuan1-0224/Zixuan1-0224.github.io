# [S395] 玩到一半斷線：改用「時間」判斷（約 10 秒連不上就蓋斷線畫面），不再等 60 次失敗
import io
def sub(path, old, new, count=1):
    s = io.open(path, encoding='utf-8', newline='').read()
    n = s.count(old)
    assert n == count, (path, old[:60], n)
    io.open(path, 'w', encoding='utf-8', newline='').write(s.replace(old, new))
P = 'js/play.main.js'
sub(P, "catch (e) { NET.fail = (NET.fail || 0) + 1; if (NET.fail >= 60) { NET.on = false; NET.joined = false; netUi(); } }   // 連續約 10 秒失敗才算斷線（手機網路偶爾卡一下不會把 Unity 畫面關掉）",
       "catch (e) { NET.fail = (NET.fail || 0) + 1; if (!NET.failAt) NET.failAt = Date.now(); if (NET.fail >= 3 && Date.now() - NET.failAt >= 10000) { NET.on = false; NET.joined = false; NET.failAt = 0; netUi(); } }   // [S395] 用時間判斷：連續 10 秒以上都連不上才算斷線（原本等 60 次，實際要 1～3 分鐘）")
sub(P, "      NET.fail = 0;\n      if (s2.roundMs", "      NET.fail = 0; NET.failAt = 0;\n      if (s2.roundMs") if "      NET.fail = 0;\n      if (s2.roundMs" in io.open(P, encoding='utf-8', newline='').read() else sub(P, "      NET.fail = 0;\r\n      if (s2.roundMs", "      NET.fail = 0; NET.failAt = 0;\r\n      if (s2.roundMs")
sub(P, "NET.lastPoll = 0; NET.busy = false; NET.fail = 0; }", "NET.lastPoll = 0; NET.busy = false; NET.fail = 0; NET.failAt = 0; }")
sub(P, "NET.on = true; NET.fail = 0; netUi();", "NET.on = true; NET.fail = 0; NET.failAt = 0; netUi();")
# 版本號
import json
v = json.load(open('ver.json'))['v']; nv = v + 1
sub('ver.json', str(v), str(nv))
sub('play.html', 'var CUR = %d;' % v, 'var CUR = %d;' % nv)
sub('play.html', 'js/play.main.js?v=%d' % v, 'js/play.main.js?v=%d' % nv)
print('OK', v, '->', nv)
