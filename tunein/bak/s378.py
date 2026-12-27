# -*- coding: utf-8 -*-
# [S378] Unity：頭上一次只顯示一個東西、「？」「！」變清楚。用法：python3 -I s378.py <Assets/Scripts>
import sys, os
cs = sys.argv[1]
out = {}
def load(n):
    p = os.path.join(cs, n)
    raw = open(p, 'rb').read()
    bom = raw.startswith(b'\xef\xbb\xbf')
    s = raw.decode('utf-8-sig')
    out[p] = [s.replace('\r\n', '\n'), '\r\n' in s, bom]
    return p
def sub(p, a, b):
    s = out[p][0]
    assert s.count(a) == 1, (os.path.basename(p), a[:70], s.count(a))
    out[p][0] = s.replace(a, b)

R = load('RowanReactions.cs')
sub(R, '    public static bool OwnsLook {', '    // [S378] 這個居民頭上現在有沒有「？」「！」（有的話 WorldTags 就不再放氣泡）\n    public static bool HasMarker(Transform n) { var r = Instance; return r != null && n != null && ((n == r.npc && r.markShow > 0.01f) || (n == GrandmaTalk.Npc && r.gShow > 0.01f)); }\n    public static bool OwnsLook {')
# 拿掉「？」旁邊一直飄的模糊小泡泡
s = out[R][0]
i = s.index('            puffTimer += dt;')
j = s.index('        else if (marker != null && marker.gameObject.activeSelf)', i)
seg = s[i:j]
k = seg.rindex('        }\n')          # 外層 if (markShow > 0.01f) 的右括號要留著
assert 'NewPuff(softSp' in seg[:k]
out[R][0] = s[:i] + seg[k:] + s[j:]
sub(R, '    float puffTimer;\n', '')
# 圖案：拿掉外圈光暈、底色壓到泛光門檻下、邊框加粗、顏色加深
sub(R, 'Color cream = new Color(1f, 0.973f, 0.918f);', 'Color cream = new Color(0.94f, 0.915f, 0.86f);   // [S378] 太亮會被泛光暈成一團')
sub(R, 'Color pink = question ? new Color(0.68f, 0.76f, 1f) : new Color(1f, 0.67f, 0.745f);', 'Color pink = question ? new Color(0.46f, 0.55f, 0.92f) : new Color(0.93f, 0.46f, 0.61f);')
sub(R, 'Color coral = question ? new Color(0.42f, 0.52f, 1f) : new Color(1f, 0.43f, 0.58f);', 'Color coral = question ? new Color(0.24f, 0.31f, 0.76f) : new Color(0.83f, 0.22f, 0.42f);')
sub(R, 'float inner = Mathf.Clamp01(0.5f - (sd + 0.07f) / px);', 'float inner = Mathf.Clamp01(0.5f - (dMain + 0.09f) / px);   // 尾巴整個用邊框色，不留小白點')
sub(R, 'float glow = sd > 0f ? Mathf.Exp(-sd * 9f) * 0.3f : 0f;\n                float a = Mathf.Max(fill, glow * (1f - fill));', 'float a = fill;   // [S378] 邊緣乾淨，不加光暈\n                if (sd > 0f) c = pink;')
sub(R, 'tex.filterMode = FilterMode.Trilinear; tex.anisoLevel = 4;', 'tex.filterMode = FilterMode.Trilinear; tex.anisoLevel = 4; tex.mipMapBias = -0.5f;')

W = load('WorldTags.cs')
sub(W, 'if (npc == null || TalkFacing.Busy(npc))   // [S371] 玩家正在聊：收起閒聊泡泡，只留「聊天中」',
       'if (npc == null || TalkFacing.Busy(npc) || TownLink.Players.Length > 0 || RowanReactions.HasMarker(npc))   // [S378] 三個點只代表「有人在聊」；有「？」時也不放氣泡')
sub(W, 'var rt = all[i].root; if (rt == null) continue;\n            var tp = rt.transform.position;', 'var rt = all[i].root; if (rt == null || !rt.activeInHierarchy) continue;   // [S378] 藏起來的名牌不佔位置\n            var tp = rt.transform.position;')

for p, (s, crlf, bom) in out.items():
    if crlf: s = s.replace('\n', '\r\n')
    open(p, 'wb').write((b'\xef\xbb\xbf' if bom else b'') + s.encode('utf-8'))
print('S378 OK')
