import os, shutil, sys
ROOT = sys.argv[1]
S = os.path.join(ROOT, 'Assets', 'Scripts')
BAK = os.path.join(ROOT, 'WebServer', 'WebApp', 'client', 'public', 'tunein', 'bak')
out = {}

def load(n):
    if n not in out:
        out[n] = open(os.path.join(S, n), 'rb').read().decode('utf-8')
    return out[n]

def sub(n, a, b):
    s = load(n)
    if '\r\n' in s:
        a = a.replace('\n', '\r\n'); b = b.replace('\n', '\r\n')
    c = s.count(a)
    if c != 1:
        raise SystemExit('%s: expected 1 got %d :: %s' % (n, c, a[:70]))
    out[n] = s.replace(a, b)

# PlayerMove
sub('PlayerMove.cs', "    /// [S1] 外部（WorldTags 帶路／慶祝）要 Blip 立刻重新挑目標\n",
"""    // ───── [S370] 待機示範（AttractDemo）用 ─────
    public static void ClearEventSpots() { evSpots.Clear(); }
    /// 轉向觀眾、停 secs 秒
    public void DemoFace(float secs) { if (!wandering) return; reactT = 0f; hasTarget = false; pauseT = secs; facePlan = true; faceSaid = true; }
    /// 停下、轉向某個地方看 secs 秒（不受 ReactTo 的 6 秒冷卻限制）
    public void DemoLook(Vector3 pos, float secs) { if (!wandering) return; EndFaceCamera(); reactT = secs; reactPos = pos; hasTarget = false; pauseT = 0f; }
    /// p 是不是「走得過去的空地」；是的話 g＝貼地的位置
    public bool DemoSpot(Vector3 p, bool strict, out Vector3 g)
    {
        g = p;
        if (InShop(p)) return false;
        if (area != null)
        {
            Vector3 c = area.transform.position;
            if (Mathf.Abs(p.x - c.x) > area.size.x * 0.5f - 2f || Mathf.Abs(p.z - c.z) > area.size.y * 0.5f - 2f) return false;
        }
        RaycastHit gh;
        if (!Physics.Raycast(p + Vector3.up * 5f, Vector3.down, out gh, 12f, ~0, QueryTriggerInteraction.Ignore)) return false;
        float feet = cc != null ? cc.bounds.min.y : transform.position.y;
        if (gh.normal.y < 0.7f || Mathf.Abs(gh.point.y - feet) > 1.2f || gh.collider.name.ToLower().Contains("water")) return false;
        g = gh.point;
        Vector3 dir = g - transform.position; dir.y = 0f;
        if (AheadBlocked(transform.position, dir, dir.magnitude)) return false;
        if (strict && (NearBad(g, 4f) || InNoCol(g, 1.5f) || NearBuilding(g, 3f) || WidePathBlocked(transform.position, g))) return false;
        return true;
    }

    /// [S1] 外部（WorldTags 帶路／慶祝）要 Blip 立刻重新挑目標
""")

# WorldTags
sub('WorldTags.cs', "    /// [S52] 有人種下聲音：",
"""    // ───── [S370] 待機示範（AttractDemo）用：說話、帶 Blip 走到指定位置 ─────
    public static bool Attract;   // 示範中：Blip 回頭看鏡頭時改說邀請的話
    public void DemoSay(string line, float secs) { if (blipTag != null && blipTag.root != null) Say(line, secs); }
    public void DemoGo(Vector3 pos, Vector3 look, float secs) { if (blip == null) return; StartGuide(pos, look, secs); guideArrived = true; }
    public void DemoHalt() { guidePos = null; guideUntil = 0f; if (blip != null) blip.RepickNow(); }
    public void DemoClear() { DemoHalt(); sayUntil = 0f; }

    /// [S52] 有人種下聲音：""")
