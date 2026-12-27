# S372：公螢幕「對話」只顯示三個跳動的點（沒人玩的示範引導句照舊）
import sys, os, shutil, io
root = sys.argv[1]
P = os.path.join(root, "Assets", "Scripts", "WorldTags.cs")
B = os.path.join(root, "WebServer", "WebApp", "client", "public", "tunein", "bak")
with io.open(P, encoding="utf-8", newline="") as f: t = f.read()
crlf = "\r\n" in t
def sub(old, new):
    global t
    if crlf: old, new = old.replace("\n", "\r\n"), new.replace("\n", "\r\n")
    c = t.count(old)
    if c != 1: sys.exit("找不到唯一段落 (%d): %s" % (c, old[:80]))
    t = t.replace(old, new)

# 名牌多一種「三個點」的樣子
sub("        public void Fit()\n        {\n            if (mr == null || bgw[0] == null) return;\n",
"""        // [S372] 正在說話：藏起文字，只留三個輪流跳的點
        public bool typing; Transform[] dot; MaterialPropertyBlock dpb;
        bool FitDots()
        {
            mr.enabled = !typing; if (shadow != null) shadow.GetComponent<MeshRenderer>().enabled = !typing;
            if (dot != null) foreach (var x in dot) x.gameObject.SetActive(typing);
            if (!typing) return false;
            if (dot == null) { dot = new Transform[3]; for (int i = 0; i < 3; i++) dot[i] = Quad(root.transform, matD, 1, true); }
            if (mpb == null) mpb = new MaterialPropertyBlock();
            mpb.SetColor("_Color", new Color(bgCol.r, bgCol.g, bgCol.b, 0.97f));
            foreach (var x in bgw) { x.gameObject.SetActive(true); x.GetComponent<MeshRenderer>().SetPropertyBlock(mpb); }
            foreach (var x in bgs) x.gameObject.SetActive(true);
            const float W = 0.95f, H = 0.46f;
            Place(bgw, 0f, 0f, W, H, 0.012f); Place(bgs, H * 0.05f, -H * 0.08f, W, H, 0.016f);
            if (dpb == null) dpb = new MaterialPropertyBlock();
            for (int i = 0; i < 3; i++)
            {
                float p = Mathf.Repeat(Time.time * 1.1f - i * 0.16f, 1f), up = p < 0.45f ? Mathf.Sin(p / 0.45f * Mathf.PI) : 0f;
                dot[i].localPosition = new Vector3((i - 1) * 0.21f, up * 0.08f, 0f); dot[i].localScale = Vector3.one * 0.13f;
                dpb.SetColor("_Color", new Color(0.122f, 0.122f, 0.122f, 0.35f + 0.65f * up));
                dot[i].GetComponent<MeshRenderer>().SetPropertyBlock(dpb);
            }
            return true;
        }
        public void Fit()
        {
            if (mr == null || bgw[0] == null) return;
            if (FitDots()) return;
""")
sub("static Material matW, matS;", "static Material matW, matS, matD;")
sub("        matS = new Material(sh)", "        matD = new Material(matW) { color = Color.white };\n        matS = new Material(sh)")

# 有手機玩家在場：角色說話只冒三個點
sub("        tag.Turn();\n", "        tag.Turn();\n        tag.typing = TownLink.Players.Length > 0;\n")
sub("        blipTag.root.SetActive(show && !TalkFacing.Busy(blip.transform));\n",
    "        blipTag.typing = TownLink.Players.Length > 0;\n        blipTag.root.SetActive(show && !TalkFacing.Busy(blip.transform));\n")

# 對話中提示：拿掉「和 ○○ 聊天中」，只留三個點
a = t.index("    static readonly string[] Dots = {"); b = t.index("    void UpdateTalkTags()")
t = t[:a] + t[b:]
a = t.index('            string nm = "玩家"; Color pc'); b = t.index("            float up;", a)
new = """            Color pc = new Color(0.671f, 0.882f, 0.984f);
            for (int j = 0; j < ps.Length; j++)
            {
                var p = ps[j]; if (p == null || p.pid != c.pid) continue;
                Color h; if (!string.IsNullOrEmpty(p.hex) && ColorUtility.TryParseHtmlString(p.hex, out h)) pc = h;
                break;
            }
            t.typing = true; t.bgCol = Color.Lerp(pc, new Color(0.988f, 0.988f, 0.988f), 0.75f);   // 底色帶一點玩家色

"""
t = t[:a] + (new.replace("\n", "\r\n") if crlf else new) + t[b:]
sub("玩家正在跟角色說話：頭上只顯示「和 ○○ 聊天中」，不放對話內容", "玩家正在跟角色說話：頭上只跳三個點，不放對話內容")

bak = os.path.join(B, "WorldTags.s372.bak.cs")
if not os.path.exists(bak): shutil.copy2(P, bak)
with io.open(P, "w", encoding="utf-8", newline="") as f: f.write(t)
print("OK")
