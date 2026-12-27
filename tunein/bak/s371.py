# S371：QR 卡文字、公螢幕文字一次一句、泡泡/橫幅/標籤統一樣式、NPC「聊天中」提示
import sys, os, shutil, io
root = sys.argv[1]
S = os.path.join(root, "Assets", "Scripts")
B = os.path.join(root, "WebServer", "WebApp", "client", "public", "tunein", "bak")
files = {}
def load(n):
    if n not in files:
        with io.open(os.path.join(S, n), encoding="utf-8", newline="") as f: t = f.read()
        files[n] = [t, "\r\n" in t]
    return files[n]
def sub(n, old, new):
    f = load(n)
    if f[1]: old, new = old.replace("\n", "\r\n"), new.replace("\n", "\r\n")
    c = f[0].count(old)
    if c != 1: sys.exit("找不到唯一段落 %s (%d): %s" % (n, c, old[:80]))
    f[0] = f[0].replace(old, new)

# 1) QR 卡
sub("PublicHud.cs", '"掃我，加入小鎮。"', '"掃 QR Code 加入！"')
sub("PublicHud.cs", '"這一輪結束了　小鎮準備下一輪"', '"這一輪結束了，馬上再開始！"')

# 2) TalkFacing：記下「哪個角色正在被聊」
sub("TalkFacing.cs", "    bool holdingGranny;\n", """    bool holdingGranny;
    PlayerMove blip;

    /// [S371] 目前有人在聊的角色（公螢幕的「聊天中」提示用）。pid＝先開口的人，n＝同一個角色有幾位
    public struct Talking { public Transform npc; public string pid; public int n; }
    public static readonly List<Talking> Chats = new List<Talking>();
    public static bool Busy(Transform npc)
    {
        for (int i = 0; i < Chats.Count; i++) if (Chats[i].npc == npc) return true;
        return false;
    }
    Transform NpcOf(string who)
    {
        if (who == "flower") return RowanReactions.RowanNpc;
        if (who == "house") return GrandmaTalk.Npc;
        if (who == "frog") return FrogAnimDriver.Npc;
        if (who != "blip") return null;
        if (blip == null) blip = FindFirstObjectByType<PlayerMove>();
        return blip != null ? blip.transform : null;
    }
    static void Add(Transform npc, string pid)
    {
        if (npc == null) return;
        for (int i = 0; i < Chats.Count; i++) if (Chats[i].npc == npc) { var c = Chats[i]; c.n++; Chats[i] = c; return; }
        Chats.Add(new Talking { npc = npc, pid = pid, n = 1 });
    }
""")
sub("TalkFacing.cs", 'static void Boot() { partner.Clear(); ', 'static void Boot() { partner.Clear(); Chats.Clear(); ')
sub("TalkFacing.cs", "partner.Clear(); exp1Live.Clear();\n", "partner.Clear(); exp1Live.Clear(); Chats.Clear();\n")
sub("TalkFacing.cs", "exp1Live.Add(tk.pid); e.TalkWith(ping);\n", "exp1Live.Add(tk.pid); e.TalkWith(ping); Add(e.transform, tk.pid);\n")
sub("TalkFacing.cs", "else if (!partner.ContainsKey(tk.who)) partner[tk.who] = ping;\n",
    "else { if (!partner.ContainsKey(tk.who)) partner[tk.who] = ping; Add(NpcOf(tk.who), tk.pid); }\n")

# 3) WorldTags：台詞改短句、一次一句、聊天中提示
W = "WorldTags.cs"
sub(W, '"咦？剛剛是不是有個\\n平常聽不到的聲音溜過去了？", "你也是來幫小鎮找聲音的嗎？\\n我們一起豎起耳朵吧！", "聽說老鼠奶奶連超高頻的\\n聲音都聽得見，好厲害喔。"',
       '"剛剛有聲音溜過去了嗎？", "你也是來找聲音的嗎？一起豎起耳朵吧！", "老鼠奶奶的耳朵超厲害！"')
