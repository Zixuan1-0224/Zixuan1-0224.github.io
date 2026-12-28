import sys, os, re

WEB = sys.argv[1]
SCR = sys.argv[2] if len(sys.argv) > 2 else None
out = {}

def load(p):
    b = open(p, 'rb').read()
    return b.decode('utf-8')

def sub(p, old, new, count=1):
    s = out.get(p) if p in out else load(p)
    if '\r\n' in s:
        old = old.replace('\n', '\r\n'); new = new.replace('\n', '\r\n')
    n = s.count(old)
    assert n == count, (os.path.basename(p), old[:80], n)
    out[p] = s.replace(old, new)

PM = os.path.join(WEB, 'js/play.main.js')
T3 = os.path.join(WEB, 'js/town3d.js')
PH = os.path.join(WEB, 'play.html')
TH = os.path.join(WEB, 'town3d.html')
VJ = os.path.join(WEB, 'ver.json')

# ── 1. 平板轉址時，原頁面的主程式不要跑（避免多一個幽靈玩家） ──
sub(PM, "(function () {\n  'use strict';\n", "(function () {\n  'use strict';\n  if (window.__toFrame) return;   /* [S387] 正在轉到平板版面：這一頁不連線 */\n")

# ── 2. 跳過教學＝功能全開、不再跳任何教學 ──
sub(PM, "跳過後，直接開始探索。", "跳過後，功能全部打開。")
sub(PM, "    try { localStorage.removeItem('tunein.ungate'); } catch (e) {} FI.seen.run = 1; fiSave();   /* [S367] 跳過＝跳過教學，不是一次全開：功能照樣用到才出現 */\n",
"""    /* [S387] 跳過＝當作已經學過：功能全部打開，之後不再跳「新功能」卡、按鍵說明、交朋友教學（取代 S367 的逐步解鎖） */
    try { localStorage.setItem('tunein.ungate', '1'); localStorage.setItem('tunein.keyintro4', '1'); } catch (e) {}
    try { if (FI.k) fiClose(false); FI_LIST.forEach(it => { if (it.k !== 'hi') FI.seen[it.k] = 1; }); fiSave(); } catch (e) {}
    try { ['m', 'q', 'plant', 'run', 's', 'mapSeen'].forEach(k => { GU.u[k] = 1; }); GU.fresh = {}; guSave(); $$('.sdx-new').forEach(b => b.classList.remove('sdx-new')); KI.done = true; } catch (e) {}
""")
sub(PM, "toast('已跳過教學，開始探索吧', 'ok', 2800);", "toast('功能全開了，開始探索吧', 'ok', 2800);")
sub(PM, "try { sessSave(); } catch (x) {} tmN = null; tutTick();\n  }",
        "try { sessSave(); } catch (x) {} tmN = null; tutTick();\n    try { if (!FRT.st) frtSet('off'); lkTick(); } catch (e) {}   /* 'off'＝不教交朋友，但第一次交到朋友的獎勵照給 */\n  }")
# 下一位玩家（同一支手機／展場平板）從頭教學時，把「跳過」留下的設定一起清掉
sub(PM, "  function guReset() { try { localStorage.removeItem('tunein.ui');",
        "  function guReset() { try { if (localStorage.getItem('tunein.ungate') === '1') { localStorage.removeItem('tunein.keyintro4'); localStorage.removeItem('tunein.frt'); FRT.st = ''; KI.done = false; } } catch (e) {} try { localStorage.removeItem('tunein.ui');")

