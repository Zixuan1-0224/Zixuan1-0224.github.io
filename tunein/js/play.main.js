(function () {
  'use strict';
  if (window.__toFrame) return;   /* [S387] 正在轉到平板版面：這一頁不連線 */
  /* [S251] 柔化總輸出：所有接到喇叭（destination）的聲音——合成音效、背景音樂、小鎮音樂、腳步聲——一律先經過一條「舒適鏈」：
     3.2kHz 小凹（最刺耳的存在感頻段 −3dB）→ 5kHz 以上高頻架（−6dB）→ 9kHz 低通 → 軟壓限（防爆音、不突然大聲）。
     不改個別音量；想更柔改 CMF 的數字（gain 越負越柔、lp 越低越悶）。離線分析用的 OfflineAudioContext 不套用。 */
  try {
    const AN = window.AudioNode, CMF = { pk: -4, hs: -10, lp: 5800 };   /* [S320] 有些音效太尖銳：高音削更多（原 -3／-6／9000） */
    if (AN && !AN.prototype.__cmf) {
      AN.prototype.__cmf = true; const oc = AN.prototype.connect, od = AN.prototype.disconnect, M = new WeakMap(), OFF = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const chain = ctx => {
        let m = M.get(ctx); if (m) return m;
        const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2800; pk.Q.value = .8; pk.gain.value = CMF.pk;
        const hs = ctx.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 3800; hs.gain.value = CMF.hs;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = CMF.lp; lp.Q.value = .5;
        const cp = ctx.createDynamicsCompressor(); cp.threshold.value = -9; cp.knee.value = 12; cp.ratio.value = 5; cp.attack.value = .004; cp.release.value = .2;
        oc.call(pk, hs); oc.call(hs, lp); oc.call(lp, cp); oc.call(cp, ctx.destination); M.set(ctx, pk); return pk;
      };
      const map = (self, d) => { try { if (d && d.context && d === d.context.destination && self.context === d.context && !(OFF && d.context instanceof OFF)) return chain(d.context); } catch (e) {} return d; };
      AN.prototype.connect = function (d) { const a = Array.prototype.slice.call(arguments); a[0] = map(this, d); return oc.apply(this, a); };
      AN.prototype.disconnect = function (d) { const a = Array.prototype.slice.call(arguments); if (a.length) a[0] = map(this, d); return od.apply(this, a); };
    }
  } catch (e) {}
  /* ╔══════════════════════════════════════════════════════════════════════╗
   ║ 【目錄｜手機頁邏輯 play.main.js】想改什麼 → 搜尋下面「」裡的字，直接跳到那一區 ║
   ╠══════════════════════════════════════════════════════════════════════╣
   ║ 一輪幾秒／口袋格數／結算秒數 → 「CONFIG」（或改 ui_config.json）               ║
   ║ 居民名字、對話文字（舊）     → 「[P01] 居民」「[P10] 居民對話」                 ║
   ║ 3D 小鎮的對話卡（頁數、按鈕字）→ 「[P27] 3D 小鎮對話卡」                         ║
   ║ 「和○○聊聊天」卡片（出現／文字）→ 「b.id = 't3talk'」                           ║
   ║ 下方「探測器／種花」按鈕文字  → 「[S7] 文字精簡」（探測器）、「class=\"sdx-go big」（種花）║
   ║ 探測器電量／秒數             → 「DET_FULL」「DET_RECH」                        ║
   ║ 收聲音（調頻難度）           → 「[P28] 探測器＋調頻」「TNC」                    ║
   ║ 種花、種花面板               → 「[P15] 聲音種子」                              ║
   ║ 合奏層名稱                   → 「LAYN」                                       ║
   ║ 結算頁／離場卡／再玩一次      → 「[P17] 結局與離場卡」「playAgain」              ║
   ║ 選 Ping 頁（顏色、名字、預覽）→ 「pvCv」「[S7] 選 Ping 頁」（準備中遮罩）       ║
   ║ 開場教學步驟／文字           → 「[P30] 開場教學」「[P92] 教學引導」             ║
   ║ 連線／加入小鎮／輪詢          → 「[P20] 連到小鎮伺服器」                        ║
   ║ 新一輪重置                   → 「[P25] 新一輪重置」                            ║
   ║ 天氣／真實資料對聲音的影響    → 「WXA」                                        ║
   ╚══════════════════════════════════════════════════════════════════════╝ */
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  /* ╔══════════════════════════════════════════════════════════════╗
   ║  【CONFIG 常改的數字】時間、口袋格數等，只改這一區                    ║
   ╚══════════════════════════════════════════════════════════════╝ */
  const CONFIG = {
    roundSec: 1200,        // 一輪幾秒（預設 8 分鐘）。實際以伺服器 roundMs 為準 → 要改請同時改 tunein-server.js 最上面的 ROUND_SEC
    settleSec: 16,        // 「時間到」結算頁停幾秒（伺服器重置時間＝結算＋離場卡，兩邊要一致）
    leaveAutoSec: 30,     // 離場卡幾秒後自動「再玩一次」
    pocket: 2,            // 種子口袋格數
    hideMicListen: true   // true＝小鎮畫面不顯示舊的「收聲音」按鈕（因為不做實體裝置；要恢復舊流程改成 false）
  };
  /* [P00] ui_config.json：同資料夾的設定檔，覆蓋 CONFIG／CSS 變數／額外 CSS（檔案不存在就用內建值） */
  try { const x = new XMLHttpRequest(); x.open('GET', './ui_config.json?' + (Date.now() / 6e4 | 0), false); x.send(); if (x.status === 200) { const J = JSON.parse(x.responseText); window.__UI_CFG = J;
      Object.keys(J.play || {}).forEach(k => { if (k[0] !== '_' && k in CONFIG) CONFIG[k] = J.play[k]; });
      Object.keys(J.css || {}).forEach(k => { if (k.slice(0, 2) === '--') document.documentElement.style.setProperty(k, J.css[k]); });
      if (J.extraCss) { const st = document.createElement('style'); st.textContent = J.extraCss; document.head.appendChild(st); } } } catch (e) {}
  let ROUND_MS = CONFIG.roundSec * 1000; const SETTLE_MS = CONFIG.settleSec * 1000;
  const TH = { low: 450, high: 1200, spread: 2.6, light: 20, heavy: 31, loud: 44, loudQuiet: 32, burst: 450, cont: .72 };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const HUE = { flower: '小莓', house: '小紫', market: '小檸', river: '小藍', lilac: '小葡', sun: '小桃' };   // 名字對應配色：莓紅／淡紫／檸檬黃／藍莓／深紫／淡粉
  let ME = 'flower';
  const ME0 = { x: 150, y: 262 };
  const EMS = [[28, 40], [116, 44], [206, 100], [30, 150], [190, 170], [108, 192], [60, 252], [276, 150], [206, 246], [270, 40]];
  const RES_EM = { flower: 1, house: 2, market: 5, river: 8 };
  const FR = [{ name: '小葵 Ping', col: 'house' }, { name: '小檸', col: 'market' }, { name: '阿藍', col: 'river' }];
  let EM = [];

  /* ═════════ [P01] 居民與副線 ═════════ */
  const N = {
    flower: { id: 'flower', main: 1, name: '花店', who: '花店老闆', x: 70, y: 74, icon: 'lamp', way: '敲', how: '拿手邊的小東西，輕輕敲敲看。', need: '小小一下', fx: '小花開', cls: 'flower',
      own: '以前屋外總是滴滴答答的，花一聽到就會醒來。現在太安靜了，花都不肯開。', ownN: '花店老闆說，以前屋外常有滴答聲。我想找的是：一下一下的聲音。',
      nb: { about: 'market', line: '市集那邊一直有低低的聲音，我都聽習慣了。', note: '花店老闆說，市集那邊有低低的聲音。我想找的是：低低的聲音。' },
      wrong: '花店老闆低頭澆著花：「嗯……好像沒什麼反應。」', h1: '很輕，一下一下的。', h2: '手邊的小東西，敲一下試試。' },
    house: { id: 'house', main: 1, name: '居民家', who: '奶奶', x: 246, y: 64, icon: 'door', way: '疊', how: '找附近的 Ping，一起把聲音疊在一起。', need: '熱鬧一陣', fx: '窗戶亮', cls: 'house',
      own: '孫子們好久沒回來了。以前家裡總是很熱鬧，我一邊織毛線，一邊聽他們聊天。', ownN: '奶奶說，以前家裡很熱鬧。我想找的是：很多聲音，一陣一陣傳來。',
      nb: { about: 'flower', line: '隔壁花店的聲音很小聲，要靠近一點才聽得到。', note: '奶奶說，隔壁花店的聲音很輕。我想：輕輕的。' },
      wrong: '奶奶瞇著眼織毛線：「這個聲音好像不太對，再想想看。」', h1: '很多聲音混在一起，有高有低。', h2: '找幾個人，聊一聊。' },
    market: { id: 'market', main: 1, name: '市集', who: '攤販', x: 150, y: 154, icon: 'bell', way: '調', how: '找一個低低的、一直沒有停下來的聲音。', need: '低低不停', fx: '燈籠亮', cls: 'market',
      own: '嘿，客人。中午最悶了。以前耳邊總有個低低的聲音一直響，我常常聽著聽著就睡著了。', ownN: '攤販說，以前耳邊一直有個聲音。我想找的是：連續不斷的聲音。',
      nb: { about: 'river', line: '河邊的聲音輕輕的，而且一直沒有停，聽著很舒服，睡午覺也剛剛好。', note: '攤販說，河邊的聲音很輕，而且一直沒有停。我想找的是：輕輕的、連續的聲音。' },
      wrong: '攤販趴在桌上打哈欠：「呼……不是這個，我還想睡。」', h1: '很沉，很低，一直轉。', h2: '先站著別動，聽聽看周圍有什麼聲音一直沒有停。' },
    river: { id: 'river', main: 1, name: '河邊', who: '釣魚的人', x: 248, y: 234, icon: 'water', way: '靜', how: '先安靜下來，找一個輕輕的、一直持續的聲音。', need: '悄悄流動', fx: '水紋', cls: 'river',
      own: '噓，小聲一點。以前河水總是輕輕地流著，水聲一有變化，我就知道魚來了。', ownN: '釣魚的人說，以前河水一直響著。我想：連續。',
      nb: { about: 'house', line: '那家人聊天的聲音很有趣，有人聲音高，有人聲音低，全都混在一起。', note: '釣魚的人說，那家人的聲音有高有低。我想找的是：高低不同的聲音。' },
      wrong: '釣魚的人盯著浮標：「魚沒上鉤，不是這個。」', h1: '連在一起的，不會斷。', h2: '安靜下來，仔細聽那個輕輕的、一直持續的聲音。' },
    trav: { id: 'trav', side: 1, name: '路口', who: '旅人', ch: '旅', x: 122, y: 98, icon: 'bell', way: '播', how: '找一個大聲的聲音，再找一個小聲的聲音給他。', fx: '路燈亮', cls: 'market',
      own: '走了這麼久，一路上只聽得到自己的腳步聲。要是能再找到一個大聲的和一個小聲的，聽起來就更有趣了。', ownN: '旅人說，只聽到自己的腳步，想要大聲的和小聲的。我想：一重一輕。',
      wrong: '旅人拍拍鞋上的灰：「這組……還是只有腳步聲。」', h1: '一個大聲，一個小聲。', h2: '找兩個聲音，一個大聲、一個小聲。' },
    old: { id: 'old', side: 1, name: '小路', who: '老爺爺', ch: '爺', x: 206, y: 186, icon: 'door', way: '哼', how: '找一個高音和一個低音給他。', fx: '鳥飛來', cls: 'house',
      own: '今天連鳥都不叫了。要是有一個高音，再配上一個低音，這裡就不會這麼冷清了。', ownN: '老爺爺說，今天連鳥都不叫了，想聽一高一低的聲音。我想找的是：一個高音、一個低音。',
      wrong: '老爺爺抬頭看樹：「鳥還在睡。」', h1: '一個高，一個低。', h2: '哼一個高的、哼一個低的。' }
  };
  const MAIN = ['flower', 'house', 'market', 'river'], SIDE = ['trav', 'old'], ALL = MAIN.concat(SIDE);
  const SPEAKER = { flower: 'house', house: 'river', market: 'flower', river: 'market' };
  const SK = ['小鳥', '小孩', '小幫手', '小青蛙'];
  const ENDS = [['小鎮還在睡', '小鎮還沒醒來。沒關係，下次再來陪它找回聲音吧。'], ['小鎮還在睡', '小鎮還沒醒來。沒關係，下次再來陪它找回聲音吧。'], ['小鎮慢慢醒來', '小鎮慢慢醒過來了，謝謝你！'], ['小鎮慢慢醒來', '小鎮慢慢醒過來了，謝謝你！'], ['小鎮醒了', '小鎮醒來了！大家熟悉的聲音都回來了。']];
  const S = {};
  const BIRD = { done: false, shown: null };   // 給小鳥的狀態（任務列 ♪ 要不要顯示）
  function reset() {
    Object.assign(S, { screen: 'join', view: 'map', started: false, roundEnd: 0, taught: true, cards: [], planted: [], notes: [], seen: {}, met: {}, woke: {}, side: {}, small: [], sk: 0, marks: 0,
      sideOn: false, cur: null, loc: '路口', me: { x: ME0.x, y: ME0.y }, quiet: false, ended: false, pend: null, players: S.players || 1, got: {}, hint: {}, asked: {}, help: null, town: [], hq: 0, helpAt: 0, sel: [], pk: null, friends: {}, swap: {}, heard: {}, quest: null, assign: null, unl: {} });
    assignSlots();
  }
  function assignSlots() {
    const mine = {}, theirs = [];
    MAIN.forEach(f => { const r = MAIN.filter(x => N[x].nb && N[x].nb.about === f)[0], a = f + '.own', b = r + '.nb'; if (Math.random() < .5) { mine[a] = 1; theirs.push(b); } else { mine[b] = 1; theirs.push(a); } });
    S.mine = mine; S.fh = [[], [], []]; theirs.forEach((sl, k) => S.fh[k % 3].push(sl));
  }
  reset();

  /* ═════════ [P02] 小工具 ═════════ */
  const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); };
  const say = t => { $('#live').textContent = t; };
  const EXP1_FLAT = (c) => '<svg class="' + c + '" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="x1b" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="#F6F2F0"/><stop offset=".72" stop-color="#EAE5E3"/><stop offset="1" stop-color="#D6CFCD"/></radialGradient><linearGradient id="x1e" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F2D88F"/><stop offset="1" stop-color="#DFB962"/></linearGradient></defs><g transform="translate(50 55.5) scale(.9) translate(-50 -50)"><g fill="url(#x1e)"><path d="M30 31C25 20 15 13.5 10 19 6.5 23.5 9.5 31.5 17 35.5 22.5 38.5 28 37.5 30 31Z"/><path d="M70 31C75 20 85 13.5 90 19 93.5 23.5 90.5 31.5 83 35.5 77.5 38.5 72 37.5 70 31Z"/><path d="M25 38C20 34 12.5 34.5 10 40 7.5 46 11.5 53 18.5 54 23.5 54.5 27.5 49 25 38Z"/><path d="M75 38C80 34 87.5 34.5 90 40 92.5 46 88.5 53 81.5 54 76.5 54.5 72.5 49 75 38Z"/></g><path d="M17.5 62C17.5 32 32 21.5 50 21.5S82.5 32 82.5 62C82.5 70 77.5 74 70 74H30C22.5 74 17.5 70 17.5 62Z" fill="url(#x1b)"/><ellipse cx="34.8" cy="48.6" rx="5" ry="4.4" fill="#EC727C"/><ellipse cx="65.2" cy="48.6" rx="5" ry="4.4" fill="#EC727C"/><ellipse cx="42.6" cy="46.4" rx="3.3" ry="3.1" fill="#1E1B1C"/><ellipse cx="57.4" cy="46.4" rx="3.3" ry="3.1" fill="#1E1B1C"/><ellipse cx="43.2" cy="38.6" rx="2.5" ry="1.5" fill="#5E3D3F"/><ellipse cx="56.8" cy="38.6" rx="2.5" ry="1.5" fill="#5E3D3F"/><path d="M46.6 47.4Q48.4 45.2 50 46.8T53.4 46.4" fill="none" stroke="#6B4446" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';   /* [S128] 實驗一號 UI 圖標：照 Blender 模型正面（白色圓潤身體、四片金色耳翼、粉紅腮紅、波浪嘴；頭像不畫手腳）；原檔 exp1_icon.svg */
  const BLIP_HEAD = (c) => '<svg class="' + c + '" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(50 54) scale(.34) translate(-145 -100)"><ellipse cx="80" cy="113" rx="38" ry="66" fill="#F2A8BF"/><ellipse cx="238" cy="115" rx="38" ry="66" fill="#F2A8BF"/><rect x="75" y="58" width="140" height="122" rx="62" fill="#FBC5D5"/><ellipse cx="145" cy="38" rx="46" ry="22" fill="#E8402F"/><rect x="99" y="44" width="92" height="18" rx="9" fill="#F7F3EF"/><circle cx="145" cy="9" r="11" fill="#EEEEEE"/><circle cx="125" cy="78" r="5.5" fill="#8FD3E6"/><circle cx="163" cy="78" r="5.5" fill="#8FD3E6"/><ellipse cx="122" cy="102" rx="14" ry="11" fill="#fff" stroke="#E8465B" stroke-width="6"/><ellipse cx="168" cy="102" rx="14" ry="11" fill="#fff" stroke="#E8465B" stroke-width="6"/><path d="M133 97L157 107M157 97L133 107" stroke="#E8465B" stroke-width="5.5" stroke-linecap="round" fill="none"/></g></svg>';
  const BLIP_FLAT = (c) => '<img class="' + c + '" src="/tunein/blip_flat.webp?v=6" alt="Blip" decoding="async">';
  const icon = n => '<svg aria-hidden="true"><use href="#i-' + n + '"/></svg>';
  const popEl = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
  function nb(s) {   /* [S15] 孤字處理：最後 3 個字綁在一起不拆行，避免一行只剩 1 個字 */
    s = String(s == null ? '' : s); const e = x => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    if (s.length < 7) return e(s); return e(s.slice(0, -3)) + '<span class="nw">' + e(s.slice(-3)) + '</span>';
  }
  /* [S77z20] 輸入法跳出來時畫面變矮，不要誤判成橫拿 */
  try { const kb = on => document.documentElement.classList.toggle('kb', on); addEventListener('focusin', e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName)) kb(true); }); addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; kb(!!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))); }, 120)); } catch (e) {}
  /* [S81] 中文詞級斷句：用 Intl.Segmenter 切詞，每個詞包成 inline-block，換行只會發生在詞與詞之間；標點黏在前一個詞後面 */
  const PHSEG = (() => { try { return new Intl.Segmenter('zh-Hant', { granularity: 'word' }); } catch (e) { return null; } })();
  const PHE = x => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function phTokens(s) {
    if (!PHSEG || !/[\u3400-\u9fff]/.test(s)) return null; const out = []; let pend = '';
    for (const g of PHSEG.segment(s)) {
      const t = g.segment;
      if (/^[，。！？、；：」』）)…~～,.!?;:]+$/.test(t) && out.length) { out[out.length - 1] += t; continue; }
      if (/^[「『（(]+$/.test(t)) { pend += t; continue; }
      if (/^[公秒個次步聲朵]/.test(t) && out.length && /\d$/.test(out[out.length - 1])) { out[out.length - 1] += t; continue; }
      out.push(pend + t); pend = '';
    }
    if (pend) out.push(pend);
    const mg = []; for (let i = 0; i < out.length; i++) { const t = out[i]; if (/^[「『]/.test(t) && !/[」』]/.test(t)) { let j = i, c = t; while (j + 1 < out.length && j - i < 6 && !/[」』]/.test(out[j])) { j++; c += out[j]; } if (/[」』]/.test(out[j]) && c.length <= 14) { mg.push(c); i = j; continue; } } mg.push(t); }   /* [S185] 「引號裡的詞」整段當一塊，不在引號中間換行（原本「花瓣／的甜蜜共鳴」被拆成兩行） */
    return mg;
  }
  const SEND = /[。！？][」』）)]*$/;   /* [S324] 句尾：只有「。！？」之後才換下一行 */
  function phJoin(tk) {   /* [S325] 句尾（。！？）才換下一行；句子超過 14 字時，每個子句（逗號、頓號為界）包成一塊，只在標點處折行，不在詞中間亂斷 */
    const w = t => /^\s+$/.test(t) ? t : '<span class="ph">' + PHE(t) + '</span>', sents = []; let cur = [];
    tk.forEach(t => { cur.push(t); if (SEND.test(t)) { sents.push(cur); cur = []; } }); if (cur.length) sents.push(cur);
    return sents.map((st, si) => {
      let h = '';
      if (st.join('').replace(/\s/g, '').length > 14) { let c = []; const fl = () => { if (c.length) { h += '<span class="pcl">' + c.map(w).join('') + '</span>'; c = []; } }; st.forEach(t => { c.push(t); if (/[，、；：]$/.test(t)) fl(); }); fl(); }
      else h = st.map(w).join('');
      return sents.length > 1 ? '<span class="psn">' + h + '</span>' : h;   /* [S400] 一行放得下就排同一行，放不下才在句尾換行 */
    }).join('');
  }
  function phHtml(s) { const tk = phTokens(s); if (!tk) return PHE(s); return phJoin(tk); }
  const PH_SEL = '.toast span,.tk-h,.tk-p,.sdx-coh,.sdx-cop,.sdx-sh,.tn-sub,.sdx-tn-t,.sdx-bd b,.lischip span,.t3say,#dockTip,.sdx-pf,#banner,.eb-sub,.sh-h p,.murmur,.how span,.cap,.hero-sub,.dlg-who b,.tk-tx,.sdx-tmp,.sdx-tmh,#t3talk small,#bchSay,.bandhow span,.mo-t,.tsay';
  const PH_SKIP = '.ph,.phw,.pcl,.st,.dlg-bub,.sr,svg,script,style,textarea,input,select,option,#live,#verTag,pre,[contenteditable],[data-nosb]';
  function phGlobal(set) {   /* [S325] 所有中文文字（9 字以上，或句中有句號）都走同一套斷句；每 2 秒改超過 6 次的算即時數字，不處理（省電） */
    const els = new Set(), now = performance.now();
    const take = tn => { const v = tn.nodeValue || ''; if (!/[\u3400-\u9fff]/.test(v)) return; if (v.length < 9 && !/[。！？][^\s」』）)]/.test(v)) return; const pe = tn.parentElement; if (!pe || !pe.dataset || pe.closest(PH_SKIP)) return; els.add(pe); };
    set.forEach(n => { if (!n || !n.isConnected) return; if (n.nodeType === 3) { take(n); return; } if (n.nodeType !== 1) return; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) take(t); });
    els.forEach(el => { if (el.__phT && now - el.__phT < 2000) { el.__phN = (el.__phN || 0) + 1; if (el.__phN > 6) return; } else { el.__phT = now; el.__phN = 0; } phApply(el); });
  }
  function phApply(el) {
    if (!el || (el.dataset.ph === el.textContent && (!el.__phw || el.querySelector('.phw')))) return; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = []; let n;
    while ((n = w.nextNode())) { if (!n.parentElement.closest('.ph') && /[\u3400-\u9fff]/.test(n.nodeValue) && n.nodeValue.length > 3) nodes.push(n); }
    nodes.forEach(n => { const tk = phTokens(n.nodeValue); if (!tk) return; const sp = document.createElement('span'); sp.className = 'phw'; sp.innerHTML = phJoin(tk); n.replaceWith(sp); });
    el.dataset.ph = el.textContent; el.__phw = !!el.querySelector('.phw');   /* [S422] 文字被重寫、斷句外層不見了就再排一次（地圖說明） */
  }
  try {
    if (PHSEG) {
      let pq = false; const PQ = new Set(), OPT = { childList: true, subtree: true, characterData: true };
      const flush = () => { pq = false; try { mo.disconnect(); document.querySelectorAll(PH_SEL).forEach(phApply); phGlobal(PQ); } catch (e) {} PQ.clear(); mo.observe(document.body, OPT); };
      const mo = new MutationObserver(recs => { for (const r of recs) { if (r.type === 'characterData') PQ.add(r.target); else r.addedNodes.forEach(n => PQ.add(n)); } if (pq) return; pq = true; requestAnimationFrame(flush); });
      mo.observe(document.body, OPT); PQ.add(document.body); pq = true; requestAnimationFrame(flush);   /* [S325] 第一次掃全頁，之後只處理有變動的節點 */
    }
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));   /* [S81] 遊戲中不要被捏合放大 */
    document.addEventListener('touchmove', e => { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
  } catch (e) {}
  function nbDlg(s) {   /* [S79] 對話只在逗號／句號後才換行：每個子句綁成一塊，數字加單位不拆開 */
    s = String(s == null ? '' : s); const e = x => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const sn = s.match(/[^。！？!?]+(?:[。！？!?]+[」』）)]*)?/g) || [s];   /* [S125] 先分句、再分子句：整句放得下就整句一行，放不下才在逗號處換行 */
    { const mg = [], len = t => t.replace(/[。！？!?，、；：,;」』）)\s]/g, '').length; let acc = '';   /* [S180] 太短的句子（「對！」「好喔。」）不單獨佔一行：併到下一句，最後一句太短就併回前一句 */
      sn.forEach(t => { acc += t; if (len(acc) >= 5) { mg.push(acc); acc = ''; } }); if (acc) { if (mg.length) mg[mg.length - 1] += acc; else mg.push(acc); } if (mg.length) { sn.length = 0; mg.forEach(x => sn.push(x)); } }
    const cutCl = x => {   /* [S227] 太長的子句（>11 字）先在合適處切成兩塊：不切在疊字中間（低低、輕輕）、不讓「的了著」等助詞落在行首；兩塊放得下就同一行，放不下才在這裡換行 */
      if (/[{<&]/.test(x)) return [x]; const L = x.replace(/[，、；：,;。！？!?」』）)]/g, '').length; if (L <= 11) return [x];
      const mid = x.length / 2, bad = /[的地得了著過嗎呢吧啊喔啦呀們，、；：。！？]/; let best = -1, bs = 1e9;
      for (let i = 3; i <= x.length - 3; i++) { if (x[i - 1] === x[i]) continue; if (bad.test(x[i])) continue; const after = /[的地得了著過，、；：]/.test(x[i - 1]) ? -2 : 0, sc = Math.abs(i - mid) + after; if (sc < bs) { bs = sc; best = i; } }
      return best > 0 ? [x.slice(0, best), x.slice(best)] : [x]; };
    return sn.map(t => '<span class="st">' + (t.match(/[^，、；：,;。！？!?]+[，、；：,;。！？!?]*/g) || [t]).map(x => cutCl(x).map(y => '<span class="cl">' + phHtml(y) + '</span>').join('')).join('') + '</span>').join('');
  }
  function cutTxt(text, mx) {   /* [S185] 對話分頁：只在「。！？」整句結束處換頁；一頁最多兩句（合計 ≤ 30 字）；單句超過 42 字才在逗號處分成幾頁（每頁 ≤ 24 字），太短的尾巴併回前一頁 */
    const GOAL = 30, HARD = 42, s = String(text || '').trim(); if (!s) return [''];
    const sen = s.split(/(?<=[。！？!?][」』）)]*)\s*/).map(x => x.trim()).filter(Boolean), out = []; let cur = '';
    sen.forEach(x => {
      if (x.length > HARD) { if (cur) { out.push(cur); cur = ''; } const parts = []; let c2 = ''; x.split(/(?<=[，、；：,;])/).forEach(y => { if (c2 && (c2 + y).length > 24) { parts.push(c2); c2 = y; } else c2 += y; }); if (c2) parts.push(c2); if (parts.length > 1 && parts[parts.length - 1].length < 6) { parts[parts.length - 2] += parts.pop(); } parts.forEach(q => out.push(q)); return; }
      if (cur && ((cur + x).length > GOAL || (cur.length > 5 && (cur.length > 14 || x.length > 14)))) { out.push(cur); cur = x; } else cur += x; });   /* [S363] 長句自己一頁；兩個短句才放同一頁 */
    if (cur) out.push(cur);
    return out.map(x => x.replace(/[，、,；;：:]+$/, '')).filter(Boolean);
  }
  function toast(t, k, ms, force) {
    if (typeof CINE !== 'undefined' && CINE.on) { setTimeout(() => toast(t, k, ms, force), 600); return; }
    let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); el.hidden = true; document.body.appendChild(el); }   /* [S300] 保險：元素不在就補一個 */
    k = k || (/成功|✓|醒了|收到|朋友|換到/.test(t) ? 'ok' : /沒有|不能|還沒|先|太/.test(t) ? 'warn' : 'info');
    if (document.body.classList.contains('tut') && k === 'info' && !force) return;   /* 教學中不插入一般通知 */
    if (document.querySelector('.sdx-tm:not([hidden]):not(.out)')) { clearTimeout(toast.w); toast.wn = (toast.wn || 0) + 1; if (toast.wn < 12) toast.w = setTimeout(() => toast(t, k, ms, force), 700); else toast.wn = 0; return; } toast.wn = 0;   /* [S361] 大視窗開著：關掉後再說 */
    if (window.__fiHold) { window.__fiQ = [t, k, ms, force]; return; }   /* [S335] 解鎖卡開著：等它關掉再說 */
    toast.last = [t, k, ms, force]; toast.at = Date.now();
    el.className = 'toast ' + k; el.innerHTML = '<i class="ti">' + (k === 'ok' ? '✓' : k === 'warn' ? '!' : '♪') + '</i><span></span>'; el.lastChild.innerHTML = (String(t).match(/[^。！？]*[。！？]+[」』）]?|[^。！？]+$/g) || [t]).map((x, i, a) => a.length > 1 ? '<span class="psn">' + nb(x) + '</span>' : nb(x)).join(''); el.hidden = true; void el.offsetWidth; el.hidden = false;
    try { if (navigator.vibrate) navigator.vibrate(k === 'ok' ? [30, 40, 30] : k === 'warn' ? [70] : [15]); } catch (e) {}
    if (k === 'ok') sfx.got(); else if (k === 'warn') sfx.oops(); else sfx.tap();
    document.body.classList.add('toasting'); clearTimeout(toast.t); toast.t = setTimeout(() => { el.classList.add('out'); document.body.classList.remove('toasting'); setTimeout(() => { el.hidden = true; }, 260); }, ms || 2600);
  }
  const CLOSE = '<button class="icon-btn" data-close type="button" aria-label="關閉"><svg aria-hidden="true"><use href="#i-x"/></svg></button>';
  function openSheet(h) { $('#sheetBody').innerHTML = h; $('#sheet').hidden = false; $$('#sheetBody [data-close]').forEach(b => b.addEventListener('click', closeSheet)); }
  function closeSheet() { $('#sheet').hidden = true; try { $('#sheet').classList.remove('dlgmode', 'xsmode'); document.body.classList.remove('talking'); } catch (x) {} S.cur = null; if (window.__tuneStop) window.__tuneStop(); if (S.talkOn) { S.talkOn = false; try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage({ tunein: 'talkStop' }, '*'); } catch (x) {} try { if (T3N.id) talkCardShow(T3N.id, 700); } catch (x) {} } }   // 對話中按 X／點外面＝結束對話；[S331] 還站在旁邊就把「聊聊」卡叫回來（否則教學第一步會沒東西可按）

  /* ═════════ [P03] 回饋音（錄音時不出聲，避免被收進去） ═════════ */
  let AC = null;
  function ensureAudio() { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} return AC; }
  /* 11/14 音效總輸出：增益 ×3.2 ＋壓縮器，音量大又不破音 */
  let SO = null;
  function sfxOut() { if (SO) return SO; try { const g = AC.createGain(); g.gain.value = 3.2; const c = AC.createDynamicsCompressor(); c.threshold.value = -14; c.knee.value = 12; c.ratio.value = 6; c.attack.value = .003; c.release.value = .15; g.connect(c); c.connect(AC.destination); SO = g; } catch (e) { SO = AC.destination; } return SO; }
  let CVOL = 1;   /* [S442] 角落合奏用小一點的音量播同一套提示音 */
  function tone(f, type, vol, dur, delay) {
    if (!AC || A.rec) return; vol *= CVOL; const t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(sfxOut()); o.start(t); o.stop(t + dur + .05);
  }
  /* 可愛音效（11/14）：木琴／卡林巴式的短「叮」＋往上滑的「噗」，音量小、很短 */
  function pluck(f, vol, dur, delay) { tone(f, 'sine', vol, dur, delay); tone(f * 2, 'sine', vol * .35, dur * .5, delay); tone(f * 3, 'sine', vol * .12, dur * .3, delay); }
  function glide(f0, f1, vol, dur, delay, type) {
    if (!AC || A.rec) return; const t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * .8);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(sfxOut()); o.start(t); o.stop(t + dur + .05);
  }
  const UIS = { buf: null, tried: false, vol: .55 };   /* [S112] UI 點擊音檔；vol 是音量（0~1），太大或太小改這裡 */
  const sfx = {
    tap() { },   /* 按鈕聲音改由全域 pop 統一處理，避免重複 */
    pop() {   /* [S112] 按鈕／UI 點擊聲改用 audio/ui_click.mp3（0.6 秒）；還沒載好就先用下面合成的噗啾 */
      try {
        if (AC && !A.rec) {
          if (UIS.buf) { const bs = AC.createBufferSource(), g = AC.createGain(), t = AC.currentTime; bs.buffer = UIS.buf; bs.playbackRate.value = .97 + Math.random() * .06; g.gain.value = UIS.vol; bs.connect(g); g.connect(AC.destination); bs.start(t); return; }
          if (!UIS.tried) { UIS.tried = true; fetch('audio/ui_click.mp3').then(r => r.arrayBuffer()).then(ab => new Promise((ok, no) => AC.decodeAudioData(ab, ok, no))).then(b => { UIS.buf = b; }).catch(() => {}); }
        }
      } catch (e) {}
      this.pop0();
    },
    pop0() { const f = [659, 784, 880, 1047, 1175][Math.floor(Math.random() * 5)]; glide(f * .75, f * 1.15, .09, .13); pluck(f * 2, .05, .1, .05); pluck(f * 3, .025, .08, .09); },   /* 噗啾 */
    walk() { pluck(660, .04, .15); pluck(784, .04, .15, .1); },
    got() { [784, 988, 1175, 1568].forEach((f, i) => pluck(f, .12, .5, i * .09)); glide(1000, 2400, .06, .22, .38); pluck(2349, .05, .4, .5); },   /* 叮叮叮噹～ 收到了 */
    wake() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => pluck(f, .08, .4, i * .08)); glide(500, 1100, .05, .2, .55); pluck(2093, .04, .5, .62); },
    oops() { glide(520, 400, .06, .16); glide(430, 330, .06, .2, .14); },   /* 呃喔～（軟軟的，不是警告聲） */
    note() { pluck(1175, .06, .22); pluck(1568, .05, .26, .09); }
  };
  /* 防護：手機自己發出聲音（提示音、鎖定音）的當下與之後 0.9 秒，偵測先不算，避免把自己的聲音當成花 */
  Object.keys(sfx).forEach(k => { const f = sfx[k]; if (typeof f === 'function') sfx[k] = function () { A.selfUntil = Date.now() + 900; return f.apply(this, arguments); }; });
  const BCOL = ['#F9B3D1', '#B5E3C2', '#FBC38A', '#9ED8EA'];
  function burst(x, y, n, spread) {
    const host = $('#fx');
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i'), a = Math.random() * Math.PI * 2, d = (spread || 110) * (.45 + Math.random() * .75);
      p.className = 'bp' + (i % 3 === 0 ? ' o' : ''); p.style.left = (x - 6) + 'px'; p.style.top = (y - 6) + 'px'; p.style.setProperty('--pc', BCOL[i % 4]);
      p.style.setProperty('--dx', (Math.cos(a) * d).toFixed(0) + 'px'); p.style.setProperty('--dy', (Math.sin(a) * d - 20).toFixed(0) + 'px');
      p.style.width = p.style.height = (8 + Math.random() * 10).toFixed(0) + 'px'; host.appendChild(p); setTimeout(() => p.remove(), 1100);
    }
  }
  function fxEl(cls, c, x, y, text) {
    const d = document.createElement('div'); d.className = cls + ' l-' + c; if (x != null) { d.style.left = x + 'px'; d.style.top = y + 'px'; } if (text) d.textContent = text;
    $('#fx').appendChild(d); setTimeout(() => d.remove(), 1500); return d;
  }
  function banner(id, text, big) {
    const b = $('#banner'), n = N[id]; b.className = 'banner l-' + n.cls + (big ? ' big' : ''); b.hidden = false;
    b.innerHTML = '<span class="bd">' + icon(n.icon) + '</span><span>' + text + '</span>'; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    clearTimeout(banner.t); banner.t = setTimeout(() => { b.hidden = true; }, big ? 3200 : 2400);
  }
  /* [S79k] 小鎮事件回報（山唱歌／魚跳／小雞／蘑菇）：玩家手機一定要明確看到「事件發生了」。原本只有世界裡一張小字牌，鏡頭又可能因冷卻／對話沒切 → 看不出來。
     種對地方（ok）＝頂部彩色圓點橫幅＋震動＋提示音；種不到（!ok）＝黃色提示，內容含「最近的目標在哪個方向、幾公尺」。只有自己種的花才會收到（town3d 的 react 訊息） */
  const EVB = { mtn: ['lilac', 'bell', '山聽到了，唱起歌了！'], fish: ['river', 'water', '魚聽到了，跳起來了！'], chick: ['flower', 'ping', '小雞聽到了，開心跳起來！'], mush: ['market', 'sprite', '蘑菇收到電報，跳過來了！'] };
  /* [S449] 種錯提示：一行原因、一行下一步，點了開地圖 */
  const MISS = { mtn: '這裡離山太遠', fish: '這裡沒有水', chick: '附近沒有小雞', mush: '附近沒有蘑菇' };
  function plantMiss(cat) {
    let el = $('#pmiss'); if (!el) { el = document.createElement('button'); el.id = 'pmiss'; el.type = 'button'; el.setAttribute('role', 'status'); document.body.appendChild(el); el.addEventListener('click', () => { el.hidden = true; try { mapOpen(); } catch (x) {} }); }
    el.innerHTML = '<span><b>' + (MISS[cat] || '這裡沒有反應') + '</b><small>打開地圖找位置</small></span><i aria-hidden="true">›</i>';
    el.hidden = true; void el.offsetWidth; el.hidden = false; clearTimeout(plantMiss.t); plantMiss.t = setTimeout(() => { el.hidden = true; }, 4200);
    try { navigator.vibrate && navigator.vibrate([70]); } catch (x) {} try { sfx.oops(); } catch (x) {}
  }
  function evBanner(d) {
    const e = EVB[d.cat]; if (!e) return;
    if (!d.ok) { plantMiss(d.cat); return; }
    try { navigator.vibrate && navigator.vibrate([30, 40, 30]); } catch (x) {} try { sfx.got(); } catch (x) {}   /* [S79h] 種對地方＝畫面直接切到事件現場（town3d evShot），不再用文字橫幅帶過；這裡只留震動＋提示音 */
  }
  function ptRect(id) { const g = document.querySelector('[data-id="' + id + '"]'); const r = g ? g.getBoundingClientRect() : null; return r ? [r.left + r.width / 2, r.top + r.height / 2] : [innerWidth / 2, innerHeight / 2]; }
  function celebrate(id, big) {
    const p = ptRect(id), n = N[id]; fxEl('flash', n.cls); fxEl('ring', n.cls, p[0], p[1]); fxEl('fl-t', n.cls, p[0], p[1] - 20, n.fx);
    banner(id, n.who + '：' + n.fx + '！', big); burst(p[0], p[1], 34, 150); sfx.wake(); try { navigator.vibrate && navigator.vibrate([40, 40, 80]); } catch (e) {}
  }

  /* ═════════ [P04] 聲音分析（麥克風 / 示範聲音共用） ═════════ */
  const A = { an: null, bus: null, mode: 'demo', base: .003, calibrated: false, last: { rms: 0, cen: 0 }, rec: null, src: null, stream: null, noise: null };
  A.init = () => {
    if (!ensureAudio()) return false;
    if (!A.an) {
      A.an = AC.createAnalyser(); A.an.fftSize = 2048; A.an.smoothingTimeConstant = 0; A.t = new Float32Array(2048); A.f = new Float32Array(1024);
      A.bus = AC.createGain(); A.mf = AC.createBiquadFilter(); A.mf.type = 'lowpass'; A.mf.frequency.value = 20000; A.mg = AC.createGain(); A.bus.connect(A.mf); A.mf.connect(A.mg); A.mg.connect(AC.destination); A.bus.connect(A.an);
      const b = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; A.noise = b;
    }
    return true;
  };
  A.thr = () => A.mode === 'mic' ? Math.max(A.base * 2.2, .004) : Math.max(A.base * 3, .008);
  A.useDemo = () => { if (!A.init()) return; if (A.src) { A.src.disconnect(); A.src = null; } if (A.stream) { A.stream.getTracks().forEach(t => t.stop()); A.stream = null; } try { A.bus.connect(A.an); } catch (e) {} A.mode = 'demo'; };
  A.useMic = async () => {
    if (!A.init()) return false;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      try { A.bus.disconnect(A.an); } catch (e) {} A.stream = s; A.src = AC.createMediaStreamSource(s); A.mic = AC.createGain(); A.mic.gain.value = 2.5; A.gv = 2.5; A.src.connect(A.mic); A.mic.connect(A.an); A.mode = 'mic'; return true;
    } catch (e) { return false; }
  };

  /* ═════════ [P05] MT_TRIAL 聲音比對（網址加 ?match=1 才啟用）：清晰度＝手機聽到的聲音跟範本有多像 ═════════ */
  const MT = { on: !/[?&]match=0/.test(location.search), k: 0, g: 0, tpl: {}, loading: null, node: null, mute: null, ring: null, pos: 0, filled: 0, iv: null, ids: ['0001', '0003'], bg: { '0001': .45, '0003': .10 }, bg0: { '0001': .45, '0003': .10 }, hist: { '0001': [], '0003': [] }, gh: [], env: '', fl: null, flId: (new URLSearchParams(location.search).get('flower') | 0) || 1, srv: false, msg: '', flIv: null, paused: false, flTrack: -1, flSince: 0, bh: [] };
  MT.active = () => MT.on && A.mode === 'mic' && !!MT.tpl['0001'] && !!MT.tpl['0003'];
  MT.lerp = (x, sr) => { const r = sr / 16000, n = Math.floor(x.length / r), o = new Float32Array(n); for (let i = 0; i < n; i++) { const a = Math.floor(i * r), b = Math.max(a + 1, Math.floor((i + 1) * r)); let s = 0; for (let k = a; k < b && k < x.length; k++) s += x[k]; o[i] = s / (b - a); } return o; };
  MT.to16k = async buf => {
    try {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, oc = new OAC(1, Math.ceil(buf.duration * 16000), 16000), s = oc.createBufferSource(); s.buffer = buf; s.connect(oc.destination); s.start(0);
      const out = await new Promise((res, rej) => { const p = oc.startRendering(); if (p && p.then) p.then(res, rej); oc.oncomplete = e => res(e.renderedBuffer); setTimeout(() => rej(new Error('timeout')), 8000); });
      return out.getChannelData(0);
    } catch (e) { return MT.lerp(buf.getChannelData(0), buf.sampleRate); }
  };
  MT.load = () => MT.loading || (MT.loading = (async () => {
    const c = new (window.AudioContext || window.webkitAudioContext)();
    for (const id of MT.ids) {
      if (MT.tpl[id]) continue;
      const r = await fetch('st_' + id + '.mp3?v=' + Date.now()); if (!r.ok) throw new Error('範本讀不到 ' + id);
      const ab = await r.arrayBuffer(), b = await new Promise((res, rej) => { const p = c.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
      MT.tpl[id] = SoundMatch.makeTemplate(await MT.to16k(b));
    }
    try { c.close(); } catch (e) {}
  })().catch(e => { MT.loading = null; console.warn('MT load', e); }));
  /* 向伺服器問這朵花現在播什麼（伺服器每秒去問花）。問不到就退回手機自己比對 */
  MT.pollFlower = async () => {
    const bases = MT.base ? [MT.base] : [NET.api, '/api', location.protocol === 'http:' ? 'http://' + location.hostname + ':8080/api' : 'https://' + location.hostname + ':8443/api'].filter(Boolean);
    for (const b of bases) {
      try {
        const c = new AbortController(), t = setTimeout(() => c.abort(), 1500), r = await fetch(b + '/flower?id=' + MT.flId, { cache: 'no-store', signal: c.signal }); clearTimeout(t);
        if (!r.ok) continue; const j = await r.json();
        if (j && (j.missing || j.track != null)) { MT.base = b; j.got = Date.now() - (j.age || 0); MT.fl = j; MT.paintFl(); return; }
      } catch (e) {}
    }
    MT.base = ''; MT.fl = null; MT.paintFl();
  };
  /* 花的連線狀態：ok＝伺服器確定花在播什麼；wait＝伺服器連得到、但查不到花；none＝連不到伺服器 */
  MT.link = () => {
    const f = MT.fl, now = Date.now(); if (!f) return 'none';
    if (f.missing || f.online === false || f.ready === false || now - f.got > 3500) return f.ready === false && !f.missing ? 'off' : 'wait';
    return 'ok';
  };
  MT.paintFl = () => {
    const e = document.getElementById('flst'); if (!e) return; const L = MT.link(), f = MT.fl; let t = '', c = '';
    if (L === 'ok') { c = f.phase === 'play' ? 'on' : 'rest'; t = f.phase === 'play' ? '花正在唱：' + (f.track === 1 ? '鳥叫聲' : f.track === 3 ? '小動物' : '聲音') : f.phase === 'silent' ? '花安靜一下下' : '花在換氣'; }
    else if (L === 'off') t = '花的小喇叭還沒醒'; else if (L === 'wait') t = '還找不到花的訊號'; else t = '連不到小鎮';
    e.className = c; e.textContent = t;
  };
  MT.start = () => {
    MT.stop(); MT.k = 0; MT.g = 0; MT.dwell = 0; MT.paused = false; MT.flTrack = -1; MT.bh = []; MT.sh = []; if (!MT.on) return; MT.load(); MT.pollFlower(); MT.flIv = setInterval(MT.pollFlower, 1000);
    if (A.mode !== 'mic' || !A.src || !AC) return;
    try {
      const len = Math.round(AC.sampleRate * 4); MT.ring = new Float32Array(len); MT.pos = 0; MT.filled = 0;
      MT.node = AC.createScriptProcessor(2048, 1, 1);
      MT.node.onaudioprocess = e => { const d = e.inputBuffer.getChannelData(0), R = MT.ring; for (let i = 0; i < d.length; i++) { R[MT.pos] = d[i]; MT.pos = (MT.pos + 1) % R.length; } MT.filled = Math.min(R.length, MT.filled + d.length); };
      MT.mute = AC.createGain(); MT.mute.gain.value = 0; A.src.connect(MT.node); MT.node.connect(MT.mute); MT.mute.connect(AC.destination);
      MT.iv = setInterval(MT.tick, 700);
    } catch (e) { console.warn('MT start', e); MT.stop(); }
  };
  MT.stop = () => { if (MT.flIv) clearInterval(MT.flIv); MT.flIv = null; MT.srv = false; MT.msg = ''; if (MT.iv) clearInterval(MT.iv); MT.iv = null; try { if (MT.node) { MT.node.onaudioprocess = null; MT.node.disconnect(); } if (A.src && MT.node) A.src.disconnect(MT.node); if (MT.mute) MT.mute.disconnect(); } catch (e) {} MT.node = null; MT.mute = null; MT.k = 0; MT.g = 0; };
  /* 每 0.7 秒判斷一次。伺服器說這朵花在播什麼，手機只回答兩件事：1) 比環境底噪大聲多少（SNR）2) 像不像那一首（範本分數）。
     環境底噪在花「換氣／安靜」時量（那時花確定沒聲音），所以不管現場多吵都會自動校正。 */
  const SIGB = [3, 4, 5, 6, 7, 8, 9, 10, 11];              // 約 500～4500 Hz：小喇叭推得出來的範圍
  const sigSum = v => { let t = 0; SIGB.forEach(b => { t += v[b]; }); return t; };
  const clamp01 = v => Math.max(0, Math.min(1, v));
  MT.nf = null; MT.nfAt = 0; MT.phSince = 0; MT.phase = ''; MT.snr = 0;
  const FREE = /[?&]free=1/.test(location.search), DBG = /[?&]dbg=1/.test(location.search); if (DBG) { try { const v = document.getElementById('verTag'); if (v) v.style.setProperty('display', 'block', 'important'); } catch (e) {} }   /* [S89f] 版本標籤只在除錯模式顯示 */
  MT.tick = () => {
    if (MT.paused) { MT.k = 0; MT.g = 0; MT.gh = []; return; }
    if (!MT.active() || !MT.ring || MT.filled < AC.sampleRate * 2) return;
    const R = MT.ring, n = MT.filled, out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = R[(MT.pos - n + i + R.length * 2) % R.length];
    const x = MT.lerp(out, AC.sampleRate), res = SoundMatch.query(x, MT.tpl); if (!res || !res.scores) return;
    const now = Date.now();
    if (now < (A.selfUntil || 0)) { MT.k *= .5; return; }   // 防護：自己的提示音期間不算
    { let pkN = 0; const m = Math.min(n, Math.round(AC.sampleRate * 1.2)); for (let i = n - m; i < n; i++) { const v = Math.abs(out[i]); if (v > pkN) pkN = v; } MT.clip = pkN > .95; MT.pk = pkN; }   // 防護：爆音（喇叭貼太近、對著麥克風吹）
    /* 1. 環境吵雜度（10% 最安靜的 50 毫秒） */
    const fr = []; for (let i = 0; i + 800 <= x.length; i += 800) { let q = 0; for (let j = i; j < i + 800; j++) q += x[j] * x[j]; fr.push(10 * Math.log10(q / 800 + 1e-12)); }
    fr.sort((a, b) => a - b); const p10 = fr[Math.floor(fr.length * .1)] || -80; MT.env = p10 <= -60 ? '安靜' : p10 <= -50 ? '普通' : '吵';
    /* 2. 最近 1.2 秒各頻段能量，和各頻段的底噪 */
    const last = x.slice(Math.max(0, x.length - 25600)), F = SoundMatch.features(last), nb = F.length ? F[0].length : 14, cur = new Float64Array(nb);
    F.forEach(r => { for (let b = 0; b < nb; b++) cur[b] += r[b] / F.length; });
    const auto = new Float64Array(nb); { const E = SoundMatch.features(x); for (let b = 0; b < nb; b++) { const col = E.map(r => r[b]).sort((p, q) => p - q); auto[b] = col[Math.floor(col.length * .15)] || 1e-9; } }   // 備用底噪：最安靜的 15%
    /* 3. 伺服器資料 */
    const fl = MT.link() === 'ok' ? MT.fl : null, exp = fl ? ({ 1: '0001', 3: '0003' })[fl.track] : null, ph = fl ? fl.phase : '';
    if (fl && (ph !== MT.phase || fl.track !== MT.flTrack || (fl.seq | 0) !== MT.flSeq)) { if (fl.track !== MT.flTrack || (fl.seq | 0) !== MT.flSeq) { MT.flTrack = fl.track; MT.flSeq = fl.seq | 0; MT.flSince = now; MT.gh = []; } MT.phase = ph; MT.phSince = now; }
    if (!fl) MT.phase = '';
    MT.srv = false; MT.msg = ''; MT.dm = ''; MT.gapHold = false;
    if (fl && ph !== 'play' && now - MT.phSince > 2200) {   // 花確定沒聲音超過 2.2 秒：此時最近 1.2 秒就是純環境，拿來更新底噪
      if (!MT.nf) MT.nf = Float64Array.from(cur); else for (let b = 0; b < nb; b++) MT.nf[b] = MT.nf[b] * .5 + cur[b] * .5; MT.nfAt = now;
    }
    const nfU = MT.nf && now - MT.nfAt < 40000 ? MT.nf : auto;      // 40 秒內量過才用（現場人聲、環境變化快，太舊的底噪會讓別的聲音被當成花），否則用備用底噪
    /* 加權 SNR：用那一首的頻譜形狀當權重（只看它真正有能量的頻段），遠一點、聲音很小時比單純加總更容易看出來 */
    const wv = exp && MT.tpl[exp] && MT.tpl[exp].prof ? SIGB.map(b => Math.exp(MT.tpl[exp].prof[b])) : null;
    const wsum = v => { if (!wv) return sigSum(v); let t = 0; SIGB.forEach((b, i) => { t += v[b] * wv[i]; }); return t; };
    const snrRaw = 10 * Math.log10((wsum(cur) + 1e-12) / (wsum(nfU) + 1e-12));
    MT.sh = MT.sh || []; MT.sh.push(snrRaw); if (MT.sh.length > 5) MT.sh.shift();
    const snr = Math.min(snrRaw, MT.sh.slice().sort((a, b) => a - b)[MT.sh.length >> 1] + 6); MT.snr = snr;   // 抗雜訊：單次突然冒出的大聲（拍手、碰撞、說話）最多只比最近的中位數高 6 dB，不會一下就衝滿
    const lowRise = (cur[0] + cur[1] + cur[2] + 1e-12) / (nfU[0] + nfU[1] + nfU[2] + 1e-12);   // 低頻突然變大＝手在碰手機／風／車聲，不是花
    const kSnr = clamp01((snr - (p10 > -32 ? 2 : 1)) / 4);   // 越吵，門檻越高                           // 高於底噪 1.5 dB 開始有感覺，7.5 dB 算滿（遠一點也收得到）
    /* 4. 範本分數（只看伺服器說的那一首），背景分數自動校正 */
    MT.ids.forEach(id => { const h = MT.hist[id]; h.push([now, res.scores[id].score]); while (h.length && now - h[0][0] > 40000) h.shift();
      if (h.length >= 8) { const mn = Math.min.apply(null, h.map(v => v[1])); MT.bg[id] = Math.max(MT.bg0[id] * .6, Math.min(MT.bg0[id] + .06, mn + .03)); } });
    MT.dwell = MT.dwell || 0; if (snr >= 1 && !MT.clip) MT.dwell += .7 * LVF[Math.min(2, NET.lv | 0)]; else MT.dwell = Math.max(0, MT.dwell - .35);   // 靠近（比底噪大聲）一陣子就累積
    const kDwell = clamp01(MT.dwell / 3.5) * 1.1;
    let best = -1, bid = '', kRaw = 0;
    if (fl && ph === 'play' && exp && now - MT.flSince < 900) {          // 剛換聲音 1.6 秒內：緩衝還混著上一首，不判
      MT.dm = '剛換聲音'; kRaw = 0; MT.gapHold = true;
    } else if (fl && (ph !== 'play' || !exp)) {                          // 花沒聲音
      MT.dm = ph === 'warn' ? '換氣' : ph === 'silent' ? '安靜' : '沒聲音'; kRaw = 0; MT.gapHold = true;
    } else if (fl) {                                                      // 花正在播 exp
      MT.srv = true; bid = exp; best = res.scores[exp].score - MT.bg[exp];
      MT.gh.push(best); if (MT.gh.length > 3) MT.gh.shift(); best = MT.gh.slice().sort((a, b) => a - b)[MT.gh.length >> 1];
      const kT = clamp01(best / .11);   // 伺服器已確認這朵花正在播哪一首：手機只要確認「聽得到聲音變大」就夠，不再硬比對波形
      kRaw = 1.25 * (.85 * kSnr + .15 * kT);
      if (snr < .5) kRaw = Math.min(kRaw, .25);                                 // 幾乎沒比底噪大聲：還不夠近
      if (lowRise > 10 && snr < 3) kRaw = Math.min(kRaw, .2);                     // 只有低頻變大：手在碰手機／風，不算
      if (p10 > -32 && snr < 4) kRaw = Math.min(kRaw, .6);                       // 環境太吵且聲音不夠突出：不給鎖定
      kRaw = Math.max(kRaw, kDwell);                                            // 保底：靠近花待一陣子（約 3.5 秒）就算收到，不靠波形
      if (MT.clip) kRaw = Math.min(kRaw, .3);                                    // 爆音：不給鎖定
      if (MT.clip) MT.msg = '聲音太大了，離花遠一點再試試看。';
      else if (p10 > -32) MT.msg = '附近聲音太多了，靠近花一點再試試看。';
      else if (kSnr < .25) MT.msg = '離花還有點遠，再靠近一點。';
      else if (kRaw < .85) MT.msg = '快到了，保持住';
    } else if (!FREE) {                                                   // 沒有伺服器確認：先用「靠近待一陣子」判斷，聲音取最像的那一首
      const gs0 = MT.ids.map(id => [id, res.scores[id].score - MT.bg[id]]).sort((a, c) => c[1] - a[1]); bid = gs0[0][0]; best = Math.max(0, gs0[0][1]);
      kRaw = kDwell; if (MT.clip) kRaw = Math.min(kRaw, .3);
      MT.dm = ''; MT.msg = kSnr < .25 ? '離花還有點遠，再靠近一點。' : kRaw < .85 ? '快到了，保持住' : '';
    } else {                                                              // ?free=1：自己測試用，手機自己猜
      const gs = MT.ids.map(id => [id, res.scores[id].score - MT.bg[id]]).sort((a, b) => b[1] - a[1]);
      MT.bh.push(gs[0][1] >= .08 && gs[0][1] - gs[1][1] >= .05 ? gs[0][0] : ''); if (MT.bh.length > 5) MT.bh.shift();
      const sb = MT.bh.filter(v => v === gs[0][0]).length;
      if (MT.bh[MT.bh.length - 1] && sb >= 4) { best = gs[0][1]; bid = gs[0][0]; kRaw = clamp01(best / .11); if (MT.clip || p10 > -40) kRaw = Math.min(kRaw, .6); } else { best = Math.min(gs[0][1], .04); MT.msg = MT.link() === 'off' ? '花還沒醒，請找工作人員' : MT.link() === 'wait' ? '訊號太弱了，再靠近花一點試試看。' : '再靠近一點'; kRaw = 0; }
    }
    MT.g = best; MT.bid = bid;
    if (MT.gapHold) MT.k *= .96; else MT.k = MT.k * .35 + clamp01(kRaw) * .65;   // 花在換氣／安靜：進度慢慢退，不歸零，下一段響起可以接著累積（一段只有 5 秒，不然很難收滿）
    const e = $('#mtdbg'); if (e) e.textContent = bid ? '找到聲音了' : '搜尋中…'; window.__mt = { bid, gain: best, snr, k: MT.k, env: MT.env };
    if (DBG) { let d = document.getElementById('mtdbg2'); if (!d) { d = document.createElement('pre'); d.id = 'mtdbg2'; d.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;margin:0;padding:6px 8px;font:11px/1.35 monospace;background:rgba(0,0,0,.72);color:#fff;border-radius:8px;pointer-events:none;white-space:pre'; document.body.appendChild(d); } d.textContent = 'link ' + MT.link() + '  phase ' + (ph || '-') + '  track ' + (fl ? fl.track : '-') + '  age ' + (MT.fl ? Math.round(now - MT.fl.got) : '-') + '\nsnr ' + snr.toFixed(1) + '  raw ' + snrRaw.toFixed(1) + '  p10 ' + p10.toFixed(0) + '  low ' + lowRise.toFixed(1) + '\nkSnr ' + kSnr.toFixed(2) + '  kRaw ' + kRaw.toFixed(2) + '  k ' + MT.k.toFixed(2) + '  best ' + (best || 0).toFixed(3) + '\nnf ' + (MT.nf && now - MT.nfAt < 40000 ? Math.round((now - MT.nfAt) / 1000) + 's' : 'auto') + '  clip ' + (MT.clip ? 1 : 0) + '  gap ' + (MT.gapHold ? 1 : 0) + '  hold ' + (LV.hold | 0) + '  lock ' + (LV.lock ? 1 : 0) + '\n' + (MT.dm || MT.msg || ''); }   // 詳細數字不顯示在手機上
  };

  const CLIPS = {};   // 卡片 id -> { d: Float32Array, sr }，只存在這個頁面的記憶體
  MT.grab = c => {
    try {
      if (!MT.ring || !AC) return; const R = MT.ring, n = Math.min(MT.filled, Math.round(AC.sampleRate * 3)), d = new Float32Array(n);
      for (let i = 0; i < n; i++) d[i] = R[(MT.pos - n + i + R.length * 2) % R.length];
      let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); CLIPS[c.id] = { d, sr: AC.sampleRate, pk: Math.max(pk, 1e-4) };
    } catch (e) {}
  };
  MT.waveHTML = c => {
    const k = CLIPS[c.id]; if (!k) return ''; const B = 48, st = Math.floor(k.d.length / B); let p = '';
    for (let i = 0; i < B; i++) { let m = 0; for (let j = i * st; j < (i + 1) * st; j++) m = Math.max(m, Math.abs(k.d[j])); const h = Math.max(2, Math.min(30, m / k.pk * 30)); p += '<rect x="' + (i * 6) + '" y="' + (16 - h / 2).toFixed(1) + '" width="4" height="' + h.toFixed(1) + '" rx="2"/>'; }
    return '<span class="clipw"><button class="clipb" type="button" data-clip="' + c.id + '" aria-label="播放這個聲音">▶ 聽這個聲音</button><svg viewBox="0 0 288 32" width="100%" height="32" fill="currentColor" aria-hidden="true">' + p + '</svg></span>';
  };
  MT.playClip = id => {
    const k = CLIPS[id]; if (!k || !AC) return; try {
      if (AC.state === 'suspended') AC.resume(); const b = AC.createBuffer(1, k.d.length, k.sr); b.copyToChannel(k.d, 0); const src = AC.createBufferSource(), g = AC.createGain();
      src.buffer = b; g.gain.value = Math.min(25, .8 / k.pk); src.connect(g); g.connect(AC.destination); src.start();
    } catch (e) {}
  };
  MT.bindClips = root => { (root || document).querySelectorAll('[data-clip]').forEach(b => { if (b.__b) return; b.__b = 1; b.addEventListener('click', ev => { ev.stopPropagation(); MT.playClip(Number(b.getAttribute('data-clip'))); }); }); };
  setInterval(() => {
    if (!A.an || (!A.rec && !LV.on)) return;
    A.an.getFloatTimeDomainData(A.t); let s = 0; for (let i = 0; i < A.t.length; i++) s += A.t[i] * A.t[i]; const rms = Math.sqrt(s / A.t.length);
    A.an.getFloatFrequencyData(A.f); const bw = AC.sampleRate / A.an.fftSize; let n = 0, d = 0;
    for (let i = 2; i < 256; i++) { const m = Math.pow(10, A.f[i] / 20); n += m * i * bw; d += m; }
    A.last = { rms, cen: d > 0 ? n / d : 0 }; if (A.rec) A.rec.push(A.last); paintLive();
  }, 50);
  const dbOf = r => Math.max(0, 20 * Math.log10(Math.max(r, 1e-5) / A.base));
  const pitchOf = c => c < TH.low ? '低' : c > TH.high ? '高' : '中';
  function paintLive() {
    const l = A.last, db = dbOf(l.rms), on = l.rms > A.thr();
    $$('.mtl').forEach(e => { e.style.width = Math.min(100, db / 50 * 100) + '%'; });
    $$('.mtx').forEach(e => { e.textContent = on ? Math.round(db) + ' dB　' + (l.cen | 0) + ' Hz · ' + pitchOf(l.cen) : '很安靜'; });
    $$('#meter i').forEach((e, i) => { e.style.height = (4 + Math.max(0, Math.min(1, db / 50 - i * .12)) * 14) + 'px'; });
  }
  function record(ms, tick) { return new Promise(res => { A.rec = []; const t0 = performance.now(); const iv = setInterval(() => { const p = Math.min(1, (performance.now() - t0) / ms); if (tick) tick(p); if (p >= 1) { clearInterval(iv); const r = A.rec; A.rec = null; res(r); } }, 50); }); }
  async function calibrate(tick) {
    const fr = await record(3000, tick), r = fr.map(f => f.rms).sort((a, b) => a - b); A.base = Math.max(.0015, r[r.length >> 1] || 0); A.calibrated = true; return A.base;
  }
  function analyse(fr, loudDb) {
    const thr = MT.active() ? .0012 : A.thr(); let act = fr.map(f => f.rms > thr);
    for (let i = 0; i < act.length; i++) if (!act[i]) { let j = i; while (j < act.length && !act[j]) j++; if (i > 0 && j < act.length && j - i <= 2) for (let k = i; k < j; k++) act[k] = true; i = j; }
    const na = act.filter(Boolean).length, ratio = na / (act.length || 1), mx = Math.max(0, ...fr.map(f => f.rms)), af = fr.filter((f, i) => act[i]);
    const mean = af.length ? Math.sqrt(af.reduce((s, f) => s + f.rms * f.rms, 0) / af.length) : 0, db = mean ? 20 * Math.log10(mean / A.base) : 0;
    const out = { ratio, db, mx, onsets: 0, burst: 0, cen: 0, spread: 1 };
    if (mx > .45 * (A.mode === 'mic' ? (A.gv || 1) : 1) || (!MT.active() && db > loudDb)) return Object.assign(out, { bad: 'loud' });
    if (af.length < 1) return Object.assign(out, { bad: 'quiet' });
    const b = []; let c = 0; for (const a of act) { if (a) c++; else if (c) { b.push(c); c = 0; } } if (c) b.push(c);
    out.onsets = b.length; out.burst = b.reduce((s, x) => s + x, 0) / b.length * 50;
    const cs = af.map(f => f.cen).sort((x, y) => x - y), q = p => cs[Math.min(cs.length - 1, Math.floor(cs.length * p))];
    out.cen = q(.5); out.spread = q(.9) / Math.max(60, q(.1));
    const rhythm = ratio >= TH.cont ? '連續' : out.burst <= TH.burst ? '一下一下' : '一陣一陣', pitch = pitchOf(out.cen), weight = db < TH.light ? '輕' : db < TH.heavy ? '中' : '重', wide = out.spread > TH.spread;
    let name = '說不出來的聲音';
    if (rhythm === '一下一下') name = weight === '重' ? '咚咚一下' : '小小一下';
    else if (rhythm === '連續') { if (weight === '輕') name = '悄悄流動'; else if (pitch === '低') name = '低低不停'; }
    else if (wide) name = '熱鬧一陣';
    return Object.assign(out, { rhythm, pitch, weight, wide, name });
  }

  /* ═════════ [P06] 合成聲音庫（2026-11-15）：示範模式用程式做的聲音當「花的聲音」，主聲＋細聲疊在一起 ═════════ */
  const SYN = (function () {
var AC, out, noiseB, S5 = [0, 2, 4, 7, 9];
function f5(base,deg){return base*Math.pow(2,(S5[deg%5]+12*Math.floor(deg/5))/12)}
function R(a,b){return a+Math.random()*(b-a)}
function env(t,vol,att,dur){var g=AC.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+att);g.gain.exponentialRampToValueAtTime(.0001,t+dur);return g}
function pan(g,p){var n=AC.createStereoPanner?AC.createStereoPanner():null;if(n){n.pan.value=p;g.connect(n);n.connect(out)}else g.connect(out)}
// 風鈴：金屬棒的非整數倍泛音，長長的餘韻
function chime(t){var f=f5(1046.5,(Math.random()*5)|0),p=R(-.6,.6);[[1,1,2.6],[2.76,.5,1.6],[5.4,.25,.9],[8.93,.12,.5]].forEach(function(x){var o=AC.createOscillator(),g=env(t,.07*x[1],.004,x[2]);o.frequency.value=f*x[0];o.connect(g);pan(g,p);o.start(t);o.stop(t+x[2]+.1)})}
// 水滴：很快往上滑的短音
function drop(t){var f=f5(700,(Math.random()*5)|0),p=R(-.7,.7),o=AC.createOscillator(),g=env(t,.12,.003,.16);o.frequency.setValueAtTime(f*.8,t);o.frequency.exponentialRampToValueAtTime(f*1.5,t+.07);o.connect(g);pan(g,p);o.start(t);o.stop(t+.2);if(Math.random()<.4){var o2=AC.createOscillator(),g2=env(t+.12,.04,.003,.12);o2.frequency.setValueAtTime(f*.8,t+.12);o2.frequency.exponentialRampToValueAtTime(f*1.5,t+.19);o2.connect(g2);pan(g2,p);o2.start(t+.12);o2.stop(t+.3)}}
// 鳥叫：幾聲快速的頻率掃動，帶一點抖音
function bird(t){var p=R(-.7,.7),n=2+((Math.random()*4)|0),f=R(2600,3800),k;for(k=0;k<n;k++){var s=t+k*R(.09,.14),o=AC.createOscillator(),l=AC.createOscillator(),lg=AC.createGain(),g=env(s,.06,.012,.1);o.frequency.setValueAtTime(f,s);o.frequency.exponentialRampToValueAtTime(f*R(1.15,1.5),s+.08);l.frequency.value=R(30,50);lg.gain.value=80;l.connect(lg);lg.connect(o.frequency);o.connect(g);pan(g,p);o.start(s);o.stop(s+.14);l.start(s);l.stop(s+.14);f*=R(.92,1.08)}}
// 時鐘：滴、答兩種音色
var ctick=0;function clock(t){var s=AC.createBufferSource(),b=AC.createBiquadFilter(),g=env(t,.5,.001,.03);b.type='bandpass';b.frequency.value=(ctick++%2)?1900:2500;b.Q.value=4;s.buffer=noiseB;s.connect(b);b.connect(g);pan(g,0);s.start(t,Math.random(),.05)}
// 氣泡：低一點、慢一點的往上滑
function bubble(t){var f=R(220,420),p=R(-.5,.5),o=AC.createOscillator(),g=env(t,.14,.004,.12);o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f*2.2,t+.09);o.connect(g);pan(g,p);o.start(t);o.stop(t+.2)}
// 風：慢慢變化的濾波雜訊
/* [S113] 風聲重做：老師說像雜訊。原本是白噪音過帶通（嘶嘶的高頻）；改成「低通＋高通去低頻悶聲」的柔和氣流，濾波中心在 180~520Hz 慢慢飄、音量一陣一陣慢慢鼓起來（陣風），整體再小聲約 40% */
function windMake(){var s=AC.createBufferSource(),f=AC.createBiquadFilter(),h=AC.createBiquadFilter(),g=AC.createGain();s.buffer=noiseB;s.loop=true;s.playbackRate.value=.55;f.type='lowpass';f.frequency.value=380;f.Q.value=.35;h.type='highpass';h.frequency.value=110;g.gain.value=.0;s.connect(h);h.connect(f);f.connect(g);g.connect(out);s.start();var iv=setInterval(function(){var t=AC.currentTime;f.frequency.setTargetAtTime(R(180,520),t,2.2);g.gain.setTargetAtTime(R(.015,.075),t,2.4)},3200);g.gain.setTargetAtTime(.035,AC.currentTime,1.2);return{s:s,f:f,g:g,iv:iv}}
var windNode=null;function windStart(){windNode=windMake()}
function windStop(){if(!windNode)return;clearInterval(windNode.iv);windNode.g.gain.setTargetAtTime(0,AC.currentTime,.2);var w=windNode;setTimeout(function(){w.s.stop()},800);windNode=null}
// 新增 10 組聲音
function noiseSrc(t,dur,ft,fq,q,vol,p,att){var s=AC.createBufferSource(),b=AC.createBiquadFilter(),g=env(t,vol,att||.001,dur);b.type=ft;b.frequency.value=fq;b.Q.value=q;s.buffer=noiseB;s.connect(b);b.connect(g);pan(g,p||0);s.start(t,Math.random(),dur+.05)}
// 雨：持續的高頻雜訊＋隨機小水珠
function rainStart(){var s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();s.buffer=noiseB;s.loop=true;f.type='bandpass';f.frequency.value=5200;f.Q.value=.4;g.gain.value=.1;s.connect(f);f.connect(g);g.connect(out);s.start();var iv=setInterval(function(){noiseSrc(AC.currentTime+.02,.03,'bandpass',R(4000,8000),3,.12,R(-.8,.8))},70);return function(){clearInterval(iv);g.gain.setTargetAtTime(0,AC.currentTime,.2);setTimeout(function(){s.stop()},800)}}
// 海浪：低頻雜訊，音量隨慢速波浪起伏
function seaStart(){var s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain(),l=AC.createOscillator(),lg=AC.createGain();s.buffer=noiseB;s.loop=true;f.type='lowpass';f.frequency.value=700;g.gain.value=.11;l.frequency.value=.13;lg.gain.value=.09;l.connect(lg);lg.connect(g.gain);s.connect(f);f.connect(g);g.connect(out);s.start();l.start();return function(){g.gain.setTargetAtTime(0,AC.currentTime,.2);setTimeout(function(){s.stop();l.stop()},800)}}
// 蟲鳴：一串很快的高頻短音
function cricket(t){var p=R(-.8,.8),f=R(4200,5000),k;for(k=0;k<4;k++){var s=t+k*.07,o=AC.createOscillator(),g=env(s,.05,.006,.04);o.frequency.value=f;o.connect(g);pan(g,p);o.start(s);o.stop(s+.06)}}
// 青蛙：低頻方波＋快速顫動
function frog(t){var p=R(-.7,.7),n=1+((Math.random()*2)|0),k;for(k=0;k<n;k++){var s=t+k*.2,o=AC.createOscillator(),f=AC.createBiquadFilter(),l=AC.createOscillator(),lg=AC.createGain(),g=env(s,.12,.01,.16);o.type='square';o.frequency.setValueAtTime(R(150,190),s);o.frequency.exponentialRampToValueAtTime(95,s+.15);f.type='lowpass';f.frequency.value=800;l.frequency.value=48;lg.gain.value=40;l.connect(lg);lg.connect(o.frequency);o.connect(f);f.connect(g);pan(g,p);o.start(s);o.stop(s+.2);l.start(s);l.stop(s+.2)}}
// 木魚：短短的「叩」，音高落在五聲音階
function wood(t){var f=f5(520,(Math.random()*5)|0),o=AC.createOscillator(),g=env(t,.2,.001,.14);o.frequency.setValueAtTime(f*1.25,t);o.frequency.exponentialRampToValueAtTime(f,t+.03);o.connect(g);pan(g,R(-.4,.4));o.start(t);o.stop(t+.18);noiseSrc(t,.02,'bandpass',2200,2,.12)}
// 腳踏車鈴：高頻非整數倍泛音，叮鈴叮鈴
function bike(t){var k,n=2+((Math.random()*2)|0);for(k=0;k<n;k++){var s=t+k*.14;[[3150,1],[4760,.6],[7800,.25]].forEach(function(x){var o=AC.createOscillator(),g=env(s,.05*x[1],.002,.5);o.frequency.value=x[0];o.connect(g);pan(g,.2);o.start(s);o.stop(s+.6)})}}
// 鐘聲：低沉的鐘，多個泛音、很長的餘韻
function bell(t){var f=f5(196,(Math.random()*5)|0),p=R(-.3,.3);[[.5,1,4],[1,1,3.5],[1.19,.6,3],[1.56,.4,2.4],[2,.5,2.2],[2.51,.25,1.6],[3.2,.15,1.2]].forEach(function(x){var o=AC.createOscillator(),g=env(t,.07*x[1],.004,x[2]);o.frequency.value=f*x[0];o.connect(g);pan(g,p);o.start(t);o.stop(t+x[2]+.1)})}
// 火堆：不規則的短雜訊爆裂
function fire(t){var p=R(-.4,.4),k,n=Math.random()<.5?2:1;for(k=0;k<n;k++){var s=t+k*.46,v=k?.55:1;noiseSrc(s,.1,'bandpass',R(650,850),.8,.2*v,p,.035);var d=s+.17,o=AC.createOscillator(),g=env(d,.26*v,.008,.22);o.frequency.setValueAtTime(155,d);o.frequency.exponentialRampToValueAtTime(82,d+.14);o.connect(g);pan(g,p);o.start(d);o.stop(d+.26)}}   /* [S326] 螞蟻打招呼：軟軟的「沙」（中低頻、慢起音的摩擦聲）＋低低的「咚」，有時回一組更小聲的；原本是高頻爆裂雜訊＝火堆 */
// 貓頭鷹：兩聲低低的「咕～咕」
function owl(t){var p=R(-.5,.5),k;for(k=0;k<2;k++){var s=t+k*.55,o=AC.createOscillator(),g=env(s,.14,.12,.4);o.frequency.setValueAtTime(R(380,430),s);o.frequency.exponentialRampToValueAtTime(330,s+.4);o.connect(g);pan(g,p);o.start(s);o.stop(s+.45)}}
// 小雞：很短很高的啾啾
function chick(t){var p=R(-.7,.7),n=2+((Math.random()*3)|0),k;for(k=0;k<n;k++){var s=t+k*.12,o=AC.createOscillator(),g=env(s,.07,.005,.07);o.frequency.setValueAtTime(R(3000,3600),s);o.frequency.exponentialRampToValueAtTime(R(4200,5000),s+.05);o.connect(g);pan(g,p);o.start(s);o.stop(s+.09)}}

function frog(t){var p=R(-.7,.7),n=2+((Math.random()*2)|0),k,base=R(270,350);for(k=0;k<n;k++){var last=(k==n-1),d=last?.2:.11,s=t+k*R(.17,.22),o=AC.createOscillator(),f1=AC.createBiquadFilter(),f2=AC.createBiquadFilter(),g2=AC.createGain(),l=AC.createOscillator(),lg=AC.createGain(),m=AC.createGain(),g=env(s,.17,.01,d+.05);o.type='sawtooth';o.frequency.setValueAtTime(base*.8,s);o.frequency.exponentialRampToValueAtTime(base*(last?1.35:1.15),s+d*.55);o.frequency.exponentialRampToValueAtTime(base*.95,s+d);f1.type='bandpass';f1.frequency.value=850;f1.Q.value=4;f2.type='bandpass';f2.frequency.value=2300;f2.Q.value=5;g2.gain.value=.45;l.frequency.value=R(48,66);lg.gain.value=.5;m.gain.value=.5;l.connect(lg);lg.connect(m.gain);o.connect(f1);o.connect(f2);f1.connect(m);f2.connect(g2);g2.connect(m);m.connect(g);pan(g,p);o.start(s);o.stop(s+d+.06);l.start(s);l.stop(s+d+.06);base*=R(.96,1.04)}}
function owl(t){var p=R(-.5,.5),k,n=2+((Math.random()*2)|0),f=R(360,440);for(k=0;k<n;k++){var s=t+k*(k==0?.0:.5),o=AC.createOscillator(),v=AC.createOscillator(),vg=AC.createGain(),g=env(s,.1,.14,.42);o.frequency.setValueAtTime(f*(k?.93:1),s);o.frequency.exponentialRampToValueAtTime(f*(k?.8:.88),s+.4);v.frequency.value=5;vg.gain.value=6;v.connect(vg);vg.connect(o.frequency);o.connect(g);pan(g,p);o.start(s);o.stop(s+.45);v.start(s);v.stop(s+.45);noiseSrc(s,.35,'bandpass',f*2,2,.015,p,.1)}}

function windCont(){var w=windMake();return function(){clearInterval(w.iv);w.g.gain.setTargetAtTime(0,AC.currentTime,.3);setTimeout(function(){try{w.s.stop()}catch(e){}},1200)}}

// ═════ [P06b] 降頻聲與說不清的聲音（探測器找到的聲音，合成音；名字在 SKEY／SNAME） ═════
function down1(t){var k,p=R(-.5,.5);for(k=0;k<3;k++){var s=t+k*.35,o=AC.createOscillator(),g=env(s,.12,.01,.32);o.type='triangle';o.frequency.setValueAtTime(R(1300,1700),s);o.frequency.exponentialRampToValueAtTime(R(420,560),s+.28);o.connect(g);pan(g,p);o.start(s);o.stop(s+.36)}}
function down2(t){var k,p=R(-.4,.4),f=R(95,130);for(k=0;k<8;k++){var s=t+k*R(.12,.18),o=AC.createOscillator(),lf=AC.createBiquadFilter(),g=env(s,.13,.01,.11);o.type='sawtooth';o.frequency.value=f*R(.97,1.03);lf.type='lowpass';lf.frequency.value=700;o.connect(lf);lf.connect(g);pan(g,p);o.start(s);o.stop(s+.14)}}
function down3(t){var b=f5(220,(Math.random()*5)|0),p=R(-.4,.4);[1,1.005,1.5].forEach(function(m){var o=AC.createOscillator(),g=env(t,.07,.5,1.9);o.frequency.value=b*m;o.connect(g);pan(g,p);o.start(t);o.stop(t+2)})}
function odd1(t){var p=R(-.4,.4),o=AC.createOscillator(),m=AC.createOscillator(),mg=AC.createGain(),g=env(t,.15,.05,.9);o.frequency.setValueAtTime(R(150,200),t);o.frequency.exponentialRampToValueAtTime(90,t+.8);m.frequency.value=18;mg.gain.value=60;m.connect(mg);mg.connect(o.frequency);o.connect(g);pan(g,p);o.start(t);m.start(t);o.stop(t+1);m.stop(t+1)}
function odd2(t){var k;for(k=0;k<2;k++)noiseSrc(t+k*.5,.42,'bandpass',R(600,1800),4,.28,R(-.6,.6),.12)}
function down4(t){var p=R(-.4,.4),o=AC.createOscillator(),v=AC.createOscillator(),vg=AC.createGain(),g=env(t,.2,.5,2.6);o.type='sine';o.frequency.setValueAtTime(R(200,240),t);o.frequency.exponentialRampToValueAtTime(R(85,105),t+2.4);v.frequency.value=4;vg.gain.value=7;v.connect(vg);vg.connect(o.frequency);o.connect(g);pan(g,p);o.start(t);v.start(t);o.stop(t+2.7);v.stop(t+2.7)}
function down5(t){var k,p=R(-.5,.5),b=R(150,210);for(k=0;k<3;k++){var s=t+k*R(.5,.8),o=AC.createOscillator(),g=env(s,.2,.006,.55);o.frequency.setValueAtTime(b*1.6,s);o.frequency.exponentialRampToValueAtTime(b*.7,s+.3);o.connect(g);pan(g,p);o.start(s);o.stop(s+.6)}}
function odd3(t){var k,p=R(-.5,.5);for(k=0;k<6;k++){var s=t+k*R(.07,.13),o=AC.createOscillator(),g=env(s,.12,.005,.1),f=R(300,520)*(1+k*.18);o.frequency.setValueAtTime(f,s);o.frequency.exponentialRampToValueAtTime(f*1.8,s+.08);o.connect(g);pan(g,p);o.start(s);o.stop(s+.12)}}
function odd4(t){var p=R(-.3,.3),b=R(520,700);[1,1.006,2.01].forEach(function(m,i){var o=AC.createOscillator(),g=env(t,.05/(i+1),.9,1.8);o.frequency.value=b*m;o.connect(g);pan(g,p);o.start(t);o.stop(t+1.9)});noiseSrc(t,1.6,'bandpass',3200,5,.05,p,.7)}
function odd5(t){var k,p=R(-.4,.4),b=R(330,420);for(k=0;k<5;k++){var s=t+k*.16,o=AC.createOscillator(),g=env(s,.12,.004,.22);o.type='triangle';o.frequency.value=f5(b,k);o.connect(g);pan(g,p);o.start(s);o.stop(s+.26)}}
var SND={down4:{n:'遠方鯨歌',e:'',fn:down4,gap:function(){return R(3.5,6)}},down5:{n:'放慢雨滴',e:'',fn:down5,gap:function(){return R(3,5)}},odd3:{n:'冒泡泡',e:'',fn:odd3,gap:function(){return R(2,4)}},odd4:{n:'玻璃呼吸',e:'',fn:odd4,gap:function(){return R(2.5,4.5)}},odd5:{n:'爬樓梯',e:'',fn:odd5,gap:function(){return R(2.5,4)}},down1:{n:'降頻啾聲',e:'',fn:down1,gap:function(){return R(2,4)}},down2:{n:'低低震動',e:'',fn:down2,gap:function(){return R(2.5,4.5)}},down3:{n:'拉長和音',e:'',fn:down3,gap:function(){return R(3,5)}},odd1:{n:'咕嚕嚕',e:'',fn:odd1,gap:function(){return R(2.5,4.5)}},odd2:{n:'沙沙聲',e:'',fn:odd2,gap:function(){return R(3,5)}},chime:{n:'風鈴',e:'🎐',fn:chime,gap:function(){return R(.8,2.4)}},drop:{n:'水滴',e:'💧',fn:drop,gap:function(){return R(.6,1.6)}},bird:{n:'鳥叫',e:'🐦',fn:bird,gap:function(){return R(1.2,3)}},clock:{n:'時鐘',e:'⏰',fn:clock,gap:function(){return .65}},cricket:{n:'蟲鳴',e:'🦗',fn:cricket,gap:function(){return R(.6,1.6)}},frog:{n:'青蛙',e:'🐸',fn:frog,gap:function(){return R(1.4,3)}},fire:{n:'螞蟻敲擊',e:'🐜',fn:fire,gap:function(){return R(1.3,2.4)}},owl:{n:'貓頭鷹',e:'🦉',fn:owl,gap:function(){return R(2.5,5)}},chick:{n:'小雞',e:'🐤',fn:chick,gap:function(){return R(1,2.2)}},bell:{n:'鐘聲',e:'🔔',fn:bell,gap:function(){return R(3,6)}},wind:{n:'風',e:'🍃',cont:windCont},rain:{n:'雨',e:'🌧️',cont:rainStart},sea:{n:'海浪',e:'🌊',cont:seaStart}};
var ENV={morning:{n:'早晨花',e:'☀️',pairs:[['bird','chime'],['clock','chime'],['chick','chime']]},rain:{n:'雨天花',e:'💧',pairs:[['rain','drop'],['rain','chime']]},night:{n:'夜晚花',e:'🌙',pairs:[['frog','cricket'],['fire','cricket'],['owl','cricket']]},sea:{n:'海邊花',e:'🐚',pairs:[['sea','bird'],['sea','chime'],['wind','bird']]}};
var PC = 0;   /* [P130] 真實資料 → 收集聲音：氣溫→音高（±1 半音）、氣溫／風／降雨→節奏疏密 */
function envK() { var e = window.__env || {}, at = e.at != null ? e.at : .55; return { k: Math.max(.55, Math.min(2, .75 + .55 * at + .5 * (e.wd || 0) + .7 * (e.rn || 0))), c: (at - .55) * 200 }; }
function bind(ctx) { AC = ctx; if (!ctx.__pp) { ctx.__pp = 1; var oc = ctx.createOscillator.bind(ctx); ctx.createOscillator = function () { var o = oc(); if (PC) { try { o.detune.value = PC; } catch (e) {} } return o; }; } if (!noiseB) { var n = AC.sampleRate * 2; noiseB = AC.createBuffer(1, n, AC.sampleRate); var a = noiseB.getChannelData(0); for (var i = 0; i < n; i++) a[i] = Math.random() * 2 - 1; } }
function loop(key, dest, slot) { var s = SND[key], sv; if (s.cont) { sv = out; out = dest; slot.stop = s.cont(); out = sv; return; } slot.on = true; (function go() { if (!slot.on) return; var sv2 = out; out = dest; var ek = envK(); PC = ek.c; try { s.fn(AC.currentTime + .05); } catch (e) {} PC = 0; out = sv2; slot.tm = setTimeout(go, s.gap() * 1000 / ek.k); })(); }
function halt(slot) { slot.on = false; clearTimeout(slot.tm); if (slot.stop) { try { slot.stop(); } catch (e) {} slot.stop = null; } }
return { ENV: ENV, SND: SND, bind: bind, loop: loop, halt: halt };
  })();
  const SYNP = {
    on: false, mk: '', fk: '', mn: '', fn: '', sm: {}, sf: {}, fg: null, mg: null, snap: null,
    start(k) {
      this.stop(); if (!A.init()) return; const p = k.split(':'), pr = SYN.ENV[p[1]].pairs[+p[2]]; SYN.bind(AC);
      this.mg = AC.createGain(); this.mg.gain.value = 1.3; this.mg.connect(A.bus); this.fg = AC.createGain(); this.fg.gain.value = .14; this.fg.connect(A.bus);
      this.mk = pr[0]; this.fk = pr[1]; this.mn = SYN.SND[pr[0]].n; this.fn = SYN.SND[pr[1]].n; this.sm = {}; this.sf = {}; this.on = true; this.snap = null;
      SYN.loop(this.mk, this.mg, this.sm); SYN.loop(this.fk, this.fg, this.sf);
    },
    stop() { if (!this.on) return; this.on = false; SYN.halt(this.sm); SYN.halt(this.sf); try { this.mg.disconnect(); this.fg.disconnect(); } catch (e) {} },
    tick(lock, lockAt) { if (!this.on) return; const r = lock ? clamp01((Date.now() - lockAt - 1500) / 2300) : 0; this.fg.gain.value = .14 + r * .9; }   // 鎖定後再穩 1.5～3.8 秒，細聲慢慢浮出來
  };
  const SYN_PADS = []; Object.keys(SYN.ENV).forEach(e => SYN.ENV[e].pairs.forEach((pr, i) => SYN_PADS.push(['syn:' + e + ':' + i, SYN.ENV[e].e + ' ' + SYN.SND[pr[0]].n + '＋' + SYN.SND[pr[1]].n])));
  const PADS = SYN_PADS.concat([['knock', '滴答聲'], ['light', '輕輕一聲'], ['thump', '咚咚聲'], ['stack', '熱熱鬧鬧'], ['tune', '嗡嗡聲'], ['calm', '輕輕水聲'], ['hhi', '高高哼聲'], ['hlo', '低低哼聲'], ['loud', '聲音太多']]);
  function play(k) {
    if (/^syn:/.test(k)) return;
    if (!A.init()) return; const c = AC, t = c.currentTime + .02, o = A.bus;
    const tick = (f, t0, pk, tau) => { const os = c.createOscillator(), g = c.createGain(); os.frequency.value = f; g.gain.setValueAtTime(pk, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + tau * 3); os.connect(g); g.connect(o); os.start(t0); os.stop(t0 + tau * 3 + .05); };
    const sus = (f, t0, d, pk, vib) => { const os = c.createOscillator(), g = c.createGain(); os.frequency.value = f; if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5; lg.gain.value = f * .03; l.connect(lg); lg.connect(os.frequency); l.start(t0); l.stop(t0 + d + .1); }
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(pk, t0 + .08); g.gain.setValueAtTime(pk, t0 + d - .12); g.gain.linearRampToValueAtTime(0, t0 + d); os.connect(g); g.connect(o); os.start(t0); os.stop(t0 + d + .05); };
    const nz = (t0, d, pk, f, q) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = A.noise; s.loop = true; let n = s; if (f) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; s.connect(b); n = b; }
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(pk, t0 + .08); g.gain.setValueAtTime(pk, t0 + d - .12); g.gain.linearRampToValueAtTime(0, t0 + d); n.connect(g); g.connect(o); s.start(t0); s.stop(t0 + d + .05); };
    if (k === 'knock') [.2, .9, 1.6, 2.3].forEach(x => tick(800, t + x, .07, .035));
    if (k === 'light') tick(900, t + .6, .07, .035);
    if (k === 'thump') [.3, 1.3].forEach(x => tick(160, t + x, .9, .08));
    if (k === 'stack') { sus(400, t + .1, .6, .15); sus(1200, t + .9, .6, .12); sus(2400, t + 1.7, .6, .08); }
    if (k === 'tune') { sus(130, t + .1, 2.7, .15); sus(260, t + .1, 2.7, .05); }
    if (k === 'calm') nz(t + .1, 2.7, .12, 700, 1);
    if (k === 'hhi') sus(1500, t + .1, 2.6, .12, true);
    if (k === 'hlo') sus(200, t + .1, 2.6, .12, true);
    if (k === 'loud') nz(t + .1, 1.5, .95);
  }
  const padsHTML = () => '<div class="pads2" data-pads>' + PADS.map(p => '<button class="btn btn-soft" type="button" data-pad="' + p[0] + '">' + p[1] + '</button>').join('') + '</div>';
  const kindOf = c => c.rhythm === '一下一下' ? (c.weight === '重' ? 'thump' : c.weight === '輕' ? 'light' : 'knock') : c.rhythm === '一陣一陣' ? 'stack' : c.weight === '輕' ? 'calm' : c.pitch === '高' ? 'hhi' : c.pitch === '低' ? 'tune' : 'hlo';
  const tagsHTML = c => '<span class="tag">' + c.rhythm + '</span> <span class="tag">' + c.pitch + (c.wide ? '・有高有低' : '') + '</span> <span class="tag">' + c.weight + '</span>';

  /* ═════════ [P07] 地圖 ═════════ */
  const near = (x, y) => ALL.filter(id => id in N && (N[id].main || S.sideOn)).map(id => N[id]).filter(n => Math.hypot(n.x - 30 - x, n.y + 22 - y) < 30 || Math.hypot(n.x - x, n.y - y) < 52)[0];
  function buildMap() {
    const pts = MAIN.map(id => { const n = N[id], w = 22 + n.name.length * 14;
      return '<g class="pt l-' + n.cls + ' st0" data-id="' + id + '" tabindex="0" role="button" aria-label="' + n.who + '" transform="translate(' + n.x + ' ' + n.y + ')"><circle class="hit" r="34" fill="transparent"/><circle class="ping" r="20"/>' +
        '<g class="body"><circle class="disc" r="21"/><use href="#i-' + n.icon + '" x="-14" y="-14" width="28" height="28"/></g><g class="spk"><circle cx="-10" cy="-24" r="3"/><circle cx="2" cy="-28" r="3"/><circle cx="14" cy="-24" r="3"/></g>' +
        '<g class="lab"><rect x="' + (-w / 2) + '" y="27" width="' + w + '" height="24" rx="12"/><text y="44">' + n.who + '</text></g></g>'; }).join('');
    const wk = SIDE.map(id => { const n = N[id]; return '<g class="wk l-' + n.cls + '" data-id="' + id + '" role="button" tabindex="0" aria-label="' + n.who + '" transform="translate(' + n.x + ' ' + n.y + ')" style="display:none"><circle r="24" fill="transparent"/><circle class="wkd" r="13"/><text y="5">' + n.ch + '</text></g>'; }).join('');
    $('#mapWrap').innerHTML = '<div class="vnote" id="vnote" hidden>還沒連上小鎮，先看看示範畫面。</div><div class="vseg" id="vseg" hidden role="group" aria-label="切換畫面"><button type="button" data-v="0" aria-pressed="true">2D 地圖</button><button type="button" data-v="1" aria-pressed="false" id="uSeg">Unity 畫面</button></div><svg id="mapSvg" viewBox="0 0 320 290" role="img" aria-label="小鎮簡化地圖，有四位居民">' +
      '<rect width="320" height="290" fill="var(--t-house)"/><path d="M298 -10C270 50 330 100 298 150S262 240 304 300" fill="none" stroke="var(--h-river)" stroke-width="44" stroke-linecap="round"/>' +
      '<path d="M292 24C276 58 306 92 290 124M286 180C272 206 296 236 284 266" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="2 10"/>' +
      '<path d="M40 262C58 210 70 140 70 74M70 74C100 100 128 130 150 154M150 154C190 122 220 92 246 64M150 154C190 200 225 218 248 234" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round"/>' +
      emHTML() + wk + pts + '<g id="ltg"></g><circle id="wdot" class="wdot" r="7" cx="-20" cy="-20"/>' +
      '<g class="npc l-house" id="npc0" role="button" tabindex="0" aria-label="小葵 Ping" style="transform:translate(40px,200px)"><circle class="ear" r="17"/><circle r="24" fill="transparent"/><use href="#i-sprite" x="-12" y="-12" width="24" height="24" style="color:var(--c)"/></g>' +
      '<g class="op l-market" id="op1" data-f="1" role="button" tabindex="0" aria-label="小檸" style="transform:translate(60px,196px)"><circle class="frr" r="19"/><circle r="24" fill="transparent"/><use href="#i-sprite" x="-12" y="-12" width="24" height="24" style="color:var(--h-market)"/><text class="opn" y="26">小檸</text></g>' +
      '<g class="op l-river" id="op2" data-f="2" role="button" tabindex="0" aria-label="阿藍" style="transform:translate(236px,196px)"><circle class="frr" r="19"/><circle r="24" fill="transparent"/><use href="#i-sprite" x="-12" y="-12" width="24" height="24" style="color:var(--h-river)"/><text class="opn" y="26">阿藍</text></g>' +
      '<g id="me" style="transform:translate(' + ME0.x + 'px,' + ME0.y + 'px)"><circle class="halo" r="20"/><use href="#i-sprite" x="-15" y="-15" width="30" height="30" style="color:var(--h-' + ME + ')"/></g></svg><button class="camb" id="camBtn" type="button">看全景</button><iframe id="uFrame" title="Unity 遊戲即時畫面" hidden></iframe><div class="uq" id="uq" hidden></div><div class="dpad" id="dpad" hidden><div class="dgrp"><button type="button" class="dk" data-k="l" aria-label="向左轉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button type="button" class="dk" data-k="r" aria-label="向右轉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="dcap">轉身</span></div><div class="dgrp"><button type="button" class="dk" data-k="b" aria-label="後退"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button type="button" class="dk" data-k="f" aria-label="前進"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15l7-7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="dcap">後退／前進</span></div></div><div class="camarr" id="camArr" hidden></div>';
    $('#mapWrap').classList.add('hasseg'); netUi();
    $('#mapWrap').addEventListener('click', e => {
      if (S.screen !== 'explore' || S.view !== 'map') return;
      const vb = e.target.closest('.vseg button'); if (vb) { const v = Number(vb.getAttribute('data-v')); if (v === 1 && !NET.on) { toast('還沒連上，會自動重試'); return; } uSet(v); return; }
      if (e.target.closest('.vseg')) return;
      if (S.view === 'map' && $('#mapWrap').classList.contains('ufull')) return;
      if (e.target.closest('.camb')) { CAM.full = !CAM.full; $('#camBtn').textContent = CAM.full ? '跟著我' : '看全景'; return; }
      // (小 NPC 已移除)
      const fp = el => { const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(el.style.transform || ''); return m ? [Number(m[1]), Number(m[2])] : [S.me.x, S.me.y]; };
      const goF = (el, i) => { const p = fp(el); if (Math.hypot(p[0] - S.me.x, p[1] - S.me.y) < 52) { openFriend(i); return; } walkTo(p[0] - 30, p[1] + 22); S.goF = i; };
      if (e.target.closest('.npc')) { goF($('#npc0'), 0); return; }
      const np = e.target.closest('.nop'); if (np) { openSoundSwap(np.getAttribute('data-pid')); return; }   // 點地圖上別的玩家＝交換聲音
      const op = e.target.closest('.op'); if (op) { goF(op, Number(op.getAttribute('data-f'))); return; }
      const g = e.target.closest('.pt,.wk');
      if (g) { const n = N[g.getAttribute('data-id')]; if (near(S.me.x, S.me.y) === n) { arrive(); } else walkTo(n.x - 30, n.y + 22); return; }
      const svg = $('#mapSvg'), p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); walkTo(q.x, q.y);
    });
  }
  function moveMe(x, y, dur) { const m = $('#me'); m.style.transitionDuration = dur ? dur + 's' : ''; m.style.transform = 'translate(' + x + 'px,' + y + 'px)'; S.me = { x, y }; }
  function walkTo(x, y) {
    S.goF = null; x = Math.max(14, Math.min(306, x)); y = Math.max(14, Math.min(276, y)); const d = Math.hypot(x - S.me.x, y - S.me.y), dur = Math.max(.45, d / 110);
    moveMe(x, y, dur); const dot = $('#wdot'); dot.setAttribute('cx', x); dot.setAttribute('cy', y); sfx.walk();
    clearTimeout(S.walkT); S.walkT = setTimeout(arrive, dur * 1000 + 80);
  }
  function arrive() {
    const dot = $('#wdot'); dot.setAttribute('cx', -20); dot.setAttribute('cy', -20);
    if (S.screen !== 'explore' || S.view !== 'map') return; if (S.goF != null) { const gi = S.goF; S.goF = null; openFriend(gi); return; } const n = near(S.me.x, S.me.y); if (!n) return;
    S.met[n.id] = true; S.loc = n.name; const m = $('#me'); m.classList.remove('hop'); void m.getBoundingClientRect(); m.classList.add('hop'); openRes(n.id);
  }
  function renderMap() {
    MAIN.forEach(id => { const g = document.querySelector('.pt[data-id="' + id + '"]'); if (g) { g.classList.remove('st0', 'st1', 'st2'); g.classList.add(S.woke[id] ? 'st2' : 'st0'); } });
    SIDE.forEach(id => { const g = document.querySelector('.wk[data-id="' + id + '"]'); if (g) { g.style.display = S.sideOn ? '' : 'none'; g.classList.toggle('awake', !!S.side[id]); } });
    $('#ltg').innerHTML = S.small.map((s, i) => { const n = N[s.at], x = Math.max(16, Math.min(304, n.x + (i % 2 ? -34 : 34))), y = Math.min(272, n.y + 38);
      return '<g class="lt l-' + n.cls + '" data-i="' + i + '" role="button" tabindex="0" aria-label="' + s.kind + '" transform="translate(' + x + ' ' + y + ')" style="cursor:pointer"><circle r="20" fill="transparent"/><g class="ltb"><circle class="ltd" r="11" style="' + (s.joined ? '' : 'fill:#fff') + '"/><text y="4">' + s.kind.charAt(1) + '</text></g></g>'; }).join('');
    $('#ltg').innerHTML += S.town.map(t => '<g class="tw-d" transform="translate(' + t.x + ' ' + t.y + ')"><circle class="tw-r" r="' + (10 + t.clar * 6) + '" fill="none" stroke="var(--h-' + t.cls + ')" stroke-width="3"/><circle r="' + (4 + t.clar * 2) + '" fill="var(--h-' + t.cls + ')"/></g>').join('');
    emDraw();
    [['npc0', 0], ['op1', 1], ['op2', 2]].forEach(p => { const e = document.getElementById(p[0]); if (e) e.classList.toggle('fr', !!S.friends[p[1]]); });
    renderGuide(); renderProg(); updateCount();
  }

  /* ═════════ [P08] 主要任務、進度、筆記 ═════════ */
  function noteCount(id) { return S.notes.filter(n => n.f === id).length; }
  const MAP_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2zM9 4.5v13M15 6.5v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';   /* [S116] 地圖鍵圖示 */
  const walkTip = () => '走到對方旁邊。';
  /* ═════════ [S139] 交朋友微教學：基礎教學做完、場上有其他玩家時自動出現（3 步，可略過，完成 +1 交流記號）。
     0 找到朋友（走近）→ 1 打招呼（按「♪ 打招呼」）→ 2 聽三個音照著按 → 成為朋友。人數掉回 1 人就暫停、不重來；完成／略過記在這支手機（localStorage tunein.frt） ═════════ */
  const FRT = { st: (() => { try { return localStorage.getItem('tunein.frt') || ''; } catch (e) { return ''; } })(), step: 0, last: -1 };
  const frtFriends = () => Object.keys(S.friends || {}).some(k => S.friends[k]);
  function frtSet(v) { FRT.st = v; try { localStorage.setItem('tunein.frt', v); } catch (e) {} try { renderGuide(); uqUpdate(); } catch (e) {} }
  function frtSkip() { try { sfx.tap(); } catch (e) {} frtSet('skip'); toast('之後遇到朋友，也能打招呼。', 'info', 3200); }
  function frtDone() { if (FRT.st === 'done') return; const was = FRT.st; frtSet('done'); if (was !== 'skip') { S.marks = (S.marks || 0) + 1; toast('交朋友完成！　交流記號 +1', 'ok', 4200); try { burst(innerWidth / 2, innerHeight * .4, 30, 130); } catch (e) {} } }
  function frtOn() { const base = !FRT.st && U.m === 1 && S.started && !S.ended && S.tutDone && NET.on && !!GU.u.s && (() => { try { return !!FI.seen.s; } catch (e) { return false; } })();   /* [S330] 第一次走近其他玩家才教，不是場上滿兩人就跳 */ if (base && (NET.list || []).length > 0) FRT.seen = Date.now(); return base && Date.now() - (FRT.seen || 0) < 6000; }   /* [S287] 人數掉到 0 後再撐 6 秒才收（連線抖一下，交朋友卡就會整個消失又出現） */
  function frtStep() {   // 依玩家「真的做了什麼」決定現在第幾步；回傳 0／1／2
    const me2 = NET.me || {}, nv = NET.mx == null ? null : (NET.list || []).filter(q => Math.hypot(q.x - NET.mx, q.y - NET.my) < 40)[0];
    if (me2.gt || (me2.wt || []).length || (me2.rp || []).length) return 2;
    return nv ? 1 : 0;
  }
  function frtTask() {
    if (!FRT.st && frtFriends() && S.tutDone) { frtSet('done'); return null; }   /* 以前就有朋友：不用再教 */
    if (!frtOn()) return null;
    const n = frtStep(); FRT.step = n;
    return [{ h: '走近你的朋友', p: '' }, { h: '按「朋友」打招呼', p: '' }, { h: '聽完，照順序按', p: '' }][n];
  }
  setInterval(() => { try { const on = frtOn(); if (on) { const k = frtStep(); if (k !== FRT.last) { FRT.last = k; renderGuide(); uqUpdate(); } } else if (FRT.last !== -1) { FRT.last = -1; renderGuide(); uqUpdate(); } } catch (e) {} }, 700);
  document.addEventListener('click', e => { const b = e.target && e.target.closest && e.target.closest('[data-frskip]'); if (b) frtSkip(); });
  function taskNow() {
    const awake = MAIN.filter(id => S.woke[id]).length, t = { awake, id: null, h: '', p: '' };
    { const tn = tutNow(); if (tn) { t.tut = tn.n; if (mvLesson(tn.n)) { const L = MVL[TUTO.sub]; t.h = L.s || L.h; t.p = ''; return t; } if (tn.n >= 1 && tn.n <= 5) { const TT = (tn.n === 3 && DETS.on && DETS.near) ? TUT_NEAR : (tn.n === 5 && TUTO.birdFar) ? TUT_BIRD : TUTS[tn.n]; t.h = TT.s || TT.h; t.p = ''; if ((tn.n === 3 || tn.n === 4) && !TN.on && tnResting()) { t.h = '聲音休息幾秒'; } } else { t.h = tn.n ? '可以自由逛逛了' : (S.tutOwn ? '去找花店老闆聊聊' : '新手教學'); t.p = ''; } return t; } }   // [P30] 教學中：上方卡只講教學這一步
    { const fr = frtTask(); if (fr) { t.free = true; t.frt = FRT.step; t.h = fr.h; t.p = fr.p; return t; } }   /* [S139] 交朋友微教學：優先於一般任務 */
    /* [P28d] 小鎮畫面的「下一步」只在這張卡上說一次（探測器→跟著箭頭→調清楚→種花）；不再同時出現兩個提示 */
    try { if (U.m === 1 && CODEX.cfg && awake < 4) {
      const n = seedsGet().length;
      t.free = true;   // [S330] 教學結束後「下一步」一直在：一次只說一件現在要做的事
      const say = h => { t.h = h; t.p = ''; return t; };   /* [S448] 一張卡一句動作 */
      if (TN.on) return say('慢慢拖到最清楚');
      if (DETS.on && tnResting()) return say('聲音休息幾秒');
      if (n > 0) { t.off = true; return say('', ''); }   /* [S448] 口袋有種子時不再放「口袋滿了／把聲音種回小鎮」卡片：跟「種花」按鈕上的數字重複 */
      const I = DETS.info;
      if (DETS.on && I && I.left <= 0 && I.locked > 0) return say('找居民聊聊');
      if (DETS.on) {
        if (!I) return say('停一下聽聽看');
        if (I.d < 0) return say('往別的地方走');
        if (I.d > 6) { GU.minD = GU.minD == null ? I.d : Math.min(GU.minD, I.d); return I.d > GU.minD + 6 ? say('換個方向走') : say('跟著嗶聲走'); }
        if (I.shy === 2) return say('再追近一點');
        if (I.shy === 1) return say('從旁邊慢慢靠近');
        return say('再靠近一點');
      }
      if (GU.u.m && !GU.u.mapSeen && (S.planted || []).length) return say('打開地圖看看');
      if ((DETS.en == null ? 1 : DETS.en) < DET_MIN) return say('探測器充電中');
      return say('打開探測器');
    } } catch (e) {}
    if (awake >= 4) { t.h = '四位居民都醒了'; return t; }
    if (!S.quest || S.woke[S.quest]) { const gv = giver(), gn = N[gv]; t.id = gv; t.h = '去找' + rname(gv); return t; }
    const id = pickCur(), n = N[id], r = (S.rs || []).find(x => x.id === id);
    t.id = id;
    if (r && !r.met) { t.h = '去找' + rname(id); return t; }
    const wants = r ? (r.want || []).filter(k => !(r.got || []).includes(k)).map(k => (SNAME && SNAME[k]) || k) : [];
    t.h = rname(id) + (wants.length ? '想聽 ' + wants.join('、') : '的聲音');
    return t;
  }
  // 其他玩家接了誰的委託（來自伺服器 players[].quest）；沒人接就不顯示
  function whoAcc() {
    const L = (NET.list || []).filter(q => q.quest && N[q.quest]);
    if (!NET.on || !L.length) return '';
    return '<div class="whoacc">' + L.map(q => '<span class="wa" style="background:var(--t-' + (N[q.quest].cls === 'house' || N[q.quest].cls === 'lilac' ? 'purple' : N[q.quest].cls) + ')"><i style="background:var(--h-' + (q.col || 'flower') + ')"></i>' + (HUE[q.col] || q.name || '玩家') + ' 接了 ' + N[q.quest].who + '</span>').join('') + '</div>';
  }
  /* ═════════ [S330] 引導：①按鈕「用到才出現」②下一步一直在 ③發呆時幫忙（10 秒按鈕跳、25 秒 Blip 提醒、45 秒 Blip 帶路） ═════════ */
  const GU = { u: (() => { try { return JSON.parse(localStorage.getItem('tunein.ui') || '{}') || {}; } catch (e) { return {}; } })(), fresh: {}, minD: null, key: '', since: 0, mv: 0, said: 0, best: null, acc: 0 };
  function guSave() { try { localStorage.setItem('tunein.ui', JSON.stringify(GU.u)); } catch (e) {} }
  const guNew = k => GU.fresh[k] ? ' sdx-new' : '';
  function guOpen(k) { if (!GU.u[k]) { GU.u[k] = 1; GU.fresh[k] = 1; guSave(); } }
  function guReset() { try { if (localStorage.getItem('tunein.ungate') === '1') { localStorage.removeItem('tunein.keyintro4'); localStorage.removeItem('tunein.frt'); localStorage.removeItem('tunein.bandIntro'); localStorage.removeItem('tunein.det1'); BANDS.intro = false; FRT.st = ''; KI.done = false; } } catch (e) {} try { localStorage.removeItem('tunein.ui'); localStorage.removeItem('tunein.ungate'); localStorage.removeItem('tunein.intro'); FI.seen = {}; } catch (e) {} GU.u = {}; GU.fresh = {}; }
  function guNear() { try { return NET.mx != null && (NET.list || []).some(q => Math.hypot(q.x - NET.mx, q.y - NET.my) < 40); } catch (e) { return false; } }
  function guUnlock() {
    try {
      if (!S.started || !S.tutDone) return;
      let all = false; try { all = localStorage.getItem('tunein.ungate') === '1'; } catch (e) {}
      const me2 = NET.me || {};
      if (all || seedsGet().length > 0 || (S.planted || []).length > 0) guOpen('m');
      if (all || Object.keys(bookGet()).length >= 3) guOpen('q');
      if (all || seedsGet().length > 0 || (S.planted || []).length > 0) guOpen('plant');
      if (all || Object.keys(bookGet()).length >= 2) guOpen('run');
      if (all || guNear() || Object.keys(S.friends || {}).some(k => S.friends[k]) || me2.gt || (me2.wt || []).length || (me2.rp || []).length || notiList().length) guOpen('s');
    } catch (e) {}
  }
  document.addEventListener('click', e => { const b = e.target && e.target.closest && e.target.closest('.tkb[data-open]'); if (!b) return; const k = b.getAttribute('data-open'); delete GU.fresh[k]; b.classList.remove('sdx-new'); if (k === 'm') { GU.u.mapSeen = 1; guSave(); } }, true);
  function guNudge(q) { $$('.sdx-nudge').forEach(x => { if (!q || !x.matches(q)) x.classList.remove('sdx-nudge'); }); const b = q && document.querySelector(q); if (b) b.classList.add('sdx-nudge'); }
  setInterval(() => {
    try {
      const sh = $('#sheet'), idle = U.m === 1 && S.started && !S.ended && S.tutDone && S.screen === 'explore' && !document.hidden && !S.talkOn && !TN.on && !CINE.on && !(sh && !sh.hidden) && !(MP && MP.on) && !FI.k;
      const now = Date.now();
      if (!idle) { guNudge(''); GU.since = GU.mv = now; return; }
      /* [S431] 她說聲音累積的 UI 不用顯示：拿掉「小鎮第 N 天…」提示（之前種的花仍留在場景） */
      const n = seedsGet().length, t = taskNow(), key = t.h + '|' + n + '|' + (DETS.on ? 1 : 0), d = DETS.on && DETS.info && DETS.info.d >= 0 ? DETS.info.d : null;
      if (CTL.joy || CTL.held.f || CTL.held.b || CTL.held.l || CTL.held.r) GU.mv = now;
      if (key !== GU.key) { GU.key = key; GU.since = now; GU.said = 0; GU.best = d; }
      else if (d != null && (GU.best == null || d < GU.best - 2)) { GU.best = d; GU.since = now; GU.said = 0; }   /* 有在靠近＝有進展，不打擾 */
      const wait = now - GU.since;
      guNudge(wait > 10000 && now - GU.mv > 10000 ? (n > 0 ? (document.querySelector('.sdx-go.big') ? '.sdx-go.big' : '.tkb[data-open="m"]') : DETS.on ? '' : t.h === '打開地圖看看' ? '.tkb[data-open="m"]' : '#btnDet') : '');
      if (wait > 25000 && GU.said === 0) { GU.said = 1; const gd = $('#guide'); if (!t.off && !(gd && !gd.hidden && gd.getBoundingClientRect().height > 2)) toast('Blip：' + (t.p || t.h), 'info', 4200); }
      else if (wait > 45000 && GU.said === 1) { GU.said = 2; if (n > 0) { if (now - GDE.lastAuto > 30000) guideAsk(false, true); } else if (DETS.on && !GDE.on && now - GDE.lastAuto > 30000) { toast('Blip：跟我來！', 'info', 2600); guideAsk(false, true); } }
      else if (wait > 100000) { GU.since = now; GU.said = 0; }
    } catch (e) {}
  }, 1000);

  /* ═════════ [S331] 按鍵逐步解鎖：探測器／種花＝鎖頭（位置不動，點了告訴你要先做什麼）；跑步／地圖／圖鑑／交流＝用到才出現。一次只解鎖提示一個 ═════════ */
  const LK = { now: null };
  function tnResting() { try { const id = TNC.near, left = id ? (TNC.cool[id] || 0) - Date.now() : 0; return left > 0 && left < 15000; } catch (e) { return false; } }
  function lkState() {
    let all = false; try { all = localStorage.getItem('tunein.ungate') === '1'; } catch (e) {}
    const tut = tutActive(), i = tut ? tutIdx() : 9;
    return { det: !all && tut && i < 2, plant: !all && (tut ? i < 5 : !GU.u.plant), run: !all && !runOpen(), m: !(GU.u.m && !tut), q: !(GU.u.q && !tut), s: !(GU.u.s && !tut) };
  }
  function lkWhy(det) {
    if (det) return tutIdx() === 0 ? '先跟花店老闆說話。' : '先學會移動，探測器就會打開。';
    return '先收到一個聲音，才能種花。';
  }
  function lkTick() {
    try {
      if (!(U.m === 1 && S.started && !S.ended)) return;
      guUnlock(); const n = lkState(), b = document.body;
      b.classList.toggle('lk-det', n.det); b.classList.toggle('lk-plant', n.plant); b.classList.toggle('lk-run', n.run);
      LK.now = n;
      fiTick();
    } catch (e) {}
  }
  setInterval(lkTick, 400);
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest && e.target.closest('#btnDet, #seedTray .sdx-go[data-open]'); if (!t || !LK.now) return;
    const det = t.id === 'btnDet'; if (!(det ? LK.now.det : LK.now.plant)) return;
    e.stopImmediatePropagation(); e.preventDefault(); toast(lkWhy(det), 'warn', 2600, true);
  }, true);
  /* ═════════ [S333] 功能解鎖小教學：每個功能第一次用得到的當下跳一張卡。一次一張、每支手機只出現一次、不打斷對話／調頻／演出 ═════════ */
  const FI = { seen: (() => { try { return JSON.parse(localStorage.getItem('tunein.intro') || '{}') || {}; } catch (e) { return {}; } })(), k: null, el: null, t: null, at: 0 };
  const hiFrom = () => { try { return NET.on && S.tutDone ? (NET.list || []).find(q => q.gt === NET.pid && !((NET.me || {}).fr || []).includes(q.pid)) || null : null; } catch (e) { return null; } };   /* [S383] 正在跟我打招呼的人 */
  const FI_LIST = [
    { k: 'hi', q: '.tkb[data-open="s"]', h: '有人打招呼', p: '聽三個音，照著按。', go: '回應', urgent: 1, when: () => !!hiFrom(), act: () => { const q = hiFrom(); if (!q) return; grHide(q.pid); notiDrop(q.pid); greetPid(q.pid); } },
    { k: 'det', q: '#btnDet', h: '探測器', p: '按下去找聲音。', when: () => true },
    { k: 's', q: '.tkb[data-open="s"]', h: '遇到朋友了', p: '點它打招呼。', go: '打開', when: () => guNear() || frtFriends() || !!(NET.me || {}).gt || notiList().length > 0 },
    { k: 'swap', q: '.tkb[data-open="s"]', h: '交換聲音', p: '和朋友各選一個聲音。', go: '打開', when: () => frtFriends() && (NET.list || []).length > 0 },
    { k: 'plant', q: '.sdx-go.big', h: '種花', p: '把聲音種回小鎮。', when: () => seedsGet().length > 0 },
    { k: 'm', q: '.tkb[data-open="m"]', h: '小鎮地圖', p: '看看哪裡能種。', go: '打開', when: () => seedsGet().length > 0 || (S.planted || []).length > 0 },
    { k: 'run', q: '#runBtn', h: '跑步', p: '點一下開始跑。', when: () => true },
    { k: 'q', q: '.tkb[data-open="q"]', h: '聲音圖鑑', p: '收過的聲音在這。', go: '打開', when: () => Object.keys(bookGet()).length >= 3 }
  ];
  function fiSave() { try { localStorage.setItem('tunein.intro', JSON.stringify(FI.seen)); } catch (e) {} }
  function fiTarget(q) { const t = document.querySelector(q); if (!t || t.hidden) return null; const r = t.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.bottom <= innerHeight + 1 && getComputedStyle(t).visibility !== 'hidden' ? t : null; }
  function fiFree() { const sh = $('#sheet'); return U.m === 1 && S.started && !S.ended && S.tutDone && !tutActive() && S.screen === 'explore' && S.view === 'map' && !document.hidden && !S.talkOn && !TN.on && !CINE.on && !(MP && MP.on) && !(sh && !sh.hidden) && !document.body.classList.contains('talking') && !document.querySelector('.sdx-tm:not([hidden])') && !document.querySelector('.sdx-res') && !document.querySelector('.sdx-seeds') && Date.now() > (FI.wait || 0) && Date.now() - (S.tutDoneAt || 0) > 300; }
  function fiWant() { return fiFree() && FI_LIST.some(it => !FI.seen[it.k] && it.when() && fiTarget(it.q)); }   /* [S336] 還有解鎖卡沒跳 */
  function fiClose(done) { if (!FI.k) return; clearTimeout(FI.tm); if (done) { FI.seen[FI.k] = 1; if (FI.k === 'hi') FI.seen.s = 1; fiSave(); FI.at = Date.now(); } FI.k = null; FI.t = null; FI.el.hidden = true; document.body.classList.remove('fi-on'); window.__fiHold = false; const q = window.__fiQ; window.__fiQ = null; if (q) setTimeout(() => toast(...q), 500); }
  function fiAct(use) { const t = FI.t, cur = FI_LIST.find(x => x.k === FI.k); try { ensureAudio(); sfx.tap(); } catch (x) {} fiClose(true); if (!use) return; if (cur && cur.act) cur.act(); else if (t) t.click(); }
  function fiPlace(t) {
    const r = t.getBoundingClientRect(), P = 6, ring = FI.el.firstChild, c = FI.el.lastChild, h = r.height + P * 2;
    ring.style.cssText = 'left:' + (r.left - P) + 'px;top:' + (r.top - P) + 'px;width:' + (r.width + P * 2) + 'px;height:' + h + 'px;border-radius:' + Math.round(Math.min(28, h / 2)) + 'px';
    /* [S383] 卡片放在小鎮畫面正中間（一次只出這一張，其他提示讓位） */
    const f = $('#uFrame'), fr = f && !f.hidden ? f.getBoundingClientRect() : null, mid = fr && fr.height > 100 ? fr.top + fr.height / 2 : innerHeight / 2;
    const ch = c.offsetHeight, cw = c.offsetWidth; let y = Math.max(12, mid - ch / 2);
    if (r.right > (innerWidth - cw) / 2 && r.left < (innerWidth + cw) / 2 && r.top - P < y + ch && r.bottom + P > y) y = r.top < mid ? r.bottom + P + 8 : r.top - P - 8 - ch;   /* 小手機：不蓋住要按的那顆鍵 */
    c.style.top = Math.round(y) + 'px';
  }
  function fiShow(it, t) {
    if (!FI.el) {
      const el = document.createElement('div'); el.className = 'sdx-fi'; el.hidden = true;
      el.innerHTML = '<button type="button" class="sdx-fir"></button><div class="sdx-fic" role="status"><span class="sdx-fii" aria-hidden="true"></span><div class="sdx-fit"><b class="sdx-fie">新功能</b><h3 class="sdx-tmh" id="fiH"></h3><p class="sdx-tmp"></p></div><button type="button" class="btn btn-ink" data-k="main"></button><button type="button" class="sdx-tms" data-k="ok" aria-label="先不要">×</button></div>';
      document.body.appendChild(el); FI.el = el;
      document.addEventListener('click', e => { if (FI.k && FI.t && FI.t.contains(e.target)) fiClose(true); }, true);   /* [S381] 直接按那顆鍵也算看過 */
      el.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; const it2 = FI_LIST.find(x => x.k === FI.k); fiAct(b.getAttribute('data-k') === 'main' && !!(it2 && it2.go)); });
    }
    const el = FI.el, svg = t.querySelector('svg'); FI.k = it.k; FI.t = t;
    el.querySelector('.sdx-fir').setAttribute('aria-label', it.h);
    el.querySelector('.sdx-fii').innerHTML = svg ? svg.outerHTML : '';
    el.querySelector('.sdx-tmh').textContent = it.h; el.querySelector('.sdx-tmp').textContent = it.p;
    el.querySelector('[data-k="main"]').textContent = it.go || '知道了';
    el.querySelector('[data-k="ok"]').hidden = !it.go;
    el.hidden = false; if (document.body.classList.contains('toasting') && toast.last && Date.now() - (toast.at || 0) < 600) window.__fiQ = toast.last;   /* [S336] 只有剛跳出、還來不及看的通知才補播（以前看過的也重播一次） */ window.__fiHold = true; document.body.classList.add('fi-on'); fiPlace(t);
    clearTimeout(FI.tm); FI.tm = setTimeout(() => { if (FI.k === it.k) fiClose(true); }, 7000);   /* [S381] 7 秒自動收起 */
    try { sfx.pop(); navigator.vibrate && navigator.vibrate(30); } catch (e) {}
  }
  function fiTick() {
    try {
      if (tutActive()) FI.at = Date.now() - 12000;   /* [S431] 教學結束後隔約 8 秒才跳「新功能」卡，不跟完成卡連著跳 */
      if (tutActive()) { const i = tutIdx(), d = !FI.seen.det && i >= 2 && i <= 5, pl = !FI.seen.plant && i === 5; if (d) FI.seen.det = 1; if (pl) FI.seen.plant = 1; if (d || pl) fiSave(); }   /* 新手教學已經教過的不再跳 */
      if (FI.k && FI.k !== 'hi' && !FI.seen.hi && hiFrom() && fiTarget('.tkb[data-open="s"]')) fiClose(false);
      if (FI.k === 'hi' && !hiFrom()) { fiClose(false); return; }
      if (FI.k) { const t = FI.t && FI.t.isConnected ? FI.t : null, it = FI_LIST.find(x => x.k === FI.k), t2 = t || fiTarget(it.q); if (!fiFree() || !t2) { fiClose(false); return; } FI.t = t2; fiPlace(t2); return; }
      if (!fiFree() || CTL.joy) return;   /* [S383] 手指還在推移動鍵就先不跳 */   /* [S335] 解鎖的當下就跳；其他通知排在卡片後面 */
      for (const it of FI_LIST) { if (FI.seen[it.k] || !it.when() || (!it.urgent && Date.now() - FI.at < 20000)) continue; const t = fiTarget(it.q); if (!t) continue; fiShow(it, t); return; }
    } catch (e) {}
  }

  /* [S331] 走不過去的時候一定說原因：教學邊界＝寫出要先完成哪一步；水邊／小鎮盡頭＝叫你換路 */
  /* [S361] 不再另外跳紅色卡片：同一張提示卡直接換成原因＋抖一下，要按的鍵用聚光圈指出來（一次只出一個提示） */
  const WL = { until: 0, tm: 0 };
  function wallStep() { return ['先去找花店老闆說話。', '先往前走走看。', '先按下方的「探測器」鍵。', '先照著方向找到聲音。', '先把聲音調清楚。', '先按「種花」種下聲音。', '先按「自由逛逛」。'][tutIdx()]; }
  function wallHit() { return Date.now() < WL.until; }
  function wallShow() {
    if (!tutActive()) { toTown({ tunein: 'tut', on: false }); WL.until = 0; return; }   /* 教學已結束但小鎮還鎖著 → 解開 */
    if (CINE.on || wallHit()) return;
    WL.until = Date.now() + 3500; try { navigator.vibrate && navigator.vibrate(40); } catch (e) {}
    try { renderGuide(); } catch (e) {}
    const g = $('#guide'); if (g) { g.classList.remove('sdx-wallhit'); void g.offsetWidth; g.classList.add('sdx-wallhit'); }
    const i = tutIdx(), tb = i === 2 ? $('#btnDet') : i === 5 ? document.querySelector('.sdx-go.big') : null; if (tb) tb.classList.add('sdx-wn');
    clearTimeout(WL.tm); WL.tm = setTimeout(() => { WL.until = 0; $$('.sdx-wn').forEach(x => x.classList.remove('sdx-wn')); if (g) g.classList.remove('sdx-wallhit'); try { renderGuide(); } catch (e) {} }, 3500);
  }
  window.addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'wall' || Date.now() - WL.at < 6000) return; WL.at = Date.now(); toast(d.why === 'water' ? '前面是水，找橋走過去。' : '到小鎮盡頭了，轉身往回走。', 'warn', 2600, true); });

  /* [S380] 「找到○○了！」放在下方任務卡（不在畫面上多疊一張）；卡片被藏起來時才用提示條 */
  let FND = null;
  function foundCard(who) {
    const h = who === 'bird' ? '找到小鳥了！' : '找到花店老闆了！'; FND = { h, until: Date.now() + 2800 }; renderGuide();
    const g = $('#guide'), r = g && g.getBoundingClientRect();
    if (!g || g.hidden || !r || r.height < 2 || getComputedStyle(g).visibility === 'hidden') toast(h, 'ok', 2600, true);
    setTimeout(() => { try { renderGuide(); } catch (e) {} }, 2850);
  }
  function renderGuide() {
    const g = $('#guide'), show = S.started && S.screen === 'explore' && S.view === 'map'; g.hidden = !show; g.style.display = show ? '' : 'none'; guUnlock();
    $$('.pt,.wk').forEach(p => p.classList.remove('task')); if (!show) return;
    if (S.quest && S.woke[S.quest]) setQuest(null);
    const t = wallHit() && tutActive() ? Object.assign({}, taskNow(), { h: wallStep(), p: '' }) : taskNow(), dots = t.frt != null ? [0, 1, 2].map(i => '<i style="background:var(--h-flower);opacity:' + (i <= t.frt ? 1 : .3) + '"></i>').join('') : t.free ? '' : t.tut != null ? (t.tut < 1 ? [] : [1, 2, 3, 4, 5]).map(i => '<i style="background:var(--h-flower);opacity:' + (i <= t.tut ? 1 : .3) + '"></i>').join('') : MAIN.map(id => '<i style="background:var(--h-' + id + ');opacity:' + (S.woke[id] ? 1 : .3) + '"></i>').join('');
    const html = '<div class="tk-top"><span class="tk-eye">' + (t.frt != null ? '交朋友' : t.tut != null ? '教學' : '下一步') + '</span><span class="tk-dots">' + dots + '<b class="num">' + (t.frt != null ? (t.frt + 1) + '/3' : t.free ? '' : t.tut != null ? (t.tut < 1 ? '' : Math.min(5, t.tut) + '/5') : t.awake + '/4') + '</b></span><span class="tk-btns">' + (GU.u.q ? '<button type="button" class="tkb' + guNew('q') + '" data-open="q" aria-label="任務單"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v3H8zM6 6h12v15H6zM9 12h6M9 16h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' : '') + (GU.u.m ? '<button type="button" class="tkb' + guNew('m') + '" data-open="m" aria-label="地圖">' + MAP_ICO + '</button>' : '') + (GU.u.s && socialRows().length ? '<button type="button" class="tkb' + guNew('s') + '" data-open="s" aria-label="交流"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="9" r="2.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15.5 14.2c3 0 5.5 1.8 5.5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><b class="bdg">' + socialRows().length + '</b></button>' : '') + '</span></div>' +
      '<div class="tk-main' + (S.acc && Date.now() - S.acc < 4000 ? ' ok' : '') + '">' + (t.id ? '<span class="tk-dot" style="background:var(--h-' + N[t.id].cls + ')"></span>' : '') + '<div><p class="tk-h">' + t.h + '</p><p class="tk-p">' + t.p + '</p></div>' + (t.frt != null ? '<button type="button" class="btn-text tk-skip" data-frskip>略過</button>' : '') + '</div>';
    const off = !!(t.off && !(FND && Date.now() < FND.until)); g.classList.toggle('tk-off', off);   /* [S448] 沒有要說的：只拿掉文字卡，右上角任務單／地圖鈕照舊 */
    const fnd = FND && Date.now() < FND.until, out = off ? html.slice(0, html.indexOf('<div class="tk-main')) : fnd ? html.slice(0, html.indexOf('<div class="tk-main')) + '<div class="tk-main found" role="status"><svg class="tk-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.7l-5.6 3.1 1.3-6.2L3 9.3l6.3-.7z"/></svg><p class="tk-h">' + FND.h + '</p></div>' : html;
    g.classList.toggle('tk-found', !!fnd);
    if (g.__h !== out) { g.__h = out; g.innerHTML = out; }   // 內容沒變就不重畫（避免上方介面一直閃、跳動）
    if (t.id) { const pt = document.querySelector('[data-id="' + t.id + '"]'); if (pt && t.awake < 4) pt.classList.add('task'); }
    MAIN.forEach(id => { const pt = document.querySelector('[data-id="' + id + '"]'); if (pt) pt.classList.toggle('lockp', !S.woke[id] && !srcOn(id)); });
  }
  function accOK(id) { toast('接受任務成功' + (id && N[id] ? '：叫醒' + N[id].who : ''), 'ok', 5000); burst(innerWidth / 2, innerHeight * .32, 28, 130); }
  function setQuest(id) { if (id && !S.quest) { try { toTown({ tunein: 'jump' }); } catch (x) {} S.acc = Date.now(); accOK(id); setTimeout(renderGuide, 4200); } S.quest = id || null; try { renderGuide(); renderMap(); } catch (e) {} if (NET.on && NET.joined) netPost('/quest', { pid: NET.pid, quest: S.quest || '' }); uqUpdate(); }

  /* ═════════ [P09] 任務單（線索收集）與交流 ═════════ */
  const QNAME = { flower: '花店老闆', house: '奶奶', market: '市場阿姨', river: '釣魚大叔' };
  const frIdx = pid => { let k = 0; for (const ch of pid) k += ch.charCodeAt(0); return k % FR.length; };
  const pName = q => (q.name || HUE[q.col] || '訪客');
  function socialRows() {
    const rows = [], seen = {};
    NET.k2p = {}; if (NET.on) (NET.list || []).forEach(q => { const k = frIdx(q.pid); if (seen[k]) return; seen[k] = 1; if (q.name) FR[k].name = q.name; NET.k2p[k] = q.pid; rows.push(k); });
    else FR.forEach((f, k) => rows.push(k));
    return rows;
  }
  const rname = id => { const r = (S.rs || []).find(x => x.id === id); return (r && r.name) || (N[id] && N[id].who) || ''; };   // 居民名字以伺服器為準（市場阿姨、釣魚大叔）
  /* [P101] 聲音圖鑑（取代舊的「叫醒居民」任務單）：8 個聲音點，找到的顯示彩蛋，沒找到的顯示 NPC 線索＝玩家永遠知道下一步 */
  function bookGet() { try { return JSON.parse(localStorage.getItem('tunein.book') || '{}'); } catch (e) { return {}; } }
  /* [S12] 聲音交換：朋友送的聲音（還沒自己找到＝灰色「朋友給的」＋方向提示；自己找到才算進圖鑑） */
  function giftGet() { try { return JSON.parse(localStorage.getItem('tunein.gift') || '{}'); } catch (e) { return {}; } }
  function giftAdd(id, fn) { try { const g = giftGet(); g[id] = fn || '朋友'; localStorage.setItem('tunein.gift', JSON.stringify(g)); } catch (e) {} }
  const myMel = () => { const k = Math.max(0, COLS.indexOf(ME)); return [k % 3, (k + 1) % 3, (k + 2) % 3]; };
  function playMel(m) { m.forEach((v, j) => tone(NF[v], 'triangle', .12, .4, j * .45)); }
  const melPid = pid => { let h = 5381; for (const ch of String(pid)) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0; return [h % 3, Math.floor(h / 3) % 3, Math.floor(h / 9) % 3]; };   // 每位玩家自己的三音招呼聲（由 pid 決定，兩支手機算出來一樣）
  function becameFriends(pid) {   // 雙方成為朋友：兩支手機都跳同樣的訊息（只跳一次）
    NET.fdone = NET.fdone || {}; if (NET.fdone[pid]) return; NET.fdone[pid] = 1;
    const q = (NET.list || []).find(x => x.pid === pid) || { pid, col: 'flower' }, k = frIdx(pid), f = FR[k], nm = pName(q);
    if (q.name) f.name = q.name; S.friends[k] = 1; S.marks++; grHide(pid); vib([30, 40, 30, 40, 90]); try { frtDone(); } catch (e) {} sfx.got(); try { renderMap(); burst(innerWidth / 2, innerHeight * .4, 26, 120); } catch (e) {}
    openSheet('<div class="frnew l-' + f.col + '"><span class="ico">' + icon('door') + '</span><div class="frt"><b>' + escH(nm) + '</b><span>成為朋友了！交流記號 +1</span></div>' + CLOSE + '</div><div class="frb"><button class="btn btn-ink" type="button" id="frSw3">♪ 交換聲音</button><button class="btn btn-soft" type="button" data-close>先不用</button></div>'); try { $('#sheet').classList.add('dlgmode'); document.body.classList.add('talking'); } catch (x) {}   /* [S199] 新朋友卡：改成不壓暗畫面的小卡（一列名字＋兩顆按鈕），不再整片底部面板疊住上方 UI */
    $('#frSw3').addEventListener('click', () => openSoundSwap(pid));
  }
  function frHead(q) { const f = FR[frIdx(q.pid)]; return '<div class="sh-h l-' + f.col + '"><span class="ico">' + icon('door') + '</span><div><h2>' + pName(q) + '</h2><p class="cap">旁邊的訪客</p></div>' + CLOSE + '</div>'; }
  function hearSheet(pid) {   // 聽對方的三個音，照著按出來（雙方各做一次，可以同時進行）
    const q = (NET.list || []).find(x => x.pid === pid); if (!q) return; const k = frIdx(pid), f = FR[k], nm = pName(q), head = frHead(q), target = melPid(pid); let inp = [];
    NET.waitPid = null;
    openSheet(head + '<p>' + nm + '在打招呼！聽三個音，照著按。</p><button class="btn btn-soft btn-block" type="button" id="frHear">▶ 再聽一次</button><div class="mel l-' + f.col + '" id="frIn"><i></i><i></i><i></i></div><div class="keys"><button class="btn btn-soft" type="button" data-kn="0">低</button><button class="btn btn-soft" type="button" data-kn="1">中</button><button class="btn btn-soft" type="button" data-kn="2">高</button></div><p class="cap" id="frMsg">照順序按</p>');
    const dots = () => $$('#frIn i').forEach((d, j) => d.classList.toggle('on', j < inp.length));
    $('#frHear').addEventListener('click', () => { ensureAudio(); playMel(target); });
    setTimeout(() => { if (!$('#sheet').hidden) playMel(target); }, 350);
    $$('#sheetBody [data-kn]').forEach(bn => bn.addEventListener('click', async () => {
      ensureAudio(); const v = Number(bn.getAttribute('data-kn')); tone(NF[v], 'triangle', .12, .4); inp.push(v); dots(); if (inp.length < 3) return;
      if (!inp.every((x, j) => x === target[j])) { $('#frMsg').textContent = '好像不太一樣，再聽一次看看。'; inp = []; dots(); sfx.oops(); return; }
      const j2 = await netPost('/greet', { pid: NET.pid, to: pid, done: true }); if (!j2) toast('連線失敗了，請稍後再試一次。', 'warn', 6000);
      if (j2 && j2.mutual) { becameFriends(pid); return; }
      openSheet(head + '<div class="bub small l-' + f.col + '">聽到啦！你認出' + nm + '了。</div><p class="murmur">等他也認出你，就是朋友</p><button class="btn btn-soft btn-block" type="button" id="frMy2">▶ 再播放一次我的聲音</button>'); $('#frMy2').addEventListener('click', () => { ensureAudio(); playMel(melPid(NET.pid)); });
    }));
  }
  async function greetPid(pid) {   // 雙方都可以同時按「打招呼」：各自送出招呼聲、各自聽出對方的三個音，兩邊都完成才成為朋友
    const q = (NET.list || []).find(x => x.pid === pid); if (!q) { toast('對方離開了。'); return; }
    const k = frIdx(pid); if (q.name) FR[k].name = q.name; if (S.friends[k]) { openSoundSwap(pid); return; }
    ensureAudio(); grHide(pid); const me2 = NET.me || {};
    if ((me2.wt || []).includes(pid)) { openSheet(frHead(q) + '<p>你已經認出對方了，再等他認出你的聲音。</p><button class="btn btn-soft btn-block" type="button" id="frMy">▶ 再播放一次我的聲音</button>'); $('#frMy').addEventListener('click', () => { ensureAudio(); playMel(melPid(NET.pid)); }); return; }
    if (me2.gt !== pid) { const j = await netPost('/greet', { pid: NET.pid, to: pid }); if (!j) toast('連線失敗了，請稍後再試一次。', 'warn', 6000); NET.lastPoll = 0; playMel(melPid(NET.pid)); }
    if (q.gt === NET.pid || (me2.rp || []).includes(pid)) { setTimeout(() => hearSheet(pid), 900); return; }   // 對方也打了招呼：我的招呼聲放完，馬上換聽他的
    NET.waitPid = pid;
    openSheet(frHead(q) + '<p>招呼已經送出，等' + pName(q) + '回你<span class="xs-dots" aria-hidden="true"><i></i><i></i><i></i></span></p><button class="btn btn-soft btn-block" type="button" id="frMy">▶ 再播放一次我的聲音</button>');
    $('#frMy').addEventListener('click', () => { ensureAudio(); playMel(melPid(NET.pid)); });
  }
  const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };   /* [S152] iOS Safari 不支援震動，所以橫幅／動畫／聲音是主提示，震動只是 Android 的加分 */
  /* [S295] 通知中心（像 LINE）：打招呼、交換邀請都會留一則，橫幅過了還在；右上人像鈕顯示紅點數字，點開「附近的玩家」最上面就是 */
  const NOTI = { m: {}, sig: '' };
  function notiList() { const now = Date.now(), L = []; Object.keys(NOTI.m).forEach(k => { const n = NOTI.m[k], xs = k.indexOf('xs') === 0; if (now - n.t > (xs ? 50000 : 150000)) delete NOTI.m[k]; else L.push(n); }); return L.sort((a, b) => b.t - a.t); }
  function notiDrop(key) { if (key && NOTI.m[key]) { delete NOTI.m[key]; notiSync(); } }
  function notiSync() {
    const L = notiList(), n = L.length, sig = L.map(x => x.key).join(',');
    try { $$('.tkb[data-open="s"]').forEach(b => { b.classList.toggle('noti', n > 0); const g = b.querySelector('.bdg'); if (g) { const t = String(n > 0 ? n : socialRows().length); if (g.textContent !== t) g.textContent = t; } const al = n > 0 ? '交流，有 ' + n + ' 則新通知' : '交流'; if (b.getAttribute('aria-label') !== al) b.setAttribute('aria-label', al); }); } catch (e) {}
    if (sig !== NOTI.sig) { NOTI.sig = sig; try { if ($('#socList')) openSocial(); } catch (e) {} }
  }
  setInterval(notiSync, 1000);
  const GR = { el: null, pid: null, t1: 0, t2: 0, exp: null };
  function grHide(key, keep) { if (!GR.el || (key && GR.pid !== key)) return; if (!keep) notiDrop(GR.pid); clearTimeout(GR.t1); clearTimeout(GR.t2); const e = GR.el; GR.el = null; GR.pid = null; GR.exp = null; e.classList.add('out'); setTimeout(() => { try { e.remove(); } catch (x) {} }, 280); }
  function bnShow(key, o) {   /* [S153] 頂部橫幅（不擋操作）：打招呼、交換邀請共用。o = { col, title, sub, btn, tap, ms, mel } */
    if (GR.pid === key) return; { const f0 = GR.exp, op = GR.pid; grHide(undefined, true); if (f0) { f0(); notiDrop(op); } }
    NOTI.m[key] = { key, col: o.col, title: o.title, sub: o.sub, btn: o.btn, tap: o.tap, t: Date.now() }; notiSync();   /* [S295] 橫幅消失後仍留在「附近的玩家」的新通知列 */   /* 被別的橫幅換掉＝當作沒理會，執行上一個的 exp */
    const e = document.createElement('div');
    e.className = 'grbn'; e.setAttribute('role', 'alert'); e.style.setProperty('--gc', 'var(--av-' + (o.col || 'default') + ', var(--lilac))');
    e.innerHTML = '<i class="grbn-av" aria-hidden="true"><b>♪</b></i><span class="grbn-t"><b>' + o.title + '</b><small>' + o.sub + '</small></span><span class="grbn-b">' + o.btn + '</span>';
    document.body.appendChild(e); GR.el = e; GR.pid = key; GR.exp = o.exp || null;
    e.addEventListener('click', () => { grHide(); notiDrop(key); try { sfx.tap(); } catch (x) {} o.tap(); });
    try { ensureAudio(); if (o.mel) playMel(o.mel); else sfx.got(); } catch (x) {} vib([40, 60, 40, 60, 120]);
    GR.t1 = setTimeout(() => { if (GR.el === e) { vib([30, 50, 30]); e.classList.add('again'); setTimeout(() => e.classList.remove('again'), 900); } }, 9000);
    GR.t2 = setTimeout(() => { const f1 = GR.el === e ? GR.exp : null; grHide(key, true); if (f1) { f1(); notiDrop(key); } }, o.ms || 30000);
  }
  function grShow(q) { const f = FR[frIdx(q.pid)]; bnShow(q.pid, { col: f.col, title: escH(pName(q)) + '在打招呼！', sub: '點一下，聽聽他的聲音', btn: '回應', tap: () => greetPid(q.pid), mel: melPid(q.pid) }); }
  const EVT = { mtn: '山唱歌了！', fish: '魚跳起來了！', chick: '小雞開心跳！', mush: '蘑菇跳過來了！' };
  const EVC = { el: null };
  function evcHide() { const e = EVC.el; if (!e) return; EVC.el = null; e.classList.add('out'); setTimeout(() => { try { e.remove(); } catch (x) {} }, 260); }
  function evcPlace() {   /* [S185] 事件說明條：貼在小鎮畫面下緣；下面有「跟○○聊聊」列時放到它的上面，不再蓋住（原本兩個疊在一起） */
    const el = EVC.el; if (!el || !el.isConnected) return; const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null; if (!r || r.width < 40) return;
    let bot = innerHeight - r.bottom + 14; const tk = $('#t3talk'); if (tk && !tk.hidden) { const q = tk.getBoundingClientRect(); if (q.height > 0 && q.top < r.bottom && q.bottom > r.top) bot = Math.max(bot, innerHeight - q.top + 10); }
    el.style.left = (r.left + r.width / 2) + 'px'; el.style.top = 'auto'; el.style.bottom = Math.max(8, Math.round(bot)) + 'px'; el.style.maxWidth = (r.width - 24) + 'px';
  }
  window.addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'evcam') return; if (!d.on) { evcHide(); return; }   /* [S153] 事件鏡頭：切過去時說明「發生了什麼」，並讓玩家能點一下回到自己 */
    evcHide(); const el = document.createElement('div'); el.className = 'evcap'; el.setAttribute('role', 'status');
    el.innerHTML = '<i aria-hidden="true">♪</i><span><b>' + (EVT[d.cat] || '你的聲音有回應了！') + '</b><small>點一下回來</small></span>';
    document.body.appendChild(el); EVC.el = el;
    try { evcPlace(); } catch (x) {}   /* [S185] 位置改由 evcPlace 算（會閃開下方的「聊聊」列） */ /* [S183] 事件說明條改放小鎮畫面下緣：原本在上方，會蓋住右上的記事本／地圖鈕與聲音計數 */
    const fl = document.createElement('div'); fl.className = 'evflash'; document.body.appendChild(fl); setTimeout(() => { try { fl.remove(); } catch (x) {} }, 400);
    el.addEventListener('click', () => { evcHide(); try { sfx.tap(); } catch (x) {} toTown({ tunein: 'evskip' }); }); vib(18); });
  function netSocial(mm, list) {   // 別人向我打招呼 → 提示；雙方都打過招呼 → 成為朋友
    NET.gseen = NET.gseen || {};
    list.forEach(q => { const k = frIdx(q.pid);
      if (q.gt === NET.pid && NET.waitPid === q.pid && !$('#sheet').hidden) { NET.gseen[q.pid] = 1; grHide(q.pid); hearSheet(q.pid); }
      if (q.gt === NET.pid && !(mm.fr || []).includes(q.pid)) { if (!NET.gseen[q.pid] && S.tutDone) { NET.gseen[q.pid] = 1; grShow(q); } } else { NET.gseen[q.pid] = 0; grHide(q.pid); notiDrop(q.pid); }   /* [S295] 對方不再打招呼了（回過了、成朋友了、離開了）：通知也一起收掉 */
      if (S.tutDone && (mm.rp || []).includes(q.pid)) { if (!NET.rseen || NET.rseen !== q.pid) { NET.rseen = q.pid; toast(pName(q) + ' 認出你的聲音了'); vib([30, 40, 30]); try { playMel(melPid(q.pid)); } catch (e) {} } } else if (NET.rseen === q.pid) NET.rseen = null;
      if ((mm.fr || []).includes(q.pid) && !S.friends[k]) { try { playMel(melPid(q.pid)); } catch (e) {} becameFriends(q.pid); }
    });
  }
  function openFriend() { toast('連上後，走近玩家交換聲音'); }
  function openSoundSwapDirect(pid) {   /* 舊的單向直接送（儀式沒人回應時的備案）：同樣是底部小卡，橫排挑一個 */
    const q = (NET.list || []).find(x => x.pid === pid); if (!q) { toast('對方離開了。'); return; }
    if (swapDist(pid) > SW_FAR) { swapFarShow(pid); return; }
    const L = ((CODEX.cfg && CODEX.cfg.spots) || []), b = bookGet(), mine = L.filter(x => b[x.id]), nm = pName(q), en = escH(nm);
    if (!mine.length) { xsSheet(xsHead('還沒有聲音可以送', '先去找一個聲音') + '<div class="xsa"><button class="btn btn-soft" type="button" data-close>好</button></div>'); return; }
    xsSheet('<div class="xsp"><div class="xsh row"><b>送一個聲音給' + en + '</b><button class="xsx" type="button" data-close>不送了</button></div><div class="xs-grid" role="group" aria-label="選一個聲音">' + xsChips(L, mine) + '</div></div>');
    $$('#sheetBody [data-xp]').forEach(bt => bt.addEventListener('click', async () => {
      const id = bt.getAttribute('data-xp'), sp = L.find(x => x.id === id); if (NET.swapBusy) return; NET.swapBusy = 1; $$('#sheetBody [data-xp]').forEach(x => { x.disabled = true; }); try { ensureAudio(); sfx.tap(); } catch (e) {}
      const j = await netPost('/swap', { pid: NET.pid, to: pid, id }); NET.swapBusy = 0;
      if (j && j.ok) { try { ensureAudio(); sfx.got(); navigator.vibrate && navigator.vibrate([30, 40, 30]); } catch (e) {} S.marks = (S.marks || 0) + 1; xsSheet('<div class="xsr"><div class="xs-row done">' + xBub(Math.max(0, L.indexOf(sp)), '♪') + '</div>' + xsHead('送出去了！', en + '聽得到「' + (sp ? sp.name : '') + '」了', '交流記號 +1') + '</div><div class="xsa"><button class="btn btn-ink" type="button" data-close>好</button></div>'); xsFx(false); }
      else { $$('#sheetBody [data-xp]').forEach(x => { x.disabled = false; }); if (j && j.far) swapFarShow(pid); else toast('聲音沒有送出去，再試一次吧。', 'warn'); }
    }));
  }

  /* ═════════ [S140] 聲音交換儀式：邀請 → 同意 → 各挑一個聲音泡泡 → 準備好 → 一起倒數 3·2·1 → 同時交換 → 收下。
     流程由伺服器 xs 場次驅動（/xinvite /xaccept /xready /xcancel），兩支手機輪詢同一份狀態；倒數用伺服器的 goAt，兩邊同時揭曉。對方 8 秒沒回應 → 提供「直接送」備案。 ═════════ */
  const XS = { sid: '', view: '', pid: '', tm: 0, cd: 0, shown: {}, inviteAt: 0 };
  const XCOL = ['#FDDB88', '#8CCBEF', '#ABE1FB', '#F8B3D0', '#8CCBEF', '#FCD0DF'];
  const XSEED = ['#FDDB88', '#F8B3D0', '#B5E3C2', '#FBC38A', '#9ED8EA', '#FCD0DF'];
  /* [S301] 交換聲音的「聲音」一律畫成種子（飽滿水滴形＋頭上兩片小嫩葉、粉彩單色、不放圖案）；問號＝對方的種子還沒揭曉 */
  const xBub = (i, t, cls) => '<span class="xs-bub' + (cls ? ' ' + cls : '') + '" style="--c:' + XSEED[i % XSEED.length] + '"><svg viewBox="0 0 40 48" aria-hidden="true"><path class="sb" d="M20 5C22 5 23.5 7.5 25.5 11.5C31.5 19.5 35.5 25.5 35.5 32C35.5 40.5 28.5 46 20 46C11.5 46 4.5 40.5 4.5 32C4.5 25.5 8.5 19.5 14.5 11.5C16.5 7.5 18 5 20 5Z"/><path d="M11.5 29C11.5 25 13.5 22 16 19.5" stroke="#fff" stroke-opacity=".85" stroke-width="3" stroke-linecap="round" fill="none"/></svg>' + (t === '?' ? '<b class="xs-q">?</b>' : '') + '</span>';
  /* [S301] 交換成功＝直接把對方「真的收集到的聲音」收進你的圖鑑，並放一顆種子進口袋（可以馬上種花），不用再去小鎮找一次；已經有的就不重複給 */
  function swapTake(sp, fn) {
    if (bookGet()[sp.id]) return { own: true };
    try { giftAdd(sp.id, fn); bookAdd(sp.id); const sd = seedsGet(); if (sd.length < POCKET) { sd.push({ k: sp.k, l: 'f' }); seedsSet(sd); } } catch (e) {}
    try { trayRender(); } catch (e) {} try { ctxSend(); } catch (e) {}
    setTimeout(() => { try { seedFly(sp.k); } catch (e) {} }, 500);
    return { own: false };
  }
  /* [S300] 交換聲音整段改成「底部小卡」：沿用對話卡的 dlgmode（不壓暗、不蓋住小鎮，面對面演出看得到），每一步高度壓在一張小卡內 */
  function xsSheet(h) { const sh = $('#sheet'); $('#sheetBody').innerHTML = '<div class="xsc">' + h + '</div>'; sh.hidden = false; sh.classList.add('dlgmode', 'xsmode'); document.body.classList.add('talking'); $$('#sheetBody [data-close]').forEach(b => b.addEventListener('click', closeSheet)); }
  const xsHead = (t, sub, mk) => '<div class="xsh"><b>' + t + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + (mk ? '<em class="xsmk">' + mk + '</em>' : '') + '</div>';
  const xsDots = '<span class="xs-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
  const xsChips = (L, mine) => mine.map(o => { const i = Math.max(0, L.indexOf(o)); return '<button type="button" class="xs-pick" data-xp="' + o.id + '" aria-pressed="false">' + xBub(i, '♪') + '<span>' + o.name + '</span></button>'; }).join('');
  function xsFx(big) {   /* 交換成功的粒子：中央＋左右兩團彩色圓點、一圈擴散、再飄幾個音符（減少動態時只留圓點） */
    const w = innerWidth, y = innerHeight * .4, RM = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
    try { burst(w * .5, y, big ? 38 : 20, big ? 170 : 120); fxEl('ring', 'flower', w * .5, y); if (big) { setTimeout(() => burst(w * .28, y + 14, 16, 110), 150); setTimeout(() => burst(w * .72, y + 14, 16, 110), 260); } } catch (e) {}
    if (RM) return; const host = $('#fx'); if (!host) return;
    for (let i = 0; i < (big ? 12 : 6); i++) { const n = document.createElement('i'); n.className = 'xsnote'; n.textContent = i % 2 ? '♪' : '♫'; n.style.left = (w * .5 + (Math.random() - .5) * w * .66).toFixed(0) + 'px'; n.style.top = (y + Math.random() * 46).toFixed(0) + 'px'; n.style.setProperty('--c', XCOL[i % XCOL.length]); n.style.animationDelay = (i * 70) + 'ms'; host.appendChild(n); setTimeout(() => n.remove(), 2000); }
  }
  function xsRit(o) { try { toTown(Object.assign({ tunein: 'xsRit' }, o)); } catch (e) {} }   /* [S166] 場景演出（面對面定住／泡泡浮動／飛到對方頭上） */
  function xsReset() { xsRit({ st: 'off' }); clearTimeout(XS.tm); clearInterval(XS.cd); XS.sid = ''; XS.view = ''; XS.pid = ''; XS.sel = ''; XS.locked = 0; }   /* [S285] 「準備好了」鎖定沒歸零 → 第二次起點不動聲音 */
  /* [S299] 按下「交換聲音」的當下，先用手機上已有的位置量距離：太遠就立刻提示（按鈕抖一下＋清單最上面一行說明），不等伺服器回覆。
     伺服器的門檻是 8，這裡放寬到 10（位置是輪詢來的有點延遲，免得誤擋）；8～10 之間交給伺服器判斷，回 far 也走同一個提示。 */
  const SW_FAR = 10;
  function swapDist(pid) { const q = (NET.list || []).find(x => x.pid === pid); return q && NET.mx != null ? Math.hypot(q.x - NET.mx, q.y - NET.my) : 0; }
  function swapFarShow(pid) {
    const q = (NET.list || []).find(x => x.pid === pid), nm = q ? pName(q) : '對方';
    try { ensureAudio(); sfx.oops(); navigator.vibrate && navigator.vibrate(40); } catch (e) {}
    toast('走近一點才能交換', 'warn');
    const bt = $$('#sheetBody [data-fr]').find(b => NET.k2p && NET.k2p[+b.getAttribute('data-fr')] === pid);
    if (bt) { bt.classList.remove('shk'); void bt.offsetWidth; bt.classList.add('shk'); }
    const ul = document.getElementById('socList');
    if (ul) { let h = ul.querySelector('.qfar'); if (!h) { h = document.createElement('li'); h.className = 'qfar'; h.setAttribute('role', 'status'); ul.insertBefore(h, ul.firstChild); } h.textContent = '離' + nm + '還有點遠，走近一點再按一次。'; clearTimeout(swapFarShow.tm); swapFarShow.tm = setTimeout(() => { const x = ul.querySelector('.qfar'); if (x) x.remove(); }, 4500); }
  }
  async function openSoundSwap(pid) {
    const q = (NET.list || []).find(x => x.pid === pid); if (!q) { toast('對方離開了。'); return; }
    if (swapDist(pid) > SW_FAR) { swapFarShow(pid); return; }
    const L = ((CODEX.cfg && CODEX.cfg.spots) || []), b = bookGet(); if (!L.filter(x => b[x.id]).length) { openSoundSwapDirect(pid); return; }
    const j = await netPost('/xinvite', { pid: NET.pid, to: pid });
    if (j && j.far) { swapFarShow(pid); return; }
    if (!j || !j.ok) { toast(j && j.busy ? '對方現在正在進行其他操作，等一下再試試看。' : '連線失敗了，請再試一次。', 'warn'); return; }
    xsReset(); XS.sid = j.sid; XS.pid = pid; XS.view = 'wait'; NET.lastPoll = 0;
    const nm = pName(q);
    const en = escH(nm);
    xsSheet('<div class="xsr"><div class="xs-row">' + xBub(0, '♪', 'pulse') + xsDots + xBub(1, '?', 'q') + '</div>' + xsHead('等' + en + '回應…', '邀請已經送出', '') + '</div><div class="xsa"><button class="btn btn-soft" type="button" id="xsCancel">先不要</button><button class="btn btn-ink" type="button" id="xsDirect" hidden>直接送聲音</button></div>');
    $('#xsCancel').addEventListener('click', () => { netPost('/xcancel', { pid: NET.pid, sid: XS.sid }); xsReset(); closeSheet(); });
    $('#xsDirect').addEventListener('click', () => { netPost('/xcancel', { pid: NET.pid, sid: XS.sid }); xsReset(); openSoundSwapDirect(pid); });
    XS.tm = setTimeout(() => { const d = $('#xsDirect'); if (d && XS.view === 'wait') { d.hidden = false; const sp = $('#sheetBody .xsh span'); if (sp) sp.textContent = '對方好像還在忙'; } }, 8000);
  }
  function xsPickView(x, nm) {
    const L = ((CODEX.cfg && CODEX.cfg.spots) || []), b = bookGet(), mine = L.filter(o => b[o.id]);
    XS.view = 'pick'; XS.sel = ''; XS.locked = 0; xsRit({ st: 'face', pid: XS.pid });
    xsSheet('<div class="xsp"><div class="xsh row"><b>選一個聲音交換</b><button class="xsx" type="button" id="xsQuit">不換了</button></div><div class="xs-grid" role="group" aria-label="選一個聲音">' + xsChips(L, mine) + '</div><p class="xs-t" id="xsSt">點一下可以先聽，再按「準備好了」。</p><button class="btn btn-ink btn-block" type="button" id="xsReady" disabled>準備好了</button></div>');
    $('#xsQuit').addEventListener('click', () => { netPost('/xcancel', { pid: NET.pid, sid: XS.sid }); xsReset(); closeSheet(); });   /* [S300] 原本沒有退出：按 ✕ 只關面板、伺服器場次還開著 */
    $$('#sheetBody [data-xp]').forEach(bt => bt.addEventListener('click', () => {
      if (XS.locked) return; const id = bt.getAttribute('data-xp'), sp = L.find(o => o.id === id); XS.sel = id;
      $$('#sheetBody [data-xp]').forEach(o => o.setAttribute('aria-pressed', o === bt ? 'true' : 'false')); try { ensureAudio(); sfx.tap(); if (sp) cuePlay(sp.k); } catch (e) {}
      const r = $('#xsReady'); if (r) r.disabled = false;
    }));
    $('#xsReady').addEventListener('click', async () => {
      if (!XS.sel || XS.locked) return; XS.locked = 1; $('#xsReady').disabled = true; $('#xsReady').textContent = '等' + nm + '…'; $$('#sheetBody [data-xp]').forEach(o => { o.disabled = true; }); const qt = $('#xsQuit'); if (qt) qt.hidden = true;
      const j = await netPost('/xready', { pid: NET.pid, sid: XS.sid, id: XS.sel }); NET.lastPoll = 0; if (!j || !j.ok) { XS.locked = 0; $('#xsReady').disabled = false; $('#xsReady').textContent = '準備好了'; $$('#sheetBody [data-xp]').forEach(o => { o.disabled = false; }); if (qt) qt.hidden = false; toast('連線失敗了，請再試一次。', 'warn'); }
    });
  }
  function xsCount(x, nm, off) {
    XS.view = 'count'; const L = ((CODEX.cfg && CODEX.cfg.spots) || []), amA = x.a === NET.pid, myId = amA ? x.ia : x.ib, thId = amA ? x.ib : x.ia, mySp = L.find(o => o.id === myId), thSp = L.find(o => o.id === thId), goLocal = x.goAt - off;
    const mi = Math.max(0, L.indexOf(mySp)), ti = Math.max(1, L.indexOf(thSp)); xsRit({ st: 'count', pid: XS.pid, cm: XSEED[mi % XSEED.length], ct: XSEED[ti % XSEED.length], goIn: Math.max(0, goLocal - Date.now()) });
    xsSheet('<div class="xsr"><div class="xs-row" id="xsRow">' + xBub(mi, '♪', 'mine') + '<b class="xs-n" id="xsN" aria-live="polite">3</b>' + xBub(ti, '?', 'q theirs') + '</div>' + xsHead('一起交換', '你送出「' + (mySp ? mySp.name : '') + '」') + '</div>');
    let last = -1; clearInterval(XS.cd);
    XS.cd = setInterval(() => {
      const ms = goLocal - Date.now(), n = Math.max(0, Math.ceil(ms / 1000)), el = $('#xsN'); if (!el) { clearInterval(XS.cd); return; }
      if (n !== last && n > 0) { last = n; el.textContent = String(n); el.classList.remove('xs-tk'); void el.offsetWidth; el.classList.add('xs-tk');   /* [S300] 原本 class 叫 tick，撞到跑馬提示條 .tick（絕對定位的白長條）→ 倒數數字看不到 */ try { ensureAudio(); tone(NF[Math.min(2, 3 - Math.min(3, n))], 'triangle', .1, .22); navigator.vibrate && navigator.vibrate(12); } catch (e) {} }
      if (ms <= 0) { clearInterval(XS.cd); xsReveal(x, nm, mySp, thSp); }
    }, 60);
  }
  function xsReveal(x, nm, mySp, thSp) {
    XS.view = 'rev'; xsRit({ st: 'swap', pid: XS.pid }); const row = $('#xsRow'); if (row) row.classList.add('swap'); try { ensureAudio(); sfx.got(); navigator.vibrate && navigator.vibrate([30, 40, 30]); } catch (e) {} xsFx(true);
    setTimeout(() => {
      const own = thSp ? swapTake(thSp, nm).own : true; try { if (thSp) cuePlay(thSp.k); } catch (e) {} S.marks = (S.marks || 0) + 1; try { renderMap(); } catch (e) {}
      const L = ((CODEX.cfg && CODEX.cfg.spots) || []), en = escH(nm);
      xsSheet('<div class="xsr"><div class="xs-row done">' + xBub(Math.max(0, L.indexOf(thSp)), '♪') + '</div>' + xsHead('交換成功！', en + '送你「' + (thSp ? thSp.name : '') + '」', '交流記號 +1') + '</div><p class="xs-t">' + (own ? '你已經有這個聲音了。' : '變成種子，收進口袋和圖鑑了。') + '</p><div class="xsa"><button class="btn btn-ink" type="button" data-close>好</button></div>');
      XS.shown[x.id] = 'done'; setTimeout(xsReset, 400);
    }, 1100);
  }
  function xsSync(list, srvNow) {
    if (!Array.isArray(list) || !NET.pid) return; const off = srvNow ? srvNow - Date.now() : 0;
    const x = list.find(o => o.a === NET.pid || o.b === NET.pid && o.st !== 'cancel'), amA = x && x.a === NET.pid;
    const mine = list.filter(o => (o.a === NET.pid || o.b === NET.pid)).sort((p, q) => (q.id > p.id ? 1 : -1))[0];
    if (!mine) { if (GR.pid && String(GR.pid).indexOf('xs') === 0) grHide(); if (XS.sid && XS.view && XS.view !== 'rev' && XS.view !== 'done') { toast('這次交換結束了。', 'info', 2400); try { closeSheet(); } catch (e) {} xsReset(); } return; }
    const px = mine, other = px.a === NET.pid ? px.b : px.a, oq = (NET.list || []).find(o => o.pid === other), nm = oq ? pName(oq) : (px.a === NET.pid ? px.bn : px.an) || '朋友';
    if (GR.pid && String(GR.pid).indexOf('xs') === 0 && !(px.st === 'invite' && px.b === NET.pid && GR.pid === 'xs' + px.id)) grHide();
    if (px.st === 'cancel') { if (XS.sid === px.id && XS.view && XS.view !== 'rev') { toast(nm + '這次先不交換聲音。', 'info', 2600); try { closeSheet(); } catch (e) {} xsReset(); } else if (XS.shown[px.id] !== 'cancel' && px.b === NET.pid && XS.view === 'invite') { try { closeSheet(); } catch (e) {} xsReset(); } XS.shown[px.id] = 'cancel'; return; }
    if (px.st === 'invite' && px.b === NET.pid) {
      if (XS.shown[px.id]) return; XS.shown[px.id] = 'invite'; xsReset(); XS.sid = px.id; XS.view = 'invite'; XS.pid = other;
      const showInv = () => {
        xsSheet('<div class="xsr"><div class="xs-row">' + xBub(0, '♪', 'pulse') + xsDots + xBub(1, '♪', 'pulse') + '</div>' + xsHead(escH(nm) + '想和你交換聲音', '我們各選一個聲音') + '</div><div class="xsa"><button class="btn btn-ink" type="button" id="xsYes">好啊</button><button class="btn btn-soft" type="button" id="xsNo">下次</button></div>');
        $('#xsYes').addEventListener('click', async () => { const L = ((CODEX.cfg && CODEX.cfg.spots) || []), b = bookGet(); if (!L.filter(o => b[o.id]).length) { toast('你還沒有聲音，先去找一個吧。', 'warn'); netPost('/xaccept', { pid: NET.pid, sid: px.id, yes: false }); xsReset(); closeSheet(); return; } await netPost('/xaccept', { pid: NET.pid, sid: px.id, yes: true }); NET.lastPoll = 0; });
        $('#xsNo').addEventListener('click', () => { netPost('/xaccept', { pid: NET.pid, sid: px.id, yes: false }); xsReset(); closeSheet(); });
      };
      bnShow('xs' + px.id, { col: FR[frIdx(other)].col, title: escH(nm) + '想和你交換聲音！', sub: '點一下，選一個聲音交換', btn: '查看', tap: showInv, ms: 45000, exp: () => { netPost('/xaccept', { pid: NET.pid, sid: px.id, yes: false }); xsReset(); toast('先略過交換邀請了。', 'info', 2400); } });   /* 沒點橫幅＝當作「下次」，免得對方一直等 */
      return;
    }
    if (px.st === 'pick' && XS.view !== 'pick' && XS.sid !== '' + 'zz' && XS.view !== 'count' && XS.view !== 'rev') { XS.sid = px.id; XS.pid = other; xsPickView(px, nm); }
    if (px.st === 'pick') { const st = $('#xsSt'), they = px.a === NET.pid ? px.rb : px.ra; if (st && XS.view === 'pick') st.textContent = XS.locked ? (they ? nm + '也準備好了！' : '等' + nm + '挑好…') : (they ? nm + '已經挑好了' : '點一下先聽聽看，再選一個聲音。'); }
    if (px.st === 'go' && XS.view !== 'count' && XS.view !== 'rev' && XS.shown[px.id] !== 'done') { XS.sid = px.id; XS.locked = 0; xsCount(px, nm, off); }
  }
  function swapSync(list) {
    if (!Array.isArray(list)) return; const first = NET.swapSeen == null; let top = NET.swapSeen || 0; NET.swapDone = NET.swapDone || {};
    list.forEach(w => { if (w.sid > top) top = w.sid; if (!first && w.to === NET.pid && !w.rit && !NET.swapDone[w.sid]) { NET.swapDone[w.sid] = 1; swapGot(w); } });
    NET.swapSeen = top;
  }
  function swapGot(w) {   /* 收到朋友送的聲音：只響一次，彈出卡片告訴你是誰送的、聽起來怎樣、要往哪找 */
    const sp = spotOf(w.id); if (!sp) return; const own = !!bookGet()[w.id], fq = (NET.list || []).find(x => x.pid === w.from), fn = fq ? pName(fq) : (w.fn || '另一位玩家');
    if (!own) swapTake(sp, fn);
    try { ensureAudio(); cuePlay(sp.k); } catch (e) {}
    xsSheet('<div class="xsr"><div class="xs-row done">' + xBub(Math.max(0, ((CODEX.cfg && CODEX.cfg.spots) || []).indexOf(sp)), '♪') + '</div>' + xsHead(escH(fn) + '送你一個聲音', '♪ ' + sp.name) + '</div><p class="xs-t">' + (own ? '你已經有這個聲音了。' : '變成種子，收進口袋和圖鑑了。') + '</p><div class="xsa"><button class="btn btn-ink" type="button" data-close>好</button></div>'); xsFx(false);
  }
  function bookAdd(id) { try { const b = bookGet(); b[id] = 1; localStorage.setItem('tunein.book', JSON.stringify(b)); } catch (e) {} }
  const BKI = {   /* [P124] 圖鑑小圖示（每個聲音一個簡單的線條圖，24×24） */
    bird: '<path d="M2.8 7.6L7.8 10.8C8.6 7.2 11.1 5.2 14.1 5.2C16.8 5.2 18.6 7 18.8 9.2L21.4 10.5L18.8 11.7C18.8 16.2 15.8 18.6 12 18.6C8.1 18.6 5.6 16 5 12.7Z"/><circle cx="15.2" cy="9.3" r=".8"/><path d="M8.2 13.4C9.6 16.4 13.6 16.6 15.1 13.6"/>',
    drop: '<path d="M12 4c3 4 5 6.5 5 9a5 5 0 0 1-10 0c0-2.5 2-5 5-9z"/>',
    clock: '<path d="M4 12a8 7 0 0 1 16 0z"/><path d="M10 12v6h4v-6"/>',
    fire: '<path d="M3 18h18M6 18c0-4 3-6 6-6s6 2 6 6"/><circle cx="12" cy="8" r="1.4"/>',
    owl: '<circle cx="12" cy="9" r="5"/><path d="M12 14v6M9 20h6"/>',
    frog: '<circle cx="9" cy="15" r="3"/><circle cx="15" cy="9" r="2"/><circle cx="16.5" cy="17" r="1.5"/>',
    chime: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="6.5" r="2.6"/><circle cx="12" cy="17.5" r="2.6"/><circle cx="6.5" cy="12" r="2.6"/><circle cx="17.5" cy="12" r="2.6"/>',
    bell: '<path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.5-1A4.5 4.5 0 0 1 17 18z"/>',
    cricket: '<path d="M5 15c4-8 10-8 14 0M8 18l-2 2M16 18l2 2"/>',
    chick: '<path d="M12 4c4 0 6 6 6 10a6 6 0 0 1-12 0c0-4 2-10 6-10z"/><path d="M8 14l2-2 2 2 2-2 2 2"/>',
    wind: '<path d="M4 9h10a2.5 2.5 0 1 0-2.5-2.5M4 14h14a2.5 2.5 0 1 1-2.5 2.5M4 19h6"/>',
    down4: '<path d="M3 14c3-6 11-6 14 0l4-3v6l-4-1c-3 6-11 5-14-2z"/>',
    odd4: '<circle cx="12" cy="13" r="6"/><path d="M9 11a3.5 3.5 0 0 1 3-2"/>'
  };
  function openQuests() {
    const L = ((CODEX.cfg && CODEX.cfg.spots) || []), b = bookGet(), gf = giftGet(), n = L.filter(x => b[x.id]).length, PC = ['#F3AAB1', '#F6CDC9', '#B9CAE8'];
    let sel = L.findIndex(x => !b[x.id]); if (sel < 0) sel = 0;
    const tiles = L.map((x, i) => { const on = !!b[x.id], gift = !on && !!gf[x.id], off = !on && !gift && spotIsOff(x.id), ic = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (on || gift ? (BKI[x.k] || BKI.bird) : off ? '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>' : '<path d="M9.5 9a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.1 1-1.1 1.8M12 17h.01"/>') + '</svg>';
      return '<button type="button" class="bk-t' + (on ? ' on' : '') + (gift ? ' gift' : '') + (off ? ' off' : '') + (i === sel ? ' sel' : '') + '" data-i="' + i + '" style="--c:' + PC[i % 3] + '" aria-label="' + (on ? x.name : '還沒找到') + '"><i>' + ic + '</i><b>' + (on ? x.name.replace(/的/g, '') : gift ? '朋友給的' : off ? '今天沒有' : '？？？') + '</b></button>'; }).join('');
    openSheet('<div class="sh-h"><span></span><div><h2>聲音圖鑑</h2></div>' + CLOSE + '</div><div class="bk-p"><div class="bk-bar"><i style="width:' + Math.round(n / Math.max(1, L.length) * 100) + '%"></i></div><b>' + n + '／' + L.length + '</b></div><div class="bk-g">' + tiles + '</div><div class="bk-d" id="bkDet" aria-live="polite"></div>' + (S.started && !S.ended ? '<div class="bk-leave"><button type="button" class="btn-text" id="bkLeave">離開小鎮</button></div>' : ''));
    { const lb1 = $('#bkLeave'); if (lb1) lb1.addEventListener('click', openLeaveAsk); }
    const dnote = () => { const e = window.__env || {}, a = []; if (e.at != null) a.push(e.at > .66 ? '今天暖，音調高一點' : e.at < .4 ? '今天冷，音調低一點' : ''); if ((e.rn || 0) > .08) a.push('下雨，節奏變密'); else if ((e.wd || 0) > .35) a.push('風大，節奏變快'); if ((e.pm || 0) > .5) a.push('空氣悶，聲音變悶'); return a.filter(Boolean).join('；'); };
    const det = () => { const x = L[sel]; if (!x) return; const on = !!b[x.id]; const gift = !on && !!gf[x.id]; const off = !on && !gift && spotIsOff(x.id); $('#bkDet').innerHTML = '<b>' + (on ? x.name : gift ? gf[x.id] + '給的「' + x.name + '」' : off ? '今天沒有這個聲音' : '還沒找到') + '</b><span>' + (off ? '<em>' + x.name + '</em>' + (x.condText || '') : (x.npc ? '<em>' + x.npc + '</em>' : '') + (on ? x.egg : x.clue)) + '</span>' + (on && dnote() ? '<span><em>今天的資料</em>' + dnote() + '。</span>' : ''); $$('#sheetBody .bk-t').forEach((e, i) => e.classList.toggle('sel', i === sel)); };
    $$('#sheetBody .bk-t').forEach(e => e.addEventListener('click', () => { sel = +e.getAttribute('data-i'); det(); try { sfx.tap(); } catch (x) {} })); det();
  }
  function openSocial() {   /* 附近的玩家：每位旁邊一顆「交換聲音」 */
    const rows = socialRows();
    const li = rows.length ? rows.map(k => { const f = FR[k], qq = NET.on && NET.k2p && (NET.list || []).find(x => x.pid === NET.k2p[k]); return '<li class="qn l-' + f.col + '"><span class="pdisc"><svg aria-hidden="true"><use href="#i-sprite"/></svg></span><span class="qt"><b>' + f.name + '</b>' + (qq && qq.quest ? '<em>接了「' + QNAME[qq.quest] + '」的委託</em>' : '') + '</span><span class="qbs">' + (qq && !S.friends[k] ? '<button type="button" class="btn btn-ink qb' + ((frtOn() && FRT.step <= 1) || qq.gt === NET.pid ? ' frt-pulse' : '') + '" data-gr="' + escH(qq.pid) + '">♪ ' + (qq.gt === NET.pid ? '回應' : '打招呼') + '</button>' : '') + '<button type="button" class="btn ' + (qq && !S.friends[k] ? 'btn-soft' : 'btn-ink') + ' qb" data-fr="' + k + '">♪ 交換聲音</button></span></li>';   /* [S297] 打招呼鈕回到「附近的玩家」每位旁邊（還不是朋友才有） */ }).join('') : '<li class="qe">附近沒有玩家，等朋友進來</li>';
    const nl = notiList(), nh = nl.length ? '<li class="qh">新通知</li>' + nl.map(n => '<li class="qn qn-noti" style="--gc:var(--av-' + escH(n.col || 'default') + ', var(--lilac))"><span class="nav" aria-hidden="true">♪</span><span class="qt"><b>' + n.title + '</b><em>' + escH(n.sub) + '</em></span><button type="button" class="btn btn-ink qb" data-nt="' + escH(n.key) + '">' + escH(n.btn) + '</button></li>').join('') + (rows.length ? '<li class="qh">附近的玩家</li>' : '') : '';
    openSheet('<div class="sh-h"><span></span><div><h2>附近的玩家</h2></div>' + CLOSE + '</div><ul class="qlist" id="socList">' + nh + li + '</ul>');
    NOTI.sig = nl.map(x => x.key).join(',');
    $$('#sheetBody [data-nt]').forEach(b => b.addEventListener('click', () => { const k = b.getAttribute('data-nt'), n = NOTI.m[k]; try { sfx.tap(); } catch (x) {} if (!n) { openSocial(); return; } notiDrop(k); n.tap(); }));
    $$('#sheetBody [data-gr]').forEach(b => b.addEventListener('click', () => { try { ensureAudio(); sfx.tap(); } catch (x) {} greetPid(b.getAttribute('data-gr')); }));
    $$('#sheetBody [data-fr]').forEach(b => b.addEventListener('click', () => { const k = +b.getAttribute('data-fr'); if (NET.on && NET.k2p && NET.k2p[k]) { openSoundSwap(NET.k2p[k]); return; } openFriend(k); }));
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.tkb'); if (!b || !b.hasAttribute('data-open')) return; ensureAudio(); sfx.tap(); const k = b.getAttribute('data-open'); k === 'q' ? openQuests() : k === 'm' ? mapOpen() : openSocial(); });
  function renderProg() {
    $('#prog').innerHTML = '<div class="pcols">' + MAIN.map(id => { const n = N[id], st = S.woke[id] ? 2 : noteCount(id) ? 1 : 0;
      return '<div class="pcol l-' + n.cls + ' st' + st + '"><span class="pdisc">' + icon(n.icon) + '</span><b>' + n.who + '</b><span class="pst">' + (S.woke[id] ? n.fx : st ? '想一想' : 'zzz') + '</span></div>'; }).join('') + '</div>';
  }
  function addNote(f, t, src, kind) { if (S.notes.some(n => n.t === t)) return false; S.notes.push({ f, t, src, kind }); sfx.note(); return true; }
  const CK = { 'flower.own': 'knock', 'house.own': 'stack', 'market.own': 'tune', 'river.own': 'calm', 'house.nb': 'light', 'flower.nb': 'tune', 'market.nb': 'calm', 'river.nb': 'stack' };
  const noteHTML = x => '<span class="nrow"><span class="cap" style="color:var(--ink)">' + x.t + (x.src ? '　（' + x.src + '給的）' : '') + '</span>' + (x.kind ? '<button class="nk" type="button" data-nk="' + x.kind + '" aria-label="播放這條線索">▶</button>' : '') + '</span>';

  /* ═════════ [P10] 居民對話 ═════════ */
  const hintHTML = id => { const n = N[id], k = S.hint[id] || 0; let o = ''; if (k >= 1) o += '<p class="murmur">Blip 小聲說：' + n.h1 + '</p>'; if (k >= 2) o += '<p class="murmur">Blip 又說：' + n.h2 + '</p>';
    if (k < 2) o += '<button class="btn btn-soft btn-block" type="button" data-hint="' + id + '">' + (k ? '再問 Blip 一次' : '想不到要找什麼聲音嗎？問問 Blip 吧！') + '</button>'; return o; };
  const SETUP = {
    flower: ['花店老闆蹲在門口，抬頭看著空空的屋簷。', '今天太安靜了，連花都低著頭。'],
    house: ['奶奶坐在窗邊，手裡的毛線針停了好一會兒。', '家裡好安靜，連自己的呼吸聲都聽得見。'],
    market: ['攤販趴在桌上，帽子蓋著臉。', '呼……今天都沒人來聊天，安靜得反而睡不著了。'],
    river: ['釣魚的人盯著浮標，一動也不動。', '今天水面靜得像一面鏡子。'],
    trav: ['旅人站在路口，東張西望。', '這裡好安靜，好像少了什麼聲音？'],
    old: ['老爺爺坐在長椅上，仰頭看著樹。', '今天，樹上空空的。']
  };
  function openRes(id) {
    const n = N[id], curM = pickCur();
    if (n.main) {   // 新版：只講他想聽什麼聲音（聊過就解鎖），收聲音／種花都在遊戲畫面操作
      if (NET.on) netPost('/residents/met', { id: id });
      const r = (S.rs || []).find(x => x.id === id); if (r) r.met = true; S.met[id] = true; S.cur = id; S.tgt = id;
      let body;
      if (r && (r.want || []).length) {
        const ws = r.want.map(k => '<span class="wchip' + ((r.got || []).includes(k) ? ' got' : '') + '">' + ((r.got || []).includes(k) ? '✓ ' : '') + ((SNAME && SNAME[k]) || k) + '</span>').join('');
        body = r.done ? '<div class="bub small l-' + n.cls + '">「' + nbDlg('聽到了，謝謝你！') + '」</div>' : '<div class="bub small l-' + n.cls + '">「' + nbDlg('我想聽這兩個聲音。') + '」</div><div class="wrow">' + ws + '</div><p class="cap">找到聲音後，按「種花」把它送給我吧！我會在這裡等你。</p><button class="btn btn-ink btn-block" type="button" id="resGo">好，我去找</button>';
      } else body = '<div class="bub small l-' + n.cls + '">「' + nbDlg('我想聽的聲音還在想……等一下再來找我。') + '」</div>';
      openSheet('<div class="sh-h l-' + n.cls + '"><span class="ico">' + icon(n.icon) + '</span><div><h2>' + rname(id) + '</h2><p class="cap">' + (r && r.done ? '聽到了' : '想聽的聲音') + '</p></div>' + CLOSE + '</div>' + body);
      const gb = $('#resGo'); if (gb) gb.addEventListener('click', () => { closeSheet(); });   /* [S89] 舊 listen.html 收聲音流程已刪除 */
      try { renderGuide(); } catch (e) {}
      return;
    }
    if (n.main && !S.woke[id] && !srcOn(id)) { S.cur = id; sfx.oops(); openSheet('<div class="sh-h l-' + n.cls + '"><span class="ico">' + icon(n.icon) + '</span><div><h2>' + n.who + '</h2><p class="cap">' + n.name + '・' + (RES_EM[id] + 1) + ' 號小裝置沒聲音</p></div>' + CLOSE + '</div><p class="narr">' + n.who + '旁邊的聲音點正在休息，現在聽不到。</p><p class="murmur">Blip：聲音點會輪流醒來，先去' + N[curM].who + '那邊看看吧。</p><button class="btn btn-ink btn-block" type="button" id="goCur">去找' + N[curM].who + '</button>'); $('#goCur').addEventListener('click', () => { closeSheet(); walkTo(N[curM].x - 30, N[curM].y + 22); }); return; }
    S.cur = id; S.tgt = id; const A = (S.asked[id] = S.asked[id] || {}), done = S.woke[id] || S.side[id], tg = n.nb && N[n.nb.about], st = SETUP[id];
    const qs = [['s0', '今天怎麼了？'], ['own', '你以前常聽到什麼聲音？']]; if (tg) qs.push(['nb', '你聽過' + tg.name + '那邊的聲音嗎？']);
    const bub = t => '<div class="bub small l-' + n.cls + '">「' + nbDlg(t) + '」</div>', ask = q => '<div class="ask">' + q + '</div>';
    let talk = '';
    if (A.s0) talk += ask(qs[0][1]) + '<p class="narr">' + st[0] + '</p>' + bub(st[1]);
    const hush = '<div class="bub small l-' + n.cls + '">「' + nbDlg('嗯……這件事，我只跟別的訪客說過。') + '」</div><p class="murmur">Blip：這條線索你還聽不到喔。去和聽過的訪客交換聲音吧。</p>';
    if (A.own) talk += ask(qs[1][1]) + (S.mine[id + '.own'] ? bub(n.own) : hush);
    if (A.nb) talk += ask(qs[2][1]) + (S.mine[id + '.nb'] ? bub(n.nb.line) : hush);
    if (!talk) talk = '<p class="narr">' + st[0] + '</p>';
    const gv = giver(), canAcc = id === gv && !done && !(S.quest && !S.woke[S.quest]);
    if (canAcc) talk = '<div class="bub small l-' + n.cls + '">「' + nbDlg('小鎮太安靜了……你能幫我，把我的聲音找回來嗎？') + '」</div><button class="btn btn-ink btn-block" type="button" data-acc="' + id + '">接任務：叫醒' + n.who + '</button>' + talk;
    else if (S.quest === id && !done) talk = '<p class="murmur">任務進行中：叫醒' + n.who + '。先問問他，再去找聲音。</p>' + talk;
    const nx = qs.filter(q => !A[q[0]])[0];
    openSheet('<div class="sh-h l-' + n.cls + '"><span class="ico">' + icon(n.icon) + '</span><div><h2>' + n.who + '</h2><p class="cap">' + n.name + '・' + (done ? n.fx : '睡著了') + '</p></div>' + CLOSE + '</div>' + talk +
      (nx ? '<p class="cap">選一句話問問他：</p><button class="btn btn-soft btn-block ask-b" type="button" data-q="' + nx[0] + '">' + nx[1] + '</button>' : '<p class="cap">你想問的都問完了。</p>') +
      (done ? '<p class="murmur">' + n.fx + '了，謝謝你。</p>' : (A.own ? '<p class="cap">可以試試：' + n.how + '</p><button class="btn btn-ink btn-block" type="button" data-give="' + id + '">交聲音卡</button>' : '')));
    $$('#sheetBody [data-q]').forEach(b => b.addEventListener('click', () => {
      const k = b.getAttribute('data-q'); A[k] = 1; sfx.tap();
      if (k === 'own' && S.mine[id + '.own']) { addNote(id, n.ownN, null, CK[id + '.own']); play(CK[id + '.own']); } else if (k === 'nb' && S.mine[id + '.nb']) { addNote(n.nb.about, n.nb.note, null, CK[id + '.nb']); play(CK[id + '.nb']); }
      openRes(id); renderGuide(); renderMap();
    }));
    const ab = $('#sheetBody [data-acc]'); if (ab) ab.addEventListener('click', () => { setQuest(id); sfx.got && sfx.got(); openRes(id); renderGuide(); renderMap(); });
    const gb = $('#sheetBody [data-give]'); if (gb) gb.addEventListener('click', () => giveTo(id));
    renderMap();
  }
  function cardRow(c, on) { return '<button class="cr l-' + (c.cls || 'flower') + (on ? ' on' : '') + '" type="button" data-sel="' + c.id + '"><b class="cn">' + c.name + '</b><br>' + tagsHTML(c) + '<br><span class="cap">' + c.where + (c.gift ? '・交流收下' : '') + '</span></button>'; }
  function pickCards(o) { S.pk = o; S.sel = []; drawPick(); }
  function drawPick() {
    const o = S.pk, list = S.cards.filter(o.filter || (() => true));
    openSheet('<div class="sh-h"><span></span><div><h2>' + o.title + '</h2><p class="cap">選 ' + o.need + ' 張</p></div>' + CLOSE + '</div>' + (list.map(c => cardRow(c, S.sel.includes(c.id))).join('') || '<p>沒有可以選的卡。</p>') +
      '<button class="btn btn-ink btn-block" type="button" id="pkOk"' + (S.sel.length === o.need ? '' : ' disabled') + '>' + o.ok + '</button>');
    $$('#sheetBody [data-sel]').forEach(b => b.addEventListener('click', () => { const id = Number(b.getAttribute('data-sel')), i = S.sel.indexOf(id); if (i >= 0) S.sel.splice(i, 1); else if (S.sel.length < o.need) S.sel.push(id); else S.sel = [id]; drawPick(); }));
    $('#pkOk').addEventListener('click', () => { const cs = S.sel.map(id => S.cards.find(c => c.id === id)); const f = o.onOk; closeSheet(); f(cs); });
  }
  function giveTo(id) {
    const n = N[id]; if (!S.cards.length) { openSheet('<div class="sh-h"><span></span><div><h2>還沒有聲音卡</h2></div>' + CLOSE + '</div><p>先收集一顆聲音種子，再回來種花吧。</p>'); return; }
    pickCards({ title: '種給' + n.who, need: n.main ? 1 : 2, ok: '種下', onOk: cs => handIn(id, cs) });
  }
  async function handIn(id, cs) {
    const n = N[id]; let ok; const bl = cs.find(c => (c.clar == null ? 3 : c.clar) < 2);
    if (bl) { sfx.oops(); openSheet('<div class="sh-h l-' + n.cls + '"><span class="ico">' + icon(n.icon) + '</span><div><h2>' + n.who + '</h2></div>' + CLOSE + '</div><div class="bub small l-' + n.cls + '">「' + nbDlg('有點模糊……我聽不太清楚。') + '」</div><p class="murmur">Blip：這個聲音還不夠清楚，拖滑桿調一下再試。</p><button class="btn btn-ink btn-block" type="button" id="reT">調整聲音</button>'); $('#reT').addEventListener('click', () => openTune(bl, () => { judge(bl); openRes(id); })); return; }
    if (n.main) ok = cs[0].name === n.need; else if (id === 'trav') ok = cs.some(c => c.weight === '重') && cs.some(c => c.weight === '輕'); else ok = cs.some(c => c.pitch === '高') && cs.some(c => c.pitch === '低');
    if (!ok) { sfx.oops(); openSheet('<div class="sh-h l-' + n.cls + '"><span class="ico">' + icon(n.icon) + '</span><div><h2>' + n.who + '</h2></div>' + CLOSE + '</div><div class="bub small l-' + n.cls + '">' + n.wrong + '</div><p class="murmur">Blip：換一張，或問問旁邊的人。</p>'); return; }
    if (id === 'house' && S.players > 1) { openSheet('<div class="sh-h l-house"><span class="ico">' + icon('door') + '</span><div><h2>奶奶</h2></div></div><div class="bub small l-house">奶奶想聽很多人的聲音……</div><p class="murmur">等小葵 Ping 過來，再一起把聲音疊起來。</p>'); await sleep(1600); }
    closeSheet();
    S.woke[id] = cs[0].name; cs.forEach(c => plantRec(c, 'resident', id)); S.cards = S.cards.filter(c => !cs.includes(c)); try { updateCount(); } catch (e) {}
    renderMap(); const full = cs.every(c => (c.clar == null ? 3 : c.clar) >= 3); if (full) celebrate(id, true); else { celebrate(id, false); toast(n.who + '：嗯，大概是這個。再清楚一點更好。'); }
    if (MAIN.every(x => S.woke[x])) setTimeout(() => { banner('flower', '四位居民都醒了！', true); }, 1800);
  }
  /* ═════════ [P11] 聲音交流（小葵 Ping 是模擬的） ═════════ */
  const PALC = [{ name: '低低不停', rhythm: '連續', pitch: '低', weight: '中' }, { name: '小小一下', rhythm: '一下一下', pitch: '中', weight: '輕' }, { name: '咚咚一下', rhythm: '一下一下', pitch: '低', weight: '重' }, { name: '說不出來的聲音', rhythm: '連續', pitch: '高', weight: '中' }];
  const COLS = ['flower', 'house', 'market', 'river', 'lilac', 'sun'], FRM = [[0, 2, 1], [2, 0, 1], [1, 2, 0]], NF = [262, 392, 523];

  /* ═════════ [P12] 畫面切換 ═════════ */
  function show(name) {
    S.screen = name; document.body.setAttribute('data-screen', name); if (name !== 'listen' && typeof stopLive === 'function') stopLive();
    ['join', 'teach', 'mic', 'explore', 'cards'].forEach(k => { $('#s-' + k).hidden = (k !== name); });
    ['listen', 'leave', 'settle', 'error'].forEach(k => { $('#s-' + k).hidden = (k !== name); });
    const chrome = name === 'explore' || name === 'cards'; $('#top').hidden = !chrome;
    $('#btnBack').hidden = name !== 'cards'; $('#brand').hidden = name === 'cards'; $('#ttl').hidden = name !== 'cards'; $('#btnCards').hidden = true;
    $('#dockbar').hidden = !chrome; $('#res').hidden = true; $('#main').scrollTop = 0;
    $('#s-explore').setAttribute('data-view', S.view);
    if (name === 'join') { $('#btnJoin').textContent = S.round > 1 ? '再玩一次' : '開始'; $('#btnSkip').hidden = true; joinPage(S.introDone || tutSeen() ? 2 : 1); $('#btnPrev').hidden = !!S.round; try { coolUi(); } catch (e) {} }
    if (name === 'cards') renderCards();
    if (name === 'explore') { renderMap(); netUi(); }
    try { const fr3 = $('#uFrame'); if (fr3 && fr3.contentWindow) fr3.contentWindow.postMessage({ tunein: 'pause', on: name === 'settle' || name === 'leave' || name === 'join' }, '*'); } catch (x) {}   /* [S3] 不在探索畫面時，小鎮 3D 暫停 */
    updateMain();
  }
  function updateCount() { const b = $('#cardCount'), n = S.cards.length; b.hidden = n === 0; if (b.textContent !== String(n)) { b.textContent = n; popEl(b, 'bump'); } }
  function updateMain() {
    const b = $('#btnMain'), tip = $('#dockTip'), offMap = S.screen === 'explore' && S.view !== 'map'; b.hidden = offMap || (CONFIG.hideMicListen && S.screen === 'explore' && typeof U !== 'undefined' && U.m === 1); tip.hidden = offMap; b.classList.remove('resting'); b.disabled = false;
    if (S.screen === 'cards') { b.textContent = S.cards.length ? '帶回家聽' : '回小鎮'; tip.textContent = S.cards.length ? '按下 ▶ 播放聲音卡' : ''; return; }
    b.textContent = '收聲音'; tip.textContent = (typeof U !== 'undefined' && U.m === 1 && CONFIG.hideMicListen) ? '' : (typeof U !== 'undefined' && U.m === 1) ? '先到花旁邊按「收聲音」，收到聲音後再按「種花」。'   : '走到正在唱歌的花旁邊，按下「收聲音」。';
  }
  /* [S436] 聲音找齊後：先提醒種最後一朵花，再進「小鎮大合奏」（收起操作鍵，只看小鎮演出） */
  function partySet(on) {
    if (!!S.partyOn === on) return; S.partyOn = on; document.body.classList.toggle('party', on);
    let el = $('#partyTtl');
    if (on) {
      if (el) el.classList.remove('all');
      try { closeSheet(); } catch (x) {} try { if (S.screen !== 'explore') show('explore'); } catch (x) {}
      if (!el) { el = document.createElement('div'); el.id = 'partyTtl'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
      S.partyAll = false; el.innerHTML = '<b>小鎮大合奏</b><ol>' + Object.keys(PARTY_IC).map(c => '<li data-c="' + c + '"><i><svg viewBox="0 0 24 24" aria-hidden="true">' + PARTY_IC[c][1] + '</svg></i><span>' + PARTY_IC[c][0] + '</span></li>').join('') + '</ol><small>點一下，一起合奏</small>'; el.hidden = false;
      try { sfx.got(); } catch (x) {} try { navigator.vibrate && navigator.vibrate([40, 60, 40, 60, 90]); } catch (x) {}
    } else if (el) el.hidden = true;
    toTown({ tunein: 'party', on });
  }
  /* [S436] 合奏時點畫面：手指處冒出她的圖案＋一個音（五聲音階怎麼點都好聽）；次數送伺服器讓大螢幕一起放煙火 */
  const CHEER = { last: 0, n: 0, tm: 0, i: 0 };
  const CHEER_ICONS = ['ic05_clover', 'ic07_flower6', 'ic11_star5', 'ic06_petal4', 'ic03_star_soft'], CHEER_NOTES = [523, 587, 659, 784, 880, 1047];
  function cheer(x, y) {
    const now = performance.now(); if (now - CHEER.last < 160) return; CHEER.last = now;
    let box = $('#partyPops'); if (!box) { box = document.createElement('div'); box.id = 'partyPops'; box.setAttribute('aria-hidden', 'true'); document.body.appendChild(box); }
    const k = CHEER.i++;
    [[k % 2 ? 'ic14_note2' : 'ic13_note1', 38, 0, 0], [CHEER_ICONS[k % 5], 24, -30, 12], [CHEER_ICONS[(k + 2) % 5], 20, 28, 18]].forEach(([n, sz, dx, dy]) => {
      const im = new Image(); im.src = 'fxicons/' + n + '.png'; im.alt = ''; im.style.cssText = 'left:' + (x + dx) + 'px;top:' + (y + dy) + 'px;width:' + sz + 'px'; box.appendChild(im); setTimeout(() => im.remove(), 1100);
    });
    try { ensureAudio(); pluck(CHEER_NOTES[k % CHEER_NOTES.length], .1, .45); } catch (e) {}
    CHEER.n++; if (!CHEER.tm) CHEER.tm = setTimeout(() => { CHEER.tm = 0; const n = CHEER.n; CHEER.n = 0; if (n && NET.on && NET.joined) netPost('/cheer', { pid: NET.pid, n }); }, 900);
  }
  document.addEventListener('pointerdown', e => { if (!S.partyOn) return; e.preventDefault(); e.stopPropagation(); cheer(e.clientX, e.clientY); }, { capture: true, passive: false });
  function partyPoll(s2) {
    if (S.ended) return;
    const live = !!(S.started && !S.ended);
    if (s2.closing && live && !S.closeSaid) { S.closeSaid = true; toast('聲音找齊了！快把手上的花種下去。', 'ok', 4600, true); }
    if (!s2.closing && !s2.party) S.closeSaid = false;
    S.closing = !!(s2.closing && live); partySet(!!(s2.party && live));
  }
  /* [S449] 合奏卡：五個事件圖示一個一個亮起來（畫面維持原本的框，不全螢幕） */
  const PARTY_IC = { bird: ['小鳥', BKI.bird], mtn: ['山', '<path d="M2.8 18L9 7.5l4 6.2 2.6-3.6L21.2 18z"/>'], fish: ['魚', '<path d="M3.5 12c3-5.4 9.6-5.4 12.4 0-2.8 5.4-9.4 5.4-12.4 0z"/><path d="M15.9 12l4.8-3.8v7.6z"/><circle cx="7.6" cy="10.8" r=".8"/>'], chick: ['小雞', BKI.chick], mush: ['蘑菇', BKI.clock] };
  window.addEventListener('message', e => {
    const d = e.data, box = document.querySelector('#partyTtl'); if (!d || !box) return;
    if (d.tunein === 'partyInfo') S.partyAll = d.n >= d.of;
    else if (d.tunein === 'partySeg') {
      box.querySelectorAll('li.now').forEach(li => li.classList.remove('now'));
      if (d.cat === 'all') { box.classList.add('all'); const b = box.querySelector('b'); if (b && S.partyAll) b.textContent = '五種全解鎖！'; try { sfx.got(); } catch (x) {} }
      else { const li = box.querySelector('li[data-c="' + d.cat + '"]'); if (li) { li.classList.add('on', 'now'); try { ensureAudio(); pluck(CHEER_NOTES[(d.i - 1) % CHEER_NOTES.length], .14, .6); } catch (x) {} } }
    }
  });

  function tickRound() {
    if (!S.started || S.ended) return; const left = S.roundEnd - Date.now(); const spm = (S.spGoal | 0) > 0;   /* [S84] 找齊制：晶片顯示「聲音 n／N」；只有保底快到（剩 90 秒）才顯示倒數 */
    $('#chipText').textContent = S.partyOn ? '小鎮大合奏' : S.closing ? '聲音找齊了！' : left <= 90000 ? '剩 ' + fmt(left) : spm ? '聲音 ' + (S.spFound | 0) + '／' + S.spGoal : ''; $('#chip').classList.toggle('idle', !spm && left > 90000);   /* [S80] 前面不顯示沒有資訊的「探索中」，只在最後 90 秒出現倒數 */   /* [S77z6] 前面不倒數數字（壓迫感），最後 90 秒才顯示 */ $('#chip').classList.toggle('low', left <= 30000 && left > 0 && !S.closing && !S.partyOn);
    const e = (ROUND_MS - left) / 1000; S.quiet = false; const q = $('#quiet'); if (q) q.hidden = !(S.quiet && S.screen === 'explore' && S.view === 'map');
    if (left <= 0 && (S.partyOn || ($('#sheet').hidden && S.screen !== 'listen'))) endBeat();
  }
  /* [S54] 時間到 → 先停一拍再進結算：淡出合奏、蓋一層柔和的「時間到」，約 2.4 秒後才開結算（不再突然切換） */
  function endBeat() {
    if (S.ended || S.ending) return; S.ending = true; try { sndClearAll('end'); } catch (x) {}
    try { if (ENS.out && AC) { ENS.out.gain.cancelScheduledValues(AC.currentTime); ENS.out.gain.setTargetAtTime(0.0001, AC.currentTime, .5); } } catch (x) {}
    /* [S216] 她說「時間到的畫面可以拿掉」：不再蓋「時間到／找齊了」那層，合奏淡出後直接進結算頁 */
    clearTimeout(S.endTm); S.endTm = setTimeout(() => { S.ending = false; try { openSettle(); } catch (x) {} const e = $('#endBeat'); if (e) e.remove(); }, 450);
  }

  /* ═════════ [P13] 收聲音 ═════════ */
  const L = { busy: false };
  const setRing = p => { $('#pa').style.strokeDashoffset = 678.6 * (1 - p); };
  function setL(main, sub) { const t = $('#lText'); if (t.textContent !== main) { t.textContent = main; popEl(t, 'bump'); } $('#lSub').textContent = sub || ''; }
  const WAYS = { '敲': '拿身邊的小東西輕輕敲幾下，我來幫你數。', '疊': '多找幾個聲音吧！高音、低音都要。', '調': '找一個持續不斷的聲音，聽聽它是高音還是低音。', '靜': '先安靜下來，找找看有沒有輕輕響著、一直沒有停的聲音。', '播': '先做出一個大聲的聲音，再做出一個小聲的聲音。', '哼': '先哼一個高音，再哼一個低音給我聽。' };
  function curWay() { const n = S.tgt && N[S.tgt]; return n && n.way && !(S.woke[n.id] || S.side[n.id]) ? n : null; }
  function liveInit() {
    const n = curWay(), box = $('#lLive'); L.cnt = 0; L.hi = L.lo = L.lt = L.hv = false; L.prev = false; if (!box) return;
    if (!n) { box.innerHTML = ''; return; }
    const w = n.way, chip = (id, t) => '<span class="lchip" id="' + id + '">' + t + '</span>';
    box.innerHTML = w === '敲' ? chip('lcN', '敲了 0 下') : w === '調' ? '<span class="ltune"><i id="lth"></i></span><span class="ltl"><span>低</span><span>高</span></span>' : w === '靜' ? chip('lcQ', '安靜') :
      w === '播' ? chip('lcLt', '輕輕的') + chip('lcHv', '重重的') : chip('lcLo', '低低的') + chip('lcHi', '高高的');
  }
  function lon(id, t) { const e = $('#' + id); if (!e) return; if (t) e.textContent = t; if (!e.classList.contains('on')) { e.classList.add('on'); popEl(e, 'bump'); } }
  function liveFx() {
    const n = curWay(); if (!n || !A.last) return; const r = A.last.rms, cen = A.last.cen, thr = A.thr(), act = r > thr, db = 20 * Math.log10(Math.max(r, 1e-5) / A.base), w = n.way;
    if (w === '敲') { if (act && !L.prev) { L.cnt++; lon('lcN', '敲了 ' + L.cnt + ' 下'); if (navigator.vibrate) navigator.vibrate(15); const e = $('#lcN'); if (e) popEl(e, 'bump'); } L.prev = act; }
    else if (w === '調') { const th = $('#lth'); if (th && act && cen > 0) th.style.left = (Math.max(0, Math.min(1, (Math.log(cen) - Math.log(100)) / (Math.log(2000) - Math.log(100)))) * 100) + '%'; }
    else if (w === '靜') { const e = $('#lcQ'); if (e) { const q = r < thr; e.textContent = q ? '安靜' : '噓……有聲音'; e.classList.toggle('on', q); e.classList.toggle('warn', !q); } }
    else if (w === '播') { if (act && db < TH.light) lon('lcLt'); if (act && db > TH.heavy) lon('lcHv'); }
    else if (act) { if (cen < TH.low) lon('lcLo'); if (cen > TH.high) lon('lcHi'); }
  }
  const DEMO = /[?&]demo=1/.test(location.search);   // 只有網址加 ?demo=1 才用示範聲音（旋鈕介面）
  function openListen() { focReset(); A.init(); try { const op = $('#orbPing'); if (op) op.style.color = 'var(--h-' + ME + ')'; } catch (e) {} L.busy = false; S.pend = null; $('#lRes').innerHTML = ''; { const pd = $('#lPads'); if (pd) pd.hidden = false; } $('#lSec').textContent = '收'; setRing(0);
    const needMic = (MT.on || NET.on) && !DEMO && A.mode !== 'mic';
    $('#lPads').style.display = A.mode === 'demo' && ((!MT.on && !NET.on) || DEMO) ? '' : 'none'; show('listen');
    if (needMic) {   // 先拿到麥克風再開始，不會閃出舊的旋鈕介面
      stopLive(); setL('正在打開麥克風…', '如果出現權限視窗，請按「允許」。'); { const bd = $('#btnDone'); bd.disabled = true; bd.classList.remove('ready'); bd.textContent = '先把聲音調清楚，才能收集。'; }
      A.useMic().then(ok => { if (S.screen !== 'listen') return; if (ok) startLive(); else setL('麥克風無法開啟。', '請允許使用麥克風，再重新進入遊戲。'); });
    } else startLive(); }
  async function doCollect(ring, bar) {
    if (L.busy) return null; L.busy = true; liveInit(); A.init(); const orb = $('#orbWrap'); if (orb) orb.classList.add('holding'); $('#s-listen').classList.add('holding');
    const fr = await record(3000, p => { if (ring) setRing(p); if (bar) bar(p); liveFx(); }); $('#s-listen').classList.remove('holding'); L.busy = false; if (ring) setRing(0);
    return analyse(fr, S.quiet ? TH.loudQuiet : TH.loud);
  }
  /* 聽得清不清楚：k 0～1，越接近正確的位置，聲音越亮越大聲；null＝恢復正常 */
  function setHear(k) { if (!A.mf) return; const t = AC.currentTime; if (k == null) { A.mf.frequency.setTargetAtTime(20000, t, .05); A.mg.gain.setTargetAtTime(1, t, .05); return; } A.mf.frequency.setTargetAtTime(300 * Math.pow(14000 / 300, k), t, .08); A.mg.gain.setTargetAtTime(.2 + .8 * k, t, .08); }
  function drawWave(k) { const p = $('#wvp'); if (!p) return; if (k < 0) { p.setAttribute('d', 'M0 32H300'); p.classList.add('idle'); return; } p.classList.remove('idle'); const ph = Date.now() / 140; let d = ''; for (let i = 0; i <= 60; i++) { const y = 32 + Math.sin(i * .5 + ph) * (6 + 16 * k) + (Math.random() - .5) * 46 * (1 - k); d += (i ? 'L' : 'M') + (i * 5) + ' ' + Math.max(3, Math.min(61, y)).toFixed(1); } p.setAttribute('d', d); }
  /* 釣聲音：聽清楚(鎖定)後放下耳朵 → 等它咬鉤 → 「咚」→ 1 秒內收竿。沒有失敗：太急或太慢，聲音只是溜走，再等一次 */
  const FISH = { ph: '', bAt: 0, biteAt: 0, miss: 0, early: 0, rt: 0, msg: '', msgUntil: 0 };
  const FISH_WIN = 1100;
  function fishTone() { try { if (!AC) return; A.selfUntil = Date.now() + 1500; const t = AC.currentTime; [[196, 0], [130.8, .09]].forEach(([f, d]) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t + d); g.gain.linearRampToValueAtTime(.16, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .5); o.connect(g); g.connect(AC.destination); o.start(t + d); o.stop(t + d + .55); }); } catch (e) {} }
  function fishWait(extra) { const lv = NET.lv | 0, now = Date.now(); FISH.ph = 'wait'; FISH.biteAt = now + (extra || 0) + (2200 + Math.random() * 3600) * (1 + .3 * lv); const w = $('#orbWrap'); if (w) { w.classList.remove('fbite'); w.classList.add('fwait'); } }
  function fishMsg(t, ms) { FISH.msg = t; FISH.msgUntil = Date.now() + (ms || 2500); }
  function fishReset() { FISH.ph = ''; FISH.miss = 0; FISH.early = 0; FISH.rt = 0; FISH.msg = ''; const w = $('#orbWrap'); if (w) w.classList.remove('fwait', 'fbite'); }
  function fishTick(now) {
    return;   // 11/14 改成「學→唱」，釣魚暫停
    if (!LV.lock) { if (FISH.ph) { FISH.ph = ''; const w = $('#orbWrap'); if (w) w.classList.remove('fwait', 'fbite'); } return; }
    if (!FISH.ph) fishWait(600);
    if (FISH.ph === 'wait') {
      if (FOC.shakeAt && now - FOC.shakeAt < 300 && now - (FISH.shk || 0) > 1500) { FISH.shk = now; FISH.biteAt += 1500; fishMsg('手晃到了，拿穩再試', 2800); }
      if (now >= FISH.biteAt) { FISH.ph = 'bite'; FISH.bAt = now; const w = $('#orbWrap'); if (w) { w.classList.remove('fwait'); w.classList.add('fbite'); } fishTone(); }
    } else if (FISH.ph === 'bite' && now - FISH.bAt > FISH_WIN) {
      FISH.miss++; fishMsg('溜走了，沒關係再等它', 2800); fishWait(500);
    }
  }
  function fishQ() { const fq = focusQ(), rt = FISH.rt || 600, ta = rt <= 450 ? 1 : rt <= 900 ? .88 : .75; return Math.round(Math.max(.5, Math.min(1, (fq + ta) / 2 - .05 * FISH.miss)) * 100) / 100; }
  /* 學→唱：聽清楚原聲後，玩家用自己的聲音唱出來。像不像（節奏、高低、輕重）決定種子飽滿度；種下去的是「玩家的版本」 */
  const SING = { on: false, orig: null, mine: null, q: null, parts: null };
  const LVL = { '低': 0, '中': 1, '高': 2 }, WGT = { '輕': 0, '中': 1, '重': 2 };
  function simOf(o, m) { const rh = o.rhythm === m.rhythm ? 1 : ((o.rhythm === '連續') !== (m.rhythm === '連續') ? 0 : .5), pt = 1 - Math.abs((LVL[o.pitch] | 0) - (LVL[m.pitch] | 0)) / 2, wt = 1 - Math.abs((WGT[o.weight] | 0) - (WGT[m.weight] | 0)) / 2; return .5 * rh + .35 * pt + .15 * wt; }
  function singQ(o, m) { const fqn = Math.max(0, Math.min(1, (focusQ() - .4) / .6)); return Math.round(Math.max(.5, Math.min(1, .5 + .5 * (.85 * Math.min(1, simOf(o, m) * 1.15) + .15 * fqn))) * 100) / 100; }   /* [P93] 放寬容錯 */
  async function singIt() {
    SING.on = true; const bd = $('#btnDone'); bd.disabled = true; bd.classList.remove('ready'); bd.textContent = '換你發出聲音了！'; setL('換你了', '可以用嘴巴、拍手或敲桌子，模仿剛才聽到的聲音。');
    const fr = await record(3200, p => { try { setRing(p); } catch (e) {} });
    A.rec = []; SING.on = false; try { setRing(0); } catch (e) {}
    if (!LV.on) return null;
    const m = analyse(fr, 999);
    if (m.bad === 'quiet') { sfx.oops(); setL('沒有收到你的聲音。', '靠近一點，再試一次。'); return null; }
    if (m.bad === 'loud') return { rhythm: m.ratio >= TH.cont ? '連續' : '一陣一陣', pitch: '中', weight: '重' };
    return { rhythm: m.rhythm, pitch: m.pitch, weight: m.weight };
  }
  const LV = { on: false, iv: null, tgt: 50, v: 50, lock: false, hold: 0, mx: 0, ema: 0, nodes: null, loop: null, kind: null, quietMs: 0 };
  function stopLive() {
    tuneNet(0);
    try { MT.stop(); setHear(null); $('#s-listen').classList.remove('sensed'); } catch (e) {}
    try { fishReset(); } catch (e) {} SING.on = false; if (LV.iv) clearInterval(LV.iv); LV.iv = null; if (LV.loop) clearInterval(LV.loop); LV.loop = null; LV.kind = null; try { SYNP.stop(); } catch (e) {}
    if (LV.nodes) { try { LV.nodes.n.stop(); } catch (e) {} LV.nodes = null; } if (LV.on) A.rec = null; LV.on = false;
  }
  function startLive() {
    stopLive(); LV.on = true; LV.lock = false; LV.hold = 0; LV.mx = 0; LV.ema = 0; LV.tgt = 50; LV.v = Math.random() < .5 ? 15 : 85; LV.quietMs = 0; A.rec = []; liveInit();
    LV.sensed = false; LV.senseUntil = 0; LV.lastHeard = 0; LV.openAt = Date.now(); LV.lowSince = 0; fishReset(); SING.on = false; SING.orig = null; SING.mine = null; SING.q = null; LV.hint = null;
    $('#lRes').innerHTML = '<div class="tuner" id="tuner">' + tuneStageHTML('tstageL') + '<svg class="wv" viewBox="0 0 300 64" aria-hidden="true"><path id="wvp" class="idle" d="M0 32H300"/></svg>' +
      '<div class="gauge"><span class="gl">清楚度</span><span class="gt"><i id="gfill"></i><b></b></span></div>' +
      '<input class="tdial" id="ldial" type="range" min="0" max="100" value="' + LV.v + '" aria-label="調清楚的滑桿"><div class="tdl"><span>低</span><span>高</span></div></div>';
    setL('搜尋中…', curWay() ? WAYS[curWay().way] : (A.mode === 'demo' ? '示範：點一個當花的聲音' : '走到正在響的花旁邊'));
    $('#btnDone').textContent = '先把聲音調清楚，才能收集。'; $('#btnDone').disabled = true; $('#btnDone').classList.remove('ready');
    if (A.mode === 'demo') { try { const o1 = AC.createOscillator(), o2 = AC.createOscillator(), ng = AC.createGain(); o1.type = o2.type = 'sine'; o1.frequency.value = 392; o2.frequency.value = 588; ng.gain.value = .02; o1.connect(ng); o2.connect(ng); ng.connect(AC.destination); o1.start(); o2.start(); LV.nodes = { n: { stop() { try { o1.stop(); o2.stop(); } catch (e) {} } }, o2, ng }; } catch (e) {} }   /* 探測中的背景音：柔和的兩個音（原本是雜訊），越清楚越明顯 */
    $('#ldial').addEventListener('input', function () { LV.v = Number(this.value); try { navigator.vibrate && navigator.vibrate(4); } catch (e) {} });
    MT.start();
    if (MT.on && A.mode === 'mic') {   // 一開始待機不收音，玩家按「開始搜尋」才收
      MT.paused = true; const dl = $('#ldial'); if (dl) dl.style.display = 'none'; const tl = document.querySelector('#tuner .tdl'); if (tl) tl.style.display = 'none';
      const tn = $('#tuner'); if (tn) tn.insertAdjacentHTML('beforeend', '<button type="button" id="mtPause" class="btn btn-white" style="margin-top:10px;min-height:44px;font-size:16px">開始搜尋</button><div id="mtdbg" style="font-size:14px;margin-top:8px;opacity:.8">還沒開始搜尋</div>');
      const pb = $('#mtPause'); if (pb) pb.addEventListener('click', () => {
        MT.paused = !MT.paused; pb.textContent = MT.paused ? '開始搜尋' : '暫停搜尋'; const dg = $('#mtdbg');
        if (MT.paused) { LV.lock = false; LV.hold = 0; MT.k = 0; LV.sensed = false; $('#s-listen').classList.remove('sensed'); if (dg) dg.textContent = '還沒開始搜尋'; }
        else { LV.ema = 0; LV.hold = 0; LV.mx = 0; LV.sensed = false; LV.lastHeard = 0; LV.lowSince = 0; LV.openAt = Date.now(); A.rec = []; MT.k = 0; MT.g = 0; MT.gh = []; MT.bh = []; if (MT.ring) { MT.filled = 0; MT.pos = 0; } if (dg) dg.textContent = '搜尋中…'; }   // 只聽「從現在起」的聲音
        try { sfx.note && sfx.note(); } catch (e) {}
      });
    }
    tuneNet(1);
    LV.iv = setInterval(liveTick, 80);
  }
  function loopPlay(k) { if (LV.loop) clearInterval(LV.loop); LV.loop = null; SYNP.stop(); LV.kind = k; if (/^syn:/.test(k)) { SYNP.start(k); return; } play(k); LV.loop = setInterval(() => { if (LV.on && S.screen === 'listen') play(k); }, 3200); }
  function liveTick() {
    if (!LV.on || SING.on) return; if (A.rec && A.rec.length > 90) A.rec.splice(0, A.rec.length - 90);
    const r = A.last ? A.last.rms : 0, cen = A.last ? A.last.cen : 0, thr = A.thr(), act = r > thr, rc = (A.rec || []).slice(-30), recent = MT.active() ? MT.k > .1 : rc.some(f => f.rms > thr);
    if (act && cen > 0) LV.ema = LV.ema ? LV.ema * .85 + cen * .15 : cen;
    if (LV.ema) LV.tgt = Math.max(0, Math.min(100, (Math.log(Math.max(LV.ema, 100)) - Math.log(100)) / (Math.log(2000) - Math.log(100)) * 100));
    const k = MT.active() ? MT.k : (recent && LV.ema ? Math.max(0, 1 - Math.abs(LV.v - LV.tgt) / 28) : 0); LV.mx = Math.max(LV.mx, k);
    if (!LV.lock && !(MT.active() && MT.gapHold)) { if (k > (MT.active() ? .7 : .85)) { LV.hold += 80; if (LV.hold >= (MT.active() ? 1000 : 700)) { LV.lock = true; tuneNet(2); LV.lockAt = Date.now(); LV.lowLock = 0; orbBurst(); sfx.note(); fishReset(); try { LV.hint = analyse((A.rec || []).slice(-60), 999); } catch (e) { LV.hint = null; } A.selfUntil = Date.now() + 1200; try { navigator.vibrate && navigator.vibrate([30, 40, 30]); } catch (e) {} } } else if (k < .5) LV.hold = 0; else LV.hold = Math.max(0, LV.hold - 40); }   // 抗抖動：要連續夠清楚 1 秒才鎖定；中間稍微掉一下不會整個歸零
    if (LV.lock && MT.active() && !MT.paused) { if (MT.k < .3) { LV.lowLock = (LV.lowLock || 0) + 80; if (LV.lowLock > 5000) { LV.lock = false; tuneNet(1); LV.hold = 0; LV.lowLock = 0; sfx.oops(); } } else LV.lowLock = 0; }   // 防護：鎖定後聲音消失超過 5 秒，鎖定解除（不能鎖住之後離開還能收）
    SYNP.tick(LV.lock, LV.lockAt); const kk = LV.lock ? 1 : k, now = Date.now(); fishTick(now); orbFx(kk, LV.sensed || LV.lock, now);
    if (LV.nodes) { LV.nodes.ng.gain.value = recent ? .02 + .05 * kk : .012; try { LV.nodes.o2.frequency.value = 588 + 98 * kk; } catch (e) {} }
    if (A.mode === 'demo') setHear(recent || LV.lock ? kk : null);
    if (MT.active() && MT.k > .15) LV.lastHeard = now; else if (recent && !MT.active()) LV.lastHeard = now;
    if (recent && !LV.sensed) { LV.sensed = true; LV.senseUntil = now + 1400; sfx.note(); $('#s-listen').classList.add('sensed'); }
    if (LV.sensed && !LV.lock && now - LV.lastHeard > 4000) { LV.sensed = false; $('#s-listen').classList.remove('sensed'); }
    drawWave(recent || LV.lock ? kk : -1);
    stageSet($('#tstageL'), recent || LV.lock ? kk : 0, LV.lock, (MT.on && A.mode === 'mic' && MT.paused) ? '按下「開始搜尋」，我就會開始聽囉！' : (!recent && !LV.lock) ? '在等聲音…' : '');
    const gf = $('#gfill'); if (gf) gf.style.width = (recent || LV.lock ? kk * 100 : 0) + '%';
    const bd = $('#btnDone'); bd.disabled = !LV.lock; bd.classList.toggle('ready', LV.lock); bd.classList.remove('bite'); bd.textContent = LV.lock ? '收下這個聲音' : '先把聲音調清楚，才能收集。';
    /* Blip 只在卡住時才說話：很久沒聽到聲音、或轉了很久還是模糊 */
    if (LV.sensed && !LV.lock) { if (k >= .5 || !LV.lowSince) LV.lowSince = now; } else LV.lowSince = 0;
    const lowFor = LV.lowSince ? now - LV.lowSince : 0, dirHint = LV.tgt > LV.v ? '高' : '低';
    /* [S91] 找不到聲音的三種情況：①麥克風完全沒收到（靜音／被擋）②有聲音但不夠清楚（MT.msg／下面的字已有原因）③很久沒感應到＝這附近可能沒有聲音，請換地方、Blip 會帶路 */
    if (A.mode === 'mic' && MT.active() && !MT.paused && MT.pk != null && MT.pk < .0015) { LV.deadSince = LV.deadSince || now; } else LV.deadSince = 0;
    const deadFor = LV.deadSince ? now - LV.deadSince : 0, idleFor = now - Math.max(LV.openAt || now, LV.lastHeard || 0);
    const stuckHint = (A.mode === 'mic' && !LV.lock && !MT.paused) ? (deadFor > 6000 ? '麥克風沒有收到聲音，請確認沒有靜音。' : (!LV.sensed && !MT.msg && idleFor > 20000 ? '附近好像沒有聲音，換個地方找找看，Blip 會帶你去。' : '')) : '';
    const hint = stuckHint || (MT.active() ? (LV.lock ? '' : (MT.msg || '靠近正在唱歌的花，聲音會更清楚。')) : LV.lock ? '' : !LV.sensed ? (now - Math.max(LV.openAt, LV.lastHeard) > 15000 ? '好像還沒找到聲音，再靠近花一點。' : '') : lowFor > 24000 ? '往「' + dirHint + '」那邊轉轉看。' : lowFor > 12000 ? '慢慢拖滑桿，停在最清楚的位置。' : '');
    if (MT.paused) { setL('暫停搜尋', '走到花旁邊，按「開始搜尋」'); const bdp = $('#btnDone'); bdp.disabled = true; bdp.classList.remove('ready'); bdp.textContent = '先把聲音調清楚，才能收集。'; drawWave(-1); const gfp = $('#gfill'); if (gfp) gfp.style.width = '0%'; return; }
    else if (LV.lock) { const h = LV.hint; setL('聽清楚了！', h && h.rhythm ? '聽起來是「' + h.rhythm + '・' + h.pitch + '・' + h.weight + '」。按「收下這個聲音」。' : '聲音調清楚了！按下「收下這個聲音」。'); }
    else if (!LV.sensed) setL('搜尋中…', hint || (curWay() ? WAYS[curWay().way] : (A.mode === 'demo' ? '示範：點一個當花的聲音' : '走到正在響的花旁邊')));
    else if (now < LV.senseUntil) setL('找到聲音了！', '現在聽到的聲音還不太清楚。');
    else setL(k > .85 ? '再穩一下' : k > .5 ? (MT.on ? '快到了，再靠近一點' : '快到了，再轉一點') : k > .2 ? '聲音慢慢變清楚了！' : (MT.on ? '聲音很模糊，再靠近一點' : '聲音還不清楚，拖滑桿試著調清楚。'), hint || (recent ? '' : '等它再響一次'));
    liveFx();
  }
  /* 收聲音的動態：聽到聲音後，音符和星星從四周飄進圓裡（越清楚越密、越亮）；調清楚鎖定時往外炸開 */
  const ORBC = ['#EE8A97', '#B9CAE8', '#9FB4DD', '#F3AAB1'];
  function orbFx(k, on, now) {
    const w = $('#orbWrap'); if (!w) return;
    /* 11/14c：不再用 drop-shadow 光暈（會被元素邊界切出方形邊） */
    if (!on || document.hidden) return;
    if (now - (LV.fxAt || 0) < 300 - 210 * k) return; LV.fxAt = now;
    const e = document.createElement('i'), a = Math.random() * 6.283, d = w.offsetWidth * (.75 + Math.random() * .35);
    e.className = 'fxn'; e.textContent = ['♪', '♫', '✦', '♪', '✧'][Math.random() * 5 | 0];
    e.style.cssText = '--x:' + (Math.cos(a) * d).toFixed(0) + 'px;--y:' + (Math.sin(a) * d).toFixed(0) + 'px;color:' + ORBC[Math.random() * 4 | 0] + ';font-size:' + Math.round(16 + k * 16) + 'px';
    w.appendChild(e); setTimeout(() => e.remove(), 1100);
  }
  function orbBurst() {
    const w = $('#orbWrap'); if (!w) return;
    for (let i = 0; i < 16; i++) { const e = document.createElement('i'), a = i / 16 * 6.283 + Math.random() * .3, d = w.offsetWidth * (.7 + Math.random() * .4); e.className = 'fxn out'; e.textContent = i % 2 ? '✦' : '♪'; e.style.cssText = '--x:' + (Math.cos(a) * d).toFixed(0) + 'px;--y:' + (Math.sin(a) * d).toFixed(0) + 'px;color:' + ORBC[i % 4] + ';font-size:22px'; w.appendChild(e); setTimeout(() => e.remove(), 900); }
    w.classList.remove('cheer'); void w.offsetWidth; w.classList.add('cheer');
  }
  async function confirmLive() {
    if (!LV.on) return; if (LV.lock && MT.active() && (MT.clip || (!SING.orig && Date.now() - (LV.lockAt || 0) > 8000 && MT.k < .5))) { LV.lock = false; LV.hold = 0; sfx.oops(); setL(MT.clip ? '太大聲了' : '聲音走遠了', '再靠近花一點，等聲音清楚了再收下。'); return; }   // 防護：按下去的當下再確認一次
    if (!LV.lock && !SING.orig) { sfx.oops(); setL('還不夠清楚', MT.on ? '再靠近花一點，聲音夠清楚才能收下。' : '拖滑桿，把聲音調清楚才能收下。'); return; } const fr = (A.rec || []).slice(-60), res = SING.orig || analyse(fr, S.quiet ? TH.loudQuiet : TH.loud);
    if (MT.active() && res.bad === 'quiet') { res.bad = null; res.name = '說不出來的聲音'; res.rhythm = res.rhythm || '連續'; res.pitch = res.pitch || '中'; res.weight = res.weight || '輕'; res.wide = !!res.wide; res.cen = res.cen || 400; }
    if (MT.active() && MT.bid && (MT.g > .05 || MT.srv)) { res.name = MT.bid === '0001' ? '鳥叫聲' : '小動物的叫聲'; res.desc = MT.bid === '0001' ? '清脆的鳥叫，一串一串從高處傳來。' : '小小的動物叫聲，一下一下，很有精神。'; }
    if (res.bad === 'loud') { sfx.oops(); setL('周圍聲音有點多，等一下再收', S.quiet ? '小葵 Ping 也正在收集聲音，這次不會算進你的收集紀錄。' : '這次不會計入收集紀錄，也不會扣除任何東西。'); return; }
    if (res.bad === 'quiet') { sfx.oops(); setL('好像沒聽到，靠近一點再試', ''); return; }
    if (!SING.mine) { SING.orig = res; SING.mine = { rhythm: res.rhythm, pitch: res.pitch, weight: res.weight }; SING.q = Math.round(Math.max(.4, Math.min(1, .4 + .6 * (.6 * focusQ() + .4 * (MT.k || 0)))) * 100) / 100; SING.parts = null; }
    if (SYNP.on) { SYNP.snap = { m: SYNP.mn, f: SYNP.fn, fine: Date.now() - (LV.lockAt || 0) > 3800 }; res.name = SYNP.mn; res.desc = '「' + SYNP.mn + '」的聲音，' + (res.rhythm === '一下一下' ? '一下一下的。' : '一直在響。'); }
    const clar = 3; stopLive();
    const c = { id: Date.now(), q: SING.q != null ? SING.q : focusQ(), mine: SING.mine, name: res.name, rhythm: res.rhythm, pitch: res.pitch, weight: res.weight, wide: res.wide, cen: res.cen, clar, where: S.loc, no: Math.floor(Math.random() * 30) + 1, cls: 'flower' };
    const at = ALL.map(i => N[i]).filter(n => n.name === S.loc)[0]; if (at) c.cls = at.cls; c.real = c.name; c.desc = res.desc || ('聽起來是「' + res.rhythm + '、' + res.pitch + '、' + res.weight + '」的聲音。'); c.parts = SING.parts; if (c.parts && c.parts.clean >= .75 && c.parts.complete >= 1 && c.parts.near >= .55) { c.desc += '　重新播放時，好像還能聽到一點很細微的聲音。'; c.fine = 1; } if (SYNP.snap) { c.synM = SYNP.snap.m; if (SYNP.snap.fine) { c.synF = SYNP.snap.f; c.fine = 1; c.name = SYNP.snap.m + '＋' + SYNP.snap.f; c.real = c.name; c.desc = '主要聽到的是「' + SYNP.snap.m + '」，靜下來還聽到細細的「' + SYNP.snap.f + '」。'; } SYNP.snap = null; }
    if (MT.active() || MT.on) MT.grab(c); S.pend = c; SING.orig = null; SING.mine = null; SING.q = null; SING.parts = null; const hi = S.tgt ? RES_EM[S.tgt] : null; if (hi != null && EM[hi] && EM[hi].on) S.heard[hi] = 1;
    SING.orig = null; SING.mine = null; SING.q = null; SING.parts = null; setL('判定中……', ''); $('#lRes').innerHTML = '<div class="scard l-' + c.cls + ' judging" style="grid-template-columns:1fr"><b style="font-size:24px">？？？</b><span class="meta">' + c.where + '</span></div>'; $('#btnDone').disabled = true; await sleep(900);
    judge(c); sfx.got(); try { navigator.vibrate && navigator.vibrate([30, 40, 30]); } catch (e) {} setL('收到一個聲音', ''); { const pd = $('#lPads'); if (pd) pd.hidden = true; }
    $('#lRes').innerHTML = '<div class="rcard l-' + c.cls + '"><b class="rn">' + c.name + '</b><span class="rdesc" style="font-size:16px;line-height:1.5;text-align:center">' + (c.desc || '') + '</span>' + MT.waveHTML(c) + '<span class="rtags">' + tagsHTML(c) + '</span><div class="rmeta">' + (c.parts ? '<div><em>靠近</em><span>' + pdots(c.parts.near) + '</span></div><div><em>乾淨</em><span>' + pdots(c.parts.clean) + '</span></div><div><em>完整</em><span>' + pdots(c.parts.complete) + '</span></div>' : '<div><em>飽滿</em><span>' + qdots(c) + '</span></div><div><em>地點</em><span>' + c.where + '</span></div><div><em>你唱的</em><span>' + (c.mine ? c.mine.rhythm + '・' + c.mine.pitch : '—') + '</span></div>') + '</div>' + (c.parts ? '<button class="btn btn-soft" id="reRec" style="margin-top:8px">再錄一次</button>' : '') + '</div>'; popEl($('#lRes').firstChild, 'bump'); MT.bindClips($('#lRes')); { const rr = $('#reRec'); if (rr) rr.addEventListener('click', () => { S.pend = null; openListen(); }); }
    $('#btnDone').textContent = '收下'; $('#btnDone').disabled = false; $('#btnDone').classList.remove('ready');
  }
  function judge(c) { c.pending = false; c.name = c.clar < 2 ? '說不出來的聲音' : c.real; if (c.clar >= 2 && (/鳥/.test(c.real || '') || c.pitch === '高')) c.bird = 1; }   // 收到鳥聲：先收著，走到小鳥旁邊按「給小鳥」才會觸發（見 giveBird）
  const dots = c => '●'.repeat(c.clar || 0) + '○'.repeat(3 - (c.clar || 0));
  /* ═════════ [S52] Blip 聽聲音：模糊→垂耳歪頭＋霧霧的，越清楚越挺、越清晰；三顆泡泡一顆一顆亮；鎖定時 Blip 跳一下（取代等化器條、波形、文字點點） ═════════ */
  const TUNE_ST = { s: 0 };   /* [S52] 告訴伺服器「我正在調清晰」（0 沒在聽／1 在聽／2 鎖定）→ Unity 的 Blip 走過來陪聽 */
  function tuneNet(v) { if (TUNE_ST.s === v) return; TUNE_ST.s = v; try { if (NET.on && NET.joined) netPost('/tune', { pid: NET.pid, s: v }); } catch (e) {} }
  const tuneStageHTML = id => '<div class="tstage" id="' + id + '"><div class="tbubs" aria-hidden="true"><i></i><i></i><i></i></div>' + BLIP_FLAT('tblip2') + '<p class="tsay" data-say aria-live="polite">聽不清楚</p></div>';
  function stageSet(el, k, lock, say) {
    if (!el) return; k = Math.max(0, Math.min(1, k || 0));
    const on = [k > .2, k > .5, k > .85];
    el.querySelectorAll('.tbubs i').forEach((b, i) => { const f = lock || on[i]; if (f && !b.classList.contains('on')) { b.classList.add('on'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } else if (!f) b.classList.remove('on', 'pop'); });
    const q = lock ? 0 : 1 - k; el.style.setProperty('--bl', (q * 3.2).toFixed(2) + 'px'); el.style.setProperty('--tl', (q * 7).toFixed(1) + 'deg');
    if (lock !== el.classList.contains('lock')) el.classList.toggle('lock', lock);
    const t = say || (lock ? '鎖定了！' : k > .85 ? '快好了，穩住' : k > .5 ? '漸漸清楚' : k > .2 ? '有點模糊' : '聽不清楚'), sp = el.querySelector('[data-say]'); if (sp && sp.textContent !== t) sp.textContent = t;
  }
  function openTune(c, done) {
    const tgt = Math.max(0, Math.min(100, (Math.log(Math.max(c.cen || 300, 100)) - Math.log(100)) / (Math.log(2000) - Math.log(100)) * 100)), start = tgt > 50 ? Math.max(4, tgt - 42) : Math.min(96, tgt + 42);
    let mx = 0, lock = false, hold = 0, v = start, nodes = null, iv = null;
    const cl = x => Math.max(0, 1 - Math.abs(x - tgt) / 28);
    openSheet('<div class="sh-h l-' + (c.cls || 'flower') + '"><span></span><div><h2>調整聲音</h2><p class="cap">' + (c.pending ? '還沒判定' : c.name) + '</p></div>' + CLOSE + '</div><p>慢慢拖滑桿。聽清楚了，Blip 會跳起來。</p>' + tuneStageHTML('tstage') + '<input class="tdial" id="tdial" type="range" min="0" max="100" value="' + start + '" aria-label="調頻滑桿"><div class="tdl"><span>低</span><span>高</span></div><button class="btn btn-ink btn-block" type="button" id="tOk">先這樣收下</button>');
    tuneNet(1);
    const stop = () => { tuneNet(0); if (iv) clearInterval(iv); iv = null; if (nodes) { try { nodes.n.stop(); nodes.o.stop(); } catch (e) {} nodes = null; } window.__tuneStop = null; };
    window.__tuneStop = stop; ensureAudio();
    try { const n = AC.createBufferSource(), ng = AC.createGain(), o = AC.createOscillator(), og = AC.createGain(); n.buffer = A.noise; n.loop = true; o.frequency.value = Math.max(120, Math.min(1800, c.cen || 400)); ng.gain.value = .08; og.gain.value = 0; n.connect(ng); ng.connect(AC.destination); o.connect(og); og.connect(AC.destination); n.start(); o.start(); nodes = { n, o, ng, og }; } catch (e) {}
    const upd = () => { const k = cl(v); mx = Math.max(mx, k); if (nodes) { nodes.ng.gain.value = .02 * (1 - k); nodes.og.gain.value = .07 * k; }
      stageSet($('#tstage'), k, lock); };
    iv = setInterval(() => { const k = cl(v); if (!lock) { if (k > .85) { hold += 80; if (hold >= 700) { lock = true; tuneNet(2); sfx.got(); try { navigator.vibrate && navigator.vibrate([30, 40, 30]); } catch (e) {} const b = $('#tOk'); if (b) { b.textContent = '收下這個聲音'; popEl(b, 'bump'); } } } else hold = 0; } upd(); }, 80);
    $('#tdial').addEventListener('input', function () { v = Number(this.value); try { navigator.vibrate && navigator.vibrate(4); } catch (e) {} });
    $('#tOk').addEventListener('click', () => { c.clar = lock ? 3 : mx > .5 ? 2 : 1; closeSheet(); done && done(); });
  }
  /* ═════════ [P14] 把鳥聲給小鳥：通知 Unity（tag=bird），Unity 會檢查你的 Ping 有沒有走到小鳥旁邊 ═════════ */
  function giveBird() {   // 跟交給居民一樣：選一張聲音卡
    if (!S.cards.length) { openSheet('<div class="sh-h"><span></span><div><h2>還沒有聲音卡</h2></div>' + CLOSE + '</div><p>先收集一個聲音，再回來給小鳥聽。</p>'); return; }
    pickCards({ title: '給小鳥聽', need: 1, ok: '給牠聽', onOk: cs => handBird(cs[0]) });
  }
  function handBird(c) {
    if (!c) return; ensureAudio();
    if ((c.clar == null ? 3 : c.clar) < 2) { sfx.oops(); toast('還不夠清楚，再轉一轉'); return; }
    if (false) { sfx.oops(); openSheet('<div class="sh-h l-house"><span></span><div><h2>小鳥</h2></div>' + CLOSE + '</div><div class="bub small l-house">小鳥歪著頭：「這不是我唱的歌。」</div><p class="murmur">Blip：再找找看，清脆、連續的鳥叫聲可能就是牠要的！</p>'); return; }
    netPost('/event', { pid: NET.pid, loc: 'river', col: 'sun', tag: 'bird', depth: 'once', secs: 1 });   // Unity 會檢查你的 Ping 有沒有走到小鳥旁邊
    c.given = 1; BIRD.done = true; updateGiveChip();
    burst(innerWidth / 2, innerHeight * .5, 22, 100);
    toast(NET.on ? '小鳥聽到了！看看畫面。' : '還沒連上，先看示範畫面');
    setTimeout(() => { BIRD.done = false; }, 6000);   // 6 秒內沒成功（太遠）還可以再給一次；成功後 Unity 不會再來第二批
  }
  function updateGiveChip() {   // ♪ 小鈕在任務列裡（renderGuide 畫），只有「該不該顯示」變了才重畫
    const old = $('#giveBird'); if (old) old.remove();
    const k = !BIRD.done && S.screen === 'explore';
    if (k !== BIRD.shown) { BIRD.shown = k; renderGuide(); }
  }
  { const gd = $('#guide'); if (gd) gd.addEventListener('click', e => { if (e.target.closest && e.target.closest('#tkBird')) giveBird(); else if (e.target.closest && e.target.closest('#tkPlant')) plantGround(); }); }
  setInterval(updateGiveChip, 800);
  function keepCard() { const c = S.pend; if (!c) return; S.cards.push(c); S.pend = null; burst(innerWidth / 2, innerHeight * .4, 22, 110); show('explore'); renderMap(); try { renderGuide(); } catch (e) {} toast('收到種子了！按「種花」吧。'); }
  /* ═════════ [P15] 聲音種子：口袋 2 格、聽得越穩種子越飽滿、種進小鎮（2026-11-13） ═════════ */
  const POCKET = CONFIG.pocket, RH = { '一下一下': 0, '一陣一陣': 1, '連續': 2 }, PT = { '低': 0, '中': 1, '高': 2 }, WT = { '輕': 0, '中': 1, '重': 2 };
  const FOC = { n: 0, still: 0, lm: 0, first: true, asked: false };
  window.addEventListener('devicemotion', ev => {   // 手機拿得穩不穩：每次加速度變化很小就算「靜」
    if (S.screen !== 'listen') return; const a = ev.accelerationIncludingGravity || ev.acceleration; if (!a || a.x == null) return;
    const m = Math.hypot(a.x, a.y, a.z), d = Math.abs(m - FOC.lm); FOC.lm = m; if (FOC.first) { FOC.first = false; return; }
    FOC.n++; if (d < 0.35) FOC.still++; if (d > 1.2) FOC.shakeAt = Date.now();
  });
  const LVF = [1, .78, .57];   // 小鎮越熱鬧，越難靜下來聽：收聲音的累積速度 100% / 78% / 57%
  /* [P29] 小鎮熱鬧度條（和 Unity 公用螢幕上方那條一樣：奶油底、「小鎮 熱鬧起來」、粉色進度），放在 3D 畫面右上角、計時鈕下方（不擋左上角的名字和 Blip 說的話） */
  let GP = null, gpEl = null, gpLv = -1, gpT = 0;
  function gardenPill() {
    try { if (GP && (GP.lv | 0) !== gpLv) { gpLv = GP.lv | 0; gpT = Date.now(); }   /* [P91] 熱鬧度膠囊只在剛進來／等級改變後出現 6 秒，平常不佔畫面 */
      const show = U.m === 1 && S.started && !S.ended && GP && Date.now() - gpT < 6000 && !DETS.on && !document.body.classList.contains('tut') && $('#lsOv') && $('#lsOv').hidden;
      if (!gpEl) { gpEl = document.createElement('div'); gpEl.className = 'sdx-gp'; gpEl.innerHTML = '<b></b><i><u></u></i>'; document.body.appendChild(gpEl); }
      gpEl.hidden = !show; if (!show) return; const lv = GP.lv | 0; gpEl.firstChild.textContent = '小鎮 ' + (lv >= 2 ? '好熱鬧' : lv === 1 ? '熱鬧起來' : '靜悄悄'); gpEl.querySelector('u').style.width = Math.max(4, Math.min(100, GP.loud || 0)) + '%';
      const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null; if (r && r.width > 40) { if (matchMedia('(orientation:portrait) and (max-width:600px)').matches) { gpEl.style.right = 'auto'; gpEl.style.left = (r.left + r.width / 2) + 'px'; gpEl.style.transform = 'translateX(-50%)'; gpEl.style.top = (r.top + 56) + 'px'; gpEl.style.visibility = (spotHintEl && !spotHintEl.hidden) || document.body.classList.contains('deton') ? 'hidden' : ''; } else { gpEl.style.left = 'auto'; gpEl.style.transform = 'none'; gpEl.style.right = (innerWidth - r.right + 12) + 'px'; gpEl.style.top = (r.top + 128) + 'px'; } } } catch (e) {}   /* [S23] 直拿：熱鬧度膠囊置中在上排下方（與方向提示同一格，二選一），不再浮在畫面右側中間 */
  }
  /* [W02] 天氣：伺服器統一給一個值；頂部倒數旁一個小圖示，換天氣時 Blip 說一句（不佔操作區）；小鎮光線／雨／風由 town3d 處理 */
  const WX_ICON = { clear: '☀️', partly: '⛅', cloud: '☁️', fog: '🌫️', rain: '🌧️', wind: '🌬️' }, WX_SAY = { partly: '雲慢慢飄，光一下亮一下。', fog: '起霧了，遠方的聲音聽起來變柔和了。', clear: '今天天氣很好，遠處的聲音也聽得很清楚。', cloud: '雲層有點厚，小鎮聽起來也安靜了些。', rain: '外面在下雨，聽聽雨聲吧。', wind: '風有點大，樹葉沙沙響。' };
  let WXK = '', WXO = null;
  function weatherSync(w) {
    if (!w || !WX_ICON[w.kind]) return; const wk = w.kind + ':' + (w.lv || 1); if (wk === WXK) return;
    WXK = wk; WXO = w; const el = $('#wx'); if (el) { el.textContent = WX_ICON[w.kind]; el.hidden = false; el.setAttribute('aria-label', '天氣：' + (w.label || '')); }
    toTown({ tunein: 'weather', kind: w.kind, lv: w.lv });
    let seen = ''; try { seen = sessionStorage.getItem('tunein.wx') || ''; } catch (e) {}
    if (S.started && !S.ended && seen !== w.kind) { try { sessionStorage.setItem('tunein.wx', w.kind); } catch (e) {} const wt = 'Blip：' + WX_SAY[w.kind], ws = WXA.say(); toast(wt, 'info', 3200); if (ws) setTimeout(() => { if (toast.last && toast.last[0] === wt) toast('Blip：' + ws + '。', 'info', 3000); }, 3600); }
  }
  /* [P128] 真實資料決定今天有哪些聲音：伺服器 spotOff＝今天休息的聲音點；圖鑑／結算頁顯示「今天沒有」和原因；開場 Blip 說一句 */
  function spotOffSync(o) {
    S.spotOff = Array.isArray(o) ? o : []; if (!S.started || S.ended || S.offSaid || !S.spotOff.length || !(CODEX && CODEX.cfg)) return;
    const x = CODEX.cfg.spots.find(q => q.id === S.spotOff[0]); if (!x) return; S.offSaid = 1;
    toast('Blip：今天沒有「' + x.name + '」。' + (x.condText || '') + (S.spotOff.length > 1 ? '（還有 ' + (S.spotOff.length - 1) + ' 個在休息）' : ''), 'info', 5200);
  }
  const spotIsOff = id => (S.spotOff || []).includes(id);
  function gardenSync(g) {   // 每次輪詢 /state 都呼叫：熱鬧度等級變高時提醒一次
    if (g) { GP = g; gardenPill(); }
    if (!g) return; const lv = g.lv | 0; if (lv === NET.lv) return; const up = lv > (NET.lv | 0); NET.lv = lv; if (!S.started || S.ended || !up) return;
    if (lv === 1) toast('小鎮變熱鬧了，要更仔細聽喔！', undefined, 5000); else if (lv === 2) toast('小鎮很熱鬧，慢慢聽、耐心找。', undefined, 5000);
  }
  function focReset() { FOC.n = 0; FOC.still = 0; FOC.first = true; if (!FOC.asked) { FOC.asked = true; try { if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function') DeviceMotionEvent.requestPermission().catch(() => {}); } catch (e) {} } }
  function focusQ() { const f = FOC.n >= 12 ? FOC.still / FOC.n : 0.6; return Math.round((0.4 + 0.6 * Math.max(0, Math.min(1, f))) * 100) / 100; }   // 沒有感應器就給中間值 0.6
  const REC = { on: false, t0: 0, iv: null, fn0: 0, fs0: 0, env: '' };
  const REC_MAX = 6500, pdots = v => { const n = Math.max(1, Math.min(3, Math.round(v * 3))); return '●'.repeat(n) + '○'.repeat(3 - n); };
  function recStart() {
    if (REC.on || S.pend || !LV.on || A.mode !== 'mic' || MT.paused || SING.on) return;
    REC.on = true; SING.on = true; REC.t0 = performance.now(); REC.fn0 = FOC.n; REC.fs0 = FOC.still; REC.env = MT.env || '';
    A.rec = []; const bd = $('#btnDone'); bd.classList.add('holding'); bd.textContent = '錄音中…放開結束'; setL('錄音中', '拿穩手機，等花唱完後再放開。');
    REC.iv = setInterval(() => { const p = Math.min(1, (performance.now() - REC.t0) / REC_MAX); try { setRing(p); } catch (e) {} if (p >= 1) recStop(); }, 50);
  }
  async function recStop() {
    if (!REC.on) return; REC.on = false; clearInterval(REC.iv); const f = A.rec || []; A.rec = null; SING.on = false; try { setRing(0); } catch (e) {}
    const bd = $('#btnDone'); bd.classList.remove('holding');
    const reset = () => { SING.orig = null; SING.mine = null; SING.q = null; SING.parts = null; };
    if (f.length < 16) { sfx.oops(); setL('太短了', '花開始唱歌時，按住不放，等它唱完再放開。'); return; }
    const rs = f.map(x => x.rms).sort((a, b) => a - b), nf = rs[Math.floor(rs.length * .2)] || 0, thr = Math.max(MT.active() ? .0012 : A.thr(), nf * 2.2);
    if (f.filter(x => x.rms > thr).length < 8) { sfx.oops(); setL('沒錄到花的聲音', '等花開始唱歌時再按住，記得靠近一點。'); return; }
    const res = analyse(f, S.quiet ? TH.loudQuiet : TH.loud);
    if (res.bad === 'loud') { sfx.oops(); setL('太大聲了', '離花遠一點再錄一次，不會扣掉任何東西。'); return; }
    if (res.bad === 'quiet') { sfx.oops(); setL('沒錄到花的聲音', '再靠近一點錄一次，不會扣掉任何東西。'); return; }
    const near = clamp01(((res.db || 0) - 8) / 22), E = Math.max(1, Math.min(4, f.length >> 3));
    const eq = a => a.filter(x => x.rms <= thr).length / E >= .5 ? .5 : 0, complete = eq(f.slice(0, E)) + eq(f.slice(-E));
    const dn = FOC.n - REC.fn0, ds = FOC.still - REC.fs0, still = dn >= 6 ? ds / dn : .6, envK = REC.env === '安靜' ? .9 : REC.env === '吵' ? .45 : .7, clean = clamp01(envK * (.6 + .4 * still));
    const q = Math.round(clamp01(.4 + .6 * (.4 * near + .3 * clean + .3 * complete)) * 100) / 100;
    SING.orig = res; SING.mine = { rhythm: res.rhythm, pitch: res.pitch, weight: res.weight }; SING.q = q; SING.parts = { near, clean, complete };
    await confirmLive(); if (!S.pend) reset();
  }
  function qdots(c) { const n = Math.max(1, Math.min(3, Math.round((c.q == null ? .6 : c.q) * 3))); return '●'.repeat(n) + '○'.repeat(3 - n); }
  function plantRec(c, at, res) {
    try { plantFxStart(c.name, ''); } catch (e) {}
    const q = c.q == null ? .6 : c.q, m = c.mine || c; S.planted.push({ id: c.id, name: c.name, rhythm: m.rhythm, pitch: m.pitch, weight: m.weight, q, cls: c.cls || 'flower', at, res: res || '', t: Date.now() });
    if (NET.on && NET.joined) netPost('/plant', { pid: NET.pid, rh: RH[m.rhythm] == null ? 0 : RH[m.rhythm], pt: PT[m.pitch] == null ? 1 : PT[m.pitch], wt: WT[m.weight] == null ? 0 : WT[m.weight], q, tr: c.bid || c.real || '', sn: (c.name || '').slice(0, 12), fine: c.fine ? 1 : 0, at, res: res || '' });
  }
  function plantGround() {   // 種在路邊：Ping 站哪就種哪
    if (!S.cards.length) { openSheet('<div class="sh-h"><span></span><div><h2>你的口袋裡還沒有聲音種子。</h2></div>' + CLOSE + '</div><p>去找響的花，收一顆種子</p>'); return; }
    pickCards({ title: '種在這裡', need: 1, ok: '種下', onOk: cs => { const c = cs[0]; plantRec(c, 'ground', ''); S.cards = S.cards.filter(x => x !== c); try { sfx.got && sfx.got(); } catch (e) {} burst(innerWidth / 2, innerHeight * .4, 26, 120); toast('成功種下「' + c.name + '」。小鎮多了一點聲音。'); try { renderGuide(); renderMap(); updateCount(); } catch (e) {} } });
  }

  /* ═════════ [P16] 聲音卡頁 ═════════ */
  function renderCards() {
    const el = $('#specs'); if (!el) return;
    el.innerHTML = S.cards.length ? S.cards.map(c => '<div class="scard l-' + (c.cls || 'flower') + '"><button class="play" type="button" data-pc="' + c.id + '" aria-label="播放">' + icon('play') + '</button><b>' + c.name + '</b>' + MT.waveHTML(c) + '<span class="meta">' + tagsHTML(c) + (c.clar ? '　清晰 ' + dots(c) : '') + '</span><span class="meta">' + c.where + (c.gift ? '・交流收下' : (c.no ? '・第 ' + c.no + ' 位發現' : '')) + '</span>' + (c.bird ? '<button class="btn btn-ink givebtn" type="button" data-gb="' + c.id + '">給小鳥</button>' : '') + '</div>').join('') :
      '<div class="card empty"><h2>還沒有聲音卡</h2><p>回小鎮按「收聲音」收一個</p></div>';
    $$('#specs [data-pc]').forEach(b => b.addEventListener('click', () => { const c = S.cards.find(x => x.id === Number(b.getAttribute('data-pc'))); if (c) { if (CLIPS[c.id]) MT.playClip(c.id); else play(kindOf(c)); } }));
    $$('#specs [data-gb]').forEach(b => b.addEventListener('click', giveBird));
    MT.bindClips(el);
  }

  /* ═════════ [P17] 結局與離場卡 ═════════ */
  const bkSvg = (k, on, sz) => '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (on ? (BKI[k] || BKI.bird) : '<path d="M9.5 9a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.1 1-1.1 1.8M12 17h.01"/>') + '</svg>';
  const IC_PLANT = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="2.2"/><path d="M12 3.5v1.5M12 11v9M7.5 12c2 0 3.2-.6 4.5-2M16.5 12c-2 0-3.2-.6-4.5-2M8 17c2 0 3-1 4-2"/></svg>';
  const IC_LAYER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 18v-5M10 18V6M15 18V9M20 18v-4"/></svg>';
  const rsStat = (ic, n, l) => '<span class="rs-s"><i>' + ic + '</i><b>' + n + '</b><em>' + l + '</em></span>';
  /* ═════════ [S417] 結果頁翻頁與特效（停留秒數、倒數、音階改這裡）═════════ */
  const RV = { i: 0, pages: [], lv: false, full: false, t: 0, fx: [] };
  const RV_WAIT = { title: 8000, count: 10000 };   // 沒按「下一步」時，幾毫秒後自己翻頁
  const rvStill = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches);
  const rvNote = k => { try { tone([523, 587, 659, 784, 880][k % 5] * (k % 10 >= 5 ? 2 : 1), 'sine', .07, .14, 0); } catch (e) {} };
  const rvLater = (f, ms) => RV.fx.push(setTimeout(() => { if (S.screen === 'settle') f(); }, ms));
  function rvClear() { clearTimeout(RV.t); RV.fx.forEach(clearTimeout); RV.fx = []; clearInterval(S.leaveTimer); }
  function rvBurst(el, n) {   // 從某個元件中心噴出小星星
    const host = $('#s-settle'); if (!host || !el || rvStill()) return; const r = el.getBoundingClientRect(), h = host.getBoundingClientRect();
    for (let k = 0; k < n; k++) { const c = document.createElement('i'), a = k / n * 6.283 + Math.random() * .5, d = 70 + Math.random() * 80; c.className = 'rv-cf'; c.style.cssText = 'left:' + (r.left + r.width / 2 - h.left) + 'px;top:' + (r.top + r.height / 2 - h.top) + 'px;--x:' + (Math.cos(a) * d).toFixed(0) + 'px;--y:' + (Math.sin(a) * d).toFixed(0) + 'px;background:' + ['#FFD84D', '#FFB4DA', '#8ED8F5', '#B9B2FF'][k % 4]; host.appendChild(c); setTimeout(() => c.remove(), 1000); }
  }
  function rvStart(pages, lv, full) {
    rvClear(); RV.pages = pages; RV.lv = lv; RV.full = full;
    const d = $('#rvDots'); d.hidden = pages.length < 2; d.innerHTML = pages.map((p, i) => '<button type="button" data-i="' + i + '" aria-label="第 ' + (i + 1) + ' 頁"><i></i></button>').join('');
    d.onclick = e => { const b = e.target.closest('button'); if (b) { try { sfx.tap(); } catch (x) {} rvGo(+b.dataset.i); } };
    $('#stNext').onclick = () => { try { ensureAudio(); sfx.tap(); } catch (x) {} rvGo(RV.i + 1); };
    rvGo(0);
  }
  function rvGo(i) {
    if (i < 0 || i >= RV.pages.length) return; rvClear(); RV.i = i; const name = RV.pages[i], last = i === RV.pages.length - 1;
    document.querySelectorAll('#rv .rv-pg').forEach(p => { p.classList.remove('on'); p.hidden = p.dataset.p !== name; });
    const pg = $('#rv .rv-pg[data-p="' + name + '"]'); void pg.offsetWidth; pg.classList.add('on');
    document.querySelectorAll('#rvDots button').forEach((b, k) => b.setAttribute('aria-current', k === i ? 'step' : 'false'));
    const nx = $('#stNext'), ag = $('#lvAgain'), hm = $('#lvHome'); nx.hidden = last; ag.hidden = !last; hm.hidden = RV.lv; hm.style.visibility = last ? '' : 'hidden';
    if (name === 'title') rvLater(() => { rvNote(2); rvNote(4); rvBurst($('#finChip'), 14); try { navigator.vibrate && navigator.vibrate(30); } catch (e) {} }, 900);
    if (name === 'count') rvCount();
    if (!last) { RV.t = setTimeout(() => { if (S.screen === 'settle') rvGo(i + 1); }, RV_WAIT[name] || 8000); return; }
    if (RV.lv) { ag.textContent = '回到開頭'; return; }
    let lt = LEAVE_AUTO; ag.textContent = '再玩一次（' + lt + '）';
    S.leaveTimer = setInterval(() => { if (S.screen !== 'settle') { clearInterval(S.leaveTimer); return; } lt--; ag.textContent = '再玩一次（' + Math.max(lt, 0) + '）'; if (lt <= 0) { clearInterval(S.leaveTimer); playAgain(); } }, 1000);
  }
  function rvCount() {   // 數字累加，聲音圖示一顆顆蹦出來
    const ics = Array.from(document.querySelectorAll('#stTiles .rv-ic')), num = $('#rvN'), left = $('#rvLeft'); if (!num) return;
    const step = rvStill() ? 0 : Math.min(180, 2200 / Math.max(1, ics.length));
    ics.forEach(b => b.classList.remove('in', 'hop')); num.textContent = '0'; left.classList.remove('in');
    const done = () => { left.classList.add('in'); if (RV.full) { rvBurst(num, 22); try { sfx.wake(); } catch (e) {} } };
    ics.forEach((b, k) => rvLater(() => { b.classList.add('in'); num.textContent = k + 1; num.classList.remove('bump'); void num.offsetWidth; num.classList.add('bump'); if (step) rvNote(k); }, 300 + k * step));
    rvLater(done, 450 + ics.length * step);
  }
  /* [S9] 結束過場：時間到時先蓋一層柔和的「這一輪結束了」淡入（0.45 秒）→ 停一下 → 換成結算頁、同時淡出，不再突然跳畫面 */
  function endVeil(cb, ttl, sub) {
    let v = document.getElementById('endVeil');
    if (!v) { v = document.createElement('div'); v.id = 'endVeil'; v.className = 'endveil'; v.setAttribute('role', 'status'); v.innerHTML = '<i class="ev-r" aria-hidden="true"></i><b>這一輪結束了</b><small>小鎮正在整理你收集到的聲音……</small>'; document.body.appendChild(v); }
    { const vb = v.querySelector('b'), vs = v.querySelector('small'); if (vb) vb.textContent = ttl || '這一輪結束了'; if (vs) vs.textContent = sub || '小鎮正在整理你收集到的聲音……'; }
    const RM = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches, T = RM ? 120 : 450;
    v.style.setProperty('--t', T + 'ms'); v.hidden = false; void v.offsetWidth; v.classList.add('on');
    setTimeout(() => { try { cb(); } catch (e) { console.error(e); } setTimeout(() => { v.classList.remove('on'); setTimeout(() => { v.hidden = true; }, T + 40); }, RM ? 60 : 500); }, T + (RM ? 120 : 800));
  }
  function openSettle(lv) {   /* [S146] lv＝玩家自己確認離開（結果頁換成「先走一步」版：不倒數、按鈕改回到開頭） */
    if (S.ended) return; S.closing = false; S.ending = false; if (S.tutDone) tutMark(); S.ended = true; try { sndClearAll('settle'); } catch (x) {} try { localStorage.removeItem('tunein.sess'); } catch (e) {} closeSheet(); clearInterval(S.settleTimer);
    const bk = bookGet(), SPL = ((CODEX.cfg && CODEX.cfg.spots) || []), a = SPL.filter(x => bk[x.id]).length, avail = SPL.filter(x => bk[x.id] || !spotIsOff(x.id)).length, kinds = new Set(S.planted.map(x => x.name)).size, aq = S.planted.length ? S.planted.reduce((t, x) => t + (x.q || 0), 0) / S.planted.length : 0;
    let E = (a >= Math.ceil(avail * .85) || (NET.lv | 0) >= 2) ? ['小鎮好熱鬧', 'Blip 坐到你身邊，耳朵輕輕晃'] : a >= Math.ceil(avail * .55) ? ['小鎮熱鬧起來了', '好多聲音疊在一起了。'] : a >= 2 ? ['小鎮慢慢熱鬧起來', '因為有你找到的聲音，小鎮變得更熱鬧了。'] : ['小鎮靜悄悄', '下次再來，一起找聲音吧。'];   /* [P105] 結局改看找到幾種聲音（原本看叫醒幾位居民） */
    if (S.planted.length) E = [E[0], E[1] + '\n' + (aq >= .75 ? '你聽得很專心。' : '你種下的聲音也來幫忙了。')];
    if (lv) E = [a >= 2 ? '先走一步' : '下次再來', (a >= 1 ? '你收集到的聲音會保存在圖鑑裡。' : '小鎮還等著你下次一起來找聲音。') + (S.planted.length ? '\n你種下的聲音也留在小鎮裡。' : '')];
    S.end = E;
    const N7 = avail || 7, PC = ['#F3AAB1', '#F6CDC9', '#B9CAE8'], R = 38, CIR = 2 * Math.PI * R, lay = ensTier(GP && GP.kinds);
    const ring = '<div class="rs-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="' + R + '" class="bg"/><circle cx="50" cy="50" r="' + R + '" class="fg" stroke-dasharray="' + (CIR * a / Math.max(1, N7)).toFixed(1) + ' ' + CIR.toFixed(1) + '" transform="rotate(-90 50 50)"/></svg><b>' + a + '<small>/' + N7 + '</small></b></div>';
    /* [S3] 結果頁重排（UIUX 守則：單一焦點→次要資訊→收藏→底部主按鈕；同組的靠近、不同組的拉開；沒找到的不再用一堆「？」製造雜訊） */
    const left = Math.max(0, N7 - a), dot = SPL.map((x, i) => ({ x, i, on: !!bk[x.id] })).sort((p, q) => (q.on - p.on) || (p.i - q.i)).map(({ x, i }) => { const on = !!bk[x.id], off = !on && spotIsOff(x.id); return on ? '<span class="rs2-d on" style="--c:' + PC[i % 3] + '" role="img" aria-label="' + x.name + '">' + bkSvg(x.k, 1, 24) + '</span>' : '<span class="rs2-d ' + (off ? 'off' : 'no') + '" role="img" aria-label="' + (off ? '今天休息' : '還沒找到') + '"></span>'; }).join('');
    /* [S10] 結果頁「一塊一塊」：①身分卡（頭像＋名字＋稱號，在 #s-settle 的 .fin-h）②成績列＝左大環卡＋右兩張數字卡 ③收藏卡（圖示格＋還有幾個）④底部主按鈕 */
    const bnS = (ic, n, l) => '<section class="bn-c bn-st"><i>' + ic + '</i><b>' + n + '</b><em>' + l + '</em></section>';
    /* [P129] 結算頁合併成一頁並個人化：頭像（玩家色）＋名字＋稱號＋進度＋圖示牆＋專屬一句 */
    const fr = FR.filter((f, i) => S.friends[i]).length, nm = (typeof pnameNow === 'function' && pnameNow()) || '你', hx = (typeof CHEX === 'string' && CHEX) ? CHEX : '#EE8A97';
    const cnt = {}; S.planted.forEach(x => { cnt[x.name] = (cnt[x.name] || 0) + 1; }); const topP = Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0];
    const firstSpot = SPL.find(x => bk[x.id]);
    /* [S312] 聲音稱號系統：收集數量＋聲音偏好＋探索紀錄（隱藏聲音／走過的地點）；改稱號、說明、歸類改這裡 */
    const TTL = {
      '聲音收藏家': '你收集了好多不同的聲音，小鎮裡的聲音都快被你帶回家了！',
      '自然聲搜查員': '你特別留意大自然的聲響，總能發現藏在環境裡的小聲音。',
      '奇聲探險家': '你對沒聽過的聲音充滿好奇，總是想找找看還有什麼新發現。',
      '節奏小高手': '你對聲音的節奏特別敏銳，總能發現聲音裡藏著的規律。',
      '旋律捕手': '你喜歡有旋律的聲音，總能從不同聲響中找到好聽的節奏。',
      '聲音挖寶王': '你總能找到別人沒注意到的聲音，根本是小鎮裡的挖寶高手！',
      '到處聽聽': '你喜歡四處走走、聽聽看，從不錯過任何探索的機會。',
      '細節觀察員': '你總是願意停下腳步仔細聆聽，連微小的聲音也不放過。',
      '還沒找到聲音': '下次打開探測器找找看。',
      '找到一個聲音': '再多找幾個，就能拿到稱號。'
    };
    const GRP = { 旋律: ['s02', 's06', 's07', 's24'], 節奏: ['s03', 's04', 's05', 's21'], 特殊: ['s08', 's22', 's24'], 自然: ['s03', 's05', 's21', 's22', 's23', 's24'] };   /* 一個聲音可以同時屬於多類（依聲音點 id；新增聲音點要來這補） */
    const GLB = { 旋律: '旋律類', 節奏: '節奏類', 特殊: '特殊類', 自然: '自然類' };
    const foundSp = SPL.filter(x => bk[x.id]), hidN = foundSp.filter(x => x.cond).length, habN = new Set(foundSp.map(x => x.hab)).size;
    const gS = {}; Object.keys(GRP).forEach(g => { const m = foundSp.filter(x => GRP[g].indexOf(x.id) >= 0).length; gS[g] = { n: m, r: m / Math.max(1, GRP[g].filter(id => SPL.some(x => x.id === id)).length) }; });
    let topG = ''; ['旋律', '節奏', '特殊', '自然'].forEach(g => { if (gS[g].n >= 2 && (!topG || gS[g].r > gS[topG].r + 1e-6)) topG = g; });
    let chip = a ? '找到一個聲音' : '還沒找到聲音';   /* [S421] 不到 2 個聲音不給稱號，直接講結果 */
    if (a >= 2) {
      if (a >= Math.ceil((avail || SPL.length) * .75)) chip = '聲音收藏家';
      else if (hidN >= 2) chip = '聲音挖寶王';
      else if (aq >= .75 && S.planted.length >= 2) chip = '細節觀察員';
      else if (habN >= 5) chip = '到處聽聽';
      else if (topG) chip = { 旋律: '旋律捕手', 節奏: '節奏小高手', 特殊: '奇聲探險家', 自然: '自然聲搜查員' }[topG];
      else chip = '到處聽聽';
    }
    const mine = TTL[chip], favG = topG ? GLB[topG] : '';
    const av = $('#finAv'); if (av) { try { const src = $('#pvCv'); if (src && src.width === 320) {   /* [S418] 第一頁主角＝玩家自己的 Ping（全身，照透明範圍裁掉留白，腳才站得到地上） */
      const d = src.getContext('2d').getImageData(0, 0, 320, 320).data; let x0 = 320, y0 = 320, x1 = 0, y1 = 0;
      for (let y = 0; y < 320; y += 2) for (let x = 0; x < 320; x += 2) if (d[(y * 320 + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 - x0 > 40 && y1 - y0 > 40) { const c = document.createElement('canvas'); c.width = x1 - x0 + 2; c.height = y1 - y0 + 2; c.getContext('2d').drawImage(src, x0, y0, c.width, c.height, 0, 0, c.width, c.height); av.innerHTML = '<img alt="" src="' + c.toDataURL('image/png') + '">'; } } } catch (x) {} }
    /* [S421] 結果頁分兩頁：①稱號＋三個重點數字 ②聲音圖鑑＋再玩一次。一頁只講一件事；按「下一步」或等幾秒換頁 */
    $('#rvWho').textContent = (nm === '你' ? '你' : nm + ' ') + (a >= 2 ? '獲得稱號' : '這次的探索'); $('#finChip').innerHTML = Array.from(chip).map((c, i) => '<span aria-hidden="true" style="--i:' + i + '">' + escH(c) + '</span>').join(''); $('#finChip').setAttribute('aria-label', chip);
    $('#finDesc').innerHTML = (mine.match(/[^，。！？]+[，。！？]?/g) || [mine]).map((t, i) => '<span style="--i:' + i + '">' + escH(t) + '</span>').join('');
    const tot = avail || SPL.length;
    const rest = SPL.filter(x => !bk[x.id] && spotIsOff(x.id));   /* [S326] 今天天氣不合而休息的聲音，不算進「還有幾個」 */
    const list = SPL.filter(x => bk[x.id]).concat(SPL.filter(x => !bk[x.id] && !spotIsOff(x.id)));   /* [S418] 找到的排前面，沒找到的用虛線圓 */
    const cOf = x => GRP.旋律.includes(x.id) ? 0 : GRP.節奏.includes(x.id) ? 2 : 1;   /* [S420] 顏色＝分類：粉旋律、黃節奏、藍自然 */
    const bIc = x => '<i class="rv-dot c' + cOf(x) + '">' + bkSvg(x.k, 1, 32) + '</i>';
    /* [S420] 圖鑑分三組收好（其他沒歸到旋律／節奏的聲音點，一律放「自然」） */
    const SHORT = { s06: '低鳴', s02: '花朵', s07: '風聲', s24: '鯨歌', s03: '啵啵', s04: '滴答', s05: '氣泡', s21: '蟲鳴', s01: '鳥鳴', s08: '敲擊', s22: '小雞', s23: '沙沙' };   /* [S421] 圖鑑短名；沒列到的用原名 */
    let rvK = 0;
    const sets = [['旋律', 0], ['節奏', 2], ['自然', 1]].map(([nm, c]) => {
      const g = list.filter(x => cOf(x) === c).sort((p, q) => SPL.indexOf(p) - SPL.indexOf(q)); if (!g.length) return '';
      const got = g.filter(x => bk[x.id]).length;
      return '<section class="rv-set s' + c + (got === g.length ? ' full' : '') + '"><h3><b>' + nm + '</b><em>' + got + '／' + g.length + '</em></h3><div class="rv-sps">' +
        g.map(x => { if (!bk[x.id]) return '<div class="rv-no" role="img" aria-label="還沒找到"><i class="rv-dot q" aria-hidden="true">？</i><span aria-hidden="true">　</span></div>'; const k = rvK++; return '<button type="button" class="rv-ic" data-k="' + k + '" data-n="' + escH(x.name) + '" aria-label="' + escH(x.name) + '" style="--i:' + k + '">' + bIc(x) + '<span>' + escH(SHORT[x.id] || x.name) + '</span></button>'; }).join('') + '</div></section>';
    }).join('');
    $('#stTiles').innerHTML = '<p class="rv-head"><span>聲音圖鑑</span><em><b id="rvN">0</b>／' + tot + '</em></p><div class="rv-sets">' + sets + '</div>' +
      '<p class="rv-left" id="rvLeft">' + (tot - a > 0 ? '還有 ' + (tot - a) + ' 個躲在小鎮裡' : '全部找到了！') + '</p>' + (rest.length ? '<p class="rv-rest">今天在休息：' + rest.map(x => escH(x.name)).join('、') + '</p>' : '');
    $('#rvStats').innerHTML = [[a + '<small>／' + tot + '</small>', '找到聲音'], topG ? [topG, '最常收集'] : null, [S.planted.length + '<small> 朵</small>', '種下的花']].filter(Boolean).map(([v, l], i) => '<div style="--i:' + i + '"><dt>' + l + '</dt><dd>' + v + '</dd></div>').join('');   /* [S421] */
    $('#rvStats').hidden = a < 2;
    $('#stTiles').onclick = e => { const b = e.target.closest('.rv-ic'); if (!b) return; b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop'); rvNote(+b.dataset.k); const t = $('#rvLeft'); if (t) { t.textContent = b.dataset.n; t.classList.add('in'); } };
    NetLeave();   // 看結果時 Ping 先離場；再玩一次才重新加入
    const goSettle = () => {
      try { partySet(false); } catch (x) {} show('settle'); clearInterval(S.settleTimer); clearInterval(S.leaveTimer);   /* 合奏畫面等結束過場蓋滿才收掉，不閃一下操作畫面 */
     
      rvStart(a > 0 ? ['title', 'count'] : ['title'], !!lv, a >= tot && tot > 0);
    };
    if (lv) endVeil(goSettle, '先走一步', '小鎮已經幫你把聲音收好了。'); else endVeil(goSettle);
  }
  function showLeave() { openSettle(); }
  /* [S146] 玩家主動離開：圖鑑底部「離開小鎮」→ 確認 → 結果頁（先走一步版）；確認面板預設focus在「繼續玩」，避免誤觸 */
  function openLeaveAsk() {
    if (!S.started || S.ended) return; const n = SPLV().filter(x => bookGet()[x.id]).length;
    openSheet('<div class="sh-h"><span></span><div><h2>要離開小鎮了嗎？</h2></div>' + CLOSE + '</div><div class="xs"><p class="xs-t">' + (n ? '你找到 ' + n + ' 個聲音，會留在圖鑑裡。' : '你還沒找到聲音呢，小鎮還等著你一起探索。') + '</p><button class="btn btn-ink btn-block" type="button" id="lvStay" data-close>繼續玩</button><button class="btn btn-soft btn-block" type="button" id="lvGo">離開</button></div>');
    const go = $('#lvGo'); if (go) go.addEventListener('click', () => { try { ensureAudio(); sfx.tap(); } catch (e) {} closeSheet(); coolSet(); openSettle(true); }); const st = $('#lvStay'); if (st) try { st.focus(); } catch (e) {}
  }
  function SPLV() { return ((CODEX.cfg && CODEX.cfg.spots) || []); }
  if (DBG) window.__tiSettle = lv => { S.ended = false; openSettle(!!lv); };   /* [S145] 網址加 ?dbg=1，主控台輸入 __tiSettle() 就能直接看結果頁（預覽用） */
  const LEAVE_AUTO = CONFIG.leaveAutoSec;
  function NetLeave() { if (NET.on && NET.joined) { NET.joined = false; NET.left = true; netPost('/leave', { pid: NET.pid }); } }
  /* ═════════ [S7] 再玩一次：釋放 3D、回選 Ping 頁、重置所有狀態（改再玩一次行為改這裡）═════════ */
  function playAgain() { clearInterval(S.leaveTimer); { const lb = $('#lvAgain'); if (lb) lb.textContent = '再玩一次'; } if (NET.stale) { try { sessionStorage.setItem('tunein.again', S.tutDone ? '2' : '1'); } catch (x) {} location.reload(); return; }   /* [S311] 伺服器已換下一輪：重新整理後直接回「做自己的 Ping」那頁，不再回到最前面的開場頁 */ try { const fr0 = $('#uFrame'); if (fr0 && fr0.getAttribute('src')) { fr0.src = 'about:blank'; fr0.removeAttribute('src'); } } catch (x) {}   /* [S7] 離場時釋放 3D 小鎮（WebGL＋貼圖），回選 Ping 頁不再背著它；開始時 uLoad 會重新載入 */
    try { sndClearAll('again'); } catch (x) {} try { NetLeave(); NET.pid = ''; NET.joined = false; sessionStorage.removeItem('tunein.pid'); } catch (x) {}   /* [S72] 再玩一次＝先向後台報告離開、丟掉舊的玩家編號；按「開始」才重新報到、拿新編號 */
    const t = S.taught, p = S.players, td = S.tutDone; reset(); S.taught = t; S.players = p; S.tutDone = td || tutSeen(); S.round = 2; S.introDone = true; $('#ltg').innerHTML = ''; moveMe(ME0.x, ME0.y); newRoundReset(); show('join'); }

  /* ═════════ [P18] 練習（3 步）與聲音測試 ═════════ */
  const T = { step: 1, ok: false, cal: false };
  const seg = () => '<div class="seg2" id="srcSeg"><button type="button" data-src="demo" class="' + (A.mode === 'demo' ? 'on' : '') + '">示範聲音</button><button type="button" data-src="mic" class="' + (A.mode === 'mic' ? 'on' : '') + '">麥克風</button></div><p class="cap" id="srcMsg">' + (A.mode === 'mic' ? '麥克風已開' : '用按鈕播放，不用麥克風') + '</p>';
  async function chooseSrc(m, afterFn) {
    A.init(); const msg = $('#srcMsg');
    if (m === 'mic') { if (msg) msg.textContent = '正在請求麥克風…'; if (!(await A.useMic())) { A.useDemo(); if (msg) msg.textContent = '開不了麥克風，改用示範'; } else if (msg) msg.textContent = '麥克風已開，請先校準'; } else A.useDemo();
    A.calibrated = false; $$('#srcSeg button').forEach(b => b.classList.toggle('on', b.getAttribute('data-src') === A.mode)); $$('[data-pads]').forEach(e => { e.style.display = A.mode === 'demo' ? '' : 'none'; }); if (afterFn) afterFn();
  }
  function enterTeach() { ensureAudio(); T.step = 1; T.ok = false; show('teach'); renderTeach(); }
  function endTeach() { S.taught = true; startRound(); }
  function renderTeach() {
    const el = $('#s-teach'), st = T.step; let top = '', bot = '';
    const N_ST = 3, dots = '<div class="dots" aria-hidden="true">' + [1, 2, 3].map(k => '<i' + (k === st ? ' class="on"' : '') + '></i>').join('') + '</div>', skip = '<button class="btn-text" data-act="skip" type="button">跳過說明</button>';
    const head = '<p class="tstep">Blip 的說明 ' + st + '／' + N_ST + '</p>', nxt = l => '<button class="btn btn-ink btn-block" data-act="next" type="button">' + l + '</button>';
    const ping = (x, y, c) => '<use href="#i-sprite" x="' + (x - 34) + '" y="' + (y - 38) + '" width="68" height="56" style="color:' + c + '"/>';
    const ILL = [
      '<svg class="tillu" viewBox="20 8 280 168" aria-hidden="true"><ellipse cx="160" cy="138" rx="126" ry="14" fill="#B9CAE8" opacity=".55"/><g class="tfx t-walk"><g class="t-bob">' + ping(160, 112, '#F3AAB1') + '</g></g><g fill="#111111"><path class="t-arr" d="M222 150l14-8v16z"/></g><circle cx="46" cy="138" r="4" fill="#111111" opacity=".25"/><circle cx="270" cy="138" r="4" fill="#111111" opacity=".25"/></svg>',
      '<svg class="tillu" viewBox="20 8 280 168" aria-hidden="true"><ellipse cx="160" cy="146" rx="126" ry="12" fill="#B9CAE8" opacity=".55"/>' + ping(84, 112, '#F3AAB1') + '<g transform="translate(236 122)" stroke-linejoin="round"><path d="M-27.5 -34.4 L-28.7 -33.1 L-29.8 -31.1 L-30.8 -26.2 L-30.5 -21.5 L-28.4 -13.6 L-32.2 -9.1 L-35.2 -3.8 L-37.0 1.4 L-38.0 8.2 L-37.6 12.7 L-36.4 16.5 L-34.3 20.6 L-31.3 24.5 L-26.2 28.6 L-19.0 32.3 L-10.3 34.7 L-5.7 35.5 L-0.5 35.9 L7.9 35.5 L17.0 33.5 L24.3 30.3 L30.1 26.2 L33.6 22.4 L36.2 17.9 L37.4 13.9 L37.9 6.4 L37.1 0.6 L35.3 -4.7 L32.2 -10.2 L29.0 -14.1 L29.0 -15.0 L30.4 -19.1 L31.1 -23.1 L30.9 -27.9 L30.4 -29.7 L29.2 -31.8 L27.7 -33.2 L26.0 -34.0 L24.5 -34.3 L21.8 -34.1 L18.8 -33.1 L15.3 -31.1 L12.0 -28.4 L8.9 -25.1 L4.4 -25.5 L-0.9 -25.6 L-8.2 -24.9 L-11.0 -28.7 L-14.1 -31.9 L-18.4 -34.8 L-21.1 -35.8 L-23.5 -36.0 L-25.5 -35.6Z" fill="#000" stroke="#000" stroke-width=".8"/><path d="M6.3 -2.8 L5.5 -1.7 L5.7 0.2 L6.8 1.3 L7.9 1.3 L8.9 0.3 L8.9 -1.6 L7.7 -2.9ZM-0.4 -2.9 L-1.8 -2.4 L-2.6 -1.3 L-2.7 -0.4 L-2.3 0.5 L-1.1 1.2 L0.3 0.9 L1.3 -0.6 L0.9 -2.2ZM5.7 -8.6 L5.5 -7.2 L5.9 -6.1 L6.8 -5.2 L8.9 -4.5 L10.1 -4.5 L12.0 -5.1 L13.3 -6.2 L13.8 -7.5 L13.6 -8.6 L13.0 -9.5 L10.6 -10.6 L8.2 -10.5 L6.6 -9.7ZM-7.7 -8.7 L-7.8 -7.4 L-7.4 -6.5 L-6.3 -5.4 L-4.0 -4.6 L-2.2 -4.6 L-0.8 -5.0 L0.6 -6.1 L1.0 -7.0 L0.5 -9.0 L-0.3 -9.8 L-2.6 -10.7 L-5.6 -10.5 L-6.8 -9.8ZM22.5 -32.4 L19.5 -31.1 L17.2 -29.2 L14.3 -25.8 L12.7 -22.8 L20.5 -18.1 L20.8 -18.3 L21.0 -17.8 L25.6 -15.2 L26.1 -15.2 L26.2 -15.7 L25.7 -16.2 L26.2 -16.4 L28.2 -22.0 L28.6 -24.3 L28.5 -27.9 L27.8 -30.1 L26.2 -31.9 L24.5 -32.5ZM-22.2 -33.1 L-24.3 -33.0 L-26.2 -31.9 L-27.6 -30.1 L-28.4 -27.6 L-28.4 -25.3 L-27.6 -21.8 L-25.9 -18.0 L-24.0 -15.2 L-23.3 -15.3 L-10.9 -21.8 L-11.0 -22.8 L-11.8 -23.5 L-15.4 -28.7 L-18.5 -31.5 L-20.4 -32.6Z" fill="#F7F7F7" stroke="#F7F7F7" stroke-width=".5"/><path d="M22.1 -3.5 L19.8 -2.9 L17.5 -1.0 L16.1 1.6 L15.9 4.8 L17.0 7.9 L18.6 9.7 L20.9 11.0 L23.4 11.2 L25.9 10.4 L28.2 8.3 L29.4 5.5 L29.5 3.0 L28.6 0.1 L26.8 -2.0 L24.3 -3.3ZM-18.3 -4.4 L-20.7 -3.6 L-23.2 -1.4 L-24.4 0.8 L-24.9 4.4 L-24.2 7.2 L-22.4 9.7 L-19.5 11.3 L-17.1 11.4 L-15.4 10.9 L-13.9 10.0 L-12.0 7.9 L-11.0 5.7 L-10.7 2.1 L-11.7 -0.9 L-13.6 -3.1 L-15.8 -4.2Z" fill="#FF5A5A" stroke="#FF5A5A" stroke-width=".5"/><path d="M-8.1 8.0 L-6.9 8.6 L-4.5 9.0 L-0.1 8.6 L2.0 7.4 L2.2 6.7 L2.7 6.6 L3.5 5.4 L4.2 6.7 L5.3 7.7 L7.8 8.9 L11.9 9.0 L13.1 8.4 L14.2 8.3 L13.9 7.7 L11.5 6.5 L9.5 4.5 L6.9 3.0 L4.8 2.6 L3.5 3.4 L2.7 2.5 L1.9 2.2 L0.4 2.4 L-1.4 3.2Z" fill="#D2D2D2" stroke="#D2D2D2" stroke-width=".5"/></g><g class="tfx t-pop"><path d="M212 36h30a13 13 0 0 1 0 26h-17l-7 9 1-9h-7a13 13 0 0 1 0-26z" fill="#fff" stroke="#111111" stroke-width="2.5" stroke-linejoin="round"/><g fill="#111111"><circle class="tfx t-dot" cx="215" cy="49" r="3"/><circle class="tfx t-dot" cx="227" cy="49" r="3"/><circle class="tfx t-dot" cx="239" cy="49" r="3"/></g></g></svg>',
      '<svg class="tillu" viewBox="20 8 280 168" aria-hidden="true"><ellipse cx="160" cy="140" rx="126" ry="12" fill="#B9CAE8" opacity=".55"/><g transform="translate(160 78)"><circle class="tfx t-ring" r="26"/><circle class="tfx t-ring b" r="26"/><circle class="tfx t-ring c" r="26"/><g class="tfx t-bob"><g fill="#F3AAB1"><circle cx="0" cy="-24" r="14"/><circle cx="23" cy="-8" r="14"/><circle cx="14" cy="19" r="14"/><circle cx="-14" cy="19" r="14"/><circle cx="-23" cy="-8" r="14"/></g><circle r="12" fill="#F6CDC9"/></g></g><rect x="70" y="138" width="180" height="14" rx="7" fill="#fff" stroke="#111111" stroke-width="3"/><rect class="t-fill" x="73" y="141" width="174" height="8" rx="4" fill="#6FBF9F"/></svg>',
      '<svg class="tillu" viewBox="20 8 280 168" aria-hidden="true"><ellipse cx="160" cy="150" rx="126" ry="10" fill="#B9CAE8" opacity=".55"/><g transform-origin="center"><rect class="tfx t-key" x="58" y="82" width="56" height="62" rx="18" fill="#B9CAE8"/><rect class="tfx t-key k2" x="132" y="58" width="56" height="86" rx="18" fill="#B9CAE8"/><rect class="tfx t-key k3" x="206" y="30" width="56" height="114" rx="18" fill="#F3AAB1"/></g><g font-family="sans-serif" font-weight="900" font-size="18" fill="#111111" text-anchor="middle"><text x="86" y="170">低</text><text x="160" y="170">中</text><text x="234" y="170">高</text></g></svg>'
    ];
    const PG = [   // Blip 的開場說明（只講目標；操作步驟改成在小鎮畫面上隨時提示，見 coachTick）
      ['嗨，我是 Blip', '這個顏色很適合你的 Ping。小鎮太安靜了。'],
      ['我們一起讓它熱鬧起來', '打開下方的「探測器」找聲音。收到聲音後，按下「種花」。'],
      ['種在哪裡會有反應？', '打開地圖看看。']
    ];
    { const g = PG[st - 1]; top = '<div class="tpg tin">' + head + '<div class="tblipw">' + BLIP_FLAT('tblip') + '</div><div class="bub small l-house tbub"><b>Blip</b><p class="tq2">' + g[0] + '</p><p class="tl">' + (g[1].match(/[^。！？]+[。！？]/g) || [g[1]]).map(x => '<span>' + x + '</span>').join('') + '</p></div></div>'; bot = dots + (st === 3 ? '<button class="btn btn-ink btn-block" data-act="go" type="button">一起出發</button>' : nxt('繼續')) + (st === 3 ? '' : skip); }
    el.innerHTML = '<div class="jpage"><div class="join-top how-top">' + top + '</div><div class="join-bottom">' + bot + '</div></div>';
    $$('#s-teach [data-act]').forEach(b => b.addEventListener('click', () => { const a = b.getAttribute('data-act'); if (a === 'next') { T.step = Math.min(3, T.step + 1); T.ok = false; renderTeach(); } else endTeach(); }));
  }
  const SAMPLES = [{ k: 'knock', n: '滴答聲' }, { k: 'tune', n: '嗡嗡聲' }, { k: 'calm', n: '輕輕的水聲' }, { k: 'stack', n: '熱熱鬧鬧的人聲' }];
  async function teachMic() {
    if (L.busy || T.cal) return; const m = $('#tMsg');
    if (A.mode === 'mic') { A.useDemo(); A.calibrated = false; renderTeach(); return; }
    m.textContent = '正在請求麥克風…';
    if (!(await A.useMic())) { A.useDemo(); m.textContent = '沒有麥克風，用示範聲音'; return; }
    T.cal = true; $('#tPlay').disabled = true; m.textContent = '先安靜 3 秒，讓我聽聽這附近的聲音……';
    await calibrate(p => { const f = $('#tFill'); if (f) f.style.width = (p * 100) + '%'; }); T.cal = false; renderTeach();
  }
  async function teachGo() {
    if (L.busy || T.cal) return; const demo = A.mode === 'demo', sm = demo ? SAMPLES[(T.n = (T.n || 0) + 1) % SAMPLES.length] : null; A.init();
    $('#tRes').innerHTML = ''; $('#tPlay').disabled = true; $('#tMsg').textContent = '聽著……'; if (sm) play(sm.k);
    const res = await doCollect(false, p => { const f = $('#tFill'); if (f) f.style.width = (p * 100) + '%'; }); const m = $('#tMsg'); if (!m) return; $('#tFill').style.width = '0'; $('#tPlay').disabled = false;
    if (res.bad) { sfx.oops(); m.textContent = res.bad === 'loud' ? '附近的聲音有點多，等一下再試著收集。' : '好像沒有收到聲音，再按一次試試看。'; return; }
    sfx.got(); m.textContent = '收到！拖滑桿調清楚';
    const c = { name: '？？？', real: res.name, cen: res.cen, rhythm: res.rhythm, pitch: res.pitch, weight: res.weight, wide: res.wide, cls: 'flower', pending: true, clar: 0 };
    $('#tRes').innerHTML = '<div class="tresc"><b class="cn">？？？</b><p class="cap">調整聲音後才判定</p></div>'; await sleep(500);
    openTune(c, async () => { const mm = $('#tMsg'); if (!mm) return; mm.textContent = '判定中……'; await sleep(800); judge(c); sfx.got(); mm.textContent = demo ? '準備好了！再按一次就能播放。' : '判定好了！'; if (demo) $('#tPlay').innerHTML = '再播一個';
      $('#tRes').innerHTML = '<div class="tresc"><b class="cn">' + c.name + '</b><p class="cap">' + (sm ? '剛剛放的是：' + sm.n + '　・　' : '') + '清晰 ' + dots(c) + '</p><div class="tcells"><span><small>節奏</small><b>' + c.rhythm + '</b></span><span><small>高低</small><b>' + c.pitch + (c.wide ? '・有高有低' : '') + '</b></span><span><small>輕重</small><b>' + c.weight + '</b></span></div></div>';
      T.ok = true; const nb = $('#s-teach [data-act="next"]'); if (nb) nb.disabled = false; });
  }
  function renderMic() {
    $('#s-mic').innerHTML = '<div class="mic-head"><button class="icon-btn" id="mBack" type="button" aria-label="返回"><svg aria-hidden="true"><use href="#i-back"/></svg></button><h2>收音和聲音測試</h2></div>' +
      '<div class="card mic-card"><h3>選擇聲音來源</h3>' + seg() + '</div>' +
      '<div class="card mic-card"><h3>現在聽到的</h3><div class="mbar"><i class="mtl"></i></div><p class="mread mtx" role="status"></p><div style="display:flex;gap:8px;align-items:center"><span class="cap" id="baseMsg">' + (A.calibrated ? '底噪 ' + A.base.toFixed(4) + '　已校準' : '還沒校準') + '</span><button class="btn btn-soft" id="mCal" type="button" style="margin-left:auto">校準 3 秒</button></div></div>' +
      '<div class="card mic-card"><h3>放一段示範</h3><p class="cap">播放一段示範聲音，點一下聽聽看，數字就會跟著變化。</p>' + padsHTML() + '</div>' +
      '<div class="card mic-card"><h3>試收一次</h3><button class="btn btn-ink" id="mTest" type="button">試收 3 秒</button><div id="mOut"></div></div>';
    $('#mBack').addEventListener('click', () => show(S.micFrom === 'explore' ? 'explore' : 'join'));
    $$('#srcSeg button').forEach(b => b.addEventListener('click', () => chooseSrc(b.getAttribute('data-src'))));
    $('#mCal').addEventListener('click', async () => { $('#baseMsg').textContent = '校準中，請保持安靜…'; A.init(); await calibrate(); $('#baseMsg').textContent = '底噪 ' + A.base.toFixed(4) + '　已校準'; });
    $('#mTest').addEventListener('click', async () => { $('#mOut').innerHTML = '<p class="cap">在聽……請發出一個聲音</p>'; const r = await doCollect(false); const o = $('#mOut'); if (!o) return;
      if (r.bad) { o.innerHTML = '<p class="mread">' + (r.bad === 'loud' ? '聲音太多' : '沒聽到') + '　最大音量 ' + r.mx.toFixed(3) + '，' + r.db.toFixed(1) + ' dB</p>'; return; }
      o.innerHTML = '<p class="cn" style="font-size:24px;margin:8px 0">' + r.name + '</p><p class="cap">節奏：' + r.rhythm + '（' + r.onsets + ' 段，平均 ' + (r.burst | 0) + ' ms，有聲 ' + ((r.ratio * 100) | 0) + '%）<br>高低：' + r.pitch + '（' + (r.cen | 0) + ' Hz' + (r.wide ? '，有高有低' : '') + '，比值 ' + r.spread.toFixed(1) + '）<br>輕重：' + r.weight + '（' + r.db.toFixed(1) + ' dB）</p>'; });
  }
  function openMic(from) { S.micFrom = from; A.init(); show('mic'); renderMic(); }

  /* ═════════ [P19] 組裝 ═════════ */
  function joinPage(n) { $('#jp1').hidden = n !== 1; $('#jpH').hidden = n !== 3; $('#jp2').hidden = n !== 2; if (n === 2) { try { window.__pvWatch && window.__pvWatch(); } catch (x) {} } }
  /* ═════════ [P25] 新一輪重置 ═════════ 手機端：種子、3D 小鎮（對話、種下的花、其他玩家、事件）一起清掉，和伺服器／Unity 的重置同步 */
  function tutMark() { try { localStorage.setItem('tunein.tutdone', String(Date.now())); } catch (e) {} }
  function tutFirst() { try { return !localStorage.getItem('tunein.tutdone') && !tutSeen(); } catch (e) { return true; } }   /* [S113] 真的第一次進來（沒完成過教學）：不給「跳過」，一定要走完 */
  function tutSeen() { try { const q = new URLSearchParams(location.search).get('tut'); if (q === '1') return false; if (q === '0') return true; } catch (e) {} return false; }   /* [P134] 每次進場都有教學（可按「跳過教學」）；同一次連線內「再玩一次」不重教（S.tutDone 保留） */
  function newRoundReset() {
    /* [P129] 每輪開始＝全部清乾淨：圖鑑紀錄、合奏層、種花回饋、天氣聲音、提示、計時 */
    try { localStorage.removeItem('tunein.book'); localStorage.removeItem('tunein.gift'); localStorage.removeItem('tunein.log'); } catch (x) {}
    try { ENS.tier = 0; ENS.nextB = 0; ENS.nextQ = 0; PLF.done = true; clearTimeout(PLF.tm); if (PLF.el) PLF.el.hidden = true; } catch (x) {}
    try { closeSheet(); clearInterval(S.settleTimer); clearInterval(S.leaveTimer); } catch (x) {}
    try { document.querySelectorAll('.toast').forEach(e => { e.hidden = true; }); } catch (x) {}   /* [S300] 原本 remove() 會把唯一的 #toast 整個刪掉 → 新一輪開始後所有提示條都報錯、再也不會出現；改成只隱藏 */
    try { localStorage.removeItem('tunein.seeds'); } catch (x) {}
    try { TNC.cool = {}; TNC.near = null; TNC.fail = {}; tnClose(); } catch (x) {}   /* [S338] 上一輪收過的聲音，下一輪要能再收（原本還鎖 3 分鐘） */
    try { localStorage.removeItem('tunein.sess'); } catch (x) {}
    try { const fr = $('#uFrame'); if (fr && fr.contentWindow) fr.contentWindow.postMessage({ tunein: 'reset' }, '*'); } catch (x) {}
    try { TUTO.go = 0; TUTO.ack = 0; } catch (x) {}
    try { const b = $('#t3talk'); if (b) b.hidden = true; } catch (x) {}
    /* [S54] 再玩一次：上一輪的合奏／計時／過場全部收乾淨；輪詢先靜音 3 秒，避免舊的花園資料又把合奏層叫回來 */
    try { clearTimeout(S.endTm); S.ending = false; const e = $('#endBeat'); if (e) e.remove(); } catch (x) {}
    try { sndClearAll('round'); } catch (x) {}
    try { ENS.tier = 0; ENS.nextB = 0; ENS.nextQ = 0; ENS.on = false; ENS.act = null; ENS.sig = ''; if (ENS.out && AC) { ENS.out.gain.cancelScheduledValues(AC.currentTime); ENS.out.gain.setValueAtTime(0.0001, AC.currentTime); setTimeout(() => { try { ENS.out.gain.setTargetAtTime(.38 * (1 - .95 * ((typeof PFX !== 'undefined' && PFX.v) || 0)), AC.currentTime, .4); } catch (x2) {} }, 1200); } } catch (x) {}
    try { window.__env = null; window.__envRaw = null; window.__fin = false; NET.gQuiet = Date.now() + 3000; } catch (x) {}
  }
  /* [S77z7] 途中加入：這一輪剩不到 90 秒或已在結局 → 先顯示等待卡，等下一輪開始才真的進場（教學時間不白費、也不拖長前面玩家的結局） */
  async function gateJoin() {
    const get = async () => { const c = new AbortController(), t = setTimeout(() => c.abort(), 2500); try { const r = await fetch(NET.api + '/state', { cache: 'no-store', signal: c.signal }); return r.ok ? await r.json() : null; } catch (e) { return null; } finally { clearTimeout(t); } };
    const full = x => !!(x && x.active && ((x.left || 0) < 90000 || x.finale || x.closing));
    let s = await get(); if (!full(s)) return;
    let el = document.getElementById('joinWait');
    if (!el) {
      el = document.createElement('div'); el.id = 'joinWait'; el.className = 'jwait'; el.setAttribute('role', 'status');
      el.innerHTML = '<div class="jw-card"><div class="jw-blip" aria-hidden="true"><img class="jw-ear l" src="/tunein/blip_earL.png?v=1" alt=""><img class="jw-ear r" src="/tunein/blip_earR.png?v=1" alt=""><img class="jw-body" src="/tunein/blip_body.png?v=1" alt=""></div><h2 class="jw-t">等待中<span class="jw-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></h2><p class="jw-p">這輪快結束，下輪一起加入</p></div>';
      document.body.appendChild(el);
    }
    el.hidden = false;
    for (let i = 0; i < 150 && full(s); i++) { await new Promise(r => setTimeout(r, 2000)); s = await get(); }   // 最多等 5 分鐘
    el.hidden = true;
  }
  /* [S148] 主動離開後的短暫冷卻（展覽現場避免反覆進出佔位）：本機記時間，開始／跳過鈕變淡，上方小提示倒數；時間到自動解除 */
  const COOL_SEC = 45;
  function coolLeft() { try { return Math.max(0, Math.ceil((+localStorage.getItem('tunein.cool') - Date.now()) / 1000)); } catch (e) { return 0; } }
  function coolSet() { try { localStorage.setItem('tunein.cool', String(Date.now() + COOL_SEC * 1000)); } catch (e) {} }
  function coolUi() {
    clearTimeout(coolUi.tm); const left = coolLeft(), sec = $('#s-join'); if (!sec) return; let n = $('#coolNote');
    if (!n) { n = document.createElement('p'); n.id = 'coolNote'; n.className = 'cool-note'; n.setAttribute('role', 'status'); n.hidden = true; sec.insertBefore(n, sec.firstChild); }
    ['btnJoin', 'btnSkip'].forEach(id => { const b = document.getElementById(id); if (b) { b.classList.toggle('cool', left > 0); if (left > 0) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); } });
    if (left <= 0) { n.hidden = true; return; }
    n.hidden = false; n.textContent = '休息一下，再 ' + left + ' 秒就能進小鎮'; coolUi.tm = setTimeout(coolUi, 1000);
  }
  function startRound() {
    if (coolLeft() > 0) { toast('休息一下，再 ' + coolLeft() + ' 秒就能進小鎮', 'warn', 2400); coolUi(); return; }
    /* [S155] 途中隨時可以加入：不再顯示「等待中」關卡（一輪改成找齊聲音點才結束，不是倒數；gateJoin 保留但不再呼叫） */
    NET.restored = false; ensureAudio(); A.init(); const t = S.taught, p = S.players, td = S.tutDone; reset(); S.taught = t; S.players = p; S.tutDone = td || tutSeen(); S.started = true; S.roundEnd = Date.now() + ROUND_MS; S.view = 'map'; $('#ltg').innerHTML = ''; moveMe(ME0.x, ME0.y); emInit(); newRoundReset(); netJoin(); syncRound();
    if (!$('#quiet')) $('#guide').insertAdjacentHTML('afterend', '<div class="card" id="quiet" hidden>小葵 Ping 正在收聲音，輕一點。</div>');
    show('explore'); tickRound();
  }
  function setMyColor(col) { ME = col; const mu = document.querySelector('#me use'); if (mu) mu.style.color = 'var(--h-' + col + ')'; const su = document.querySelector('.scene .fl use'); if (su) su.style.color = 'var(--h-' + col + ')'; document.documentElement.style.setProperty('--me', 'var(--h-' + col + ')'); }

  /* ═════════ [P20] 連到小鎮伺服器：玩家加入時 Unity 出現 Ping、位置即時同步、發聲點由伺服器排程 ═════════ */
  let uMode = 0;   // 0 關閉　1 Unity 全螢幕（Unity 管我的 Ping）　2 小窗
  window.__netApi = () => NET.api;   // 串流頁（iframe）用：問伺服器這位玩家的 Ping 生出來了沒
  /* 融合：收聲音流程 = listen.html（內嵌），共用同一個玩家與伺服器居民資料 */
  function closeCollect() { try { trayRender(); } catch (e) {} }   /* [S89] 舊的 listen.html 全螢幕收聲音（居民想聽的聲音）已刪除：和站內收聲音／調整聲音重複，而且還是被移除的居民任務流程 */
  /* ---- 種子選擇列：在 Unity 畫面上選種子 → 種在 Ping 站的地方（或給想聽的居民） ---- */
  var SKEY = ['bird', 'chime', 'clock', 'chick', 'rain', 'drop', 'frog', 'cricket', 'fire', 'owl', 'sea', 'wind', 'bell', 'down1', 'down2', 'down3', 'odd1', 'odd2', 'down4', 'down5', 'odd3', 'odd4', 'odd5'];
  /* [S49] 種下去的花要播「種的那個聲音」：tr 送網頁／Unity 都認得的關鍵字（以前送顯示名稱，7 種對不上關鍵字＝種下去沒聲音），顯示名稱改放 sn */
  var STOK = { bird: '鳥叫', chime: '風鈴', clock: '時鐘', chick: '小雞', rain: '雨', drop: '水滴', frog: '青蛙', cricket: '蟲鳴', fire: '螞蟻敲擊', owl: '貓頭鷹', sea: '海浪', wind: '風', bell: '鐘聲', down1: '降頻啾聲', down2: '低低震動', down3: '拉長和音', down4: '遠方鯨歌', down5: '放慢雨滴', odd1: '咕嚕嚕', odd2: '沙沙聲', odd3: '冒泡泡', odd4: '玻璃呼吸', odd5: '爬樓梯' };
  var SNAME = { bird: '樹上的鳥鳴', chime: '花朵的共鳴聲', clock: '蘑菇的滴答聲', chick: '蛋殼裡的小雞聲', rain: '雨', drop: '小草的啵啵聲', frog: '水草的氣泡聲', cricket: '草叢的蟲鳴', fire: '地底的敲擊聲', owl: '大樹的低鳴', sea: '海浪', wind: '樹葉的沙沙聲', bell: '風的旋律', down1: '降頻啾聲', down2: '低低震動', down3: '拉長和音', odd1: '咕嚕嚕', odd2: '沙沙聲', down4: '遠方的鯨魚歌聲', down5: '放慢雨滴', odd3: '冒泡泡', odd4: '玻璃呼吸', odd5: '爬樓梯' };
  const TR = { sel: -1, h: '', open: false };
  const ENVH = { k: '', ok: 1, text: '', site: '', t: 0 }, RXN = { text: '', ok: 1, t: 0 };   /* [S87] 小鎮回報：選了種子的預告、種下後的反應 */
  function seedsGet() { try { return JSON.parse(localStorage.getItem('tunein.seeds') || '[]'); } catch (e) { return []; } }
  function seedsSet(a) { try { localStorage.setItem('tunein.seeds', JSON.stringify(a)); } catch (e) {} }
  /* [S366] 每顆種子標明要種在哪（和 town3d 的 rxCat 同一套分類） */
  const SITEK = {}; [['山邊', 'owl wind bell down2 down3 odd2 odd4'], ['河邊', 'drop frog sea odd1 down4 down5 odd3'], ['小雞旁', 'chime chick cricket down1'], ['蘑菇旁', 'clock fire odd5'], ['小鳥旁', 'bird']].forEach(a => a[1].split(' ').forEach(k => SITEK[k] = a[0]));
  function seedDot(k) { return '<i class="sdx-dot" style="background:hsl(' + (SKEY.indexOf(k) * 47 % 360) + ' 75% 78%)"></i>'; }
  function trayRender() {
    let el = $('#seedTray');
    if (!el) { el = document.createElement('div'); el.id = 'seedTray'; el.hidden = true; const db = $('#dockbar'); (db || document.body).appendChild(el); el.addEventListener('click', trayClick); }
    const sd = seedsGet(), on = U.m === 1 && S.started && $('#lsOv') && $('#lsOv').hidden;
    if (!on) { el.hidden = true; return; }
    if (TR.sel >= sd.length) TR.sel = -1;
    if (!sd.length) TR.open = false;
    el.classList.toggle('open', !!TR.open);
    if (!TR.open) { const h0 = '<button type="button" class="sdx-go big' + (sd.length ? '' : ' empty') + '" data-open="1" aria-label="種花，口袋裡有 ' + sd.length + ' 個聲音"><span class="dl-t"><svg class="dl-i" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="12" cy="5.8" r="3"/><circle cx="18" cy="10.3" r="3"/><circle cx="15.7" cy="17.3" r="3"/><circle cx="8.3" cy="17.3" r="3"/><circle cx="6" cy="10.3" r="3"/></g><circle cx="12" cy="12" r="2.4" fill="#FFF8EC"/></svg>種花</span>' + (sd.length ? '<b class="dl-n" aria-hidden="true">' + sd.length + '</b>' : '') + '</button>'; if (TR.h !== h0) { TR.h = h0; el.innerHTML = h0; } el.hidden = false; return; }
    const k0 = TR.sel >= 0 && sd[TR.sel] ? sd[TR.sel].k : '', rb = (S.rs || []).filter(r => k0 && r.met && !r.done && (r.want || []).includes(k0) && !(r.got || []).includes(k0)).map(r => '<button type="button" class="sdx-go res" data-at="resident" data-res="' + r.id + '">給' + r.name + '</button>').join('');
    const plFull = (S.planted || []).length >= PLANT_CAP, eh = plFull ? '<p class="sdx-env no" role="status">這一輪已經種滿 ' + PLANT_CAP + ' 朵了</p>' : (TR.sel >= 0 && ENVH.k === k0 && Date.now() - ENVH.t < 9000) ? '<p class="sdx-env ' + (ENVH.ok ? 'ok' : 'no') + '" role="status">' + ENVH.text + '</p>' : '', h = '<div class="sdx-hd"><b>種在小鎮</b><span>' + (TR.sel >= 0 ? '' : '選一顆聲音') + '</span></div>' + eh + '<div class="sdx-seeds">' + sd.map((s, i) => '<button type="button" class="sdx-seed" data-i="' + i + '" aria-pressed="' + (TR.sel === i) + '">' + seedDot(s.k) + SNAME[s.k] + '</button>').join('') + '</div><div class="sdx-acts"><button type="button" class="sdx-go main' + (TR.sel >= 0 && ENVH.k === k0 && ENVH.site && !ENVH.ok ? ' far' : '') + '" data-at="' + (TR.sel >= 0 && ENVH.k === k0 && ENVH.site && !ENVH.ok ? 'guide' : 'ground') + '"' + (TR.sel >= 0 && !plFull && !(ENVH.g === 0 && ENVH.k === k0 && Date.now() - ENVH.t < 9000) ? '' : ' disabled') + '>' + (TR.sel >= 0 && ENVH.k === k0 && ENVH.site && !ENVH.ok ? (tutActive() ? '去' + ENVH.site + '種' : '看地圖') : '種在這裡') + '</button>' + rb + '<button type="button" class="sdx-go ghost" data-open="1">收起</button></div>';
    if (TR.h !== h) { TR.h = h; el.innerHTML = h; }
    el.hidden = false;
  }
  /* [P125] 種花回饋卡：種下去後出現「合奏＋1」——哪一層加進來、現在幾層（小鎮合奏層＝伺服器 garden.kinds） */
  const LAYN = ['樹的低音', '土的木魚', '草的波波', '蘑菇電報', '花瓣顫音', '野草泡泡', '雲的八音盒', '蟋蟀', '小雞', '風', '鯨歌', '露珠'], PLF = { t: 0, name: '', k: '', before: 0, done: true, el: null, tm: 0 };
  function plantFxStart(name, k) { PLF.t = Date.now(); PLF.name = name || '聲音'; PLF.k = k || ''; PLF.before = ENS.tier; PLF.done = false; PLF.sp = ((CODEX.cfg && CODEX.cfg.spots) || []).find(x => x.k === k) || null; clearTimeout(PLF.tm); PLF.tm = setTimeout(() => plantFxShow(), 5000); }
  function plantFxShow() {
    if (PLF.done) return; PLF.done = true; clearTimeout(PLF.tm); const now = ENS.tier, up = now > PLF.before;
    if (!PLF.el) { PLF.el = document.createElement('div'); PLF.el.className = 'sdx-pf'; PLF.el.setAttribute('role', 'status'); document.body.appendChild(PLF.el); }
    let dots = ''; for (let i = 0; i < 12; i++) dots += '<i class="' + (i < PLF.before ? 'on' : i < now ? 'on new' : '') + '"></i>';
    const sp0 = PLF.sp, nl = sp0 && (sp0.bub || sp0.egg) ? '<p class="pf-n"><b>' + (sp0.npc || 'Blip') + '</b>：「' + (() => { let t = String(sp0.bub || sp0.egg).split(/[。！？]/)[0]; if (t.length > 16) t = t.split(/[，、：]/)[0]; return t.slice(0, 18); })() + '」</p>' : '';   /* [S77z19] 種下後，對應的 NPC／Blip 隔空回你一句（不用跑去找他們） */
    PLF.el.innerHTML = '<div class="pf-h"><i>' + (BKI[PLF.k] ? bkSvg(PLF.k, 1, 22) : IC_PLANT) + '</i><b>種下「' + PLF.name + '」</b>' + (up ? '<em>合奏 +1</em>' : '<span>小鎮已有這個聲音</span>') + '</div>';   /* [S89e] 一行就好：拿掉 12 個圓點、NPC 回話、小鎮反應長句（資訊太多、蓋住畫面） */
    const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null; if (r && r.width > 40) { PLF.el.style.left = (r.left + r.width / 2) + 'px'; { const dp = $('#dpad'), dq = dp && dp.getBoundingClientRect(), dk = $('#dockbar'), dkT = dk && dk.getBoundingClientRect().height ? dk.getBoundingClientRect().top : innerHeight, y0 = dq && dq.height > 20 ? dq.bottom + 6 : r.bottom + 8; const g = $('#guide'), gq = g && !g.hidden ? g.getBoundingClientRect() : null; PLF.el.style.top = 'auto'; PLF.el.style.bottom = Math.round(Math.max(8, innerHeight - (gq && gq.height > 2 ? (gq.top + gq.bottom) / 2 + 20 : dkT - 8))) + 'px'; } }   /* [S89e] 細條放畫面最上方（天空區），不蓋 Ping 與方向鍵 */   /* [S64] 放在 3D 畫面「下面」：小鳥／星星等事件在畫面裡演，不被種下卡遮住 */
    PLF.el.classList.remove('in', 'out'); void PLF.el.offsetWidth; PLF.el.classList.add('in'); PLF.el.hidden = false;
    try { up ? sfx.wake() : sfx.tap(); } catch (x) {} try { burst(innerWidth / 2, innerHeight * .35, up ? 30 : 10, 120); } catch (x) {}
    setTimeout(() => { if (PLF.el && Date.now() - PLF.t > 2000) { PLF.el.classList.add('out'); setTimeout(() => { if (PLF.el && PLF.el.classList.contains('out')) PLF.el.hidden = true; }, 260); } }, 2300);   /* [S89c] 先淡出再收（停留約 2.3 秒） */
  }
  window.addEventListener('message', e => { const d = e.data; if (!d) return; if (d.tunein === 'envhint') { ENVH.k = d.k; ENVH.ok = d.ok; ENVH.g = d.g === 0 ? 0 : 1; ENVH.text = String(d.text || ''); ENVH.site = String(d.site || ''); ENVH.t = Date.now(); try { trayRender(); } catch (x) {} } else if (d.tunein === 'react') { RXN.text = String(d.text || ''); RXN.ok = d.ok; RXN.t = Date.now(); try { evBanner(d); } catch (x) {} } });
  const PLANT_CAP = 16;   /* [S314] 每人一輪最多種幾朵（要和 tunein-server.js /plant 的上限一樣） */
  async function trayClick(e) {
    const sb = e.target.closest('.sdx-seed'), gb = e.target.closest('.sdx-go'); const sd = seedsGet();
    if (gb && gb.hasAttribute('data-open')) { if (!sd.length) { toast('口袋空的，先去找聲音'); return; } TR.open = !TR.open; TR.sel = TR.open ? 0 : -1; trayRender(); return; }
    if (sb) { const i = +sb.getAttribute('data-i'); TR.sel = i; trayRender(); return; }
    if (!gb || TR.sel < 0 || !sd[TR.sel] || gb.disabled) return;
    if (ENVH.g === 0 && ENVH.k === (sd[TR.sel] && sd[TR.sel].k) && Date.now() - ENVH.t < 9000 && gb.getAttribute('data-at') !== 'resident') { toast('這裡不是草地，走到草地上再種', 'info', 2200); return; }   /* [S80g] 花只能種在草地 */
    if ((S.planted || []).length >= PLANT_CAP && gb.getAttribute('data-at') !== 'resident') { toast('這一輪種滿 ' + PLANT_CAP + ' 朵了', 'info', 2600); return; }
    if (tutActive() && gb.getAttribute('data-at') !== 'resident' && (TUTO.birdFar || gb.getAttribute('data-at') === 'guide')) { TR.open = false; TR.sel = -1; trayRender(); toast('跟著箭頭走到小鳥旁', 'info', 2600); return; }   /* [S367] 教學中不開地圖，跟箭頭走 */
    if (gb.getAttribute('data-at') === 'guide') { try { mapOpen(); toast('走到地圖上的標記再種。', 'info', 3000); } catch (x) {} return; }   /* [S97] 還沒到指定地點：不種，改叫 Blip 帶路 */
    const s = sd[TR.sel], n = Math.max(0, SKEY.indexOf(s.k)); if (TR.busy) return; TR.busy = true; gb.disabled = true; const gt = gb.textContent; gb.textContent = '種下中…';
    const j = await netPost('/plant', { pid: NET.pid, rh: n % 3, pt: ((n / 3) | 0) % 3, wt: ((n / 9) | 0) % 3, q: .8, tr: STOK[s.k] || SNAME[s.k] || '', sn: SNAME[s.k] || '', sk: s.k, fine: s.l === 'f' ? 1 : 0, at: gb.getAttribute('data-at'), res: gb.getAttribute('data-res') || '' }, 8000);   /* [S314] 種花等久一點（8 秒）：人多時伺服器忙，4 秒就放棄會變成「沒種成功」 */
    if (j && j.ok) { try { S.planted.push({ id: 'sd' + Date.now(), name: SNAME[s.k] || '', k: s.k, q: .8, cls: 'flower', at: gb.getAttribute('data-at') || 'ground', res: gb.getAttribute('data-res') || '' }); ctxSend(); } catch (x) {}   /* [S61] 用種子盤種的花也要算進「種下」（結算頁以前永遠是 0） */
      sd.splice(TR.sel, 1); seedsSet(sd); TR.sel = -1; if (!sd.length) TR.open = false; plantFxStart(SNAME[s.k] || '', s.k); try { navigator.vibrate && navigator.vibrate([30, 30, 60]); } catch (x) {} } else { toast(j && j.full ? '這一輪種滿 ' + PLANT_CAP + ' 朵了' : j && j.over ? '這一輪結束了' : j && j.error ? '連線斷了，重新整理頁面再回來' : '連線不穩，再按一次種下', 'warn', 3200); gb.disabled = false; gb.textContent = gt; }   /* [S314] 失敗原因分開講：種滿／回合結束／斷線／網路慢（原本一律「沒種成功」） */
    TR.busy = false; TR.h = '';
    trayRender();
  }
  setInterval(() => { try { trayRender(); } catch (e) {} }, 1500);
  let CTXK = '';
  function ctxSend() { try { const o = { tunein: 'ctx', seeds: seedsGet().length, pl: (S.planted || []).length, tut: S.tutDone ? 0 : 1, ow: (!S.tutDone && !S.tutHi) ? 1 : 0, sel: (TR.open && TR.sel >= 0 && seedsGet()[TR.sel]) ? seedsGet()[TR.sel].k : '', gt: (() => { try { const bk = bookGet(); return ((CODEX.cfg && CODEX.cfg.spots) || []).filter(x => bk[x.id]).map(x => [x.name || '', x.bub || '', x.egg || '']).slice(0, 16); } catch (e) { return []; } })() }, k = JSON.stringify(o);   /* [S80a] gt＝已收集（調清楚）的聲音：名字／小反應／小知識，給 Blip 與實驗一號聊天用 */ if (k !== CTXK) { CTXK = k; toTown(o); } } catch (e) {} }
  setInterval(ctxSend, 1200);   /* [S15] 把「口袋有幾顆種子、種過幾朵」告訴小鎮，居民才知道要提示什麼 */
  /* [P93] 個人收集進度小圓點：4～5 顆（大螢幕仍是 8 種合奏）。已收集＝不同聲音種類數；固定位置不推擠版面；小鳥事件／非探索畫面隱藏；新回合 reset() 清空 S.cards 自然歸零 */
  /* [S1] 個人目標 4 顆（決定 3A）。已收集種類改成累計（種下去口袋變少也不退），換輪／reset 清空 */
  const CD = { n: 4, last: 0, h: '', full: 0, sent: -1 };
  function cdKinds() { const m = S.got || (S.got = {}); (S.cards || []).forEach(c => { const k = c && (c.bid || c.real || c.name); if (k && c.clar !== 0) m[k] = 1; }); return Object.keys(m).length; }
  function cdRender() {
    let el = document.getElementById('cdots');
    if (!el) { el = document.createElement('div'); el.id = 'cdots'; el.setAttribute('role', 'img'); document.body.appendChild(el); }
    const show = S.screen === 'explore' && S.started && !S.ended && !document.body.classList.contains('tut') && !(typeof bdOn !== 'undefined' && bdOn) && !(typeof CINE !== 'undefined' && CINE.on);
    el.hidden = !show; if (!show) return;
    const n = Math.min(CD.n, cdKinds()), hx = (typeof CHEX === 'string' && CHEX) ? CHEX : '#EE8A97';
    let h = '';
    for (let i = 0; i < CD.n; i++) h += '<i class="' + (i < n ? 'on' : '') + '"' + (i < n ? ' style="background:' + hx + '"' : '') + '></i>';
    if (h !== CD.h) { CD.h = h; el.innerHTML = h; el.setAttribute('aria-label', '收集進度 ' + n + '／' + CD.n); if (n > CD.last) { const on = el.querySelector('i:nth-child(' + n + ')'); if (on) { on.classList.add('pop'); } } CD.last = n; }
    if (n !== CD.sent && typeof NET !== 'undefined' && NET.joined) { CD.sent = n; try { netPost('/dots', { pid: NET.pid, n: n }); } catch (e) {} }
    if (n === 0) CD.full = 0;
    if (n >= CD.n && !CD.full) { CD.full = 1; el.classList.add('full'); setTimeout(() => el.classList.remove('full'), 2400); try { toast('收集夠了！看看大螢幕', 'ok', 2400); } catch (e) {} try { sfx.got && sfx.got(); } catch (e) {} }
  }
  /* [P94] 小鎮畫面上的浮層統一排版：上排＝名字／進度點／倒數；第二排＝單一提示（方向或說話，互斥）；右側＝聽法直排；下方＝說話鈕（方向鍵上方） */
  const RUN_ICO = '<svg class="rw" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="5.5" r="3"/><path d="M15 10v9M15 12l-5 5M15 12l5 5M15 19l-4 9M15 19l4 9"/></svg><svg class="rr" viewBox="0 0 30 30" aria-hidden="true"><circle cx="18" cy="6" r="3"/><path d="M16.5 11l-3 8M16 12.5l5 2.5 3-3M15.5 13l-5 1-2 4M13.5 19l5 3-1 6M13.5 19l-4 5-5 0M3 9h5M1 14h4M4 19h3"/></svg>';   /* [P111] 跑鍵圖像化：走＝直立小人，跑＝前傾小人＋速度線 */
  function runBtn() {   /* [P98] 奔跑鍵：點一下切換 走／跑（跑＝1.7 倍速），放在左側轉身鍵上方 */
    let b = document.getElementById('runBtn');
    if (!b) { b = document.createElement('button'); b.id = 'runBtn'; b.type = 'button'; b.className = 'runb'; b.innerHTML = RUN_ICO; b.setAttribute('aria-label', '奔跑開關'); b.setAttribute('aria-pressed', 'false'); b.hidden = true; document.body.appendChild(b);
      b.addEventListener('pointerdown', e => { e.preventDefault(); CTL.run = !CTL.run; b.classList.toggle('on', CTL.run); b.setAttribute('aria-pressed', CTL.run ? 'true' : 'false'); ctlCalc(); if (uMode === 1 || T3) ctlSend(); try { sfx.tap(); } catch (x) {} }); }
    return b;
  }
  function placeHud() {
    const f = $('#uFrame'); { const rb0 = document.getElementById('runBtn'); if (rb0 && (!f || f.hidden || !document.body.classList.contains('ufull') || S.screen !== 'explore')) { rb0.hidden = true; if (CTL.run) { CTL.run = false; rb0.classList.remove('on'); rb0.setAttribute('aria-pressed', 'false'); } } }
    if (!f || f.hidden || !document.body.classList.contains('ufull')) return; const r = f.getBoundingClientRect(); if (r.width < 40) return;
    const dots = document.getElementById('cdots'); if (dots && !dots.hidden) { const dw = dots.offsetWidth || 120, dh = dots.offsetHeight || 20, chE = document.getElementById('chip'), chH = chE && chE.offsetHeight ? chE.offsetHeight : 34; dots.style.transform = 'none'; dots.style.left = Math.round(r.left + (r.width - dw) / 2) + 'px'; dots.style.top = Math.round(r.top + 8 + (chH - dh) / 2) + 'px'; dots.style.right = 'auto'; }
    { const IN = 12, T0 = r.top + 8, mn = document.getElementById('myName'), ch = document.getElementById('chip');   /* [P131] 畫面上緣同一列：名字（左）／進度點（中）／倒數（右），左右邊距統一 12px */
      if (mn && !mn.hidden) { mn.style.position = 'fixed'; mn.style.left = (r.left + IN) + 'px'; mn.style.top = T0 + 'px'; mn.style.right = 'auto'; mn.style.margin = '0'; mn.style.zIndex = 6; }
      if (ch) { ch.style.top = T0 + 'px'; ch.style.right = (innerWidth - r.right + IN) + 'px'; ch.style.left = 'auto'; } }
    { const rb = runBtn(), on = U.m === 1 && S.started && !S.ended && S.screen === 'explore' && !CINE.on && (typeof runOpen !== 'function' || runOpen()); if (rb.hidden === on) rb.hidden = !on; const dpr = $('#dpad'), pm = matchMedia('(orientation:portrait) and (max-width:600px)').matches;
      if (pm && dpr) { if (rb.parentNode !== dpr) { const gs = dpr.querySelectorAll('.dgrp'); if (gs.length >= 2) dpr.insertBefore(rb, gs[1]); else dpr.appendChild(rb); rb.style.left = ''; rb.style.top = ''; } }   /* [S80b] 直拿：奔跑鍵直接放進方向鍵列的兩組按鍵中間，靠版面置中，不再用 JS 量位置（網址列收合／畫面變動時會跑位） */
      else { if (rb.parentNode !== document.body) document.body.appendChild(rb); rb.style.left = (r.left + 12) + 'px'; rb.style.top = (r.bottom - 150) + 'px'; } } /* [S19] 直拿：走路鈕併入方向鍵列中間，小鎮畫面上不再有按鈕 */
    const br = document.getElementById('bandRow'); if (br) { br.style.left = 'auto'; br.style.right = Math.max(6, innerWidth - r.right + 10) + 'px'; br.style.top = (r.top + r.height * .34) + 'px'; }
    document.body.classList.toggle('talkon', !!($('#t3talk') && !$('#t3talk').hidden));
    try { placeTalk(); } catch (e) {}
    { if (matchMedia('(orientation:portrait) and (max-width:600px)').matches) { const rs = document.documentElement.style; rs.setProperty('--tkR', Math.round(innerWidth - r.right + 12) + 'px'); rs.setProperty('--tkT', Math.round(r.top + 8 + 36 + 8) + 'px'); } }   /* [S24] 位置存成 CSS 變數：任務列重畫時圖鑑鈕不會先跳回預設位置再跳回來 */   /* [S22] 圖鑑／好友鈕：右緣與倒數膠囊對齊（12px 內縮），在其正下方 8px */
    { const uq = $('#uq'), fc = $('#flwCard'); if (matchMedia('(orientation:portrait) and (max-width:600px)').matches) { const fo = !!(fc && !fc.hidden); if (fo) { try { fcPlace(); } catch (e) {} } if (uq) { uq.style.visibility = fo ? 'hidden' : ''; } } }   /* [S287] 附近玩家小卡的位置只由 placeUq 決定（原本這裡也算一次，兩個公式差約 8px，輪流蓋掉＝一直上下跳） */   /* [S20] 一次只出一個提示：好友卡出現時收起「說話」鈕 */   /* [S19b] 直拿：「跟○○說話」鈕固定在小鎮畫面底部（原本掉到方向鍵上） */
  }
  /* [S79] 重疊裁判：浮在小鎮畫面上的元件只要互相蓋到，就把優先度低的暫時藏起來（對話卡＞提示＞調音＞通知＞說話鈕＞教學提示＞進度點＞Blip＞倒數＞名字） */
  const UIP = [['#sheet.dlgmode #sheetBody', 100], ['.evcap', 75], ['#tnCard,.sdx-tn', 95], ['.sdx-pf', 92], ['#toast', 90], ['.gdchip', 58], ['#t3talk', 80], ['.sdx-co', 70], ['.sdx-bd', 65], ['#lisChip', 38], ['.sdx-sh', 60], ['.sdx-gp', 55], ['.sdx-res', 96], ['#runBtn', 45], ['#cdots', 40], ['#bcall', 35], ['#bchat', 35], ['#chip', 30], ['#myName', 20]];
  function uiGuard() {
    /* [S149] 只在「該藏／不該藏」改變時才切換 .ovh（原本每 500ms 先拿掉再加回，淡出轉場被一直重播＝狂閃） */
    const items = [], all = []; let modal = false; try { const sh = document.getElementById('sheet'); modal = !!(sh && !sh.hidden && getComputedStyle(sh).display !== 'none') || (typeof MP !== 'undefined' && MP.on); } catch (e) {}   /* [S188] 圖鑑／地圖／對話面板開著時，底下的提示條、說話鈕、小標籤全部收起來，不再穿過面板 */
    UIP.forEach(([q, p]) => document.querySelectorAll(q).forEach(el => { all.push(el); if (modal && q !== '#sheet.dlgmode #sheetBody' && q !== '#tnCard,.sdx-tn') { items.push({ el, p: -1, r: { left: 0, right: 0, top: 0, bottom: 0 }, force: 1 }); return; } if (el.hidden) return; const ov = el.classList.contains('ovh'), cs = getComputedStyle(el); if (cs.display === 'none' || (!ov && cs.visibility === 'hidden')) return; const r = el.getBoundingClientRect(); if (r.width > 2 && r.height > 2) items.push({ el, p, r }); }));
    items.sort((a, b) => b.p - a.p); const kept = [], hide = new Set();
    items.forEach(it => { if (it.force) { hide.add(it.el); return; } const hit = kept.some(k => k.p > it.p && it.r.left < k.r.right - 3 && it.r.right > k.r.left + 3 && it.r.top < k.r.bottom - 3 && it.r.bottom > k.r.top + 3); if (hit) hide.add(it.el); else kept.push(it); });
    /* [S361] 一次只出一個提示：有大視窗時全部讓位；否則只留優先度最高的那一個 */
    { const big = !!document.querySelector('.sdx-tm:not([hidden]):not(.out)'), fiOn = !!document.querySelector('.sdx-fi:not([hidden])'); let shown = false; items.forEach(it => { if (it.force || hide.has(it.el) || !it.el.matches('.sdx-res,.sdx-pf,#toast,.evcap,.sdx-co,.sdx-bd,.sdx-sh,.gdchip,.sdx-gp')) return; if (big || shown || (fiOn && it.el.id !== 'toast')) hide.add(it.el); else shown = true; }); }
    all.forEach(el => { const want = hide.has(el), has = el.classList.contains('ovh'); if (want !== has) el.classList.toggle('ovh', want); });
  }
  setInterval(() => { try { cdRender(); placeHud(); evcPlace(); uiGuard(); if (typeof TN !== 'undefined' && TN.on && tnEl && !tnEl.hidden) placeOv(tnEl); } catch (e) {} }, 500);   /* [S180] 調音中版面若變動（方向鍵收起、網址列伸縮），面板跟著重新貼到畫面下方 */
  try { new MutationObserver(() => { try { uiGuard(); } catch (e) {} }).observe(document.getElementById('sheet'), { attributes: true, attributeFilter: ['hidden', 'class'] }); } catch (e) {}
  /* [S259] 任何提示、對話、面板、事件字幕一出現（hidden／class 改變）就在下一格畫面內重新排版面優先順序：原本只靠 0.5 秒一次的檢查，低優先的東西會先「閃出來」過半秒才被藏起來；這裡用 MutationObserver 即時處理，最快 60 ms 一次（不看 style／文字，避免打字時一直重算） */
  try { let pend = false, last = 0; const run = () => { pend = false; last = performance.now(); try { uiGuard(); } catch (e) {} };
    new MutationObserver(() => { if (pend) return; pend = true; setTimeout(() => requestAnimationFrame(run), Math.max(0, 60 - (performance.now() - last))); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] }); } catch (e) {}   /* [S188] 圖鑑／對話面板一開就立刻收起底下的提示，不等 0.5 秒 */
  window.addEventListener('message', e => { if (e.data && e.data.tunein === 'close') closeCollect(); });
  function resSync(rs) { S.rs = rs; let ch = false; rs.forEach(r => { if (r.done && MAIN.includes(r.id) && !S.woke[r.id]) { S.woke[r.id] = '聽到了'; ch = true; } }); if (ch) { try { renderGuide(); renderMap(); } catch (e) {} } }
  const NET = { on: false, api: '', pid: '', lastPoll: 0, lastPost: 0, px: -99, py: -99, joined: false, others: {} };
  async function netProbe(ms) {
    const q = new URLSearchParams(location.search).get('server') || window.TUNEIN_SERVER || '', cands = [];
    if (q) cands.push(q.replace(/\/$/, '') + '/api');
    if (/^https?:$/.test(location.protocol)) { cands.push('/api'); if (location.protocol === 'http:') cands.push('http://' + location.hostname + ':8080/api'); else cands.push('https://' + location.hostname + ':8443/api'); }   // https（Tailscale Funnel）：小鎮伺服器開在 8443
    // 全部候選位址同時問，最快回來且正確的先用（原本一個一個問，前面的慢或不通就要多等好幾秒）
    const one = async b => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 2500); try { const r = await fetch(b + '/state?lite=1', { cache: 'no-store', signal: c.signal }); if (!r.ok) throw 0; const j = await r.json(); if (j && j.levels) return b; } finally { clearTimeout(t); } throw 0; };
    const any = ps => new Promise((ok, no) => { let n = ps.length; if (!n) return no(); ps.forEach(p => p.then(ok, () => { if (--n === 0) no(); })); });   // 不用 Promise.any（舊版 Safari 沒有）
    try { NET.api = await any(cands.map(one)); return true; } catch (e) {}
    return false;
  }
  const netPost = (p, body, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 4000); return fetch(NET.api + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: c.signal }).then(r => r.json()).catch(() => null).finally(() => clearTimeout(t)); };   // 4 秒沒回就放棄，不卡住
  async function syncRound() {   // 兩支手機一起玩：剩餘時間以伺服器這一輪為準（剩不到 90 秒就由伺服器開新的一輪）
    if (!NET.on) return; const t0 = Date.now(), j = await netPost('/round', { minLeft: 20000 }), rtt = Date.now() - t0;   // 剩不到 20 秒才開新的一輪，避免其他人的時間被硬改
    if (j && j.roundEnd && j.now) { const left = j.roundEnd - j.now - rtt / 2; if (left > 5000 && left <= ROUND_MS + 400000) { S.roundEnd = Date.now() + left; try { tickRound(); } catch (e) {} } }
  }
  async function netJoin() {
    NET.left = false;
    if (!NET.on) return;
    if (!NET.pid) {
      try { NET.pid = new URLSearchParams(location.search).get('pid') || ''; } catch (e) {}
      if (!NET.pid) {
        /* 重新整理：同一個分頁沿用原本的 pid，只要伺服器還留著那隻 Ping（60 秒內），就接回原本的、不生新的；已經被收掉才換新的 */
        let old = ''; try { old = sessionStorage.getItem('tunein.pid') || ''; } catch (e) {}
        if (old) { try { const sj = await (await fetch(NET.api + '/state?lite=1', { cache: 'no-store' })).json(); if (sj && (sj.players || []).some(p => p.pid === old)) NET.pid = old; } catch (e) {} }
        if (!NET.pid) { NET.pid = 'p' + Math.random().toString(36).slice(2, 8); if (old) netPost('/leave', { pid: old }); }
      }
      try { sessionStorage.setItem('tunein.pid', NET.pid); } catch (e) {}
    }   // 每個分頁各一個 pid（同一支瀏覽器開兩個分頁＝兩位玩家）
    const j = await netPost('/join', { pid: NET.pid, col: ME, name: pnameNow(), hex: (typeof CHEX === 'string' ? CHEX : '') }); NET.joined = !!j; NET.px = -99; if (j && j.me && j.me.assign) NET.assign = j.me.assign; if (j && j.me && typeof moveMe === 'function') { const np = netPos(); if (Math.abs(np[0] - ME0.x) < 4 && Math.abs(np[1] - ME0.y) < 4) { moveMe(j.me.x, j.me.y, 0.001); NET.px = j.me.x; NET.py = j.me.y; } }   /* 剛加入、還在起點：改站到伺服器分配的出現點（每人不同） */ if (j && S.quest && !S.woke[S.quest]) netPost('/quest', { pid: NET.pid, quest: S.quest });   // 重新加入後，把手上的任務補回伺服器
    if (j) { try { uLoad($('#uFrame')); uPid(); } catch (e) {} toast('已加入小鎮'); }
  }
  function netPos() { const me = $('#me'), m = me && /matrix\(([^)]+)\)/.exec(getComputedStyle(me).transform || ''); if (m) { const a = m[1].split(',').map(Number); return [a[4], a[5]]; } return [S.me.x, S.me.y]; }
  function netOthers(list) {
    const svg = $('#mapSvg'); if (!svg) return; let g = document.getElementById('netg');
    if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.id = 'netg'; svg.insertBefore(g, $('#me')); }
    const ids = {}; list.filter(p => p.pid !== NET.pid).forEach(p => {
      ids[p.pid] = 1; let e = NET.others[p.pid];
      if (!e) { e = document.createElementNS('http://www.w3.org/2000/svg', 'g'); e.setAttribute('class', 'op nop'); e.setAttribute('data-pid', p.pid); e.innerHTML = '<use href="#i-sprite" x="-12" y="-12" width="24" height="24" style="color:var(--h-' + (p.col || 'flower') + ')"/><text class="opn" y="26">' + (p.name || '') + '</text>'; e.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)'; g.appendChild(e); NET.others[p.pid] = e; }
      e.style.transition = 'transform 1s linear'; e.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
    });
    Object.keys(NET.others).forEach(k => { if (!ids[k]) { NET.others[k].remove(); delete NET.others[k]; } });
  }
  async function netTick() {
    if (NET.yield || !NET.on || !NET.joined || !S.started) return; const now = Date.now(), p = netPos();
    if (uMode !== 1 && !NET.sync && (Math.abs(p[0] - NET.px) > 1 || Math.abs(p[1] - NET.py) > 1 || now - NET.lastPost > 5000) && now - NET.lastPost > 300 * (NET.pk || 1)) { NET.px = p[0]; NET.py = p[1]; NET.lastPost = now; netPost('/move', { pid: NET.pid, x: p[0], y: p[1], dt: (function () { try { return DETS.on ? 1 : 0; } catch (e) { return 0; } })() }); }
    if (now - NET.lastPoll < 800 * (NET.pk || 1) || NET.busy) return;   /* [S60] 0.5→0.8 秒 */ NET.lastPoll = now; NET.busy = true;
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 3000);
    try {
      const tq = Date.now(), s2 = await (await fetch(NET.api + '/state?lite=1', { cache: 'no-store', signal: ac.signal })).json(); if (!s2) return; if (s2.acc) NET.acc = s2.acc; NET.pk = Math.max(1, Math.min(3, +s2.pk || 1)); try { if (Date.now() >= (NET.gQuiet || 0)) gardenSync(s2.garden); } catch (e) {} try { spotOffSync(s2.spotOff); } catch (e) {} try { window.__env = (s2.weather && s2.weather.env) || null; window.__envRaw = (s2.weather && s2.weather.raw) || null; window.__fin = !!s2.finale; try { partyPoll(s2); } catch (e) {} if (!!s2.finale !== !!S.finSent) { S.finSent = !!s2.finale; toTown({ tunein: 'fin', on: S.finSent }); } } catch (e) {} try { ensSync(s2.garden); } catch (e) {} try { weatherSync(s2.weather); } catch (e) {} try { if (s2.residents) resSync(s2.residents); } catch (e) {}
      if (s2.active && s2.roundEnd && s2.now && S.started && !S.ended) {   // 每次輪詢都對一次伺服器的剩餘時間：後來加入的人、手機時鐘不準，倒數都會一致
        const left = s2.roundEnd - s2.now - (Date.now() - tq) / 2, mine = S.roundEnd - Date.now();
        if (left > 0 && left <= ROUND_MS + 400000 && Math.abs(mine - left) > 1500) { S.roundEnd = Date.now() + left; try { tickRound(); } catch (e) {} }
      }
      if (s2.emitters && s2.emitters.length === EM.length) { let ch = false; s2.emitters.forEach((e, i) => { if (EM[i].on !== e.on) { EM[i].on = e.on; ch = true; } }); if (ch) { emDraw(); renderGuide(); MAIN.forEach(id => { const pt = document.querySelector('[data-id="' + id + '"]'); if (pt) pt.classList.toggle('lockp', !S.woke[id] && !srcOn(id)); }); } }
      if (s2.notices) {   // 別的玩家接了任務：這支手機也跳「某某 接受任務成功」（第一次對時只記編號、不補跳舊的）
        const QN = { flower: '叫醒花店老闆', house: '叫醒奶奶', market: '叫醒攤販', river: '叫醒釣魚的人' };
        const first = NET.noteId == null; let top = NET.noteId || 0;
        s2.notices.forEach(n => { if (n.id > top) { top = n.id; if (!first && n.pid !== NET.pid && n.kind === 'accept') { toast((n.name || HUE[n.col] || '另一位玩家') + '　接受任務成功：' + (QN[n.quest] || ''), 'ok', Math.max(2500, 5000 - Math.max(0, (s2.now || n.t) - n.t))); } } });   /* 用伺服器時間算還剩多久：每支手機的提示一起消失 */
        NET.noteId = top;
      }
      try { swapSync(s2.swaps); } catch (e) {} try { xsSync(s2.xs, s2.now); } catch (e) {}
      NET.blipOn = !!s2.blip; try { const bv = (s2.blip && s2.blip.vis) || ''; if (bv !== NET.blipVis) { NET.blipVis = bv; if (BCH.on && bv !== NET.pid) bchatClose(); if (bv && bv === NET.pid) { toast('Blip 來了，點牠說話', 'ok', 3200); try { navigator.vibrate && navigator.vibrate([20, 40, 20]); } catch (e) {} } } } catch (e) {}   /* [S53] Blip 走向你時：一句短話＋震動 */
      try { if (s2.players) { const mm0 = s2.players.find(q => q.pid === NET.pid); if (mm0) netSocial(mm0, s2.players.filter(q => q.pid !== NET.pid)); } } catch (e) {}
      try { const cm = s2.players && s2.players.find(q => q.pid === NET.pid); if (cm && cm.cue) { if (NET.cueId == null) NET.cueId = cm.cue.id; else if (cm.cue.id !== NET.cueId) { NET.cueId = cm.cue.id; const cf = { lock: 'note', got: 'got', oops: 'oops' }[cm.cue.kind]; if (cf && sfx[cf]) { ensureAudio(); sfx[cf](); } } } } catch (e) {}   /* Unity 鎖定／確認結果：手機播提示音 */
      if (s2.players) { const mm = s2.players.find(q => q.pid === NET.pid); if (mm) { NET.mx = mm.x; NET.my = mm.y; NET.assign = mm.assign || NET.assign; NET.me = mm; NET.list = s2.players.filter(q => q.pid !== NET.pid); if (mm.quest && !S.quest && !S.woke[mm.quest]) { S.quest = mm.quest; S.acc = Date.now(); accOK(); renderGuide(); setTimeout(renderGuide, 4200); } } { const qs = NET.list.map(q => q.pid + ':' + (q.quest || '')).join('|'); if (qs !== NET.qs) { NET.qs = qs; renderGuide(); } } uqUpdate(); netOthers(s2.players); NET.count = s2.players.length; const c = $('.lvp'); if (c) c.textContent = (NET.count + 2) + ' 位訪客在線'; }
      NET.fail = 0; NET.failAt = 0; if (netWeak(false)) toast('連上了。', 'ok', 1600, true);
      if (s2.roundMs && s2.roundMs !== ROUND_MS) ROUND_MS = s2.roundMs;
      { const g0 = s2.spotGoal | 0, f0 = s2.spotFound | 0; if (g0 !== (S.spGoal | 0) || f0 !== (S.spFound | 0)) { const up = f0 > (S.spFound | 0) && g0 > 0; S.spGoal = g0; S.spFound = f0; try { tickRound(); if (up) { const c = $('#chip'); c && popEl(c, 'bump'); } } catch (e) {} } }   /* [S84] 伺服器回報「已找到幾個聲音點」（所有人共用） */   // 一輪長度以伺服器為準
      if (s2.epoch != null) {   // 伺服器一回合結束、清掉舊資料重來：這支手機也回到最前面（在看離場卡的人，等他按再玩一次）
        if (NET.epoch == null) NET.epoch = s2.epoch;
        else if (s2.epoch !== NET.epoch && !S.started) NET.epoch = s2.epoch;   // 還在選角、沒開始玩：只對時，不重整
        else if (s2.epoch !== NET.epoch) { NET.stale = true; if (S.screen !== 'leave' && S.screen !== 'settle') { try { sessionStorage.setItem('tunein.again', S.tutDone ? '2' : '1'); } catch (x) {} location.reload(); return; } }
      }
      if (NET.stale) { /* 等使用者按「再玩一次」 */ }
      else if (!NET.left && (!s2.players || !s2.players.some(p => p.pid === NET.pid))) netJoin();   // 伺服器重開或太久沒回報：重新加入
    } catch (e) {   /* [S409] 鎖屏或切走時不算；6 秒連不上先掛小提示，40 秒才蓋「連線中斷」頁 */
      if (!document.hidden) {
        NET.fail = (NET.fail || 0) + 1; if (!NET.failAt) NET.failAt = Date.now(); const gone = Date.now() - NET.failAt;
        if (NET.fail >= 2 && gone >= 6000) netWeak(true);
        if (NET.fail >= 3 && gone >= 40000) { NET.on = false; NET.joined = false; NET.failAt = 0; netWeak(false); netUi(); }
      }
    }
    finally { clearTimeout(to); NET.busy = false; }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (NET.on) { NET.lastPoll = 0; NET.busy = false; NET.fail = 0; NET.failAt = 0; } else if (NET.probed) netRetry(); });   // 切回來立刻重新對時／重連
  function netWeak(on) {   /* [S409] 網路不穩的小提示：不擋操作；回傳「剛剛是不是掛著」 */
    let el = $('#weaknet');
    if (!on) { if (!el || el.hidden) return false; el.hidden = true; return true; }
    if (!el) { el = document.createElement('div'); el.id = 'weaknet'; el.className = 'toast warn'; el.setAttribute('role', 'status'); el.style.zIndex = '89'; el.style.pointerEvents = 'none'; el.innerHTML = '<i class="ti">!</i><span>網路不穩，重新連線中。</span>'; document.body.appendChild(el); }
    el.hidden = false; return false;
  }
  /* Unity 真實畫面：小窗 → 全螢幕 → 關閉（串流頁 /tunein/live.html，需 Unity 在 Play） */
  /* 串流頁提早載入：加入小鎮的當下就先開始連線（隱藏著連），玩家切到 Unity 畫面時已經接好，不用再等 */
  const T3 = new URLSearchParams(location.search).get('t3') !== '0';   // 預設：手機自己用 Three.js 畫小鎮（不再串流 Unity 畫面）；網址加 ?t3=0 可退回串流
  function uPid() { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage({ tunein: 'pid', pid: NET.pid, restore: !!NET.restored }, '*'); } catch (e) {} }
  function uLoad(f) { if (f && !f.getAttribute('src')) f.setAttribute('src', T3 ? '/tunein/town3d.html?v=495&gate=1&pid=' + encodeURIComponent(NET.pid || '') + ((new URLSearchParams(location.search).get('server') || '') ? '&server=' + encodeURIComponent(new URLSearchParams(location.search).get('server')) : '') + (/[?&]perf=1/.test(location.search) ? '&perf=1' : '') + ((location.search.match(/[?&]fake=(\d+)/) || [])[1] ? '&fake=' + (location.search.match(/[?&]fake=(\d+)/) || [])[1] : '') : '/tunein/live.html?v=7&fit=cover&pid=' + encodeURIComponent(NET.pid || '')); }
  /* 小鎮裡種下的花、小鳥、太陽雨的聲音：town3d 每 0.25 秒回報附近的花，這裡用合成聲音庫播（只在小鎮畫面；不經過收聲音用的 A.bus，避免干擾判斷） */
  /* ═════════ [P28] 探測器＋調頻（子功能：CODEX 讀 sound_spots.json／TN 調頻小遊戲／detSet 開關／detHint 提示條／message 收 spotNear、detInfo） ═════════
     按「探測器」才聽得到小鎮裡微弱的聲音（左右耳辨方向）→ 走近 → 拖滑桿把聲音調到最清楚並穩住 → 收下變種子 */
  const CODEX = { cfg: null };
  try { const x = new XMLHttpRequest(); x.open('GET', './sound_spots.json?' + (Date.now() / 6e4 | 0), false); x.send(); if (x.status === 200) CODEX.cfg = JSON.parse(x.responseText); } catch (e) {}
  const DETS = { on: false, t0: 0, near: false, tm: 0, band: 0, until: 0, cool: 0 };
  const SCANMODE = (() => { try { const q = new URLSearchParams(location.search).get('scan'); if (q === '1' || q === '0') localStorage.setItem('tunein.scan', q); return localStorage.getItem('tunein.scan') === '1'; } catch (e) { return false; } })();   /* [P132] 脈衝掃描備案：?scan=1 開、?scan=0 關（預設關）＝點一下聽 3 秒、充電 4 秒、要充滿才能再點 */
  const DET_FULL = SCANMODE ? 3 : 28, DET_RECH = SCANMODE ? 4 : 9, DET_MIN = SCANMODE ? .999 : .25, DET_ON_MS = 10000, DET_COOL_MS = 12000, BANDS = ['平常聽', '放慢聽', '變調聽'];   // [P39] 探測器只能開 10 秒，之後充電 12 秒；三種聽法各聽得到不同的聲音
  function detLabel() {
    const b = $('#btnDet'); if (!b) return; const now = Date.now(), lim = S.tutDone, en = DETS.en == null ? 1 : DETS.en, cool = lim && !DETS.on && en < DET_MIN;   /* [P101] 能量制：開著會耗電、關著慢慢充，沒電只要關著等一下；要選擇什麼時候開 */
    { const t2 = !lim ? (DETS.on ? '開著' : '') : DETS.on ? (Object.keys(S.got || {}).length ? '剩 ' + Math.max(1, Math.ceil(en * DET_FULL)) + ' 秒' : '開著') : en >= .995 ? '' : '充電 ' + Math.round(en * 100) + '%'; const h2 = '<span class="dl-t"><svg class="dl-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 13a7.5 7.5 0 0 1 15 0M8 13a4 4 0 0 1 8 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.8" fill="currentColor"/></svg>探測器</span>' + (t2 ? '<span class="dl-s">' + t2 + '</span>' : '');   /* [S7] 文字精簡 */ if (b.__h !== h2) { b.__h = h2; b.innerHTML = h2; } }   /* [P134] 兩行：標題＋狀態，按鈕寬度固定不跳 */
    b.disabled = false; b.setAttribute('aria-disabled', (!!cool && !DETS.on) ? 'true' : 'false'); b.classList.toggle('cool', !!cool && !DETS.on); b.classList.toggle('on', DETS.on);
    document.body.classList.toggle('deton', !!DETS.on); try { listenChip(); } catch (x) {} const row = $('#bandRow'); if (row) { const f0 = $('#uFrame'), r0 = f0 && !f0.hidden ? f0.getBoundingClientRect() : null; if (r0 && r0.width > 40) row.style.top = (r0.top + 58) + 'px'; const multi = !!(CODEX.cfg && CODEX.cfg.spots.some(x => x.type && x.type !== 'env')); if (!multi) DETS.band = 0; const show = multi && lim && DETS.on && U.m === 1 && S.started && !S.ended && !!CODEX.cfg;   /* [P98] 聲音點全是日常聲音時不顯示聽法切換（放慢／變調沒東西可聽，會讓人困惑） */ if (row.hidden === show) row.hidden = !show; if (show) bandIntro(); $$('#bandRow button').forEach((x, i) => x.classList.toggle('on', i === DETS.band)); }
  }
  /* [S55] 探測器開著＝側耳聆聽、走路變慢：教學沒提到，玩家會以為卡住 → 開著時頂端顯示小提示；第一次開還會跳一次說明 */
  function listenChip() {
    const on = !!(DETS.on && S.tutDone && S.started && !S.ended && U.m === 1); let c = $('#lisChip');
    if (!c && on) { document.body.insertAdjacentHTML('beforeend', '<div id="lisChip" class="lischip" role="status" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 13a7.5 7.5 0 0 1 15 0M8 13a4 4 0 0 1 8 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.8" fill="currentColor"/></svg><span><b>聆聽中</b>・走路會變慢</span></div>'); c = $('#lisChip'); }
    if (!c) return; c.hidden = !on;
    if (on) {
      const f0 = $('#uFrame'), r0 = f0 && !f0.hidden ? f0.getBoundingClientRect() : null, br = $('#bandRow'), off = br && !br.hidden ? 104 : [...document.querySelectorAll('.tkb')].some(b => b.getBoundingClientRect().width > 4) ? 96 : 58; c.style.top = ((r0 && r0.width > 40 ? r0.top : 0) + off) + 'px';
    }
  }
  function bandIntro() {   // [P41] 新功能說明：教學後第一次看到聽法列時跳一次（探測器電量、三種聽法、找不到就換聽法）
    try { if (localStorage.getItem('tunein.bandIntro') === '1' || BANDS.intro) return; } catch (e) {} BANDS.intro = true; const sh = $('#sheet'); if (sh && !sh.hidden) { BANDS.intro = false; return; }
    openSheet('<div class="sh-h"><span></span><div><h2>聽法</h2></div>' + CLOSE + '</div><ul class="bandhow"><li><b>探測器開啟後就能持續尋找聲音</b><span>電量用完會自動關閉</span></li><li><b>聽不清楚嗎？</b><span>試試其他聽法</span></li></ul><button class="btn btn-ink btn-block" type="button" id="bandOk">知道了</button>');
    const b = $('#bandOk'); if (b) b.addEventListener('click', () => { try { localStorage.setItem('tunein.bandIntro', '1'); } catch (e) {} closeSheet(); });
  }
  function EVD_BUSY() { try { return !!(EVD && EVD.until && performance.now() < EVD.until); } catch (e) { return false; } }   /* [S323] 事件演出中（EVD.until）不耗電 */
  function detTick() { try { const now = Date.now(), dt = Math.min(1, (now - (DETS.lt || now)) / 1000); DETS.lt = now; if (DETS.en == null) DETS.en = 1;
    if (S.tutDone) { if (DETS.on && !TN.on) {
      /* [S323] 探測器耗電重新設計：①28 秒滿電（原 18）②站著不動只耗 40%，走動才全耗；③對話、事件演出、教學中不耗電 ④剩 20% 先輕輕提醒一次，再沒電才自動關（不是突然斷掉）。收到聲音會補電（見 tnDone） */
      const mv = !!(CTL.joy || CTL.held.f || CTL.held.b || CTL.held.l || CTL.held.r), pause = document.body.classList.contains('talking') || CINE.on || EVD_BUSY();
      if (!pause && Object.keys(S.got || {}).length) DETS.en = Math.max(0, DETS.en - dt / DET_FULL * (mv ? 1 : .4));
      if (DETS.en <= .2 && DETS.en > 0 && !DETS.lowW) { DETS.lowW = 1; try { toast('探測器快沒電了', '', 2200); dtEl(494, 494, .08, .1); dtEl(392, 392, .08, .2, .12); } catch (x) {} }
      if (DETS.en <= 0) { detSet(false); toast('探測器沒電，先充一下', '', 2600); } } else if (!DETS.on) DETS.en = Math.min(1, DETS.en + dt / DET_RECH); } else DETS.en = 1;
    detIdle(now); detLabel(); } catch (e) {} }
  /* [S337] ② 開著但人停著 45 秒 → 幫忙關。調頻中、聽得到聲音、對話、演出、教學中、還沒收過任何聲音（第一次要讓 Blip 能來幫忙）都不算 */
  const DET_IDLE_MS = 45000;
  function detIdle(now) { try {
    const busy = !DETS.on || !S.tutDone || tutActive() || TN.on || DETS.near || CINE.on || EVD_BUSY() || document.body.classList.contains('talking') || CTL.held.f || CTL.held.b || CTL.held.l || CTL.held.r || CTL.fwd || CTL.turn || !Object.keys(bookGet()).length;
    const d = DETS.info && DETS.info.d >= 0 ? DETS.info.d : null, moved = d != null && DETS.lastD != null && Math.abs(d - DETS.lastD) >= 2; if (d != null) DETS.lastD = d;
    if (busy || moved) { DETS.still = now; return; }
    if (now - (DETS.still || now) > DET_IDLE_MS) { detSet(false); toast('停太久了，探測器先幫你關掉', '', 2600); } } catch (e) {} }
  /* [S337] ③ 切到別的 App 或鎖螢幕 → 關掉（省電、手機不發熱） */
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (DETS.on && S.tutDone && !tutActive() && !TN.on) { detSet(false, true); DETS.hidOff = 1; } } else if (DETS.hidOff) { DETS.hidOff = 0; setTimeout(() => toast('剛剛離開，探測器幫你關了', '', 2400), 500); } });
  function bandSet(i) { DETS.band = i; DETS.info = null; toTown({ tunein: 'band', v: i }); sfx.tap(); tnClose(); detLabel(); if (DETS.on) detHint(); }
  // [P28c] 探測器音效：開著時有「嘀…」掃描聲（越靠近聲音越密）；進入聽得到的範圍有「叮叮叮」偵測提示；靠到可調頻有確認聲。音量改 vol 參數
  function dtTone(f1, f2, vol, dur, delay) {
    try { ensureAudio(); if (!AC) return; const t = AC.currentTime + (delay || 0) + .01, o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur * .6);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + .05); } catch (e) {}
  }
  /* [S318] 探測器電子音：方波（遊戲電子音）＋低通（1.7 kHz 以上削掉，不尖）、音量小、起音／收音都有緩坡，聽得到但不刺耳 */
  function dtEl(f1, f2, vol, dur, delay) {
    try { ensureAudio(); if (!AC) return; const t = AC.currentTime + (delay || 0) + .01, o = AC.createOscillator(), g = AC.createGain(), lp = AC.createBiquadFilter(); o.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 1700; lp.Q.value = .4;
      o.frequency.setValueAtTime(f1, t); if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t + dur * .7);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol * .5, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(lp); lp.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + .05); } catch (e) {}
  }
  function dtOn() { dtEl(523, 523, .1, .09); dtEl(659, 659, .1, .09, .08); dtEl(784, 784, .1, .09, .16); dtEl(1047, 1047, .1, .24, .24); }   /* 開啟：像遊戲的 8-bit 上行琶音（C E G 高 C） */
  function dtOff() { dtEl(784, 784, .09, .09); dtEl(659, 659, .09, .09, .08); dtEl(523, 523, .09, .2, .16); }   /* 關閉：8-bit 下行三音 */
  function dtScan() {   // 掃描聲：嘀（上滑）＋很輕的回音；間隔依最近聲音的距離 0.7～2.4 秒
    clearTimeout(DETS.tm); if (!DETS.on || TN.on) return;
    dtEl(660, 660, .09, .07); dtEl(880, 880, .09, .1, .08); dtEl(660, 660, .03, .07, .26); dtEl(880, 880, .03, .1, .34);   /* 「嗶—啵」兩個短音＋很輕的回音 */   /* [S318] 掃描聲改成柔和電子音（原本是純正弦、音量 .07 在室外幾乎聽不到） */
    const I = DETS.info, hear = (CODEX.cfg && CODEX.cfg.hear) || 14, k = I && I.d >= 0 ? Math.max(0, Math.min(1, 1 - I.d / (hear * 2.5))) : 0;
    DETS.tm = setTimeout(dtScan, 2400 - k * 1700);
  }
  function dtFound() { dtTone(660, 740, .09, .22); dtTone(880, 980, .09, .22, .13); dtTone(1175, 1250, .1, .34, .26); try { navigator.vibrate && navigator.vibrate([25, 40, 25]); } catch (e) {} }
  const TN = { on: false, id: '', sp: null, T: null, base: .5, ph: 0, hold: 0, c: 0, last: 0, raf: 0, osc: null, og: null };
  function toTown(o) { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage(o, '*'); } catch (e) {} }
  function spotOf(id) { return CODEX.cfg && CODEX.cfg.spots.find(x => x.id === id); }
  function placeOv(el) {   // 浮在 3D 畫面底部（畫面外框會因版面不同而改變，所以用實際位置算）
    const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null;
    if (r && r.width > 40) { el.style.left = (r.left + r.width / 2) + 'px'; el.style.bottom = Math.max(8, innerHeight - r.bottom + 10) + 'px'; el.style.top = 'auto'; el.style.width = Math.min(r.width - 24, 320) + 'px';
      /* [S89c] 3D 畫面下面還有空位（方向鍵在調音時會藏起來）→ 卡片貼到畫面「下方」，調頻時整個小鎮都看得到 */
      let dkT = innerHeight; const isTn = el.classList.contains('sdx-tn'); if (isTn) { const pb = [].slice.call(document.querySelectorAll('button')).find(b => /種花|探測器/.test(b.textContent) && b.offsetParent); if (pb) { const t0 = pb.getBoundingClientRect().top - 14; if (t0 > r.bottom + 20) dkT = t0; } }   /* [S197] 調音面板的下緣＝「探測器／種花」按鈕列的上緣（中間那張「找聲音」提示卡可以被蓋住），面板一定移到 3D 畫面下方的空白 */
      (isTn ? [] : ['#dockbar', '#act']).forEach(q => { const x = $(q); if (x && !x.hidden) { const b = x.getBoundingClientRect(); if (b.height > 0 && b.top > r.bottom + 20) dkT = Math.min(dkT, b.top); } });   /* [S180] 下緣＝下方最近的按鈕列（探測器／種花），調音面板只用 3D 畫面與它之間的空白 */
      const room = dkT - r.bottom - 12;
      if (el.classList.contains('sdx-tn') && room >= 110) { el.style.top = (r.bottom + 6) + 'px'; el.style.bottom = 'auto'; el.style.maxHeight = 'none'; el.classList.add('below'); const hh = el.offsetHeight; if (hh > room) { el.style.top = Math.max(r.top + 150, dkT - hh - 8) + 'px'; } } else el.classList.remove('below'); }   /* [S180] 面板比空白高時往上多蓋一點畫面下緣，也不切掉按鈕 */
    else { el.style.left = '50%'; el.style.bottom = '150px'; el.style.width = 'min(88vw,320px)'; }
  }
  /* [S64] 畫面上方「不重疊」：提示條／教學卡一律放在進度條（#guide）下面，而且左右各讓出 68px 給右側的記事本／Blip 鈕 */
  function topClear(r, t) { try { const g = $('#guide'); if (g && !g.hidden) { const gr = g.getBoundingClientRect(); if (gr.width > 0 && gr.height > 0 && gr.bottom > r.top && gr.top < r.top + 200 && gr.bottom + 10 > t) t = gr.bottom + 10; } } catch (e) {} return t; }
  function placeTop(el) {   // 提示條放在 3D 畫面上方（名字與倒數時間的下面），不壓到底部的說話按鈕
    const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null;
    if (r && r.width > 40) { const nt = Math.round(topClear(r, r.top + 56)); let lim = r.right - 12; let ny = nt; document.querySelectorAll('.tkb').forEach(b => { const q = b.getBoundingClientRect(); if (q.width > 4 && q.top < nt + 52 && q.bottom > nt - 4) ny = Math.max(ny, Math.round(q.bottom) + 8); }); const L0 = r.left + 12, PW = Math.max(160, lim - L0), nl = Math.round(L0 + PW / 2);   /* [S185] 提示膠囊只用「右上記事本／地圖鈕」左邊的空間，不再蓋到那兩顆鈕 */ if (Math.abs(nl - (el._l || 0)) > 2) { el._l = nl; el.style.left = nl + 'px'; } if (Math.abs(ny - (el._t || 0)) > 3) { el._t = ny; el.style.top = ny + 'px'; } el.style.bottom = 'auto'; el.style.width = 'auto'; el.style.maxWidth = PW + 'px'; }   /* [P94] 提示統一放在上方同一個位置，寬度隨文字（原本 deton 時掉到畫面中間） */
    else { el.style.left = '50%'; el.style.top = '150px'; el.style.bottom = 'auto'; el.style.width = 'min(88vw,330px)'; }
  }
  let spotHintEl = null, hintTm = 0;
  function spotHint(on, txt) {
    if (!spotHintEl) { spotHintEl = document.createElement('div'); spotHintEl.className = 'sdx-sh'; spotHintEl.setAttribute('role', 'status'); document.body.appendChild(spotHintEl); }
    if (!on || (document.body.classList.contains('tut') && /收完/.test(txt || ''))) { spotHintEl.classList.remove('show'); return; }   /* 教學中只留引路箭頭，不顯示「聲音都收完了」 */
    spotHintEl.classList.remove('sdx-arw', 'sdx-ok'); spotHintEl.textContent = txt; delete spotHintEl.dataset.dk; placeTop(spotHintEl); spotHintEl.classList.add('show');
  }
  let tnEl = null, tnCv = null;
  const TNC = { cool: {}, near: null };   // cool＝聲音溜走後的冷卻（id→可再試的時間）、near＝目前站在哪個聲音旁
  function tnBuild() {   /* [S77z22] 調頻面板重設計：緊湊白卡（和下方 dock 同語言）＋「圖示變清楚」＋訊號線；不再用大臉 */
    if (tnEl) return tnEl; tnEl = document.createElement('div'); tnEl.className = 'sdx-tn'; tnEl.hidden = true;
    tnEl.innerHTML = '<div class="tn-top"><div class="tn-ring"><span class="tn-ico" aria-hidden="true"></span></div><div class="tn-tx"><b class="sdx-tn-t"></b><span class="tn-sub"></span></div><button class="tn-x" type="button" aria-label="先不收這個聲音"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'
      + '<canvas class="sdx-tn-w" width="360" height="64" aria-hidden="true"></canvas>'
      + '<div class="tn-sl"><input type="range" min="0" max="1000" value="500" aria-label="調整頻率"><i class="tn-fly" aria-hidden="true"></i></div>'
      + '<button class="tn-tap" type="button">點一下</button><div class="tn-dots" aria-hidden="true"></div>';
    tnCv = tnEl.querySelector('canvas'); document.body.appendChild(tnEl);
    tnEl.querySelector('.tn-tap').addEventListener('pointerdown', e => { e.preventDefault(); tnTap(); });
    tnEl.querySelector('input').addEventListener('input', () => { if (TN.on && TN.probe && TN.mode === 'tap') tnWrong(); });   /* [S82] 摸索收法：用錯的操作會被記下來 */
    tnEl.querySelector('.tn-x').addEventListener('click', () => { const id = TN.id; tnClose(); if (id) TNC.cool[id] = Date.now() + 3000; detHint(); });
    return tnEl;
  }
  /* 訊號線：不清楚＝亂抖的灰線，越清楚越整齊、越偏粉紅；鎖定＝穩穩的粉紅正弦；點節奏時振幅跟著心跳跳 */
  function tnWave(c, now, lock) {
    const g = tnCv.getContext('2d'), W = tnCv.width, H = tnCv.height; g.clearRect(0, 0, W, H);
    const pl = TN.mode === 'tap' && TN.pulse ? Math.max(0, 1 - (now - TN.pulse) / 300) : 0, amp = 12 + 10 * c + pl * 14;
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(31,31,31,.08)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    g.strokeStyle = lock ? '#EE8A97' : c > .5 ? '#F3AAB1' : '#B9B3C6'; g.lineWidth = 5; g.beginPath();
    for (let x = 0; x <= W; x += 5) { const t = x / W, y = H / 2 + Math.sin(t * 6.28 * 3 + now / 200) * amp * (.3 + c * .7) + (Math.random() - .5) * 2 * 22 * Math.pow(1 - c, 1.4); x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  // 調頻時聲音的模糊程度：不清楚＝悶一點＋沙沙雜訊，但一定聽得到；越清楚越亮、雜訊越小（lp＝低通頻率 Hz、gain＝音量）
  /* [S114] 老師：調清楚應該是「很雜 → 乾淨」。拉大反差：一開始聲音悶（低通 700Hz）又小聲、被很大的沙沙雜訊蓋住；越接近越乾淨，雜訊後段掉得更快，c>=.97 雜訊一定是 0、低通全開＝完全乾淨 */
  const tnLp = c => 700 + Math.pow(c, 1.6) * 14000, tnGain = c => .16 + .84 * Math.pow(c, 1.1), tnNoise = c => c >= .97 ? 0 : .04 * Math.pow(1 - c, 1.5), tnNoiseF = c => 500 + 1500 * c;   /* [S80a] 她說雜音會嚇到人：沙沙雜訊音量 .3→.04、改低通柔風（不再是高頻嘶嘶）；「模糊」改由聲音自己的悶＋輕輕起伏表現 */
  function tnParams(sp) {   // 難度：教學中的第一個聲音很好調；之後依類型（sound_spots.json 的 tune）越來越難
    const T = Object.assign({ h: .07, hold: 2, amp: .06, spd: .5, hop: 0, time: 30 }, (CODEX.cfg.tune || {})[sp.type] || {});
    if (tutActive()) return { h: .11, hold: 1.4, amp: 0, spd: 0, hop: 0, time: 0 };
    const lv = sp.lv || 2;   /* 難度分級：1 簡單（寬、短、不跳頻、無假位置）／2 普通／3 較難 */
    if (lv === 1) { T.h *= 1.25; T.hold *= .85; T.hop = 0; T.decoy = 0; } else if (lv >= 3) { T.h *= .9; T.hold *= 1.1; }
    /* [P136] 難度回調＋會幫忙：基本容許 ×.85、穩住 ×1.15；只有較難(lv≥3)才跳頻；失敗過的聲音每次再放寬 25%（教學不受影響）；調太久容許範圍也慢慢變大（見 tnLoop） */
    { const fl = (TNC.fail && TNC.fail[sp.id]) | 0; T.h = Math.max(.035, T.h * .85 * (1 + .25 * Math.min(fl, 4))); T.hold *= 1.15; if (Date.now() < BCH.stayUntil) T.hold *= .8; T.amp = Math.max(T.amp * 1.2, .08); T.spd *= 1.15; if (lv >= 3 && !T.hop) T.hop = 14; if (T.time) T.time = Math.max(T.time, 40); }
    return T;
  }
  function tnOpen(id) {
    const sp = spotOf(id); if (!sp || TN.on) return;
    if (S.tutPl && (!S.tutDone || Date.now() - (S.tutDoneAt || 0) < 4000)) return;   /* 小鳥事件剛播完：不要馬上跳出「調清楚」畫面 */
    if (TNC.cool[id] && Date.now() < TNC.cool[id]) return;
    if (seedsGet().length >= POCKET) { if (!TNC.fullAt || Date.now() - TNC.fullAt > 6000) { TNC.fullAt = Date.now(); toast('口袋滿了！先按「種花」吧。', '', 2600); } return; }   // 收集的取捨：口袋只有幾格，要先種才能再收
    const T = tnParams(sp);
    ensureAudio(); const el = tnBuild(); TN.on = true; try { toTown({ tunein: 'tuning', on: 1, id }); } catch (x) {} TN.id = id; TN.sp = sp; TN.T = T; TN.base = .2 + Math.random() * .6; TN.ph = Math.random() * 6.28; TN.hold = 0; TN.c = 0; TN.last = performance.now(); TN.t0 = TN.last; TN.hopAt = T.hop ? TN.last + T.hop * 1000 : 0;
    document.body.classList.add('tuning');
    dtTone(1047, 1047, .08, .25); dtTone(1319, 1319, .08, .3, .12); tnSetup(el); el.hidden = false; placeOv(el); spotHint(false);
    try { if (AC) { 
      if (A.noise) { TN.ns = AC.createBufferSource(); TN.ns.buffer = A.noise; TN.ns.loop = true; const bp = AC.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = tnNoiseF(0); bp.Q.value = .3; TN.nbp = bp; TN.ng = AC.createGain(); TN.ng.gain.value = tnNoise(0); TN.ns.connect(bp); bp.connect(TN.ng); TN.ng.connect(AC.destination); TN.ns.start(); } } } catch (e) {}
    try { navigator.vibrate && navigator.vibrate(20); } catch (e) {}
    TN.raf = requestAnimationFrame(tnLoop);
  }
  function tnClose() {
    if (!TN.on) return; TN.on = false; try { toTown({ tunein: 'tuning', on: 0 }); } catch (x) {} cancelAnimationFrame(TN.raf); if (tnEl) tnEl.hidden = true; document.body.classList.remove('tuning');
    try { if (TN.osc) { TN.og.gain.setTargetAtTime(0, AC.currentTime, .05); TN.osc.stop(AC.currentTime + .3); } if (TN.ns) { TN.ng.gain.setTargetAtTime(0, AC.currentTime, .05); TN.ns.stop(AC.currentTime + .3); } } catch (e) {} TN.osc = null; TN.og = null; TN.ns = null; TN.ng = null;
    if (DETS.on) { detHint(); clearTimeout(DETS.tm); DETS.tm = setTimeout(dtScan, 900); }
  }
  function toStopLost(id) { try { toTown({ tunein: 'spotLost', id }); } catch (e) {} }   /* 調頻失敗：小鎮那邊讓這個聲音點消失，過幾秒在別處重生 */
  function tnFlee() {   // 太久沒調好：聲音害羞溜走一會兒（冷卻 8 秒），走開再靠近或等一下會再出現
    const id = TN.id; tnClose(); TNC.combo = 0; TNC.fail = TNC.fail || {}; TNC.fail[id] = (TNC.fail[id] | 0) + 1; TNC.cool[id] = Date.now() + 8000; toStopLost(id); toast('聲音跑掉了，換個地方找找。', '', 2800); try { navigator.vibrate && navigator.vibrate(40); } catch (e) {} dtTone(500, 300, .08, .4);
  }
  /* [S77z21] 三種玩法：dial＝轉頻（看不到目標，起點一定離很遠）、tap＝點節奏（跟著小精靈的心跳點）、follow＝追螢火蟲（目標會飄，要追著它） */
  const TN_MODE = { clock: 'tap', fire: 'tap', chick: 'tap', bell: 'tap', owl: 'follow', frog: 'follow', down4: 'follow', odd4: 'follow' }, TN_IV = { clock: .6, fire: .9, chick: .5, bell: 1 };
  const TN_PROBE = false;   /* [S84] 摸索收法先關閉（兩個操作並排讓人更不知道在幹嘛）；收集手法討論定案後再決定要不要用 */
  const TN_HOW = { dial: '拉滑桿，把波形調整齊。', tap: '跟著節奏，連續點 4 次。', follow: '移動滑桿，對準發亮的光點。' };
  const TN_CLUE = { dial: '它藏在某個頻率裡，試著找找看。', tap: '仔細聽，它好像正在噗通噗通地跳……', follow: '有個小光點一直飄來飄去，試著抓住它……' };   /* [S82] 謎語式線索（不直接說操作） */
  const TN_HINT2 = { dial: '慢慢移動滑桿，找到聲音最清楚的位置。', tap: '提示：跟著心跳的節奏，按下「點一下」。', follow: '提示：把滑桿移到光點正下方。' };
  function tnKnown(k) { try { return !!JSON.parse(localStorage.getItem('tunein.known') || '{}')[k]; } catch (e) { return false; } }
  function tnLearn(k) { try { const m = JSON.parse(localStorage.getItem('tunein.known') || '{}'); m[k] = 1; localStorage.setItem('tunein.known', JSON.stringify(m)); } catch (e) {} }
  function tnReveal() {   /* 玩家摸到對的收法：揭曉、記住、給一聲回饋 */
    if (!TN.on || !TN.probe) return; TN.probe = false; tnEl.removeAttribute('data-probe'); tnEl.classList.remove('hintc'); tnLearn(TN.sp.k);
    const s = tnEl.querySelector('.tn-sub'); s.textContent = '就是這樣！'; try { popEl(s, 'bump'); } catch (e) {} dtTone(660, 990, .1, .18); try { navigator.vibrate && navigator.vibrate(18); } catch (e) {}
  }
  function tnWrong() {   /* 用錯的操作：它沒反應；累積幾次就升級提示，避免卡住 */
    const t = performance.now(); if (!TN.probe || t - (TN.wrAt || 0) < 350) return; TN.wrAt = t; TN.wr = (TN.wr | 0) + 1; dtTone(300, 240, .05, .1); try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
    if (TN.wr === 4) { tnEl.querySelector('.tn-sub').textContent = TN_HINT2[TN.mode]; tnEl.classList.add('hintc'); }
  }
  function tnSetup(el) {
    const sp = TN.sp, inp = el.querySelector('input'), b = TN.base; TN.mode = tutActive() ? 'dial' : (TN_MODE[sp.k] || 'dial'); el.dataset.mode = TN.mode;
    if (TN.mode === 'follow') { TN.T = Object.assign({}, TN.T, { amp: .2, spd: .7, hop: 0, decoy: 0 }); TN.hopAt = 0; }
    inp.value = Math.round((b < .5 ? b + .32 + Math.random() * .12 : b - .32 - Math.random() * .12) * 1000);   /* 起點一定離目標 ≥ .32，不會一打開就在甜蜜點 */
    TN.hits = 0; TN.need = TN.mode === 'tap' ? 4 : 6;   /* [S89g] 點節奏只要 4 下 */ { const dd = el.querySelector('.tn-dots'); if (dd) dd.innerHTML = TN.mode === 'tap' ? '<i></i>'.repeat(TN.need) : ''; }   /* [S95] 點節奏：4 顆圓點＝進度 */ TN.iv = (TN_IV[sp.k] || .75) * 1000; TN.nb = TN.t0 + 900; TN.pulse = 0; TN.cs = 0;
    el.querySelector('.tn-ico').innerHTML = sp.k && BKI[sp.k] ? bkSvg(sp.k, 1, 30) : '';
    /* [S82] 摸索收法：每種聲音第一次遇到（教學外）不告訴怎麼收——兩個操作都給你，只有對的那個有反應；學會後記住，下次直接開 */
    TN.probe = TN_PROBE && !tutActive() && !tnKnown(sp.k); TN.wr = 0; TN.wrAt = 0; el.classList.remove('hintc');
    if (TN.probe) el.dataset.probe = '1'; else el.removeAttribute('data-probe');
    el.querySelector('.tn-sub').textContent = TN.probe ? TN_CLUE[TN.mode] : '';   /* [S381] 上面那句提示就夠了，不再兩行同時講 */   /* [S286] 教學中說清楚怎麼收 */
  }
  function tnTap() {
    if (TN.on && TN.mode !== 'tap') { tnWrong(); return; }   /* [S82] 不是點節奏的聲音：點了沒反應 */
    if (!TN.on || TN.mode !== 'tap') return; const t = performance.now(), last = TN.nb - TN.iv, d = Math.min(Math.abs(t - last), Math.abs(TN.nb - t)), win = (t - TN.t0 > 15000 && t - (TN.pulse || 0) > 300) ? TN.iv : Math.min(280, TN.iv * .45);   /* [S338] 15 秒後不挑節拍，點了就算 */   /* [S89g] 容錯加寬（原 ±190ms／30%）：手機點擊有延遲，原本很難點中 */
    if (d <= win) { TN.hits++; TN.pulse = t; tnReveal(); dtTone(880 + TN.hits * 110, 880 + TN.hits * 110, .08, .12); try { navigator.vibrate && navigator.vibrate(12); } catch (e) {} }
    else { TN.shake = t;   /* [S89g] 點偏了不再扣分 */ dtTone(300, 240, .05, .12); }
  }
  function tnLoop(now) {
    if (!TN.on) return; const dt = Math.min(.1, (now - TN.last) / 1000); TN.last = now; const T = TN.T, mode = TN.mode, inp = tnEl.querySelector('input'), es = (now - TN.t0) / 1000; let ok = false, hint = '';
    if (mode === 'tap') {
      if (now - TN.nb > TN.iv * 2) TN.nb = now;   /* [S386] 切出去再回來：不要一次補播幾百聲節拍 */
      while (now >= TN.nb) { TN.pulse = TN.nb; dtTone(520, 520, .035, .07); TN.nb += TN.iv; }
      TN.cs += (TN.hits / TN.need * .95 - TN.cs) * Math.min(1, dt * 5); TN.c = TN.cs; TN.hold = TN.hits; T.hold = TN.need; ok = TN.hits >= TN.need;
      hint = TN.hits >= 2 ? '繼續！' + TN.hits + '／' + TN.need : TN.hits > 0 ? '跟上了 ' + TN.hits + '／' + TN.need : '跟著心跳點';
      const bt = tnEl.querySelector('.tn-tap'); bt.classList.toggle('on', now - TN.pulse < 140); tnEl.querySelectorAll('.tn-dots i').forEach((d, i) => d.classList.toggle('on', i < TN.hits)); tnEl.style.setProperty('--bp', Math.max(0, Math.min(1, 1 - (TN.nb - now) / TN.iv)).toFixed(3));   /* [S89g] 按鈕裡的光條從左掃到右＝下一拍，掃到最右邊就點 */
    } else {
      if (TN.hopAt && now >= TN.hopAt) { TN.base = Math.max(.15, Math.min(.85, TN.base + (Math.random() < .5 ? -1 : 1) * (.18 + Math.random() * .12))); TN.hopAt = now + T.hop * 1000 * (.8 + Math.random() * .4); dtTone(900, 700, .05, .2); }   // 頻率突然跳一下，要重新追
      const target = Math.max(.1, Math.min(.9, TN.base + T.amp * Math.sin(now / 1000 * T.spd + TN.ph))), v = inp.value / 1000, diff = Math.abs(v - target);
      if (es > 15 && TN.hopAt) TN.hopAt = 0; const help = tutActive() ? 1 : Math.min(4, 1 + Math.max(0, es - 15) / 6);   /* [S338] 抓到了就一定收得到：15 秒後命中範圍逐漸放大（最多 4 倍），不再跳頻 */
      let hh; if (mode === 'follow') { hh = Math.max(T.h * 1.6, .07); TN.c = Math.max(0, 1 - diff / .25); tnEl.style.setProperty('--fv', target.toFixed(3)); }
      else { hh = T.h * (1 + Math.min(.6, Math.max(0, es - 20) / (T.time || 40))); TN.c = Math.max(0, 1 - diff / (tutActive() ? .3 : .2)); }   /* 前 20 秒不放寬；曲線變陡，只有真的接近才會清楚 */
      ok = diff <= hh * help;
      if (T.decoy && mode === 'dial') { if (TN.dc == null || TN.dcFor !== TN.base) { TN.dcFor = TN.base; TN.dc = TN.base < .5 ? TN.base + .34 : TN.base - .34; } TN.c = Math.max(TN.c, .72 * Math.max(0, 1 - Math.abs(v - TN.dc) / .1)); }   // [P28] 假的清楚位置
      TN.hold = ok ? TN.hold + dt : Math.max(0, TN.hold - dt * 1.5);
      const hd = es > 15 || (TNC.n | 0) < 3 || ((TNC.fail && TNC.fail[TN.id]) | 0) > 0;
      hint = mode === 'follow' ? (ok ? '' : '跟著光點走') : (TN.c > .5 ? '快到了' : hd ? (v < target ? '圓點往右拖 →' : '← 圓點往左拖') : '拖滑桿找聲音');
    }
    if (TN.probe) { if (mode !== 'tap' && TN.c > .5) tnReveal(); else hint = mode === 'tap' ? '好像有規律的心跳聲…' : mode === 'follow' ? '有個東西在飄，抓不住…' : '移動滑桿，找到聲音訊號。'; }   /* [S82] 摸索中的提示：只描述感覺，不講操作 */
    { const ic = tnEl.querySelector('.tn-ico svg'); tnEl.style.setProperty('--p', Math.round(Math.min(1, TN.hold / T.hold) * 360) + 'deg'); if (ic) { ic.style.filter = 'blur(' + ((1 - TN.c) * (1 - TN.c) * 6).toFixed(1) + 'px)'; ic.style.opacity = (.35 + .65 * TN.c).toFixed(2); } }   /* 進度＝圖示外圈；圖示越清楚越不模糊 */
    tnEl.querySelector('.sdx-tn-t').textContent = (mode !== 'tap' && ok) ? '穩住…' : hint;
    tnWave(TN.c, now, ok && mode !== 'tap' ? true : (mode === 'tap' && TN.hits >= TN.need));
    try { const sl = TSND.sl['sp_' + TN.id]; if (sl && sl.f) { sl.f.frequency.setTargetAtTime(tnLp(TN.c), AC.currentTime, .05); sl.g.gain.setTargetAtTime(tnGain(TN.c) * (1 - .3 * Math.pow(1 - TN.c, 1.2) * (.5 + .5 * Math.sin(now / 260))), AC.currentTime, .05); }
      if (TN.ng) { TN.ng.gain.setTargetAtTime(tnNoise(TN.c), AC.currentTime, .05); if (TN.nbp) TN.nbp.frequency.setTargetAtTime(tnNoiseF(TN.c), AC.currentTime, .08); } } catch (e) {}
    if (mode === 'tap' ? TN.hits >= TN.need : TN.hold >= T.hold) { tnDone(); return; }
    
    TN.raf = requestAnimationFrame(tnLoop);
  }
  /* [S77z21] 收集完成的成就卡：1–3 顆星（看速度與有沒有失敗）、連續收集、圖鑑進度 */
  function tnResult(sp, es, fails) {
    try { const stars = fails > 0 ? (es <= 22 ? 2 : 1) : es <= 12 ? 3 : es <= 24 ? 2 : 1, now = Date.now(); TNC.combo = (TNC.lastAt && now - TNC.lastAt < 150000) ? (TNC.combo | 0) + 1 : 1; TNC.lastAt = now;
      let st = {}; try { st = JSON.parse(localStorage.getItem('tunein.stars') || '{}'); } catch (e) {} const gain = Math.max(0, stars - (st[sp.id] | 0)); if ((st[sp.id] | 0) < stars) { st[sp.id] = stars; try { localStorage.setItem('tunein.stars', JSON.stringify(st)); } catch (e) {} }
      const bk = bookGet(), L = ((CODEX.cfg && CODEX.cfg.spots) || []), got = L.filter(x => bk[x.id]).length, sum = L.reduce((a, x) => a + (bk[x.id] ? st[x.id] | 0 : 0), 0);   /* [S336] 只加圖鑑裡有的（以前幾輪的星星會混進來） */
      const S = i => '<i class="rc-s' + (i === 1 ? ' mid' : '') + (i < stars ? ' on' : '') + '" style="animation-delay:' + (i * 160 + 120) + 'ms"><svg class="rs-s' + (i < stars ? ' on' : '') + '" viewBox="0 0 24 24"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.2 1.2-6.5L2.5 9.5l6.6-.9z"/></svg></i>';
      const stat = (n, l, d, x) => '<div style="animation-delay:' + d + 'ms"><b>' + n + '</b><small>' + l + '</small>' + (x || '') + '</div>';   /* [S402] 三段式：表現 → 收到的聲音 → 累積 */
      const add = Math.min(gain, sum);   /* 這次多了幾顆星 */
      const el = document.createElement('div'); el.className = 'sdx-res'; el.setAttribute('role', 'status'); el.setAttribute('data-nosb', '');
      el.innerHTML = '<div class="rc-stars">' + S(0) + S(1) + S(2) + '</div><p class="rc-praise">' + ['', '收下了', '收得很漂亮', '完美！一次就清楚'][stars] + '</p><div class="rc-got"><i>' + bkSvg(sp.k, 1, 20) + '</i><b>' + escH(sp.name) + '</b></div><div class="rc-stats">' + stat(got, '圖鑑', 880) + stat(sum - add, '星星', 960, add ? '<em>+' + add + '</em>' : '') + (TNC.combo > 1 ? stat(TNC.combo, '連續', 1040) : '') + '</div>';
      document.body.appendChild(el); FI.wait = 0;
      try { const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null, bt = $('#btnDet'), br = bt && bt.getBoundingClientRect(), floor = (br && br.height ? br.top : innerHeight - 80) - 6, ok = r && r.width > 40; el.style.left = ok ? (r.left + r.width / 2) + 'px' : '50%'; el.style.width = Math.min(ok ? r.width - 16 : innerWidth - 32, 320) + 'px'; const h = el.offsetHeight; el.style.top = Math.min(ok ? (r.bottom + floor + 6) / 2 : floor - h / 2, floor - h / 2) + 'px'; } catch (e) {}   /* [S402] 放在遊戲畫面下方、按鈕上方，不蓋住畫面 */
      if (add) setTimeout(() => { const n = el.querySelectorAll('.rc-stats b')[1], tag = el.querySelector('.rc-stats em'); if (!n) return; if (tag) tag.classList.add('go'); for (let i = 1; i <= add; i++) setTimeout(() => { n.textContent = sum - add + i; }, (i - 1) * 140); }, 1150);   /* 星星總數往上跳 */
      for (let i = 0; i < stars; i++) dtTone(880 + i * 220, 880 + i * 220, .07, .2, .12 + i * .16);
      let dead = false; const kill = () => { if (dead) return; dead = true; const ic = el.querySelector('.rc-got i'), from = ic && ic.getBoundingClientRect(); el.classList.add('out'); try { seedFly(sp.k, from); } catch (e) {} setTimeout(() => { el.remove(); try { lkTick(); } catch (e) {} }, 300); };   /* [S336] 星星卡一收掉，解鎖卡馬上接上 */ el.addEventListener('click', kill); setTimeout(kill, 3600);
    } catch (e) {}
  }
  /* [S77z19] 事件跟聲音連起來：收下聲音後，用一行字說明「小鎮因為這個聲音發生了什麼」（和 town3d 的 SPOT_EV／山／魚同一份對照） */
  const EV_TXT = { ring: '盪開一圈漣漪', ripple: '水面盪開波紋', bubble: '冒出小泡泡', heart: '飄起小愛心', morse: '閃出電報光點', leaf: '樹葉飄起來', fly: '蟲鳥飛起來', ember: '冒出小火花' }, EV_K = { clock: 'morse', drop: 'bubble', frog: 'bubble', chick: 'heart', chime: 'ring', bell: 'ring', odd4: 'ring', wind: 'leaf', down4: 'ripple', owl: 'fly', cricket: 'fly', fire: 'ember' };
  function evCaption(sp) {
    const parts = []; if (EV_TXT[EV_K[sp.k]]) parts.push(EV_TXT[EV_K[sp.k]]); 
    if (parts.length) toast(sp.name + '：' + parts[0], 'ok', 2600);   /* [S77z23] 一行就好：名字＋小鎮的一個反應 */
  }
  function seedFly(k, from) {   // [P28e] 收下時：一顆種子從畫面中央飛進「種花」按鈕
    try { const f = $('#uFrame'), r = f && f.getBoundingClientRect(), tb = document.querySelector('.sdx-go.big'), tr = tb && tb.getBoundingClientRect(); if (!r || !tr) return;
      const e = document.createElement('div'); e.innerHTML = k && BKI[k] ? bkSvg(k, 1, 26) : ''; const x0 = from && from.width ? from.left + from.width / 2 - 11 : r.left + r.width / 2 - 11, y0 = from && from.width ? from.top + from.height / 2 - 11 : r.top + r.height * .45; e.style.cssText = 'position:fixed;z-index:99;width:44px;height:44px;margin:-11px 0 0 -11px;border-radius:50%;background:#FCFCFC;color:#1F1F1F;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 6px rgba(246,205,201,.55),0 6px 16px rgba(31,31,31,.18);pointer-events:none;left:' + x0 + 'px;top:' + y0 + 'px';
      document.body.appendChild(e); const dx = tr.left + tr.width / 2 - 11 - x0, dy = tr.top + tr.height / 2 - 14 - y0;
      const a = e.animate([{ transform: 'translate(0,0) scale(1.6)', opacity: 1 }, { transform: 'translate(' + dx * .5 + 'px,' + (dy * .5 - 60) + 'px) scale(1.1)', opacity: 1, offset: .5 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.5)', opacity: .2 }], { duration: 900, easing: 'ease-in-out' });
      a.onfinish = () => { e.remove(); if (tb) tb.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 300 }); }; } catch (x) {}
  }

  /* [P96] 調準瞬間的辨識起手式 Cue（0.5–1.2 秒，C 大調五聲音階，短促 Q 彈、低殘響）；音高依微氣候係數 ×0.85–1.15 */
  function swp(f0, f1, type, vol, dur, delay) {
    if (!AC) return; vol *= CVOL; const t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * .8);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(sfxOut()); o.start(t); o.stop(t + dur + .05);
  }
  const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5, G6 = 1568;
  const CUE = {
    bird: r => { [A5, G5, C6].forEach((f, i) => swp(f * r * .95, f * r * 1.08, 'sine', .11, .12, i * .15)); },
    drop: r => { swp(300 * r, 900 * r, 'sine', .16, .22, 0); swp(420 * r, 1100 * r, 'sine', .08, .2, .06); },
    clock: r => { tone(E5 * r, 'triangle', .1, .08, 0); tone(E5 * r, 'triangle', .1, .08, .14); tone(G5 * r, 'triangle', .12, .32, .3); },
    fire: r => { tone(C5 * r * .5, 'sine', .08, .06, 0); tone(262 * r * .5, 'triangle', .16, .3, .16); },
    owl: r => { swp(131 * r, 165 * r, 'triangle', .2, .9, 0); tone(262 * r, 'sine', .05, .7, .05); },
    frog: r => { [0, .16, .32].forEach((d, i) => swp((1100 + i * 220) * r, (1500 + i * 260) * r, 'sine', .08, .14, d)); },
    chime: r => { tone(E5 * r, 'sine', .1, .8, 0); tone(G5 * r, 'sine', .1, .8, 0); tone(E5 * r * 2, 'sine', .03, .5, 0); },
    bell: r => { [C6, E6, G6, E6, C6].forEach((f, i) => tone(f * r, 'sine', .07, .32, i * .13)); },
    cricket: r => { [0, .09, .18, .4, .49, .58].forEach(d => tone(G6 * r, 'sine', .05, .05, d)); },   /* [P122] 新五個聲音的起手式 */
    chick: r => { [0, .14, .28].forEach((d, i) => swp((2400 + i * 300) * r, (3400 + i * 300) * r, 'sine', .08, .09, d)); },
    wind: r => { swp(300 * r, 700 * r, 'triangle', .07, .9, 0); swp(420 * r, 900 * r, 'sine', .04, .8, .12); },
    down4: r => { swp(220 * r, 140 * r, 'sine', .16, 1.2, 0); tone(110 * r, 'sine', .06, 1, .1); },
    odd4: r => { [C6, E6, G6].forEach((f, i) => tone(f * r * 1.005, 'sine', .06, .5, i * .1)); }
  };
  function cuePlay(k) {
    try { ensureAudio(); const e = window.__env, r = e ? .85 + .3 * ((e.at || .5) * .6 + (e.sw || .5) * .4) : 1; (CUE[k] || CUE.bird)(r); } catch (e) {}
  }
  /* [S442] 走近兩種以上聲音的角落：把那幾個聲音輕輕疊著播；調頻、開探測器、看對話卡或結束時不播，免得干擾找聲音 */
  window.addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'nook' || !Array.isArray(d.sks)) return;
    d.sks.slice(0, 3).forEach((k, i) => setTimeout(() => { if (TN.on || DETS.on || S.talkOn || S.ended || A.rec || document.hidden) return; CVOL = .45; cuePlay(CUE[k] ? k : Object.keys(STOK).find(x => STOK[x] === k) || k); CVOL = 1; }, i * 260)); });
  function npcPages(text) { return cutTxt(text, 22); }   /* [P111/S15] 長句拆段 */
  function npcSay(who, text, tag) {   // NPC 說話卡：名字、一個氣泡（分段）、一顆按鈕（下一句／好）
    if (TN.on || S.talkOn || S.ended) return;
    { const sh = $('#sheet'); if ((FI.k || document.querySelector('.sdx-res') || (sh && !sh.hidden) || (fiWant() && (npcSay.f = (npcSay.f || 0) + 1) < 6)) && (npcSay.q = (npcSay.q || 0) + 1) < 120) { setTimeout(() => npcSay(who, text, tag), 500); return; } npcSay.q = npcSay.f = 0; }   /* [S336] 老闆開口排在最後：星星卡播完、解鎖卡按掉、其他面板關掉 */
    if (typeof EVC !== 'undefined' && EVC.el && (npcSay.w = (npcSay.w || 0) + 1) < 30) { setTimeout(() => npcSay(who, text, tag), 700); return; } npcSay.w = 0;   /* [S185] 事件鏡頭播放中先不開對話卡（對話卡蓋住半個畫面，事件說明條又疊在上面），等鏡頭結束再開，最多等 20 秒 */
    const cls = who === '老鼠奶奶' ? 'house' : who === '釣魚的青蛙' ? 'river' : 'flower', pg = npcPages(text); let i = 0, tmA = 0;
    openSheet('<div class="dlg l-' + cls + '"><div class="dlg-who"><b>' + escH(who) + '</b>' + (tag ? '<span class="dlg-n">' + escH(tag) + '</span>' : '') + CLOSE + '</div><div class="dlg-bub" id="dlgBub"></div><div class="dlg-pg" id="dlgPg" aria-hidden="true"></div><button class="dlg-go" type="button" id="dlgOk"></button></div>');
    try { $('#sheet').classList.add('dlgmode'); document.body.classList.add('talking'); document.body.classList.remove('eggwait'); } catch (x) {}
    const draw = () => { const b = $('#dlgBub'), g = $('#dlgPg'), k = $('#dlgOk'); if (!b || !k) return; b.innerHTML = nbDlg(pg[i]); g.innerHTML = pg.length > 1 ? pg.map((_, j) => '<i class="' + (j === i ? 'on' : '') + '"></i>').join('') : ''; k.textContent = i < pg.length - 1 ? '下一句' : '好，記住了'; const x = document.querySelector('#sheetBody .dlg-who [data-close]'); if (x) x.style.visibility = i < pg.length - 1 ? '' : 'hidden';   /* [S448] 最後一句只留「好，記住了」 */ clearTimeout(tmA); if (i < pg.length - 1) tmA = setTimeout(() => { if ($('#dlgBub') && i < pg.length - 1) { i++; draw(); } }, 2600 + pg[i].length * 90); };   /* [P136] 自動接著播下一段 */
    draw(); const k = $('#dlgOk'); if (k) k.addEventListener('click', () => { try { sfx.tap(); } catch (x) {} if (i < pg.length - 1) { i++; draw(); } else closeSheet(); clearTimeout(tmA); });
    try { navigator.vibrate && navigator.vibrate(20); } catch (x) {}
  }
  function tnDone() {
    if (!TN.on) return; const sp = TN.sp, es0 = (performance.now() - TN.t0) / 1000, fl0 = (TNC.fail && TNC.fail[sp.id]) | 0, tut0 = tutActive(); const sd = seedsGet(); sd.push({ k: sp.k, l: 'f' }); seedsSet(sd); toTown({ tunein: 'spotTake', id: sp.id }); tnClose(); const offd = !tut0 && S.tutDone && DETS.on; if (offd) detSet(false, true);   /* [S337] ① 找到了＝任務完成，自動收起（不疊關機音在收到音效上） */
    try { if (S.tutDone && DETS.en != null) { DETS.en = Math.min(1, DETS.en + .25); DETS.lowW = 0; } } catch (x) {}   /* [S323] 收到聲音補 25% 電：找到＝獎勵，探測器不會越找越沒電 */
    TNC.cool[sp.id] = Date.now() + 180000; if (TNC.near === sp.id) TNC.near = null; TNC.n = (TNC.n | 0) + 1; cuePlay(sp.k);
    try { const cb = ((TNC.lastAt && Date.now() - TNC.lastAt < 150000) ? (TNC.combo | 0) : 0) + 1; if (cb >= 2) [0, 4, 7, 12].slice(0, Math.min(cb, 4)).forEach((st, i) => dtTone(523 * Math.pow(2, st / 12), 523 * Math.pow(2, st / 12), .09, .45, .1 + i * .07)); } catch (x) {}   /* [S82] 連續收集：音符疊成和弦（連 4 個＝完整的音） */ if (!tut0) { FI.wait = Date.now() + 4000; setTimeout(() => tnResult(sp, es0, fl0), 350); } try { bookAdd(sp.id); } catch (x) {} if (tut0) seedFly(sp.k); let live = ''; try { evCaption(sp); } catch (x) {}   /* [S77z4] 不再把即時數據直接講出來 */
    if (sp.egg) { if (tut0) { document.body.classList.add('eggwait'); setTimeout(() => document.body.classList.remove('eggwait'), 6000); } setTimeout(() => npcSay(sp.npc || 'Blip', sp.egg + live, sp.name), tut0 ? 2300 : 3800); } else toast('收下了：' + sp.name + (offd ? '，探測器收起' : ''), 'ok', 3000);   /* [S77z19] 先看小鎮的反應（事件說明），再由 NPC 開口 */   /* [P102] 彩蛋由 NPC 用對話卡說，不再用提示條 */ try { navigator.vibrate && navigator.vibrate([30, 40, 60]); } catch (e) {}
    try { trayRender(); } catch (e) {}
  }
  function detSet(on, quiet) {
    if (on && tutActive() && tutIdx() < 2) { try { toast('先走走看，等等再教你', 'warn', 2200); } catch (x) {} return; }   /* [S290] 按了要有回應，不能悶不吭聲 */   /* [S282] 教學前兩步（找老闆、走走看）還不能開探測器，輪到「打開探測器」那步才開放 */
    const wasOn = DETS.on; DETS.on = on; if (!on) DETS.offAt = Date.now(); try { ctlCalc(); ctlSend(); } catch (x) {} if (on) DETS.still = Date.now();   /* [S337] 開機時重新計算「停了多久」 */ try { const b = $('#btnDet'); if (b) { b.setAttribute('aria-pressed', on); } detLabel(); } catch (x) {}
    if (on) { try { localStorage.setItem('tunein.det1', '1'); const bp = $('#btnDet'); bp && bp.classList.remove('sdx-pulse'); } catch (e) {} }
    toTown({ tunein: 'det', on }); clearTimeout(DETS.wd);
    if (!on) { if (wasOn && !quiet) dtOff(); try { clearTimeout(DETS.tm); tnClose(); spotHint(false); clearTimeout(hintTm); } catch (x) {} return; }
    DETS.t0 = Date.now(); DETS.info = null; DETS.near = false; DETS.lowW = 0;
    try { ensureAudio(); } catch (x) {} try { detHint(); } catch (x) {} try { clearTimeout(hintTm); dtOn(); DETS.tm = setTimeout(dtScan, 800); } catch (x) {}   /* [S135] 每一步各自保護：任何一步出錯，不會害探測器停在半開狀態 */
    /* [S135] 看門狗：開了 1.2 秒還沒收到 3D 畫面回報（訊息掉了／畫面正忙）→ 重送，最多 3 次 */
    let tries = 0; const wd = () => { if (!DETS.on || DETS.info) return; if (++tries > 3) return; toTown({ tunein: 'det', on: true }); DETS.wd = setTimeout(wd, 1200); }; DETS.wd = setTimeout(wd, 1200);
  }
  // 探測器提示條（常駐）：箭頭指向最近的聲音，旁邊寫大概距離；靠近到可調頻時交給調頻面板
  function detHint() {
    if (!DETS.on || TN.on) return; if (GDE.on) { if (spotHintEl) spotHintEl.classList.remove('show'); return; }   /* [S124] 種花指引開著時，上方只留種花膠囊，不再和「幾公尺有聲音」輪流閃 */
    const I = DETS.info, el = spotHintEl || (spotHint(true, ''), spotHintEl);
    if (I && I.left <= 0 && (document.body.classList.contains('tut') || Date.now() - (S.tutDoneAt || 0) < 20000)) { el.classList.remove('show'); return; }   /* 教學中聲音收完了就不顯示「聲音都收完了」 */
    if (document.body.classList.contains('tut') && DETS.near) { el.classList.remove('show'); return; }   /* [P92] 教學中走到圈圈旁，只留一個提示（不要和「出現聲音點了」疊在一起） */
    let txt, ang = null, ok = false;   // [P37/P39] 方向＋距離分兩行（大／小）；這個聽法沒有聲音時，直接說換聽法
    if (!I) txt = '<b>正在聽聲音…</b>'; else if (I.left <= 0) txt = '<b>' + (I.locked > 0 ? '去問問居民' : '聲音都收完了') + '</b>'; else if (I.d < 0) txt = '<b>這裡沒有聲音</b>'; else {
      const a = Math.abs(I.ang), side = I.ang >= 0 ? '右' : '左'; ang = I.ang; ok = a < .35; const way = ok ? '前面' : a > 2.6 ? '後面' : side + '邊';   /* [S364] 不畫箭頭，方向直接用字 */
      txt = I.d <= 6 ? (I.shy === 2 ? '<b>它躲開了</b>' : I.shy === 1 ? '<b>它很怕生</b>' : '<b>快去收！</b>') : '<b>' + way + ' ' + I.d + ' 公尺</b>';   /* [S384] 只留方向和距離，線索小字拿掉 */   /* [S95] 遠的時候帶一句線索，不只有方向和距離 */   /* [S89e] 羅盤式：箭頭＋距離，不再寫「向左轉／約 N 公尺」兩行句子（怎麼做統一寫在下方提示） */
    }
    el.classList.toggle('sdx-ok', ok); el.classList.toggle('sdx-arw', ang !== null);
    try { if (tutActive() && (bdOn || ownOn || (tutIdx() === 3 && (!I || (ang !== null && I.d > 6))))) { el.classList.remove('show'); return; } } catch (e) {}   /* [S374] 教學的方向提示出現時，探測器提示條讓位，畫面上只留一個方向 */
    /* [S103] 走路抖動：iframe 每 120ms 送一次 detInfo，原本每次都重寫 innerHTML（→ MutationObserver → Intl.Segmenter 斷詞 → 版面重算），和 3D 畫面搶同一條主執行緒。文字沒變時只轉箭頭，不碰 DOM 結構 */
    const dk = (ang === null ? 'n|' : 'a|') + txt, nowT = performance.now();
    if (el.dataset.dk === dk && el.firstChild) { const ar = el.firstChild; if (ang !== null && ar.style) ar.style.transform = 'rotate(' + ang.toFixed(2) + 'rad)'; if (nowT - (el._pt || 0) > 1000) { el._pt = nowT; placeTop(el); } }
    else {
      el.dataset.dk = dk; el._pt = nowT;
      el.innerHTML = '<span class="sdx-ar" style="' + (ang === null ? 'display:none' : 'transform:rotate(' + ang.toFixed(2) + 'rad)') + '"><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 3 L19 20 L12 16 L5 20 Z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg></span><span class="sdx-tx">' + txt + '</span>';
      placeTop(el);
    }
    el.classList.add('show');
  }
  // [P28b] 操作提示（取代前面的長說明）：在小鎮畫面上依目前進度顯示下一步，並讓對應按鈕閃一下
  function coachTick(show) {   // [P28b/P28d] 只讓「現在該按的按鈕」閃一下；文字說明統一放在上方任務卡（taskNow）
    try {
      document.body.classList.toggle('noseed', seedsGet().length === 0);
      const sh = $('#sheet'), busy = sh && !sh.hidden, bd = $('#btnDet'), bm = document.querySelector('.sdx-go.big');
      if (!show || TN.on || busy) { bd && bd.classList.remove('sdx-pulse'); bm && bm.classList.remove('sdx-pulse'); if (!DETS.on && !TN.on) spotHint(false); return; }
      const n = seedsGet().length;
      bd && bd.classList.toggle('sdx-pulse', n === 0 && !DETS.on); bm && bm.classList.toggle('sdx-pulse', n > 0);
      if (!DETS.on) spotHint(false);
      renderGuide();
    } catch (e) {}
  }
  function detInit() {
    const db = $('#dockbar'), bm = $('#btnMain'); if (!db || !bm || $('#btnDet')) return;
    const b = document.createElement('button'); b.id = 'btnDet'; b.type = 'button'; b.className = 'btn btn-block sdx-det'; b.textContent = '探測器已關閉'; b.setAttribute('aria-pressed', 'false'); b.hidden = true;
    bm.insertAdjacentElement('afterend', b); b.addEventListener('click', () => { if (tutActive() && tutIdx() < 2) { try { toast('先走走看，等等再教你', 'warn', 2200); } catch (x) {} return; } if (S.tutDone && !DETS.on && (DETS.en == null ? 1 : DETS.en) < DET_MIN) { toast('電量還不夠，再充一下', '', 1800); return; } sfx.tap(); detSet(!DETS.on); });
    if (!$('#bandRow')) { const row = document.createElement('div'); row.id = 'bandRow'; row.className = 'bandrow'; row.hidden = true; row.setAttribute('role', 'group'); row.setAttribute('aria-label', '聽法');
      row.innerHTML = BANDS.map((n, i) => '<button type="button" data-b="' + i + '" data-s="' + n.slice(0, 2) + '" aria-label="' + n + '">' + n + '</button>').join(''); db.parentNode.insertBefore(row, db); row.addEventListener('click', e => { const x = e.target.closest('button[data-b]'); if (x) bandSet(+x.getAttribute('data-b')); }); }
  }
  setInterval(() => {
    try { detInit(); const b = $('#btnDet'); if (!b) return; const show = U.m === 1 && S.started && !S.ended && $('#lsOv') && $('#lsOv').hidden && !!CODEX.cfg && !(tutActive() && tutIdx() < 2); if (b.hidden === show) b.hidden = !show; if (!show && DETS.on) detSet(false); detTick(); coachTick(show); gardenPill(); if (DETS.on && !TN.on && TNC.near && !(TNC.cool[TNC.near] > Date.now())) tnOpen(TNC.near); } catch (e) {}
  }, 600);
  /* ═════════ [P86] 分享與探索（P09）：走近別人公開的聲音花→出現小卡，留「喜歡／有趣／驚喜」；走近自己的花→改公開／私人、移除（都要再按一次確認）。town3d 送 plantNear，伺服器 /react /plantpub /plantdel ═════════ */
  const FC = { cur: null, rx: {}, ask: '', askT: 0, el: null };
  function fcOk() { return U.m === 1 && S.started && !S.ended && document.body.classList.contains('ufull') && !document.body.classList.contains('tut') && !document.body.classList.contains('cine') && !(typeof TN !== 'undefined' && TN.on) && !(typeof TR !== 'undefined' && TR.open); }
  function fcEl() { if (FC.el) return FC.el; const el = document.createElement('div'); el.id = 'flwCard'; el.hidden = true; document.body.appendChild(el);
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fcAct(b.getAttribute('data-a'), b.getAttribute('data-k')); }); return (FC.el = el); }
  function fcPlace() { const f = $('#uFrame'), el = FC.el; if (!f || !el) return; const r = f.getBoundingClientRect(); if (r.width < 40) return; el.style.left = (r.left + 16) + 'px'; el.style.width = (r.width - 32) + 'px'; if (matchMedia('(orientation:portrait) and (max-width:600px)').matches) { el.style.top = 'auto'; const dp = $('#dpad'), dq = dp && !dp.hidden ? dp.getBoundingClientRect() : null, sb = dq && dq.top > r.top + 100 ? dq.top : r.bottom; el.style.bottom = Math.round(innerHeight - sb + 8) + 'px'; }   /* [S20b] 以方向鍵列上緣（實際看得到的場景底）為準 */ else { el.style.bottom = 'auto'; el.style.top = Math.round(r.top + 104) + 'px'; } }   /* [S20] 直拿：好友小卡貼場景底部，不蓋方向鍵 */   /* [P89] 小卡放畫面上方（原本在下方會蓋住 Ping 與方向鍵）：熱鬧度膠囊下方、不擋角色 */
  function fcRender() {
    const el = fcEl(), c = FC.cur; if (c && c.mine && !FC.open) { el.hidden = true; return; }   /* [P106] 自己剛種的花不再自動彈出小卡（和署名、提示疊在一起） */
    if (!c || c.id < 0 || !fcOk()) { if (!c || c.id < 0) { FC.t0 = 0; FC.id0 = null; FC.gone = false; } el.hidden = true; return; }
    { const tn = Date.now();   /* [P91] 一次只出現一個提示：走近停 1.2 秒才出小卡、自己的花 7 秒後自動收起（走開再回來才會再出現）、走動中不跳出來 */
      if (FC.id0 !== c.id) { FC.t0 = tn; FC.id0 = c.id; FC.gone = false; FC.open = null; }
      if (FC.gone) { el.hidden = true; return; }
      if (tn - FC.t0 < 300) { el.hidden = true; clearTimeout(FC.tm); FC.tm = setTimeout(fcRender, 350 - (tn - FC.t0)); return; }   /* [P92] ToolTip：靠近 0.3 秒自動跳出一行短提示，點一下才展開操作 */
      if (FC.open !== c.id) {
        if (tn - FC.t0 > 4300) { FC.gone = true; el.hidden = true; return; } clearTimeout(FC.tm); FC.tm = setTimeout(fcRender, 4350 - (tn - FC.t0));
        const tt = c.mine ? '我的聲音花' : (c.nm ? c.nm + ' 的聲音花' : '別人的聲音花'), h1 = '<button type="button" class="fcTip" data-a="open"><b>' + tt + '</b><span>點一下，看看能做什麼</span></button>';
        if (el.getAttribute('data-h') !== h1) { el.setAttribute('data-h', h1); el.innerHTML = h1; } el.classList.add('tip'); fcPlace(); el.hidden = false; return; }
      el.classList.remove('tip'); if (!FC.openT) FC.openT = tn;
      if (c.mine && !FC.ask) { if (tn - FC.openT > 8000) { FC.gone = true; FC.openT = 0; el.hidden = true; return; } clearTimeout(FC.tm); FC.tm = setTimeout(fcRender, 8100 - (tn - FC.openT)); } }
    let h;
    if (c.mine) {
      const pubNow = c.pub !== 0, a1 = FC.ask === 'pub', a2 = FC.ask === 'del', rx = c.rx || {}, tot = (rx.l || 0) + (rx.f || 0) + (rx.w || 0);
      h = '<div class="fcT"><b>我的聲音花</b><span>' + (pubNow ? '公開中' + (tot ? '　收到 ' + tot + ' 個回應' : '') : '私人，只有你看得到') + '</span></div><div class="fcB">' +
        (pubNow ? '<button type="button" data-a="priv">' + '設成私人' + '</button>' : '<button type="button" class="pri" data-a="pub">' + (a1 ? '再按一次，就能公開給所有玩家聽。' : '公開給所有玩家') + '</button>') +
        '<button type="button" data-a="del">' + (a2 ? '再按一次，就會移除這朵花。' : '移除') + '</button></div>';
    } else {
      const rx = c.rx || {}, my = FC.rx[c.id] || '', mk = (k, t) => '<button type="button" data-a="rx" data-k="' + k + '" class="' + (my === k ? 'on' : '') + '">' + t + (rx[k] ? ' ' + rx[k] : '') + '</button>';
      h = '<div class="fcT"><b>' + (c.nm ? c.nm + ' 的聲音花' : '別人的聲音花') + '</b><span>聽聽這朵花的聲音，留下一個回應吧！</span></div><div class="fcB">' + mk('l', '喜歡') + mk('f', '有趣') + mk('w', '驚喜') + '</div>';
    }
    if (el.getAttribute('data-h') !== h) { el.setAttribute('data-h', h); el.innerHTML = h; try { placeTalk(); } catch (e) {} }
    fcPlace(); el.hidden = false;
  }
  async function fcAct(a, k) {
    const c = FC.cur; if (a === 'open') { if (c) { FC.open = c.id; FC.openT = 0; fcRender(); } return; } if (!c || !NET.on || !NET.joined) return; const now = Date.now();
    if (a === 'rx') { const j = await netPost('/react', { pid: NET.pid, id: c.id, k }); if (j && j.ok) { FC.rx[c.id] = k; c.rx = j.rx; toast('收到你的回應了', '', 1600); } else toast('目前無法回應這朵花。', 'warn', 1800); fcRender(); return; }
    if (a === 'pub') { if (FC.ask !== 'pub') { FC.ask = 'pub'; FC.askT = now; fcRender(); return; } FC.ask = ''; const j = await netPost('/plantpub', { pid: NET.pid, id: c.id, pub: 1 }); if (j && j.ok) { c.pub = 1; toast('公開了，走近就聽得到', '', 2200); } else toast('沒有成功，再試一次', 'warn', 2000); fcRender(); return; }
    if (a === 'priv') { const j = await netPost('/plantpub', { pid: NET.pid, id: c.id, pub: 0 }); if (j && j.ok) { c.pub = 0; c.rx = { l: 0, f: 0, w: 0 }; toast('設成私人了', '', 1800); } else toast('沒有成功，再試一次', 'warn', 2000); fcRender(); return; }
    if (a === 'del') { if (FC.ask !== 'del') { FC.ask = 'del'; FC.askT = now; fcRender(); return; } FC.ask = ''; const j = await netPost('/plantdel', { pid: NET.pid, id: c.id }); if (j && j.ok) { toast('移除了', '', 1600); FC.cur = null; } else toast('沒有成功，再試一次', 'warn', 2000); fcRender(); }
  }
  setInterval(() => { if (FC.ask && Date.now() - FC.askT > 4000) { FC.ask = ''; try { fcRender(); } catch (e) {} } try { if (FC.cur && FC.cur.id >= 0) fcRender(); } catch (e) {} }, 700);
  window.addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'plantNear') { if (!FC.cur || FC.cur.id !== d.id) FC.ask = ''; FC.cur = d.id >= 0 ? d : null; try { fcRender(); } catch (x) {} } });
  window.addEventListener('message', e => {
    const d = e.data;
    /* [S438] 手機這邊已關閉、小鎮卻還當作開著（兩邊不同步）：補送一次「關閉」，並記錄 */
    if (d && ((d.tunein === 'detInfo' && !DETS.on && Date.now() - (DETS.offAt || 0) > 900) || d.tunein === 'ballLeak')) {
      if (!DETS.on) toTown({ tunein: 'det', on: false });
      if (Date.now() - (DETS.logAt || 0) > 5000) { DETS.logAt = Date.now(); try { netPost('/detlog', { pid: NET.pid, m: (d.tunein === 'detInfo' ? 'desync' : 'ball ' + d.id + ' got' + d.got) + ' on' + (DETS.on ? 1 : 0) + ' off' + (DETS.offAt ? Math.round((Date.now() - DETS.offAt) / 1000) + 's' : '-') + ' tn' + (TN.on ? 1 : 0) + ' tut' + (tutActive() ? 1 : 0) }); } catch (x) {} }
      return;
    }
    if (d && d.tunein === 'detInfo') { DETS.info = d; const hr = (CODEX.cfg && CODEX.cfg.hear) || 14; if (DETS.on && d.left > 0 && d.d >= 0) { if (d.d <= hr && !DETS.near) { DETS.near = true; dtFound(); } else if (d.d > hr + 3) DETS.near = false; } detHint(); return; } if (d && d.tunein === 'spotShared') { if (TN.on && TN.id === d.id && tnEl) { const s = tnEl.querySelector('.tn-sub'); s.textContent = '一起抓，你也收得到。'; try { popEl(s, 'bump'); } catch (x) {} } return; } if (d && d.tunein === 'spotGone') { toast('被別的玩家收走了，找下一個', '', 2600); return; } if (d && d.tunein === 'spotHop') { toast('它跳走了！再靠近一次就抓得到', '', 2600); return; } if (!d || d.tunein !== 'spotNear') return; TNC.near = d.on ? d.id : null; clearTimeout(TNC.offTm); if (d.on && DETS.on) tnOpen(d.id); else if (TN.on) { TNC.offTm = setTimeout(() => { if (TNC.near || !TN.on) return; const oid = TN.id; tnClose(); if (oid) TNC.cool[oid] = Math.max(TNC.cool[oid] || 0, Date.now() + 1500); detHint(); }, 1200); } else detHint();   /* [S172] 調頻中走出一點點距離不立刻關：離開超過 1.2 秒才關，關掉後 1.5 秒內不會又彈出來（原本在邊界會開開關關＋嗶嗶震動） */
  });
  const TSND = { sl: {}, rain: null, out: null, t: 0 };
  /* [S72] 一輪結束／再玩一次／3D 小鎮停止回報時：把所有還在循環的聲音（收集聲音的花、雨聲、合奏、風浪底）一次關乾淨，不會有「叮叮叮」留著。
     以前只有 3D 小鎮每 150 ms 送來的名單決定誰該響；小鎮暫停或被卸掉後沒人再送名單，舊的循環就一直響下去 */
  function sndClearAll(why) {
    try { Object.keys(TSND.sl).forEach(k => { const s = TSND.sl[k]; try { s.g.gain.cancelScheduledValues(AC.currentTime); s.g.gain.setTargetAtTime(0, AC.currentTime, .08); } catch (x) {} setTimeout(() => { try { SYN.halt(s.slot); s.g.disconnect(); } catch (x) {} }, 400); delete TSND.sl[k]; }); } catch (x) {}
    try { if (TSND.rain) { const r = TSND.rain; TSND.rain = null; r.g.gain.setTargetAtTime(0, AC.currentTime, .15); setTimeout(() => { try { r.s.stop(); r.g.disconnect(); } catch (x) {} }, 800); } } catch (x) {}
    try { ENS.tier = 0; ENS.nextB = 0; ENS.nextQ = 0; ENS.on = false; ENS.act = null; ENS.sig = ''; if (ENS.out && AC) { ENS.out.gain.cancelScheduledValues(AC.currentTime); ENS.out.gain.setTargetAtTime(0.0001, AC.currentTime, .1); } } catch (x) {}
    try { if (LV && LV.loop) { clearInterval(LV.loop); LV.loop = null; } SYNP.stop(); } catch (x) {}
  }
  setInterval(() => { try { if (Object.keys(TSND.sl).length && Date.now() - TSND.t > 2500) sndClearAll('watchdog'); } catch (x) {} }, 1000);   /* 看門狗：2.5 秒沒收到小鎮的名單，就把留著的聲音收掉 */
  window.addEventListener('message', e => {
    const d = e.data; if (!d || d.tunein !== 'snd') return; if (S.ended || S.ending || !S.started) { if (d.list) sndClearAll('late'); return; }   /* [S72] 結算中／沒在玩：晚到的名單不再生出聲音 */
    let ok = false; try { ok = !!(A.init() && AC); } catch (x) {} if (!ok) return;
    try { if (AC.state === 'suspended') AC.resume(); SYN.bind(AC); } catch (x) {}
    if (!TSND.out) { TSND.out = AC.createGain(); TSND.out.gain.value = 1.5; try { const cp = AC.createDynamicsCompressor(); cp.threshold.value = -10; cp.knee.value = 10; cp.ratio.value = 5; cp.attack.value = .004; cp.release.value = .2; TSND.out.connect(cp); cp.connect(AC.destination); } catch (e) { TSND.out.connect(AC.destination); } try { WXA.tap(TSND.out, true); } catch (e) {} }   /* [P110] 收集用的聲音再大聲一點，加壓縮器防破音 */
    if (d.list) {
      TSND.t = Date.now(); const seen = {};
      d.list.forEach(it => { seen[it.id] = 1; let s = TSND.sl[it.id]; if (!s) { const g = AC.createGain(); g.gain.value = 0; g.connect(TSND.out); let dst = g, f = null, pn = null; if (it.pan !== undefined && AC.createStereoPanner) { pn = AC.createStereoPanner(); pn.connect(g); dst = pn; } if (it.lp) { f = AC.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = .7; f.frequency.value = it.lp; f.connect(dst); dst = f; } s = TSND.sl[it.id] = { g, f, pn, slot: {} }; try { SYN.loop(it.k, dst, s.slot); } catch (x) {} } const tune = TN.on && it.id === 'sp_' + TN.id; if (s.pn && it.pan !== undefined) s.pn.pan.setTargetAtTime(it.pan, AC.currentTime, .1); if (s.f && it.lp) s.f.frequency.setTargetAtTime(tune ? tnLp(TN.c) : it.lp, AC.currentTime, .25); s.tg = tune ? tnGain(TN.c) : it.g; s.sp = it.id.indexOf('sp_') === 0; s.lk = !!it.lk; focusTick(); });
      Object.keys(TSND.sl).forEach(k => { if (!seen[k]) { const s = TSND.sl[k]; try { SYN.halt(s.slot); s.g.disconnect(); } catch (x) {} delete TSND.sl[k]; } });
    }
    if (d.ev === 'appear') {   /* Ping 出現：三顆上行的亮晶晶小音 */
      const t0 = AC.currentTime + .02;[659, 880, 1175].forEach((f, i) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.value = f; const t = t0 + i * .09; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32, t + .015); g.gain.exponentialRampToValueAtTime(.001, t + .55); o.connect(g); g.connect(TSND.out); o.start(t); o.stop(t + .6); });
    }
    if (d.ev === 'bird' || d.ev === 'splash') EVD.until = performance.now() + 1800;   /* [S111] 事件音出現時背景音樂短暫退下 */
    if (d.ev === 'bird') { const g = AC.createGain(); g.gain.value = 1.7; g.connect(TSND.out); const s = {}; try { SYN.loop('bird', g, s); setTimeout(() => SYN.halt(s), 60); setTimeout(() => { s.on = false; SYN.loop('bird', g, s); setTimeout(() => SYN.halt(s), 60); }, 700); } catch (x) {} }
    if (d.ev === 'splash') {   /* [S14] 魚跳出水／落水：一小撮水聲＋一顆五聲音階的「噗」 */
      const t0 = AC.currentTime + .01, gv = Math.max(.05, Math.min(1, d.g == null ? .5 : d.g)), fq = [523.25, 587.33, 659.25, 783.99, 880][(d.n | 0) % 5];
      try { const n = Math.floor(AC.sampleRate * .22), nb = AC.createBuffer(1, n, AC.sampleRate), ch = nb.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n); const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); src.buffer = nb; f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = .8; g.gain.setValueAtTime(.22 * gv, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + .22); src.connect(f); f.connect(g); g.connect(TSND.out); src.start(t0); } catch (x) {}
      try { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(fq * 1.5, t0); o.frequency.exponentialRampToValueAtTime(fq, t0 + .1); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.2 * gv, t0 + .012); g.gain.exponentialRampToValueAtTime(.001, t0 + .42); o.connect(g); g.connect(TSND.out); o.start(t0); o.stop(t0 + .45); } catch (x) {}
    }
    if (d.ev === 'exp1') {   /* [S445] 實驗一號被撞倒／爬起來的聲音（同 Unity bump.wav／getup.wav） */
      const k = d.n === 'getup' ? 'getup' : 'bump', E = TSND.exp || (TSND.exp = {}), go = b => { try { const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = b; s.playbackRate.value = .94 + Math.random() * .14; g.gain.value = .55; s.connect(g); g.connect(TSND.out); s.start(); } catch (x) {} };
      if (E[k]) go(E[k]); else fetch('audio/exp1_' + k + '.mp3?v=2').then(r => r.arrayBuffer()).then(ab => new Promise((ok, no) => AC.decodeAudioData(ab, ok, no))).then(b => { E[k] = b; go(b); }).catch(() => {});
    }
    if (d.ev === 'rain') {
      if (false && d.on && !TSND.rain) {   /* [S114] 天氣的雨聲底（嘩嘩的雜訊）整個拿掉，只留雨的畫面 */ const g = AC.createGain(); g.gain.value = .0; g.connect(TSND.out); const s = {}; try { const n = AC.sampleRate * 2, nb = AC.createBuffer(1, n, AC.sampleRate), ch = nb.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1; const src = AC.createBufferSource(), f = AC.createBiquadFilter(), v = AC.createGain(); src.buffer = nb; src.loop = true; f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = .4; v.gain.value = .17; src.connect(f); f.connect(v); v.connect(g); src.start(); s.stop = () => { try { src.stop(); } catch (y) {} }; } catch (x) {} g.gain.setTargetAtTime(.8, AC.currentTime, .8); TSND.rain = { g, s }; }
      if (!d.on && TSND.rain) { const r = TSND.rain; TSND.rain = null; r.g.gain.setTargetAtTime(0, AC.currentTime, .6); setTimeout(() => { try { r.s.stop(); r.g.disconnect(); } catch (x) {} }, 2500); }
    }
  });
  /* [P119] 收納工具列：直式時，任務提示（#guide）搬進下方工具列，和「種花」「探測器」同一張卡；右上小鈕可收合（教學中自動展開） */
  setInterval(() => {
    try {
      const db = $('#dockbar'), g = $('#guide'), mw = $('#mapWrap'); if (!db || !g || !mw) return;
      const want = document.body.classList.contains('ufull') && matchMedia('(orientation:portrait)').matches;
      if (want && g.parentNode !== db) db.insertBefore(g, db.firstChild);
      else if (!want && g.parentNode === db && mw.parentNode) mw.parentNode.insertBefore(g, mw);
      let tg = $('#trayTg');
      if (want && !tg) {
        tg = document.createElement('button'); tg.id = 'trayTg'; tg.type = 'button'; tg.setAttribute('aria-label', '收合工具列'); tg.setAttribute('aria-expanded', 'true');
        tg.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        tg.addEventListener('click', () => { const m = db.classList.toggle('min'); tg.setAttribute('aria-expanded', String(!m)); tg.setAttribute('aria-label', m ? '展開工具列' : '收合工具列'); try { sessionStorage.setItem('tunein.tray', m ? '1' : '0'); } catch (e) {} });
        db.appendChild(tg); try { if (sessionStorage.getItem('tunein.tray') === '1') db.classList.add('min'); } catch (e) {}
      }
      if (tg) tg.hidden = !want;
      if (document.body.classList.contains('tut')) db.classList.remove('min');
    } catch (e) {}
  }, 500);
  /* ═════════ [P89] 小鎮合奏：種下的聲音種類（伺服器 garden.kinds）越多，伴奏一層層加進來 ≥2 種＝節拍、≥4 種＝低音、≥6 種＝和弦；
     手機和 Unity 都以「牆鐘每 4 秒」為一格（Date.now()%4000），所以不同裝置的節拍會對在一起（誤差＝裝置時鐘差，通常 <50ms）。
     全用 Web Audio 合成，音量很小（不蓋過花的聲音）；只在小鎮畫面且已按「開始」時播放 ═════════ */
  /* [P117] 真實資料 → 聲音：全部用 window.__env（0–1）＋__envRaw。溫度→音高±1 半音；濕度→回音；風→風聲底；PM2.5／雲量→悶；紫外線→亮；地震→低咚（P100）。收集的聲音（TSND）也走回音，並依 PFX 對焦時降低天氣層 */
  const WXA = {
    k: 1, rv: null, wet: null, wg: null, lg: null, bp: null,
    env() { return window.__env || {}; },
    pf() { return (typeof PFX !== 'undefined' && PFX.v) || 0; },
    init() {
      if (this.rv || !AC) return; const sr = AC.sampleRate, n = Math.floor(sr * 1.7), ib = AC.createBuffer(2, n, sr);
      for (let c = 0; c < 2; c++) { const d = ib.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
      this.rv = AC.createConvolver(); this.rv.buffer = ib; this.wet = AC.createGain(); this.wet.gain.value = 0; this.rv.connect(this.wet); this.wet.connect(AC.destination);
      const nb = AC.createBuffer(1, sr * 2, sr), ch = nb.getChannelData(0); let b = 0; for (let i = 0; i < ch.length; i++) { b = b * .96 + (Math.random() * 2 - 1) * .1; ch[i] = b * 3; }
      const src = AC.createBufferSource(); src.buffer = nb; src.loop = true; this.bp = AC.createBiquadFilter(); this.bp.type = 'bandpass'; this.bp.frequency.value = 520; this.bp.Q.value = .6;
      this.wg = AC.createGain(); this.wg.gain.value = 0; this.lg = AC.createGain(); this.lg.gain.value = 0; const lfo = AC.createOscillator(); lfo.frequency.value = .13; lfo.connect(this.lg); this.lg.connect(this.wg.gain);
      src.connect(this.bp); this.bp.connect(this.wg); this.pn = AC.createStereoPanner ? AC.createStereoPanner() : AC.createGain(); this.wg.connect(this.pn); this.pn.connect(AC.destination);   /* [P132] 風聲底不再啟動 */
      { const wb = AC.createBuffer(1, sr * 2, sr), wd0 = wb.getChannelData(0); for (let i = 0; i < wd0.length; i++) wd0[i] = Math.random() * 2 - 1; const rs = AC.createBufferSource(); rs.buffer = wb; rs.loop = true; const hp = AC.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200; this.rg = AC.createGain(); this.rg.gain.value = 0; rs.connect(hp); hp.connect(this.rg); this.rg.connect(AC.destination); }   /* [P132] 不啟動 */   /* [P127] 雨聲底：高頻白噪音 */
      { const ws = AC.createBufferSource(); ws.buffer = nb; ws.loop = true; ws.playbackRate.value = .6; const lp2 = AC.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 650; const hp2 = AC.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 170; this.wvg = AC.createGain(); this.wvg.gain.value = 0; const lf2 = AC.createOscillator(), lg2 = AC.createGain(); lf2.frequency.value = .09; lg2.gain.value = .5; lf2.connect(lg2); lg2.connect(this.wvg.gain); ws.connect(hp2); hp2.connect(lp2); lp2.connect(this.wvg); this.wvg.connect(AC.destination); }   /* [P132] 轟鳴聲根因：lg2=.5 的 LFO 直接加在 wvg.gain，gk=0 也擋不住；整層不再啟動 */   /* [P126] 浪聲底：慢速低通噪音，約 11 秒一波 */
    },
    tap(node, spot) { if (!AC) return; this.init(); const s = AC.createGain(); s.gain.value = spot ? .5 : 1; node.connect(s); s.connect(this.rv); },
    tick() {
      if (!AC) return; this.init(); const e = this.env(), t = AC.currentTime, rh = e.rh != null ? e.rh : .55, at = e.at != null ? e.at : .55, uv = e.uv != null ? e.uv : .5, wd = e.wd != null ? e.wd : .3, pm = e.pm || 0, cl = e.cl || 0, pf = this.pf(), gk = 0;   /* [P131] 背景雜聲（風／雨／浪／底噪）全拿掉，只留收集到的聲音與合奏 */   /* [P130] 首頁／結算頁不放環境底噪 */
      this.k = Math.pow(2, (at - .55) * 2 / 12);
      const nt = e.nt || 0, mn = e.mn != null ? e.mn : .5, wave = e.wv != null ? e.wv : .2, dull = Math.min(1, Math.max(pm, cl * .5) + nt * .22); if (ENS.lp) ENS.lp.frequency.setTargetAtTime(Math.max(2200, (13000 - 10500 * dull) * (.85 + .3 * uv + nt * mn * .25)), t, .5);   /* [P126] 夜晚更柔、滿月夜稍亮 */
      if (this.wvg) this.wvg.gain.setTargetAtTime(wave * .05 * (1 - .95 * pf) * gk, t, .6);   /* [P126] 海邊浪高→遠遠的浪聲 */
      try { if (this.pn && this.pn.pan) this.pn.pan.setTargetAtTime(Math.sin((e.wdr != null ? e.wdr : .25) * 2 * Math.PI) * .7, t, 1.2); } catch (x) {}   /* [P127] 風向：東風偏右耳、西風偏左耳 */
      if (this.rg) this.rg.gain.setTargetAtTime(Math.min(.12, (e.rn || 0) * .2) * (1 - .95 * pf) * gk, t, .6);   /* [P127] 降水量→雨打葉子的細沙沙聲 */
      this.wet.gain.setTargetAtTime((Math.max(.12, (rh - .35) * 1.1) + nt * .15) * (1 - .4 * pf), t, .6);   /* [P126] 夜裡回音多一點 */
      const wv = Math.max(0, (wd - .15) * .2) * (1 - .95 * pf) * gk; this.wg.gain.setTargetAtTime(wv, t, .5); this.lg.gain.setTargetAtTime(wv * .7, t, .5); this.bp.frequency.setTargetAtTime(380 + 600 * wd, t, .5);
    },
    say() { const e = this.env(); if ((e.qk || 0) > .02) return '地底有一聲咚'; if ((e.nt || 0) > .7) return (e.mn || 0) > .7 ? '夜深了，月亮很亮' : '夜深了，聲音變柔'; if ((e.rn || 0) > .08) return (e.rn || 0) > .5 ? '雨下得大，嘩嘩的' : '細雨沙沙，落在葉子上'; if ((e.wd || 0) > .3) { const d = (e.wdr || 0) * 360; return d > 20 && d < 70 ? '東北風，涼涼的' : d >= 70 && d < 160 ? '東風吹來' : d >= 160 && d < 250 ? '南風，暖暖的' : d >= 250 && d < 340 ? '西風，吹過屋頂' : '北風，涼涼的'; } if ((e.wv || 0) > .5) return '海邊浪大，遠遠有浪聲'; if ((e.pm || 0) > .6) return '空氣悶，聲音也悶'; if ((e.wd || 0) > .5) return '風大，多了風聲'; if ((e.rh || 0) > .8) return '空氣潮，回音多'; if ((e.at || .55) < .3) return '天冷，聲音偏低'; if ((e.at || .55) > .8) return '天熱，聲音偏高'; if ((e.pm || 0) < .15) return '空氣乾淨，聲音亮'; return ''; }
  };
  window.__wxa = WXA;
  const ENS = { tier: 0, out: null, nextK: 0, tm: 0, on: false };
  /* [P97] 104 BPM、4 小節一輪、C 大調五聲；7 層依 Strudel 稿：種類數 1..7 依序加入 樹→木魚→波波→電報→顫音琴→泡泡→八音盒 */
  function ensTier(k) { return Math.max(0, Math.min(12, k | 0)); }   /* [P122] 7→12 層 */
  const NS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }, nHz = n => { const m = /^([a-g])(\d)$/.exec(n); return m ? 440 * Math.pow(2, (NS[m[1]] + (m[2] - 4) * 12 - 9) / 12) : 0; };
  function barEv(str) {   // 一小節字串 "[~ c4 ~ c4]" → [{at 0..1, dur, notes[]}]
    const out = []; let i = 0;
    function seqInner() { const items = []; while (i < str.length && str[i] !== ']') { const ch = str[i]; if (ch === ' ') { i++; continue; } if (ch === '[') { i++; items.push({ sub: seqInner() }); i++; } else { let j = i; while (j < str.length && str[j] !== ' ' && str[j] !== ']' && str[j] !== '[') j++; items.push({ tok: str.slice(i, j) }); i = j; } } return items; }
    const walk = (items, t0, w) => { items.forEach((it, n) => { const a0 = t0 + w * n / items.length, ww = w / items.length; if (it.sub) walk(it.sub, a0, ww); else if (it.tok && it.tok !== '~') out.push({ at: a0, dur: ww, notes: it.tok.split(',').map(nHz).filter(Boolean) }); }); };
    i = 0; if (str[0] === '[') i = 1; walk(seqInner(), 0, 1); return out;
  }
  const BP = 60000 / 104, BAR = BP * 4;
  /* [S58] 種下什麼聲音，合奏就加那個聲音的聲部（以前是依「種了幾種」照順序加：種鳥叫卻顯示「樹的低音」）。沒有自己聲部的聲音，借最像的一個 */
  const KL = { owl: 'tree', fire: 'soil', drop: 'grass', clock: 'mush', chime: 'petal', odd3: 'weed', bell: 'cloud', cricket: 'cri', chick: 'chk', wind: 'wnd', down4: 'whl', down5: 'dew', bird: 'bird', frog: 'frog', rain: 'rain', sea: 'sea', down1: 'dew', down2: 'tree', down3: 'whl', odd1: 'frog', odd2: 'wnd', odd4: 'petal', odd5: 'mush' };
  const ENL = [   // [層, 每小節四拍字串×4]
    ['tree', ['c2 ~ g2 ~', 'a1 ~ e2 ~', 'f2 ~ c3 ~', 'g1 ~ d2 ~']],
    ['soil', ['~ c4 ~ c4', '~ c4 ~ c4', '~ d4 ~ d4', '~ c4 g4 ~']],
    ['grass', ['~ ~ e6 ~', '~ ~ ~ g6', '~ ~ a6 ~', '~ ~ ~ c7']],
    ['mush', ['~ [g4 a4] ~ ~', '~ ~ [e4 g4] ~', '~ [a4 c5] ~ ~', '~ ~ [g4 e4] ~']],
    ['petal', ['e5,g5 ~ ~ ~', '~ ~ c5,e5 ~', 'f5,a5 ~ ~ ~', '~ ~ d5,g5 ~']],
    ['weed', ['~ ~ ~ [g6 a6]', '~ ~ ~ ~', '~ ~ ~ [a6 c7]', '~ ~ ~ ~']],
    ['cloud', ['g5 ~ a5 g5', 'e5 ~ ~ ~', 'a5 ~ g5 e5', 'd5 ~ c5 ~']],
    ['cri', ['~ ~ g6 g6', '~ ~ ~ ~', '~ ~ e6 e6', '~ ~ ~ ~']],   /* [P122] 新五層：蟲鳴／小雞／風／鯨歌／露珠 */
    ['chk', ['~ ~ ~ c6', '~ e6 ~ ~', '~ ~ ~ g6', 'a6 ~ ~ ~']],
    ['wnd', ['g3,d4 ~ ~ ~', '~ ~ ~ ~', 'e3,b3 ~ ~ ~', '~ ~ ~ ~']],
    ['whl', ['c3 ~ ~ ~', '~ ~ ~ ~', 'g2 ~ ~ ~', '~ ~ ~ ~']],
    ['dew', ['~ [c6 e6] ~ ~', '~ ~ ~ ~', '~ [d6 g6] ~ ~', '~ ~ ~ ~']],
    /* [S58] 新增：鳥／青蛙／雨／海浪各一個聲部，全在同一個 C 五聲音階、同一個節拍裡，疊起來一定合 */
    ['bird', ['~ [e6 g6] ~ ~', '~ ~ ~ ~', '~ [a6 g6] ~ ~', '~ ~ [e6 ~] ~']],
    ['frog', ['c3 ~ ~ c3', '~ ~ ~ ~', 'g2 ~ ~ g2', '~ ~ ~ ~']],
    ['rain', ['c6 ~ e6 ~', '~ g6 ~ c6', 'e6 ~ a6 ~', '~ g6 ~ e6']],
    ['sea', ['e3,b3 ~ ~ ~', '~ ~ ~ ~', 'c3,g3 ~ ~ ~', '~ ~ ~ ~']]
  ].map(l => ({ id: l[0], bars: l[1].map(barEv) }));
  function ensVoice(id, t, f, dur) { f *= WXA.k;
    const o = AC.createOscillator(), g = AC.createGain(); let type = 'sine', v = .1, d = .2, f0 = f, ff = null;
    if (id === 'tree') { type = 'triangle'; v = .2; d = .24; ff = 760; } else if (id === 'soil') { type = 'triangle'; v = .08; d = .07; ff = 1300; f = 1000 + (f - 261) * .3; f0 = f; }
    else if (id === 'grass') { v = .1; d = .08; f0 = f * .5; } else if (id === 'mush') { v = .12; d = .1; } else if (id === 'petal') { v = .07; d = .38; ff = 1900; }
    else if (id === 'weed') { v = .06; d = .07; f0 = f * .7; }
    else if (id === 'cri') { v = .05; d = .05; f0 = f * .8; } else if (id === 'chk') { v = .07; d = .06; f0 = f * .6; } else if (id === 'wnd') { type = 'triangle'; v = .05; d = .9; ff = 900; }
    else if (id === 'bird') { v = .05; d = .14; f0 = f * 1.3; ff = 5200; } else if (id === 'frog') { v = .1; d = .13; f0 = f * .6; ff = 700; } else if (id === 'rain') { v = .035; d = .05; ff = 6500; } else if (id === 'sea') { type = 'triangle'; v = .05; d = 1.3; ff = 600; }
    else if (id === 'whl') { v = .12; d = .8; f0 = f * 1.2; ff = 520; } else if (id === 'dew') { v = .06; d = .32; ff = 4000; } else { v = .11; d = .2; }
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f0 !== f) o.frequency.exponentialRampToValueAtTime(f, t + .04);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + d);
    let n = o; if (ff) { const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = ff; o.connect(lp); n = lp; } n.connect(g); g.connect(ENS.out); o.start(t); o.stop(t + d + .05);
    if (id === 'mush' || id === 'cloud' || id === 'dew') { const o2 = AC.createOscillator(), g2 = AC.createGain(); o2.type = 'sine'; o2.frequency.value = f * (id === 'cloud' ? 3 : id === 'dew' ? 2.01 : 2); g2.gain.setValueAtTime(v * .3, t); g2.gain.exponentialRampToValueAtTime(.0008, t + d * .6); o2.connect(g2); g2.connect(ENS.out); o2.start(t); o2.stop(t + d); }
  }
  function ensSched() {
    if (!ENS.tier || !ENS.on || document.hidden) return; let ok = false; try { ok = !!(A.init() && AC); } catch (x) {} if (!ok) return;
    if (AC.state === 'suspended') { try { AC.resume(); } catch (x) {} return; }
    if (!ENS.out) { ENS.out = AC.createGain(); ENS.out.gain.value = .38 * (1 - .95 * ((typeof PFX !== 'undefined' && PFX.v) || 0)); ENS.lp = AC.createBiquadFilter(); ENS.lp.type = 'lowpass'; ENS.lp.frequency.value = 12000; { const hp = AC.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 150; ENS.out.connect(hp); hp.connect(ENS.lp); }   /* [P130] 合奏濾掉 150Hz 以下，不再有轟鳴 */ try { const cp = AC.createDynamicsCompressor(); cp.threshold.value = -16; cp.knee.value = 12; cp.ratio.value = 4; cp.attack.value = .01; cp.release.value = .25; ENS.lp.connect(cp); cp.connect(AC.destination); } catch (e) { ENS.lp.connect(AC.destination); }   /* [P122] 12 層疊起來不爆音 */ try { WXA.tap(ENS.lp); } catch (e) {} }
    if (!ENS.wxT || Date.now() - ENS.wxT > 600) { ENS.wxT = Date.now(); try { WXA.tick(); } catch (e) {} }   /* [P129] 每 0.6 秒才算一次 */ /* [P100] PM2.5 越高聲音越悶，空氣乾淨就清澈 */
    const wall = Date.now(), acNow = AC.currentTime; let bi = Math.max(ENS.nextB || 0, Math.floor(wall / BAR));
    for (; bi * BAR < wall + 600; bi++) {
      (ENS.act ? ENL.filter(L => ENS.act.has(L.id)) : ENL.slice(0, ENS.tier)).forEach(L => L.bars[bi % 4].forEach(e => { const t = acNow + (bi * BAR + e.at * BAR - wall) / 1000; if (t < acNow) return; e.notes.forEach(f => ensVoice(L.id, t, f, e.dur * BAR / 1000)); }));
    }
    { const e = window.__env || {}; if ((e.qk || 0) > .02) for (let b2 = Math.max(ENS.nextQ || 0, Math.floor(wall / BAR)); b2 * BAR < wall + 600; b2++) { if (b2 % 4 === 0) { const t = acNow + (b2 * BAR - wall) / 1000; if (t >= acNow) ensVoice('tree', t, 130, .5); } ENS.nextQ = b2 + 1; } }   /* [P100] 台灣附近有地震：每 4 小節在小節頭多一個低低的「咚」 */
    ENS.nextB = bi;
  }
  function ensSync(g) {   // gardenSync 每次輪詢呼叫：層數變高時提醒一次
    if (!g) return; let t = ensTier(g.kinds | 0); ENS.on = U.m === 1 && S.started && !S.ended;
    if (Array.isArray(g.ks)) { const a = new Set(g.ks.map(k => KL[k]).filter(Boolean)), sg = Array.from(a).sort().join(','); if (sg !== ENS.sig) { ENS.sig = sg; ENS.act = a; ENS.nextB = 0; } t = a.size; }   /* [S58] 伺服器有回報種了哪些聲音就照聲音加聲部（舊伺服器沒有 ks → 維持照順序） */
    if (t !== ENS.tier) { const up = t > ENS.tier; ENS.tier = t; ENS.nextB = 0; if (up && !PLF.done && Date.now() - PLF.t < 5000) setTimeout(plantFxShow, 300); }
    if (!ENS.tm) ENS.tm = setInterval(ensSched, 240);
  }
  const U = { m: 0 };   // 0 關閉　1 全螢幕＋方向鍵（Unity 管我的 Ping）　2 小窗
  function uSet(m) {
    const w = $('#mapWrap'), f = $('#uFrame'), d = $('#dpad'); if (!w || !f || m === U.m) return; const prev = U.m; U.m = m; uMode = m;
    if (m) uLoad(f);
    f.hidden = !m; w.classList.toggle('ufull', m === 1); document.body.classList.toggle('ufull', m === 1); if (d) d.hidden = m !== 1;
    $$('#vseg button').forEach(b => b.setAttribute('aria-pressed', Number(b.getAttribute('data-v')) === m ? 'true' : 'false'));
    if (m === 1) ctlStart(); else if (prev === 1) ctlEnd(); try { updateMain(); uqUpdate(); } catch (e) {}
    uqUpdate(); try { trayRender(); } catch (e) {}
  }
  /* Unity 畫面裡接任務：Ping 走到居民旁邊，出現「接任務」按鈕（位置由 Unity 回報） */
  window.__tiBusy = () => !!(S.started && !S.ended && S.screen === 'explore');   /* [S64] 給 play.html 的自動更新用 */
  const T3N = { id: '', t: 0 };   /* [S60] 小鎮畫面（我的角色）此刻靠近的居民；說話鈕要「真的在他旁邊、看得到他」才出現 */
  /* [S63] 叫 Blip：玩家主動找 Blip（以前只有 Blip 找玩家）。按一下 → 伺服器 → Unity 的 Blip 走到我旁邊；15 秒冷卻 */
  const BC = { cd: 0 };
  /* ═════════ [S88] Blip 帶路（手機端）：問小鎮「現在該去哪」→ 小鎮放 Blip／光點／光柱，這裡顯示一顆會轉向的箭頭小膠囊（一次只一個提示） ═════════ */
  const GDE = { on: 0, auto: 0, lastAuto: 0, tx: '' };
  function mapNudge() { try { const b = document.querySelector('.tkb[data-open="m"]'); if (!b) return; b.classList.add('nudge'); setTimeout(() => b.classList.remove('nudge'), 5200); } catch (x) {} }   /* [S189] 地圖鈕閃一下：小鎮裡不立紅色標記，改引導去看地圖 */
  function guideAsk(off, auto) {
    if (!off && ENVH.site && Date.now() - ENVH.t < 15000 && !ENVH.ok) { if (auto) { if (!$('#sheet').hidden || (typeof MP !== 'undefined' && MP.on)) return; toast('打開右上角的地圖找地方。', 'info', 3200); mapNudge(); GDE.lastAuto = Date.now(); } else { mapOpen(); } return; }   /* [S189] 需要特定地點的聲音：不叫 Blip 帶路、小鎮裡也不標記，直接引導去看地圖（地圖上標了所有可以種的地方） */
    if (!off && seedsGet().length) { if (auto) { mapNudge(); GDE.lastAuto = Date.now(); } else mapOpen(); return; }   /* [S448] 口袋有聲音＝要找地方種 → 看地圖 */
    try { const fr = $('#uFrame'); if (!fr || !fr.contentWindow) return; const sd = seedsGet(); const sel = (TR.sel >= 0 && sd[TR.sel]) ? sd[TR.sel].k : (sd[0] ? sd[0].k : '');
      fr.contentWindow.postMessage(off ? { tunein: 'guide', off: 1 } : { tunein: 'guide', sel, auto: auto ? 1 : 0 }, '*'); if (auto) GDE.lastAuto = Date.now(); } catch (x) {}
  }
  function guideChip() { const c = $('#gdChip'); if (c) c.remove(); GDE.on = 0; }   /* [S448] 種花地點只看地圖：不再顯示方向膠囊（地圖上已經有種花圖標） */
  window.addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'guideinfo') { try { guideChip(d); } catch (x) {} } });
  window.addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'hintSay' && d.text) { try { toast(String(d.text).slice(0, 40), d.drift ? 'warn' : 'info', 3600); } catch (x) {} } });   /* [S157] 聲音方向一句話／走偏提醒（取代引導線） */
  /* 不同情況 Blip 主動來帶路：①選了種子卻種不出反應超過 6 秒 ②口袋有聲音卻一直沒種 ③探索一陣子還沒收到第一個聲音；各情況 50 秒內只來一次，教學／對話中不打擾 */
  { let stuck = 0, idle0 = 0, idle1 = 0; setInterval(() => { try {
    if (!(U.m === 1 && S.started && !S.ended && NET.joined) || S.talkOn || !S.tutDone || GDE.on || document.hidden) { stuck = 0; return; }
    const now = Date.now(); if (now - GDE.lastAuto < 50000) return; const sd = seedsGet();
    if (TR.open && TR.sel >= 0 && sd[TR.sel] && ENVH.k === sd[TR.sel].k && !ENVH.ok && now - ENVH.t < 3000) { stuck++; } else stuck = 0;
    if (stuck >= 6) { stuck = 0; guideAsk(false, true); return; }
    if (!(S.planted || []).length && sd.length) { idle0 = idle0 || now; if (now - idle0 > 45000) { idle0 = now; guideAsk(false, true); } } else idle0 = 0;
    { let g0 = 0; try { g0 = Object.keys(S.got || {}).length; } catch (e) {} if (!sd.length && !g0 && DETS.on) { idle1 = idle1 || now; if (now - idle1 > 40000) { idle1 = now; guideAsk(false, true); } } else idle1 = 0; }   /* 40 秒還沒收到任何聲音 → Blip 帶你去最近的聲音點 */
  } catch (e) {} }, 1000); }

  /* [S76] Blip 按鈕／對話卡的位置：以前寫死 top:104／152，會和右上其他東西（視角、籃子、進度點、教學按鈕）疊在一起。
     改成執行時量測「右欄、上半部」已顯示元件的實際底邊，排在它們下面；對話卡再避開左上的狀態列。 */
  function hudPlace() {
    const w = $('#mapWrap'); if (!w) return; const b = $('#bcall'), c = $('#bchat'); if (!b && !c) return; const wr = w.getBoundingClientRect(); if (wr.height < 50) return;
    const vis = e => { if (!e || e.hidden) return null; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 ? r : null; };
    let low = 8;
    ['#chip', '#cdots', '#mapWrap .camb', '#dockbar', '#guide .tk-top', '#btnDet'].forEach(q => { const r = vis($(q)); if (r && r.right > wr.right - 90 && r.top < wr.top + wr.height * .45) low = Math.max(low, r.bottom - wr.top + 8); });
    if (b) { b.style.top = Math.round(low) + 'px'; b.style.right = '12px'; }
    if (c && !c.hidden) { let t = low; const hr = vis($('#t3hud')); if (hr) t = Math.max(t, hr.bottom - wr.top + 8); c.style.top = Math.round(t) + 'px'; c.style.maxHeight = Math.max(120, Math.round(wr.height - t - 96)) + 'px'; c.style.overflowY = 'auto'; }
  }
  /* [S90] 拿掉右上角黃色 Blip 按鈕：改成「直接點小鎮裡的 Blip」（3D 傳 blipTap 過來）；第一次進場提示一次 */
  async function blipTap() {
    if (!(U.m === 1 && S.started && !S.ended && NET.joined && !S.talkOn)) return;
    try { ensureAudio(); sfx.pop(); navigator.vibrate && navigator.vibrate(20); } catch (x) {}
    if (NET.blipVis && NET.blipVis === NET.pid) { bchatOpen(); return; }
    if (GDE.on) { guideAsk(true); return; }
    guideAsk(false);
    if (NET.blipOn && Date.now() >= BC.cd) { BC.cd = Date.now() + 15000; try { const j = await netPost('/blipcall', { pid: NET.pid }); if (j && j.cd) BC.cd = Date.now() + j.cd * 1000; } catch (x) {} }
  }
  window.addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'blipTap') { try { blipTap(); } catch (x) {} } });
  function bcallUpdate() {
    { const ob = $('#bcall'); if (ob) ob.remove(); return; }   /* [S89] Blip 按鈕拿掉：改成 Blip 依情況主動來（見下方 [S88] 自動帶路）、種花有反應時也會來回應 */
    const old = $('#bcall'); if (old) old.remove();
    const on = U.m === 1 && S.started && !S.ended && NET.joined && !S.talkOn;
    hudPlace();
  }
  setInterval(() => { try { bcallUpdate(); } catch (e) {} }, 1000);
  /* ═════════ [S75] 跟 Blip 說話：Blip 在你身邊時，點右邊的 Blip → 小對話卡（說的話看小鎮裡真實的聲音點）。
     三個選擇有不同後果：「這是什麼聲音？」＝聽一段聲音的樣子（Unity 的 Blip 也說一句）／「陪我聽一下」＝Blip 坐下陪聽，30 秒內調整聲音穩住時間 ×0.8／
     「我找不到了」＝說方向與距離（文字）＋Unity 的 Blip 面向那個聲音、豎耳朵（15 秒冷卻） ═════════ */
  const BCH = { on: false, to: 0, pg: 0, rid: 0, pend: {}, hintAt: 0, stayUntil: 0, used: {} };
  const BCH_HI = ['我來了！想聊些什麼？', '嗨～我已經豎起耳朵了，說吧！', '我在這裡！今天想聽什麼？'];
  function bchatSay(t) {   /* [S324] 一次只顯示一小段：只在「。！？」換頁，一頁最多兩句、約 30 字內，頁與頁自動接著出現 */
    const e = $('#bchSay'); if (!e) return; clearTimeout(BCH.pg); const ps = cutTxt(String(t || ''), 22); let i = 0;
    const show = () => { e.textContent = ps[i] || ''; i++; if (i < ps.length) { bchatKeep(); BCH.pg = setTimeout(show, Math.max(1900, ps[i - 1].length * 130)); } };
    show();
  }
  function bchatClose() { const c = $('#bchat'); if (c) c.hidden = true; BCH.on = false; clearTimeout(BCH.to); clearTimeout(BCH.pg); }
  function bchatKeep() { clearTimeout(BCH.to); BCH.to = setTimeout(bchatClose, 16000); }
  function bchatAsk(kind) { return new Promise(res => { const rid = ++BCH.rid; BCH.pend[rid] = res; try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage({ tunein: 'blipAsk', kind, rid }, '*'); } catch (x) {} setTimeout(() => { if (BCH.pend[rid]) { delete BCH.pend[rid]; res(null); } }, 1500); }); }
  window.addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'blipAns') return; const f = BCH.pend[d.rid]; if (f) { delete BCH.pend[d.rid]; f(d); } });
  async function bchatSend(kind, say, sid) { try { return await netPost('/blipchat', { pid: NET.pid, kind, say: (say || '').slice(0, 60), sid: sid || '' }); } catch (x) { return null; } }
  async function bchatPick(kind) {
    bchatKeep(); try { ensureAudio(); sfx.pop(); navigator.vibrate && navigator.vibrate(15); } catch (x) {}
    if (kind === 'story') {
      const a = await bchatAsk('story'); if (a && a.wait) { bchatSay('打開探測器，我們一起聽。'); return; } if (!a || !a.ok) { bchatSay('我想一下，等等再聊。'); return; }
      bchatSay(a.text); const j = await bchatSend('story', a.short || '我來分享一個聲音～', a.sid); if (j && j.away) bchatSay('咦，Blip 走開了，再叫牠');
    } else if (kind === 'stay') {
      if (BCH.used.stay) { bchatSay('我已經坐在你旁邊囉！'); return; }
      const j = await bchatSend('stay', '我陪你聽～'); if (j && j.away) { bchatSay('咦，Blip 走開了，再叫牠'); return; }
      BCH.used.stay = 1; BCH.stayUntil = Date.now() + 30000; bchatSay('我陪你聽！30 秒內比較好收。'); const b = document.querySelector('#bchat [data-bc="stay"]'); if (b) b.disabled = true;
    } else {
      const left = BCH.hintAt + 15000 - Date.now(); if (left > 0) { bchatSay('耳朵休息中，再等 ' + Math.ceil(left / 1000) + ' 秒。'); return; }
      const a = await bchatAsk('hint'); if (a && a.wait) { bchatSay('打開探測器找找看。'); return; } if (!a || !a.ok) { bchatSay('附近沒聲音，換個地方吧。'); return; }
      const j = await bchatSend('hint', a.dir + '有聲音！', a.sid); if (j && j.away) { bchatSay('咦，Blip 走開了，再叫牠'); return; } if (j && j.cd) { bchatSay('耳朵休息中，再等 ' + j.cd + ' 秒。'); return; }
      BCH.hintAt = Date.now(); bchatSay('聽到了！在你' + a.dir + '約 ' + a.dist + ' 公尺。');
    }
  }
  function bchatOpen() {
    const w = $('#mapWrap'); if (!w) return; let c = $('#bchat');
    if (!c) { c = document.createElement('div'); c.id = 'bchat'; c.className = 'bchat'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', '跟 Blip 說話');
      c.innerHTML = '<div class="bch-top"><b>Blip</b><button type="button" class="bch-x" data-bcx aria-label="關閉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/></svg></button></div><p id="bchSay" class="bch-say" aria-live="polite"></p><div class="bch-act"><button type="button" class="bch-b b1" data-bc="story">這是什麼聲音？</button><button type="button" class="bch-b b2" data-bc="stay">陪我聽一下</button><button type="button" class="bch-b b3" data-bc="hint">我找不到了……</button></div>';
      w.appendChild(c); c.addEventListener('click', e => { const t = e.target.closest('[data-bc],[data-bcx]'); if (!t) return; if (t.hasAttribute('data-bcx')) { bchatClose(); return; } bchatPick(t.getAttribute('data-bc')); }); }
    BCH.used = {}; const sb = c.querySelector('[data-bc="stay"]'); if (sb) sb.disabled = false; bchatSay(BCH_HI[(Math.random() * BCH_HI.length) | 0]); c.hidden = false; BCH.on = true; hudPlace(); bchatKeep();
  }
  function uqUpdate() {
    const el = $('#uq'); if (!el) return; if (U.m !== 1 || !S.started) { el.hidden = true; return; }
    const cur = S.quest && !S.woke[S.quest] ? S.quest : null, gv = giver();
    const tg = cur || gv, nr = NET.mx == null || !tg || S.woke[tg] ? null : (T3N.id === tg ? tg : null);   // 只有「該找的那位」才出現說話按鈕
    const keepD = uqUpdate.last && (NET.list || []).some(q => q.pid === uqUpdate.last.q.pid) ? 52 : 40;   /* [S287] 進 40 才出現、出 52 才消失（原本在 40 邊界來回會閃） */
    let nv = NET.mx == null ? null : (NET.list || []).filter(q => Math.hypot(q.x - NET.mx, q.y - NET.my) < (uqUpdate.last && q.pid === uqUpdate.last.q.pid ? keepD : 40))[0]; if (nv) { uqUpdate.last = { q: nv, t: Date.now() }; } else if (uqUpdate.last && Date.now() - uqUpdate.last.t < 3000 && (NET.list || []).some(q => q.pid === uqUpdate.last.q.pid)) nv = (NET.list || []).find(q => q.pid === uqUpdate.last.q.pid);   /* [S199] 離開範圍後再留 1.8 秒，避免邊界上來回閃 */
    if (nv && (S.friends[frIdx(nv.pid)] || !S.tutDone)) nv = null;   /* [S303] 教學關只有教學內容：不出現打招呼／交換卡 */   /* [S199] 已是朋友：畫面上不再顯示交換卡，交換統一從右上「朋友」鈕進去 */
    let h = '';
    const talkCard = !!nr && !document.body.classList.contains('tut');   /* [S311] 靠近居民時，說話入口只剩小鎮裡那張「聊聊」卡；這裡舊的藍色「跟○○說話」鈕不再出現（教學中沒有聊聊卡，才保留） */
    if (nr && !talkCard) h += '<button type="button" class="btn btn-ink uqb" data-r="' + nr + '">跟' + N[nr].who + '說話' + (nr === gv && !cur ? '' : '') + '</button>';
    /* [S304] 畫面中間不再放「名字＋打招呼」小卡（會蓋住方向鍵，也和右上「朋友」裡的打招呼重複）：打招呼、回應、交換一律從右上「朋友」進去 */
    if (!h && !cur && !(NET.list || []).length) { /* 沒訪客 */ }
    if (!h && !talkCard && (NET.list || []).length) h = '<span class="uqt uqs">點右上角「朋友」，就能交換聲音</span>';
    if (!h && !talkCard) { const d = (tg && NET.mx != null) ? Math.hypot(N[tg].x - NET.mx, N[tg].y - NET.my) : 999; h = cur ? '' : '<span class="uqt uqs">' + (d < 120 ? '快到了，再靠近一點' : '往他走過去') + '</span>'; }   // 提示不重複任務標題；高度固定，按鈕出現時畫面不跳動
    try { placeTalk(); } catch (e) {}   /* [S13] 每次更新都重新定位（原本只在內容變動時定位，畫面還沒準備好時會留在左上角外面） */
    if (el.getAttribute('data-h') !== h) {
      el.setAttribute('data-h', h); el.innerHTML = h; try { placeTalk(); } catch (e) {}
      $$('#uq [data-bird]').forEach(b => b.addEventListener('click', giveBird));
      $$('#uq [data-r]').forEach(b => b.addEventListener('click', () => openRes(b.getAttribute('data-r'))));
      $$('#uq [data-v]').forEach(b => b.addEventListener('click', () => greetPid(b.getAttribute('data-v'))));
      $$('#uq [data-sw]').forEach(b => b.addEventListener('click', () => openSoundSwap(b.getAttribute('data-sw'))));
    }
    el.hidden = !h;
  }
  /* 連線狀態：沒連上時切換列照樣顯示（Unity 那格變淡、寫「未連線」），並一直自動重試 */
  /* [S201] 離線頁：手機沒網路、或連上過小鎮後又斷線，蓋一張「離線中」頁面，回來會自動消失（不擋住本機進度，圖鑑照樣保留） */
  let offHT = 0;
  function offShow() {
    /* [S254/S257] 待機畫面：沒連上伺服器（或確認連線中）就蓋上不透明畫面，不讓玩家看到後面的開場頁。
       [S257] 確認連線中（wait）只蓋底色、不顯示字和圖（避免一閃而過）；連上時淡出而不是瞬間消失；文字只在狀態改變時才更新。網址加 ?demo=1 可略過 */
    const demo = /[?&]demo=1\b/.test(location.search), off = !navigator.onLine, st = off ? 'net' : !NET.probed ? 'wait' : NET.was ? 'lost' : 'down', show = !demo && (off || !NET.on); let el = $('#offline');
    if (!show) { if (el && !el.hidden && !el.classList.contains('offx')) { el.classList.add('offx'); clearTimeout(offHT); offHT = setTimeout(() => { el.hidden = true; }, 300); } return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'offline'; el.className = 'offl offw'; el.setAttribute('role', 'alert'); el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<div class="offc"><span id="offBw"></span><h2 id="offH"></h2><p class="offp" id="offP"></p><p class="offs" id="offS">重新連線中<i>．</i><i>．</i><i>．</i></p><button type="button" class="btn btn-ink" id="offB">立即重試</button></div>';
      document.body.appendChild(el); $('#offB').addEventListener('click', () => { const sb = $('#offS'); if (sb) sb.textContent = '重新連線中…'; NET.fail = 0; try { netRetry(); } catch (x) {} });
    }
    clearTimeout(offHT); el.hidden = false; el.classList.remove('offx');
    if (el.dataset.st === st) return; el.dataset.st = st;
    if (st !== 'wait' && !$('#offBw').firstChild) $('#offBw').innerHTML = BLIP_FLAT('offb');
    const T = { wait: ['', ''], down: ['小鎮待機中', '還沒開放。<br>開放後會自動進入。'], lost: ['連線中斷', '暫時連不上小鎮。<br>恢復後會自動回來。'], net: ['沒有網路', '請確認手機網路。<br>連上後會自動重試。'] }[st];
    $('#offH').textContent = T[0]; $('#offP').innerHTML = T[1]; $('#offP').hidden = !T[1]; $('#offB').hidden = st === 'wait'; $('#offS').hidden = st === 'wait';
    el.classList.toggle('offw', st === 'wait');
  }
  window.addEventListener('offline', () => { try { offShow(); } catch (x) {} });
  window.addEventListener('online', () => { try { offShow(); netRetry(); } catch (x) {} });
  function netUi() {   // 連上伺服器就只看 Unity 畫面；沒連上才用示範用的 2D 地圖
    try { offShow(); } catch (x) {}
    const vn = $('#vnote'); if (vn) vn.hidden = NET.on || S.screen !== 'explore';
    if (NET.on) NET.was = true; if (NET.on && S.started && S.screen === 'explore') uSet(1); else if (!NET.on && U.m && !NET.was) uSet(0);
  }
  async function netRetry() {
    if (NET.on) return; const ok = await netProbe(4000); if (!ok || NET.on) return;
    NET.on = true; NET.fail = 0; NET.failAt = 0; netUi(); if (S.started && !NET.joined && !NET.left) netJoin();
  }
  setInterval(netRetry, 3000);
  /* 當機紀錄：頁面卡住超過 1.5 秒、或出現錯誤，就記下來（網址加 ?debug=1 會顯示在畫面左下） */
  (function () {
    const LOG = []; const dbg = new URLSearchParams(location.search).get('debug') === '1'; let box = null;
    const add = t => { LOG.push(new Date().toLocaleTimeString() + ' ' + t); if (LOG.length > 8) LOG.shift(); try { localStorage.setItem('tunein.log', JSON.stringify(LOG)); } catch (e) {} if (dbg) { if (!box) { box = document.createElement('pre'); box.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99;margin:0;max-width:92vw;font:12px/1.4 monospace;background:rgba(17,17,17,.9);color:#fff;padding:6px 8px;border-radius:10px;white-space:pre-wrap;pointer-events:none'; document.body.appendChild(box); } box.textContent = LOG.join('\n'); } };
    let last = performance.now(); setInterval(() => { const n = performance.now(), d = n - last - 1000; last = n; if (d > 1500 && !document.hidden) add('卡住 ' + Math.round(d) + ' ms'); }, 1000);
    window.addEventListener('error', e => add('錯誤 ' + (e.message || '')));
    window.addEventListener('unhandledrejection', e => add('錯誤 ' + ((e.reason && e.reason.message) || e.reason)));
    window.__tlog = add;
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
    if (dbg) add('除錯紀錄已開啟');
  })();
  /* 手機方向鍵 → 伺服器 /input → Unity：這位玩家的 Ping 由 Unity 管（和鍵盤一樣：上下前後、左右轉身）。
     看 Unity 全螢幕時每 0.25 秒送一次心跳（沒按也送 0），離開時通知伺服器，並把地圖上的 Ping 放到 Unity 裡最後的位置。 */
  const CTL = { held: {}, fwd: 0, turn: 0, hb: 0, lk: Date.now() % 100000, cf: Date.now() % 100000, bk: Date.now() % 100000 };   // lk 鎖定／cf 確認／bk 返回：按一下加 1
  const MVQ = new URLSearchParams(location.search).get('move');
  const TMV = MVQ !== 'keys';   /* [S346] 預設＝一顆圓形移動鍵（走路＋轉身）＋旁邊奔跑鍵；?move=keys 回到四顆方向鍵；?move=disc 另外開「點地面走路」試玩 */
  const TAPW = MVQ === 'disc';
  const MVF = TMV && MVQ !== 'steer' && !/[?&]t3=0/.test(location.search);   /* [S369] 預設＝推哪走哪（以畫面方向為準）；?move=steer 回到舊的轉向式 */
  function ctlCalc() { const lis = DETS.on && S.tutDone; CTL.fwd = ((CTL.held.f ? (CTL.run && !lis ? 1.7 : 1) : 0) - (CTL.held.b ? 1 : 0)) * (lis ? .7 : 1);   /* [P108] 探測器開著＝側耳聆聽，只能慢慢走、不能跑：趕路先關、到了再開 */ CTL.turn = (CTL.held.r ? 1 : 0) - (CTL.held.l ? 1 : 0); CTL.spd = lis ? .7 : (CTL.run ? 1.7 : 1); CTL.mx = CTL.my = 0; CTL.sw = CTL.gid = CTL.spin = 0; CTL.fm = MVF ? (CTL.joy && CTL.joy.f < 0 ? 2 : 1) : 0; if (CTL.joy) { if (T3) { const g = MVF ? .4 + .6 * CTL.joy.p : .55 + .45 * (CTL.joy.p == null ? 1 : CTL.joy.p); CTL.fwd = (MVF ? CTL.joy.f < 0 : CTL.joy.y < -.5 && !CTL.joy.spin) ? -g * (lis ? .7 : 1) : CTL.spd * g; CTL.turn = 0;   /* [S354] 下拉＝倒退（不能跑）；推一點走得慢，推到底才全速 */ CTL.mx = CTL.joy.x; CTL.my = CTL.joy.y; CTL.sw = CTL.joy.sw || 0; CTL.gid = CTL.joy.gid || 0; CTL.spin = CTL.joy.spin || 0; }   /* [S347] 360 度：往哪推就往哪走（方向交給小鎮畫面算） */ else { CTL.fwd = CTL.joy.f > 0 ? CTL.joy.f * CTL.spd : CTL.joy.f * (lis ? .7 : 1); CTL.turn = CTL.joy.t; } } }
  function ctlSend() {   // 網路慢時不堆請求：上一個還沒回來就先記著，回來後只送最新的按法
    if (T3) { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage({ tunein: 'ctl', fwd: CTL.fwd, turn: CTL.turn, spd: CTL.spd, mx: CTL.mx || 0, my: CTL.my || 0, sw: CTL.sw || 0, gid: CTL.gid || 0, spin: CTL.spin || 0, fm: CTL.fm || 0 }, '*'); } catch (e) {} return; }   // Three.js 小鎮：方向鍵直接傳給畫面，不經過 Unity
    if (!NET.on || !NET.pid) return; const sg = CTL.fwd + ',' + CTL.turn + ',' + CTL.lk + CTL.cf + CTL.bk, nw = Date.now();
    const holding = CTL.fwd !== 0 || CTL.turn !== 0; if (sg === CTL.sig && nw - (CTL.ls || 0) < (holding ? 200 : 600) * (NET.pk || 1)) return; const chg = sg !== CTL.sig; CTL.sig = sg; CTL.ls = nw;   // 沒在按鍵就 0.6 秒才報一次，兩支手機同時連時伺服器不被塞滿
    if (CTL.busy && !chg) { CTL.again = true; return; }   // 按鍵有變就馬上送（不排隊）；只有心跳才等上一個回來
    CTL.busy = true; CTL.again = false; clearTimeout(CTL.bt); CTL.bt = setTimeout(() => { CTL.busy = false; }, 700);   // 請求卡住也不會永遠鎖死
    netPost('/input', { q: (CTL.q = (CTL.q || 0) + 1), pid: NET.pid, fwd: CTL.fwd, turn: CTL.turn, lk: CTL.lk, cf: CTL.cf, bk: CTL.bk, mode: 1, dt: (function () { try { return DETS.on ? 1 : 0; } catch (e) { return 0; } })() }).then(() => { CTL.busy = false; if (CTL.again && uMode === 1) ctlSend(); });
  }
  function ctlStart() { clearInterval(CTL.hb); CTL.held = {}; CTL.joy = null; ctlCalc(); ctlSend(); CTL.hb = setInterval(ctlSend, 250); }
  function ctlHold(k, on) {
    if (!!CTL.held[k] === on) { if (on && (uMode === 1 || T3)) ctlSend(); return; }   /* [S113] 已經是按住（上次的放開事件被系統吃掉）時，再按一次也要重送，不然看起來按了沒反應 */
    CTL.held[k] = on; ctlCalc(); try { window.__tlog && window.__tlog('鍵 ' + k + (on ? ' 按下' : ' 放開') + ' uMode=' + uMode); } catch (x) {} if (uMode === 1 || T3) ctlSend();   /* P62：Three.js 小鎮不看 uMode，按了就送 */
    $$('#dpad .dk').forEach(el => el.classList.toggle('on', !!CTL.held[el.getAttribute('data-k')]));
  }
  function ctlEnd() {
    clearInterval(CTL.hb); CTL.hb = 0; CTL.held = {}; CTL.joy = null; CTL.auto = false; ctlCalc(); $$('#dpad .dk').forEach(el => el.classList.remove('on'));
    if (!NET.on || !NET.pid) return;
    NET.sync = true;   // 先不要把地圖上的舊位置送出去，等 Unity 的最後位置回來
    netPost('/input', { pid: NET.pid, mode: 0 });
    setTimeout(async () => {   // 等 Unity 把最後位置傳回來，再讓地圖上的 Ping 接著走
      try { const j = await (await fetch(NET.api + '/state?lite=1', { cache: 'no-store' })).json(); const me = j && j.players && j.players.find(p => p.pid === NET.pid); if (me && uMode !== 1) { moveMe(me.x, me.y, 0.001); NET.px = me.x; NET.py = me.y; NET.lastPost = Date.now(); } } catch (e) {}
      NET.sync = false;
    }, 800);
  }

  /* ═════════ [S347] 圓形移動鍵：360 度，往哪推就往哪走（?t3=0 串流模式仍用前後／轉身） ═════════ */
  function stickCalc(dx, dy, R) {
    const m = Math.min(1, Math.hypot(dx, dy) / R); if (m < .22) return { f: 0, t: 0 };
    const a = Math.atan2(dx, -dy) * 180 / Math.PI, aa = Math.abs(a);   // 0＝正上，±180＝正下
    const f = aa <= 68 ? 1 : aa >= 112 ? -1 : 0;   // 左右兩側＝原地轉身
    const side = Math.min(aa, 180 - aa);   // 離正上／正下幾度；20 度內當直走，不會越走越歪
    const t = side <= 20 ? 0 : Math.sign(a) * Math.min(1, (side - 20) / 55) * Math.min(1, (m - .22) / .6);
    const r = v => Math.round(v * 50) / 50, d = Math.hypot(dx, dy) || 1;
    return { f, t: Math.round(t * 20) / 20, x: r(dx / d), y: r(-dy / d), p: Math.round(Math.min(1, (m - .22) / .6) * 10) / 10 };   // x、y＝推的方向（360 度）
  }
  /* [S368] 推哪走哪：推越遠走越快；只有「從中心直接往正下拉」才是倒退，繞圈經過下方照樣跟著轉 */
  function freeCalc(g, dx, dy, R) {
    const m = Math.min(1, Math.hypot(dx, dy) / R); if (m < .16) { g.mode = null; return { f: 0, t: 0 }; }
    const a = Math.atan2(dx, -dy), aa = Math.abs(a) * 180 / Math.PI;
    if (!g.mode) g.mode = aa >= 145 ? 'back' : 'free'; else if (g.mode === 'back' && aa < 120) g.mode = 'free';
    return { f: g.mode === 'back' ? -1 : 1, t: 0, x: Math.round(Math.sin(a) * 50) / 50, y: Math.round(Math.cos(a) * 50) / 50, p: Math.round(Math.min(1, (m - .16) / .74) * 10) / 10 };
  }
  function mvInit() {
    document.body.classList.add('tmove');
    const pad = document.createElement('div'); pad.id = 'tmPad'; pad.hidden = true; pad.setAttribute('aria-hidden', 'true');
    const zone = document.createElement('div'); zone.id = 'tmStick'; zone.setAttribute('role', 'group'); zone.setAttribute('aria-label', '移動鍵：往哪推就往哪走');
    zone.innerHTML = '<div class="tm-base"><i class="tm-knob"></i></div>';
    const base = zone.firstChild, knob = base.lastChild; let g = null, p = null, dlgOn = false, live = false, last = '';
    const toTown = o => { try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage(o, '*'); } catch (e) {} };
    let JOYN = Date.now() % 100000;
    const setJoy = v => { const k = v ? v.f + ',' + v.t + ',' + v.x + ',' + v.y + ',' + v.p + ',' + v.sw + ',' + v.spin : ''; if (k === last && !!CTL.joy === !!v) return; last = k; CTL.joy = v; ctlCalc(); ctlSend(); };
    const joyEnd = () => { g = null; knob.style.transform = ''; base.classList.remove('on'); last = ''; if (CTL.joy) { CTL.joy = null; ctlCalc(); ctlSend(); } };
    const move = e => {
      const R = base.offsetWidth * (MVF ? .34 : .3); let dx = e.clientX - g.x, dy = e.clientY - g.y; const v = MVF ? freeCalc(g, dx, dy, R) : stickCalc(dx, dy, R);
      const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)';
      /* [S364] 沿著邊緣繞圈＝角色跟著轉。[S366] 要連續畫超過 150 度才算繞圈；手指停住就重新起算，避免角色突然甩頭 */
      if (MVF || d < R * .35) g.sw = null;
      else if (d > R * .7 || g.sw != null) {
        const a = Math.atan2(dx, -dy), nw = Date.now(), gap = x => Math.atan2(Math.sin(a - x), Math.cos(a - x));
        if (g.sw != null && !g.spin && nw - g.tm > 220) g.sw = null;
        if (g.sw == null) { g.sw = 0; g.n = ++JOYN; g.spin = false; g.ma = a; g.tm = nw; } else { g.sw += gap(g.a); if (Math.abs(g.sw) >= 2.6) g.spin = true; if (Math.abs(gap(g.ma)) > .15) { g.ma = a; g.tm = nw; } }
        g.a = a;
      }
      if (g.sw != null) { v.sw = Math.round(g.sw * 25) / 25; v.gid = g.n; v.spin = g.spin ? 1 : 0; }
      setJoy(v.f || v.t ? v : null);
    };
    zone.addEventListener('pointerdown', e => {
      if (g || !live) return; e.preventDefault(); try { zone.setPointerCapture(e.pointerId); } catch (x) {} try { ensureAudio(); } catch (x) {}
      const r = base.getBoundingClientRect(); g = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 };   /* 位置固定：按哪個方向就往哪走 */
      if (MVF && Math.hypot(e.clientX - g.x, e.clientY - g.y) < r.width * .3) { g.x = e.clientX; g.y = e.clientY; }   /* [S368] 按在中間附近：手指落點當中心，一按下不會突然衝出去 */
      base.classList.add('on'); if (TAPW) toTown({ tunein: 'tapStop' }); move(e);
    });
    zone.addEventListener('pointermove', e => { if (g && e.pointerId === g.id) move(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => zone.addEventListener(t, e => { if (g && e.pointerId === g.id) joyEnd(); }));
    /* iOS 多指時偶爾吃掉 pointerup → 有新觸控時，確認還有手指壓在移動鍵上，沒有就放開 */
    document.addEventListener('touchstart', e => { if (g && e.touches && ![...e.touches].some(t => t.target && t.target.closest && t.target.closest('#tmStick'))) joyEnd(); }, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden && g) joyEnd(); });
    window.addEventListener('blur', () => { if (g) joyEnd(); });
    zone.addEventListener('contextmenu', e => e.preventDefault());
    if (TAPW) {
      pad.addEventListener('pointerdown', e => { if (p !== null) return; e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (x) {} try { ensureAudio(); } catch (x) {} p = e.pointerId; });
      const up = e => {   /* 手指滑了一下也算點：放開的位置就是目的地 */
        if (p === null || e.pointerId !== p) return; p = null; if (e.type !== 'pointerup') return;
        const r = pad.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (x < 0 || y < 0 || x > r.width || y > r.height) return;
        ctlCalc(); toTown({ tunein: 'tap', x, y, spd: CTL.spd });
      };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => pad.addEventListener(t, up));
      pad.addEventListener('contextmenu', e => e.preventDefault());
    }
    window.addEventListener('message', e => {
      const d = e.data; if (!d) return;
      if (d.tunein === 'dlg') dlgOn = !!d.on;
      else if (d.tunein === 'tapState') { CTL.auto = !!d.on; if (d.blocked) { try { toast('這裡走不過去', 'warn', 1800); } catch (x) {} } }
    });
    setInterval(() => {
      const f = $('#uFrame'); if (!f) return;
      if (TAPW && pad.previousElementSibling !== f) f.after(pad);
      const dp = $('#dpad'); if (dp && zone.parentNode !== dp) dp.appendChild(zone);
      const sx = $('#s-explore'), on = !f.hidden && document.body.classList.contains('ufull') && S.screen === 'explore' && !S.ended && !dlgOn && !document.body.classList.contains('talking') && !(sx && sx.classList.contains('sdx-pre')) && !(typeof CINE !== 'undefined' && CINE.on);
      live = on; zone.classList.toggle('off', !on);
      if (!on) { if (g) joyEnd(); if (!pad.hidden) { pad.hidden = true; p = null; toTown({ tunein: 'tapStop' }); } return; }
      if (!TAPW) return;
      pad.hidden = false;
      const r = f.getBoundingClientRect(), pp = (pad.offsetParent || document.body).getBoundingClientRect();
      pad.style.left = (r.left - pp.left) + 'px'; pad.style.top = (r.top - pp.top) + 'px'; pad.style.width = r.width + 'px'; pad.style.height = r.height + 'px';
    }, 200);
  }
  if (TMV) setTimeout(mvInit, 0);

  /* Three.js 小鎮：Ping 走到居民旁邊，畫面下方出現「和 X 說話」（開居民資料卡，並通知伺服器聊過了） */
  window.addEventListener('message', e => {   // ═════════ [P26] 3D 小鎮對話點擊 ═════════ 對話框在 3D 小鎮 iframe 裡：對話中讓 iframe 接收點擊（平常 pointer-events:none，所以以前點不到、對話無法繼續）
    const d = e.data; if (!d || d.tunein !== 'dlg') return;
    try { const fr = $('#uFrame'); if (fr) fr.style.pointerEvents = d.on ? 'auto' : 'none'; } catch (x) {}
  });
  /* [S342] 告訴公螢幕「我在跟誰說話」，那個角色才會轉向我。只在開始／結束時送，聊很久每 10 秒續一次 */
  const TPUB = { who: '', x: 0, z: 0, t: 0 };
  function talkPub(who, x, z) {
    if (!NET.on || !NET.joined) { TPUB.who = ''; return; }
    TPUB.who = who; TPUB.x = x || 0; TPUB.z = z || 0; TPUB.t = Date.now();
    try { netPost('/talk', { pid: NET.pid, who, x: TPUB.x, z: TPUB.z }).catch(() => {}); } catch (e) {}
  }
  setInterval(() => {   // 按 X、跳過、切畫面等任何方式關掉對話都收得到
    let bc = false; try { bc = BCH.on; } catch (e) {}   // Blip 來身邊時的聊天泡泡（不是對話卡）
    if (bc && !S.talkOn) { if (TPUB.who !== 'blip' || Date.now() - TPUB.t > 10000) talkPub('blip'); return; }
    if (!TPUB.who) return; if (!S.talkOn) talkPub(''); else if (Date.now() - TPUB.t > 10000) talkPub(TPUB.who, TPUB.x, TPUB.z);
  }, 1000);
  window.addEventListener('message', e => {   // 小鎮裡聊完了：通知伺服器「聊過了」（居民想聽的聲音就會出現在任務單）
    const d = e.data; if (!d || d.tunein !== 'talkEnd') return;
    S.talkOn = false; if (TPUB.who) talkPub('');
    if (d.id === 'flower' && !S.tutDone && !S.tutHi) { S.tutHi = true; try { sessSave(); } catch (x) {} try { tutTick(); } catch (x) {} }   /* [S48] 聽完老闆說世界觀 → 進教學步驟 1 */
    if (d.id !== 'blip' && d.id !== 'exp1') { S.unl = S.unl || {}; const fresh = !S.unl[d.id]; S.unl[d.id] = 1; toTown({ tunein: 'unlock', ids: Object.keys(S.unl) }); try { sessSave(); } catch (x) {}
      if (fresh && CODEX.cfg && CODEX.cfg.spots.some(x => x.gate === d.id)) toast('打開探測器，找害羞的聲音', 'ok', 3600); }   // [P33] 跟居民聊過才找得到的聲音
    try { if (NET.on && d.id !== 'blip' && d.id !== 'exp1') netPost('/residents/met', { id: d.id }); } catch (x) {}
    try { const b = $('#t3talk'); if (b) b.hidden = true; T3N.coolUntil = Date.now() + 5000; if (T3N.id === d.id) talkCardShow(d.id, 5100); } catch (x) {}   /* [S159] 聊完不要馬上又浮出同一張卡（原本立刻 hidden=false，像對話又跳出來） */
    try { closeSheet(); } catch (y) {}   /* [P106] 聊完就結束，不再跳出舊的居民任務卡 */   // 聊完：顯示居民「想聽的聲音」那張卡（網頁原本的居民畫面）
  });
  /* ═════════ [P27] 3D 小鎮對話卡：用網頁自己的底部對話卡＋「繼續」按鈕（不用點螢幕）；頭上名字／Blip 說話顯示在畫面左上角 ═════════ */
  const escH = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /* ═════════ [S62] 居民說話配音（動物森友會式）：一個字一個短「嗚」，音高依字在固定音階裡跳；每位居民有自己的音色。
     花店老闆＝老貓咪：低、沙沙的鋸齒波＋慢顫音＋往下滑一點（像「呣～嗚」），濾波慢慢打開像張嘴。文字同步逐字出現；點一下先補完整句，再點才下一句。 */
  const VOX = {   /* f 基頻、scale 音階（半音）、spd 每字毫秒、pulses 每字幾聲、wob 顫音 Hz、trem 呼嚕震動 Hz、dn 尾音滑向（倍率）、lp 濾波開口 */
    flower: { f: 200, type: 'sawtooth', det: [0, 12], scale: [0, 3, 5, 7, 10], lp: [650, 1500], q: 4, dur: .16, vol: .12, wob: 4, trem: 24, dn: .8, spd: 95, pulses: 1 },   /* [S68] 老貓咪：基頻 112→200（手機喇叭放不出 150 Hz 以下，聽起來像很小聲）、呼嚕、尾音下滑 */
    house:  { f: 780, type: 'triangle', det: [0], scale: [0, 4, 7, 12, 16], lp: [2600, 5000], q: 1, dur: .05, vol: .075, wob: 12, trem: 0, dn: 1.3, spd: 38, pulses: 2 },   /* 老鼠奶奶：很高、很快、一字兩聲往上「啾啾」 */
    market: { f: 330, type: 'square', det: [0], scale: [0, 5, 7, 12], lp: [1200, 2200], q: 2, dur: .05, vol: .07, wob: 0, trem: 0, dn: 1, spd: 52, pulses: 1 },   /* 攤販：中音、乾脆的「噗」 */
    river:  { f: 190, type: 'square', det: [0, -25], scale: [0, -3], lp: [420, 900], q: 9, dur: .08, vol: .14, wob: 0, trem: 38, dn: .55, spd: 120, pulses: 2 },   /* 青蛙：74→190 Hz、快速震動＋尾音猛降，像「呱嚕呱嚕」 */
    blip:  { f: 520, type: 'sine', det: [0, 7], scale: [0, 2, 4, 7, 9], lp: [1800, 3600], q: 1, dur: .09, vol: .09, wob: 6, trem: 0, dn: 1.1, spd: 62, pulses: 1 },   /* [S80a] Blip：柔、圓的「噗～」 */
    exp1:  { f: 900, type: 'square', det: [0], scale: [0, 4, 7, 12], lp: [1600, 3200], q: 3, dur: .04, vol: .06, wob: 18, trem: 0, dn: 1.4, spd: 44, pulses: 2 },   /* [S80a] 實驗一號：小小的「嗶嗶」 */
    _: { f: 240, type: 'triangle', det: [0], scale: [0, 2, 4, 7, 9], lp: [800, 1800], q: 2, dur: .08, vol: .09, wob: 5, trem: 0, dn: 1, spd: 60, pulses: 1 }
  };
  function voxKey(id) { return VOX[id] ? id : ({ frog: 'river', mouse: 'house', cheese: 'house', rowan: 'flower' }[id] || '_'); }   /* [S68] 青蛙的對話 id 是 frog、不是 river → 以前一直落到通用音，三個居民聽起來很像 */
  function voxBlip(id, ch) {
    if (!AC || A.rec || !ch) return; const v = VOX[voxKey(id)], code = ch.charCodeAt(0), T0 = AC.currentTime;
    const semi = v.scale[code % v.scale.length], f = v.f * Math.pow(2, semi / 12) * (1 + (Math.random() - .5) * .05);
    for (let k = 0; k < v.pulses; k++) {
      const t = T0 + k * v.dur * 1.05, fk = f * (k ? .82 : 1);
      const flt = AC.createBiquadFilter(), g = AC.createGain(), am = AC.createGain(); flt.type = 'lowpass'; flt.Q.value = v.q; flt.frequency.setValueAtTime(v.lp[0], t); flt.frequency.exponentialRampToValueAtTime(v.lp[1], t + v.dur * .7);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v.vol, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + v.dur); flt.connect(g); g.connect(am); am.connect(sfxOut());
      if (v.trem) { const tl = AC.createOscillator(), tg = AC.createGain(); am.gain.value = .6; tl.frequency.value = v.trem; tg.gain.value = .4; tl.connect(tg); tg.connect(am.gain); tl.start(t); tl.stop(t + v.dur + .04); }
      const lg = AC.createGain(); lg.gain.value = fk * .02; let lfo = null; if (v.wob) { lfo = AC.createOscillator(); lfo.frequency.value = v.wob; lfo.connect(lg); lfo.start(t); lfo.stop(t + v.dur + .04); }
      v.det.forEach(d => { const o = AC.createOscillator(); o.type = v.type; o.detune.value = d; o.frequency.setValueAtTime(fk * (v.dn < 1 ? 1.06 : .94), t); o.frequency.exponentialRampToValueAtTime(fk * v.dn, t + v.dur); if (lfo) lg.connect(o.frequency); o.connect(flt); o.start(t); o.stop(t + v.dur + .04); });
    }
  }
  function fitDlg(b) {   /* [S125] 對話字級自動縮：每個整句在 16px 以上能放進一行就縮到剛好放得下，不然維持原字級 */
    b.style.fontSize = ''; return;   /* [S142] 她要求：對話字級一律相同，不再依句長縮小；長句靠平衡斷行 */
    const base = parseFloat(getComputedStyle(b).fontSize) || 17, sts = b.querySelectorAll('.st'); if (!sts.length) return;
    const one = () => { const lh = parseFloat(getComputedStyle(b).lineHeight) || (parseFloat(getComputedStyle(b).fontSize) || base) * 1.6; return Array.prototype.every.call(sts, st => st.offsetHeight <= lh * 1.35); };   /* [S126] 每句獨立一行（block）→ 用高度判斷是否單行 */
    if (one()) return; for (let f = base - .5; f >= 16; f -= .5) { b.style.fontSize = f + 'px'; if (one()) return; } b.style.fontSize = '';
  }
  const TYP = { on: false, tok: 0, fin: () => {} };
  function typeBub(id) {   /* 對話泡逐字出現＋每字一聲；高度先量好鎖住，字出來時版面不跳動 */
    const bub = document.querySelector('.dlg-bub'); if (!bub) return; const tok = ++TYP.tok; try { fitDlg(bub); } catch (e) {}
    const w = document.createTreeWalker(bub, NodeFilter.SHOW_TEXT), nodes = []; let n; while ((n = w.nextNode())) nodes.push({ n, t: n.nodeValue });
    const total = nodes.reduce((a, x) => a + x.t.length, 0); if (!total) return;
    bub.style.minHeight = bub.offsetHeight + 'px'; let shown = 0;
    const paint = k => { let r = k; nodes.forEach(x => { const m = Math.max(0, Math.min(x.t.length, r)); x.n.nodeValue = x.t.slice(0, m); r -= x.t.length; }); };
    const done = () => { TYP.on = false; paint(total); };
    TYP.on = true; TYP.fin = () => { if (TYP.tok !== tok) return; done(); }; paint(0);
    const step = () => {
      if (TYP.tok !== tok || !TYP.on || !document.body.contains(bub)) { if (TYP.tok === tok) TYP.on = false; return; }
      shown++; paint(shown); let c = ''; { let r = shown; for (const x of nodes) { if (r <= x.t.length) { c = x.t.charAt(r - 1); break; } r -= x.t.length; } }
      if (c && !/[\s，。、！？…～「」『』（）\-—,.!?]/.test(c)) { try { voxBlip(id, c); } catch (e) {} }
      if (shown >= total) { TYP.on = false; return; }
      { const sp = VOX[voxKey(id)].spd; setTimeout(step, /[。！？…]/.test(c) ? sp * 4 : /[，、]/.test(c) ? sp * 2.2 : sp); }
    };
    step();
  }
  /* [S354] 對話頭像：實驗一號／Blip 用自己的臉（漸層 id 另取名，避免跟藏起來的「聊聊」卡撞名而畫成空白） */
  const dlgFace = (id, n) => id === 'exp1' ? EXP1_FLAT('dlg-face').replace(/x1([be])/g, 'x1d$1') : id === 'blip' ? BLIP_HEAD('dlg-face') : n.icon ? icon(n.icon) : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-4 3.5V15h-.5A2.5 2.5 0 0 1 5 12.5z" fill="currentColor"/></svg>';
  window.addEventListener('message', e => {   // 對話中的一句
    const d = e.data; if (!d || d.tunein !== 'dlgLine') return;
    const n = N[d.id] || (d.id === 'frog' ? { icon: 'water', cls: 'river' } : {}), last = d.i >= d.n - 1, cls = n.cls || (d.id === 'blip' ? 'blip' : d.id === 'exp1' ? 'exp1' : 'flower'), own = d.id === 'flower' && !S.tutDone && !S.tutHi;   /* [S48] own＝教學前老闆說世界觀 */
    S.talkOn = true; if (TPUB.who !== d.id) talkPub(d.id, d.x, d.z);
    const prog = d.n > 1 ? '<span class="dlg-dots" role="img" aria-label="第 ' + (d.i + 1) + ' 句，共 ' + d.n + ' 句">' + Array.from({ length: d.n }, (_, k) => '<i class="' + (k === d.i ? 'on' : k < d.i ? 'dn' : '') + '"></i>').join('') + '</span>' : '';   /* [P44] 對話卡：說話的人、頁數文字、一個氣泡、一顆按鈕 */
    openSheet('<div class="dlg l-' + cls + '"><div class="dlg-who"><span class="ico">' + dlgFace(d.id, n) + '</span><b>' + escH(d.who) + '</b>' + prog + CLOSE + '</div>' +
      '<div class="dlg-bub">' + nbDlg(d.text) + '</div>' + (Array.isArray(d.ch) && d.ch.length ? '<div class="dlg-ch" role="group" aria-label="你想">' + d.ch.map(c => '<button type="button" class="dlg-opt" data-pk="' + escH(c.k) + '">' + escH(c.t) + '</button>').join('') + '</div>' : '') + '<button class="dlg-go' + (Array.isArray(d.ch) && d.ch.length ? ' alt' : '') + '" type="button" id="dlgNext">' + (last ? (own ? '開始教學' : (Array.isArray(d.ch) && d.ch.length ? '先這樣，我去找' : '好，我去找')) : '繼續') + '</button>' + (own && !last && !tutFirst() ? '<button class="btn-text dlg-skip" type="button" id="dlgSkip">跳過</button>' : '') + '</div>');
    try { $('#sheet').classList.add('dlgmode'); document.body.classList.add('talking'); } catch (x) {}
    { const sk = $('#dlgSkip'); if (sk) sk.addEventListener('click', () => { try { ensureAudio(); sfx.tap(); } catch (x) {} try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage({ tunein: 'talkStop' }, '*'); } catch (x) {} S.tutHi = true; S.talkOn = false; try { closeSheet(); } catch (x) {} try { sessSave(); } catch (x) {} try { tutTick(); } catch (x) {} }); }   /* [S48] 跳過世界觀：直接進教學 */
    try { ensureAudio(); typeBub(d.id); } catch (x) {}   /* [S62] 逐字＋配音 */
    $$('.dlg-opt').forEach(ob => ob.addEventListener('click', () => { try { ensureAudio(); sfx.tap(); } catch (x) {} if (TYP.on) TYP.fin(); try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage({ tunein: 'talkPick', k: ob.getAttribute('data-pk') }, '*'); } catch (x) {} }));   /* [S138] 選擇式對話 */
    const b = $('#dlgNext'); if (b) b.addEventListener('click', () => { if (TYP.on) { TYP.fin(); return; } try { ensureAudio(); sfx.tap(); } catch (x) {} try { const fr = $('#uFrame'); fr && fr.contentWindow && fr.contentWindow.postMessage({ tunein: 'talkNext' }, '*'); } catch (x) {} });
  });
  window.addEventListener('message', e => {   // 3D 小鎮說對話結束了（例如被重置）：收起對話卡
    const d = e.data; if (!d || d.tunein !== 'dlgClose') return;
    if (S.talkOn) { S.talkOn = false; closeSheet(); }
    if (TPUB.who) talkPub('');
  });
  window.addEventListener('message', e => {   // 頭上的 UI 搬到畫面左上角：我與其他玩家的名字、Blip 說的話
    const d = e.data; if (!d || d.tunein !== 'hud') return; T3N.t = Date.now();   /* [S60] 小鎮畫面有在回報 */
    let hb = $('#t3hud'); if (!hb) { hb = document.createElement('div'); hb.id = 't3hud'; const w = $('#mapWrap'); if (!w) return; w.appendChild(hb); }
    const pill = (p, you) => '<span class="t3p"><i style="background:' + escH(p.c || '#F3AAB1') + '"></i>' + escH(p.n) + (you ? '<em>你</em>' : '') + '</span>';
    const names = [], oth = d.others || [];   /* [S19] 我的名字＋其他玩家人數合成一顆「ZZ 你 ＋1」，上排少一個標籤 */
    if (d.me && d.me.n) names.push('<span class="t3p"><i style="background:' + escH(d.me.c || '#F3AAB1') + '"></i>' + escH(d.me.n) + '<em>你</em>' + (oth.length ? '<b class="t3n">＋' + oth.length + '</b>' : '') + '</span>'); else oth.slice(0, 3).forEach(p => names.push(pill(p, false)));
    hb.innerHTML = (names.length ? '<div class="t3row">' + names.join('') + '</div>' : '') + (d.blip ? '<div class="t3say"><b>Blip</b>' + escH(d.blip) + '</div>' : '') + (d.npc && d.npc.text ? '<div class="t3say"><b>' + escH(d.npc.who) + '</b>' + escH(d.npc.text) + '</div>' : '');
    hb.hidden = !hb.innerHTML;
  });
  function talkCardShow(id, delay) {   /* [S159] 說話卡延遲浮出：對話中、剛聊完 5 秒內、已走開都不出現 */
    clearTimeout(T3N.tm); T3N.tm = setTimeout(() => { const b = $('#t3talk'); if (!b || T3N.id !== id || S.talkOn) return; const w = (T3N.coolUntil || 0) - Date.now(); if (w > 0) { talkCardShow(id, w + 60); return; } b.hidden = false; try { placeTalk(); } catch (x) {} }, delay);
  }
  window.addEventListener('message', e => {
    const d = e.data; if (!d || !d.tunein || (d.tunein !== 'near' && d.tunein !== 'far')) return;
    T3N.id = d.tunein === 'near' ? (d.id || '') : ''; try { uqUpdate(); } catch (x) {}
    let b = $('#t3talk');
    if (d.tunein === 'far') { clearTimeout(T3N.tm); if (b) b.hidden = true; return; }
    if (!b) { b = document.createElement('button'); b.id = 't3talk'; b.type = 'button'; b.className = 't3card'; document.body.appendChild(b); b.addEventListener('click', () => { const id = b.getAttribute('data-id'); try { ensureAudio(); sfx.tap(); } catch (x) {} if (id) { b.hidden = true; try { const fr = $('#uFrame'); fr.contentWindow.postMessage({ tunein: 'talk', id }, '*'); } catch (x) {} } }); }
    { const nm = d.name === '奶奶' ? '老鼠奶奶' : (d.name || '居民'); const AVX = d.id === 'blip' ? BLIP_HEAD('tk-img') : d.id === 'exp1' ? EXP1_FLAT('tk-img') : '<svg viewBox="0 0 24 24"><path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-4 3.5V15h-.5A2.5 2.5 0 0 1 5 12.5z" fill="currentColor"/></svg>';   /* [S80b] Blip／實驗一號用自己的臉當頭像 */
    b.innerHTML = '<span class="tk-av" aria-hidden="true">' + AVX + '</span><span class="tk-tx"><b>' + nm + '</b><small>' + (d.id === 'flower' && !S.tutDone && !S.tutHi ? '聽老闆說說小鎮' : ((!S.tutDone || !S.planted.length) && !seedsGet().length && !S.planted.length ? '問問下一步' : (d.id === 'blip' || d.id === 'exp1') ? '聊聊收到的聲音' : '聊聊天')) + '</small></span><span class="tk-ar" aria-hidden="true"><i>聊聊</i><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>'; b.setAttribute('aria-label', '和' + nm + '聊聊天'); } b.setAttribute('data-id', d.id); b.hidden = true; talkCardShow(d.id, 450);   /* [S159] 走近要站穩 0.45 秒才浮出「聊聊」卡（走過去不閃一下） */
  });
  let TKP = null;
  window.addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'npcPos') return; TKP = { x: d.x, y: d.y, w: d.w || 1, h: d.h || 1, ok: !!d.ok, t: Date.now() }; try { placeTalk(); } catch (x) {} });   /* [S15] 居民位置（小鎮每 0.1 秒回報一次），說話鈕跟著居民走 */
  /* [S141] 直拿時「附近玩家小卡」：固定在小鎮畫面底部中央；說話鈕（Blip／居民）出現時就疊在它正上方，不再互相蓋住 */
  function placeUq(r) {
    const q = $('#uq'); if (!q || q.hidden) return; const tb = $('#t3talk'), tv = tb && !tb.hidden && tb.style.visibility !== 'hidden' && tb.offsetWidth > 0;
    const edge = (tv ? tb.getBoundingClientRect().top : Math.min(r.bottom, ($('#dpad') && !$('#dpad').hidden ? $('#dpad').getBoundingClientRect().top : r.bottom))) - 10;
    const L = Math.round(r.left + r.width / 2) + 'px', T = Math.round(edge - 28) + 'px';   /* [S287] 固定用 56px 高度算（原本用實際高度，內容一變就位移）；只在數值真的變了才寫入 */
    if (q.style.left !== L) q.style.left = L; if (q.style.top !== T) q.style.top = T;
  }
  function placeTalk() { const b = $('#t3talk'), f = $('#uFrame'); if (!b || !f || !document.body.classList.contains('ufull')) return; const r = f.getBoundingClientRect(); if (r.width < 40) return;
    if (matchMedia('(orientation:portrait) and (max-width:600px)').matches) {   /* [S21] 直拿：對話鈕固定在小鎮畫面底部中央（拇指好按、不蓋居民、不隨居民位置跳動＝不閃） */
      const dp = $('#dpad'), dq = dp && !dp.hidden ? dp.getBoundingClientRect() : null, sb = dq && dq.top > r.top + 100 ? dq.top : r.bottom, fc = $('#flwCard'), fo = !!(fc && !fc.hidden), bh = 64;
      b.style.left = (r.left + r.width / 2) + 'px'; b.style.bottom = 'auto'; b.style.top = Math.round(sb - bh - 14) + 'px'; b.style.visibility = fo ? 'hidden' : ''; placeUq(r); return; }
    if (TKP && TKP.ok && Date.now() - TKP.t < 800 && !b.hidden) { const bw = b.offsetWidth || 180, bh = b.offsetHeight || 48, px = r.left + TKP.x * r.width / TKP.w, py = r.top + TKP.y * r.height / TKP.h - bh - 14; b.style.left = Math.max(r.left + bw / 2 + 10, Math.min(r.right - bw / 2 - 10, px)) + 'px'; const ls = matchMedia('(orientation:landscape) and (max-height:520px)').matches; b.style.top = Math.max(r.top + (ls ? 64 : 130), Math.min(r.bottom - (ls ? 130 : 230), py)) + 'px'; }
    else { b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = (r.top + 124) + 'px'; } b.style.bottom = 'auto';   /* [S7] 對話卡放畫面上方（HUD 下面），不再擠在方向鍵／走路鍵中間 */ const q = $('#uq'); if (q) { q.style.left = (r.left + r.width / 2) + 'px'; q.style.top = (r.bottom - 142) + 'px'; } }   /* [P94] 說話鈕放方向鍵正上方、不蓋 Ping */   /* 說話鈕固定在方向鍵正上方（原本會被方向鍵蓋住、誤觸） */   /* 說話鈕放在方向鍵上方，不壓到方向鍵 */
  window.addEventListener('resize', placeTalk);
  function ctlStop() { Object.keys(CTL.held).forEach(k => { if (CTL.held[k]) ctlHold(k, false); }); }
  document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('#dpad .dk'); if (!b) return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} ctlHold(b.getAttribute('data-k'), true); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => document.addEventListener(t, e => { const b = e.target.closest && e.target.closest('#dpad .dk'); if (b) ctlHold(b.getAttribute('data-k'), false); }));
  /* 動作鍵：鎖定／確認／返回（Unity 裡 Ping 站定後用耳朵偵測；鎖定後上下鍵＝對焦、左右鍵＝微調視線） */
  document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('#dpad .ak'); if (!b) return; e.preventDefault(); const k = b.getAttribute('data-a'); CTL[k]++; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 160); if (uMode === 1) ctlSend(); });
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('#dpad')) e.preventDefault(); });
  window.addEventListener('blur', ctlStop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctlStop(); });
  /* 保險：手指全部離開螢幕（或被系統手勢打斷）時，一定把所有方向鍵放開，避免按鍵卡在『按住』 */
  ['touchend', 'touchcancel'].forEach(t => document.addEventListener(t, e => { if (!e.touches || e.touches.length === 0) ctlStop(); }, { passive: true }));
  /* [S113] 老師手機玩到一半走不動：多指操作時（一指走、一指轉身或按跑步），iOS 偶爾吃掉其中一指的 pointerup，按鍵就卡在「按住」，之後再按也沒反應。每次觸控事件後，把「沒有任何手指還壓在上面」的方向鍵一律放開 */
  ['touchstart', 'touchend', 'touchcancel'].forEach(t => document.addEventListener(t, e => {
    try {
      const live = {}; for (let i = 0; i < (e.touches ? e.touches.length : 0); i++) { const el = e.touches[i].target && e.touches[i].target.closest && e.touches[i].target.closest('#dpad .dk'); if (el) live[el.getAttribute('data-k')] = 1; }
      if (e.touches && e.touches.length) Object.keys(CTL.held).forEach(k => { if (CTL.held[k] && !live[k]) ctlHold(k, false); });
    } catch (x) {}
  }, { passive: true }));
  setInterval(() => { try { if (U.m === 1 && !CTL.hb) CTL.hb = setInterval(ctlSend, 250); } catch (x) {} }, 1500);   /* [S113] 心跳被停掉沒重開時補開（小鎮 1.5 秒收不到心跳會自動讓 Ping 停下） */
  /* ═════════ [P30] 開場教學：做完才能自由逛 ═════════
     歡迎 → 走走看 → 打開探測器 → 跟著箭頭 → 調清楚 → 種花；教學中小鎮只開一個教學聲音點、活動範圍縮小，結束後才解鎖全圖。
     每一步都由「玩家真的做了」才換下一步（走路、開探測器、靠近、收下、種花），不靠按「下一步」。 */
  const TUTS = [   /* [S287] 每步只留一句完整的話，不堆說明 */
    { h: '歡迎來到聲音小鎮', p: '收集聲音，讓小鎮熱鬧' },
    { s: TMV ? '推圓鍵走走看' : '按住向上鍵走走看', h: '試著走走看', p: TMV ? '推下面的圓鍵，走走看。' : '按住右下的向上鍵，往前走。' },
    { s: '按「探測器」', h: '打開探測器', p: '按下方的「探測器」鍵。' },
    { s: '走進發光的圈', h: '照著方向走', p: '走進前面發光的圈。' },
    { s: '慢慢拖到最清楚', h: '調清楚', p: '慢慢拖滑桿，停在最清楚的位置。' },
    { s: '在小鳥旁按「種花」', h: '種在小鳥旁', p: '按下方的「種花」，把聲音種下去。' },
    { h: '小鳥飛來了', p: '別的聲音要種對地方，地圖有標記。' }
  ];
  const MVL = [   /* [S353] 移動分三步教，一次只學一件事 */
    { s: '圓鍵往上推', h: '往前走', p: '把圓鍵往上推。' },
    { s: '左右推推看', h: '轉個彎', p: MVF ? '往哪推就往哪走，往正下拉倒退。' : '左右推轉彎，往下拉倒退。' },
    { s: '點小人鍵跑步', h: '跑跑看', p: '點小人鍵開始跑，再點一下走路。' }
  ];
  const mvLesson = i => TMV && !S.tutMv && TUTO.sub < 3 && (i === 1 || (i === 0 && !!S.tutOwn));
  const runOpen = () => !tutActive() || !!S.tutMv || TUTO.sub >= 2;   /* [S353] 奔跑鍵在移動教學第三步就開放 */
  const TUT_NEAR = { s: '走進圈裡調聲音', h: '聲音點出現了', p: '走進圈裡，把聲音調清楚。' };
  const TUT_BIRD = { s: '走到小鳥旁', h: '走到小鳥旁', p: '跟著箭頭走過去。' };   /* [S367] 第 5 步分兩句：先走過去，再種 */
  const TUTO = { on: false, ack: 0, mvT: 0, go: 0, plAt: 0, sub: 0, subT: 0, all: 0 };
  const CINE = { on: false };
  const tutActive = () => U.m === 1 && S.started && !S.ended && !S.tutDone && !!(CODEX && CODEX.cfg);
  function tutIdx() {   // 0 歡迎　1 走走看　2 探測器　3 跟箭頭　4 調清楚　5 種花　6 完成
    if (!S.tutHi) return 0; if (S.tutPl) return 6;
    if (TN.on) return 4; if (seedsGet().length > 0) return 5; if (DETS.on) return 3; if (!S.tutMv) return 1; return 2;
  }
  function tutNow() { return tutActive() ? { n: tutIdx() } : null; }
  const INTRO = [
    { h: '先去找花店老闆', p: '小鎮太安靜了，老闆知道原因。' }
  ];   /* [S48] 開場改成「先去找花店老闆」：世界觀由老闆用 3 小段對話說（town3d OWNER_INTRO），聽完才進教學步驟 1 */   /* [S15] 教學前說明：聲音花＋小鎮熱鬧 */
  let tmEl = null, tmN = null, tmP = 0;
  function tutModal(n) {
    if (n === null) { tmP = 0; if (tmEl && !tmEl.hidden) { tmEl.classList.add('out'); const el0 = tmEl; setTimeout(() => { if (tmN === null) el0.hidden = true; }, 400); } tmN = null; return; }
    if (!tmEl) {
      tmEl = document.createElement('div'); tmEl.className = 'sdx-tm'; tmEl.setAttribute('role', 'dialog'); tmEl.setAttribute('aria-modal', 'true'); tmEl.hidden = true;
      tmEl.innerHTML = '<div class="sdx-tmc">' + BLIP_FLAT('sdx-tmi') + '<h3 class="sdx-tmh"></h3><p class="sdx-tmp"></p><div class="sdx-tmd" aria-hidden="true"></div><button type="button" class="btn btn-ink btn-block sdx-tmb"></button></div>';
      document.body.appendChild(tmEl);
      tmEl.querySelector('.sdx-tmb').addEventListener('click', () => {
        try { ensureAudio(); A.init(); sfx.tap(); } catch (x) {}
        if (tmN === 0) { S.tutOwn = true; } else if (tmN === 6) { S.tutDone = true; S.tutDoneAt = Date.now(); tutMark(); try { if (NET.on) netPost('/tutdone', { pid: NET.pid }); } catch (x) {} try { localStorage.setItem('tunein.tutdone', String(Date.now())); } catch (e) {} toTown({ tunein: 'tut', on: false }); try { if (DETS.on) detSet(false); } catch (x) {} toast('完成！要找聲音再開探測器', 'ok', 3200); try { sessSave(); } catch (x) {} }
        tmN = null; tutTick();
      });
      const sk = document.createElement('button'); sk.type = 'button'; sk.className = 'btn btn-soft btn-block sdx-tms'; sk.textContent = '跳過教學'; tmEl.querySelector('.sdx-tmc').appendChild(sk);
      sk.addEventListener('click', () => { try { sfx.tap(); } catch (x) {} tutSkipAsk(); });
    }
    if (tmN !== n) { tmN = n; const TX = n === 0 ? INTRO[tmP] : TUTS[n]; tmEl.querySelector('.sdx-tmh').innerHTML = nb(TX.h); tmEl.querySelector('.sdx-tmp').innerHTML = nb(TX.p); tmEl.querySelector('.sdx-tmd').innerHTML = n === 0 && INTRO.length > 1 ? INTRO.map((_, j) => '<i' + (j === tmP ? ' class="on"' : '') + '></i>').join('') : ''; tmEl.querySelector('.sdx-tmb').textContent = n === 0 ? '去找老闆' : '自由逛逛'; const sk2 = tmEl.querySelector('.sdx-tms'); if (sk2) sk2.hidden = n !== 0; }   /* [S331] 第一次玩的人在開場卡也看得到「跳過教學」（按了會先確認） */
    const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null;
    if (r && r.width > 40) { tmEl.style.left = r.left + 'px'; tmEl.style.top = r.top + 'px'; tmEl.style.width = r.width + 'px'; tmEl.style.height = r.height + 'px'; }
    tmEl.classList.remove('out'); tmEl.hidden = false;
  }
  /* [S113] 新按鍵說明：教學結束後（或以前已完成教學、還沒看過）第一次進探索，跳出一張說明卡，只出現一次。跑步鍵、探測器電量、種花、圖鑑、收合工具列 */
  const KI = { el: null, done: false };
  function kiSeen() { try { return localStorage.getItem('tunein.keyintro4') === '1'; } catch (e) { return false; } }
  function kiTick() {
    try {
      if (KI.done || kiSeen()) { KI.done = true; return; }
      const sh = $('#sheet'); if (!(U.m === 1 && S.started && !S.ended && S.tutDone && S.screen === 'explore' && !S.talkOn && !CINE.on && !(sh && !sh.hidden) && Date.now() - (S.tutDoneAt || 0) > 3500 && NET.joined)) return;
      if (!KI.el) {
        const rows = [['#F8B3D0', '<svg viewBox="0 0 30 30" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="6" r="2.6" fill="currentColor" stroke="none"/><path d="M16.5 11l-3 8M16 12.5l5 2.5 3-3M15.5 13l-5 1-2 4M13.5 19l5 3-1 6M13.5 19l-4 5-5 0"/></svg>', '跑步鍵', '點一下切換'], ['#8CCBEF', '<svg viewBox="0 0 30 30" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 18a10 10 0 0 1 20 0M10 18a5 5 0 0 1 10 0" stroke-width="3"/><circle cx="15" cy="18.5" r="2.2" fill="currentColor" stroke="none"/></svg>', '探測器', '聽聲音，耗電'], ['#E6F4FD', '<svg viewBox="0 0 30 30" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g fill="currentColor" stroke="none"><circle cx="15" cy="7.5" r="3.6"/><circle cx="22" cy="12.6" r="3.6"/><circle cx="19.4" cy="21" r="3.6"/><circle cx="10.6" cy="21" r="3.6"/><circle cx="8" cy="12.6" r="3.6"/></g><circle cx="15" cy="15" r="3" fill="#FFF8EC" stroke="none"/></svg>', '種花', '種進小鎮'], ['#FCFCFC', '<svg viewBox="0 0 30 30" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="5" width="16" height="20" rx="3.5"/><path d="M11 5.5h8M11 12h8M11 17h8"/></svg>', '清單', '看目標'], ['#FCFCFC', '<svg viewBox="0 0 30 30" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12l7 7 7-7" stroke-width="3"/></svg>', '收合', '收起工具列']];   /* [S116] 圖示磚：用真實按鈕的圖示和顏色，說明只留 ≤6 字 */
        const el = document.createElement('div'); el.className = 'sdx-tm sdx-ki'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
        el.innerHTML = '<div class="sdx-tmc"><h3 class="sdx-tmh">新按鍵說明</h3><ul class="sdx-kil">' + rows.map(r => '<li class="ki-t"><b class="ki-i" aria-hidden="true" style="background:' + r[0] + '">' + r[1] + '</b><strong>' + r[2] + '</strong><small>' + r[3] + '</small></li>').join('') + '</ul><button type="button" class="btn btn-ink btn-block sdx-kib">知道了</button></div>';
        document.body.appendChild(el); KI.el = el;
        el.querySelector('.sdx-kib').addEventListener('click', () => { try { ensureAudio(); } catch (x) {} try { localStorage.setItem('tunein.keyintro4', '1'); } catch (x) {} KI.done = true; el.hidden = true; });
      }
      const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null;
      if (r && r.width > 40) { KI.el.style.left = r.left + 'px'; KI.el.style.top = r.top + 'px'; KI.el.style.width = r.width + 'px'; KI.el.style.height = r.height + 'px'; }
      KI.el.hidden = false;
    } catch (e) {}
  }
  /* [S330] 不再一次跳出 5 項「新按鍵說明」（資訊一次炸開）；改成用到才出現＋下一步提示 */

  /* ═════════ [S116] 小鎮地圖：工具列「地圖」鍵點開一張紙卡地圖（老師建議）。資料由 town3d 回報（見 town3d.js mapPosts）；
     只畫河、池塘、山、居民、小鳥、你和朋友；不畫聲音點（沒開探測器不提示聲音在哪）。選了種子時用黃色圈出「種在這裡會有反應」的範圍 ═════════ */
  const MP = { el: null, on: false, d: null, base: null };
  function mapOpen() {
    if (!MP.el) {
      const el = document.createElement('div'); el.className = 'sdx-tm sdx-ki sdx-mo'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '小鎮地圖');
      el.innerHTML = '<div class="sdx-tmc"><div class="mo-h"><b>小鎮地圖</b><button type="button" class="mo-x" aria-label="關閉地圖"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button></div>'
        + '<div class="mo-w"><svg class="mo-m" viewBox="-26 -26 412 412" role="img" aria-label="小鎮地圖"><image x="-26" y="-26" href="map_bg.svg?m=2&v=' + ((document.getElementById('verTag') || {}).textContent || '').replace(/\D/g, '') + '" width="412" height="412"/><g class="mo-g"></g>'
        + '</svg></div><p class="mo-t"></p></div>';
      document.body.appendChild(el); MP.el = el;
      el.querySelector('.mo-x').addEventListener('click', mapClose); el.addEventListener('click', e => { if (e.target === el) mapClose(); });
    }
    MP.on = true; MP.el.hidden = false; let sk = ''; try { const sd = seedsGet(); sk = (TR.sel >= 0 && sd[TR.sel]) ? sd[TR.sel].k : (sd[0] ? sd[0].k : ''); } catch (x) {} toTown({ tunein: 'mapOn', on: 1, sel: sk }); mapRender();
  }
  function mapClose() { MP.on = false; if (MP.el) MP.el.hidden = true; toTown({ tunein: 'mapOn', on: 0 }); }
  function mapRender() {
    if (!MP.el || !MP.on) return; const d = MP.d, gEl = MP.el.querySelector('.mo-g'), tx = MP.el.querySelector('.mo-t');
    if (!d) { gEl.innerHTML = ''; tx.textContent = '地圖載入中…'; return; }
    const S = p => [+(p[0] / 320 * 360).toFixed(1), +(p[1] / 290 * 360).toFixed(1)], pl = a => (a || []).map(p => S(p).join(',')).join(' '), z = d.zone, me = S(d.me), yaw = d.me[2] || 0;
    const chip = (x, y, t, k) => { const w = Math.max(30, String(t).length * 15 + 18); return '<g class="' + (k || '') + '" transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + F.toFixed(3) + ')"><rect x="' + (-w / 2).toFixed(1) + '" y="-12" width="' + w + '" height="24" rx="12" fill="#FFFDF7" stroke="#111" stroke-width="1.8"/><text x="0" y="5.2" text-anchor="middle" font-size="15" font-weight="800" fill="#111">' + escH(t) + '</text></g>'; };
    let g = '', tgt = null, mTxt = '', F = 1, vb = '6 6 348 348';   /* [S198] F＝縮放補償：地圖放大時圖標、文字維持同樣大小 */
    /* 種花範圍：透明黃色疊在地形上（multiply 讓山、路、河還看得到） */
    if (z) {
      const cs = (z.c || []).map(q => ({ c: S(q), r: q[2] })), band = z.cat === 'fish' && (d.river || []).length ? '<polyline points="' + pl(d.river) + '" fill="none" stroke-linecap="round" stroke-linejoin="round"' : '', bw = Math.round(2 * z.rg);
      cs.forEach(o => { const dx = me[0] - o.c[0], dy = me[1] - o.c[1], dl = Math.hypot(dx, dy) || 1, k = Math.min(dl, o.r * .6) / dl, px = o.c[0] + dx * k, py = o.c[1] + dy * k, dd = Math.hypot(px - me[0], py - me[1]); if (!tgt || dd < tgt.d) tgt = { x: px, y: py, d: dd }; });
      if (z.cat === 'fish') (d.river || []).concat(d.ponds || []).forEach(q => { const c = S(q), dd = Math.hypot(c[0] - me[0], c[1] - me[1]); if (!tgt || dd < tgt.d) tgt = { x: c[0], y: c[1], d: dd }; });
    }
    /* [S198] 地圖視窗：沒有目標時看整座小鎮（裁掉外圍水面，滿版不畫邊框）；有目標時放大到「玩家 ↔ 要種的地方」的範圍，隨玩家移動變化 */
    { let x0 = 6, y0 = 6, sz = 348;
      if (z && !z.inr && !z.any && tgt) { const bx = Math.abs(tgt.x - me[0]), by = Math.abs(tgt.y - me[1]); sz = Math.min(348, Math.max(150, Math.max(bx, by) * 2 + 110)); const cx = (tgt.x + me[0]) / 2, cy = (tgt.y + me[1]) / 2; x0 = Math.min(386 - sz, Math.max(-26, cx - sz / 2)); y0 = Math.min(386 - sz, Math.max(-26, cy - sz / 2)); }
      vb = x0.toFixed(1) + ' ' + y0.toFixed(1) + ' ' + sz.toFixed(1) + ' ' + sz.toFixed(1); F = sz / 412; }
    /* 只顯示「種哪裡」：圓形圖標（白底珊瑚框、裡面是該聲音的小圖），中心＝地點；你＝黑點＋朝向扇形 */
    const ICO = { mtn: '<path d="M-9 6L-3 -6L1 0L4 -4L9 6Z"/>', fish: '<ellipse cx="-1.5" rx="6.5" ry="4.2"/><path d="M4 0L9 -4.5V4.5Z"/>', chick: '<circle cy="1" r="6.4"/><path d="M5 -.5L10 1L5 2.6Z"/>', mush: '<path d="M-8.5 1.2A8.5 8.5 0 0 1 8.5 1.2Z"/><rect x="-2.6" y="1" width="5.2" height="6.4" rx="2.2"/>', bird: '<path fill-rule="evenodd" transform="translate(0 1.2) scale(.92)" d="M-11 -6.5L-5 -2.6C-4 -7 -1 -9.4 2.6 -9.4C5.8 -9.4 8 -7.2 8.2 -4.6L11.4 -3L8.2 -1.6C8.2 3.8 4.6 6.6 0 6.6C-4.6 6.6 -7.6 3.6 -8.4 -.4ZM2.3 -4.6a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0ZM-5.4 .2C-4 4.6 1.8 5.2 3.9 .6C4.2 -.2 3 -.7 2.5 .1C.9 3.4 -2.9 3 -4 -.2C-4.3 -1.1 -5.7 -.7 -5.4 .2Z"/>' };
    const mk = (x, y, cat) => '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + F.toFixed(3) + ')"><circle r="22" fill="none" stroke="#E24A66" stroke-width="2.6"><animate attributeName="r" values="22;38" dur="1.8s" repeatCount="indefinite"/><animate attributeName="opacity" values=".7;0" dur="1.8s" repeatCount="indefinite"/></circle><circle r="28" fill="#E24A66" stroke="#fff" stroke-width="4"/><g fill="#fff" transform="scale(1.75)">' + (ICO[cat] || ICO.mtn) + '</g></g>' + chip(x, y + 46 * F, '種這裡', 'mo-lb');   /* [S80b] 目標改成實心珊瑚大圓＋白圖＋「種這裡」文字 */
    if (z && !z.inr && tgt) { g += '<line x1="' + me[0] + '" y1="' + me[1] + '" x2="' + tgt.x.toFixed(1) + '" y2="' + tgt.y.toFixed(1) + '" stroke="#E24A66" stroke-width="' + (3 * F).toFixed(2) + '" stroke-dasharray="' + F.toFixed(2) + ' ' + (7 * F).toFixed(2) + '" stroke-linecap="round"/>' + mk(tgt.x, tgt.y, z.cat); mTxt = '約 ' + Math.max(1, Math.round(Math.hypot(tgt.x - me[0], tgt.y - me[1]))) + ' 公尺，沿著點點走'; }
    /* [S127] 固定地標圖示：花店（花）、奶奶家（小屋）、荷塘（水滴）；畫在目標圖標與你的下面，白底小圓＋藍紫／水藍，不閃不脈動 */
    const LI = { shop: ['#E26F93', '<g><circle cx="0" cy="-4.6" r="3.3"/><circle cx="4.4" cy="-1.4" r="3.3"/><circle cx="2.7" cy="3.7" r="3.3"/><circle cx="-2.7" cy="3.7" r="3.3"/><circle cx="-4.4" cy="-1.4" r="3.3"/><circle r="2.3" fill="#fff"/></g>', 14], home: ['#7E88E6', '<path d="M-8.5 0L0 -8L8.5 0H6V7.5H-6V0Z"/><rect x="-1.9" y="2" width="3.8" height="5.5" rx="1.2" fill="#fff"/>', 14], pond: ['#3FA9C2', '<path d="M0 -7.5C3.8 -2.2 6.4 .8 6.4 3.8A6.4 6.4 0 0 1 -6.4 3.8C-6.4 .8 -3.8 -2.2 0 -7.5Z"/>', 10.5] };
    const lm = (x, y, k) => { const q = LI[k], sc = q[2] / 14; return '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"><circle r="' + q[2] + '" fill="#fff" stroke="' + q[0] + '" stroke-width="2.6"/><g fill="' + q[0] + '" transform="scale(' + (k === 'pond' ? .82 : 1) + ')">' + q[1] + '</g></g>'; };
    const LN = { shop: '花店', home: '奶奶家' }; let lg = ''; (d.lmk || []).forEach(q => { if (!LN[q[0]]) return; const c = S([q[1], q[2]]); lg += '<g transform="translate(' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + ') scale(' + (1.95 * F).toFixed(3) + ')"><circle r="14" fill="#fff" stroke="' + LI[q[0]][0] + '" stroke-width="2.6"/><g fill="' + LI[q[0]][0] + '">' + LI[q[0]][1] + '</g></g>' + chip(c[0], c[1] + 38 * F, LN[q[0]], 'mo-lb'); }); g = lg + g;   /* [S80b] 池塘小水滴不畫（底圖本來就是藍色水面）；花店、奶奶家改大圖示＋名字 */
    const a0 = -34 * Math.PI / 180, a1 = 34 * Math.PI / 180, R = 60 * F;   /* [S167] 面向扇形加大、外緣加一個黑色箭頭：圖釘很大會蓋住原本的小扇形，看不出玩家朝哪裡 */
    g += '<g transform="translate(' + me[0] + ' ' + me[1] + ')"><g transform="rotate(' + (yaw * 180 / Math.PI).toFixed(0) + ')"><path d="M0 0L' + (Math.sin(a0) * R).toFixed(1) + ' ' + (-Math.cos(a0) * R).toFixed(1) + 'A' + R + ' ' + R + ' 0 0 1 ' + (Math.sin(a1) * R).toFixed(1) + ' ' + (-Math.cos(a1) * R).toFixed(1) + 'Z" fill="rgba(17,17,17,.2)"/></g></g>';
    g += '<g transform="translate(' + me[0] + ' ' + me[1] + ') scale(' + F.toFixed(3) + ')"><circle r="17" fill="rgba(255,255,255,.55)"/><g transform="rotate(' + (yaw * 180 / Math.PI).toFixed(0) + ')"><path d="M0 -21L15 15L0 8L-15 15Z" fill="#111" stroke="#fff" stroke-width="3.4" stroke-linejoin="round"/></g></g>';   /* [S176] 自己＝黑色導航箭頭（白外框＋白色底圈），箭頭尖端直接指向面向方向，不再用圖釘＋「你」 */
    /* [S188] 所有「種了有反應」的地方一次標出來（山、河、小雞、蘑菇）：小圓章＋圖例；選了種子時，那一類畫大一點，其他類淡一點 */
    /* [S253] 種花地點「一定要標在地圖上」：不論有沒有選種子、玩家是否已站在範圍內，所有地點的圓章都畫出來；選了種子時，那一類畫大一點、其他類淡一點 */
    { const PZ = d.pz || {}, hi = z && z.cat; let pg = '';
      ['mtn', 'fish', 'chick', 'mush', 'bird'].forEach(c => (PZ[c] || []).forEach(q => { const p = S(q), on = !hi || c === z.cat, k = on ? .8 : .6; pg += '<g transform="translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ') scale(' + F.toFixed(3) + ')" opacity="' + (on ? 1 : .5) + '"><circle r="' + (21 * k).toFixed(1) + '" fill="#fff" stroke="#E24A66" stroke-width="3.2"/><g fill="#E24A66" transform="scale(' + (1.35 * k).toFixed(2) + ')">' + ICO[c] + '</g></g>'; }));
      g = pg + g; }
    gEl.innerHTML = g; try { MP.el.querySelector('.mo-m').setAttribute('viewBox', vb); } catch (x) {}
    tx.textContent = mTxt ? mTxt : !z ? '圓章是種了會有反應的地方。山邊、河邊、小雞、蘑菇旁都有。' : z.any ? '這個聲音可以種在小鎮的任何地方。' : z.inr ? '你現在就在可以種花的位置，按下「種下」就可以了。' : '沿著地圖上的標記走，抵達後就能種花。';
  }
  window.addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'mapdata') return; try { MP.d = Object.assign({}, MP.base || {}, d); MP.d.zone = d.zone; if (d.full) MP.base = d; mapRender(); } catch (x) {} });
  setInterval(() => { try { if (MP.on && (S.ended || S.screen !== 'explore' || U.m !== 1 || (typeof tutActive === 'function' && tutActive()))) mapClose(); } catch (e) {} }, 1000);

  /* [P42] 教學浮動提示：直接疊在小鎮畫面中間偏上（Ping 上方），大字，做完該步自動換；步驟 3 有箭頭提示列，不重複 */
  let coEl = null, coN = null, klEl = null, coOff = null;   /* [S293] coOff＝說明被玩家收起（該步驟內；25 秒沒進展自動再出現，或點下方「新手教學」卡叫回來） */
  function tutKeys(on) {   /* [P125] 教學步驟 1：標籤直接貼在兩組按鍵上方（左＝轉身，右＝前進／後退），不再用一段字解釋 */
    on = false;   /* [S334] 名稱改用 CSS 常駐在按鍵下方 */
    if (!on) { if (klEl) klEl.forEach(e => { e.hidden = true; }); return; }
    const gs = $$('#dpad .dgrp'); if (gs.length < 2) return;
    if (!klEl) { klEl = ['轉身', '前進／後退'].map(t => { const e = document.createElement('div'); e.className = 'sdx-kl'; e.textContent = t; e.hidden = true; document.body.appendChild(e); return e; }); }
    gs.forEach((g, k) => { const r = g.getBoundingClientRect(), e = klEl[k]; if (!e || r.width < 20) { if (e) e.hidden = true; return; } e.style.left = (r.left + r.width / 2) + 'px'; e.style.top = (r.bottom + 12) + 'px'; e.hidden = false; });
  }
  /* [S291] 「跳過教學」改成正式按鈕：放在下方「新手教學」卡片右側（原本是提示框下的底線小字）。玩過的人才看得到（S113：第一次進來一定要走完） */
  let sbEl = null;
  function tutSkipBtn(i) {
    const g = $('#guide'), gr = g && !g.hidden ? g.getBoundingClientRect() : null, show0 = !!gr && gr.width > 60 && gr.height > 20 && ((i >= 1 && i <= 5) || (i === 0 && !!S.tutOwn && !document.body.classList.contains('talking') && !CINE.on)) && !(i === 4 && TN.on) && tutActive();
    if (!show0) tutSkipBtn.t = 0; else if (!tutSkipBtn.t) tutSkipBtn.t = Date.now();
    const show = show0 && Date.now() - tutSkipBtn.t > 2000;   /* [S294] 第一次玩的人也看得到（按下去還會先確認） */
    if (!show) { if (sbEl) sbEl.hidden = true; return; }
    if (!sbEl) { sbEl = document.createElement('button'); sbEl.type = 'button'; sbEl.className = 'sdx-skb'; sbEl.textContent = '跳過教學'; sbEl.setAttribute('aria-label', '跳過教學'); sbEl.hidden = true; document.body.appendChild(sbEl); sbEl.addEventListener('click', () => { try { sfx.tap(); } catch (x) {} tutSkipAsk(); }); }
    sbEl.hidden = false; const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null; if (r && r.width > 40) { sbEl.style.left = Math.round(r.left + 12) + 'px'; sbEl.style.top = Math.round(r.top + 8 + 36 + 8) + 'px'; }   /* [S331] 移到地圖左上角：不壓住下方卡片的說明 */
  }
  /* [S288] 教學中途跳過：玩過的人才看得到；按下去先問一次（誤觸代價高），確認才跳 */
  let skEl = null;
  function tutSkipAsk() {
    if (!tutActive()) return;
    if (!skEl) {
      skEl = document.createElement('div'); skEl.className = 'sdx-tm sdx-sk'; skEl.setAttribute('role', 'dialog'); skEl.setAttribute('aria-modal', 'true'); skEl.hidden = true;
      skEl.innerHTML = '<div class="sdx-tmc"><h3 class="sdx-tmh">跳過教學？</h3><p class="sdx-tmp">跳過後，功能全部打開。</p><button type="button" class="btn btn-ink btn-block" data-k="no">繼續教學</button><button type="button" class="btn-text sdx-tms" data-k="yes">跳過</button></div>';
      document.body.appendChild(skEl);
      skEl.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; try { sfx.tap(); } catch (x) {} skEl.hidden = true; if (b.getAttribute('data-k') === 'yes') tutSkipDo(); });
    }
    const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null; if (r && r.width > 40) { skEl.style.left = r.left + 'px'; skEl.style.top = r.top + 'px'; skEl.style.width = r.width + 'px'; skEl.style.height = r.height + 'px'; }
    skEl.hidden = false;
  }
  function tutSkipDo() {
    /* [S387] 跳過＝當作已經學過：功能全部打開，之後不再跳「新功能」卡、按鍵說明、交朋友教學（取代 S367 的逐步解鎖） */
    try { localStorage.setItem('tunein.ungate', '1'); localStorage.setItem('tunein.keyintro4', '1'); localStorage.setItem('tunein.bandIntro', '1'); localStorage.setItem('tunein.det1', '1'); const bp = $('#btnDet'); bp && bp.classList.remove('sdx-pulse'); } catch (e) {}
    try { if (FI.k) fiClose(false); FI_LIST.forEach(it => { if (it.k !== 'hi') FI.seen[it.k] = 1; }); fiSave(); } catch (e) {}
    try { ['m', 'q', 'plant', 'run', 's', 'mapSeen'].forEach(k => { GU.u[k] = 1; }); GU.fresh = {}; guSave(); $$('.sdx-new').forEach(b => b.classList.remove('sdx-new')); KI.done = true; } catch (e) {}
    S.tutHi = S.tutMv = S.tutHad = S.tutPl = true; S.tutDone = true; S.tutDoneAt = Date.now(); tutMark();
    try { if (NET.on) netPost('/tutdone', { pid: NET.pid, skip: 1 }); } catch (x) {} try { toTown({ tunein: 'tut', on: false }); } catch (x) {}
    try { if (TN.on) tnClose(); } catch (x) {} toast('功能全開了，開始探索吧', 'ok', 2800); try { sessSave(); } catch (x) {} tmN = null; tutTick();
    try { if (!FRT.st) frtSet('off'); lkTick(); } catch (e) {}   /* 'off'＝不教交朋友，但第一次交到朋友的獎勵照給 */
  }
  function tutCoach() { if (coEl) coEl.hidden = true; coN = null; }   /* [S331] 浮動說明泡泡拿掉：關掉後就不知道要做什麼；改成固定寫在下方卡片 */
  /* [P55] 教學種花步驟：小鳥在哪裡——畫面內＝小鳥頭上出現標籤；畫面外＝邊緣出現方向提示 */
  let bdEl = null, bdOn = false, ownOn = false;
  function birdMark(on) {
    if (on === bdOn) return; bdOn = on; TUTO.birdD = null; toTown({ tunein: 'birdMark', on });
    if (!on && bdEl) bdEl.hidden = true;
  }
  function ownMark(on) {   /* [S48] 教學第一步：畫面邊緣指向花店老闆（重用小鳥方向提示） */
    if (on === ownOn) return; ownOn = on; toTown({ tunein: 'birdMark', on, who: on ? 'owner' : '' });
    if (!on && bdEl) bdEl.hidden = true;
  }
  /* [S335] 方向提示不放畫面側邊：固定在 3D 畫面下緣正中間，箭頭轉向目標，文字直接說前後左右 */
  function dirPill(el, d, who) {
    const f = $('#uFrame'), r = f && !f.hidden ? f.getBoundingClientRect() : null;
    if (!el) { el = document.createElement('div'); el.className = 'sdx-bd'; el.setAttribute('role', 'status'); el.hidden = true; el.innerHTML = '<i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3 L19 20 L12 16 L5 20 Z" fill="currentColor"/></svg></i><b></b>'; document.body.appendChild(el); }
    if (!r || r.width < 40) { el.hidden = true; return el; }
    const a = Math.round(d.ang || 0), w = Math.abs(a) <= 35 ? '前面' : Math.abs(a) >= 145 ? '後面' : a > 0 ? '右邊' : '左邊', txt = who + '在' + w + '・' + d.dist + ' 公尺';
    el.firstChild.style.transform = 'rotate(' + a + 'deg)';
    if (el._txt !== txt) { el._txt = txt; el.lastChild.textContent = txt; }
    el.hidden = false; el.style.right = 'auto';
    el.style.left = Math.round(r.left + (r.width - el.offsetWidth) / 2) + 'px';
    let y = r.bottom - el.offsetHeight - 12; const tk = $('#t3talk'), q = tk && !tk.hidden && tk.getBoundingClientRect();
    if (q && q.height > 10 && getComputedStyle(tk).visibility !== 'hidden' && q.top < y + el.offsetHeight + 8) y = q.top - el.offsetHeight - 8;   /* 「聊聊」卡在的時候往上讓 */
    el.style.top = Math.round(y) + 'px';
    return el;
  }
  function birdDir(d) {
    if (bdOn) TUTO.birdD = +d.dist;
    if ((!bdOn && !ownOn) || CINE.on || d.vis) { if (bdEl) bdEl.hidden = true; return; }
    bdEl = dirPill(bdEl, d, d.who || '小鳥');
  }
  let tdEl = null;
  function tutDir(d) {   /* [S334] 「跟著箭頭走」時一定看得到箭頭 */
    if (d.vis || !tutActive() || tutIdx() !== 3 || CINE.on || document.body.classList.contains('talking')) { if (tdEl) tdEl.hidden = true; return; }
    tdEl = dirPill(tdEl, d, '聲音');
  }
  function tutTick() {
    try {
      if (TUTO.runOff && !CTL.joy) { TUTO.runOff = 0; CTL.run = false; const rb = $('#runBtn'); if (rb) { rb.classList.remove('on'); rb.setAttribute('aria-pressed', 'false'); } ctlCalc(); ctlSend(); }   /* [S354] 一直開著跑很難控制：教學跑完就收回 */
      const act = tutActive(); document.body.classList.toggle('tut', act);
      if (!act) { if (!TUTO.t0) TUTO.t0 = Date.now(); if (S.started && TUTO.go < 40 && (S.tutDone || S.tutOwn || S.tutHi || Date.now() - TUTO.t0 > 12000)) { TUTO.go++; toTown({ tunein: 'appearGo' }); }   /* [S53b] 教學還沒開始（歡迎卡還在）先不讓 Ping 出現，按「去找老闆」才出現＋播出現動畫（原本卡片後面就偷偷出現了） */ if (TUTO.on) { TUTO.on = false; tutModal(null); } birdMark(false); TUTO.birdFar = false; { const bd = $('#btnDet'); if (bd) bd.classList.remove('sdx-wait'); } tutCoach(null); tutSkipBtn(-1); tutKeys(false); splTick(-1); document.body.removeAttribute('data-tut'); document.body.removeAttribute('data-mvl'); return; }
      if (!TUTO.on) { TUTO.on = true; TUTO.ack = 0; }
      if (S.tutOwn && !S.tutHi && S.started && TUTO.go < 40) { TUTO.go++; toTown({ tunein: 'appearGo' }); }   /* [S53] 按完歡迎卡「去找老闆」就讓 Ping 出現（原本要聽完老闆才出現，結果找老闆那步看不到 Ping） */
      if (TUTO.ack < 40 && S.tutHi) { TUTO.ack++; toTown({ tunein: 'tut', on: true }); }   // 小鎮還沒載好時重送，直到它回報 tutState
      const n = seedsGet().length; if (n > 0) S.tutHad = true;
      if (S.tutHad && !S.tutPl && !TN.on && n === 0) { S.tutPl = true; TUTO.plAt = Date.now(); }   // 收過種子、口袋又空了＝種下去了
      let i = tutIdx();
      if (i === 0 && (GU.u.m || GU.u.q || GU.u.s || GU.u.plant || GU.u.run)) guReset();
      if (i === 0 && !S.tutOwn) { TUTO.hit = -1; TUTO.sub = 0; TUTO.subT = 0; TUTO.all = 0; TUTO.mvT = 0; }
      { const nw = Date.now(), dt = Math.min(1, (nw - (TUTO.tk || nw)) / 1000); TUTO.tk = nw;   /* [S331] 用實際秒數：手機發熱變慢時，不會按很久還過不了 */
        if ((i === 1 || (i === 0 && S.tutOwn)) && !S.tutMv) {   /* [S294] 走去找老闆時已經學會了，聽完老闆直接教探測器 */
          const j = CTL.joy, moving = !!(j || CTL.auto || CTL.fwd > 0 || CTL.turn);
          if (!TMV) { if (CTL.fwd > 0 || CTL.auto) { TUTO.mvT += dt; if (TUTO.mvT >= 1.4) { S.tutMv = true; i = tutIdx(); } } }
          else if (moving || TUTO.subT > 0 || TUTO.sub === 2) {   /* [S353] ①往前 ②轉彎 ③奔跑；每步都有保底秒數，不會卡住 */
            if (moving) TUTO.all += dt;
            if (TUTO.sub === 0) { if (CTL.auto || (j && j.y > .7) || (!j && CTL.fwd > 0)) TUTO.subT += dt; if (TUTO.subT >= 1.2 || TUTO.all >= 4) { TUTO.sub = 1; TUTO.subT = 0; TUTO.all = 0; } }
            else if (TUTO.sub === 1) { if ((j && (Math.abs(j.x) > .6 || j.y < -.7)) || CTL.turn) TUTO.subT += dt; if ((TUTO.subT >= .6 && !j) || TUTO.all >= 8) { TUTO.sub = 2; TUTO.subT = 0; TUTO.all = 0; } }
            else if (TUTO.sub === 2) { if (CTL.run) { TUTO.subT += moving ? dt : dt * .2; if (TUTO.subT >= .8) { TUTO.sub = 3; TUTO.runOff = 1; FI.seen.run = 1; fiSave(); } } else if (TUTO.all >= 8) TUTO.sub = 3; if (TUTO.sub === 3) { S.tutMv = true; i = tutIdx(); } }
          }
        }
        if (mvLesson(i)) document.body.setAttribute('data-mvl', String(TUTO.sub)); else document.body.removeAttribute('data-mvl'); }
      document.body.setAttribute('data-tut', String(i));
      { const bd = $('#btnDet'); if (bd) bd.classList.toggle('sdx-wait', i < 2); }   /* [S290] 前兩步探測器還不能開：按鈕變淡，別讓新手以為能按 */
      tutModal((i === 0 && !S.tutOwn) || (i === 6 && !CINE.on && Date.now() - TUTO.plAt > 2800) ? i : null);   /* 完成卡等小鳥事件播完才出現 */ tutCoach(i); tutSkipBtn(i); tutKeys(i === 1 || (i === 0 && !!S.tutOwn && !document.body.classList.contains('talking') && !CINE.on));   /* [S53b] 轉身／前進後退標籤只在「走走看」那步顯示，不再殘留在找老闆與對話畫面 */ ownMark(i === 0 && !!S.tutOwn); birdMark(i === 5); TUTO.birdFar = i === 5 && TUTO.birdD != null && TUTO.birdD > 9;   /* [S367] 第 5 步指路到小鳥旁 */ renderGuide(); placeTalk(); splTick(i);
    } catch (e) {}
  }

  /* ═════════ [P92] 教學引導三機制：Spotlight（背景壓暗 70%、只亮目前的按鈕）／Guided Action（挖洞以外全鎖，做完才進下一步）／ToolTip（見 fcRender：靠近 0.3 秒跳短提示） ═════════ */
  const SPL = { dim: null, ring: null };
  function splEls() {
    if (SPL.dim) return; const d = document.createElement('div'); d.id = 'sp92'; d.hidden = true; const r = document.createElement('div'); r.id = 'sp92r'; r.hidden = true; r.setAttribute('aria-hidden', 'true');
    document.body.appendChild(d); document.body.appendChild(r); SPL.dim = d; SPL.ring = r;
  }
  function splHole(el) {   /* [S361] 聚光時說明卡也要亮著，不然看不清楚要做什麼 */
    if (!el || el.hidden) return ''; const r = el.getBoundingClientRect(); if (r.width < 40) return '';
    const c = 20, x1 = r.left, y1 = r.top, x2 = r.right, y2 = r.bottom;
    return ' M' + (x1 + c) + ' ' + y1 + 'H' + (x2 - c) + 'Q' + x2 + ' ' + y1 + ' ' + x2 + ' ' + (y1 + c) + 'V' + (y2 - c) + 'Q' + x2 + ' ' + y2 + ' ' + (x2 - c) + ' ' + y2 + 'H' + (x1 + c) + 'Q' + x1 + ' ' + y2 + ' ' + x1 + ' ' + (y2 - c) + 'V' + (y1 + c) + 'Q' + x1 + ' ' + y1 + ' ' + (x1 + c) + ' ' + y1 + 'Z';
  }
  function splTick(i) {
    try {
      splEls(); const f = $('#uFrame'), fr = f && !f.hidden ? f.getBoundingClientRect() : null; let box = null, dim = false, round = false, say = '';
      if (i === 1) {   /* [S361] 移動／奔跑也用跟探測器一樣的聚光圈；按到之後就放亮，才看得到路 */
        const k = TUTO.sub === 2 ? '#runBtn' : '#tmStick .tm-base', b = document.querySelector(k);
        if (b && !b.hidden && (TUTO.sub || 0) < 3 && mvLesson(i)) { const r = b.getBoundingClientRect(); if (r.width > 20) { box = { l: r.left, t: r.top, w: r.width, h: r.height }; round = true; if (TUTO.sub === 2 ? CTL.run : !!CTL.joy) TUTO.hit = TUTO.sub; dim = TUTO.hit !== TUTO.sub; say = TUTO.sub === 2 ? '點這裡' : '拖這裡'; } }
      }
      else if (i === 2) { const b = $('#btnDet'); if (b && !b.hidden) { const r = b.getBoundingClientRect(); if (r.width > 20) { box = { l: r.left, t: r.top, w: r.width, h: r.height }; dim = true; } } }
      else if (i === 5) { const b = TUTO.birdFar ? null : document.querySelector('.sdx-go.big'); if (b) { const r = b.getBoundingClientRect(); if (r.width > 20) box = { l: r.left, t: r.top, w: r.width, h: r.height }; } }   /* 種花：只圈出按鈕，不壓暗（還要走路） */
      document.body.classList.toggle('lock', i >= 1 && i <= 5);   /* Guided Action：上方卡片按鈕先鎖住 */
      if (!box || CINE.on) { SPL.dim.hidden = true; SPL.ring.hidden = true; return; }
      const P = 8, x1 = Math.max(0, box.l - P), y1 = Math.max(0, box.t - P), x2 = box.l + box.w + P, y2 = box.t + box.h + P;
      const rr = Math.round(round ? Math.min(x2 - x1, y2 - y1) / 2 : Math.min(28, (y2 - y1) / 2)); SPL.ring.setAttribute('data-say', say); SPL.dim.style.pointerEvents = round ? 'none' : ''; SPL.ring.style.cssText = 'left:' + x1 + 'px;top:' + y1 + 'px;width:' + (x2 - x1) + 'px;height:' + (y2 - y1) + 'px;border-radius:' + rr + 'px'; SPL.ring.hidden = false;
      if (dim) { const W = innerWidth, H = innerHeight; SPL.dim.style.clipPath = 'path(evenodd,"M0 0H' + W + 'V' + H + 'H0Z M' + (x1 + rr) + ' ' + y1 + 'H' + (x2 - rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + x2 + ' ' + (y1 + rr) + 'V' + (y2 - rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + (x2 - rr) + ' ' + y2 + 'H' + (x1 + rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + x1 + ' ' + (y2 - rr) + 'V' + (y1 + rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + (x1 + rr) + ' ' + y1 + 'Z' + splHole($('#guide')) + '")'; SPL.dim.hidden = false; }   /* [S290] 圓角挖洞（原本是長方形，亮圈外多一塊方框） */ else SPL.dim.hidden = true;
    } catch (e) {}
  }
  setInterval(tutTick, 300);
  window.addEventListener('resize', () => { try { splTick(tutActive() ? tutIdx() : -1); } catch (e) {} });
  /* [P47] 歡迎音樂（只在網頁）：加入頁＋歡迎卡時循環播放，按「開始」進教學就淡出；瀏覽器要先有一次點擊才能出聲 */
  const BGM_ID = Math.random().toString(36).slice(2), BGM_KEY = 'tunein.bgm';
  function bgmOwn() {
    try {
      const raw = localStorage.getItem(BGM_KEY), o = raw ? JSON.parse(raw) : null, now = Date.now();
      if (!o || o.id === BGM_ID || now - o.t > 1500) { localStorage.setItem(BGM_KEY, JSON.stringify({ id: BGM_ID, t: now })); return true; }
      return false;
    } catch (e) { return true; }
  }
  function bgmRelease() { try { const o = JSON.parse(localStorage.getItem(BGM_KEY) || 'null'); if (o && o.id === BGM_ID) localStorage.removeItem(BGM_KEY); } catch (e) {} }
  window.addEventListener('pagehide', bgmRelease);
  const bgmHint = document.createElement('div'); bgmHint.id = 'bgmHint'; bgmHint.textContent = '點一下畫面，開啟音樂'; bgmHint.hidden = true; document.body.appendChild(bgmHint);
  const BGM = { a: null, ok: false, vol: .12, v: 0, g: null, ctx: null };
  function bgmEl() {
    if (!BGM.a) {
      const a = new Audio('audio/welcome.mp3?v=2'); a.loop = true; a.preload = 'none'; BGM.a = a;   /* P62：背景音樂 4.2MB 不要一開頁就下載（會和小鎮模型搶頻寬、讓載入變慢），要播的時候才載 */
      try { const AX = window.AudioContext || window.webkitAudioContext; BGM.ctx = new AX(); const src = BGM.ctx.createMediaElementSource(a); BGM.g = BGM.ctx.createGain(); BGM.g.gain.value = 0; const hp = BGM.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 190; src.connect(hp); hp.connect(BGM.g); BGM.g.connect(BGM.ctx.destination);   /* [P130] 濾掉 190Hz 以下的低頻轟鳴 */ } catch (e) { BGM.g = null; }
    }
    return BGM.a;
  }
  function bgmVol(v) { BGM.v = v; try { if (BGM.g) BGM.g.gain.value = v; else BGM.a.volume = Math.max(0, Math.min(1, v)); } catch (e) {} }   /* iOS 不吃 audio.volume，所以走 Web Audio 增益；淡出到 0 才真的暫停 */
  function bgmTick() {
    try { bgmHint.hidden = BGM.ok || S.started || S.ended; } catch (e) {}
    try {
      const want = BGM.ok && !document.hidden && !S.started && !S.ended && bgmOwn(), a = bgmEl();
      if (want) { try { if (BGM.ctx && BGM.ctx.state === 'suspended') BGM.ctx.resume(); } catch (e) {} if (a.paused) { const pr = a.play(); if (pr && pr.catch) pr.catch(() => { BGM.ok = false; }); } bgmVol(Math.min(BGM.vol, BGM.v + .04)); }
      else if (!a.paused) { bgmVol(Math.max(0, BGM.v - .12)); if (BGM.v <= 0) a.pause(); }
    } catch (e) {}
  }
  ['pointerdown', 'touchend', 'keydown'].forEach(ev => document.addEventListener(ev, () => { BGM.ok = true; bgmTick(); }, { passive: true }));
  setInterval(bgmTick, 200);
  /* [P69] 小鎮背景音樂（和 Unity 同步）：小鎮安靜時播寂靜曲；熱鬧度 loud(0–100) 超過 25% 淡入歡樂曲，70% 完全換成歡樂曲（和 Unity BgmPlayer 一樣的門檻） */
  const TM = { q: null, l: null, ctx: null, gq: null, gl: null, k: 0, a: 0 };
  function tmInit() {
    if (TM.q) return;
    TM.q = new Audio('audio/town_quiet.mp3?v=1'); TM.l = new Audio('audio/town_lively.mp3?v=1');
    [TM.q, TM.l].forEach(x => { x.loop = true; x.preload = 'none'; });
    try { const AX = window.AudioContext || window.webkitAudioContext; TM.ctx = new AX();
      [['q', 'gq'], ['l', 'gl']].forEach(p => { const s = TM.ctx.createMediaElementSource(TM[p[0]]); TM[p[1]] = TM.ctx.createGain(); TM[p[1]].gain.value = 0; const hp = TM.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 190; s.connect(hp); hp.connect(TM[p[1]]); TM[p[1]].connect(TM.ctx.destination); }); } catch (e) { TM.gq = TM.gl = null; }
  }
  function tmSet(vq, vl) { try { if (TM.gq) { TM.gq.gain.value = vq; TM.gl.gain.value = vl; } else { TM.q.volume = Math.max(0, Math.min(1, vq)); TM.l.volume = Math.max(0, Math.min(1, vl)); } } catch (e) {} }
  /* [P110] 聲音優先：探測器開著而且聽得到聲音點、或正在調清楚時，背景音樂／合奏／別人的花都壓低，讓要收集的聲音站在最前面 */
  const PFX = { v: 0, t: 0 }, EVD = { until: 0 };
  function focusTick() {
    try {
      let want = 0; if (TN.on) want = 1; else if (DETS.on) { for (const k in TSND.sl) { const s = TSND.sl[k]; if (s.sp && (s.tg || 0) > .04) { want = Math.max(want, Math.min(1, .7 + (s.tg || 0) * .6)); } } }
      if (performance.now() < EVD.until) want = Math.max(want, .55);   /* [S111] 事件音（鳥、魚跳…）響的 1.8 秒內，背景音樂／合奏退到約 45% */
      if (S.talkOn) want = 1;   /* [S68] 居民說話時：背景音樂、合奏、天氣、聲音點全部退下，讓說話聲站在最前面 */
      PFX.t = want; PFX.v += (want - PFX.v) * (want > PFX.v ? .5 : .08);   /* [P130] 聲音出現時背景快速退下、慢慢回來 */
      if (Math.abs(PFX.v - want) < .01) PFX.v = want;
      if (!AC) return; const now = AC.currentTime;
      const lkOn = Object.keys(TSND.sl).some(k => TSND.sl[k].lk);   /* [S398] 調頻時其他聲音點壓到 10%；平常非鎖定的壓到 35% */
      for (const k in TSND.sl) { const s = TSND.sl[k]; if (TN.on && k === 'sp_' + TN.id) continue; const m = S.talkOn ? .06 : !s.sp ? 1 - .92 * PFX.v : TN.on ? .1 : (1 + .6 * PFX.v) * (lkOn && !s.lk ? .35 : 1); s.g.gain.setTargetAtTime((s.tg || 0) * m, now, .2); }
      if (ENS.out) ENS.out.gain.setTargetAtTime(.38 * (1 - .95 * PFX.v), now, .2); try { if (WXA.rv) WXA.tick(); } catch (e) {}
    } catch (e) {}
  }
  setInterval(focusTick, 150);
  function tmTick() {
    try {
      const on = BGM.ok && !document.hidden && S.started && !S.ended && bgmOwn();   /* [P107] 只留安靜版（歡樂版整首拿掉）；隨合奏層數退場 */
      if (!on && !TM.q) return; tmInit();
      TM.a = on ? Math.min(1, TM.a + .03) : Math.max(0, TM.a - .1);
      if (on && TM.ctx && TM.ctx.state === 'suspended') { try { TM.ctx.resume(); } catch (e) {} }
      if (on) { [TM.q].forEach(x => { if (x.paused) { const pr = x.play(); if (pr && pr.catch) pr.catch(() => {}); } }); }
      const loud = (typeof GP !== 'undefined' && GP && GP.loud) || 0, x0 = Math.max(0, Math.min(1, (loud / 100 - .25) / .45)), kt = x0 * x0 * (3 - 2 * x0);
      TM.k += (kt - TM.k) * .08;
      const duck = (DETS.on ? .3 : 1) * Math.max(0, 1 - ((ENS && ENS.tier) || 0) * .34) * (1 - .97 * PFX.v);   /* [P105] 合奏一層層加入時，背景音樂跟著退場（3 層以上全退），不再和合奏打架 */
      tmSet(.24 * TM.a * duck * (1 - TM.k), 0);   /* 歡樂版不播 */
      if (!on && TM.a <= 0) [TM.q, TM.l].forEach(x => { if (!x.paused) x.pause(); });
    } catch (e) {}
  }
  setInterval(tmTick, 200);
  /* [P70] Ping 走路腳步聲：town3d 每走約 1.5 公尺送一次 step；這裡合成輕輕的「噗」聲（低頻小撞擊＋濾過的氣音），不用音檔 */
  const FS = { ctx: null, g: null, nb: null, last: 0, pop: null, popTry: false };   /* [S109] pop＝audio/ping_step.mp3 解碼後的 buffer；還沒載好或失敗就用下面原本的合成「噗」 */
  function fsInit() {
    if (FS.ctx) return true;
    try {
      const AX = window.AudioContext || window.webkitAudioContext; FS.ctx = new AX(); FS.g = FS.ctx.createGain(); FS.g.gain.value = 1; FS.g.connect(FS.ctx.destination);
      const n = Math.floor(FS.ctx.sampleRate * .12), b = FS.ctx.createBuffer(1, n, FS.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; FS.nb = b;
      if (!FS.popTry) { FS.popTry = true; fetch('audio/ping_step.mp3').then(r => r.arrayBuffer()).then(ab => new Promise((ok, no) => FS.ctx.decodeAudioData(ab, ok, no))).then(buf => { FS.pop = buf; }).catch(() => {}); }
      return true;
    } catch (e) { FS.ctx = null; return false; }
  }
  function fsPlay(v) {
    try {
      if (!BGM.ok || document.hidden || !S.started || S.ended || !fsInit()) return;
      const c = FS.ctx, t = c.currentTime; if (c.state === 'suspended') c.resume(); if (t - FS.last < .12) return; FS.last = t;
      const vol = Math.max(0, Math.min(1, v)) * .6, pit = .85 + Math.random() * .3;
      if (FS.pop) {   /* [S109] 泡泡聲當腳步：每步音高隨機、只播前 0.38 秒並淡出，連續走路才不會疊成一團 */
        const bs = c.createBufferSource(), bg = c.createGain(); bs.buffer = FS.pop; bs.playbackRate.value = .9 + Math.random() * .3;
        bg.gain.setValueAtTime(Math.min(1, vol * 2.4), t); bg.gain.setValueAtTime(Math.min(1, vol * 2.4), t + .22); bg.gain.linearRampToValueAtTime(0, t + .38);
        bs.connect(bg); bg.connect(FS.g); bs.start(t, 0, .4); return;
      }
      const o = c.createOscillator(), og = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(150 * pit, t); o.frequency.exponentialRampToValueAtTime(55 * pit, t + .09);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(vol * .9, t + .008); og.gain.exponentialRampToValueAtTime(.0008, t + .11); o.connect(og); og.connect(FS.g); o.start(t); o.stop(t + .13);
      const s = c.createBufferSource(), f = c.createBiquadFilter(), sg = c.createGain(); s.buffer = FS.nb; f.type = 'bandpass'; f.frequency.value = 900 * pit; f.Q.value = .8;
      sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(vol * .5, t + .004); sg.gain.exponentialRampToValueAtTime(.0008, t + .07); s.connect(f); f.connect(sg); sg.connect(FS.g); s.start(t); s.stop(t + .12);
    } catch (e) {}
  }
  window.addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'step') fsPlay(+d.v || 0); });
  /* [S195] 戳小動物的叮聲：小雞＝高音兩下叮、公雞＝低一點的圓音、蘑菇＝噗＋叮、實驗一號＝三音上行；連戳第 3 下（big）多一個音 */
  function pokeSnd(d) {
    if (!AC) return; const k = d.k, B = d.big;
    if (k === 'chick') { pluck(1568, .1, .12); pluck(1976, .08, .1, .09); if (B) pluck(2349, .07, .12, .18); }
    else if (k === 'rooster') { tone(523, 'triangle', .12, .18); tone(698, 'triangle', .1, .2, .11); if (B) tone(880, 'triangle', .09, .22, .22); }
    else if (k === 'mush') { tone(330, 'sine', .1, .1); tone(520, 'sine', .08, .1, .05); pluck(1047, .08, .12, .1); if (B) pluck(1319, .07, .12, .2); }
    else { pluck(880, .1, .15); pluck(1175, .08, .15, .1); pluck(1397, .07, .18, .2); if (B) pluck(1760, .06, .2, .3); }
  }
  window.addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'poke') pokeSnd(d); });
  /* P62 保護：小鎮還沒認到我（沒收到 pid、訊息在 iframe 載入前漏掉）就每 1.5 秒重送一次，直到小鎮回報 sp=1；Ping 不會因為一次訊息漏掉就一直隱形、方向鍵一直鎖住 */
  const TOWN = { sp: false, t: 0 };
  setInterval(() => { try { if (NET.pid && S.started && !TOWN.sp) uPid(); } catch (x) {} }, 1500);
  window.addEventListener('message', e => {
    const d = e.data; if (!d) return;
    if (d.tunein === 'found') { try { if (sfx.got) sfx.got(); if (navigator.vibrate) navigator.vibrate(60); } catch (x) {} try { foundCard(d.who); } catch (x) {} return; }
    if (d.tunein === 'birdDir') { birdDir(d); return; }
    if (d.tunein === 'tutDir') { tutDir(d); return; }
    if (d.tunein === 'cine') { CINE.on = !!d.on; document.body.classList.toggle('cine', CINE.on); clearTimeout(CINE.safe); if (CINE.on) CINE.safe = setTimeout(() => { CINE.on = false; document.body.classList.remove('cine'); }, 15000); return; }   /* 保險：過場最多 15 秒，小鎮沒回報結束也會自動解除，方向鍵不會一直被藏起來 */
    if (d.tunein === 'ferr') { try { window.__tlog && window.__tlog('town 錯誤 ' + d.n + ' ' + d.m); } catch (x) {} return; }
    if (d.tunein === 'dbg') { try { window.__tlog && window.__tlog('town ' + d.s); } catch (x) {} TOWN.sp = /sp=1/.test(d.s || ''); TOWN.t = Date.now(); return; }
    if (d.tunein === 'tutState') { TUTO.ack = 99; return; }
    if (d.tunein === 'ready') { TUTO.ack = 0; if (WXO) toTown({ tunein: 'weather', kind: WXO.kind, lv: WXO.lv }); toTown({ tunein: 'unlock', ids: Object.keys(S.unl || {}) }); return; }
    if (d.tunein === 'tutEdge') { if (d.hard) wallShow(); }   /* [S261] 教學中不能走遠：快到邊界先提醒，撞到邊界再提醒（教學中也看得到） */
  });

  /* ═════════ [P21] 回合內意外跳出：回來接回原本的進度；回合結束就清掉，結束就是結束 ═════════ */
  /* [S295] 換了瀏覽器（LINE 內建 → Safari）二次掃描：按「開始」時用名字問伺服器有沒有上一份進度，確認是本人才接回 */
  const RC = { busy: false };
  async function recoverThen(go) {
    const nm = (((document.getElementById('pnm') || {}).value) || '').replace(/\s+/g, ' ').trim().slice(0, 6);
    if (RC.busy || !NET.on || !nm || S.started || NET.restored) { go(); return; }
    RC.busy = true; let j = null;
    try { j = await Promise.race([netPost('/recover', { name: nm, pid: NET.pid || '' }), sleep(2500).then(() => null)]); } catch (e) {}
    RC.busy = false;
    const d = j && j.ok && j.d;
    if (!d || !d.pid || !d.S || d.roundEnd - Date.now() < 3000) { go(); return; }
    openSheet('<div class="sh-h"><span></span><div><h2>這是你上次的進度嗎？</h2><p class="cap">「' + escH(nm) + '」這一輪還在小鎮裡</p></div>' + CLOSE + '</div><div class="frb"><button class="btn btn-ink" type="button" id="rcYes">接回進度</button><button class="btn btn-soft" type="button" id="rcNo">重新開始</button></div>');
    $('#rcNo').addEventListener('click', () => { try { sfx.tap(); } catch (x) {} closeSheet(); go(); });
    $('#rcYes').addEventListener('click', async () => {
      try { sfx.tap(); } catch (x) {} closeSheet();
      let s2 = null; try { s2 = await (await fetch(NET.api + '/state?lite=1', { cache: 'no-store' })).json(); } catch (e) {}
      if (!s2 || !s2.active || (d.epoch != null && s2.epoch !== d.epoch)) { toast('這一輪已經結束了。', 'info', 2600); go(); return; }
      NET.old = NET.pid; sessApply(d, s2);
    });
  }
  /* [S295] 同一支手機二次掃描：舊分頁還開著時，新分頁接回進度後舊分頁要讓位（否則兩個畫面用同一個 pid 搶位置、互相蓋存檔） */
  const TABID = Math.random().toString(36).slice(2, 8); let TBC = null; try { TBC = new BroadcastChannel('tunein.tab'); } catch (e) {}
  function tabClaim() { try { TBC && TBC.postMessage({ t: 'claim', pid: NET.pid, id: TABID }); } catch (e) {} }
  function tabYield() {
    NET.yield = true; try { sndClearAll('yield'); } catch (e) {} try { closeSheet(); } catch (e) {}
    const d = document.createElement('div'); d.className = 'yld'; d.setAttribute('role', 'alertdialog');
    d.innerHTML = '<div class="yld-c"><b>已在另一個畫面繼續</b><span>這裡先暫停，免得出現兩隻 Ping</span><button type="button" class="btn btn-ink" id="yldBack">回到這裡</button></div>';
    document.body.appendChild(d); $('#yldBack').addEventListener('click', () => { try { sfx.tap(); } catch (x) {} location.reload(); });
  }
  if (TBC) TBC.onmessage = ev => { const d = ev.data || {}; if (d.t === 'claim' && d.id !== TABID && NET.pid && d.pid === NET.pid && S.started && !NET.yield) tabYield(); };
  const SESS_KEY = 'tunein.sess', SESS_F = ['cards', 'planted', 'notes', 'seen', 'met', 'woke', 'side', 'small', 'sk', 'marks', 'sideOn', 'loc', 'me', 'hint', 'asked', 'town', 'friends', 'swap', 'heard', 'quest', 'assign', 'mine', 'fh', 'taught', 'players', 'acc', 'unl', 'tutHi', 'tutMv', 'tutHad', 'tutPl', 'tutDone'];
  function sessSave() {
    try {
      if (NET.yield) return;   /* [S295] 已被另一個畫面接手：不要用舊資料蓋掉新的存檔 */
      if (S.ended || (S.started && S.roundEnd - Date.now() <= 0)) { localStorage.removeItem(SESS_KEY); return; }
      if (!S.started) return;   /* [S295] 還沒開始（可能正等著接回進度）：不能把還原用的存檔刪掉，否則二次掃描一切到背景就全沒了 */
      const o = {}; SESS_F.forEach(k => { o[k] = S[k]; });
      const sv = { pid: NET.pid, epoch: NET.epoch, roundEnd: S.roundEnd, ts: Date.now(), ME: ME, S: o }; localStorage.setItem(SESS_KEY, JSON.stringify(sv));
      try { const nm = ((document.getElementById('pnm') || {}).value || '').replace(/\s+/g, ' ').trim().slice(0, 6); if (nm && NET.on && NET.joined && Date.now() - (NET.snapAt || 0) > 9000) { NET.snapAt = Date.now(); netPost('/snap', { pid: NET.pid, name: nm, d: sv }); } } catch (e) {}   /* [S295] 同步一份到伺服器：換瀏覽器時用名字找回 */
    } catch (e) {}
  }
  async function sessRestore() {
    let o = null; try { o = JSON.parse(localStorage.getItem(SESS_KEY) || 'null'); } catch (e) {}
    if (!o || !o.pid || !o.S || o.roundEnd - Date.now() < 3000) { try { localStorage.removeItem(SESS_KEY); } catch (e) {} return; }
    await sleep(300);   // 等頁面和字型載完、畫面穩了再還原，不跟載入搶
    for (let i = 0; i < 80 && !NET.on; i++) await sleep(250);   /* [S295] 伺服器晚一點才連上也要等（原本只等 6 秒就放棄） */
    if (!NET.on || S.started || S.screen !== 'join') return;   // 已經自己按了開始：不還原   // 連不上伺服器、或已經自己按了開始：不還原
    let s2 = null; try { s2 = await (await fetch(NET.api + '/state?lite=1', { cache: 'no-store' })).json(); } catch (e) {}
    if (!s2 || !s2.active || (o.epoch != null && s2.epoch !== o.epoch)) { try { localStorage.removeItem(SESS_KEY); } catch (e) {} return; }   // 這一輪已結束或伺服器已重置
    sessApply(o, s2);
  }
  function sessApply(o, s2) {   /* [S295] 接回進度的實作：本機存檔和「伺服器用名字找回」共用 */
    try {
      Object.assign(S, o.S); NET.pid = o.pid; try { sessionStorage.setItem('tunein.pid', o.pid); } catch (e) {} NET.epoch = s2.epoch; if (o.ME) { ME = o.ME; setMyColor(o.ME); }
      S.started = true; S.ended = false; S.roundEnd = Date.now() + (s2.left || 0); S.view = 'map';
      ensureAudio(); try { A.init(); } catch (e) {}
      $('#ltg').innerHTML = ''; moveMe(S.me.x, S.me.y); emInit(); NET.restored = true; netJoin().then(() => { try { if (NET.joined) netPost('/move', { pid: NET.pid, x: S.me.x, y: S.me.y }); } catch (e) {} }); syncRound();
      if (!$('#quiet')) $('#guide').insertAdjacentHTML('afterend', '<div class="card" id="quiet" hidden>小葵 Ping 正在收聲音，輕一點。</div>');
      show('explore'); tickRound();
      setTimeout(() => { try { renderMap(); } catch (e) {} }, 60); setTimeout(() => { try { renderGuide(); } catch (e) {} }, 160);   // 分批畫，一次做完會卡
      setTimeout(() => toast('歡迎回來，已接回進度', 'ok'), 400); tabClaim();
    } catch (e) { console.warn('sessRestore', e); }
  }
  /* 存檔放在畫面閒下來時、每 10 秒一次；收聲音（錄音運算中）和切到背景時不存，避免主執行緒被打斷而卡 */
  setInterval(() => { if (S.screen === 'listen' || document.hidden || !S.started) return; (window.requestIdleCallback ? window.requestIdleCallback(sessSave, { timeout: 3000 }) : setTimeout(sessSave, 60)); }, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sessSave(); });
  try { offShow(); } catch (x) {}   /* [S254] 一開頁就先蓋待機畫面（確認連線中），連上才放行 */
  netProbe().then(ok => { NET.on = ok; NET.probed = true; netUi(); });
  sessRestore().then(() => document.documentElement.classList.remove('resuming'), () => document.documentElement.classList.remove('resuming')); setTimeout(() => document.documentElement.classList.remove('resuming'), 8000);
  setInterval(netTick, 350);
  window.addEventListener('pagehide', () => { sessSave(); if (NET.on && NET.joined && (S.ended || !S.started || S.roundEnd - Date.now() <= 0)) {   /* 回合內意外跳出：不通知離開，Ping 留著 60 秒等他回來；回合結束才真的離開 */ try { navigator.sendBeacon(NET.api + '/leave', JSON.stringify({ pid: NET.pid })); } catch (e) {} } });

  /* ═════════ [P22] 十個發聲點（真實展場由 server 排程，這裡模擬） ═════════ */
  const srcOn = id => { if (!EM.length || !(id in RES_EM)) return true; if (EM[RES_EM[id]].on) return true; return !MAIN.some(x => !S.woke[x] && EM[RES_EM[x]].on); };   // 全部都沒聲音時先全部放行，不會卡住
  const GV = ['flower'];   // Unity 目前只有花店老闆 Rowan：任務只由他發；之後加居民就把名字加進來
  function giver() { const gok = x => !NET.on || GV.includes(x); if (S.assign && !S.woke[S.assign] && gok(S.assign)) return S.assign; const un = MAIN.filter(x => !S.woke[x] && gok(x)), ok = un.filter(srcOn); if (!un.length) return null;
    S.assign = (NET.assign && un.includes(NET.assign) && (ok.includes(NET.assign) || !ok.length)) ? NET.assign : (ok.length ? ok : un)[Math.floor(Math.random() * (ok.length || un.length))]; return S.assign; }
  function pickCur() { if (S.quest && MAIN.includes(S.quest) && !S.woke[S.quest]) return S.quest; const g = giver(); if (g) return g; const un = MAIN.filter(x => !S.woke[x]); return un.filter(srcOn)[0] || un[0]; }
  function emHTML() {
    return '<g id="emg">' + EMS.map((p, i) => '<g class="em l-' + ['flower', 'house', 'market', 'river'][i % 4] + '" data-e="' + i + '" transform="translate(' + p[0] + ' ' + p[1] + ')"><circle class="emr" r="8"/><circle class="emr b" r="8"/><circle class="emd" r="8"/><text y="3.6">' + (i + 1) + '</text></g>').join('') + '</g>';
  }
  function emDraw() { EM.forEach((e, i) => { const g = document.querySelector('.em[data-e="' + i + '"]'); if (g) g.classList.toggle('on', e.on && !!S.heard[i]); }); const c = $('#lvcnt'); if (c) c.textContent = EM.filter(e => e.on).length + '/10'; }
  function emFix() {
    const cnt = () => EM.filter(e => e.on).length; let g = 0, o;
    while (cnt() < 4 && g++ < 30) { o = EM.filter(e => !e.on); o[Math.floor(Math.random() * o.length)].on = true; }
    while (cnt() > 6 && g++ < 60) { o = EM.filter(e => e.on); o[Math.floor(Math.random() * o.length)].on = false; }
    const un = MAIN.filter(x => !S.woke[x]); if (un.length && !un.some(srcOn)) EM[RES_EM[un[0]]].on = true;
  }
  function emInit() { const now = Date.now(); EM = EMS.map((p, i) => ({ on: false, until: now + (25 + Math.random() * 55) * 1000 })); EM.sort(() => Math.random() - .5).forEach((e, i) => { e.on = i < 5; }); EM.sort(() => 0); emFix(); emDraw(); }
  function emTick() {
    if (NET.on || !S.started || S.ended || !EM.length) return; const now = Date.now(), ch = [];
    EM.forEach((e, i) => { if (now >= e.until) { e.on = !e.on; e.until = now + (40 + Math.random() * 50) * 1000; ch.push(i); } });
    if (!ch.length) return; emFix(); emDraw(); const cur = pickCur();
    if (cur && ch.indexOf(RES_EM[cur]) >= 0 && EM[RES_EM[cur]].on && S.screen === 'explore' && DETS.on) toast(N[cur].name + '那邊的聲音點醒了。');
    renderGuide(); MAIN.forEach(id => { const pt = document.querySelector('[data-id="' + id + '"]'); if (pt) pt.classList.toggle('lockp', !S.woke[id] && !srcOn(id)); });
  }
  const OPS = [['op1', 60, 196], ['op2', 236, 196]];
  function opWander() { if (S.screen !== 'explore') return; OPS.forEach(o => { const e = document.getElementById(o[0]); if (!e) return; o[1] = Math.max(24, Math.min(296, o[1] + (Math.random() - .5) * 120)); o[2] = Math.max(30, Math.min(268, o[2] + (Math.random() - .5) * 100)); e.style.transition = 'transform 3.5s ease'; e.style.transform = 'translate(' + o[1] + 'px,' + o[2] + 'px)'; }); }

  /* ═════════ [P23] 合作換線索：每位玩家只聽得到一半，另一半在別的訪客那裡 ═════════ */

  /* ═════════ [P24] 小鎮即時畫面：鏡頭跟著你的 Ping（真實版：Unity 的玩家視角串流） ═════════ */
  const CAM = { full: false, zoom: 1.9, x: ME0.x, y: ME0.y, w: 320 / 1.9, h: 290 / 1.9 };
  function camLoop() {
    requestAnimationFrame(camLoop); if (document.hidden || U.m === 1) return; const svg = $('#mapSvg'), me = $('#me'); if (!svg || !me || S.screen !== 'explore' || S.view !== 'map') return;
    let mx = S.me.x, my = S.me.y; const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(me).transform || ''); if (m) { const a = m[1].split(',').map(Number); mx = a[4]; my = a[5]; }
    const tw = CAM.full ? 320 : 320 / CAM.zoom, th = CAM.full ? 290 : 290 / CAM.zoom, tx = CAM.full ? 160 : mx, ty = CAM.full ? 145 : my;
    CAM.x += (tx - CAM.x) * .14; CAM.y += (ty - CAM.y) * .14; CAM.w += (tw - CAM.w) * .14; CAM.h += (th - CAM.h) * .14;
    const vx = Math.max(0, Math.min(320 - CAM.w, CAM.x - CAM.w / 2)), vy = Math.max(0, Math.min(290 - CAM.h, CAM.y - CAM.h / 2));
    const vb = vx.toFixed(1) + ' ' + vy.toFixed(1) + ' ' + CAM.w.toFixed(1) + ' ' + CAM.h.toFixed(1);
    if (vb === CAM.vb && Date.now() - (CAM.at || 0) < 250) return; CAM.vb = vb; CAM.at = Date.now(); svg.setAttribute('viewBox', vb);
    const ar = $('#camArr'); if (!ar) return; const t = taskNow(), n = t.id && N[t.id];
    if (CAM.full || !n) { ar.hidden = true; return; }
    const dx = n.x - (vx + CAM.w / 2), dy = n.y - (vy + CAM.h / 2), out = n.x < vx + 10 || n.x > vx + CAM.w - 10 || n.y < vy + 10 || n.y > vy + CAM.h - 10;
    if (!out) { ar.hidden = true; return; }
    const ang = Math.atan2(dy, dx), arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'], k = (Math.round(ang / (Math.PI / 4)) + 8) % 8;
    ar.hidden = false; ar.textContent = arrows[k] + ' ' + n.who; ar.style.left = (50 + Math.max(-38, Math.min(38, Math.cos(ang) * 60))) + '%'; ar.style.top = (58 + Math.max(-32, Math.min(32, Math.sin(ang) * 60))) + '%';
  }
  requestAnimationFrame(camLoop);

  buildMap();
  /* 開機：Three.js 小鎮在背後先完整長好，準備好了才放行首頁（sdx- 為開機畫面專用前綴） */
  (function () {
    if (!T3) return;
    const f = $('#uFrame'), ex = $('#s-explore'); if (!f || !ex) return;
    const cv = document.createElement('div'); cv.id = 'sdxBoot'; cv.setAttribute('role', 'status'); cv.setAttribute('aria-live', 'polite');
    cv.innerHTML = '<div class="sdx-in">' + BLIP_FLAT('sdx-ic') + '<div class="sdx-tw"><div class="sdx-t" id="sdxT">Blip 正在布置小鎮…</div><p class="sdx-snd">記得開啟手機的聲音喔！</p></div><div class="sdx-bar" aria-hidden="true"><i id="sdxB"></i></div></div>';   /* [S190] 載入時提醒開聲音 */
    document.body.appendChild(cv);
    let done = false, altT = 0;
    /* [S252] 同一個文字位置輪流顯示「準備中」與「記得開啟手機的聲音」（淡入淡出交替），整塊置中，不再各佔一行 */
    const alt = on => { if (done) return; cv.classList.toggle('sdx-alt', on); altT = setTimeout(() => alt(!on), on ? 2400 : 3200); }; altT = setTimeout(() => alt(true), 3200);
    const fin = () => { if (done) return; done = true; clearTimeout(altT); ex.classList.remove('sdx-pre'); if (!U.m) f.hidden = true; cv.classList.add('sdx-off'); setTimeout(() => { try { cv.remove(); } catch (e) {} }, 500); };
    ex.classList.add('sdx-pre'); f.hidden = false; uLoad(f);
    window.addEventListener('message', e => {
      const d = e.data; if (!d || done) return;
      if (d.tunein === 'prog') { const p = Math.max(0, Math.min(100, +d.p || 0)); $('#sdxB').style.width = p + '%'; $('#sdxT').textContent = p >= 99 ? '快好了，再等一下…' : 'Blip 正在布置小鎮… ' + p + '%'; }
      if (d.tunein === 'ready') { try { if (NET.pid) uPid(); } catch (x) {} fin(); }
    });
    setTimeout(() => { if (!done) fin(); }, 25000);   // 已取消「先進來看看」按鈕：玩家不用選，等小鎮準備好自動進入；萬一 90 秒還沒好就自動放行，不會卡住
  })();
  $('#s-listen').innerHTML = '<div class="inner"><div class="lbar"><button class="icon-btn" id="lLeave" type="button" aria-label="離開"><svg aria-hidden="true"><use href="#i-x"/></svg></button></div>' +
    '<div class="lcenter"><div class="orbwrap" id="orbWrap"><svg class="orb" viewBox="0 0 240 240" role="img" aria-label="收聲音的進度圈"><circle class="rip" cx="120" cy="120" r="92"/><circle class="rip" cx="120" cy="120" r="92"/><circle class="rip" cx="120" cy="120" r="92"/>' +
    '<circle class="track" cx="120" cy="120" r="108"/><circle class="pa" id="pa" cx="120" cy="120" r="108" transform="rotate(-90 120 120)" style="stroke-dasharray:678.6;stroke-dashoffset:678.6"/><circle class="disc" cx="120" cy="120" r="92"/><circle class="glow" cx="120" cy="120" r="84"/><g class="orbit"><circle class="od o1" cx="120" cy="12" r="9"/><circle class="od o2" cx="228" cy="120" r="7"/><circle class="od o3" cx="120" cy="228" r="8"/><circle class="od o4" cx="12" cy="120" r="6"/></g><text class="nt n1" x="196" y="62">♪</text><text class="nt n2" x="26" y="74">♫</text><text class="nt n3" x="206" y="190">♬</text>' +
    '<g class="hearw"><path d="M60 100q-8 10 0 22"/><path d="M48 92q-14 18 0 38"/></g><g class="hearw" transform="translate(240 0) scale(-1 1)"><path d="M60 100q-8 10 0 22"/><path d="M48 92q-14 18 0 38"/></g>' +
    '<g class="ear" id="earL"></g><g class="ear" id="earR"></g><g id="orbPing" class="orbping" style="color:var(--h-flower)"><use href="#i-sprite" x="52" y="68" width="136" height="112"/></g></svg></div>' +
    '<span id="lSec" hidden>收</span><div><p id="lText">按「收」，靜靜聽 3 秒</p><p id="lSub" class="cap"></p></div><div id="lLive" class="llive" aria-live="polite"></div>' +
    '<div class="lsense"><span class="meter" id="meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="mtx"></span></div><div id="lRes" style="width:100%"></div><div id="lPads"><p class="cap padcap">示範用：點一個，當作展場小裝置的聲音</p>' + padsHTML() + '</div></div></div>' +
    '<div class="foot"><button class="btn btn-ink" id="btnDone" type="button">收</button></div>';
  $('#s-explore .proto .row').innerHTML = '<button class="btn btn-soft" id="pEnd" type="button">跳到結局</button><button class="btn btn-soft" id="pPpl" type="button">模擬人數：一個人</button><button class="btn btn-soft" id="pMic" type="button">收音和聲音測試</button><button class="btn btn-soft" id="pEm" type="button">發聲點輪替一次</button>';
  $('#jp2 .how li:nth-child(1) b').textContent = '找居民聊聊'; $('#jp2 .how li:nth-child(2) b').textContent = '收聲音'; $('#jp2 .how li:nth-child(3) b').textContent = '種花';
  var CHEX = '';
  function pnameNow() { const e = document.getElementById('pnm'); const v = e ? e.value.replace(/\s+/g, ' ').trim().slice(0, 6) : ''; return v || HUE[ME] || ''; }
  function hslHex(h, s, l) { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); const x = v => Math.round(v * 255).toString(16).padStart(2, '0'); return '#' + x(f(0)) + x(f(8)) + x(f(4)); }
  (function () {
    const sl = document.getElementById('ccH'), dp = document.getElementById('ccD'), dot = document.getElementById('ccDot'), cv = document.getElementById('pvCv'), nm = document.getElementById('pnm'); if (!sl || !dp || !dot || !cv) return;
    const PRE = { flower: [340, 50], house: [285, 50], market: [48, 50], river: [210, 50] };
    const base = () => { const h = +sl.value; return hslHex(h, Math.min(34 + 0.22 * +dp.value, (h >= 60 && h <= 170) ? 30 : 42), 82 - 0.24 * +dp.value); };   /* 馬卡龍色：飽和度上限，黃綠色再壓低，避免螢光 */
    const rgb = hx => [1, 3, 5].map(k => parseInt(hx.substr(k, 2), 16) / 255);
    const SAT = 1.05, TT = [0, 0, 0], cl01 = v => v < 0 ? 0 : v > 1 ? 1 : v;   /* 與 Unity Shader 的 _TintSat 一致 */
    const css = a => 'rgb(' + a.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(',') + ')';
    const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const s = i / 255; lin[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }
    const D = {}; let W = 0, H = 0, got = 0, outImg = null, ctx = cv.getContext('2d');
    const FS = 320, FC = 6, FN = 24; let FR = 0; const E3 = [0, 0, 0], TN3 = [0, 0, 0];
    /* [S9] 預覽快取：每個動畫格只逐像素算一次，之後只貼圖（手機不再每秒 8 次重算 10 萬像素，頁面才畫得完）；換顏色才清掉重算 */
    const PVC = []; let PVK = '', lastIn = 0;
    /* [P05b] Ping 預覽（照 Unity Blip/SoftToon）：idle_albedo.png＝Ping_Color_Pink 貼圖（24 格 6×4）；idle_ctl.png＝R 明暗(half-lambert)／G Tone Map／B Tint Mask。
       染色＝Tone Amount 1：身體依 Tone Map 在淺色與深色間分布（TintMask 以外的眼睛、鞋底保持原貼圖）；明暗＝smoothstep(閾值±柔邊)＋藍紫陰影，參數見 SOFT */
    const SOFT = { thr: .535, soft: .2, shadow: [.6003, .6665, .7987], amb: .04, sat: 1.6, light: .94 };
    const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
    const s2l = lin, enc = new Uint8ClampedArray(4096); for (let i = 0; i < 4096; i++) { const l = i / 4095; enc[i] = (l <= .0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - .055) * 255 + .5; }
    const draw = hx => {
      if (got < 2) return; if (hx !== PVK) { PVC.length = 0; PVK = hx; }
      const ox = (FR % FC) * FS, oy = ((FR / FC) | 0) * FS, cc = rgb(hx), A = D.albedo, K = D.ctl, o = outImg.data;
      const LC = cc.map(v => 1 + (v - 1) * .4), DC = cc.map(v => v * v * .85), S = SOFT;
      for (let q = 0; q < FS * FS; q++) {
        const i = (((oy + ((q / FS) | 0)) * W) + ox + (q % FS)) * 4, j = q * 4, al = A[i + 3]; if (al === 0) { o[j + 3] = 0; continue; }
        const tone = cl01(.82 + (s2l[K[i + 1]] - .68) * 2.2), mk = K[i + 2] / 255, lit = sstep(S.thr - S.soft, S.thr + S.soft, K[i] / 255);
        let t0 = LC[0] * tone + DC[0] * (1 - tone), t1 = LC[1] * tone + DC[1] * (1 - tone), t2 = LC[2] * tone + DC[2] * (1 - tone);
        const tl = .299 * t0 + .587 * t1 + .114 * t2; t0 = cl01(tl + (t0 - tl) * S.sat); t1 = cl01(tl + (t1 - tl) * S.sat); t2 = cl01(tl + (t2 - tl) * S.sat);
        const e = E3, tn = TN3; e[0] = A[i]; e[1] = A[i + 1]; e[2] = A[i + 2]; tn[0] = t0; tn[1] = t1; tn[2] = t2;   /* [S7] 不再每個像素新建陣列（手機 GC 卡頓） */
        for (let c = 0; c < 3; c++) {
          const tx = s2l[e[c]], al2 = tx + (s2l[Math.round(tn[c] * 255)] - tx) * mk;                 /* 染色後的反照率（線性） */
          const df = (al2 * S.shadow[c] + (al2 - al2 * S.shadow[c]) * lit) * S.light + al2 * S.amb;   /* 陰影藍紫＋環境光 */
          o[j + c] = enc[Math.min(4095, Math.round(df * 4095))];
        }
        o[j + 3] = al;
      }
      let cx = PVC[FR]; if (!cx) { cx = PVC[FR] = document.createElement('canvas'); cx.width = FS; cx.height = FS; }
      cx.getContext('2d').putImageData(outImg, 0, 0); ctx.clearRect(0, 0, FS, FS); ctx.drawImage(cx, 0, 0); window.__pvDrawn = Date.now();
    };
    const loadPv = bust => { got = 0; ['albedo', 'ctl'].forEach(n => { const im = new Image(); im.onerror = () => { window.__pvErr = Date.now(); }; im.onload = () => { const c2 = document.createElement('canvas'); c2.width = im.width; c2.height = im.height; const x = c2.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); D[n] = x.getImageData(0, 0, im.width, im.height).data; W = im.width; H = im.height; if (++got === 2) { cv.width = FS; cv.height = FS; outImg = ctx.createImageData(FS, FS); draw(CHEX || base()); } }; im.src = 'idle_' + n + '.png?v=6' + (bust ? '&r=' + Date.now() : ''); }); }; loadPv(); window.__pvReload = () => loadPv(true); window.__pvRedraw = () => { if (got >= 2) draw(CHEX || base()); };   /* [S7] 可重新載入預覽貼圖 */
    const paint = hx => { const L = rgb(hx).map(v => 1 + (v - 1) * 0.4), Dk = rgb(hx).map(v => v * v * 0.85); dot.style.background = 'linear-gradient(90deg,' + css(L) + ',' + css(rgb(hx)) + ',' + css(Dk) + ')'; dp.style.background = 'linear-gradient(90deg,' + hslHex(+sl.value, 34, 82) + ',' + hslHex(+sl.value, 56, 58) + ')'; draw(hx); try { cv.parentNode.style.setProperty('--pc', hx); } catch (e) {} };
    const post = () => { saveProf(); if (typeof NET !== 'undefined' && NET.joined) netPost('/join', { pid: NET.pid, col: ME, name: pnameNow(), hex: CHEX }); };
    { let lt0 = 0; const RM = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches; const loop = t => { if (got >= 2 && !RM && t - lt0 >= 125 && !document.hidden) { const jp = document.getElementById('jp2'); if (jp && !jp.hidden) { lt0 = t; const hx = CHEX || base(), nf = (FR + 1) % FN;
        if (hx === PVK && PVC[nf]) { FR = nf; ctx.clearRect(0, 0, FS, FS); ctx.drawImage(PVC[nf], 0, 0); }          /* 已算過：只貼圖，幾乎不花力氣 */
        else if (Date.now() - lastIn > 400) { FR = nf; draw(hx); } } } requestAnimationFrame(loop); }; requestAnimationFrame(loop); }   /* 沒算過：停手 0.4 秒後，每次只補一格 */
    const send = () => { CHEX = base(); paint(CHEX); post(); };
    const PK = 'tunein.prof';   /* 重新整理也記得：顏色、深淺、名字 */
    try { const pf = JSON.parse(localStorage.getItem(PK) || 'null'); if (pf) { if (isFinite(pf.h)) sl.value = pf.h; if (isFinite(pf.d)) dp.value = pf.d; if (nm && pf.n) nm.value = String(pf.n).slice(0, 12); } } catch (e) {}
    const saveProf = () => { try { localStorage.setItem(PK, JSON.stringify({ h: +sl.value, d: +dp.value, n: nm ? nm.value.slice(0, 12) : '' })); } catch (e) {} };
    CHEX = base(); paint(CHEX);
    let fpend = 0; const free = () => { lastIn = Date.now(); if (fpend) return; fpend = requestAnimationFrame(() => { fpend = 0; send(); }); };   /* [S9] 拖曳時一個畫面最多算一次 */
    sl.addEventListener('input', free); dp.addEventListener('input', free);
    if (nm) { let ntm = 0; nm.addEventListener('change', post); nm.addEventListener('input', () => { clearTimeout(ntm); ntm = setTimeout(post, 350); }); }   // 打字停下就同步名字，不用等離開輸入框
    { const jb = document.getElementById('btnJoin'); if (jb) jb.addEventListener('click', post); }   // 按「開始」再送一次，確保 Unity 用的是最後的名字
  })();
  /* [S7] 選 Ping 頁「還在準備中」：預覽 0.7 秒內沒畫出來就蓋一層說明；4 秒自動重載貼圖、顯示「重新準備」；10 秒提示可直接開始 */
  (function () {
    const box = document.querySelector('.pvbox'); if (!box) return;
    const ov = document.createElement('div'); ov.id = 'pvPrep'; ov.className = 'pvprep'; ov.hidden = true; ov.setAttribute('role', 'status'); ov.setAttribute('aria-live', 'polite');
    ov.innerHTML = '<i class="pvsp" aria-hidden="true"></i><b>Ping 還在準備中…</b><small id="pvPrepS">通常幾秒就好</small><button type="button" class="btn btn-soft" id="pvRetry" hidden>重新準備</button>';
    box.appendChild(ov); const sm = ov.querySelector('#pvPrepS'), rt = ov.querySelector('#pvRetry'); let tm = 0, t0 = 0, auto = false;
    /* [S10] 預覽還沒畫好之前，「開始」鈕鎖住並寫「Ping 準備中…」，畫好（再等兩個畫面讓瀏覽器真的畫出來）才放開；最多鎖 8 秒，避免永遠進不去 */
    const jb = document.getElementById('btnJoin'), JB0 = jb ? jb.textContent : '開始';
    const gate = on => { if (!jb) return; jb.disabled = !!on; jb.classList.toggle('pv-wait', !!on); jb.textContent = on ? 'Ping 準備中…' : JB0; };
    const kick = () => { const jp = document.getElementById('jp2'); if (!jp) return; jp.style.opacity = '.999'; requestAnimationFrame(() => { jp.style.opacity = ''; }); try { const sc = document.getElementById('s-join') || jp.parentNode; sc.style.transform = 'translateZ(0)'; void sc.offsetHeight; requestAnimationFrame(() => { sc.style.transform = ''; }); } catch (x) {} };
    /* [S11] 「開始」鈕＋跳過鈕搬到固定在畫面底部的獨立一條（#jbar）：手機瀏覽器偶爾下半頁沒畫出來，固定定位的元素會單獨成一層，不受影響；選 Ping 頁顯示時才出現 */
    (function () { const jp = document.getElementById('jp2'), b = document.getElementById('btnJoin'), lk = jp && jp.querySelector('.jlinks'); if (!jp || !b) return; const bar = document.createElement('div'); bar.id = 'jbar'; bar.hidden = true; bar.appendChild(b); if (lk) bar.appendChild(lk); document.body.appendChild(bar);
      const sync = () => { const on = S.screen === 'join' && !jp.hidden; if (bar.hidden === on) bar.hidden = !on; }; setInterval(sync, 200); sync(); })();   /* 手機瀏覽器偶爾下半頁沒畫出來：輕推一下逼它重畫 */
    const stop = () => { clearInterval(tm); tm = 0; ov.hidden = true; rt.hidden = true; };
    function watch() {
      stop(); gate(true); window.__pvDrawn = 0; t0 = Date.now(); auto = false; sm.textContent = '通常幾秒就好'; try { window.__pvRedraw && window.__pvRedraw(); } catch (x) {}
      tm = setInterval(() => {
        const jp = document.getElementById('jp2'); if (S.screen !== 'join' || !jp || jp.hidden) { stop(); gate(false); return; }
        const dt = Date.now() - t0; kick();
        if (window.__pvDrawn) { stop(); requestAnimationFrame(() => requestAnimationFrame(() => { kick(); gate(false); })); return; }
        if (dt > 8000) gate(false);
        if (dt > 700) ov.hidden = false;
        if (dt > 4000 && !auto) { auto = true; try { window.__pvReload && window.__pvReload(); } catch (x) {} rt.hidden = false; sm.textContent = '正在重新準備，不用離開這頁'; }
        if (dt > 10000) sm.textContent = '網路有點慢，先按「再玩一次」';
      }, 250);
    }
    rt.addEventListener('click', () => { try { window.__pvReload && window.__pvReload(); } catch (x) {} rt.hidden = true; t0 = Date.now(); auto = false; sm.textContent = '重新準備中…'; });
    window.__pvWatch = watch;
  })();
  /* 全域按鈕回饋：按下就有「啵」一聲＋幾顆小泡泡（方向鍵不加，避免連按太吵） */
  document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('button, .btn, .tkb, .dk, [role="button"]'); if (!b || b.disabled || b.closest('#dpad')) return; try { ensureAudio(); sfx.pop(); burst(e.clientX, e.clientY, 6, 46); } catch (err) {} }, { passive: true });
  $('#btnNext').addEventListener('click', () => { S.introDone = true; joinPage(3); });
  /* [S239] 開場標準字：點每個字響一個音（C 大調五聲音階往上）並彈一下；用 Web Animations 疊在進場動畫上，不會重播掉落 */
  (function () {
    const lg = document.querySelector('#jp1 .logo'); if (!lg) return;
    const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    lg.addEventListener('pointerdown', e => {
      const t = e.target.closest && e.target.closest('.lt,.bl'); if (!t) return;
      const bl = t.classList.contains('bl'), i = bl ? (+t.getAttribute('data-n') || 0) : (+t.style.getPropertyValue('--i') || 0);
      try { ensureAudio(); pluck(bl ? [1318.5, 1568, 1760][i % 3] : NOTES[i % 6], bl ? .14 : .2, bl ? .6 : .8, 0); } catch (err) {}   /* [S240] 泡泡怪音更高、更輕 */
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      try { t.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(-16px) scale(.92,1.1)' }, { transform: 'translateY(0) scale(1.1,.88)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' }); } catch (err) {}
      try { t.classList.remove('look'); void t.getBoundingClientRect(); t.classList.add('look'); clearTimeout(t._lk); t._lk = setTimeout(() => t.classList.remove('look'), 1300); } catch (err) {}   /* [S247] 點到的字母：眼睛動一下 */
    });
  })();   /* [S80f] 先到「選顏色、取名字」提示頁，再進選 Ping 頁 */
  $('#btnHint').addEventListener('click', () => joinPage(2));
  $('#btnPrevH').addEventListener('click', () => joinPage(1));
  $('#btnPrev').addEventListener('click', () => joinPage(3));
  /* [P136] 已拿掉「讓 Ping 聽聽身邊的聲音」勾選，開始鈕直接可按 */
  /* [S430] 沒取名先提醒一次（不跳視窗）：名字欄亮起＋晃一下，按鈕改成「不取名，直接開始」；再按一次照常進場 */
  const needName = (function () {
    const inp = document.getElementById('pnm'), jb = document.getElementById('btnJoin'); if (!inp || !jb) return () => false;
    const box = inp.closest('.pname'), PH = inp.placeholder, LAB = '不取名，直接開始'; let at = 0, prev = '';
    const clear = () => { box.classList.remove('need'); inp.placeholder = PH; if (jb.textContent === LAB) jb.textContent = prev; };
    inp.addEventListener('input', () => { if (inp.value.trim()) clear(); });
    return () => {
      if (inp.value.trim() || jb.classList.contains('cool') || (at && Date.now() - at > 700)) { clear(); return false; }   // 700ms 內的連點不算「再按一次」
      if (!at) { at = Date.now(); prev = jb.textContent; jb.textContent = LAB; box.classList.add('need'); inp.placeholder = '取名後大螢幕找得到你'; try { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) box.animate([{ transform: 'none' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' }); } catch (e) {} }
      try { inp.focus(); } catch (e) {}
      return true;
    };
  })();
  $('#btnJoin').addEventListener('click', () => { ensureAudio(); sfx.tap(); if (needName()) return; recoverThen(startRound); });   // 說明只留一套：進小鎮後的場景教學（P30）
  $('#btnSkip').addEventListener('click', () => { ensureAudio(); S.taught = true; startRound(); });
  $('#pMic').addEventListener('click', () => openMic('explore'));
  $('#pEnd').addEventListener('click', openSettle);
  $('#pPpl').addEventListener('click', function () { S.players = S.players > 1 ? 1 : 3; this.textContent = '模擬人數：' + (S.players > 1 ? '有人一起' : '一個人'); toast(S.players > 1 ? '奶奶要等小葵 Ping 一起疊。' : '一個人也能叫醒奶奶。'); });
  $('#pEm').addEventListener('click', () => { EM.forEach(e => { e.until = 0; }); emTick(); toast('發聲點換了一輪。'); });
  $('#btnMain').addEventListener('click', () => { ensureAudio(); if (S.screen === 'cards') { if (!S.cards.length) { show('explore'); return; } openSheet('<div class="sh-h"><span></span><div><h2>帶回家聽</h2></div>' + CLOSE + '</div><p>結束後會給你連結，可帶回家聽</p>'); return; } if (S.cards.length >= POCKET) { toast('口袋滿了（' + POCKET + ' 顆）。先去種下一顆，再回來聽。', 'warn', 4000); return; } openListen(); });   /* [S89] 舊 listen.html 已刪，改走站內收聲音 */
  $('#btnCards').addEventListener('click', () => show('cards'));
  $('#btnBack').addEventListener('click', () => show('explore'));
  $('#sheet').addEventListener('click', e => { if (e.target === $('#sheet')) closeSheet(); });
  $('#lvAgain').addEventListener('click', playAgain);
  { const hb = $('#lvHome'); if (hb) hb.addEventListener('click', () => { clearInterval(S.leaveTimer); clearInterval(S.settleTimer); try { sfx.tap(); } catch (e) {} try { sndClearAll('home'); } catch (x) {} try { NetLeave(); NET.pid = ''; NET.joined = false; sessionStorage.removeItem('tunein.pid'); localStorage.removeItem('tunein.sess'); } catch (x) {} location.href = location.pathname; }); }   /* [S221] 回到主頁：離場、清掉本輪編號，整頁重新載入回到最開頭（再玩一次＝直接回選 Ping 頁） */
  $('#lLeave').addEventListener('click', () => { if (L.busy) return; stopLive(); S.pend = null; show('explore'); });
  $('#btnDone').addEventListener('click', () => { if (S.pend) keepCard(); else confirmLive(); });
  { const b = $('#btnDone'); b.addEventListener('contextmenu', e => e.preventDefault()); }   // 11/14：改回「靠近→安靜→變清楚→收」，不再按住錄音
  document.addEventListener('click', e => {
    const p = e.target.closest('[data-pad]'); if (!p) return; ensureAudio(); A.init();
    if (S.screen === 'listen' && LV.on && A.mode === 'demo') { loopPlay(p.getAttribute('data-pad')); return; }
    play(p.getAttribute('data-pad'));
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
  window.TuneApp = { S, A, N, TH, get EM() { return EM; }, NET, FRM, assignSlots, openRes, emTick, emInit, srcOn, pickCur, FR, openSettle, renderMap, show, startRound };
  setInterval(() => { if (!document.hidden) tickRound(); }, 500); setInterval(() => { if (!NET.on && !document.hidden) emTick(); }, 1000); setInterval(() => { if (U.m !== 1 && !document.hidden) opWander(); }, 4200);   // 連上 Unity 後，示範用的模擬（發聲點、訪客亂走）全部停掉
  setInterval(() => { const n = $('#npc0'); if (!n || S.screen !== 'explore' || U.m === 1 || document.hidden) return; const m = N[MAIN[Math.floor(Math.random() * 4)]]; n.style.transition = 'transform 3s ease'; n.style.transform = 'translate(' + (m.x + (m.x > 200 ? -36 : 36)) + 'px,' + (m.y + 2) + 'px)'; }, 4500);
  try { const ag = sessionStorage.getItem('tunein.again'); if (ag) { sessionStorage.removeItem('tunein.again'); S.introDone = true; S.round = 2; if (ag === '2') S.tutDone = true; } } catch (e) {}   /* [S311] 重新整理後接續上一輪：直接停在「做自己的 Ping」頁，按下去就進新的一輪（已教學過就不重教） */
  show('join');
})();

/* [P36] 背景預載小鎮素材：玩家在選角、說明頁停留時，Service Worker 先把模型／貼圖／草點抓到手機裡，按「進小鎮」時直接讀快取（原本要等 13 MB 才開得了） */
(function () {
  try {
    if (!('serviceWorker' in navigator) || (navigator.connection && navigator.connection.saveData)) return;
    var L = ['vendor/three.module.min.js', 'models/ping.glb', 'models/tex_ping_base.webp', 'models/tex_ping_tone.webp', 'models/tex_ping_mask.webp', 'models/tex_ping_pink.webp', 'models/tex_ping_blue.webp', 'models/tex_ping_green.webp',
      'models/blip.glb', 'models/tex_blip.webp', 'models/rowan.glb', 'models/tex_rowan.webp', 'models/tree.glb', 'models/tex_tree.webp', 'models/tex_treeleaf.webp', 'models/bush.glb', 'models/tex_bush.webp', 'models/conifer.glb', 'models/tex_conifer.webp', 'models/flower.glb', 'models/tex_flower.webp',
      'models/mouse.glb', 'models/tex_mouse.webp', 'models/bird1.glb', 'models/tex_bird1.webp', 'models/bird2.glb', 'models/tex_bird2.webp', 'models/bench.glb', 'models/stone.glb', 'grass_points.bin', 'models/shop.glb', 'models/tex_shop.webp', 'models/cheese.glb', 'models/tex_cheese.webp'];
    var i = 0, run = function () { if (i >= L.length) return; var u = L[i++]; fetch(u, { priority: 'low' }).then(function (r) { return r.arrayBuffer(); }).catch(function () {}).then(run); };
    var go = function () { run(); run(); };   // 同時 2 條，不搶畫面本身的頻寬
    var start = function () { navigator.serviceWorker.ready.then(function () { setTimeout(go, 1500); }).catch(function () {}); };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
  } catch (e) {}
})();