sub(W, '"哇，你也調到這個頻率了！\\n這朵花跟你的顏色好配喔！"', '"哇，你也調到了！這朵花和你好配！"')
sub(W, '"現在的小鎮靜悄悄的，\\n我們一起幫它找點聲音吧。"', '"小鎮現在好安靜。一起找點聲音吧！"')
sub(W, '"好多沒聽過的聲音疊在一起，\\n小鎮現在好熱鬧喔！"', '"好多聲音疊在一起。小鎮好熱鬧喔！"')
sub(W, '"歡迎來到小鎮！每一個調清楚的\\n聲音，都能在這裡種成一朵花喔。", "那棵大樹曬著太陽，好像發出低低\\n的聲音，要不要靠近聽聽看？", "我們店旁邊的花朵耳朵其實很靈喔，\\n要不要靠近調調看它們的頻率？", "偶爾抬頭看看天空吧，\\n聽說風吹過時，也會有自己的旋律喔。"',
       '"歡迎來到小鎮！聲音可以種成花喔。", "大樹好像在低低唱歌。靠近聽聽看？", "花朵的耳朵很靈喔。要不要調調看？", "抬頭看看天空吧。風也有自己的旋律喔。"')
sub(W, '"我們老鼠的耳朵呀，從小就能\\n聽見草地和泥地底的敲擊聲呢。", "今天草地有點乾，你靠近一點聽聽看，\\n小草是不是在啵啵叫呀？", "雨後土裡濕濕的，蘑菇們好像\\n正在地下發出滴答聲聊天呢。", "蹲下來聽聽腳邊的泥土吧，\\n底下好像有小鄰居正在敲敲打打。"',
       '"老鼠的耳朵很靈喔。地底聲也聽得到。", "草地有點乾呢。小草是不是在啵啵叫？", "雨後土裡濕濕的。蘑菇在滴答聊天呢。", "蹲下來聽聽泥土吧。底下有小鄰居喔。"')
sub(W, '"咕嚕……今天的水面很平靜，\\n適合發呆，也適合聽聲音。", "浮標旁邊一直冒出細細的聲響……\\n不是魚咬鉤，你幫我聽聽看？"',
       '"咕嚕……今天水面好平靜。很適合聽聲音。", "浮標旁有細細的聲音。你幫我聽聽看？"')

# 分頁：遇到 。！？ 後面還有字，就換下一顆泡泡
sub(W, "        MaterialPropertyBlock mpb;\n", """        MaterialPropertyBlock mpb;
        // [S371] 一次只顯示一句
        static readonly System.Text.RegularExpressions.Regex Cut = new System.Text.RegularExpressions.Regex(@"(?<=[。！？!?])\\s*(?=\\p{L})");
        string[] pages; float pageStart, pageSecs;
        public float Speak(string line, float secs)
        {
            pages = Cut.Split(line); pageSecs = pages.Length > 1 ? Mathf.Max(2.6f, secs * 0.7f) : secs; pageStart = Time.time;
            Set(pages[0], Ink, new Color(0.988f, 0.988f, 0.988f));
            return pageSecs * pages.Length;
        }
        public void Turn()
        {
            if (pages == null || pages.Length < 2) return;
            int i = Mathf.Min(pages.Length - 1, (int)((Time.time - pageStart) / pageSecs));
            if (text != pages[i]) Set(pages[i], Ink, bgCol);
        }
""")
sub(W, "        if (npc == null) { if (tag != null && tag.root != null) tag.root.SetActive(false); return; }\n",
"""        if (npc == null || TalkFacing.Busy(npc))   // [S371] 玩家正在聊：收起閒聊泡泡，只留「聊天中」
        {
            if (tag != null && tag.root != null) tag.root.SetActive(false);
            until = 0f; if (npc != null) next = Time.time + 6f; return;
        }
""")
sub(W, 'if (Time.time >= until && near && Time.time >= next) { tag.Set(lines[idx++ % lines.Length], Ink, new Color(0.988f, 0.988f, 0.988f)); until = Time.time + 6f; next = until + UnityEngine.Random.Range(8f, 14f); }\n',
       'if (Time.time >= until && near && Time.time >= next) { until = Time.time + tag.Speak(lines[idx++ % lines.Length], 6f); next = until + UnityEngine.Random.Range(8f, 14f); }\n        tag.Turn();\n')
sub(W, 'void Say(string line, float secs) { blipTag.Set(line, Ink, new Color(0.988f, 0.988f, 0.988f)); sayUntil = Time.time + secs; nextSayAt = Mathf.Max(nextSayAt, Time.time + secs + 6f); }',
       'void Say(string line, float secs) { float d = blipTag.Speak(line, secs); sayUntil = Time.time + d; nextSayAt = Mathf.Max(nextSayAt, Time.time + d + 6f); }')
