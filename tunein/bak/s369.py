def sub(p, a, b, n=1):
    s = open(p, encoding='utf-8-sig' if False else 'utf-8', newline='').read()
    if '\r\n' in s: a = a.replace('\n', '\r\n'); b = b.replace('\n', '\r\n')
    assert s.count(a) == n, (p, a[:70], s.count(a))
    open(p, 'w', encoding='utf-8', newline='').write(s.replace(a, b))
M, T, V = 'js/play.main.js', 'js/town3d.js', '../../../../../tunein-server/tunein-server.js'
PS, TL = '../../../../../Assets/Scripts/PingSpawner.cs', '../../../../../Assets/Scripts/TownLink.cs'
# 新操作設成預設
sub(M, "const MVF = MVQ === 'free';   /* [S368] 試玩：?move=free＝推哪走哪（以畫面方向為準），原本的網址不變 */", "const MVF = TMV && MVQ !== 'steer' && !/[?&]t3=0/.test(location.search);   /* [S369] 預設＝推哪走哪（以畫面方向為準）；?move=steer 回到舊的轉向式 */")
# 手機把面向與動作一起回報
sub(T, "let lastPost = 0, inflight = false, lastDt = 0;", "let lastPost = 0, inflight = false, lastDt = 0, lastM = -1, lastH = 0;")
sub(T, "  if (!PID || inflight || (now - lastPost < 250 * PK && dtNow === lastDt)) return; lastPost = now; lastDt = dtNow; inflight = true;", "  const mNow = !me.moving ? 0 : SM.f < 0 ? 3 : (SM.tgt || 0) > 1.05 ? 2 : 1;   /* [S369] 0 站著／1 走／2 跑／3 倒退 */\n  const turned = now - lastPost >= 140 && Math.abs(wrapA(me.yaw - lastH)) > .25;\n  if (!PID || inflight || (now - lastPost < 250 * PK && dtNow === lastDt && mNow === lastM && !turned)) return; lastPost = now; lastDt = dtNow; lastM = mNow; lastH = me.yaw; inflight = true;")
sub(T, "y: +my.toFixed(1), dt: dtNow }) }).finally", "y: +my.toFixed(1), dt: dtNow, m: mNow, h: +Math.atan2(-Math.cos(me.yaw) * 290, Math.sin(me.yaw) * 320).toFixed(2) }) }).finally")
# 伺服器轉給公螢幕
sub(V, "    if (ctls[pid] && Date.now() - ctls[pid].t < CTL_TTL) return send(200, { ok: true, ignored: 'unity' });", "    if (b.m !== undefined) { p.mv = Math.max(0, Math.min(3, b.m | 0)) + 1; p.hd = Number(b.h) || 0; p.mvAt = Date.now(); }   /* [S369] 面向與動作（mv 1 站／2 走／3 跑／4 倒退） */\n    if (ctls[pid] && Date.now() - ctls[pid].t < CTL_TTL) return send(200, { ok: true, ignored: 'unity' });")
sub(V, "x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, quest:", "x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, mv: (p.mv && Date.now() - (p.mvAt || 0) < 2500) ? p.mv : 0, hd: p.hd || 0, quest:")
# Unity
sub(TL, "public int dn; public int dt; public string gt; }", "public int dn; public int dt; public string gt; public int mv; public float hd; }")
sub(TL, "Mathf.Min(pollSeconds, 0.4f)", "Mathf.Min(pollSeconds, 0.25f)")
sub(PS, "public float chaseV, moveSm;", "public float chaseV, moveSm; public int mv; public float hd;")
sub(PS, "            if (it.go != null) { tuneOf[it.go.transform] = pl.tn; detOnOf[it.go.transform] = pl.dt; }   // [S52][S289]\n", "            if (it.go != null) { tuneOf[it.go.transform] = pl.tn; detOnOf[it.go.transform] = pl.dt; }   // [S52][S289]\n            it.mv = pl.mv; it.hd = pl.hd;   // [S369] 手機回報的動作（0＝沒資料、1 站、2 走、3 跑、4 倒退）與面向\n")
sub(PS, "Mathf.Max(dist * 2.5f, 0f));", "Mathf.Max(dist * (it.mv > 0 ? 4f : 2.5f), 0f));")
sub(PS, """        if (dist > 0.35f && flat.sqrMagnitude > 0.0001f)   // [S77t] 到站前 0.35 m 內不再轉向（避免在目標點附近來回抖）
            t.rotation""", """        if (it.mv > 0)
        {
            // [S369] 面向跟手機一樣（倒退時不轉身）。hd 是手機地圖座標上的角度，用和位置相同的比例換成場景方向
            Vector2 asz; AreaCenter(out asz);
            Vector3 face = new Vector3(Mathf.Cos(it.hd) / 320f * asz.x, 0f, Mathf.Sin(it.hd) / 290f * asz.y * (flipZ ? -1f : 1f));
            if (face.sqrMagnitude > 0.0001f) t.rotation = Quaternion.RotateTowards(t.rotation, Quaternion.LookRotation(face), turnSpeed * Time.deltaTime);
        }
        else if (dist > 0.35f && flat.sqrMagnitude > 0.0001f)   // [S77t] 到站前 0.35 m 內不再轉向（避免在目標點附近來回抖）
            t.rotation""")
sub(PS, "if (it.stuckT > 1.2f) { it.target = t.position; it.stuckT = 0f; wantS = 0f; }   // 卡住超過 1.2 秒：放棄這個目標，原地站好\n", "if (it.stuckT > 1.2f) { it.target = t.position; it.stuckT = 0f; wantS = 0f; }   // 卡住超過 1.2 秒：放棄這個目標，原地站好\n        else if (it.mv >= 2) wantS = Mathf.Max(wantS, 0.6f);   // [S369] 手機在走：兩次回報之間不要忽走忽停（原地踏步由 CalmWalkAnim 收掉）\n")
sub(PS, "DriveRun(it, wantS > 0f ? it.moveSm : 0f);", "DriveRun(it, wantS <= 0f ? 0f : it.mv == 3 ? Mathf.Max(it.moveSm, runSpeed + 0.1f) : it.mv > 0 ? Mathf.Min(it.moveSm, runStopSpeed - 0.1f) : it.moveSm);   // [S369] 走／跑照手機按的")
sub('play.html', 'var CUR = 537', 'var CUR = 538'); sub('play.html', 'play.main.js?v=537', 'play.main.js?v=538')
sub(M, 'town3d.html?v=441', 'town3d.html?v=442'); sub('town3d.html', 'town3d.js?v=398', 'town3d.js?v=399'); sub('ver.json', '537', '538')