sub('WorldTags.cs', "if (Time.time >= sayUntil) Say(FaceLines[UnityEngine.Random.Range(0, FaceLines.Length)], 3.5f); };",
    "if (Time.time >= sayUntil) Say(Attract ? \"掃右下角，一起玩。\" : FaceLines[UnityEngine.Random.Range(0, FaceLines.Length)], 3.5f); };")

# SoundGarden
sub('SoundGarden.cs', "public void PlantLocal(string tr, string label, string hex, int wt, Vector3 worldPos)",
    "public int PlantLocal(string tr, string label, string hex, int wt, Vector3 worldPos, bool events = true)")
sub('SoundGarden.cs', "        var p = Build(d, worldPos);\n        if (p == null) return;\n        plants[d.id] = p; localOrder.Enqueue(d.id);",
    "        var p = Build(d, worldPos);\n        if (p == null) return 0;\n        plants[d.id] = p; localOrder.Enqueue(d.id);")
sub('SoundGarden.cs', "        StartCoroutine(RippleCo(pos, c));\n        TownReactions.OnPlant(tr, pos, false);\n    }\n",
"""        StartCoroutine(RippleCo(pos, c));
        if (events) TownReactions.OnPlant(tr, pos, false);
        return d.id;
    }

    /// [S370] 收掉本機種的花（待機示範用）
    public void RemoveLocal(int id)
    {
        if (id >= 0 || !plants.TryGetValue(id, out var p)) return;
        if (p.wm != null) foreach (var w in p.wm) if (w != null) Destroy(w);
        if (p.root != null) Destroy(p.root);
        plants.Remove(id);
    }
""")

# SoundSpotView
sub('SoundSpotView.cs', "    void Awake()\n",
"""    /// [S370] 待機示範用的聲音球：外觀和玩家找的聲音點一樣，只是本機擺著看、不算分
    public static GameObject DemoBall(Vector3 ground, AudioClip clip)
    {
        var go = new GameObject("DemoSoundBall"); go.transform.position = ground;
        var d = go.AddComponent<DemoOrb>(); d.ground = ground;
        d.height = inst != null ? inst.hoverHeight : 1.2f; d.size = (inst != null ? inst.orbSize : 0.84f) * 1.15f;
        var ho = new GameObject("halo").AddComponent<SpriteRenderer>(); ho.transform.SetParent(go.transform, false);
        ho.sprite = inst != null ? inst.haloSprite : null; ho.color = new Color(1f, 0.95f, 0.7f, 0.45f); ho.sortingOrder = 4; d.halo = ho.transform;
        var sh = Shader.Find("TuneIn/SoundOrb3D");
        if (sh != null)
        {
            var bg = GameObject.CreatePrimitive(PrimitiveType.Sphere); var bc = bg.GetComponent<Collider>(); if (bc != null) Destroy(bc);
            bg.transform.SetParent(go.transform, false);
            var mr = bg.GetComponent<MeshRenderer>(); d.mat = new Material(sh); d.mat.SetVector("_Rim", new Vector4(0.98f, 0.85f, 0.54f, 1f)); d.mat.SetVector("_Tint", new Vector4(1f, 1f, 1f, 1f));
            mr.sharedMaterial = d.mat; mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; mr.receiveShadows = false; mr.sortingOrder = 5; d.ball = bg.transform;
        }
        else
        {
            var sr = new GameObject("orb").AddComponent<SpriteRenderer>(); sr.transform.SetParent(go.transform, false); sr.sprite = BallSprite("env"); sr.sortingOrder = 5; d.ball = sr.transform;
        }
        if (clip != null)
        {
            var au = go.AddComponent<AudioSource>(); au.clip = clip; au.loop = true; au.spatialBlend = 1f; au.rolloffMode = AudioRolloffMode.Linear;
            au.minDistance = 2f; au.maxDistance = 25f; au.volume = 0.5f; au.Play();
        }
        d.Tick();
        return go;
    }

    void Awake()
""")
s = load('SoundSpotView.cs')
nl = '\r\n' if '\r\n' in s else '\n'
out['SoundSpotView.cs'] = s.rstrip() + nl + """
/// [S370] 示範聲音球的動畫：彈出、上下浮動、面向鏡頭
public class DemoOrb : MonoBehaviour
{
    public Vector3 ground; public float height = 1.2f, size = 0.97f; public Transform ball, halo; public Material mat;
    float born = -1f;
    void Update() { Tick(); }
    public void Tick()
    {
        if (born < 0f) born = Time.time;
        float age = Time.time - born, k = Mathf.Clamp01(age / 0.5f), pop = 1f + 2.7f * Mathf.Pow(k - 1f, 3f) + 1.7f * Mathf.Pow(k - 1f, 2f);
        transform.position = ground + Vector3.up * (height + Mathf.Sin(Time.time * 1.9f) * 0.14f);
        var cam = Camera.main; if (cam != null) transform.rotation = cam.transform.rotation;
        float wob = Mathf.Sin(Time.time * 3f) * 0.045f;
        if (ball != null) ball.localScale = new Vector3(1f + wob, 1f - wob, 1f) * size * Mathf.Max(0.01f, pop);
        if (halo != null) halo.localScale = Vector3.one * 3.3f * (1f + Mathf.Sin(Time.time * 2.6f) * 0.1f) * Mathf.Max(0.01f, pop);
        if (mat != null) mat.SetFloat("_Night", 1f - Mathf.SmoothStep(0f, 1f, WeatherFx.TodDayS));
    }
    void OnDestroy() { if (mat != null) Destroy(mat); }
}
""".replace('\n', nl)