sub(W, "        blipTag.root.SetActive(show);\n", "        if (show) blipTag.Turn();\n        blipTag.root.SetActive(show && !TalkFacing.Busy(blip.transform));\n")
sub(W, "        NpcBubble(ref frogTag, FrogAnimDriver.Npc, FrogLines, ref frogI, ref frogUntil, ref frogNext);\n",
       "        NpcBubble(ref frogTag, FrogAnimDriver.Npc, FrogLines, ref frogI, ref frogUntil, ref frogNext);\n        UpdateTalkTags();\n")
sub(W, "    // NPC 頭頂氣泡：有 Ping 走近", """    // ---- [S371] 玩家正在跟角色說話：頭上只顯示「和 ○○ 聊天中」，不放對話內容 ----
    readonly Dictionary<Transform, Tag> talkTags = new Dictionary<Transform, Tag>();
    readonly Dictionary<Transform, float> talkHeight = new Dictionary<Transform, float>();
    readonly List<Transform> talkGone = new List<Transform>();
    static readonly string[] Dots = {
        "<color=#1F1F1F>•</color><color=#1F1F1F40>••</color>",
        "<color=#1F1F1F40>•</color><color=#1F1F1F>•</color><color=#1F1F1F40>•</color>",
        "<color=#1F1F1F40>••</color><color=#1F1F1F>•</color>" };

    void UpdateTalkTags()
    {
        talkGone.Clear(); foreach (var k in talkTags.Keys) talkGone.Add(k);
        var ps = TownLink.Players;
        for (int i = 0; i < TalkFacing.Chats.Count; i++)
        {
            var c = TalkFacing.Chats[i]; if (c.npc == null) continue;
            talkGone.Remove(c.npc);
            Tag t; if (!talkTags.TryGetValue(c.npc, out t) || t.root == null) { t = Make(0.028f); talkTags[c.npc] = t; }
            string nm = "玩家"; Color pc = new Color(0.671f, 0.882f, 0.984f);
            for (int j = 0; j < ps.Length; j++)
            {
                var p = ps[j]; if (p == null || p.pid != c.pid) continue;
                if (!string.IsNullOrEmpty(p.name)) nm = p.name.Replace("<", "").Replace(">", "");
                Color h; if (!string.IsNullOrEmpty(p.hex) && ColorUtility.TryParseHtmlString(p.hex, out h)) pc = h;
                break;
            }
            if (nm.Length > 6) nm = nm.Substring(0, 6);
            string text = "和 " + nm + (c.n > 1 ? " 等 " + c.n + " 人" : "") + " 聊天中  " + Dots[(int)(Time.time * 2.5f) % 3];
            if (t.text != text) t.Set(text, Ink, Color.Lerp(pc, new Color(0.988f, 0.988f, 0.988f), 0.75f));   // 底色帶一點玩家色，和頭上名牌對得起來

            float up;
            if (!talkHeight.TryGetValue(c.npc, out up))
            {
                up = 2.5f;
                if (blip == null || c.npc != blip.transform)
                {
                    var rs = c.npc.GetComponentsInChildren<Renderer>();
                    if (rs.Length > 0) { var bb = rs[0].bounds; foreach (var r in rs) bb.Encapsulate(r.bounds); up = bb.max.y + 0.6f - c.npc.position.y; }
                }
                talkHeight[c.npc] = up;
            }
            Vector3 pos = c.npc.position; float y = pos.y + up;
            foreach (var kv in pingTags)   // 玩家名牌就在旁邊：提示往上讓一格，不疊在一起
            {
                if (kv.Value.root == null) continue;
                Vector3 d = kv.Value.root.transform.position - pos;
                if (d.x * d.x + d.z * d.z < 6.25f) y = Mathf.Max(y, kv.Value.root.transform.position.y + 0.9f);
            }
            t.root.transform.position = new Vector3(pos.x, y, pos.z);
        }
        foreach (var k in talkGone) { Kill(talkTags[k]); talkTags.Remove(k); }
    }

    // NPC 頭頂氣泡：有 Ping 走近""")

# 4) 示範台詞：一次一句
sub("AttractDemo.cs", '"聽！那邊有聲音。"', '"那邊有聲音！"')
sub("AttractDemo.cs", '"換你來！掃右下角。"', '"換你來！掃右下角的 QR Code。"')