# ── 3. 交換／收集聲音時 Blip 走到旁邊（不隱藏） ──
sub(T3, "function blipFrame(dt) {\n  if (!BLIP || !BLIP.init || !BLIP.obj.visible) return;\n",
"""function blipAside(x, z, cur) {   /* [S387] 交換聲音／收集聲音時，Blip 站到旁邊（回傳要去的位置；不用讓就回 null） */
  if (!me) return null; let cx = me.x, cz = me.z, fx, fz, R;
  if (RIT.on) { const o = others[RIT.pid]; if (!o) return null; fx = o.x - me.x; fz = o.z - me.z; cx = (me.x + o.x) / 2; cz = (me.z + o.z) / 2; R = 6.5; }
  else if (DET.on) { fx = Math.sin(me.yaw); fz = Math.cos(me.yaw); R = 4.5; }
  else return null;
  if (Math.hypot(x - cx, z - cz) >= R) return null;
  const L = Math.hypot(fx, fz) || 1; let nx = -fz / L, nz = fx / L; if ((cur.x - cx) * nx + (cur.z - cz) * nz < 0) { nx = -nx; nz = -nz; }
  return [cx + nx * R, cz + nz * R];
}
function blipFrame(dt) {
  if (!BLIP || !BLIP.init || !BLIP.obj.visible) return;
""")
sub(T3, "  const a = Math.min(1, dt * 10); BLIP.x += (BLIP.tx - BLIP.x) * a; BLIP.z += (BLIP.tz - BLIP.z) * a;\n  let d = BLIP.tyaw - BLIP.yaw;",
"""  const as = blipAside(BLIP.tx, BLIP.tz, BLIP); let walkY = null;
  if (as || BLIP.back) {   /* [S387] 用走的過去／走回來，不瞬間跳位置 */
    const gx = as ? as[0] : BLIP.tx, gz = as ? as[1] : BLIP.tz, ex = gx - BLIP.x, ez = gz - BLIP.z, ed = Math.hypot(ex, ez), st = Math.min(ed, dt * 5);
    if (ed > .05) { BLIP.x += ex / ed * st; BLIP.z += ez / ed * st; }
    BLIP.back = !!as || ed > .6; if (ed > .4) walkY = Math.atan2(ex, ez);
  } else { const a = Math.min(1, dt * 10); BLIP.x += (BLIP.tx - BLIP.x) * a; BLIP.z += (BLIP.tz - BLIP.z) * a; }
  let d = (walkY === null ? BLIP.tyaw : walkY) - BLIP.yaw;""")
sub(T3, "setAnim(BLIP.obj, BLIP.mvCur ? 'walk' : 'idle'); u.mixer.update(dt); }\n}", "setAnim(BLIP.obj, BLIP.mvCur || walkY !== null ? 'walk' : 'idle'); u.mixer.update(dt); }\n}")
sub(T3, "if (!BLIP) return; const say = BLIP.srv || BLIP.loc || '';", "if (!BLIP) return; const say = RIT.on ? '' : BLIP.srv || BLIP.loc || '';")
# 網頁自己的帶路 Blip：靠近聲音點時站到玩家旁邊，不擋在前面；交換聲音時讓開、泡泡先收起來
sub(T3, "const C = [[al, 3], [al, -3], [al, 5.5], [al, -5.5], [al * .5, 0], [-2, 2.5], [-2, -2.5]], at =", "const C = show && dd < 7 ? [[0, 3.8], [0, -3.8], [-2, 2.8], [-2, -2.8]] : [[al, 3], [al, -3], [al, 5.5], [al, -5.5], [al * .5, 0], [-2, 2.5], [-2, -2.5]], at =")
sub(T3, "    const px = b.goal[0], pz = b.goal[1], ex = px - b.x,", "    const as = blipAside(b.goal[0], b.goal[1], b); if (as) b.goal = as; if (b.tag) b.tag.visible = !RIT.on;\n    const px = b.goal[0], pz = b.goal[1], ex = px - b.x,")
sub(T3, "guideSay(GD.ok ? (GD.none", "if (!RIT.on) guideSay(GD.ok ? (GD.none")
sub(T3, "blip: BLIP && BLIP.obj.visible ? BLIP.say || '' : ''", "blip: BLIP && BLIP.obj.visible && !RIT.on ? BLIP.say || '' : ''")
sub(T3, "if (!BLIP || !BLIP.obj.visible || BLIP.srv || !me) return '';", "if (!BLIP || !BLIP.obj.visible || BLIP.srv || !me || RIT.on) return '';")
sub(T3, "if (BLIP && BLIP.obj.visible) {   // Blip：離 6 公尺內", "if (BLIP && BLIP.obj.visible && !RIT.on) {   // Blip：離 6 公尺內")