# PublicHud
sub('PublicHud.cs', "        else if (any) DrawBreak(u, W, m);\n",
    "        else if (any) DrawBreak(u, W, m);\n        else if (AttractDemo.ShowCard) DrawScan(u, W, Hh, m);   // [S370] 沒人玩：右下角一張 QR 小卡（示範在小鎮裡演）\n")
sub('PublicHud.cs', "    // [S344] 上排兩張卡同一個樣子、",
"""    // [S370] 右下角 QR 小卡
    Texture2D qr;
    void DrawScan(float u, float W, float Hh, float m)
    {
        if (qr == null) qr = AttractDemo.MakeQr();
        int k = Mathf.Max(3, Mathf.RoundToInt(AttractDemo.QrPixels * (Hh / 1080f) / qr.width));   // 每一格用整數像素，掃起來才清楚
        float q = k * qr.width, pad = 20f * u, th = 44f * u;
        const string title = "掃我，加入小鎮。";
        float w = Mathf.Max(q, TxtW(title, FLabel, u)) + pad * 2f, h = pad + q + 10f * u + th + pad * .5f;
        var r = new Rect(Mathf.Round(W - m - w), Mathf.Round(Hh - m - h), w, h);
        CardAt(r, CardC, u, Rad * u);
        GUI.DrawTexture(new Rect(Mathf.Round(r.x + (w - q) * .5f), Mathf.Round(r.y + pad), q, q), qr, ScaleMode.StretchToFill, false);
        Txt(new Rect(r.x, r.y + pad + q + 10f * u, w, th), title, FLabel, u, Ink, TextAnchor.MiddleCenter);
    }

    // [S344] 上排兩張卡同一個樣子、""")

# Detector：待機示範時不露出右上角的鍵盤版進度
sub('Detector.cs', "if (!done && !intro && !needTalk && !reportPending && !(hidePromptsForPhone && PingSpawner.Active.Count > 0))",
    "if (!done && !intro && !needTalk && !reportPending && !AttractDemo.ShowCard && !(hidePromptsForPhone && PingSpawner.Active.Count > 0))")

os.makedirs(BAK, exist_ok=True)
for n, s in out.items():
    b = os.path.join(BAK, n[:-3] + '.s370.bak.cs')
    if not os.path.exists(b):
        shutil.copyfile(os.path.join(S, n), b)
    open(os.path.join(S, n), 'wb').write(s.encode('utf-8'))
    print('ok', n)
