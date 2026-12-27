# -*- coding: utf-8 -*-
# [S375] 公螢幕：圓角框左右／上下留白一致；多位玩家的名牌不互相蓋住。用法：python3 -I s375u.py <Assets/Scripts>
import sys, os
root = sys.argv[1]
out = {}
def load(f):
    raw = open(os.path.join(root, f), 'rb').read()
    bom = raw.startswith(b'\xef\xbb\xbf')
    s = raw.decode('utf-8-sig')
    out[f] = [s.replace('\r\n', '\n'), '\r\n' in s, bom]
def sub(f, a, b):
    s = out[f][0]
    assert s.count(a) == 1, (f, a[:70], s.count(a))
    out[f][0] = s.replace(a, b)
for f in ['TuneInHud.cs', 'PublicHud.cs', 'TownReactions.cs', 'WorldTags.cs']:
    load(f)

T = 'TuneInHud.cs'
sub(T, 'vlg.padding = new RectOffset(20, 24, 16, 16);', 'vlg.padding = new RectOffset(22, 22, 16, 16);')
sub(T, 'AddRow(inner, 26, 26, 10, 12, 0f);', 'AddRow(inner, 26, 26, 11, 11, 0f);')
sub(T, 'v.padding = new RectOffset(34, 34, 30, 20);', 'v.padding = new RectOffset(34, 34, 28, 28);   // [S375] 上下留白一樣')
sub(T, 'AddRow(tin, 18, 18, 4, 6, 0f);', 'AddRow(tin, 18, 18, 5, 5, 0f);')
sub(T, 'AddRow(bin, 12, 12, 2, 4, 0f);', 'AddRow(bin, 12, 12, 3, 3, 0f);')

P = 'PublicHud.cs'
sub(P, 'Txt(new Rect(x, r.y + 22f * u, w, 32f * u), label,', 'Txt(new Rect(x, r.y + 20f * u, w, 32f * u), label,')   # [S375] 上下各 24
sub(P, 'Txt(new Rect(x, r.y + 66f * u, w, 46f * u), value,', 'Txt(new Rect(x, r.y + 64f * u, w, 46f * u), value,')
sub(P, 'var bar = new Rect(x, r.y + 124f * u, w, 10f * u);', 'var bar = new Rect(x, r.y + 122f * u, w, 10f * u);')

R = 'TownReactions.cs'
sub(R, 'x + 120f * u, h = 84f * u;', 'x + 106f * u, h = 84f * u;')   # [S375] 左右各 30：30＋圓點 28＋間距 18＋字＋30
sub(R, 'GUI.Label(new Rect(r.x + 36f * u, r.y, r.width, r.height), ban.text, banStyle);', 'GUI.Label(new Rect(r.x + 76f * u * pop, r.y, r.width - 106f * u * pop, r.height), ban.text, banStyle);')

W = 'WorldTags.cs'
sub(W, '''        var seen = new HashSet<string>();
        spawner.EachPing((key, tr, col, questAt) =>''', '''        var seen = new HashSet<string>();
        tagSpots.Clear(); tagSizes.Clear();
        spawner.EachPing((key, tr, col, questAt) =>''')
sub(W, '''            t.root.transform.position = tr.position + Vector3.up * spawner.labelHeight + Vector3.up * Mathf.Sin(Time.time * 2.4f + (key.GetHashCode() & 255) * 0.1f) * 0.05f;
        });''', '''            t.root.transform.position = Unstack(t, tr.position + Vector3.up * spawner.labelHeight) + Vector3.up * Mathf.Sin(Time.time * 2.4f + (key.GetHashCode() & 255) * 0.1f) * 0.05f;
        });''')
sub(W, '''    // [S153] 兩位玩家互相打招呼偵測''' if False else '''    void UpdatePingTags()
    {''', '''    // [S375] 好幾個玩家站在一起：後面的名牌往上疊一格，不互相蓋住
    readonly List<Vector3> tagSpots = new List<Vector3>(); readonly List<Vector2> tagSizes = new List<Vector2>();
    Vector3 Unstack(Tag t, Vector3 pos)
    {
        var b = t.mr.localBounds; int lines = 1; foreach (char c in t.text) if (c == '\\n') lines++;
        float lh = b.size.y / lines; var size = new Vector2(b.size.x + lh * 1.7f, b.size.y + lh * 0.95f);
        for (int pass = 0; pass < tagSpots.Count; pass++)
        {
            bool moved = false;
            for (int i = 0; i < tagSpots.Count; i++)
            {
                var q = tagSpots[i]; var s = tagSizes[i];
                float dx = pos.x - q.x, dz = pos.z - q.z, rx = (size.x + s.x) * 0.5f, ry = (size.y + s.y) * 0.5f;
                if (dx * dx + dz * dz < rx * rx && Mathf.Abs(pos.y - q.y) < ry - 0.01f) { pos.y = q.y + ry + 0.04f; moved = true; }
            }
            if (!moved) break;
        }
        tagSpots.Add(pos); tagSizes.Add(size);
        return pos;
    }

    void UpdatePingTags()
    {''')

for f, (s, crlf, bom) in out.items():
    if crlf: s = s.replace('\n', '\r\n')
    open(os.path.join(root, f), 'wb').write((b'\xef\xbb\xbf' if bom else b'') + s.encode('utf-8'))
print('S375 Unity OK')