# 5) 泡泡／橫幅／花朵標籤統一樣式
T = "TownReactions.cs"
sub(T, 'if (banStyle == null) banStyle = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Bold,',
       'if (banStyle == null) banStyle = new GUIStyle(GUI.skin.label) { font = Resources.Load<Font>("HuninnFont"), alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Normal,')
sub(T, "        if (font == null) font = Font.CreateDynamicFontFromOSFont(",
       '        if (font == null) font = Resources.Load<Font>("HuninnFont");   // [S371] 和其他名牌同一套字\n        if (font == null) font = Font.CreateDynamicFontFromOSFont(')
sub(T, "tm.fontStyle = FontStyle.Bold; tm.color = Plum;", "tm.fontStyle = FontStyle.Normal; tm.color = new Color(0.122f, 0.122f, 0.122f);")
sub(T, "bgSr.color = Cream;", "bgSr.color = new Color(0.988f, 0.988f, 0.988f, 0.97f);")
sub(T, '"這附近沒有小雞…走近雞窩種種看"', '"走近雞窩再種種看！"')
sub(T, '"蘑菇太遠了…走近蘑菇種種看"', '"走近蘑菇再種種看！"')
sub(T, '"這裡沒有水…去河邊種種看"', '"走到水邊再種種看！"')
sub(T, '"山太遠了…走近一點種種看"', '"走近山邊再種種看！"')
sub("SoundGarden.cs", "if (tagStyle == null) tagStyle = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Bold,",
       'if (tagStyle == null) tagStyle = new GUIStyle(GUI.skin.label) { font = Resources.Load<Font>("HuninnFont"), alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Normal,')

# 6) 收音提示框：改白卡黑字，開發訊息只寫進 Console
A = "SoundSeeder.cs"
sub(A, 'Say("還沒下載 AI 模型：Tools > TuneIn > 下載聲音 AI 模型", 6f);', 'Debug.LogWarning("[SoundSeeder] 還沒下載 AI 模型：Tools > TuneIn > 下載聲音 AI 模型"); Say("現在聽不到，請找工作人員。", 6f);')
sub(A, 'Say("辨識失敗，看 Console");', 'Say("聽不出來，再試一次。");')
sub(A, 'Say("場景裡找不到 Blip 或 SoundGarden");', 'Debug.LogWarning("[SoundSeeder] 場景裡找不到 Blip 或 SoundGarden"); Say("現在種不了，請找工作人員。");')
sub(A, "        style.normal.textColor = Color.white;\n", "        style.normal.textColor = new Color(0.067f, 0.067f, 0.067f);\n")
sub(A, "        GUI.DrawTexture(r, Texture2D.whiteTexture, ScaleMode.StretchToFill, true, 0f, new Color(0f, 0f, 0f, 0.6f), 0f, r.height * 0.5f);\n",
"""        GUI.DrawTexture(new Rect(r.x, r.y + 5f * u, r.width, r.height), Texture2D.whiteTexture, ScaleMode.StretchToFill, true, 0f, new Color(0f, 0f, 0f, 0.13f), 0f, r.height * 0.5f);
        GUI.DrawTexture(r, Texture2D.whiteTexture, ScaleMode.StretchToFill, true, 0f, new Color(0.988f, 0.988f, 0.988f), 0f, r.height * 0.5f);
""")

# 7) 舊版鍵盤模式的提示不出現在公螢幕（按 F2 可叫回來）
D = "Detector.cs"
sub(D, "&& !AttractDemo.ShowCard && !(hidePromptsForPhone && PingSpawner.Active.Count > 0))", "&& !AttractDemo.ShowCard && !HideHints)")
sub(D, "if (done && doneTimer > 0.8f && !PhoneMode)", "if (done && doneTimer > 0.8f && !PhoneMode && !HideHints)")
sub(D, 'if (noticeTimer > 0f && notice != "" && !PhoneMode)', 'if (noticeTimer > 0f && notice != "" && !PhoneMode && !HideHints)')

# 全部找到才寫入
for n, (t, _) in files.items():
    bak = os.path.join(B, n[:-3] + ".s371.bak.cs")
    if not os.path.exists(bak): shutil.copy2(os.path.join(S, n), bak)
for n, (t, _) in files.items():
    with io.open(os.path.join(S, n), "w", encoding="utf-8", newline="") as f: f.write(t)
print("OK", sorted(files))