# ── 4. 平板：play.html 轉到 tablet.html ──
sub(PH, '<meta charset="utf-8">',
"""<meta charset="utf-8"><script>/* [S387] 平板：改成中間一支「手機」的版面（網址加 ?frame=0 關閉、?frame=1 強制開） */(function(){try{if(window.self!==window.top)return;var q=location.search;if(/[?&]frame=0/.test(q))return;if(/[?&]frame=1/.test(q)||(matchMedia('(pointer: coarse)').matches&&Math.min(screen.width,screen.height)>=600)){window.__toFrame=1;location.replace('tablet.html'+q+location.hash)}}catch(e){}})();</script>""")

# ── 版本號 ──
sub(PH, 'var CUR = 551;', 'var CUR = 552;')
sub(PH, 'js/play.main.js?v=551', 'js/play.main.js?v=552')
sub(TH, 'js/town3d.js?v=406', 'js/town3d.js?v=407')
sub(PM, 'town3d.html?v=450', 'town3d.html?v=451', load(PM).count('town3d.html?v=450'))
sub(VJ, '551', '552')

# ── Unity ──
if SCR:
    TL, WT, EX, PMV = [os.path.join(SCR, n) for n in ('TownLink.cs', 'WorldTags.cs', 'Exp1Wander.cs', 'PlayerMove.cs')]
    sub(TL, "    [Serializable] public class Snapshot { public TalkInfo[] talks;",
            "    [Serializable] public class XsInfo { public int id; public string a, b, an, bn, st; }   // [S387] 手機上進行中的聲音交換（invite／pick／go／done）\n    [Serializable] public class Snapshot { public XsInfo[] xs; public TalkInfo[] talks;")
    # WorldTags：拜訪只找閒晃的人
    sub(WT, "string pid = PingSpawner.PidOf(t); if (string.IsNullOrEmpty(pid)) continue;\n            float d = Vector3.Distance(blip.transform.position, t.position); if (d > 70f) continue;",
            "string pid = PingSpawner.PidOf(t); if (string.IsNullOrEmpty(pid)) continue;\n            if (PlayerBusy.Is(pid)) continue;   // [S387] 交換／收集聲音中的不打擾，只找閒晃的人\n            float d = Vector3.Distance(blip.transform.position, t.position); if (d > 70f) continue;")
    sub(WT, "if (visTarget == null || !visTarget.gameObject.activeInHierarchy || PingSpawner.IsPending(visTarget)) { EndVisit(false); return; }\n",
            "if (visTarget == null || !visTarget.gameObject.activeInHierarchy || PingSpawner.IsPending(visTarget)) { EndVisit(false); return; }\n        if (PlayerBusy.Is(visPid)) { EndVisit(false); visNextAt = now + 6f; return; }   // [S387] 他開始忙了：走開，晚點找別人\n")
    sub(WT, "\"你在找聲音嗎？我在旁邊看～\"", "\"嗨～要一起找聲音嗎？\"")
    sub(WT, "\"你停在這裡聽呢～\"", "\"你在發呆嗎？我陪你一下～\"")
    sub(WT, "    Transform tuneTarget; int tuneLast; float tuneReactAt, tuneSayAt;\n    void UpdateTuneBuddy()\n    {\n",
            "    Transform tuneTarget; int tuneLast; float tuneReactAt, tuneSayAt;\n    public bool tuneBuddy = false;   // [S387] 預設關：原本 Blip 會走到調頻中的玩家旁邊陪聽，會擋到他的鏡頭\n    void UpdateTuneBuddy()\n    {\n        if (!tuneBuddy) { tuneTarget = null; tuneLast = 0; return; }\n")
    sub(WT, "            StartGuide(celeb.position + away.normalized * 2.4f, celeb.position, 9f);\n            Say(\"哇，收集夠了！\\u266A\", 4f); guideNextAt = Time.time + 20f; return;",
            "            blip.Hop(); Say(\"哇，收集夠了！\\u266A\", 4f); guideNextAt = Time.time + 20f; return;   // [S387] 原地祝賀，不跑過去擋鏡頭")
    sub(WT, "Vector3 away = blip.transform.position - celeb.position; away.y = 0f; if (away.sqrMagnitude < 0.01f) away = Vector3.back;\n", "")
    sub(WT, "if (dn < DotsGoal && idle == null && Time.time - pStill[key] >= GuideIdleSec) idle = tr;",
            "if (dn < DotsGoal && idle == null && Time.time - pStill[key] >= GuideIdleSec && !PlayerBusy.Is(key)) idle = tr;")
    sub(WT, "        Vector3 away = blip.transform.position - hit.position; away.y = 0f; if (away.sqrMagnitude < 0.01f) away = Vector3.back;\n        StartGuide(hit.position + away.normalized * 2.2f, hit.position, 6f);\n", "        blip.Hop();   // [S387] 原地一起唱，不跑到玩家旁邊\n")
    sub(WT, "if (away.magnitude > 60f) return;   // 太遠就不特地跑\n",
            "if (away.magnitude > 60f) return;   // 太遠就不特地跑\n        Vector3 who; if (PlayerBusy.Near(flowerPos, PlayerBusy.Keep, out who)) { PlayerMove.AddEventSpot(flowerPos); return; }   // [S387] 種花的人還在旁邊：等他走了再去看\n")
    sub(WT, "if (NearestPing(blip.transform.position, 6f) != null)", "Vector3 bf; if (!PlayerBusy.Near(blip.transform.position, 6f, out bf) && NearestPing(blip.transform.position, 6f) != null)")
    sub(WT, "blipTag.root.SetActive(show && !TalkFacing.Busy(blip.transform));", "Vector3 bz; blipTag.root.SetActive(show && !TalkFacing.Busy(blip.transform) && !PlayerBusy.Near(blip.transform.position, PlayerBusy.Keep, out bz));   // [S387] 旁邊有人在忙：泡泡不跳出來")
    # PlayerMove：靠太近就走開、挑目標避開忙的人
    sub(PMV, "        if (reactT > 0f)   // [P93] 看向新種的花",
             "        Vector3 busyFrom;   // [S387] 旁邊有人在交換／收集聲音：走開，不擋鏡頭\n        if (Time.time >= awayNextAt && PlayerBusy.Near(transform.position, PlayerBusy.Keep, out busyFrom))\n        {\n            awayNextAt = Time.time + 2f; Vector3 away;\n            if (PickAway(busyFrom, out away)) { wanderTarget = away; hasTarget = true; legT = 0f; progT = 0f; progPos = transform.position; pauseT = 0f; reactT = 0f; facePlan = false; avoidT = 0f; EndFaceCamera(); }\n        }\n        if (reactT > 0f)   // [P93] 看向新種的花")
    sub(PMV, "    bool PickWanderTarget()\n    {\n",
             "    float awayNextAt;\n    bool PickAway(Vector3 from, out Vector3 p)   // [S387] 往忙的玩家反方向找一塊空地\n    {\n        p = transform.position; Vector3 dir = transform.position - from; dir.y = 0f; if (dir.sqrMagnitude < 0.01f) dir = -transform.forward; dir.Normalize();\n        foreach (float a in new[] { 0f, 45f, -45f, 90f, -90f, 135f, -135f })\n        {\n            Vector3 q = transform.position + Quaternion.Euler(0f, a, 0f) * dir * 8f;\n            if (InShop(q)) continue;\n            if (area != null) { Vector3 c = area.transform.position; if (Mathf.Abs(q.x - c.x) > area.size.x * 0.5f - 2f || Mathf.Abs(q.z - c.z) > area.size.y * 0.5f - 2f) continue; }\n            RaycastHit gh; if (!Physics.Raycast(q + Vector3.up * 5f, Vector3.down, out gh, 12f, ~0, QueryTriggerInteraction.Ignore)) continue;\n            q.y = gh.point.y;\n            if (Physics.CheckSphere(q + Vector3.up * 0.9f, 0.9f, ~0, QueryTriggerInteraction.Ignore) || InNoCol(q, 1f)) continue;\n            Vector3 other; if (PlayerBusy.Near(q, PlayerBusy.Keep, out other)) continue;\n            p = q; return true;\n        }\n        return false;\n    }\n\n    bool PickWanderTarget()\n    {\n")
    sub(PMV, "if (bp.HasValue && !InShop(bp.Value)) { wanderTarget = bp.Value; return true; } }",
             "Vector3 bz; if (bp.HasValue && !InShop(bp.Value) && !PlayerBusy.Near(bp.Value, PlayerBusy.Keep, out bz)) { wanderTarget = bp.Value; return true; } }")
    sub(PMV, "            if (InShop(p)) continue;\n            if (area != null)\n", "            if (InShop(p)) continue;\n            Vector3 pz; if (PlayerBusy.Near(p, PlayerBusy.Keep + 1f, out pz)) continue;   // [S387]\n            if (area != null)\n")
    sub(PMV, "int bi = evSpots.Count - 1; Vector4 sp = evSpots[bi]; evSpots.RemoveAt(bi);",
             "int bi = evSpots.Count - 1; Vector4 sp = evSpots[bi];\n        Vector3 ez; if (PlayerBusy.Near(new Vector3(sp.x, sp.y, sp.z), PlayerBusy.Keep + 1f, out ez)) return null;   // [S387] 那裡還有人在忙：晚點再去\n        evSpots.RemoveAt(bi);")
    # 實驗一號：玩家忙完才過去、靠太近就走開
    sub(EX, "        if (visT > 0f)   // [S80a] 被叫去找剛收聲音的玩家\n        {\n",
            "        bool visiting = visT > 0f && !PlayerBusy.Is(visTarget);   // [S387] 玩家還在忙：先不過去，等他忙完（最多等 40 秒）\n        if (visT > 0f && !visiting) { visWait += dt; if (visHas) { visHas = false; hasTarget = false; } if (visWait > 40f) { visT = 0f; visTarget = null; } }\n        else visWait = 0f;\n        if (visiting)   // [S80a] 被叫去找剛收聲音的玩家\n        {\n")
    sub(EX, "        if (pauseT > 0f)\n        {\n            pauseT -= dt; moveSpeed = 0f;",
            "        Vector3 busyFrom;   // [S387] 旁邊有人在交換／收集聲音：走開\n        if (!visiting && Time.time >= awayNextAt && PlayerBusy.Near(transform.position, PlayerBusy.Keep - 1f, out busyFrom))\n        {\n            awayNextAt = Time.time + 2f; Vector3 away = transform.position - busyFrom; away.y = 0f; if (away.sqrMagnitude < 0.01f) away = -Front;\n            target = transform.position + Quaternion.Euler(0f, Random.Range(-40f, 40f), 0f) * away.normalized * 6f; hasTarget = true; legT = 0f; blockedT = 0f; pauseT = 0f;\n        }\n\n        if (pauseT > 0f)\n        {\n            pauseT -= dt; moveSpeed = 0f;")
    sub(EX, "float walkSpeed = (visT > 0f ? happySpeed * 2.2f", "float walkSpeed = (visiting ? happySpeed * 2.2f")
    sub(EX, "    Transform talkT; float talkUntil;", "    float visWait, awayNextAt;   // [S387]\n    Transform talkT; float talkUntil;")

for p, s in out.items():
    open(p, 'wb').write(s.encode('utf-8'))
    print('ok', os.path.relpath(p, os.path.dirname(WEB)))
