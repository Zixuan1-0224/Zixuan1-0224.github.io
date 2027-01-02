import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ 【目錄｜3D 小鎮 town3d.js】想改什麼 → 搜尋「」裡的字                         ║
   ╠══════════════════════════════════════════════════════════════════════╣
   ║ 走路速度／鏡頭距離／說話距離   → 「CFG」（或改 ui_config.json 的 town）        ║
   ║ 整體亮度（過曝／太暗）         → 「uGrade」裡的 exp2(-.58)（越小越亮）          ║
   ║ 天氣顏色／亮度／雨霧           → 「WX_PROF」                                  ║
   ║ 河水顏色                       → 「ToonRiver」（水面 Shader）、「uWK」         ║
   ║ 魚（數量、深度、跳的高度、間隔）→ 「FSH」「fishInit」「fishFrame」              ║
   ║ 魚跳出的白色水花               → 「splashBurst」「SPL」                       ║
   ║ 青蛙（位置、招手、釣魚）       → 「FROG」「buildFrog」「frogFrame」            ║
   ║ 居民對話內容與出現順序         → 「NPC_WHO」「visitLines」＋ sound_spots.json  ║
   ║ Blip／青蛙頭上的氣泡台詞       → 「[P103] 線索台詞」                           ║
   ║ 草、樹、花、石頭               → 「[T07] 樹、花」「[T08] 草」                  ║
   ║ 聲音點（發光點、收聲音特效）   → 「[T21] 聲音點」「[P116]」                    ║
   ║ 種下的花（造型、大小、顏色）   → 「flowerShared」                              ║
   ║ 小鳥／下雨事件                 → 「[T11] 小鳥」「[T12] 太陽雨」                ║
   ║ Ping 出現特效                  → 「[T13] Ping 出現特效」                       ║
   ║ 移動／碰撞                     → 「[T16] 移動」                               ║
   ║ 伺服器同步                     → 「[T17] 伺服器同步」                          ║
   ║ 效能／自動降畫質               → 「qGov」                                     ║
   ╚══════════════════════════════════════════════════════════════════════╝ */

/* ═════════ [T01] 設定（和 Unity 一致：PlayAreaBounds 300×300、insideRatio .9、flipZ） ═════════ */
/* ╔══════════════════════════════════════════════════════════════╗
   ║  【CONFIG 常改的數字】想調整手感／大小，只改這一區（每一項後面寫了作用）  ║
   ╚══════════════════════════════════════════════════════════════╝ */
const CFG = {
  walkSpeed: 4,          // 前進速度（公尺／秒）[S410] 注意：ui_config.json 的 town.walkSpeed 會蓋掉這裡，調速度改那個檔；[S77z18] 5.5→3（Unity 實際約 2 m/s；原本快 2.7 倍，腳步來不及＝看起來抖）；跑＝×1.7、探測器開著＝手機端×0.7（play.main ctlCalc）
  backSpeed: 2.4,        // 後退速度
  turnDeg: 120,          // 左右轉速度（度／秒）
  camBack: 6.5,          // 鏡頭在 Ping 後方幾公尺
  camHeight: 3.5,        // 鏡頭高度
  camLookAhead: 3.5,     // 鏡頭看向 Ping 前方幾公尺
  talkRange: 5,          // 走到離居民幾公尺內，出現「和 X 說話」
  blipR: .6,            // Blip 碰撞半徑（走動時擋住你）
  blipPing: .95,        // [S291] Blip 和 Ping 之間的分隔半徑（加上 Ping 的 .5＝中心距離 1.45 公尺；原本 1.1 兩個模型會互相穿進去）
  nameTagY: 2.55,        // Ping 名字牌高度
  blipBubbleY: 4.1,      // Blip 說話泡泡高度
  bubbleChars: 10,       // Blip 泡泡每行幾個字
  bubbleLines: 4         // Blip 泡泡最多幾行
};
try { const x = new XMLHttpRequest(); x.open('GET', './ui_config.json?' + (Date.now() / 6e4 | 0), false); x.send(); if (x.status === 200) { const J = JSON.parse(x.responseText).town || {}; Object.keys(J).forEach(k => { if (k[0] !== '_' && k in CFG) CFG[k] = J[k]; }); } } catch (e) {}   // ui_config.json 覆蓋 CFG
try { document.fonts.load('600 44px "jf-full"', '姿璇哎噗通名字'); } catch (e) {}   /* [S89] 完整版圓體（1.2 萬字，含「璇」）；以前網頁小鎮裡根本沒載入圓體，名牌其實是系統字 */
const QP = new URLSearchParams(location.search), DEBUG = QP.get('debug') === '1';
let PID = QP.get('pid') || '';
const AREA = 360, HALF = AREA / 2;                       // [P91] 手機地圖 0–320 × 0–290 對應到 ±180 公尺＝Unity PlayAreaBounds 400 × PingSpawner.insideRatio .9（原本 270 是場地還是 300 時的數字，場地放大後兩邊位置越走越差）
const mapToWorld = (px, py) => [(px / 320 - .5) * AREA, (.5 - py / 290) * AREA];   // → Unity 座標 (x, z)
const worldToMap = (x, z) => [Math.max(0, Math.min(320, (x / AREA + .5) * 320)), Math.max(0, Math.min(290, (1 - (z / AREA + .5)) * 290))];
const U = (x, y, z) => new THREE.Vector3(x, y, -z);      // Unity → Three（z 取負，畫面左右和 Unity 一樣）

/* ═════════ [T02] Unity 數值（全部讀自專案：00_Proto 場景、各 .mat、PostFX_Atmosphere） ═════════ */
/* Unity 的 Color 存的是 sRGB（挑色盤的值），專案是 Linear 色彩空間 → 用 sRGB 轉進 Three 的線性工作空間 */
const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const SUN_COL = C(1, .96862745, .91764706).multiplyScalar(1.3);                    // Directional Light：顏色 × 強度 1.3
const SUN_DIR = new THREE.Vector3(-0.643, 0.669, 0.371).normalize();               // 旋轉 (42°, 60°, 0) → 光來的方向（Unity z 取負後）
const SH_R = new THREE.Vector3(), SH_V = new THREE.Vector3(), SH_UP = new THREE.Vector3(0, 1, 0);   // [S381] 影子對齊用
const HOR = C(.894, .945, .937), SKY_TOP = C(.361, .678, .922), SKY_MID = C(.725, .867, .933), SKY_GND = C(.659, .812, .722);   // Sky_Pink.mat
/* [S384] 各時段校色（清晨／中午／傍晚／夜晚，和 Unity 公螢幕比色）；[S385] 白天手機再調暗約一成（覺得太亮／太暗改 TOD_GK：越負越暗） */
const TOD_GK = [[-.236, -.284, -.392], [-.236, -.284, -.392], [-.036, -.071, -.240], [-.089, -.027, -.055], [-.089, -.027, -.055], [-.018, -.079, -.183], [-.144, -.197, -.304], [-.236, -.284, -.392], [-.236, -.284, -.392]];
const TOD_GP = [[-.011, -.214, -.307], [-.011, -.214, -.307], [.005, .028, .066], [-.194, .071, -.049], [-.194, .071, -.049], [-.081, -.158, .07], [-.039, -.192, -.156], [-.011, -.214, -.307], [-.011, -.214, -.307]];
const TINT_SAT = 1.6;   /* Ping 染色飽和度：要和 Unity Player_Toon 的 _TintSat、選色頁預覽（play.main.js SOFT.sat）一致 */
const UN = {   // 環境光：Unity 用天空做 SH；這裡用天空三色近似（天頂／中段／地面）
  uSun: { value: SUN_COL }, uTime: { value: 0 }, uWxDim: { value: 0 }, uFogK: { value: .2 }, uNight: { value: 0 }, uWind: { value: 0 }, uBn: { value: new THREE.Vector4(0, 0, -99, 0) }, uWxSat: { value: 0 }, uWxLift: { value: 0 }, uWxGain: { value: 0 }, uCl: { value: .66 }, uWxTint: { value: new THREE.Vector3(0, 0, 0) }, uGK: { value: new THREE.Vector3() }, uGP: { value: new THREE.Vector3() },
  uAmbU: { value: C(.60, .78, .90).multiplyScalar(.9) }, uAmbM: { value: C(.80, .89, .90).multiplyScalar(.9) }, uAmbD: { value: C(.66, .81, .72).multiplyScalar(.8) }
};

/* 後製（PostFX_Atmosphere）：Neutral 色調映射、曝光 +0.05、對比 +18、飽和 +14、暗部偏青／亮部偏暖、色溫 +8；暈影在 CSS */
const GLSL_COMMON = `
uniform vec3 uSun, uAmbU, uAmbM, uAmbD;
uniform float uTime, uWxDim, uWind, uCl, uWxSat, uWxLift, uWxGain, uFogK, uNight;
uniform vec3 uWxTint, uGK, uGP;
float uLum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 uAmb(vec3 n){ float y = n.y; return mix(uAmbD, mix(uAmbM, uAmbU, smoothstep(0.,1.,y)), smoothstep(-1.,0.,y)); }
vec3 uSoftLight(vec3 b, vec3 s){ vec3 r1 = 2.*b*s + b*b*(1.-2.*s); vec3 r2 = sqrt(b)*(2.*s-1.) + 2.*b*(1.-s); return vec3(s.r<.5?r1.r:r2.r, s.g<.5?r1.g:r2.g, s.b<.5?r1.b:r2.b); }
vec3 uNeutral(vec3 c){
  float x = min(c.r, min(c.g, c.b)); float off = x < .08 ? x - 6.25*x*x : .04; c -= off;
  float peak = max(c.r, max(c.g, c.b)); const float sc = .76;
  if (peak < sc) return c;
  float d = 1. - sc; float np = 1. - d*d/(peak + d - sc); c *= np/peak;
  float g = 1. - 1./(.15*(peak - np) + 1.); return mix(c, vec3(np), g);
}
vec3 uGrade(vec3 c){
  { float l0 = uLum(c); c = mix(vec3(l0), c, 1. + uWxSat); c *= 1. + uWxTint; c = mix(c, vec3(.8,.84,.85), uWxLift) * (1. - uWxDim*.5); }   // [W03] 天氣：飽和／色偏／霧白／變暗（預設 0＝不變）
  c = max(c, vec3(0.)) * exp2(-.58) * vec3(1.0, 1., 1.0);   /* [S7] 曝光 -.5→-.78EV：手機畫面過曝（天空近白、草地發白） */
  c = .18 * pow(max(c, vec3(1e-4))/.18, vec3(1.36));
  float l = uLum(c); c = max(vec3(l) + (c - vec3(l))*1.16, vec3(0.));
  c = clamp(uNeutral(c), 0., 1.);
  vec3 g = pow(c, vec3(1./2.2)); float t = clamp(uLum(g), 0., 1.);
  g = uSoftLight(g, mix(vec3(.5), vec3(.47,.55,.55), 1.-t));   /* [P124] 暗部冷色減弱，不偏藍 */
  g = uSoftLight(g, mix(vec3(.5), vec3(1.,.925,.80), t));   /* [P124] 暖色回到中間值（不藍也不黃） */   /* [P121] 暖色疊光減半，去黃霧 */
  g = g*vec3(.75,.75,.76) + vec3(.145,.15,.15);   /* [P121] 黑位與斜率改中性（原本藍色最低＝整體偏黃霧） */   /* [P117] 黑位 .20→.15（暗處更深、畫面不起霧，貼近 Unity 乾淨感），斜率補回維持中間亮度 */   /* [P82] 對齊 Unity 實測：草(150,195,118)／路(223,208,153) */
  g = g*vec3(.86,.83,.79) + vec3(-.02,.012,.01); { float lg = dot(g, vec3(.2126,.7152,.0722)); g = mix(vec3(lg), g, .84); }   /* [S12] 整體飽和度 −16%（她覺得太飽和；要更鮮豔調高、最大 1.0＝原本） */ { float gw = clamp((g.g - max(g.r, g.b))*5., 0., 1.); g = mix(g, g*vec3(1.04,.985,1.0) + vec3(.045,.03,.022), gw); { float lg2 = dot(g, vec3(.2126,.7152,.0722)); g += (1. - smoothstep(.35, .65, lg2)) * gw * vec3(.185,.04,.03); } { float rr = max(g.r, .01), sat2 = (g.r - g.b)/rr; float pw = smoothstep(.15,.19,sat2) * (1. - smoothstep(.30,.36,sat2)) * step(g.b + .03, g.g) * smoothstep(.55,.70,g.g) * (1. - gw); g = mix(g, g*vec3(1.07,1.04,.96), pw); } { float ym = smoothstep(.12,.22, min(g.r,g.g) - g.b) * smoothstep(.80,.88,g.g) * (1. - gw); g *= mix(vec3(1.), vec3(.985,.92,1.), ym); float kw = smoothstep(.06,.12, g.r - g.g) * smoothstep(0.,.05, g.b - g.g); g *= mix(vec3(1.), vec3(1.08,1.09,1.03), kw); } }   /* [S93] 照 Unity 實際畫面量色校正（12 點、同畫面大小）：①亮處草地紅綠藍係數 1.08/1.0/1.06→1.04/.985/1.0 ②深綠（陰影、樹葉）墊高紅 +.185 綠 +.04 藍 +.03（網頁 (41,134,81)→Unity (79,144,88)）③淡黃褐（道路）×(1.07,1.04,.96) ④亮奶油色去綠偏 ⑤粉紅×(1.08,1.09,1.03) */   /* [P91] 只有「綠色為主」的像素（草地）才墊高紅藍；天空、山、路不再被染成淡紫 */   /* [P89] 草地實測：網頁 (102,170,77)／飽和.57 vs Unity (154,187,127)／.36 → 降飽和、墊高紅藍 */   /* [P85/P88] 手機實拍比對（含光暈）：網頁整體偏亮偏白，RGB 平均比 Unity 高 R+32／G+14／B+30、飽和 .26 vs .34 → 墊高量拿掉、飽和 1.18、光暈 .32→.18 */
  g *= mix(vec3(1.), vec3(.88,.945,.855), clamp((g.g - max(g.r, g.b))*5., 0., 1.));   /* [S258] 草地對齊 Unity 截圖：網頁草(164,193,133)偏淡偏黃 → Unity(145,185,119)；只動偏綠的顏色，小路、天空不變（後面對比會放大約 1.28 倍，所以先調一點） */
  g = (g - .58)*mix(1.28, 1.2, uNight) + mix(.56, .58, uNight);
  g = mix(g, g*vec3(.77,.89,1.22) + vec3(.004,.008,.03), uNight);   /* [S106] 手機實測草地 (55,104,91) 比 Unity (40,80,80) 綠 → 少綠多藍 */   /* [S104] 夜晚：整體偏青綠（照 Unity 截圖），不再橄欖灰 */
  g += (1. - g)*g*vec3(.95,.85,.80)*uWxGain*.55;   /* [P92] 陰／霧／雨天提亮（中間調拉高、亮部不爆）：實測網頁草地(80,113,85) vs Unity(140,173,124) */
  /* [P91] 加對比：畫面不再發白、發霧（暗處回到有層次的深綠，亮處維持明亮） */
  g = (1. + uGK) * pow(max(g, vec3(0.)), 1. + uGP);   /* [S384] 依 Unity 公螢幕各時段錄影校色，數值在 TODK.GK／GP（存「和 1 的差」） */
  return pow(clamp(g, 0., 1.), vec3(2.2));
}
float uHash3(vec3 p){ p = fract(p*.3183099 + .1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float uNoise3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(uHash3(i), uHash3(i+vec3(1,0,0)), f.x), mix(uHash3(i+vec3(0,1,0)), uHash3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(uHash3(i+vec3(0,0,1)), uHash3(i+vec3(1,0,1)), f.x), mix(uHash3(i+vec3(0,1,1)), uHash3(i+vec3(1,1,1)), f.x), f.y), f.z); }
float uHash2(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float uNoise2(vec2 p){ vec2 i = floor(p), f = fract(p); float a = uHash2(i), b = uHash2(i+vec2(1,0)), c = uHash2(i+vec2(0,1)), d = uHash2(i+vec2(1,1)); vec2 u = f*f*(3.-2.*f); return mix(mix(a,b,u.x), mix(c,d,u.x), u.y); }
`;
const v3 = c => 'vec3(' + [c.r, c.g, c.b].map(x => x.toFixed(5)).join(',') + ')';
const f1 = x => (+x).toFixed(5);
const FOG_N = 140, FOG_F = 330;

/* ═════════ [T22] 光暈（Unity Bloom 的近似：強度 .45／門檻 .85／散射 .7）：把畫面縮小複製一份，用 CSS 取亮部＋模糊＋「濾色」疊回去；很省效能，要關或調整改 BLOOM ═════════ */
const BLOOM = { on: !/Mobi|Android|iPhone|iPad/.test(navigator.userAgent), opacity: .05, every: /[?&]t=1|Mobi|Android|iPhone|iPad/.test(navigator.userAgent) ? 5 : 2, scale: 6 };   /* [P89] 手機：WebGL→2D canvas 複製很貴，改每 5 張更新一次、縮小 6 倍 */   // opacity 光暈強度（0 無～1 很夢幻）／every 每幾張畫面更新一次／scale 縮小倍數（越大越省）
let glowCv = null, glowCx = null, glowN = 0;
function glowFrame() {
  if (!BLOOM.on) return; if (!glowCv) { glowCv = document.createElement('canvas'); glowCv.id = 'glow'; glowCv.style.opacity = BLOOM.opacity; document.body.appendChild(glowCv); glowCx = glowCv.getContext('2d'); }
  if (++glowN % BLOOM.every) return; const w = Math.max(16, Math.round(innerWidth / BLOOM.scale)), h = Math.max(16, Math.round(innerHeight / BLOOM.scale));
  if (glowCv.width !== w || glowCv.height !== h) { glowCv.width = w; glowCv.height = h; }
  try { glowCx.drawImage(renderer.domElement, 0, 0, w, h); } catch (e) { BLOOM.on = false; }
}
/* ═════════ [T03] 渲染 ═════════ */
let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: (matchMedia('(pointer:coarse)').matches ? 'default' : 'high-performance') }); } catch (e) { document.body.innerHTML = '<div style="position:fixed;inset:0;display:grid;place-items:center;align-content:center;gap:14px;padding:24px;text-align:center;font:700 18px/1.5 sans-serif;color:#111;background:#F7F5F2">這支手機打不開小鎮<button type="button" onclick="location.reload()" style="min-height:48px;padding:0 24px;border:2px solid #111;border-radius:24px;background:#fff;font:700 16px sans-serif">重新整理</button></div>'; try { parent.postMessage({ tunein: 'webglFail' }, '*'); } catch (e2) {} throw e; }
const IS_TOUCH = matchMedia('(pointer:coarse)').matches; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, IS_TOUCH ? 1.4 : 2));   /* [S425] 手機 1.1→1.4：1.1 在 3 倍螢幕上世界裡的對話框、特效都糊 */   /* [S9] 手機起始像素比 ≤1.5（390 px 寬的畫面 1.5 倍已很清楚，少 44% 像素） */   /* [P89] 手機起始像素比 ≤1.6（原 2＝像素 1.6 倍），再由 qGov 依實際幀率自動降 */
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   /* [S384] 影子邊緣改平滑取樣 */   /* [S60] 手機用較省的陰影取樣 */
scene.background = HOR;
const cam = new THREE.PerspectiveCamera(55, 1, .3, 700);   // Unity 攝影機 FOV 55
const sun = new THREE.DirectionalLight('#ffffff', 1); sun.castShadow = true;
sun.shadow.mapSize.set(IS_TOUCH ? 1024 : 2048, IS_TOUCH ? 1024 : 2048); { const c = sun.shadow.camera, ex = IS_TOUCH ? 38 : 46; c.left = -ex; c.right = ex; c.top = ex; c.bottom = -ex;   /* [S196] 手機陰影圖 1024、範圍 ±38：陰影重畫的樹／角色少約三分之一，降低玩久了發熱降速 */ c.near = 10; c.far = 220; sun.shadow.bias = -.0005; sun.shadow.normalBias = .05; }
scene.add(sun); scene.add(sun.target);
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

/* ═════════ [T22b] 飄浮光塵（Unity Tools > TuneIn > Add Dust Motes 的網頁版）：顏色 #FFF3C4、大小 .16–.40、最高透明 .85、壽命 8–14 秒、緩緩往上飄；範圍 80×6×80，繞著玩家重複排列 ═════════ */
const DUST = { n: 420, area: 80, hgt: 6, sMin: .16, sMax: .4, alpha: .85, color: '#FFF3C4' };
let dustPts = null;
function dustInit() {
  const n = DUST.n, pos = new Float32Array(n * 3), sd = new Float32Array(n * 4); let k = 7; const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { sd[i * 4] = rnd(); sd[i * 4 + 1] = rnd(); sd[i * 4 + 2] = rnd(); sd[i * 4 + 3] = rnd(); }
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 8; i++) { const d = i / 8; gr.addColorStop(d, 'rgba(255,255,255,' + Math.pow(1 - d, 2.2).toFixed(3) + ')'); } cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uMap: { value: new THREE.CanvasTexture(cv) }, uSc: { value: 800 }, uCol: { value: new THREE.Color(DUST.color) } },
    vertexShader: `attribute vec4 aSeed; uniform float uT, uSc; uniform vec3 uC; varying float vA;
      void main(){ float life = 8. + aSeed.w*6.; float ph = fract(uT/life + aSeed.w*7.3); float a = sin(3.14159*ph); vA = a*a*${DUST.alpha.toFixed(2)};
        vec3 o = vec3((aSeed.x-.5)*${DUST.area.toFixed(1)}, aSeed.y*${DUST.hgt.toFixed(1)}, (aSeed.z-.5)*${DUST.area.toFixed(1)});
        o.y = mod(o.y + uT*(.05 + aSeed.w*.13), ${DUST.hgt.toFixed(1)});
        o.x += sin(uT*.25 + aSeed.z*20.)*.7; o.z += cos(uT*.22 + aSeed.x*20.)*.7;
        vec2 c = uC.xz; o.xz = c + mod(o.xz - c + ${(DUST.area / 2).toFixed(1)}, ${DUST.area.toFixed(1)}) - ${(DUST.area / 2).toFixed(1)};
        vec4 mv = viewMatrix*vec4(o,1.); float sz = ${DUST.sMin.toFixed(2)} + aSeed.y*${(DUST.sMax - DUST.sMin).toFixed(2)}; gl_PointSize = clamp(sz*uSc/max(-mv.z,.5), 1., 90.); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uCol; varying float vA; void main(){ float t = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(uCol*1.2, t*vA); }` });
  dustPts = new THREE.Points(g, m); dustPts.frustumCulled = false; dustPts.renderOrder = 5; scene.add(dustPts);
}
function dustFrame(now) {
  if (!dustPts) dustInit(); const u = dustPts.material.uniforms; u.uT.value = now / 1000; u.uC.value.copy(cam.position);
  u.uSc.value = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
}
/* ═════════ [S9] 腳步白煙（Unity PingFootDust 的網頁版）═════════
   走路／原地轉身時，在腳後方留一團白煙：先脹大、再縮小、慢慢往上飄、淡出。參數照 Unity：每秒約 4 次、一次 1–2 團、25% 機率跳過、
   大小 0.4–1.0 m、壽命 1–1.5 秒、4 種煙團造型（越下面越帶一點藍灰）。一個 Points＝1 次繪製，自己和別的玩家共用。要改外觀→改 PF_CFG */
const PF_CFG = { perSec: 8, skip: .2, size: [.3, .6], life: [.35, .6], rise: .35, drift: .15, behind: .3, spread: .35, minSpeed: 3.8 };   /* [S410] 只有跑步冒煙（走路 3、跑步 5.1，門檻 3.8）；白色、半透明 */
const PF = { n: 72, k: 0, pts: null, off: false, tr: new WeakMap() };
const PF_SHAPES = [[[-.35, -.10, .50], [.30, .10, .55]], [[-.40, 0, .40], [.10, .15, .55], [.45, -.20, .35]], [[0, .10, .60], [.50, -.25, .35]], [[-.45, -.15, .38], [0, 0, .50], [.40, .20, .40]]];
function puffInit() {
  const n = PF.n; PF.pos = new Float32Array(n * 3); PF.aux = new Float32Array(n * 4); PF.vel = new Float32Array(n * 3); PF.age = new Float32Array(n).fill(99); PF.life = new Float32Array(n).fill(1); PF.rot = new Float32Array(n); PF.rv = new Float32Array(n);
  for (let i = 0; i < n; i++) PF.aux[i * 4] = 2;
  const C = 64, cv = document.createElement('canvas'); cv.width = cv.height = C * 2; const cx = cv.getContext('2d');
  PF_SHAPES.forEach((sh, t) => {
    const ox = (t % 2) * C, oy = ((t / 2) | 0) * C; cx.save(); cx.beginPath(); cx.rect(ox, oy, C, C); cx.clip();
    sh.forEach(([x, y, r]) => { const px = ox + (x + 1) / 2 * C, py = oy + (1 - (y + 1) / 2) * C, pr = r / 2 * C, g = cx.createRadialGradient(px, py, 0, px, py, pr); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(px, py, pr, 0, 7); cx.fill(); });
    cx.restore();   /* [S51] 純白：拿掉底部藍灰漸層 */
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(PF.pos, 3)); g.setAttribute('aux', new THREE.BufferAttribute(PF.aux, 4));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { uMap: { value: tex }, uSc: { value: 800 } },
    vertexShader: `attribute vec4 aux; uniform float uSc; varying vec4 vX;
      void main(){ float l = aux.x; vec4 mv = viewMatrix*modelMatrix*vec4(position,1.); float sc = l < .2 ? mix(.6,1.,l/.2) : mix(1.,.25,(l-.2)/.8);
        gl_PointSize = l >= 1. ? 0. : clamp(aux.y*sc*uSc/max(-mv.z,.5), 0., 480.); gl_Position = projectionMatrix*mv; vX = vec4(l, aux.z, aux.w, 0.); }`,
    fragmentShader: `uniform sampler2D uMap; varying vec4 vX;
      void main(){ vec2 p = gl_PointCoord - .5; float c = cos(vX.y), s = sin(vX.y); p = vec2(c*p.x - s*p.y, s*p.x + c*p.y) + .5; if (p.x < .02 || p.x > .98 || p.y < .02 || p.y > .98) discard;
        float tx = mod(vX.z,2.), ty = floor(vX.z/2.); vec4 t = texture2D(uMap, vec2((tx+p.x)*.5, 1.-(ty+p.y)*.5)); float a = .7*t.a*(vX.x < .6 ? 1. : 1.-(vX.x-.6)/.4); if (a < .01) discard; gl_FragColor = vec4(t.rgb*vec3(.98,.96,.92), a); }` });
  PF.pts = new THREE.Points(g, m); PF.pts.frustumCulled = false; PF.pts.renderOrder = 6; scene.add(PF.pts);
}
const pfR = (a, b) => a + Math.random() * (b - a);
function puffEmit(ob, ry) {
  const fx = Math.sin(ry), fz = Math.cos(ry), rx = fz, rz = -fx, n = 1 + (Math.random() * 2 | 0), P = ob.position;
  for (let q = 0; q < n; q++) {
    const i = PF.k, sg = Math.random() < .5 ? -1 : 1, sd = pfR(-1, 1), al = PF_CFG.behind + pfR(-.35, .4), o = i * 3; PF.k = (PF.k + 1) % PF.n;
    PF.pos[o] = P.x - fx * al + rx * sd * PF_CFG.spread + pfR(-.04, .04); PF.pos[o + 1] = P.y + .06 + pfR(.02, .12); PF.pos[o + 2] = P.z - fz * al + rz * sd * PF_CFG.spread + pfR(-.04, .04);
    const bk = PF_CFG.drift * pfR(.3, 1.6), up = PF_CFG.rise * pfR(.4, 1.5), sv = sg * pfR(0, .2);
    PF.vel[o] = -fx * bk + rx * sv; PF.vel[o + 1] = up; PF.vel[o + 2] = -fz * bk + rz * sv;
    let sz = pfR(PF_CFG.size[0], PF_CFG.size[1]); if (Math.random() < .2) sz *= pfR(1, 1.2);
    PF.aux[i * 4 + 1] = sz; PF.aux[i * 4 + 3] = Math.floor(Math.random() * 4); PF.rot[i] = pfR(0, 6.283); PF.rv[i] = pfR(-.6, .6);
    PF.life[i] = pfR(PF_CFG.life[0], PF_CFG.life[1]) * pfR(.8, 1.2); PF.age[i] = 0;
  }
}
function puffTrack(ob, dt) {
  const P = ob.position, ry = ob.rotation.y; let st = PF.tr.get(ob); if (!st) { st = { x: P.x, z: P.z, ry, t: 0, ni: .15 }; PF.tr.set(ob, st); return; }
  const v = Math.hypot(P.x - st.x, P.z - st.z) / dt; let dy = ry - st.ry; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const yr = Math.abs(dy) / dt; st.x = P.x; st.z = P.z; st.ry = ry;
  if (v > 14 || !ob.visible) { st.t = 0; return; }   // 瞬移（出生、重生）不冒煙
  if (!(v > PF_CFG.minSpeed)) { st.t = 0; return; }
  st.t += dt;
  while (st.t >= st.ni) { st.t -= st.ni; st.ni = (1 / PF_CFG.perSec) * pfR(.3, 2.05); if (Math.random() > PF_CFG.skip) puffEmit(ob, ry); }
}
function puffFrame(now, dt) {
  if (PF.off || !me || !me.obj || !(dt > 0)) return; if (!PF.pts) puffInit();
  puffTrack(me.obj, dt); for (const k in others) { const o = others[k]; if (o && o.obj && o.tx != null) puffTrack(o.obj, dt); }
  let any = false;
  for (let i = 0; i < PF.n; i++) {
    if (PF.age[i] >= PF.life[i]) { if (PF.aux[i * 4] < 2) { PF.aux[i * 4] = 2; any = true; } continue; }
    PF.age[i] += dt; const a = PF.age[i], o = i * 3; PF.pos[o] += PF.vel[o] * dt; PF.pos[o + 1] += PF.vel[o + 1] * dt; PF.pos[o + 2] += PF.vel[o + 2] * dt;
    PF.aux[i * 4] = Math.min(1.5, a / PF.life[i]); PF.aux[i * 4 + 2] = PF.rot[i] + PF.rv[i] * a; any = true;
  }
  if (any) { PF.pts.geometry.attributes.position.needsUpdate = true; PF.pts.geometry.attributes.aux.needsUpdate = true; }
  PF.pts.material.uniforms.uSc.value = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
}
/* ═════════ [T04] 把 Unity 的 Shader（Blip/SoftToon、Fuwa/ToonGround）搬進 Three ═════════ */
const SOFT = o => Object.assign({ kind: 'soft', sh: C(.66, .73, .85), thr: .5, soft: .2, str: .85, amb: .25, rim: C(1, 1, 1), rimP: 3, rimS: .2, gd: 0, gh: 1.5, holes: 0, leaf: 2.5, tint: null }, o);
const P_PING = SOFT({ noBounce: true, sh: C(.60, .67, .80), thr: .535, rim: C(.59, .59, .59), tone: true, noSh: true });   /* [S125] noSh：Ping 不取樣陰影圖（陰影圖不是每幀更新，身上的明暗會一格一格閃） */   // Player_Toon：Tone Amount 1、Tint Sat 1.05
const P_PINGHAT = SOFT({ noBounce: true, sh: C(.60, .67, .80), thr: .535, rim: C(.59, .59, .59), noSh: true });   // Ping_Pink.mat：帽子固定色
const P_BLIP = SOFT({ sh: C(.84, .80, .92), thr: .55, soft: .2, str: .55, amb: .6,   /* [S102] Blip 在網頁偏灰偏暗：陰影色從冷灰藍改成淡粉紫、陰影強度與環境光提高（夜晚也乾淨） */ rim: C(1, .92, .95), rimP: 3, rimS: .15 });   // Blip_Toon.mat
const P_ROWAN = SOFT({ sh: C(.85, .88, .94), thr: .535, rim: C(.59, .59, .59) });
const P_FISH = SOFT({ sh: C(.668, .761, .912), thr: .535, rim: C(.591, .591, .591), rimS: .2, str: .85, soft: .2 });   /* [S4] Unity Fish_Toon（BlipSoftToon）：陰影藍 (.67,.76,.91)、門檻 .535、邊緣光 .2 */
const P_MOUSE = SOFT({ sh: C(.66, .73, .85), thr: .535, rim: C(.59, .59, .59) });
const P_HOUSE = SOFT({ thr: .5, amb: .35, rimS: .4, gd: .22, gh: 2.5 });
const P_HARD = SOFT({ sh: C(.70, .73, .77), thr: .744 });
const P_BLOSSOM = SOFT({ thr: .551, soft: .075, str: .01, amb: .8, rim: C(1, .92, .95), rimS: .15, gd: .289, gh: .1 });
const P_BUSH = SOFT({ thr: .551, soft: .075, str: .01, amb: .8, rim: C(1, .92, .95), rimS: .15, gd: .289, gh: .1, holes: .35, leaf: 3.5 });
const P_BUSH2 = SOFT({ thr: .551, soft: .075, str: .01, amb: .8, rim: C(1, .92, .95), rimS: .15, gd: .289, gh: .1 });   // 花叢用（葉片是實體面片，不用葉隙鏤空）
const P_TRUNK = SOFT({ sh: C(.49, .60, .79), thr: .55, str: .091, amb: .695, rim: C(1, .92, .95), rimS: .15 });
const P_LEAF = SOFT({ sh: C(.37, .62, .55), thr: .5, str: .091, amb: .695, rim: C(1, .96, .83), rimS: .3, holes: .42, leaf: 2.5 });
const P_CONIFER = SOFT({ sh: C(.37, .62, .55), thr: .5, soft: .231, str: .64, amb: .5, rim: C(1, .97, .88), rimS: .2, holes: .42, leaf: 2.29, tint: C(.65, .76, 1) });
const P_GRASS = { kind: 'grass', base: C(.247, .580, .408), tip: C(.651, .851, .557), sh: C(.373, .659, .635), tint: C(1, .976, .925), thr: .45, soft: .05, gp: 1.2 };   // Gress.mat（Fuwa/ToonGeometryGrass）
const P_GROUND = { kind: 'ground', ga: C(.490, .722, .541), gb: C(.412, .651, .494), dirt: C(.851, .804, .682), sh: C(.361, .604, .573), tint: C(1, .98, .93), thr: .4, soft: .08, str: .9, blur: .15 };

function unityDefs(P) {
  let s = '';
  if (P.kind === 'soft') s += `#define SHC ${v3(P.sh)}\n#define THR ${f1(P.thr)}\n#define SOFT ${f1(P.soft)}\n#define STR ${f1(P.str)}\n#define AMB ${f1(P.amb)}\n#define RIMC ${v3(P.rim)}\n#define RIMP ${f1(P.rimP)}\n#define RIMS ${f1(P.rimS)}\n#define GD ${f1(P.gd)}\n#define GH ${f1(P.gh)}\n`;
  else if (P.kind === 'grass') s += `#define GBASE ${v3(P.base)}\n#define GTIP ${v3(P.tip)}\n#define SHC ${v3(P.sh)}\n#define LTINT ${v3(P.tint)}\n#define THR ${f1(P.thr)}\n#define SOFT ${f1(P.soft)}\n#define GPOW ${f1(P.gp)}\n#define GRASS\n`;
  else s += `#define GA ${v3(P.ga)}\n#define GB ${v3(P.gb)}\n#define DIRT ${v3(P.dirt)}\n#define SHC ${v3(P.sh)}\n#define LTINT ${v3(P.tint)}\n#define THR ${f1(P.thr)}\n#define SOFT ${f1(P.soft)}\n#define STR ${f1(P.str)}\n#define BLUR ${f1(P.blur)}\n#define GRR 330.\n`;
  if (P.tone) s += '#define TONE\n';
  if (P.noSh) s += '#define NOSH\n';
  return s + `#define FOGC ${v3(HOR)}\n#define FOGN ${f1(FOG_N)}\n#define FOGF ${f1(FOG_F)}\n`;
}
const SHADOW_SAMPLE_1 = `
float shAtt = 1.0;
#if NUM_DIR_LIGHTS > 0 && NUM_DIR_LIGHT_SHADOWS > 0 && defined( USE_SHADOWMAP ) && !defined( NOSH )
  DirectionalLightShadow dls = directionalLightShadows[ 0 ];
  shAtt = getShadow( directionalShadowMap[ 0 ], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[ 0 ] );
#endif
vec3 Ld = directionalLights[ 0 ].direction;`;
const SHADOW_SAMPLE_SOFT = `
float shAtt = 1.0;
#if NUM_DIR_LIGHTS > 0 && NUM_DIR_LIGHT_SHADOWS > 0 && defined( USE_SHADOWMAP ) && !defined( NOSH )
  DirectionalLightShadow dls = directionalLightShadows[ 0 ];
  shAtt = smoothstep(.05, .95, getShadow( directionalShadowMap[ 0 ], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[ 0 ] ));
#endif
vec3 Ld = directionalLights[ 0 ].direction;`;
const BODY_SOFT = `vec3 outgoingLight;
{ vec3 N = normal; vec3 Nw = inverseTransformDirection(N, viewMatrix); vec3 alb = diffuseColor.rgb;
#ifdef TONE
  { vec3 texCol = texture2D(map, vMapUv).rgb; float tm = texture2D(uTintMask, vMapUv).r;
    float tone = clamp(.82 + (texture2D(uToneMap, vMapUv).r - .68)*1.25, 0., 1.);   /* [S107] 對比 2.2→1.25（S106 壓到 1.0 鞋底／鞋帶細節不見）；毛料斑駁改由遮罩平滑處理 */
    vec3 cc = clamp(pow(diffuse, vec3(1./2.2)), 0., 1.); vec3 lightC = mix(vec3(1.), cc, .4), deepC = mix(cc*cc*.85, cc, .3);
    vec3 toned = mix(deepC, lightC, tone); float tl = dot(toned, vec3(.299,.587,.114)); toned = clamp(mix(vec3(tl), toned, ${TINT_SAT.toFixed(2)}), 0., 1.);
    alb = mix(texCol, pow(toned, vec3(2.2)), mix(tm, 1., .85)); }   /* [S107] 遮罩的毛流黑白條紋是斑駁的主因 → 往全染色靠 85% */
#endif
  float ndl = dot(N, Ld)*.5 + .5;
  float lit = smoothstep(THR - SOFT, THR + SOFT, ndl); lit *= mix(1., shAtt, STR);
  vec3 diff = mix(alb*SHC, alb, lit) * uSun;
  vec3 amb = uAmb(Nw) * alb * AMB;
  vec3 V = normalize(vViewPosition);
  float rim = pow(1. - clamp(dot(N, V), 0., 1.), RIMP); rim *= clamp(dot(N, Ld)*.5 + .5, 0., 1.);
  float gAO = 1. - GD*(1. - clamp(vWP.y/max(GH,.01), 0., 1.));
  outgoingLight = (diff + amb)*gAO + RIMC*rim*RIMS;
  outgoingLight = mix(outgoingLight, FOGC, smoothstep(FOGN, FOGF, length(vViewPosition)) * uFogK);
  outgoingLight = uGrade(outgoingLight); }`;
const BODY_GRASS = `vec3 outgoingLight;
{ float hh = clamp(diffuseColor.r, 0., 1.); vec3 alb = mix(GBASE, GTIP, pow(hh, GPOW));
  vec3 Lw = inverseTransformDirection(Ld, viewMatrix); float ndl = Lw.y*.5 + .5;
  float toon = smoothstep(THR - SOFT, THR + SOFT, ndl); toon *= shAtt;
  { vec3 litC = alb*uSun*LTINT; outgoingLight = mix(min(alb*SHC, litC*.9), litC, toon); }   /* [S78d] 陰影色固定、亮處卻乘夜晚的暗太陽 → 晚上影子比亮處還亮（白白的）；陰影色最多是亮處的 90%，白天不受影響 */
  outgoingLight = mix(outgoingLight, FOGC, smoothstep(FOGN, FOGF, length(vViewPosition)) * uFogK);
  outgoingLight = uGrade(outgoingLight); }`;
const BODY_GROUND = `vec3 outgoingLight;
{ vec3 N = normal; vec2 xz = vec2(vWP.x, -vWP.z);
  float n = uNoise2(xz*.25)*.65 + uNoise2(xz*.25*2.3 + 17.)*.35;
  float pm = smoothstep(.5 - .06, .5 + .06, n);
  vec3 grass = mix(GA, GB, pm);
  float m = texture2D(uPath, vec2((xz.x/GRR + 1.)*.5, (xz.y/GRR + 1.)*.5)).r;
  float path = smoothstep(.5 - .05, .5 + .05, m);
  vec3 alb = mix(grass, DIRT * mix(vec3(1.), vec3(.76, .82, .92), uNight), path);   // [S55] 夜晚土路變暗變暖，不要發白（同 Unity ToonGround）
  float ndl = dot(N, Ld)*.5 + .5;
  float toon = smoothstep(THR - SOFT, THR + SOFT, ndl); toon *= mix(1., shAtt, STR);
  { vec3 litC = alb*uSun*LTINT; outgoingLight = mix(min(alb*SHC, litC*.9), litC, toon); }   /* [S78d] 陰影色固定、亮處卻乘夜晚的暗太陽 → 晚上影子比亮處還亮（白白的）；陰影色最多是亮處的 90%，白天不受影響 */
  outgoingLight = mix(outgoingLight, FOGC, smoothstep(FOGN, FOGF, length(vViewPosition)) * uFogK);
  outgoingLight = uGrade(outgoingLight); }`;
let PATH_TEX = null, PATHD = null, PATHW = 1024;
const onPath = (x, z) => { if (!PATHD) return false; const GR = 330, px = ((x / GR + 1) / 2 * PATHW) | 0, py = ((1 - z / GR) / 2 * PATHW) | 0; if (px < 0 || py < 0 || px >= PATHW || py >= PATHW) return false; return PATHD[(py * PATHW + px) * 4] > 90; };
const onPathT = (x, z, t) => { if (!PATHD) return false; const GR = 330, px = ((x / GR + 1) / 2 * PATHW) | 0, py = ((1 - z / GR) / 2 * PATHW) | 0; if (px < 0 || py < 0 || px >= PATHW || py >= PATHW) return false; return PATHD[(py * PATHW + px) * 4] > t; };   /* 路面遮罩門檻 t（越小，路邊緣也算路） */
/* [S14b] 鏡頭穿進東西裡：離鏡頭 2.4 公尺內的物體用「網點」方式漸漸透出去（4×4 有序抖動，越近越空），不會整面被切掉或突然露出內部；地面／草／Ping 不參與 */
const CAM_DITHER = `
{ float cdw = distance(cameraPosition, vWP); if (cdw < 2.4) { vec2 q = floor(gl_FragCoord.xy / 2.); vec2 a2 = mod(q, 2.), b2 = floor(mod(q, 4.) / 2.); float ba = mod(a2.x * 2. + a2.y * 3., 4.), bb = mod(b2.x * 2. + b2.y * 3., 4.); if (smoothstep(.5, 2.4, cdw) < (4. * ba + bb + .5) / 16.) discard; } }
`;
function unityMat(P, opt) {
  const m = new THREE.MeshLambertMaterial(Object.assign({ color: 0xffffff }, opt || {})); m.fog = false;
  const defs = unityDefs(P);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, UN); if (P.tone) { sh.uniforms.uToneMap = { value: T.ping_tone }; sh.uniforms.uTintMask = { value: T.ping_mask }; } if (P.kind === 'ground') sh.uniforms.uPath = { value: PATH_TEX };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nuniform vec4 uBn;' + (P.kind === 'grass' ? '\nuniform float uTime, uWind;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + (P.kind === 'ground' || P.noBounce ? '' : '\n{ vec4 bo4 = vec4(0.,0.,0.,1.);\n#ifdef USE_INSTANCING\n bo4 = instanceMatrix * bo4;\n#endif\n vec3 bo = (modelMatrix * bo4).xyz; float bd = distance(bo.xz, uBn.xy); float ph = uBn.z*9. - bd; float bw = (ph > 0. && ph < 5.) ? sin(ph/5.*3.14159) * exp(-bd*(uBn.w > 1.5 ? .02 : .06)) * uBn.w : 0.; transformed.y += bw * .3 * clamp(transformed.y, 0., 1.2); transformed.xz *= 1. - bw * .10; }') + (P.kind === 'grass' ? '\n{ vec3 o = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz; float dd = distance(o, cameraPosition); transformed *= 1. - smoothstep(30., 40., dd); float hh = color.r; float wa = 1. + uWind*3.; transformed.x += sin(uTime*(1.2+uWind*1.4) + o.x*.6 + o.z*.4)*hh*hh*.07*wa; transformed.z += cos(uTime*(1.0+uWind*1.2) + o.x*.4 + o.z*.6)*hh*hh*.05*wa; }' : ''))
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n{ vec4 wp = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n wp = instanceMatrix * wp;\n#endif\n vWP = (modelMatrix * wp).xyz; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + defs + GLSL_COMMON + 'varying vec3 vWP;\n' + (P.kind === 'ground' ? 'uniform sampler2D uPath;\n' : '') + (P.tone ? 'uniform sampler2D uToneMap, uTintMask;\n' : ''))
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + (P.kind === 'ground' || P.kind === 'grass' || P.tone ? '' : CAM_DITHER))
      .replace('#include <lights_fragment_begin>', P.kind === 'ground' ? SHADOW_SAMPLE_SOFT : SHADOW_SAMPLE_1)
      .replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', P.kind === 'ground' ? BODY_GROUND : P.kind === 'grass' ? BODY_GRASS : BODY_SOFT);
  };
  m.customProgramCacheKey = () => 'u' + defs + (P.noBounce ? 'nb' : '') + (P.kind === 'ground' || P.kind === 'grass' || P.tone ? '' : 'f');
  m.receiveShadow = true;
  if (P.holes > 0) m.userData.depth = leafDepth(P.leaf, P.holes);
  return m;
}
/* 葉隙影子：影子被葉子鏤空，地上出現斑駁光影（Unity 的 _LeafHoles／_LeafScale，用「物件座標」的 3D 雜訊，光斑跟著樹走） */
const depthCache = {};
function leafDepth(scale, holes) {
  const k = scale + '/' + holes; if (depthCache[k]) return depthCache[k];
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRel;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 pr = vec4(transformed, 1.); vec3 org = vec3(0.);\n#ifdef USE_INSTANCING\n pr = instanceMatrix * pr; org = instanceMatrix[3].xyz;\n#endif\n vRel = (modelMatrix * vec4(pr.xyz, 1.)).xyz - (modelMatrix * vec4(org, 1.)).xyz; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRel;\n' + GLSL_COMMON.split('float uHash3')[1].replace(/^/, 'float uHash3').split('float uHash2')[0])
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ vec3 p = vRel*' + f1(scale) + '; float n = uNoise3(p)*.6 + uNoise3(p*2.7 + 5.3)*.4; if (n < ' + f1(holes) + ') discard; }');
  };
  d.customProgramCacheKey = () => 'leaf' + k; return depthCache[k] = d;
}
const mat = (c, o) => unityMat(P_BLOSSOM, Object.assign({ color: new THREE.Color(c) }, o || {}));   // 沒有專屬材質的小東西

/* 天空：Fuwa/GradientSky（三色漸層＋幾朵柔邊的雲） */
{ const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: Object.assign({ top: { value: SKY_TOP }, mid: { value: SKY_MID }, hor: { value: HOR }, gnd: { value: SKY_GND }, t: { value: 0 } }, UN),
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: GLSL_COMMON + `
varying vec3 p; uniform vec3 top, mid, hor, gnd; uniform float t;
float fbm(vec2 q){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a*uNoise2(q); q = q*2.03 + 7.1; a *= .5; } return s; }
void main(){
  vec3 d = normalize(p); float h = d.y, hu = max(h, 0.); const float MH = .286;
  float t1 = clamp(hu/MH, 0., 1.), t2 = clamp((hu - MH)/(1. - MH), 0., 1.);
  vec3 col = mix(hor, mid, smoothstep(0.,1.,t1)); col = mix(col, top, smoothstep(0.,1.,t2)); col = mix(col, gnd, 1. - smoothstep(-.15, 0., h));
  if (h > .02) { vec2 q = d.xz/(h + .35)*1.7 + vec2(t*.01, 0.); float c = fbm(q*1.3); float a = smoothstep(uCl - .1, uCl, c) * smoothstep(.02, .22, h) * (1. - smoothstep(.55, .9, h));
    float sh = clamp((fbm(q*1.3 + vec2(.12,.2)) - c)*5. + .5, 0., 1.);
    vec3 cc = mix(vec3(1.,.95,.95), vec3(.58,.82,1.)*.9, sh*.75*.9); cc *= 1. - uWxDim*.45; col = mix(col, cc, a*.9); }
  gl_FragColor = vec4(uGrade(col), 1.);
  #include <colorspace_fragment>
}` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), m); sky.renderOrder = -10; scene.add(sky); window.__sky = sky; window.__skyMat = m; }

/* 地面：Fuwa/ToonGround（兩色草地色塊在 Shader 裡算）＋小路遮罩（優先用 Unity 輸出的 path_mask.png，沒有就用程式畫的曲線小路） */
async function loadMask() {
  try { const j = await (await fetch('./path_mask.json')).json(); const img = new Image(); img.src = './path_mask.png?v=' + (Date.now() / 6e5 | 0); await img.decode(); const c = document.createElement('canvas'); c.width = c.height = j.res; const g = c.getContext('2d'); g.drawImage(img, 0, 0); j.data = g.getImageData(0, 0, j.res, j.res).data; return j; } catch (e) { return null; }
}
function buildGround(mask) {
  const GR = 330, W = 1024, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  const X = x => (x / GR + 1) / 2 * W, Z = z => (1 - z / GR) / 2 * W;   // Unity (x,z) → 畫布像素
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
  if (mask) {
    const x0 = Math.max(0, Math.floor(X(mask.minX))), x1 = Math.min(W - 1, Math.ceil(X(mask.minX + mask.sx))), y0 = Math.max(0, Math.floor(Z(mask.minZ + mask.sz))), y1 = Math.min(W - 1, Math.ceil(Z(mask.minZ)));
    const im = g.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1), d = im.data, w = im.width, res = mask.res, md = mask.data;
    for (let py = 0; py < im.height; py++) for (let px = 0; px < w; px++) {
      const wx = ((px + x0) / W * 2 - 1) * GR, wz = (1 - 2 * (py + y0) / W) * GR, u = (wx - mask.minX) / mask.sx, v = (wz - mask.minZ) / mask.sz;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      const m = md[(((1 - v) * res | 0) * res + (u * res | 0)) * 4], k = (py * w + px) * 4; d[k] = d[k + 1] = d[k + 2] = m;
    }
    g.putImageData(im, x0, y0);
    /* [S150] 河東岸那條路兩端原本停在草地中間（z≈117／-57）：往南北延伸出小鎮，尾端淡出，不再憑空斷掉（之後 Unity 重出路網若已延伸，這段重疊無害） */
    { const lw = 3.6 / GR * W / 2, xr = X(146.6), fade = (zA, zB, zF0, zF1) => { const gr = g.createLinearGradient(0, Z(zA), 0, Z(zB)); gr.addColorStop(0, '#fff'); gr.addColorStop(Math.max(0, Math.min(1, (zF0 - zA) / (zB - zA))), '#fff'); gr.addColorStop(1, '#000'); g.strokeStyle = gr; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(xr, Z(zA)); g.lineTo(xr, Z(zB)); g.stroke(); };
      fade(115, 215, 175, 215); fade(-55, -215, -175, -215); }
  } else {   // 沒有 Unity 的路網：用幾條彎彎的小路連起 出生點、花店、奶奶、起司屋
    g.filter = 'blur(5px)';
    const curve = (pts, wd) => { g.strokeStyle = '#fff'; g.lineWidth = wd / GR * W / 2; g.lineCap = g.lineJoin = 'round'; g.beginPath(); const P = pts.map(q => [X(q[0]), Z(q[1])]);
      g.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length - 1; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); g.lineTo(P[P.length - 1][0], P[P.length - 1][1]); g.stroke(); };
    curve([[6, -22], [10, -12], [-2, -10], [-4, -4]], 5); curve([[6, -22], [18, -8], [30, 10], [24, 34], [46, 52], [58, 70], [50, 88], [47, 98]], 5.5);
    curve([[24, 34], [0, 40], [-30, 30], [-40, 8]], 4); curve([[46, 52], [80, 50], [100, 20]], 4); curve([[30, 10], [60, 0], [90, -30]], 4); curve([[50, 88], [20, 100], [-10, 120]], 4);
    g.filter = 'none';
  }
  PATHD = g.getImageData(0, 0, W, W).data; PATHW = W;
  PATH_TEX = new THREE.CanvasTexture(c); PATH_TEX.anisotropy = 4;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(GR, 96), unityMat(P_GROUND)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground); groundMesh = ground;
}

/* ═════════ [T05] Unity 模型（FBX → GLB）：倍率 = Unity 匯入的 Scale Factor ═════════ */
const TREE_R = 1.7;   /* 大樹幹碰撞半徑（模型單位，調大＝擋更遠） */
const MODELS = {
  ping: { s: .8 }, blip: { s: .11 }, rowan: { s: .13 }, mouse: { s: .32 }, shop: { s: 1.5 }, cheese: { s: .5 }, frog: { s: .8 },
  tree: { s: 2.5 }, conifer: { s: 1 }, bench: { s: 1 }, stone: { s: .5 }, flower: { s: .08 }, bush: { s: 1 }, bird1: { s: .3 }, bird2: { s: .4 },
  bridge: { s: 1 }, home1: { s: 1 }, home2: { s: 1 }, mush1: { s: 1 }, mush2: { s: 1 },   // 房子、蘑菇：大小依 town_layout.json 的 props 外框高度決定
  mountain0: { s: 1 }, mountain1: { s: 1 }, mountain2: { s: 1 }   // 山：大小由 town_layout.json 的外框高度決定（見 placeMountains）
};
const TEXS = { bridge: ['bridge'], ping: ['ping_base', 'detector'], blip: ['blip'], mouse: ['mouse'], rowan: ['rowan'], frog: ['frog', 'frogrod'], flower: ['flower'], conifer: ['conifer'], tree: ['tree', 'treeleaf'], bush: ["bush"], bird1: ['bird1'], bird2: ['bird2'], shop: ['shop'], cheese: ['cheese'], home1: ['home1'], home2: ['home2'], mush1: ['mush1'], mush2: ['mush2'], mountain0: ['mountain0'], mountain1: ['mountain1'], mountain2: ['mountain2'], raw: ['ping_tone', 'ping_mask'] };   // raw＝資料圖（深淺圖、染色遮罩），不做色彩轉換
/* [S42] 村子房子的顏色變體貼圖（Unity BuildVillage 的 Variants）：tex_home1_butter.webp… 款式 home1／home2 各 5 色，紅色＝原貼圖 */
const HCOLS = ['butter', 'coral', 'mint', 'rose', 'sky'];
['home1', 'home2'].forEach(k => HCOLS.forEach(c => { TEXS[k].push(k + '_' + c); }));
const FALLBACK = { island: '#8E9A6A', lotusleaf: '#8FB878', cattail: '#9A8C6A', conifer: '#4FAE6C', flower: '#FFB5C1', mouse: '#F2DCC4', ping: '#FFB5C1' };
const P_MOUNT = SOFT({ sh: C(.62, .68, .82), thr: .5, soft: .25, str: .7, amb: .4, rim: C(1, 1, 1), rimS: .12 });   // 山（Moutain_Toon.mat 近似）
const PBY = { bridge: P_HOUSE, mountain0: P_MOUNT, mountain1: P_MOUNT, mountain2: P_MOUNT, blip: P_BLIP, bird1: P_MOUSE, bird2: P_MOUSE, ping: P_PING, rowan: P_ROWAN, mouse: P_MOUSE, frog: P_MOUSE, shop: P_HOUSE, cheese: P_HOUSE, home1: P_HOUSE, home2: P_HOUSE, mush1: P_HOUSE, mush2: P_HOUSE, bench: P_HARD, stone: P_HARD, flower: P_BLOSSOM, conifer: P_CONIFER, bush: P_BUSH2 };
['home1', 'home2'].forEach(k => HCOLS.forEach(c => { PBY[k + '_' + c] = P_HOUSE; }));
const M = {}, T = {};
const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
const tl = new THREE.TextureLoader();
/* [P73] 載入失敗自動重試：以前一個模型／貼圖下載失敗就默默略過，整個小鎮變簡約版；現在先重試 3 次（間隔 0.6／1.2 秒），還是缺才補救 */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function retry(fn, n) { let e; for (let i = 0; i < (n || 3); i++) { try { return await fn(); } catch (x) { e = x; await sleep(600 * (i + 1)); } } throw e; }
function loadTex(k) { return retry(() => new Promise((res, rej) => tl.load('./models/tex_' + k + '.webp?v=' + (QP.get('v') || ''), t => { t.flipY = false; t.colorSpace = /^ping_(tone|mask)$/.test(k) ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, e => rej(e || new Error('tex ' + k))))).catch(() => null); }
/* 【T-啟動加速】遠處、很大的起司屋（約 2.6 MB）不擋開機：小鎮先準備好，起司屋在背後載完再放進去 */
const LATE = ['cheese'];
async function loadLate() {
  try {
    for (const k of LATE) { M[k] = await retry(() => gl.loadAsync('./models/' + k + '.glb?v=' + (QP.get('v') || ''))); for (const t of TEXS[k] || []) T[t] = await loadTex(t); }
    if (M.cheese) { { const CH2 = LMK.cheese || [47.4, .47, 93.5]; placeStatic('cheese', CH2[0], CH2[1], CH2[2], 0); } try { scene.traverse(o => { const ms = o.material ? [].concat(o.material) : []; ms.forEach(m => { if (m.map) try { renderer.initTexture(m.map); } catch (e) {} }); }); } catch (e) {} updateGrass(me.x, me.z, true); }
    try { await loadLamps(); } catch (e) { console.warn('lamps', e); }
  } catch (e) { console.warn('late', e); }
}
/* [P84] 自動新種類：Unity 匯出的 props 出現沒登記過的款式（Assets/WebProps 的模型）→ 若 models/<款式>.glb 存在就自動登記；之後不用改這支程式 */
const ACT_KINDS = ['exp1', 'chick', 'rooster'];   /* [S69] Unity ActorSync 回報的角色款式 */
async function registerAutoKinds() {
  try {
    const j = await loadLayout(), ks = [...new Set((j.props || []).map(t => t[0]).concat(ACT_KINDS))].filter(k => !MODELS[k] && /^[a-z0-9_]+$/.test(k));   /* [S69] 會跑來跑去的角色款式也自動登記（有 models/<款式>.glb 才會載入） */
    await Promise.all(ks.map(async k => { try { const r = await fetch('./models/' + k + '.glb?v=' + (QP.get('v') || ''), { method: 'HEAD' }); if (!r.ok) return; MODELS[k] = { s: 1 }; TEXS[k] = [k]; PBY[k] = P_HOUSE; } catch (e) {} }));
    if (ks.length) console.log('[auto kinds]', ks.filter(k => MODELS[k]).join(','), '缺檔：', ks.filter(k => !MODELS[k]).join(',') || '無');
  } catch (e) { console.warn('auto kinds', e); }
}
/* [S408] 蘑菇跳躍動作（Unity 的 Hop／BigJump／DoubleHop）：骨架逐格矩陣存成一張小貼圖，instancing 的蘑菇各自用 aAnim 指定第幾格（不增加繪製次數、不用換模型） */
const MUSHA = { d: null };
async function loadMushAnim() {
  try {
    const r = await fetch('./models/mush_anim.json?v=1'); if (!r.ok) return; const j = await r.json(), bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), f = new Float32Array(bin(j.data).buffer); if (f.length !== j.rows * j.bones * 12) return;
    const tex = new THREE.DataTexture(f, j.bones * 3, j.rows, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    MUSHA.d = { tex, clips: j.clips, stem: j.stem, idx: bin(j.stem.idx), wgt: bin(j.stem.wgt), rigid: j.rigid };
  } catch (e) { console.warn('mush anim', e); }
}
function mushSkinAttrs(g) {   // 蕈柄＝原檔權重；蕈蓋、圓點、眼睛＝整塊跟著一根骨頭
  const A = MUSHA.d, ms = []; g.traverse(o => { if (o.isMesh) ms.push(o); });
  if (!ms.every(o => o.name === A.stem.name ? o.geometry.attributes.position.count === A.stem.count : A.rigid[o.name] !== undefined)) return false;   /* 模型換過、對不上＝不套動作，維持原樣 */
  ms.forEach(o => { const n = o.geometry.attributes.position.count; let I = A.idx, W = A.wgt;
    if (o.name !== A.stem.name) { I = new Uint8Array(n * 4); W = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { I[i * 4] = A.rigid[o.name]; W[i * 4] = 255; } }
    o.geometry.setAttribute('mskI', new THREE.BufferAttribute(I, 4)); o.geometry.setAttribute('mskW', new THREE.BufferAttribute(W, 4, true)); });
  return true;
}
function mushSkinMat(base, T) {
  const head = 'uniform sampler2D uMsk; uniform vec3 uMskT;\nattribute vec4 mskI, mskW; attribute float aAnim;\nmat4 mskBone(float b, int row){ int x = int(b) * 3; vec4 r0 = texelFetch(uMsk, ivec2(x, row), 0), r1 = texelFetch(uMsk, ivec2(x + 1, row), 0), r2 = texelFetch(uMsk, ivec2(x + 2, row), 0); return mat4(vec4(r0.x, r1.x, r2.x, 0.), vec4(r0.y, r1.y, r2.y, 0.), vec4(r0.z, r1.z, r2.z, 0.), vec4(r0.w, r1.w, r2.w, 1.)); }\nmat4 mskRow(int row){ return mskBone(mskI.x, row) * mskW.x + mskBone(mskI.y, row) * mskW.y + mskBone(mskI.z, row) * mskW.z + mskBone(mskI.w, row) * mskW.w; }\nmat4 mskAt(float a){ int i = int(floor(a)); float f = a - floor(a); mat4 m = mskRow(i); if (f > .001) m = m * (1. - f) + mskRow(i + 1) * f; return m; }';
  const hook = (sh, lit) => {
    sh.uniforms.uMsk = { value: MUSHA.d.tex }; sh.uniforms.uMskT = { value: T };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + head);
    if (lit) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (aAnim > 0.) objectNormal = normalize(mat3(mskAt(aAnim)) * objectNormal);');
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aAnim > 0.) transformed = (mskAt(aAnim) * vec4(transformed - uMskT, 1.)).xyz + uMskT;');   // 放在最前面：原本的受力晃動接在後面
  };
  const m = base.clone(), bc = base.onBeforeCompile, key = base.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => { bc.call(m, sh, r); hook(sh, true); }; m.customProgramCacheKey = () => key + '|msk';
  const dp = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dp.onBeforeCompile = sh => hook(sh, false); dp.customProgramCacheKey = () => 'mskd'; m.userData.depth = dp;   // 影子也跟著動
  return m;
}

async function loadModels() {
  const pAnim = loadMushAnim();
  await registerAutoKinds();
  const names = Object.keys(MODELS).filter(k => !LATE.includes(k)), texs = [].concat(...Object.entries(TEXS).filter(([k]) => !LATE.includes(k)).map(e => e[1])); let n = 0; const tot = names.length + texs.length;
  /* [S215] 進度條改按「下載的位元組數」前進（原本要整個模型載完才算一格，慢網路會停在 0% 很久像當掉）：模型佔 85%、貼圖佔 15%，另外再用「完成個數」當下限 */
  const EST = 17.5e6, prog = {}; let done = 0, last = -1;
  const upd = () => { let l = 0; for (const k in prog) l += prog[k]; const p = Math.max(0, Math.min(n >= tot ? 100 : 99, Math.round(Math.max(Math.min(.85, l / EST * .85) + .15 * (n - done) / Math.max(1, texs.length), n / tot) * 100))); if (p === last) return; last = p; document.getElementById('bi').style.width = p + '%'; document.getElementById('lt').textContent = 'Blip 正在布置小鎮… ' + p + '%'; parent.postMessage({ tunein: 'prog', p: Math.min(95, p) }, '*'); };
  const tick = () => { n++; upd(); };
  await Promise.all(names.map(k => retry(() => gl.loadAsync('./models/' + k + '.glb?v=' + (QP.get('v') || ''), e => { prog[k] = e.loaded || 0; upd(); })).then(g => { M[k] = g; done++; }).catch(e => { console.warn('model', k, e); }).then(tick)
    ).concat(texs.map(k => loadTex(k).then(t => { T[k] = t; }).then(tick))));
  await pAnim;
  const miss = names.filter(k => !M[k]).concat(texs.filter(k => !T[k]));
  if (miss.length) {   /* 重試後還是缺：整頁自動重新載入一次（已存好的檔案會直接用），再不行才用備用造型 */
    let tried = '0'; try { tried = sessionStorage.getItem('tunein.reload') || '0'; } catch (e) {}
    if (tried === '0') { try { sessionStorage.setItem('tunein.reload', '1'); } catch (e) {} document.getElementById('lt').textContent = '網路不太穩，正在重新連線……'; setTimeout(() => location.reload(), 600); await new Promise(() => {}); }
    else { try { sessionStorage.removeItem('tunein.reload'); } catch (e) {} console.warn('missing', miss); }
  } else { try { sessionStorage.removeItem('tunein.reload'); } catch (e) {} }
}
/* 材質換成 Unity 的 SoftToon（每種物件用各自 .mat 的數值）；缺貼圖的（FBX 沒帶）用 Unity 的貼圖補 */
function lambertize(root, texKey, tex, pcol) {
  root.traverse(o => {
    if (!o.isMesh) return; const old = o.material, hasVC = !!o.geometry.attributes.color;
    let map = old.map || null;
    if (map && map.image && map.image.width <= 2) map = null;      // FBX2glTF 的 1×1 佔位圖
    if (!map && tex && /_Mat$/.test(old.name || '')) map = tex;
    if (/^(island|lotus|cattail)/.test(texKey)) { if (tex) map = tex; else console.warn('[池塘模型] 缺貼圖 tex_' + texKey, '→ 用備用色'); }   /* [S79e] 池塘的島／荷葉／香蒲：不論材質名一律貼自己的圖；沒載到就在 Console 提醒 */
    if (/^mountain/.test(texKey) && tex) map = tex;   /* [S45] 山 0 的材質名是 Moutain.00_Mat.002（不是 _Mat 結尾），之前沒貼到圖 */
    if (texKey === 'frog') map = /Rod_Line/.test(old.name || '') ? null : /Rod_Mat/.test(old.name || '') ? T.frogrod : T.frog;   /* [S2] 青蛙：身體 Frog_Color、釣竿 Rod_Color、釣線純色 */
    if (texKey === 'tree') map = /Leaf/i.test(old.name || '') ? T.treeleaf : T.tree;     // 樹：樹幹／球狀葉簇用 Tree_Color，葉片用 Leaf_Color
    if ((texKey === 'ping' || texKey === 'blip' || texKey === 'rowan' || texKey === 'bird1' || texKey === 'bird2' || texKey === 'shop' || texKey === 'cheese') && tex) map = tex;                       // Ping 全身都用同一張貼圖（Unity 的 Player_Toon）
    const stick = texKey === 'ping' && (o.name === 'Vert007' || o.name === 'Vert003' || o.name === 'Vert006');   /* [S298] 鞋帶（Vert003 右、Vert006 左）跟天線桿一樣固定純白：右腳原本是 Ping_Pink 粉紅、左腳吃玩家色 */   /* [S12] 頭上的天線桿：固定白色，不吃玩家色 */
    const hat = texKey === 'ping' && (/Ping_Pink/.test(old.name || '') || stick);   /* Unity：貝雷帽用 Ping_Pink.mat（固定粉紅 #FF6E82，不吃玩家色、不用貼圖） */
    if (hat) map = null;
    const eye = texKey === 'ping' && (o.name === 'Cube' || o.name === 'Cube012' || o.name === 'HappyEye');   /* [S214] 眉毛(Cube012)、開心眼(HappyEye) 跟眼珠一樣：深一階的玩家色 */ if (eye) map = null;   /* [S210] 眼珠：跟著玩家色變色（深一階的玩家色），不走 Tone Shader（會被洗成跟身體一樣淺而看不見） */
    const det = texKey === 'ping' && /^Detector/.test(o.name); if (det) map = T.detector || null;   /* [S205] Ping 手上的獨立探測器（Unity Detector_Toon）：自己的貼圖，不吃玩家色 */
    const Pk = /^(island|lotus|cattail)/.test(texKey) ? P_HOUSE : null;   /* [S79e] 池塘模型用跟房子一樣的卡通明暗（原本荷葉／香蒲落到 P_BLOSSOM，島是自動登記的 P_HOUSE） */
    const P = Pk && !hat ? Pk : hat || det || eye ? P_PINGHAT :   /* [S210] 探測器自己的貼圖：不能走 Ping 的染色 Shader（會把貼圖洗成玩家色），改用不染色的 P_PINGHAT */ texKey === 'tree' ? (/Leaf/i.test(old.name || '') ? P_LEAF : P_TRUNK) : (PBY[texKey] || P_BLOSSOM);
    const base = det ? C(1, 1, 1) : eye ? (pcol || PCOL_DEF).clone().multiplyScalar(.5) : stick ? (o.name === 'Vert007' ? C(.97, .96, .94) : C(1, 1, 1)) : hat ? C(1, .431, .508) : texKey === 'ping' ? (pcol || PCOL_DEF) : P.tint ? P.tint : (map ? new THREE.Color(1, 1, 1) : (old.color && old.name !== 'Ping_Mat' ? old.color : new THREE.Color(FALLBACK[texKey] || '#DDDDDD')));
    const m = unityMat(P, { map, color: base, vertexColors: hasVC && !map, side: old.side, alphaTest: old.alphaTest || 0, transparent: old.transparent });
    if (det) { m.side = THREE.FrontSide; m.depthTest = true; m.depthWrite = true; o.renderOrder = 30; }   /* [S215] 自己要測深度：關掉測深度時正面／背面互相蓋、螢幕被粉色背板蓋住（貼圖不完整） */   /* [S214] 探測器不被身體擋住：只畫正面、不測深度也不寫深度（S213 的清深度會讓草／影子蓋到 Ping 身上） */
    if (hat || det) m.userData.fixed = true; if (eye) m.userData.eye = true;
    o.material = m; o.receiveShadow = true; if (o.isSkinnedMesh) o.frustumCulled = false;
  });
}
const PCOL_DEF = C(.949, .380, .612);
const PALU = { flower: C(.949, .380, .612), house: C(.906, .745, .973), market: C(.929, .914, .525), river: C(.576, .671, .851), lilac: C(.788, .608, .918), sun: C(.973, .706, .816) };   // PingSpawner 的玩家色
const pingColor = (hex, col) => (/^#[0-9a-f]{6}$/i.test(hex || '') ? new THREE.Color(hex) : PALU[col] || PCOL_DEF).clone();
function tintPing(g, c) { g.traverse(o => { if (o.isMesh && o.material && o.material.color && !o.material.userData.fixed) { o.material.color.copy(c); if (o.material.userData.eye) o.material.color.multiplyScalar(.5); } }); }

/* ═════════ [T06] 小鎮配置（從 Unity 場景 00_Proto 讀出來） ═════════ */
let LMK = {};   // 地標位置（Unity 匯出的 landmarks；沒有就用預設值）
async function loadLayout() { const v = '?' + (Date.now() / 6e4 | 0), [r, fx] = await Promise.all([fetch('./town_layout.json' + v), fetch('./layout_fix.json' + v).then(q => q.ok ? q.json() : null).catch(() => null)]); const j = await r.json(); LMK = j.landmarks || {}; if (fx) layoutFix(j, fx); return j; }
/* [S426] 不穿模：layout_fix.json 記著哪些樹邊的路燈／花／石頭／蘑菇要挪一點（用原座標認物件；Unity 重新匯出後沒搬過的仍會套用） */
function layoutFix(j, fx) {
  const at = (k, x, z) => (j[k] || []).findIndex(t => Math.abs(t[1] - x) < .05 && Math.abs(t[3] - z) < .05);
  (fx.move || []).forEach(([k, x, z, nx, nz]) => { const i = at(k, x, z); if (i < 0) return; const t = j[k][i]; if (k === 'props') t.h0 = [t[1], t[3]]; t[1] = nx; t[3] = nz; });
  (fx.hide || []).forEach(([k, x, z]) => { const i = at(k, x, z); if (i < 0) return; if (k === 'flowers' || k === 'props') j[k][i][2] = -50; else j[k].splice(i, 1); });
  j._fix = 1;
}

/* ═════════ [T07] 樹、花、長椅、石頭：按區塊分組的 instanced（沒看到的區塊整組不畫） ═════════ */
const colliders = [];   // 圓形 {x, z, r}（Unity 座標）
const boxes = [];       // 方形 {x0, x1, z0, z1}（Unity 座標）
/* [P102] 實體網格防穿模：樹／石頭／長椅／房子／蘑菇／花店／起司屋的真實網格都放進 SOLIDS；移動前沿行進方向用射線（膝高、腰高）檢查，碰到就不往前（會沿牆滑）。?ray=0 關閉 */
const SOLIDS = [], RAYC = new THREE.Raycaster(), RAYON = new URLSearchParams(location.search).get('ray') !== '0';
function rayBlocked(x0, z0, x1, z1, skip) {   // Unity 座標 → Three 座標（z 取負）
  const dx = x1 - x0, dz = z1 - z0, dist = Math.hypot(dx, dz); if (dist < 1e-5) return false;
  const dir = new THREE.Vector3(dx / dist, 0, -dz / dist); RAYC.far = dist + .32; RAYC.near = 0;
  const list = skip ? SOLIDS.filter(o => !skip.has(o)) : SOLIDS;
  for (const h of [.3, .8]) { RAYC.set(new THREE.Vector3(x0, h, -z0), dir); if (RAYC.intersectObjects(list, false).length) return true; }
  return false;
}
const chunks = [];      // 區塊：{mesh, cx, cz}
const CH = 50;
function instParts(parts, list, colors, cast) {   // parts: [{geometry, material, m}]；依區塊分組，沒看到的區塊整組不畫
  const groups = new Map();
  list.forEach((a, i) => { a.i = i; const k = Math.floor(a.p.x / CH) + ',' + Math.floor(a.p.z / CH); (groups.get(k) || groups.set(k, []).get(k)).push(a); });
  const d = new THREE.Object3D(), mm = new THREE.Matrix4(), col = new THREE.Color();
  groups.forEach(arr => {
    let cx = 0, cz = 0; arr.forEach(a => { cx += a.p.x; cz += a.p.z; }); cx /= arr.length; cz /= arr.length;
    parts.forEach(pt => {
      let geo = pt.geometry;
      if (pt.msk) {   // 每一區塊要有自己的 aAnim（其他頂點資料共用，不重複佔記憶體）
        geo = new THREE.BufferGeometry(); for (const n in pt.geometry.attributes) geo.setAttribute(n, pt.geometry.attributes[n]); geo.setIndex(pt.geometry.index);
        const an = new THREE.InstancedBufferAttribute(new Float32Array(arr.length), 1); an.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aAnim', an); arr.forEach(a => { a.anim = an; }); geo.computeBoundingSphere();
      }
      const im = new THREE.InstancedMesh(geo, pt.material, arr.length);
      arr.forEach((a, i) => { a.im = im; a.ii = i; a.pm = pt.m; d.position.copy(a.p); d.rotation.set(0, a.ry || 0, 0); d.scale.setScalar(a.s); d.updateMatrix(); mm.multiplyMatrices(d.matrix, pt.m); im.setMatrixAt(i, mm); if (colors) im.setColorAt(i, col.set(colors[a.i % colors.length])); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = !!cast; im.receiveShadow = true;
      if (pt.material.userData.depth) im.customDepthMaterial = pt.material.userData.depth;
      scene.add(im); chunks.push({ mesh: im, cx, cz, kind: pt.kind, name: pt.name }); if (cast) SOLIDS.push(im);
    });
  });
}
/* ═════════ [S10] 樹的細節分級（LOD）：近處用原始模型（和 Unity 一樣），遠處換成簡化版——畫面看起來一樣、顯卡少畫一半以上三角形 ═════════
   簡化版是離線做好的 models/tree_l1.glb／tree_l2.glb：葉片卡片依比例減少並放大補回面積、樹冠球用 meshopt 簡化。
   想調：換檔距離→ TLOD.d1／d2（公尺）；關掉→ 網址加 ?lod=0；除錯→ window.__TLOD */
const TLOD = { on: false, hy: 8, list: [], force: -1 };
const LODK = { tree: { files: ['tree_l1', 'tree_l2'], d: [130, 230] }, bush: { files: ['bush_l1', 'bush_l2'], d: [70, 140] }, flower: { files: ['flower_l1', 'flower_l2'], d: [55, 110] } };   // 各種東西：簡化版檔名、換檔距離（公尺）
window.__TLOD = TLOD; window.__LODK = LODK;
async function treeLods() {
  if (QP.get('lod') !== '1') return;   /* [S11b] 遠處簡化模型她看了覺得像壞掉（樹冠變方塊），預設關閉＝全部用原模型；要試才加 ?lod=1 */
  for (const kind of Object.keys(LODK)) {
    if (!M[kind]) continue;
    try {
      const K = LODK[kind], [a, b] = await Promise.all(K.files.map(k => retry(() => gl.loadAsync('./models/' + k + '.glb'))));
      const mapOf = sc => { sc.updateMatrixWorld(true); const r = {}; sc.traverse(o => { if (o.isMesh) r[o.name] = o; }); return r; };
      const base = mapOf(M[kind].scene), L1 = mapOf(a.scene), L2 = mapOf(b.scene);
      const conv = (lo, ref) => { if (!lo || !ref) return null; const g = lo.geometry.clone(); g.applyMatrix4(lo.matrixWorld); g.applyMatrix4(new THREE.Matrix4().copy(ref.matrixWorld).invert()); g.computeBoundingSphere(); return g; };
      let n = 0; chunks.forEach(ch => { if (ch.kind !== kind) return; const r = base[ch.name], g1 = conv(L1[ch.name], r), g2 = conv(L2[ch.name], r); if (g1 && g2) { ch.g = [ch.mesh.geometry, g1, g2]; ch.lv = 0; ch.d = K.d; TLOD.list.push(ch); n++; } });
      console.log('[LOD]', kind, n, '組區塊');
    } catch (e) { console.warn('LOD 載入失敗，維持原模型：' + kind, e); }
  }
  TLOD.on = TLOD.list.length > 0;
}
function treeLodFrame() {
  if (!TLOD.on) return; const cx = cam.position.x, cz = cam.position.z, hy = TLOD.hy;
  for (const ch of TLOD.list) {
    const d = Math.hypot(ch.cx - cx, ch.cz - cz); let lv = ch.lv; const d1 = ch.d[0], d2 = ch.d[1];
    if (TLOD.force >= 0) lv = TLOD.force; else {
      if (lv === 0 && d > d1 + hy) lv = 1; else if (lv === 1 && d < d1 - hy) lv = 0;
      if (lv === 1 && d > d2 + hy) lv = 2; else if (lv === 2 && d < d2 - hy) lv = 1;
    }
    if (lv !== ch.lv) { ch.lv = lv; ch.mesh.geometry = ch.g[lv]; }
  }
}
/* 花叢幾何：葉片（5 個斷面、中線折起、尖端下垂）由內往外分四圈疊成圓丘，再貼上白色五瓣花 */
function buildBushGeo() {
  let sd = 20261117; const rnd = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const parts = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  const leaf = (L, W, col0, col1) => {
    const pos = [], col = [], idx = [], T = [0, .14, .34, .55, .75, .9, 1], PW = T.map(t => Math.pow(Math.sin(Math.PI * (.03 + t * .94)), .62));
    T.forEach((t, i) => { const w = W * .5 * PW[i], droop = -.16 * L * t * t, fold = .1 * W * PW[i], c = col0.clone().lerp(col1, t);
      pos.push(-w, droop, t * L, 0, droop + fold, t * L, w, droop, t * L); const dk = c.clone().multiplyScalar(.86);
      col.push(c.r, c.g, c.b, dk.r, dk.g, dk.b, c.r, c.g, c.b); });
    for (let i = 0; i < T.length - 1; i++) { const a = i * 3, b = a + 3; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const rings = [[26, 28, 48, 1.35, 1.7], [38, 48, 66, 1.2, 1.5], [36, 64, 80, 1.0, 1.3], [12, 84, 90, .75, .95]];
  rings.forEach(([n, p0, p1, l0, l1], ri) => { for (let i = 0; i < n; i++) {
    const L = l0 + rnd() * (l1 - l0), W = L * (.7 + rnd() * .14), th = (i / n) * Math.PI * 2 + rnd() * .5, ph = (p0 + rnd() * (p1 - p0)) * Math.PI / 180;
    const sh = .9 + rnd() * .18, c0 = C(.19 * sh, .38 * sh, .27 * sh), c1 = C(.34 * sh, .58 * sh, .34 * sh);
    const g = leaf(L, W, c0, c1); e.set(-ph, th, (rnd() - .5) * .5, 'YXZ'); q.setFromEuler(e); v.set((rnd() - .5) * .18, .18 + ri * .04, (rnd() - .5) * .18);
    m4.compose(v, q, new THREE.Vector3(1, 1, 1)); g.applyMatrix4(m4); parts.push(g); } });
  const white = C(1, .99, .96), gold = C(1, .72, .22);
  for (let f = 0; f < 18; f++) {
    const th = rnd() * Math.PI * 2, ph = (14 + rnd() * 62) * Math.PI / 180, R = .9 + (1 - ph / 1.4) * .45;
    const dir = new THREE.Vector3(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph)), at = dir.clone().multiplyScalar(R + .14).add(new THREE.Vector3(0, .25, 0));
    const pos = [], col = [], idx = []; let n = 0;
    const push = (x, y, z, c) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); return n++; };
    const hub = push(0, .03, 0, gold);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), pl = .3, pw = .17;
      const c0 = push(ca * pl * .5, .012, sa * pl * .5, white), ring = [];
      for (let j = 0; j < 8; j++) { const u = Math.cos(j / 8 * Math.PI * 2) * pl * .5, w = Math.sin(j / 8 * Math.PI * 2) * pw * .5; ring.push(push(ca * (pl * .5 + u) - sa * w, .004, sa * (pl * .5 + u) + ca * w, white)); }
      for (let j = 0; j < 8; j++) idx.push(c0, ring[j], ring[(j + 1) % 8]); }
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, b = (k + 1) / 6 * Math.PI * 2, c0 = push(Math.cos(a) * .09, .03, Math.sin(a) * .09, gold), c1 = push(Math.cos(b) * .09, .03, Math.sin(b) * .09, gold); idx.push(hub, c0, c1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().lerp(new THREE.Vector3(0, 1, 0), .35).normalize()); const sp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28); q.multiply(sp);
    m4.compose(at, q, new THREE.Vector3(1, 1, 1)); g.applyMatrix4(m4); parts.push(g); }
  return mergeGeometries(parts);
}

function instSet(name, list, texKey, ground, cast) {
  const g = M[name].scene; g.updateMatrixWorld(true); lambertize(g, texKey, T[texKey]);
  const pre = new THREE.Matrix4();
  if (ground) { const b = new THREE.Box3().setFromObject(g); pre.makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); }   // 原點不在腳底的模型：置中、貼地
  const msk = name === 'mush1' && MUSHA.d && ground && mushSkinAttrs(g);
  const parts = []; g.traverse(o => { if (o.isMesh) parts.push({ geometry: o.geometry, material: o.material, name: o.name, kind: name, m: new THREE.Matrix4().multiplyMatrices(pre, o.matrixWorld) }); });
  if (/^(mush|home)/.test(name) && parts.length > 1 && parts.every(pt => pt.material.map === parts[0].material.map && pt.material.color.equals(parts[0].material.color) && !!pt.geometry.attributes.color === !!parts[0].geometry.attributes.color && pt.material.type === parts[0].material.type)) {   /* [S76] 香菇一朵有 18 個零件、房子也有十幾個＝每個零件都是一次繪製：貼圖顏色都一樣的就合併成 1 個網格（看起來一樣，繪製次數大減） */
    try {
      const f32 = geo => { const o = new THREE.BufferGeometry(); ['position', 'normal', 'uv', 'mskI', 'mskW'].forEach(n => { const at = geo.attributes[n]; if (!at) return; const ar = new Float32Array(at.count * at.itemSize); for (let i = 0; i < at.count; i++) { ar[i * at.itemSize] = at.getX(i); if (at.itemSize > 1) ar[i * at.itemSize + 1] = at.getY(i); if (at.itemSize > 2) ar[i * at.itemSize + 2] = at.getZ(i); } o.setAttribute(n, new THREE.BufferAttribute(ar, at.itemSize)); }); if (geo.index) o.setIndex(geo.index.clone()); return o; };
      const mg = mergeGeometries(parts.map(pt => { const g2 = f32(pt.geometry); g2.applyMatrix4(pt.m); return g2; }));
      if (mg) { mg.computeBoundingSphere(); const mat = parts[0].material, kd = parts[0].kind; parts.length = 0; parts.push({ geometry: mg, material: msk ? mushSkinMat(mat, new THREE.Vector3().setFromMatrixPosition(pre)) : mat, msk, name: 'mush', kind: kd, m: new THREE.Matrix4() }); }
    } catch (e) { console.warn('香菇合併失敗，維持原樣', e); }
  }
  instParts(parts, list, null, cast);
}
const modelBox = name => { const b = new THREE.Box3().setFromObject(M[name].scene), s = b.getSize(new THREE.Vector3()); return { b, s }; };
/* [S40] 會動的新模型：glb 內有動畫片段 → 每個實例各自一份（SkeletonUtils.clone）＋自己的 AnimationMixer，原地循環播放；靜態款式仍走 instSet（instancing） */
const ANIMPROPS = [];
/* [S77] 山唱歌：種下風／鐘／雲朵這類聲音在山附近（離山邊 25 公尺內），最近的 1～3 座山接力唱一句（同 Unity TownReactions.EnvEvents） */
const MSING = [];
function mountainSing(wx, wz) {
  const c = MSING.map(q => ({ q, d: Math.hypot(wx - q.x, wz - q.z) - q.r })).filter(o => o.d < 25).sort((a, b) => a.d - b.d).slice(0, 3);
  c.forEach((o, i) => setTimeout(() => { try { const q = o.q; q.sing.reset().play(); q.sing.crossFadeFrom(q.idle, .3, false); mountainFx(q); } catch (e) {} }, i * 1000));
  return c.length;
}
const MGRP = { F: null };
function mountainFx(q) {   /* [S204] 山唱歌特效重做：① 整個山群一起唱——山群裡每座山頭都有自己的光圈與繞山飛的音符，並依山在群裡的位置錯開時間，形成一道「合唱波」從山群一端掃到另一端 ② 音符每座山同時只有約 2 顆（原本單座山每拍 3～8 顆）③ 柔光一唱一和 ④ 其他玩家也種就升級：多音符、加愛心、加小星屑、山頂加星 */
  const now = performance.now() / 1000, ex = MGRP.F;
  if (ex && now < ex.end) { if (now - ex.up > 2.5) { ex.up = now; ex.lv = Math.min(6, ex.lv + 1); } ex.end = Math.max(ex.end, now + 12 + 2 * ex.lv); return; }
  const cl = MSING.filter(m => Math.hypot(m.x - q.x, m.z - q.z) < 80); if (!cl.length) cl.push(q);
  let gx = 0, gz = 0; cl.forEach(m => { gx += m.x; gz += m.z; }); gx /= cl.length; gz /= cl.length;
  let sxx = 0, szz = 0, sxz = 0; cl.forEach(m => { const dx = m.x - gx, dz = m.z - gz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; });
  const TH = .5 * Math.atan2(2 * sxz, sxx - szz), cT = Math.cos(TH), sT = Math.sin(TH);   /* 山群長軸方向：合唱波沿這條軸掃過 */
  let u0 = 1e9, u1 = -1e9; cl.forEach(m => { m.u = (m.x - gx) * cT + (m.z - gz) * sT; u0 = Math.min(u0, m.u); u1 = Math.max(u1, m.u); });
  const BT = .8, WAVE = .9, rr = Math.random, NT = ['ic13', 'ic14'] /* [S434] 她的音符圖案 */, PAS = ['#F8BBD0', '#FFF59D', '#B2EBF2', '#B9CAE8'];
  const F = MGRP.F = { lv: 1, end: now + 16, t0: now, up: now, beat: 0, ps: [], pool: [] };
  const get = (tex, col, add) => { let sp = F.pool.pop(); if (!sp) { sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: evTex(tex), transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: 0 })); sp.renderOrder = 12; scene.add(sp); } sp.material.map = evTex(tex); sp.material.color.set(col || '#ffffff'); sp.material.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending; sp.visible = true; return sp; };
  const add = (tex, o) => { if (F.ps.length > 60) return; o.sp = get(tex, o.col, o.add); F.ps.push(o); };
  const spawn = i => {
    const lv = F.lv, t = performance.now() / 1000;
    cl.forEach((m, j) => {
      const h = m.h || 12, R = Math.max(2, m.r || 3), dl = (u1 > u0 ? (m.u - u0) / (u1 - u0) : 0) * WAVE, on = lv >= 3 || (i + j) % 2 === 0, ns = Math.max(1.6, Math.min(3.4, h * .14)), dir = j % 2 ? -1 : 1;
      const base = { m, t: t + dl, a0: rr() * 6.283, dir };
      if (on) add(NT[j % 2], Object.assign({ L: 2.8, s: ns * 1.0 * (.9 + rr() * .3), rise: h * .45, bob: 1 }, base));
      if ((i + j) % 2 === 0) add('glow', Object.assign({ add: 1, col: PAS[(i + j) % 4], L: 1.8, s: h * 1.2, halo: 1 }, base));   /* 一唱一和：隔座山輪流浮起柔光 */
      if (lv >= 2 && (i + j) % 3 === 0) add('heart', Object.assign({ L: 2.6, s: ns * .55, col: '#FF9E9C', rise: h * .5, bob: 1 }, base));
      if (lv >= 3) add('ic00', Object.assign({ L: 1.5, s: ns * .35, col: PAS[(j + i) % 4], tw: 1, rise: h * .3 }, base));
      if (lv >= 4 && (i + j) % 2 === 0) add('ic00', Object.assign({ L: 1.6, s: h * .12, col: '#FFF59D', top: 1 }, base));
    });
  };
  (function tick() {
    const t = performance.now() / 1000;
    while (t < F.end && t >= F.t0 + F.beat * BT) spawn(F.beat++);
    for (let i = F.ps.length - 1; i >= 0; i--) {
      const p = F.ps[i], k = (t - p.t) / p.L, sp = p.sp, m = p.m, h = m.h || 12;
      if (k >= 1) { sp.visible = false; sp.material.opacity = 0; F.pool.push(sp); F.ps.splice(i, 1); continue; }
      if (k < 0) { sp.material.opacity = 0; continue; }
      const sn = Math.sin(k * Math.PI);
      if (p.halo) { sp.position.set(m.x, h * .68, -m.z); sp.scale.setScalar(p.s * (.5 + k * .6)); sp.material.opacity = sn * .17; continue; }
      if (p.top) { sp.position.set(m.x, h * 1.1, -m.z); sp.scale.setScalar(p.s * (.4 + sn * .9)); sp.material.opacity = sn * .6; sp.material.rotation = k * 3; continue; }
      const a = p.a0 + p.dir * 1.1 * k * 3, rad = Math.max(2, m.r || 3) * 1.15 + 1.5;
      sp.position.set(m.x + Math.cos(a) * rad, h * .22 + p.rise * k + (p.bob ? Math.sin(t * 5 + p.a0 * 2) * .5 : 0), -(m.z + Math.sin(a) * rad));
      sp.scale.setScalar(p.s * (p.tw ? .5 + .5 * Math.abs(Math.sin(t * 10 + p.a0 * 3)) : 1) * (.55 + .45 * sn)); sp.material.opacity = Math.min(.85, sn * 1.6); sp.material.rotation = p.tw ? t * 2 : Math.sin(k * 5 + p.a0) * .3;
    }
    try { if (q.sing && !q.sing.isRunning() && t < F.end - 1) { q.sing.reset().play(); q.sing.crossFadeFrom(q.idle, .3, false); } } catch (e) {}
    if (t < F.end || F.ps.length) requestAnimationFrame(tick); else { F.pool.forEach(sp => { scene.remove(sp); sp.material.dispose(); }); MGRP.F = null; }
  })();
}
function placeAnimProp(k, rows, gh) {
  const base = M[k].scene, bb = modelBox(k).b, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, by = bb.min.y;
  if (ACT_KINDS.includes(k)) actPrep(k); else lambertize(base, k, T[k]);   /* [S76] 雞類走同一套材質整理 */
  const clips = (M[k].animations || []).filter(a => a.duration > .05), clip = clips.find(a => /idle|loop/i.test(a.name)) || clips.slice().sort((x, y) => y.duration - x.duration)[0];
  rows.forEach(t => {
    const root = SkeletonUtils.clone(base), g = new THREE.Group();
    root.position.set(-cx, -by, -cz); g.add(root);
    g.position.copy(U(t[1], t[2], t[3])); g.rotation.y = Math.PI - t[4] * Math.PI / 180; g.scale.setScalar(t[5] / gh);
    root.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
    scene.add(g);
    if (clip) { const mixer = new THREE.AnimationMixer(root), act = mixer.clipAction(clip); act.play(); act.time = Math.random() * clip.duration; ANIMPROPS.push({ mixer, g }); }
  });
}

/* [S78] 池塘裝飾（荷葉、香蒲）：同 Unity PondDecorMotion——荷葉上下漂＋微傾＋轉向漂移，香蒲左右搖；每個實例獨立，70 公尺外不更新 */
const PONDMOT = [];
function placePondProp(k, rows, gh) {
  const base = M[k].scene, bb = modelBox(k).b, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, by = bb.min.y, leaf = /lotus|leaf/i.test(k);
  lambertize(base, k, T[k]);
  /* [S78b] 水面材質有 polygonOffset -3（把水往鏡頭拉），荷葉只高出水面 7 公分，斜看時會被水蓋住只剩一圈邊 → 荷葉的深度偏移比水面更強（-8），永遠畫在水面前面 */
  if (leaf) base.traverse(m => { if (m.isMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach(mt => { mt.polygonOffset = true; mt.polygonOffsetFactor = -8; mt.polygonOffsetUnits = -8; mt.needsUpdate = true; }); });
  rows.forEach(t => {
    const root = base.clone(true), g = new THREE.Group();
    root.position.set(-cx, -by, -cz); g.add(root);
    g.position.copy(U(t[1], t[2], t[3])); g.rotation.y = Math.PI - t[4] * Math.PI / 180; g.scale.setScalar(t[5] / gh);
    root.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } });
    scene.add(g);
    PONDMOT.push({ g, leaf, y0: g.position.y, ry0: g.rotation.y, ph: Math.random() * 6.283, tm: (leaf ? 2 + Math.random() * 1.5 : 3) * Math.PI / 180 });
  });
}
function pondMotionFrame(tt) {
  for (let i = 0; i < PONDMOT.length; i++) {
    const a = PONDMOT[i], g = a.g; if (g.position.distanceToSquared(cam.position) > 6400) continue;
    if (a.leaf) { g.position.y = a.y0 + Math.sin(tt * 1.1 + a.ph) * .018; g.rotation.x = Math.sin(tt * .9 + a.ph * 1.3) * a.tm; g.rotation.z = Math.sin(tt * .7 + a.ph * .7) * a.tm; g.rotation.y = a.ry0 + Math.sin(tt * .25 + a.ph) * 6 * Math.PI / 180; }
    else { g.rotation.x = Math.sin(tt * 1.2 + a.ph) * a.tm; g.rotation.z = Math.sin(tt * .8 + a.ph * 1.7) * a.tm; }
  }
}
function animPropsFrame(dt) { for (let i = 0; i < ANIMPROPS.length; i++) { const a = ANIMPROPS[i]; if (a.g.position.distanceToSquared(cam.position) < (a.d2 || 4900)) a.mixer.update(dt); } }   /* 70 公尺外不更新動畫 */
/* [S77b] 花店（295 個零件）、起司屋（202 個零件）共用同一張貼圖＝可以合成一個網格：每幀少約 500 次繪製呼叫（陰影那一輪也一樣）。
   原本的零件只是設成看不見，碰撞射線（SOLIDS）和碰撞框都還是用它們，所以走路碰撞不變。合併失敗就維持原樣。?merge=0 關閉 */
function toF32(attr) { if (attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute) return attr.clone(); const n = attr.count, k = attr.itemSize, a = new Float32Array(n * k); for (let i = 0; i < n; i++) { a[i * k] = attr.getX(i); if (k > 1) a[i * k + 1] = attr.getY(i); if (k > 2) a[i * k + 2] = attr.getZ(i); if (k > 3) a[i * k + 3] = attr.getW(i); } return new THREE.BufferAttribute(a, k); }
function mergeStatic(o) {
  if (new URLSearchParams(location.search).get('merge') === '0') return;
  try {
    o.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(o.matrixWorld).invert(), ms = [];
    o.traverse(m => { if (m.isMesh && !m.isSkinnedMesh && !m.isInstancedMesh && m.geometry && m.visible && !Array.isArray(m.material)) ms.push(m); });
    if (ms.length < 8) return;
    const m0 = ms[0].material;
    if (!ms.every(m => m.material.map === m0.map && m.material.type === m0.type && m.material.side === m0.side && m.material.transparent === m0.transparent && m.material.alphaTest === m0.alphaTest && !!m.material.vertexColors === !!m0.vertexColors && m.material.color.getHex() === m0.color.getHex()) || !ms.every(m => m.geometry.index)) { console.warn('mergeStatic: 材質不一致，略過', o.name); return; }
    const names = ['position', 'normal', 'uv'].concat(ms.every(m => m.geometry.attributes.color && m.geometry.attributes.color.itemSize === ms[0].geometry.attributes.color.itemSize) ? ['color'] : []);
    if (!ms.every(m => names.every(n => m.geometry.attributes[n]))) { console.warn('mergeStatic: 屬性不一致，略過', o.name); return; }
    const parts = ms.map(m => { const g = new THREE.BufferGeometry(); names.forEach(n => g.setAttribute(n, toF32(m.geometry.attributes[n]))); g.setIndex(m.geometry.index.clone()); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)); return g; });
    const mg = mergeGeometries(parts, false); if (!mg) { console.warn('mergeStatic: 合併失敗', o.name); return; }
    parts.forEach(g => g.dispose());
    const mesh = new THREE.Mesh(mg, m0); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'merged_' + (o.name || 'static'); mesh.userData.merged = ms.length;
    o.add(mesh); ms.forEach(m => { m.visible = false; });   // 原零件留著給碰撞射線用（Raycaster 不看 visible）
  } catch (e) { console.warn('mergeStatic 失敗', e); }
}
function placeStatic(name, ux, uy, uz, yaw3) { const b = placeStatic0(name, ux, uy, uz, yaw3); if (name === 'shop' || name === 'cheese') mergeStatic(M[name].scene); return b; }
function placeStatic0(name, ux, uy, uz, yaw3) {
  const o = M[name].scene; lambertize(o, name, T[name]); o.scale.setScalar(MODELS[name].s); o.rotation.y = yaw3; o.position.copy(U(ux, uy, uz)); o.traverse(m => { if (m.isMesh) { m.receiveShadow = true; m.castShadow = true; } }); scene.add(o); o.updateMatrixWorld(true);
  if (name === 'shop' || name === 'cheese') { const tb2 = new THREE.Box3(), sz2 = new THREE.Vector3(); o.updateMatrixWorld(true); o.traverse(m => { if (!m.isMesh || !m.geometry) return; m.geometry.computeBoundingBox(); tb2.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); tb2.getSize(sz2);
    if (tb2.min.y > 1.2 || tb2.max.y < .3 || tb2.max.y - tb2.min.y < .2 || (tb2.max.y < .45 && sz2.x * sz2.z > 4) || (sz2.x > 20 && sz2.z > 20) || sz2.x * sz2.z < .06) return; SOLIDS.push(m);   /* [S258] 矮的箱子、花盆也要擋（原本高度 .7 以下全不收）；薄片（地板、地毯）和大片低平面仍不收 */ }); }   // 與花店碰撞框同樣的篩選：只收站在地上的實體，地板／高處裝飾不收
  const b = new THREE.Box3().setFromObject(o);
  if (name === 'shop') {   // 花店：整棟外框太大（把店裡面也擋掉了）→ 只擋「站在地上的實體」：牆、櫃檯、箱子；高處的架子、地板、小裝飾不擋
    const tb = new THREE.Box3(), sz = new THREE.Vector3(); let n = 0;
    o.traverse(m => { if (!m.isMesh || !m.geometry) return; m.geometry.computeBoundingBox(); tb.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); tb.getSize(sz);
      if (tb.min.y > 1.2 || tb.max.y < .3 || tb.max.y - tb.min.y < .2 || (tb.max.y < .45 && sz.x * sz.z > 4) || (sz.x > 20 && sz.z > 20) || sz.x * sz.z < .06) return;   // 太高／太矮（地板）／整片大地板／太小
      boxes.push({ x0: tb.min.x - .1, x1: tb.max.x + .1, z0: -tb.max.z - .1, z1: -tb.min.z + .1 }); n++; });
    if (n) return b;
  }
  if (name === 'bridge') return b;   /* [S125] 橋：整座外框不當牆（原本把橋面整個擋住、走不上去）；兩側欄杆另有碰撞框，橋面高度由 groundY 負責 */
  boxes.push({ x0: b.min.x, x1: b.max.x, z0: -b.max.z, z1: -b.min.z });   // Three z → Unity z
  return b;
}
/* 山：Unity 的 MountainZone（[款式,x,y,z,轉向,縮放,外框中心x,z,外框底y,外框高,外框半徑]）→ 依外框高度等比縮放、貼地、加圓形碰撞 */
function placeMountains(list) {
  const proto = [];
  for (let i = 0; i < 3; i++) {
    const k = 'mountain' + i; if (!M[k]) { proto.push(null); continue; }
    const t = T[k];   /* [S45] 新山 glb（12/2 重轉）的 UV 已是 glTF 方向（v 向下）：貼圖不翻（舊檔才要 flipY）；不翻 → 不用 needsUpdate */
    const sc = M[k].scene; sc.updateMatrixWorld(true); lambertize(sc, k, t);
    proto.push({ sc, b: new THREE.Box3().setFromObject(sc) });
  }
  list.forEach(m => {
    const pr = proto[m[0]]; if (!pr) return;
    const s = m[9] / (pr.b.max.y - pr.b.min.y), o = pr.sc.clone(true);
    o.scale.setScalar(s); o.rotation.y = -m[4] * Math.PI / 180 + Math.PI; /* 山臉在模型 +Z，z 翻轉後多轉 180° */ o.position.copy(U(m[1], m[8] - s * pr.b.min.y, m[3]));
    o.traverse(x => { if (x.isMesh) { x.receiveShadow = true; x.castShadow = true; } }); scene.add(o);
    { const an = (M['mountain' + m[0]].animations || []).filter(a => a.duration > .05), cl = an.find(a => /idle/i.test(a.name)) || an[0];   /* [S42] 山有動畫（Idle）：原地循環；山離得遠，距離放寬到 170 公尺 */
      if (cl) { const mx = new THREE.AnimationMixer(o), ac = mx.clipAction(cl); ac.play(); ac.time = Math.random() * cl.duration; ANIMPROPS.push({ mixer: mx, g: o, d2: 170 * 170 });
        const sc = an.find(a => /sing/i.test(a.name)); if (sc) { const sa = mx.clipAction(sc); sa.setLoop(THREE.LoopRepeat, 2); sa.clampWhenFinished = false; MSING.push({ mx, idle: ac, sing: sa, x: m[6], z: m[7], r: m[10], h: m[9], y0: m[8], fx: Math.sin(-m[4] * Math.PI / 180 + Math.PI), fz: -Math.cos(-m[4] * Math.PI / 180 + Math.PI) });   /* [S137] fx,fz＝山臉朝向（Unity 座標），事件鏡頭從臉的正前方拍 */ mx.addEventListener('finished', ev => { if (ev.action === sa) { ac.reset().play(); ac.crossFadeFrom(sa, .4, false); } }); } } }
    colliders.push({ x: m[6], z: m[7], r: m[10] });
  });
}
function procHouse(x, z, body, roof, w, d, h) {
  const g = new THREE.Group(); g.position.copy(U(x, 0, z));
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), unityMat(P_HOUSE, { color: new THREE.Color(body) })); b.position.y = h / 2; g.add(b);
  const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * .78, h * .6, 4), unityMat(P_HOUSE, { color: new THREE.Color(roof) })); r.position.y = h + h * .3; r.rotation.y = Math.PI / 4; g.add(r);
  scene.add(g); colliders.push({ x, z, r: Math.max(w, d) * .6 });
}
/* 【碰撞】把「模型的外框」換成沿長邊排列的圓形碰撞框（長椅等長條形物件用）；ux,uz＝Unity 座標，ry＝模型旋轉（Three 的 rotation.y），s＝縮放，box＝模型未縮放的外框 */
function addBoxAsCircles(ux, uz, ry, s, box) {
  const sx = (box.max.x - box.min.x) * s, sz = (box.max.z - box.min.z) * s, cx = (box.max.x + box.min.x) / 2 * s, cz = (box.max.z + box.min.z) / 2 * s;
  const along = sx >= sz ? 'x' : 'z', L = Math.max(sx, sz), W = Math.min(sx, sz), r = Math.max(.25, W / 2), n = Math.max(1, Math.ceil((L - 2 * r) / (r * 1.2)) + 1);
  const co = Math.cos(ry), si = Math.sin(ry);
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : -((L - 2 * r) / 2) + (L - 2 * r) * i / (n - 1), lx = cx + (along === 'x' ? k : 0), lz = cz + (along === 'z' ? k : 0);
    const wx = lx * co + lz * si, wz = -lx * si + lz * co;   // 模型座標 → 世界（Three）
    colliders.push({ x: ux + wx, z: uz - wz, r });             // Three z → Unity z
  }
}
/* ═════════ [T07b] 河、池塘、橋（資料來自 Unity 匯出的 town_layout.json 的 water；沒有就不畫、不擋） ═════════ */
var groundMesh = null;   // [T02] 地面網格，buildWater 會在河、池塘位置挖洞
const WATER = { on: false, river: [], ponds: [], zones: [] };
function waterDist(x, z) {   // 離水域邊緣的距離（水裡是負的）；演算法和 Unity RiverPath.DistanceToEdge 相同
  let best = 9999;
  for (const p of WATER.ponds) { const dx = x - p.x, dz = z - p.z; let a = Math.atan2(dz, dx); if (a < 0) a += Math.PI * 2; const f = a / (Math.PI * 2) * 64, k = Math.floor(f) % 64, tt = f - Math.floor(f), r = p.r[k] + (p.r[(k + 1) % 64] - p.r[k]) * tt; best = Math.min(best, Math.hypot(dx, dz) - r); }
  const R = WATER.river;
  for (let i = 0; i < R.length - 1; i++) {
    const ax = R[i][0], az = R[i][1], bx = R[i + 1][0], bz = R[i + 1][1], abx = bx - ax, abz = bz - az, l2 = abx * abx + abz * abz;
    const tt = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + abx * tt), z - (az + abz * tt)) - (R[i][2] + (R[i + 1][2] - R[i][2]) * tt));
  }
  return best;
}
function onBridge(x, z) {
  for (const b of WATER.zones) { const dx = x - b.x, dz = z - b.z, s = Math.sin(b.ry), c = Math.cos(b.ry), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) <= b.hx && Math.abs(lz) <= b.hz) return true; }
  return false;
}
function groundY(x, z) {   /* 橋板／坡／碼頭上的腳底高度（其他地方 0） */
  let y = 0; if (!WATER.hz) return 0;
  for (const b of WATER.hz) { const dx = x - b.x, dz = z - b.z, sn = Math.sin(b.ry), c = Math.cos(b.ry), lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (Math.abs(lx) <= b.hx && Math.abs(lz) <= b.hz) { const h = b.slope ? b.top * (1 - (-b.slope * lz + b.hz) / (2 * b.hz)) : b.top; if (h > y) y = h; } }
  return y;
}
/* [P130] 河裡的魚：3 隻橘色小魚沿著河游，偶爾跳出水面（Unity 的 FishSwim 在網頁版的對應） */
/* ═════════ [S6/S7] 魚：游動、半透明（水下）、跳出水面、白色水花——改魚改這一區（FSH＝跳躍參數）═════════ */
const FISH = { list: [], on: false };
async function fishModel(k) {   // Unity 的魚（Assets/Fish → models/fishN.glb + tex_fishN.webp），載不到就用程式畫的備用小魚
  try {
    const g = await retry(() => gl.loadAsync('./models/' + k + '.glb?v=' + (QP.get('v') || ''))), tex = await loadTex(k); if (!g || !g.scene) return null;
    return { g, tex };
  } catch (e) { return null; }
}
async function fishInit() {
  if (FISH.on || !WATER.on || WATER.river.length < 4) return; FISH.on = true; { const Rv = WATER.river; FISH.flow = Rv[Rv.length - 1][1] >= Rv[0][1] ? 1 : -1; }   /* 水紋往 +z 流：魚順流游（以河頭尾的 z 判斷方向） */ const WYF = -.85;
  const MD = [await fishModel('fish1'), await fishModel('fish2')];
  const body = new THREE.SphereGeometry(.5, 14, 10), tail = new THREE.ConeGeometry(.3, .55, 8), mo = new THREE.MeshBasicMaterial({ color: '#F6A04D' }), mw = new THREE.MeshBasicMaterial({ color: '#FFF1D6' });
  for (let k = 0; k < 5; k++) {
    const g = new THREE.Group(); let mixer = null, swim = null, jump = null; const md = MD[k % 2] || MD[0];
    if (md) {
      const root = SkeletonUtils.clone(md.g.scene), inner = new THREE.Group();
      root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; const old = o.material; o.material = unityMat(P_FISH, { map: md.tex || null, color: md.tex ? new THREE.Color(1, 1, 1) : new THREE.Color('#F6A04D'), transparent: k === 4, opacity: k === 4 ? .6 : 1, depthWrite: true });   /* [S314] 游的魚改成不透明（原本半透明＋十幾塊網格互相排序＝一閃一閃）；水下的感覺改用藍綠色調；只有事件魚（k=4）還是透明淡入。 [S272] 魚由十幾塊半透明網格組成：depthWrite:false 時每幀排序一變、前後遮擋就換 → 一閃一閃；改寫入深度，前後固定 */ o.renderOrder = 3; o.receiveShadow = false; (g.userData.mats = g.userData.mats || []).push(o.material); } });   /* [S7] 水下半透明（游的時候整隻在水面下，跳出水面才不透明） */   /* [S4] 和 Unity 一樣用卡通光照（原本無光照的平塗色會偏灰） */
      inner.add(root); g.add(inner); inner.updateMatrixWorld(true);
      let mouth = null, tl2 = null; root.traverse(o => { if (/^(Mouth\.?C|Lip\.?Up)$/.test(o.name)) mouth = o; else if (/^Bone\.?001$/.test(o.name)) tl2 = o; });   /* [S10] glb 會把名字裡的「.」拿掉（MouthC／LipUp／Bone001），原本對不上，藍魚（Fish02）頭尾就判反了 */
      const bb = new THREE.Box3().setFromObject(root), sz = bb.getSize(new THREE.Vector3()), len = Math.max(sz.x, sz.y, sz.z) || 1;
      if (mouth && tl2) { const d = mouth.getWorldPosition(new THREE.Vector3()).sub(tl2.getWorldPosition(new THREE.Vector3())); d.y = 0; if (d.lengthSq() > 1e-8) inner.rotation.y = -Math.atan2(d.x, d.z); }
      else if (tl2) { const d = bb.getCenter(new THREE.Vector3()).sub(tl2.getWorldPosition(new THREE.Vector3())); d.y = 0; inner.rotation.y = d.lengthSq() > 1e-8 ? -Math.atan2(d.x, d.z) : 0; }   /* 沒有嘴巴骨頭（Fish02）：頭＝遠離尾巴骨頭的那端 */
      else inner.rotation.y = sz.x > sz.z ? -Math.PI / 2 : 0;
      inner.scale.setScalar(1.9 / len); g.userData.top = Math.max(.3, bb.max.y * 1.9 / len);   /* [S394] 魚的高度（原點到背頂），沉水用 */
      mixer = new THREE.AnimationMixer(root); md.g.animations.forEach(a => { if (/jump/i.test(a.name)) { jump = mixer.clipAction(a); jump.setLoop(THREE.LoopOnce, 1); jump.clampWhenFinished = true; } else if (/swim/i.test(a.name)) swim = mixer.clipAction(a); });
      if (swim) swim.play();
    } else {
      const b = new THREE.Mesh(body, mo); b.scale.set(.42, .3, 1); const tl = new THREE.Mesh(tail, mo); tl.rotation.x = -Math.PI / 2; tl.position.z = -.62; const bl = new THREE.Mesh(body, mw); bl.scale.set(.3, .12, .8); bl.position.y = -.1;
      g.add(b, tl, bl); g.scale.setScalar(1.6);
    }
    g.frustumCulled = false; scene.add(g);
    const sh = new THREE.Mesh(FISH.disc || (FISH.disc = new THREE.CircleGeometry(.5, 20)), new THREE.MeshBasicMaterial({ color: '#0D4066', transparent: true, opacity: .4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); sh.rotation.x = -Math.PI / 2; sh.scale.set(.9, 1.7, 1); sh.renderOrder = 2; scene.add(sh);   /* [P131] 同 Unity FishFX：水面上的暗藍柔影 */
    const rg = new THREE.Mesh(FISH.ring || (FISH.ring = new THREE.RingGeometry(.42, .5, 32)), new THREE.MeshBasicMaterial({ color: '#F2FFFF', transparent: true, opacity: 0, depthWrite: false })); rg.rotation.x = -Math.PI / 2; rg.visible = false; rg.renderOrder = 3; scene.add(rg);   /* 出水／入水水圈 */
    /* [S13c] 水面上的白色細線（對照參考圖：人站在水裡，水面貼著身體有一圈白線，往後拖兩條 V 字水痕）：貼水面的橢圓細環＋尾後兩條斜線，跟著魚走 */
    const wl = new THREE.Group(), wm = new THREE.MeshBasicMaterial({ color: '#F6FFFF', transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    { const er = new THREE.Mesh(FISH.eRing || (FISH.eRing = new THREE.RingGeometry(.47, .5, 40)), wm); er.rotation.x = -Math.PI / 2; er.scale.set(.82, 1.75, 1); er.renderOrder = 3; wl.add(er);
      const wg = FISH.wake || (FISH.wake = new THREE.PlaneGeometry(.05, 2.4));
      [-1, 1].forEach(sg => { const wk = new THREE.Mesh(wg, wm); wk.rotation.x = -Math.PI / 2; wk.position.set(sg * .62, 0, -1.9); wk.rotation.z = sg * .3; wk.renderOrder = 3; wl.add(wk); }); }
    wl.visible = false; scene.add(wl); wl.userData.m = wm;
    { const dr = k % 2 ? -FISH.flow : FISH.flow; FISH.list.push({ sh, rg, wl, rt: -1, g, mixer, swim, jump, jl: jump ? jump.getClip().duration : 0, i: 3 + (k + Math.random() * .8) / 4 * (WATER.river.length - 7), dir: dr, off: dr * (.3 + Math.random() * .25), sp: .5 + Math.random() * .5, nj: k === 4 ? 1e9 : 2 + k * 2.5 + Math.random() * 5, jc: -1, cue: k === 4, cuing: false, wy: WYF, ph: Math.random() * 6 }); }   /* [S6] 一順流一逆流，走不同側 */
  }
}
/* [S5] 魚跳出水／落水的白色水花（同 Unity FishFX：水珠往上噴＋重力落下＋水圈）。一個 Points 共用，最多 240 顆水珠，不產生新物件 */
const SPL = { n: 240, i: 0, pos: null, vel: null, life: null, pts: null };
function splashInit() {
  if (SPL.pts) return; SPL.pos = new Float32Array(SPL.n * 3); SPL.vel = new Float32Array(SPL.n * 3); SPL.life = new Float32Array(SPL.n); for (let k = 0; k < SPL.n; k++) SPL.pos[k * 3 + 1] = -999;
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.55, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(SPL.pos, 3));
  const m = new THREE.PointsMaterial({ color: '#F4FFFF', size: .36, sizeAttenuation: true, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false });
  SPL.pts = new THREE.Points(geo, m); SPL.pts.frustumCulled = false; SPL.pts.renderOrder = 4; scene.add(SPL.pts);
}
function splashBurst(x, y, z, big) {
  splashInit(); const N = big ? 20 : 14;
  for (let k = 0; k < N; k++) { const j = SPL.i = (SPL.i + 1) % SPL.n, a = Math.random() * 6.2832, sp = .5 + Math.random() * 1.3, up = 1.4 + Math.random() * 2.4;
    SPL.pos[j * 3] = x + Math.cos(a) * .15; SPL.pos[j * 3 + 1] = y + .05; SPL.pos[j * 3 + 2] = z + Math.sin(a) * .15; SPL.vel[j * 3] = Math.cos(a) * sp; SPL.vel[j * 3 + 1] = up; SPL.vel[j * 3 + 2] = Math.sin(a) * sp; SPL.life[j] = 1; }
}
window.__splash = (x, y, z, b) => splashBurst(x, y, z, b);   /* 除錯用 */
function splashFrame(dt, wy) {
  if (!SPL.pts) return; const P = SPL.pos, V = SPL.vel, L = SPL.life; let any = false;
  for (let k = 0; k < SPL.n; k++) { if (L[k] <= 0) continue; any = true; V[k * 3 + 1] -= 9.8 * 1.3 * dt; P[k * 3] += V[k * 3] * dt; P[k * 3 + 1] += V[k * 3 + 1] * dt; P[k * 3 + 2] += V[k * 3 + 2] * dt; L[k] -= dt * .9; if (L[k] <= 0 || P[k * 3 + 1] < wy) { L[k] = 0; P[k * 3 + 1] = -999; } }
  if (any || SPL.dirty) { SPL.pts.geometry.attributes.position.needsUpdate = true; SPL.dirty = any; }
}
function jumpingNow(f) { return f.jc >= 0; }
/* [S6] 魚的行為對照 Unity FishSwim／FishFX：水裡游（半身在水面下，被不透明水面自然遮住）→ 隔 6–14 秒跳一次（Fish_Jump 動畫約 2.7 秒，第 8～48 格往前 4 m，第 11 格出水、第 46 格入水各噴一次水花）；
   四隻魚一順流一逆流（交錯），到河端會緩緩轉身，不瞬移 */
const FSH = { sub: -.36, arc: 2.2, EX: 11 / 24, EN: 46 / 24, MS: 8 / 24, ME: 48 / 24, JD: 4 };
window.__FSH = FSH; window.__FISH = FISH;
/* ═════════ [S14] 魚跳＝聲音的提示：①水邊還沒收的聲音點附近，一隻「提示魚」每 6～10 秒跳出水面（噗通＋音階，不用抓時機，收集還是照常靠近按收）
   ②收到聲音時，提示魚在附近的河面跳一下慶祝；③收到的聲音越多，所有魚跳得越頻繁；④下雨時河面有雨滴漣漪，水邊的聲音點旁漣漪特別多 ═════════ */
function fishSnd(px, pz, k) {
  if (typeof me === 'undefined' || !me) return; const d = Math.hypot(px - me.x, pz - me.z), g = Math.max(0, 1 - d / 32); if (g < .05) return;
  FISH.nt = ((FISH.nt || 0) + 1 + (Math.random() * 2 | 0)) % 5; post({ tunein: 'snd', ev: 'splash', n: FISH.nt, g: +(g * g * (k || 1)).toFixed(2) });
}
/* [S153] 魚跳不穿橋：跳的那段河面（含前後各 1.5 m）如果碰到橋板／坡／碼頭的範圍，就不跳（橋面高度比水面高，魚會從橋板中間穿出來） */
function fishJumpBlocked(f, ii0, dir) {
  const R = WATER.river, n = R.length; if (!WATER.hz || !WATER.hz.length || !R || n < 3) return false;
  const i = ii0 == null ? f.i : ii0, d = dir == null ? f.dir : dir, sg = Math.max(0, Math.min(n - 2, Math.floor(i))), sl = Math.hypot(R[sg + 1][0] - R[sg][0], R[sg + 1][1] - R[sg][1]) || 4;
  for (let k = 0; k <= 12; k++) {
    const ii = Math.max(0, Math.min(n - 1.001, i + d * ((k / 12) * (FSH.JD + 3) - 1.5) / sl)), a = Math.floor(ii), u = ii - a, A = R[a], B = R[a + 1];
    let tx = B[0] - A[0], tz = B[1] - A[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const x = A[0] + (B[0] - A[0]) * u, z = A[1] + (B[1] - A[1]) * u, hw = Math.max(.5, A[2] + (B[2] - A[2]) * u);
    for (const wv of [-.3, 0, .3]) { const w = (f.off || 0) + wv, px = x - tz * hw * .5 * w, pz = z + tx * hw * .5 * w;
      for (const b of WATER.hz) { const dx = px - b.x, dz = pz - b.z, sn = Math.sin(b.ry), c = Math.cos(b.ry), lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (Math.abs(lx) <= b.hx + 1.3 && Math.abs(lz) <= b.hz + 1.3) return true; } }
  }
  return false;
}
function cueFireAt(x, z, maxD) {
  try { if (PONDF.on && PONDF.list.length) { const pd = PONDF.list[0].pd; let an = Math.atan2(z - pd.z, x - pd.x); if (an < 0) an += Math.PI * 2; const i0 = Math.floor(an / (Math.PI * 2) * 64) % 64, pe = Math.hypot(x - pd.x, z - pd.z) - pd.r[i0]; if (pe < 10 && pondFishCue(x, z)) return true; } } catch (e) {}   /* [S267] 水聲在池塘邊收到／出現：池塘裡的魚也要跳（原本只有河裡的提示魚會跳，Unity 的池塘魚會跳、網頁沒反應） */
  const f = FISH.list.find(q => q.cue); if (!f || f.cuing || !WATER.on) return false; const R = WATER.river; let bd = 1e9, bi = 0, bu = 0, bl = 4, tx = 0, tz = 1, cx0 = 0, cz0 = 0;
  for (let i = 0; i < R.length - 1; i++) { const ax = R[i][0], az = R[i][1], abx = R[i + 1][0] - ax, abz = R[i + 1][1] - az, l2 = abx * abx + abz * abz || 1, u = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / l2)), cx = ax + abx * u, cz = az + abz * u, d = Math.hypot(x - cx, z - cz);
    if (d < bd) { bd = d; bi = i; bu = u; bl = Math.sqrt(l2); tx = abx / bl; tz = abz / bl; cx0 = cx; cz0 = cz; } }
  const hw = Math.max(.5, R[bi][2] + (R[bi + 1][2] - R[bi][2]) * bu); if (bd - hw > (maxD || 28)) return false;   /* [S198] 離「河岸」幾公尺內（原本從河中線算） */
  const L = (x - cx0) * (-tz) + (z - cz0) * tx;   /* 目標點相對河中線的橫向位置，換算成魚的 off（魚橫向 = hw*.5*w） */
  f.off = Math.max(-1.3, Math.min(1.3, L / (hw * .5))); { const Lc = Math.max(-hw * .6, Math.min(hw * .6, L)); FISH.jx = cx0 + (-tz) * Lc; FISH.jz = cz0 + tx * Lc; FISH.jt = performance.now(); FISH.jtx = tx; FISH.jtz = tz; FISH.pj = null; }   /* [S190] 記下魚要跳的位置：事件鏡頭以這裡為中心（魚的模型這一幀還在舊位置，不能直接拿來用） */ f.i = Math.max(1.5, Math.min(R.length - 2.6, bi + bu - (FSH.JD / 2) / bl)); f.dir = 1; f.yaw = undefined;
  { const i00 = f.i; let okj = !fishJumpBlocked(f); for (const sh of [-1, 1, -2, 2, -3, 3, -4, 4, -6, 6]) { if (okj) break; const ni = Math.max(1.5, Math.min(R.length - 2.6, i00 + sh * 1.2 / bl)); if (!fishJumpBlocked(f, ni, f.dir)) { f.i = ni; okj = true; } } if (!okj) { f.i = i00; return false; } }   /* [S153] 目標在橋旁：把起跳點挪開，挪不開就不跳 */
  f.jc = 0; f.ex = false; f.en = false; f.rt = -1; if (f.jump) { f.jump.reset().play(); if (f.swim) f.swim.crossFadeTo(f.jump, .15, false); } f.cuing = true; return true;
}
function cueFrame(now) {
  if (typeof me === 'undefined' || !me || !SPOT || !SPOT.list || (typeof TUT !== 'undefined' && TUT.on) || now < (FISH.cueAt || 0)) return; FISH.cueAt = now + 6500 + Math.random() * 3500;
  let best = null; for (const o of SPOT.list) { if (o.got || !o.sp || o.sp.hab !== 'water' || !spotAct(o)) continue; const d = Math.hypot(o.x - me.x, o.z - me.z); if (d < 24 && (!best || d < best.d)) best = { d, o }; }
  if (best) cueFireAt(best.o.x, best.o.z);
}
function rippleFrame(dt, now) {
  if (typeof me === 'undefined' || !me) return; const rn = WEA.cur ? WEA.cur.rain : 0, R = WATER.river;
  if (!FISH.rip) { FISH.rip = []; const g = FISH.rg2 || (FISH.rg2 = new THREE.RingGeometry(.22, .3, 28)); for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#F4FFFF', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 3; scene.add(m); FISH.rip.push({ m, t: -1 }); } FISH.ri = 0; FISH.rtm = 0; }
  const wy = FISH.list.length ? FISH.list[0].wy : -.85, put = (x, z) => { const q = FISH.rip[FISH.ri++ % FISH.rip.length]; q.t = 0; q.m.position.set(x, wy + .04, -z); q.m.visible = true; };
  FISH.rtm -= dt;
  if (rn > .12 && FISH.rtm <= 0) {
    FISH.rtm = .36 - .27 * Math.min(1, rn); let pick = -1, c = 0; for (let i = 0; i < R.length; i++) if (Math.hypot(R[i][0] - me.x, R[i][1] - me.z) < 34) { c++; if (Math.random() < 1 / c) pick = i; }
    if (pick >= 0) { const a = R[Math.max(0, pick - 1)], b = R[Math.min(R.length - 1, pick + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const w = (Math.random() * 2 - 1) * R[pick][2] * .85, s = (Math.random() * 2 - 1) * 2; put(R[pick][0] - tz * w + tx * s, R[pick][1] + tx * w + tz * s); }
    if (SPOT && SPOT.list && Math.random() < .4) for (const o of SPOT.list) { if (o.got || !o.sp || o.sp.hab !== 'water' || !spotAct(o) || Math.hypot(o.x - me.x, o.z - me.z) > 30) continue; put(o.x + (Math.random() * 2 - 1) * 1.5, o.z + (Math.random() * 2 - 1) * 1.5); break; }   /* 水邊的聲音點旁：雨滴漣漪特別多 */
  }
  for (const q of FISH.rip) { if (q.t < 0) continue; q.t += dt / 1.3; const k = Math.min(1, q.t); q.m.scale.setScalar(1 + k * 3.2); q.m.material.opacity = .6 * (1 - k); if (k >= 1) { q.t = -1; q.m.visible = false; } }
}
const PONDF = { list: [], on: false };   /* [S77] 青蛙池塘的魚：3 隻在池塘裡隨機慢游（[S92] 同 Unity FishSwim），收到水聲才偶爾跳 */
function pondIn(p, x, z, m) {   /* [S92] 點是否在池塘內、離岸至少 m（照 Unity RiverPath.DistanceToEdge < -edgeMargin） */
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); let a = Math.atan2(dz, dx); if (a < 0) a += Math.PI * 2;
  const t = a / (Math.PI * 2) * 64, i0 = Math.floor(t) % 64, i1 = (i0 + 1) % 64, r = p.r[i0] + (p.r[i1] - p.r[i0]) * (t - Math.floor(t)); return d < r - m;
}
function pondFishInit() {
  if (PONDF.on || !FISH.list.length || !WATER.ponds.length) return; const pd = WATER.ponds.reduce((a, b) => Math.hypot(a.x + 83.67, a.z - 25.14) < Math.hypot(b.x + 83.67, b.z - 25.14) ? a : b); if (Math.hypot(pd.x + 83.67, pd.z - 25.14) > 40) return; PONDF.on = true;
  const src = FISH.list.filter(f => !f.cue), r0 = Math.max(...pd.r) * .45;
  for (let k = 0; k < 2; k++) { const b = src[k % src.length]; if (!b) break; const g = SkeletonUtils.clone(b.g), mats = []; g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; const old = o.material; o.material = unityMat(P_FISH, { map: old.map || null, color: new THREE.Color(1, 1, 1), transparent: false, opacity: 1, depthWrite: true });   /* [S314] 池塘魚也改不透明（原本半透明會閃） */ mats.push(o.material); o.renderOrder = 3; } }); scene.add(g);   /* [S271] 每隻池塘魚自己一份材質（原本和河裡的魚共用，透明度被河魚改來改去） */ const a = k * 2.1;   /* [S270] 魚有骨架：一般 clone 的蒙皮會綁在『河裡那條魚』的骨頭上 → 池塘裡根本看不到魚；改 SkeletonUtils.clone＋自己的動畫 */
    let mx = null, sw = null, jp = null; try { mx = new THREE.AnimationMixer(g); if (b.swim) { sw = mx.clipAction(b.swim.getClip()); sw.play(); } if (b.jump) jp = mx.clipAction(b.jump.getClip()); } catch (e) {}
    PONDF.list.push({ mats, mx, sw, jp, g, pd, x: pd.x + Math.cos(a) * r0, z: pd.z + Math.sin(a) * r0, h: a + Math.PI / 2, tg: null, ph: k * 1.7, wy: b.wy }); }
}
/* [S92] 池塘魚照 Unity FishSwim（swimSpeed 1.0、travel 3～6 m、turnSpeed 80°/s、離岸 1.5 m）：隨機挑水裡的目標→慢慢轉彎游過去，轉得越大游得越慢，不再繞圈 */
function pondFishCue(wx, wz, delay) {   /* [S196] 池塘邊種花：離花最近的池塘魚跳一下（和河裡的魚一樣事件鏡頭拍牠） */
  if (!PONDF.on || !PONDF.list.length) return false; let b = null, bd = 1e9; PONDF.list.forEach(f => { const d = Math.hypot(f.x - wx, f.z - wz); if (d < bd) { bd = d; b = f; } }); if (!b || b.jmp) return false;
  const dl = delay || 0, tn = performance.now(); b.jmp = { t0: tn + dl, dur: 1500, ex: false, en: false }; FISH.pj = b; FISH.jx = b.x; FISH.jz = b.z; FISH.jt = tn + dl; FISH.jtx = Math.sin(b.h); FISH.jtz = Math.cos(b.h); if (!dl) pokeFx(new THREE.Vector3(b.x, b.wy + .15, -b.z), 'mush', false); return true;   /* [S268] delay＝等事件鏡頭到位才跳（魚先停在原地等） */
}
function pondFishFrame(dt, now) {
  if (!PONDF.on) { pondFishInit(); return; }
  const MG = 1.5, ok = (f, x, z) => pondIn(f.pd, x, z, MG), clear = (f, dx, dz, d) => { for (let s = 1; s <= d; s += 1) if (!ok(f, f.x + dx * s, f.z + dz * s)) return false; return ok(f, f.x + dx * d, f.z + dz * d); };
  for (const f of PONDF.list) {
    const arrive = f.tg && Math.hypot(f.tg[0] - f.x, f.tg[1] - f.z) < .6;
    if (!f.tg || arrive) { f.tg = null;
      for (let k = 0; k < 16 && !f.tg; k++) { const a = f.h + (Math.random() * 200 - 100) * Math.PI / 180, dx = Math.sin(a), dz = Math.cos(a), d = 3 + Math.random() * 3; if (clear(f, dx, dz, d)) f.tg = [f.x + dx * d, f.z + dz * d]; }
      if (!f.tg) f.tg = [f.pd.x, f.pd.z]; }
    const want = Math.atan2(f.tg[0] - f.x, f.tg[1] - f.z); let df = Math.atan2(Math.sin(want - f.h), Math.cos(want - f.h)); const ad = Math.abs(df), tr = 80 * Math.PI / 180 * dt;
    f.h += Math.max(-tr, Math.min(tr, df)); const sp = 1.0 * (1 - .7 * Math.min(1, ad / (Math.PI / 2))), dx = Math.sin(f.h), dz = Math.cos(f.h), nx = f.x + dx * sp * dt, nz = f.z + dz * sp * dt;
    const pend = f.jmp && now < f.jmp.t0; if (pend) { f.h -= Math.max(-tr, Math.min(tr, df)); } else if (ok(f, nx + dx * .8, nz + dz * .8)) { f.x = nx; f.z = nz; } else f.tg = null;
    if (f.mx) f.mx.update(dt);
    const SUBP = -.6, TOP = f.g.userData.top, under = TOP ? f.wy - TOP * .45 - .08 : f.wy + SUBP; let yy = under + Math.sin(now / 300 + f.ph) * .02, pit = 0, lift = 0;   /* [S271] 平常沉在水面下（深一點、半透明偏藍），只有被提示才跳出水面 */
    if (f.jmp) { const kj = (now - f.jmp.t0) / f.jmp.dur; if (kj < 0) { /* [S268] 等鏡頭 */ } else if (kj >= 1) { f.jmp = null; if (f.jp && f.sw) { f.sw.reset().play(); f.jp.crossFadeTo(f.sw, .25, false); } } else { if (!f.jmp.st) { f.jmp.st = 1; if (f.jp) { f.jp.reset().play(); if (f.sw) f.sw.crossFadeTo(f.jp, .15, false); } } lift = Math.max(0, Math.min(1, kj * 6, (1 - kj) * 6)); yy = under + (f.wy + 1.7 * 4 * kj * (1 - kj) - .15 - under) * lift; pit = (kj - .5) * 1.4 * lift;
      if (!f.jmp.ex && kj >= .14) { f.jmp.ex = true; try { splashBurst(f.x, f.wy, -f.z, true); fishSnd(f.x, f.z, .6); } catch (e) {} }   /* [S212] 衝出水面：水花＋噗通（原本池塘魚跳起來沒有水花也沒有聲音，看起來像沒跳） */
      if (!f.jmp.en && kj >= .86) { f.jmp.en = true; try { splashBurst(f.x, f.wy, -f.z, true); fishSnd(f.x, f.z, 1); } catch (e) {} } } }   /* [S196] 池塘魚被提示：跳出水面一圈再落下 */
    { const dp = Math.max(0, Math.min(1, (yy - (f.wy + SUBP) - Math.sin(now / 300 + f.ph) * .02) / -SUBP)); for (const m of f.mats) { m.color.setRGB(.58 + .42 * dp, .76 + .24 * dp, .88 + .12 * dp); } }
    if (TOP) f.g.scale.y = .45 + .55 * lift;   /* [S394] 平常壓扁沉在水下，跳起來才恢復原形 */
    f.g.position.set(f.x, yy, -f.z); f.g.rotation.set(pit, Math.atan2(dx, -dz), 0, 'YXZ'); f.g.visible = !!WATER.on;
  }
}
function fishFrame(dt, now) {
  if (!FISH.on) return; try { pondFishFrame(dt, now); } catch (e) {} const R = WATER.river, n = R.length;
  for (const f of FISH.list) {
    if (f.cue && !f.cuing && f.rt < 0) { f.g.visible = false; f.sh.visible = false; if (f.wl) f.wl.visible = false; f.rg.visible = false; continue; }   /* 提示魚平常藏著，只在提示／慶祝時跳一下 */
    const seg = Math.max(0, Math.min(n - 2, Math.floor(f.i))), sl = Math.hypot(R[seg + 1][0] - R[seg][0], R[seg + 1][1] - R[seg][1]) || 4;
    let tx = R[seg + 1][0] - R[seg][0], tz = R[seg + 1][1] - R[seg][1]; { const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; }
    const want = Math.atan2(f.dir * tx, -f.dir * tz); if (f.yaw === undefined) f.yaw = want;
    let df = want - f.yaw; df = Math.atan2(Math.sin(df), Math.cos(df));
    const jumping = f.jc >= 0; let step = 0;
    if (jumping) { f.jc += dt; if (f.jc > FSH.MS && f.jc < FSH.ME) step = FSH.JD / (FSH.ME - FSH.MS); }
    else { f.yaw += Math.max(-1.4 * dt, Math.min(1.4 * dt, df)); step = 1.6 * (.8 + f.sp * .4) * (1 - .7 * Math.min(1, Math.abs(df) / 1.57)); }   /* 速度同 Unity swimSpeed 1.6 m/s，轉彎時放慢 */
    f.i += f.dir * step * dt / sl;
    if (f.i < 1.5 && f.dir < 0) { f.i = 1.5; f.dir = 1; } else if (f.i > n - 2.5 && f.dir > 0) { f.i = n - 2.5; f.dir = -1; }
    const i0 = Math.max(0, Math.min(n - 2, Math.floor(f.i))), u = Math.min(1, f.i - i0), A = R[i0], B = R[i0 + 1], x = A[0] + (B[0] - A[0]) * u, z = A[1] + (B[1] - A[1]) * u, hw = Math.max(.5, A[2] + (B[2] - A[2]) * u);
    const w = Math.sin(now / 1000 * .6 + f.ph) * .3 + f.off, px = x - tz * hw * .5 * w, pz = z + tx * hw * .5 * w;
    let y = f.wy + FSH.sub + Math.sin(now / 300 + f.ph) * .012; if (!f.cue && f.g.userData.top) { y = f.wy - f.g.userData.top * .45 - .08 + Math.sin(now / 300 + f.ph) * .012; f.g.scale.y = .45; }   /* [S394] 整隻在水面下（原本一大半浮出水面） */
    if (!jumping && f.cue) {   /* [S178] 事件觸發前不會有魚跳出水面：只有事件（cue）才跳 */ f.nj -= dt; if (f.nj <= 0 && fishJumpBlocked(f)) f.nj = .8; else if (f.nj <= 0) { f.jc = 0; f.nj = (6 + Math.random() * 8) * Math.max(.45, 1 - .08 * townCount()); f.ex = false; f.en = false; if (f.jump) { f.jump.reset().play(); if (f.swim) f.swim.crossFadeTo(f.jump, .15, false); } } }
    let air = 0;
    if (f.jc >= 0) {
      if (!f.ex && f.jc >= FSH.EX) { f.ex = true; f.rt = 0; splashBurst(px, f.wy, -pz, true); fishSnd(px, pz, .6); }
      if (!f.en && f.jc >= FSH.EN) { f.en = true; f.rt = 0; splashBurst(px, f.wy, -pz, true); fishSnd(px, pz, 1); }
      if (f.jc > FSH.EX && f.jc < FSH.EN) { air = Math.sin((f.jc - FSH.EX) / (FSH.EN - FSH.EX) * Math.PI); y += air * (f.jump ? FSH.arc : 1.3); }
      if (f.jc >= (f.jl || 64 / 24)) { f.jc = -1; if (f.cue) f.cuing = false; if (f.jump && f.swim) { f.swim.reset().play(); f.jump.crossFadeTo(f.swim, .25, false); } }
    }
    if (f.mixer) f.mixer.update(dt);
    { const dp = Math.max(0, Math.min(1, (y - (f.wy + FSH.sub)) / -FSH.sub)), op = f.cue ? Math.min(1, air * 3) : 1; if (f.g.userData.mats) for (const m of f.g.userData.mats) { m.opacity = op; if (!f.cue) m.color.setRGB(.58 + .42 * dp, .76 + .24 * dp, .88 + .12 * dp); }   /* [S314] 完全在水下＝不透明、整隻染水色；跳出水面才慢慢恢復原色 */ f.shO = f.cue ? 1 : 1 - dp * .6; }   /* [S190] 事件魚在水裡只看得到一團深色影子（模型透明），跳出水面才現身、入水又變回影子；以前模型半透明在水下一直閃 */
    f.sh.position.set(px, f.wy + .03, -pz); f.sh.rotation.z = f.g.rotation.y; f.sh.scale.set(.9 * (1 - air * .45), 1.7 * (1 - air * .45), 1); f.sh.material.opacity = f.cue ? .5 * (1 - air * .6) : .3 * (f.shO == null ? 1 : f.shO) * (1 - air * .5); f.sh.visible = !!WATER.on && f.cue;
    if (f.rt >= 0) { f.rt += dt / .9; const k = Math.min(1, f.rt); f.rg.visible = k < 1; f.rg.position.set(px, f.wy + .04, -pz); f.rg.scale.setScalar(.5 + k * 2.6); f.rg.material.opacity = (1 - k) * .85; if (k >= 1) f.rt = -1; } else f.rg.visible = false;
    f.g.position.set(px, y, -pz); f.g.rotation.set(0, f.yaw, 0, 'YXZ'); f.g.visible = !!WATER.on;
    if (f.cue && !f.cuing) { f.g.visible = false; f.sh.visible = false; }
    if (f.wl) { const k = 1 - Math.min(1, air * 3); f.wl.visible = false && k > .02;   /* [S394] 魚在水下不該有水面白圈／尾波（切過魚身、忽隱忽現） */ f.wl.position.set(px, f.wy + .03, -pz); f.wl.rotation.y = f.yaw; f.wl.userData.m.opacity = .85 * k * (.8 + .2 * Math.sin(now / 420 + f.ph)); }   /* [S13c] 跳出水面時白線淡掉 */
  }
  try { cueFrame(now); rippleFrame(dt, now); } catch (e) { console.warn('cue', e); }
  splashFrame(dt, FISH.list.length ? FISH.list[0].wy : -.85);
}
function waterBlocked(x, z) { return WATER.on && waterDist(x, z) < .3 && !onBridge(x, z); }
function buildWater(W) {
  if (!W || !W.river || W.river.length < 2) return; WATER.on = true; WATER.river = W.river; WATER.ponds = W.ponds || [];
  /* [S150] 河不能在草地中間突然斷掉：資料只到 ±200 公尺、地面卻到 330 公尺。畫面（水面／河岸）沿最後一段方向再往兩端延伸到地面邊緣附近；邏輯用的 WATER.river 不動 */
  const RV = (() => { const R0 = W.river, n = R0.length, ext = (a, b, sign) => { let dx = a[0] - b[0], dz = a[1] - b[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const out = []; for (let k = 1; k <= 55; k++) out.push([a[0] + dx * 2 * k, a[1] + dz * 2 * k, a[2]]); return out; };
    const head = ext(R0[0], R0[Math.min(n - 1, 10)]).reverse(), tail = ext(R0[n - 1], R0[Math.max(0, n - 11)]); return head.concat(R0, tail); })();
  // [水面] 一張自訂 Shader：中間深→岸邊淺的漸層、流動的白色細紋、岸邊泡沫線、閃光點（aE：中線 0 → 岸邊 1）
  const mk = (extra, y, mat, k) => {
    const pos = [], idx = [], ae = [], R = RV;
    for (let i = 0; i < R.length; i++) {
      const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const hw = Math.max(.1, R[i][2] * k + extra), nx = -tz, nz = tx;
      pos.push(R[i][0] + nx * hw, y, -(R[i][1] + nz * hw), R[i][0], y, -R[i][1], R[i][0] - nx * hw, y, -(R[i][1] - nz * hw)); ae.push(1, 0, 1);
      if (i < R.length - 1) { const q = i * 3; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3, q + 1, q + 2, q + 4, q + 2, q + 5, q + 4); }
    }
    for (const p of WATER.ponds) {
      const c0 = pos.length / 3; pos.push(p.x, y, -p.z); ae.push(0);
      for (let j = 0; j < 64; j++) { const a = j / 64 * Math.PI * 2, r = Math.max(.1, p.r[j] * k + extra); pos.push(p.x + Math.cos(a) * r, y, -(p.z + Math.sin(a) * r)); ae.push(1); }
      for (let j = 0; j < 64; j++) idx.push(c0, c0 + 1 + j, c0 + 1 + (j + 1) % 64);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(ae, 1)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 1; scene.add(m);
  };
  // 水面 Shader：照 Unity Fuwa/ToonRiver（ToonRiver.shader）移植——淺青岸邊→藍色河心、慢飄色塊、細光紋、小漣漪圈、貼岸細亮邊、水往 Unity -Z 流（沒有倒影）
  const wmat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: window.__WU = { uTime: UN.uTime, uWG: { value: 0 }, uWF: { value: 1 }, uWR: { value: 1 }, uWC: { value: 1 }, uWS: { value: new THREE.Vector3(.5, .6, .65) }, uWD: { value: 0 }, uWK: { value: new THREE.Vector3(.36, .84, .84) } },
    vertexShader: 'attribute float aE; varying float vE; varying vec2 vW; void main(){ vE=aE; vW=vec2(position.x,-position.z); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uTime, uWG, uWF, uWR, uWC, uWD; uniform vec3 uWS, uWK; varying float vE; varying vec2 vW;
      float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      vec2 h22(vec2 p){ float a=h21(p); return vec2(a,h21(p+a*17.3)); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); float a=h21(i),b=h21(i+vec2(1.,0.)),c=h21(i+vec2(0.,1.)),d=h21(i+vec2(1.,1.)); vec2 u=f*f*(3.-2.*f); return mix(mix(a,b,u.x),mix(c,d,u.x),u.y); }
      void main(){
        float edge = 1.-vE, t = uTime; vec2 w = vW; vec2 flow = vec2(0.,-t*.5*uWF);
        vec3 col = mix(vec3(.50,.72,.74), vec3(.33,.60,.66), smoothstep(.02,.5,edge));   /* [P92c] 原本太亮太青、像發光：壓暗、降飽和 */   /* 照 Unity 截圖：淡青綠、很平 */
        col = mix(col, mix(vec3(.50,.58,.60), vec3(.34,.42,.48), smoothstep(.02,.5,edge)), uWG);   col = mix(col, uWS * vec3(.82,.9,.95), uWG * .5); col *= 1. - uWD;   col = mix(col, uWK * (.92 + .45 * dot(col, vec3(.333))), .78);   /* [P134] 水色直接跟天氣走：晴＝青綠、陰＝灰藍、雨＝深灰藍、霧＝奶灰、夜＝深藍 */   /* [P131] 河水吃天空色：陰雨變灰藍變深、霧變淺灰 */   /* [P92] 陰雨霧天：水色變灰藍 */
        float n1=vn((w+flow*.6)*.07), n2=vn((w+flow)*.18+11.), n3=vn((w+flow*1.7)*.45+3.);
        float shade=n1*.5+n2*.33+n3*.17; col *= 1.+(shade-.5)*.5*.45; col = mix(col, vec3(.30,.70,.80), smoothstep(.55,.85,n1)*.22);   /* 慢飄的深青色雲狀塊 */
        vec2 wp=w*.22+flow*.5; wp+=(vec2(vn(wp*.9+4.),vn(wp*.9+9.))-.5)*1.6;
        float r1=1.-abs(vn(wp)*2.-1.), r2=1.-abs(vn(wp*1.7+vec2(3.7,1.3)+flow*.3)*2.-1.);
        float caustic=smoothstep(.80,.98,r1)*.6+smoothstep(.82,.98,r2)*.4;
        col += caustic*.05*uWC*vec3(.55,.75,.7)*smoothstep(.05,.4,edge);
        vec2 g=w/9.; vec2 id=floor(g), f=fract(g); vec2 hh=h22(id+5.); float ph=fract(t*.16+hh.x*7.); vec2 ctr=.25+hh*.5;
        float d=length((f-ctr)*9.), rad=ph*2.2;
        float ring=smoothstep(.14,0.,abs(d-rad))*(1.-ph)*step(max(.12,.45-.15*(uWR-1.)),hh.y)*smoothstep(.1,.3,edge);
        col=mix(col,vec3(.9,.95,.95),ring*.16*min(uWR,2.2));
        float rim=1.-smoothstep(0.,.04,edge); col=mix(col,vec3(.9,.95,.95),rim*.10);
        gl_FragColor=vec4(col*vec3(.92,.92,.9),1.); }` });
  /* [T07c] 凹下去的河床（照 Unity：水面 y=-0.85、岸壁往下）：地面挖洞 → 水面放低 → 兩側鋪岸壁（上緣沙色、下緣青綠） */
  const WY = -.85, hole = [], walls = [];
  { const R = RV, Lp = [], Rp = [];
    for (let i = 0; i < R.length; i++) { const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const hw = Math.max(.3, R[i][2]); Lp.push([R[i][0] - tz * hw, R[i][1] + tx * hw]); Rp.push([R[i][0] + tz * hw, R[i][1] - tx * hw]); }
    hole.push(Lp.concat(Rp.slice().reverse())); walls.push(Lp, Rp);
    for (const p of WATER.ponds) { const pts = []; for (let j = 0; j < 64; j++) { const an = j / 64 * Math.PI * 2, r = Math.max(.3, p.r[j]); pts.push([p.x + Math.cos(an) * r, p.z + Math.sin(an) * r]); } hole.push(pts); walls.push(pts.concat([pts[0]])); } }
  if (groundMesh) {
    const sh = new THREE.Shape(); sh.absarc(0, 0, 330, 0, Math.PI * 2, false);
    for (const h of hole) sh.holes.push(new THREE.Path(h.map(q => new THREE.Vector2(q[0], q[1]))));
    groundMesh.geometry.dispose(); groundMesh.geometry = new THREE.ShapeGeometry(sh, 24);
  }
  { const pos = [], col = [], idx = [], top = new THREE.Color('#EBC884'), bot = new THREE.Color('#D9BD83');
    for (const w of walls) { const b0 = pos.length / 3; for (const q of w) { pos.push(q[0], 0, -q[1], q[0], WY - .1, -q[1]); col.push(top.r, top.g, top.b, bot.r, bot.g, bot.b); }
      for (let i = 0; i < w.length - 1; i++) { const a = b0 + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a, a + 2, a + 1, a + 1, a + 2, a + 3); } }   /* 每一面正反各一組三角形（配 FrontSide） */
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => i % 3 === 1 ? 1 : 0), 3));   /* [S340] 岸壁法線一律朝上：背光那一側原本算成全黑（河邊、池塘邊一圈黑帶） */
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.FrontSide })); m.frustumCulled = false; scene.add(m); }   /* [S80g] 岸壁改受光：下雨／夜晚不再是一條發亮的黃線 */
  mk(0, WY, wmat, 1);
  const wood = new THREE.MeshLambertMaterial({ color: '#C99B6D' }), bg = new THREE.BoxGeometry(1, 1, 1);
  const bModel = !!(W.bridgeModel && W.bridgeModel.length > 3 && M.bridge);   /* [S96] 新橋模型（models/bridge.glb）；載不到就退回方塊橋 */
  if (bModel) { const r = W.bridgeModel; try { placeStatic('bridge', r[1], r[2], r[3], -r[4] * Math.PI / 180); } catch (e) { console.warn('bridge', e); } }
  [].concat(bModel ? [] : (W.bridge || []), W.fishing || []).forEach(r => { const m = new THREE.Mesh(bg, wood); m.position.set(r[1], r[2], -r[3]); m.rotation.y = -r[4] * Math.PI / 180; m.scale.set(r[5], r[6], r[7]); m.castShadow = true; m.receiveShadow = true; scene.add(m); });
  (W.bridge || []).forEach(r => { if (/^Rail/.test(r[0])) { const ry = r[4] * Math.PI / 180, hx = r[5] / 2, hz = r[7] / 2, wx = Math.abs(hx * Math.cos(ry)) + Math.abs(hz * Math.sin(ry)), wz = Math.abs(hx * Math.sin(ry)) + Math.abs(hz * Math.cos(ry)); boxes.push({ x0: r[1] - wx, x1: r[1] + wx, z0: r[3] - wz, z1: r[3] + wz }); } });   /* 橋欄杆擋住（不能穿過去、也不能跳出橋） */
  WATER.fish = (W.fishing || []).map(r => ({ x: r[1], z: r[3] })); WATER.hz = []; [].concat(W.bridge || [], W.fishing || []).forEach(r => { if (r[0] === 'Deck' || /^Ramp/.test(r[0]) || r[0] === 'Jetty') WATER.hz.push({ x: r[1], z: r[3], ry: r[4] * Math.PI / 180, hx: r[5] / 2, hz: r[7] / 2, top: r[2] + r[6] / 2 }); });
  { const dk = (W.bridge || []).find(r => r[0] === 'Deck'); if (dk) (W.bridge || []).forEach(r => { if (!/^Slope/.test(r[0])) return;   /* [S96] 橋頭斜坡：靠橋板那端高（＝橋板頂），另一端貼地，中間線性 */
    const rise = dk[2] + dk[6] / 2, run = Math.sqrt(Math.max(.01, r[7] * r[7] - rise * rise)), ry = r[4] * Math.PI / 180, sn = Math.sin(ry), c = Math.cos(ry), dx = dk[1] - r[1], dz = dk[3] - r[3];
    WATER.hz.push({ x: r[1], z: r[3], ry, hx: r[5] / 2, hz: run / 2, top: rise, slope: (dx * sn + dz * c) >= 0 ? 1 : -1 }); }); }   /* 走得上去的面：板、坡、碼頭的頂面高度 */
  (W.bridge || []).forEach(r => { if (r[0] === 'Deck' || /^Ramp/.test(r[0])) WATER.zones.push({ x: r[1], z: r[3], ry: r[4] * Math.PI / 180, hx: r[5] / 2 + .15, hz: r[7] / 2 + .15 }); });
  WATER.hz.filter(b => b.slope).forEach(b => WATER.zones.push({ x: b.x, z: b.z, ry: b.ry, hx: b.hx + .15, hz: b.hz + .15 }));
  try { fishInit(); } catch (e) {}
}
function buildWorld(L) {
  { const LM = L.landmarks || {}; if (LM.rowan) { NPCS[0].x = LM.rowan[0]; NPCS[0].z = LM.rowan[1]; } if (LM.mouse) { NPCS[1].x = LM.mouse[0]; NPCS[1].z = LM.mouse[1]; } if (LM.bird) { BIRD_HOME.x = LM.bird[0]; BIRD_HOME.z = LM.bird[1]; } MAPLM.shop = [NPCS[0].x, NPCS[0].z]; MAPLM.home = [NPCS[1].x, NPCS[1].z]; }   /* [S127] 記下花店／奶奶家的固定位置給地圖（奶奶會走動，家不會） */
  const sc = (t, k, lo) => Math.max(lo || .6, t[5]) * k;
  if (M.tree) {
    const m = MODELS.tree.s, list = L.trees.map(t => ({ p: U(t[1], 0, t[3]), ry: t[4] * Math.PI / 180, s: sc(t, m) }));
    instSet('tree', list, 'tree', false, true); setTimeout(() => { treeLods(); }, 2500); L.trees.forEach(t => { const S = MODELS.tree.s * Math.max(.6, t[5]), ry = t[4] * Math.PI / 180, ox = .31, oz = -.15, ex = (ox * Math.cos(ry) + oz * Math.sin(ry)) * S, ez = (-ox * Math.sin(ry) + oz * Math.cos(ry)) * S; colliders.push({ x: t[1] + ex, z: t[3] - ez, r: 1.7 * S }); });   /* 樹幹實測：離地 0.6 以內的半徑中位數約 1.17（模型單位），× 場景縮放 */
  }
  if (M.conifer) {
    const list = L.pines.map(t => ({ p: U(t[1], 0, t[3]), ry: t[4] * Math.PI / 180, s: sc(t, MODELS.conifer.s) }));
    instSet('conifer', list, 'conifer', false, true); L.pines.forEach(t => colliders.push({ x: t[1], z: t[3], r: .7 * Math.max(.6, t[5]) }));
  }
  // 小花（Flower_s*）與灌木叢（花叢_Fin_s*，Unity 場景裡是另一個很重的模型，這裡用低面數的圓團代替）
  const FL = L.flowers.filter(t => /^Flower_s/.test(t[0])), BU = L.flowers.filter(t => !/^Flower_s/.test(t[0]));
  if (M.flower) instSet('flower', FL.map((t, i) => ({ p: U(t[1], t[2], t[3]), ry: (i * 2.4), s: sc(t, MODELS.flower.s, .5) })), 'flower', true, false);
  if (M.bush) {   // 花叢：Blender 原檔（60 片葉＋18 朵花）低面數重建；球心在 y=0、Unity 擺放高度就是球心高度，縮放 = Unity 縮放 ÷100
    const bl = BU.map(t => ({ p: U(t[1], t[2], t[3]), ry: t[4] * Math.PI / 180, s: t[5] / 100 }));
    instSet('bush', bl, 'bush', false, true); BU.forEach(t => colliders.push({ x: t[1], z: t[3], r: 1.5 * t[5] / 70 })); }
  else { const bg = buildBushGeo();
    instParts([{ geometry: bg, material: unityMat(P_BUSH2, { color: new THREE.Color(1, 1, 1), vertexColors: true, side: THREE.DoubleSide }), m: new THREE.Matrix4() }], BU.map(t => ({ p: U(t[1], 0, t[3]), ry: t[4] * Math.PI / 180, s: t[5] / 70 * 1.5 })), null, true);
    BU.forEach(t => colliders.push({ x: t[1], z: t[3], r: 2.2 * t[5] / 70 })); }
  /* [P81] 房子、蘑菇：Unity 匯出 props（款式、外框中心x、底y、中心z、轉向、外框高）；依外框高縮放，不用管 FBX 匯入倍率 */
  { const PR = L.props || [], kinds = [...new Set(PR.map(t => t[0]))];
    kinds.forEach(k => { const rowsAll = PR.filter(t => t[0] === k); if (!rowsAll.length || !M[k]) return; const gh = modelBox(k).s.y || 1;
      const rows = rowsAll, cols = [...new Set(rowsAll.map(t => t[6] || ''))];   /* [S42] t[6]＝顏色變體（沒有＝原色）：同款式依顏色分組，各用自己的貼圖 */
      if (/^(lotus|cattail)/.test(k)) placePondProp(k, rows, gh);   /* [S78] 池塘：荷葉漂、香蒲搖 */
      else if ((M[k].animations || []).some(a => a.duration > .05)) placeAnimProp(k, rows, gh);   /* [S40] 有動畫：獨立實例＋播放 */
      else cols.forEach(c => { const tk = c && T[k + '_' + c] ? k + '_' + c : k; const lst = rowsAll.filter(t => (t[6] || '') === c).map(t => ({ p: U(t[1], t[2], t[3]), ry: Math.PI - t[4] * Math.PI / 180, s: t[5] / gh, t })); if (/^mush/.test(k)) lst.forEach(a => { a.s0 = a.s; if (a.t[2] < -.3 || a.t[5] > 1.6) { a.hide = 1; a.s = 1e-4; } });   /* [S76] Unity 裡沉在水面／地面下的香菇（底部 y<-0.3，或高度異常）看不到，網頁也先藏起來；Unity 回報牠走出來才顯示 */
 instSet(k, lst, tk, true, k !== 'island'); if (/^mush/.test(k)) lst.forEach(a => MUSH.items.push(a)); });
      /* [P83] 房子、蘑菇都要有碰撞框：以外框置中後沿長邊排圓形（房子較大排多顆，蘑菇通常 1 顆） */
      { const bs = modelBox(k).s, cb = new THREE.Box3(new THREE.Vector3(-bs.x / 2, 0, -bs.z / 2), new THREE.Vector3(bs.x / 2, bs.y, bs.z / 2));
        rows.forEach(t => { const n0 = colliders.length; addBoxAsCircles(t[1], t[3], Math.PI - t[4] * Math.PI / 180, t[5] / gh, cb); if (/^mush/.test(k)) t.cols = colliders.slice(n0).map(c => { c.mush = 1; return { c, ox: c.x - t[1], oz: c.z - t[3] }; }); }); } }); }
  if (M.bench) { instSet('bench', L.benches.map(t => ({ p: U(t[1], 0, t[3]), ry: -t[4] * Math.PI / 180, s: sc(t, MODELS.bench.s, .2) })), 'bench', false, true);
    const bb = modelBox('bench'); L.benches.forEach(t => addBoxAsCircles(t[1], t[3], -t[4] * Math.PI / 180, sc(t, MODELS.bench.s, .2), bb.b)); }   // 長椅：依模型真實大小，沿長邊排幾顆圓形碰撞框
  if (M.stone) { L.stones = L.stones.filter(t => !/Shadow/.test(t[0]));   // 名字帶 Shadow 的是接地陰影貼片，不是石頭
    instSet('stone', L.stones.map(t => ({ p: U(t[1], 0, t[3]), ry: t[4] * Math.PI / 180, s: sc(t, MODELS.stone.s) })), 'stone', false, true); const sz = modelBox('stone').s.x * MODELS.stone.s; L.stones.forEach(t => colliders.push({ x: t[1], z: t[3], r: sz * t[5] * .38 })); }
  if (L.mountains && L.mountains.length) placeMountains(L.mountains);
  buildWater(L.water);
  // 房子：位置、朝向來自 Unity 場景（花店轉 180°、起司屋朝北）
  { const SH = (L.landmarks && L.landmarks.shop) || [-3.8, .12, -1.6]; if (M.shop) placeStatic('shop', SH[0], SH[1], SH[2], 0); else procHouse(SH[0], SH[2], '#F2E6D8', '#C69BE0', 8, 6, 4.5); }
  // 起司屋改在開機後才載入（loadLate），這裡先不放
  if (false) placeStatic('cheese', 47.4, .47, 93.5, 0);   // 門朝南（面向小鎮中心／出生點） else procHouse(47.4, 93.5, '#FFE9A8', '#F2A65A', 8, 8, 5);
}

/* ═════════ [T08] 草（Fuwa/ToonGeometryGrass）：玩家周圍一圈草叢，隨玩家移動重排；避開小路、樹、房子 ═════════ */
const GRASS_R = 36, GRASS_CELL = .38, GRASS_NEAR = 16;   // 近處（NEAR 公尺內）全密度；更遠的草變稀一點但長得一樣高，範圍拉到 36 公尺，邊緣在畫面外，不會看到「長出來」   // 草的範圍（公尺）與每叢間距：Unity 每平方公尺約 48 片草；叢間距 .36 ≈ 每平方公尺 46 片。手機太卡就把 GRASS_CELL 調大（.45）或 GRASS_R 調小（18）
let grass = null, grassAt = [1e9, 1e9];
function grassTuft() {   // 一叢：6 片草，每片 3 排（根→尖），寬 .04、高 .42±.2（Unity Gress.mat）、微前傾；頂點色 r＝高度比例（給 Shader 做根→尖漸層與擺動）
  const pos = [], col = [], idx = []; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < 6; b++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * .3, bx = Math.cos(a) * r, bz = Math.sin(a) * r, yaw = rnd() * 6.283, h = .42 + (rnd() * 2 - 1) * .2, w = .042 * (.8 + rnd() * .5), lean = .15 * h * (.6 + rnd() * .8);
    const cx = Math.cos(yaw), sz = Math.sin(yaw), base = pos.length / 3;
    for (let k = 0; k < 3; k++) { const t = k / 2, hw = w * (1 - Math.pow(t, 1.6)) + .003, y = h * t, f = lean * t * t * 2.2;
      for (const sgn of [-1, 1]) { pos.push(bx + cx * hw * sgn - sz * f, y, bz + sz * hw * sgn + cx * f); col.push(t, t, t); } }
    for (let k = 0; k < 2; k++) { const i = base + k * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/* [T08b] 靜態草（照 Unity）：讀 Unity 匯出的 grass_points.bin（GrassScatter 的草點，世界座標），整個小鎮一次擺好、不隨玩家移動重排 → 不會邊走邊長出來。
   分成 GCHUNK 公尺的小區塊，視錐外的區塊不畫、太遠的區塊不畫。沒有這個檔案就退回下面的「玩家周圍動態草」。 */
let GSHOW = IS_TOUCH ? 38 : 46; const GCHUNK = 20;   // 區塊大小；離玩家超過 GSHOW 公尺的區塊不畫
let grassChunks = null;
function buildStaticGrass(buf) {   // [T08c] 43 萬個草點：先只分區塊（很快），區塊走近了才真的建；遠處的區塊只畫一部分（LOD）
  try {
    const dv = new DataView(buf); if (buf.byteLength < 8 || dv.getUint8(0) !== 71 || dv.getUint8(1) !== 82 || dv.getUint8(2) !== 83) return false;
    const n = dv.getInt32(4, true); if (n <= 0 || buf.byteLength < 8 + n * 6) return false;
    const m = unityMat(P_GRASS, { vertexColors: true, side: THREE.DoubleSide }), geo = grassTuft(), groups = new Map();
    for (let i = 0; i < n; i++) { const o = 8 + i * 6, x = dv.getInt16(o, true) / 100, y = dv.getInt16(o + 2, true) / 100, z = dv.getInt16(o + 4, true) / 100; if (onPathT(x, z, 24)) continue; const k = Math.floor(x / GCHUNK) + ',' + Math.floor(z / GCHUNK); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(x, y, z, i); }
    grassChunks = []; grassGeo = geo; grassMat = m;
    groups.forEach(g => { const c = g.length / 4; let cx = 0, cz = 0; for (let j = 0; j < c; j++) { cx += g[j * 4]; cz += g[j * 4 + 2]; } grassChunks.push({ g, c, cx: cx / c, cz: cz / c, im: null, f: 0 }); });
    console.log('[T08b] 靜態草', n, '點', grassChunks.length, '區塊'); return true;
  } catch (e) { console.warn('static grass', e); grassChunks = null; return false; }
}
let grassGeo = null, grassMat = null;
function grassBuildChunk(ch) {
  const g = ch.g, c = ch.c, d = new THREE.Object3D(), im = new THREE.InstancedMesh(grassGeo, grassMat, c); im.receiveShadow = true;
  for (let j = c - 1; j > 0; j--) { const r = Math.floor((Math.sin(g[j * 4 + 3] * 12.9898) * 43758.5453 % 1 + 1) % 1 * (j + 1)); if (r !== j) for (let q = 0; q < 4; q++) { const t = g[j * 4 + q]; g[j * 4 + q] = g[r * 4 + q]; g[r * 4 + q] = t; } }   // 洗牌：之後只畫前面一部分＝隨機變稀疏
  for (let j = 0; j < c; j++) { const x = g[j * 4], y = g[j * 4 + 1], z = g[j * 4 + 2], i = g[j * 4 + 3], h1 = Math.sin(i * 127.1) * 43758.5453, h3 = Math.sin(i * 419.2) * 31415.9265;
    d.position.copy(U(x, y, z)); d.rotation.set(0, (h3 - Math.floor(h3)) * 6.283, 0); d.scale.setScalar(.8 + (h1 - Math.floor(h1)) * .5); d.updateMatrix(); im.setMatrixAt(j, d.matrix); }
  im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); scene.add(im); ch.im = im; ch.g = null;
}
function grassChunkFrame(px, pz) {
  if (!grassChunks) return; const todo = [];
  /* [S89e] 跑步時草地區塊「提前」往前方建（看前方 14 公尺）；原本只看腳下，跑快了新區塊一次要建好幾塊，手機一幀卡好幾十毫秒＝頓頓的 */
  const aX = px + Math.sin(me.yaw) * 14, aZ = pz + Math.cos(me.yaw) * 14;
  for (const ch of grassChunks) {
    const dd = Math.hypot(ch.cx - px, ch.cz - pz), da = Math.hypot(ch.cx - aX, ch.cz - aZ), vis = dd < GSHOW + GCHUNK, want = vis || da < GSHOW + GCHUNK - 8;
    if (want && !ch.im) { todo.push([Math.min(dd, da), ch]); continue; }
    if (!ch.im) continue; ch.im.visible = vis;
    if (vis) { const f = dd < 26 ? 1 : dd < 40 ? .55 : .3; if (f !== ch.f) { ch.f = f; ch.im.count = Math.max(1, Math.ceil(ch.c * f)); } }
  }  if (todo.length) { todo.sort((p, q) => p[0] - q[0]); const t0g = performance.now(), cap = fr < 120 ? 4 : 1; for (let i = 0; i < Math.min(cap, todo.length); i++) { grassBuildChunk(todo[i][1]); if (performance.now() - t0g > 3) break; } }   // 由近到遠；開場前 120 幀每幀最多 4 塊，之後每幀 1 塊（超過 3ms 就停），不卡
}
function buildGrass() {
  const n = Math.ceil(Math.PI * GRASS_R * GRASS_R / (GRASS_CELL * GRASS_CELL)) + 64, m = unityMat(P_GRASS, { vertexColors: true, side: THREE.DoubleSide });
  grass = new THREE.InstancedMesh(grassTuft(), m, n); grass.frustumCulled = false; grass.receiveShadow = true; grass.count = 0; scene.add(grass);
}
function updateGrass(px, pz, force) {   // px, pz：Unity 座標
  if (!grass || (!force && Math.hypot(px - grassAt[0], pz - grassAt[1]) < 2)) return; grassAt = [px, pz];
  const d = new THREE.Object3D(), r = GRASS_R, cs = GRASS_CELL, gx0 = Math.floor((px - r) / cs), gx1 = Math.ceil((px + r) / cs), gz0 = Math.floor((pz - r) / cs), gz1 = Math.ceil((pz + r) / cs);
  const near = colliders.filter(c => Math.hypot(c.x - px, c.z - pz) < r + 6), nb = boxes.filter(b => b.x1 > px - r - 2 && b.x0 < px + r + 2 && b.z1 > pz - r - 2 && b.z0 < pz + r + 2);
  let i = 0;
  for (let gx = gx0; gx <= gx1 && i < grass.instanceMatrix.count; gx++) for (let gz = gz0; gz <= gz1 && i < grass.instanceMatrix.count; gz++) {
    const h1 = Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453, h2 = Math.sin(gx * 269.5 + gz * 183.3) * 24634.6345, h3 = Math.sin(gx * 419.2 + gz * 371.9) * 31415.9265;
    const x = (gx + (h1 - Math.floor(h1))) * cs, z = (gz + (h2 - Math.floor(h2))) * cs;
    const dpl = Math.hypot(x - px, z - pz); if (dpl > r || (dpl > GRASS_NEAR && (h3 * 3 % 1 + 1) % 1 > .6 - (dpl - GRASS_NEAR) / (r - GRASS_NEAR) * .25) || onPathT(x, z, 24) || (WATER.on && waterDist(x, z) < .5)) continue;
    let bad = false; for (const c of near) { const dx = x - c.x, dz = z - c.z, rr = c.r + .25; if (dx * dx + dz * dz < rr * rr) { bad = true; break; } }
    if (!bad) for (const b of nb) if (x > b.x0 - .3 && x < b.x1 + .3 && z > b.z0 - .3 && z < b.z1 + .3) { bad = true; break; }
    if (bad) continue;
    d.position.copy(U(x, 0, z)); d.rotation.set(0, (h3 - Math.floor(h3)) * 6.283, 0); d.scale.setScalar(.8 + ((h1 * 7) % 1 + 1) % 1 * .5); d.updateMatrix(); grass.setMatrixAt(i++, d.matrix);
  }
  grass.count = i; grass.instanceMatrix.needsUpdate = true;
}

/* ═════════ [T09] 角色 ═════════ */
/* [P95] 種花回饋（和 Unity SoundGarden.Announce 同樣：同色漣漪＋3 秒單行署名浮字「名字 種下了 聲音名」） */
function plantAnnounce(g, sz, p, col) {
  const who = p.nm || '有人', snd = p.sn || p.tr || '', text = who + ' 種下了 ' + (snd || '花');
  const c = document.createElement('canvas'), x = c.getContext('2d'); x.font = '800 36px "jf-full","PingFang TC","Microsoft JhengHei",system-ui,sans-serif';
  const tw = Math.ceil(x.measureText(text).width) + 70, H = 76; c.width = tw + 16; c.height = H + 16; x.font = '800 36px "jf-full","PingFang TC","Microsoft JhengHei",system-ui,sans-serif';
  x.fillStyle = '#3E2A5A'; x.beginPath(); x.roundRect(8, 14, tw, H, 38); x.fill();
  x.fillStyle = '#FFFCEB'; x.beginPath(); x.roundRect(8, 8, tw, H, 38); x.fill();
  x.fillStyle = '#' + col.getHexString(); x.beginPath(); x.arc(40, 8 + H / 2, 9, 0, 7); x.fill();
  x.fillStyle = '#3E2A5A'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(text, 62, 8 + H / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); sp.renderOrder = 11;
  const k = .0105 * (EMBED ? 1.25 : 1); sp.scale.set(c.width * k, c.height * k, 1); sp.position.y = 1.2 * sz + 1.1; if (!EMBED) g.add(sp);   /* [P106] 手機畫面不再浮出「○○ 種下了 …」，一次只留一個提示 */
  const rg = new THREE.Mesh(new THREE.RingGeometry(.35, .42, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide })); rg.rotation.x = -Math.PI / 2; rg.position.y = .09; g.add(rg);
  const t0 = performance.now();
  (function tick() {
    const a = (performance.now() - t0) / 1000;
    if (a >= 3) { g.remove(sp); g.remove(rg); t.dispose(); sp.material.dispose(); rg.geometry.dispose(); rg.material.dispose(); return; }
    sp.material.opacity = a < .25 ? a / .25 : a > 2.6 ? (3 - a) / .4 : 1;
    const q = Math.min(1, a / 1.2); rg.scale.setScalar(1 + 4.5 * (1 - (1 - q) * (1 - q))); rg.material.opacity = .8 * (1 - q);
    requestAnimationFrame(tick);
  })();
}

/* [S90] 氣泡斷句：整句為單位換行（優先在 。！？ 後，其次 ，、 後），不在詞中間硬切；超過行數時只留完整的前幾句 */
function bubLines(t, per, maxL) {
  t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t) return [];
  const sents = t.match(/[^。！？!?～…]+[。！？!?～…]*/g) || [t], out = [];
  const NOHEAD = '，。、！？；：,.!?;:）)」』…～', wrap = x => { const r = []; while (x.length > per) { const n = Math.ceil(x.length / per), tg = Math.ceil(x.length / n); let cut = -1; for (let d = 0; d <= 3 && cut < 0; d++) for (const i of [tg + d, tg - d]) if (i > 1 && i < x.length && '，、,；;'.includes(x[i - 1])) { cut = i; break; } if (cut < 0) { cut = Math.min(per, tg); const bad = i => i < x.length && (NOHEAD.includes(x[i]) || '的地得了著過嗎呢吧啊喔啦呀們'.includes(x[i]) || x[i] === x[i - 1]); for (const d of [0, -1, 1, -2, 2]) { const i = Math.min(per + 1, tg + d); if (i > 1 && !bad(i)) { cut = i; break; } } } while (cut < x.length && cut < per + 2 && NOHEAD.includes(x[cut])) cut++;   /* [S220] 沒有逗號時：避免切在「慢|慢」疊字中間、避免下一行以「的地了著嗎吧」等助詞開頭，往前後各找 2 字 */ r.push(x.slice(0, cut)); x = x.slice(cut); } if (x) r.push(x); return r; };   /* [S219] 先算要幾行、每行平均長度；盡量在逗號斷；下一行不以標點開頭；不留一兩個字的孤行 */
  for (const se of sents) { const ls = wrap(se.trim()); if (out.length + ls.length > maxL) { if (!out.length) out.push(...ls.slice(0, maxL)); break; } out.push(...ls); }
  return out;
}
const NT_FONT = '"jf-full","PingFang TC","Microsoft JhengHei","Noto Sans TC",system-ui,sans-serif';
function nameTag(text, bg, big) {   // [S89g] 名牌再重做：依文字寬度裁切貼圖（原本短名字只佔貼圖 1/3，整張被縮得很小）、字更大更粗、加細邊線；對齊 Unity 白色藥丸名牌
  const lines = String(text).split('\n'), W = 640, fs = big ? 50 : 54, lh = Math.round(fs * 1.38), padX = big ? 42 : 40, padY = big ? 18 : 16, H = lines.length * lh + padY * 2, M = 16, c = document.createElement('canvas'); c.width = W; c.height = H + M * 2;
  const g = c.getContext('2d'), col = new THREE.Color(bg || '#FFF6BE'), css = '#' + col.getHexString(), dot = !big, tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })), U = big ? .00297 : .0036;
  const draw = () => {
    g.clearRect(0, 0, W, c.height); g.font = '700 ' + fs + 'px ' + NT_FONT;
    const dw = dot ? 50 : 0, tw = Math.min(W - 24, Math.max(...lines.map(l => g.measureText(l).width)) + padX * 2 + dw), x0 = (W - tw) / 2, rr = H / 2 > 46 ? 40 : H / 2;
    g.save(); g.shadowColor = 'rgba(58,44,74,.22)'; g.shadowBlur = 12; g.shadowOffsetY = 4; g.fillStyle = 'rgba(255,255,255,.97)'; g.beginPath(); g.roundRect(x0, M, tw, H, rr); g.fill(); g.restore();
    g.lineWidth = 3; g.strokeStyle = 'rgba(120,104,160,.28)'; g.beginPath(); g.roundRect(x0, M, tw, H, rr); g.stroke();
    g.textBaseline = 'middle'; g.fillStyle = '#2E2440';
    if (dot) { g.fillStyle = css; g.beginPath(); g.arc(x0 + padX + 2, M + H / 2, 15, 0, 6.283); g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(58,44,74,.25)'; g.stroke(); g.fillStyle = '#2E2440'; g.textAlign = 'left'; lines.forEach((l, i) => g.fillText(l, x0 + padX + 30, M + padY + lh / 2 + i * lh)); }
    else { g.textAlign = 'center'; lines.forEach((l, i) => g.fillText(l, W / 2, M + padY + lh / 2 + i * lh)); }
    const cw = Math.min(W, tw + 48); tex.repeat.set(cw / W, 1); tex.offset.set((W - cw) / 2 / W, 0); s.scale.set(U * cw, U * c.height, 1);
    tex.needsUpdate = true;
  };
  draw(); try { document.fonts.load('700 ' + fs + 'px "jf-full"', String(text)).then(draw); } catch (e) {}
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  s.center.set(.5, .12); s.renderOrder = 10; return s;
}
/* ═════════ [S91] 玩家名字牌（只有「別人」有，自己不顯示）═════════
   原本名牌貼圖 640 px 寬、畫面上只有約 120 px → 縮小 4～5 倍，細字被壓糊。改成：貼圖直接用「實際螢幕像素」畫（字級 TAG_PX css px × 像素比），
   牌子大小固定（sizeAttenuation 關閉，不隨距離縮放），貼圖與螢幕 1:1 就清楚；太遠淡出、兩張重疊只留近的（tagsFrame）。 */
const TAG_PX = 15, TAG_NEAR = 14, TAG_FAR = 24;   // 字級（CSS px）／14 m 內全亮／24 m 外不顯示
function playerTag(text, bg) {
  const dpr = Math.max(1, Math.min(2.5, renderer.getPixelRatio())), fs = Math.round(TAG_PX * dpr), lines = String(text).split('\n'), lh = Math.round(fs * 1.35), padX = Math.round(fs * .75), padY = Math.round(fs * .42), dotR = Math.round(fs * .3), gap = Math.round(fs * .35), M = Math.round(5 * dpr);
  const col = new THREE.Color(bg || '#FFF6BE'), css = '#' + col.getHexString(), c = document.createElement('canvas'), g = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, sizeAttenuation: false }));
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 1;
  let first = true;
  const draw = () => {
    g.font = '700 ' + fs + 'px ' + NT_FONT; const tw = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width))), W = tw + padX * 2 + dotR * 2 + gap, H = lines.length * lh + padY * 2;
    c.width = W + M * 2; c.height = H + M * 2; g.font = '700 ' + fs + 'px ' + NT_FONT;   // 改尺寸會清掉 context，字型要重設
    g.save(); g.shadowColor = 'rgba(58,44,74,.22)'; g.shadowBlur = M; g.shadowOffsetY = Math.round(dpr * 1.5); g.fillStyle = 'rgba(255,255,255,.97)'; g.beginPath(); g.roundRect(M, M, W, H, H / 2); g.fill(); g.restore();
    g.lineWidth = Math.max(1, Math.round(dpr)); g.strokeStyle = 'rgba(120,104,160,.22)'; g.beginPath(); g.roundRect(M, M, W, H, H / 2); g.stroke();
    const cy = M + H / 2; g.fillStyle = css; g.beginPath(); g.arc(M + padX * .8 + dotR, cy, dotR, 0, 6.283); g.fill(); g.lineWidth = Math.max(1, Math.round(dpr)); g.strokeStyle = 'rgba(58,44,74,.25)'; g.stroke();
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#2E2440'; lines.forEach((l, i) => g.fillText(l, M + padX * .8 + dotR * 2 + gap, M + padY + lh / 2 + i * lh));
    s.userData.tg = { w: c.width / dpr, h: c.height / dpr };   // 牌子在螢幕上的 CSS px 大小
    if (!first) tex.dispose(); first = false; tex.needsUpdate = true;
  };
  draw(); try { document.fonts.load('700 ' + fs + 'px "jf-full"', String(text)).then(draw); } catch (e) {}
  s.center.set(.5, 0); s.renderOrder = 10; s.scale.set(.001, .001, 1); return s;
}
const _tgV = new THREE.Vector3();
function tagsFrame() {   // 每幀：固定螢幕大小、遠的淡出、重疊只留近的
  if (!me) return; const VW = innerWidth, VH = Math.max(1, innerHeight), k = 2 * Math.tan(cam.fov * Math.PI / 360) / VH, list = []; cam.updateMatrixWorld();
  for (const id in others) {
    const o = others[id], t = o.obj && o.obj.userData && o.obj.userData.tag; if (!t || !t.userData.tg) continue;
    const d = Math.hypot(o.obj.position.x - me.x, o.obj.position.z - me.z);
    if (o.obj.visible === false || d > TAG_FAR) { t.visible = false; continue; }
    _tgV.set(o.obj.position.x, o.obj.position.y + CFG.nameTagY - .1, o.obj.position.z).project(cam);
    if (_tgV.z > 1 || _tgV.z < -1) { t.visible = false; continue; }
    const sx = (_tgV.x * .5 + .5) * VW, sy = (-_tgV.y * .5 + .5) * VH, w = t.userData.tg.w, h = t.userData.tg.h;
    list.push({ t, d, x0: sx - w / 2 - 4, x1: sx + w / 2 + 4, y0: sy - h - 4, y1: sy + 4, w, h });
  }
  list.sort((a, b) => a.d - b.d); const ok = [];
  for (const q of list) {
    const hit = ok.some(r => q.x0 < r.x1 && q.x1 > r.x0 && q.y0 < r.y1 && q.y1 > r.y0);
    q.t.visible = !hit; if (hit) continue; ok.push(q);
    q.t.material.opacity = q.d <= TAG_NEAR ? 1 : Math.max(0, 1 - (q.d - TAG_NEAR) / (TAG_FAR - TAG_NEAR)); q.t.scale.set(q.w * k, q.h * k, 1);
  }
}
function shadowDisc(r) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 16), new THREE.MeshBasicMaterial({ color: '#2B3A2B', transparent: true, opacity: .10, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = .03; m.userData.ownGeo = true;   /* [S320] 標記：這個幾何是自己 new 出來的，不是共用模型，removePing 清記憶體時可以直接丟 */ return m; }
/* 模型朝向修正：glTF 的「正面」在 Three 裡朝 +Z 時為 0（外層再轉成 π − yaw） */
const FACE = { ping: 0, blip: 0, rowan: 0, mouse: 0, frog: 0, bird1: 0, bird2: 0 };
function actor(name, pcol) {
  const root = SkeletonUtils.clone(M[name].scene), g = new THREE.Group(), inner = new THREE.Group();
  lambertize(root, name, T[name === 'ping' ? 'ping_base' : name], pcol);
  root.traverse(m => { if (m.isMesh) m.castShadow = true; });
  inner.add(root); inner.scale.setScalar(MODELS[name].s); inner.rotation.y = FACE[name]; g.add(inner);
  const mixer = new THREE.AnimationMixer(root), acts = {}, RW = name === 'rowan' ? { faces: {} } : null;
  M[name].animations.forEach(a => { if (name === 'mouse') { const mm = /^(talk|wave|question|sad|surprise)$/i.exec(a.name); if (mm) { const ac = mixer.clipAction(a), kk = mm[1].toLowerCase(); if (kk !== 'talk') { ac.setLoop(THREE.LoopOnce, 1); ac.clampWhenFinished = true; } acts[kk] = ac; return; } } if (RW) { const fm = /face_(\w+)/i.exec(a.name); if (fm) { RW.faces[fm[1].toLowerCase()] = mixer.clipAction(a); return; } if (/talk/i.test(a.name)) { acts.talk = mixer.clipAction(a); return; } if (/happy|wave/i.test(a.name)) { const w = mixer.clipAction(a); w.setLoop(THREE.LoopOnce, 1); w.clampWhenFinished = true; acts.wave = w; return; } } if (name === 'ping') { const isD = /detector_(fly|float|stow)/i.test(a.name), keep = a.tracks.filter(t => isD ? /^Detector\./.test(t.name) : !/^Detector\./.test(t.name)); if (keep.length !== a.tracks.length) a.tracks = keep; } /* [S209] 探測器飛行是獨立圖層：只動 Detector 骨頭，身體動作不碰它 */ const emk = name === 'blip' && /blip_(happy|surprised|curious|confused|sad|shy|sleepy|annoyed|idle_normal)$/i.exec(a.name); if (emk) { acts['e_' + emk[1].toLowerCase()] = mixer.clipAction(a); return; }   /* [S424] Blip 表情動作 */ const k = name === 'ping' && /detector_fly/i.test(a.name) ? 'dfly' : name === 'ping' && /detector_float/i.test(a.name) ? 'dflo' : name === 'ping' && /detector_stow/i.test(a.name) ? 'dstow' : name === 'ping' && /detector_hold/i.test(a.name) ? 'dhold' : name === 'ping' && /detector_turn/i.test(a.name) ? 'dturn' : name === 'ping' && /detector_happy/i.test(a.name) ? 'dhappy' : /wingopen/i.test(a.name) ? 'wing' : /walk_relax/i.test(a.name) ? 'relax' : /walk/i.test(a.name) ? 'walk' : /idle/i.test(a.name) ? 'idle' : name === 'ping' && /run/i.test(a.name) ? 'run' : name === 'ping' && /jump/i.test(a.name) ? 'jump' : 'clip'; acts[k] = mixer.clipAction(a); if (k === 'jump' || k === 'dturn' || k === 'dfly' || k === 'dstow') { acts[k].setLoop(THREE.LoopOnce, 1); acts[k].clampWhenFinished = true; } });   /* [S53c] Ping 新動作：Run（跑）、Jump（開心跳，含表情） */
  const first = acts.idle || acts.clip; if (first) first.play();
  g.userData = { mixer, acts, cur: first ? (acts.idle ? 'idle' : 'clip') : '', rw: RW, mw: name === 'mouse' };
  if (name === 'ping') { g.userData.inner = inner; g.userData.is = inner.scale.x; }
  return g;
}
/* [S56] 老鼠奶奶（Mouse.glb 有 Idle／Walk／Wave／Talk／Question／Sad／Surprise）：和她說話→Talk（循環）；玩家走近 10 公尺→揮手一次（30 秒內不重複）；其他動作可在主控台或對話事件呼叫 window.__mouseAct('question'|'sad'|'surprise'|'wave') 播一次 */
function mousePlay(n, k, now) { const A = n.obj && n.obj.userData.acts; if (!A || !A[k]) return; n.once = k; n.onceUntil = now + A[k].getClip().duration * 1000; if (k === 'wave') n.lastWave = now; }
function mouseFrame(n, now, dt) {
  const u = n.obj && n.obj.userData; if (!u || !u.mw || !u.acts.idle) return; const A = u.acts;
  const dn = me ? Math.hypot(n.x - me.x, n.z - me.z) : 99;
  if (dn < 10 && !n.near) { n.near = true; if (!(TK.on && TK.id === n.id) && now - (n.lastWave || -1e9) > 30000) mousePlay(n, 'wave', now); } else if (dn > 14) n.near = false;
  const talking = TK.on && TK.id === n.id, once = n.once && (n.onceUntil || 0) > now ? n.once : null, body = once || (talking && A.talk ? 'talk' : (n.mvNow && A.walk ? 'walk' : 'idle'));
  if (u.mwBody !== body) { const a = A[body], b = A[u.mwBody || 'idle']; a.reset().play(); if (b && b !== a) a.crossFadeFrom(b, .2, false); u.mwBody = body; }
}
window.__mouseAct = k => { const n = NPCS.find(x => x.kind === 'mouse'); if (n && n.obj) mousePlay(n, k, performance.now()); };
/* [S55] 貓老闆 Rowan 的動作／表情，照 Unity RowanReactions：說話→Talk；對話結束／完成→Happy_Wave 揮手一次；表情（只動眉毛、腮紅）：開心／疑惑（頭上有「？」）／平常 */
function rowanFrame(n, now, dt) {
  const u = n.obj && n.obj.userData; if (!u || !u.rw) return; const A = u.acts, F = u.rw.faces; if (!A.idle) return;
  const dn = me ? Math.hypot(n.x - me.x, n.z - me.z) : 99;
  if (dn < 10 && !n.near) { n.near = true; if (!(TK.on && TK.id === n.id) && now - (n.lastWave || -1e9) > 25000 && A.wave) { n.lastWave = now; n.waveUntil = now + A.wave.getClip().duration * 1000; } } else if (dn > 14) n.near = false;   /* 玩家走近（10 公尺內）→ 招手一次，25 秒內不重複 */
  const talking = TK.on && TK.id === n.id, waving = (n.waveUntil || 0) > now, body = waving && A.wave ? 'wave' : talking && A.talk ? 'talk' : 'idle';
  if (u.rwBody !== body) { const a = A[body], b = A[u.rwBody || 'idle']; a.reset().play(); if (b && b !== a) { a.crossFadeFrom(b, body === 'wave' ? .15 : .2, false); } u.rwBody = body; }
  const face = waving || talking ? 'happy' : (n.want || (n.m && n.m.visible) ? 'question' : 'neutral');
  if (u.rwFace !== face && F[face]) { const a = F[face], b = F[u.rwFace]; a.reset().play(); if (b) a.crossFadeFrom(b, .25, false); u.rwFace = face; }
}
window.__rowanHappy = () => { const n = NPCS.find(x => x.kind === 'rowan'); if (n && n.obj && n.obj.userData.acts.wave) { n.lastWave = performance.now(); n.waveUntil = n.lastWave + n.obj.userData.acts.wave.getClip().duration * 1000; } };
/* [S205] Ping 探測器動作（同 Unity PingAnimDriver／Detector.DetAnim）：靠近聲音點、調頻面板打開＝Detector_Hold（舉起來聽，循環）；收下聲音＝Detector_Turn（轉一圈）→ Detector_Happy（開心，撐 2 秒）；開始走動、離開聲音點就收回待機 */
function detAnim(g, kind) {
  const u = g && g.userData; if (!u || !u.acts || !u.acts.dhold) return; const A = u.acts, now = performance.now(), pv = A[u.cur];
  if (kind === 'hold') { if (u.det) return; if (u.jumpEnd && now < u.jumpEnd) return; A.dhold.reset().play(); if (pv) A.dhold.crossFadeFrom(pv, .15, false); u.cur = 'dhold'; u.det = 'hold'; }
  else if (kind === 'found') { if (!A.dturn || u.det === 'turn' || u.det === 'happy') return; A.dturn.reset().play(); if (pv && pv !== A.dturn) A.dturn.crossFadeFrom(pv, .1, false); u.cur = 'dturn'; u.det = 'turn'; u.detT = now + A.dturn.getClip().duration * 980; }
  else if (kind === 'end') { if (u.det === 'hold') u.det = null; }   /* 找到之後的轉身／開心演完才收 */
}
function detTick(u, want) {
  const A = u.acts, now = performance.now();
  if (u.det === 'turn' && now >= u.detT) { if (A.dhappy) { A.dhappy.reset().play(); A.dhappy.crossFadeFrom(A.dturn, .1, false); u.cur = 'dhappy'; u.det = 'happy'; u.detEnd = now + 2000; } else u.det = null; }
  else if (u.det === 'happy' && now >= u.detEnd) u.det = null;
  if (u.det && want !== 'idle') u.det = null;   /* 開始走動就收起探測器動作 */
}
const DF = { pulse: 0 };
/* [S211] 偶爾轉過來面向鏡頭做動作：站著不動一陣子後，Ping 會慢慢轉向鏡頭、做「找到」的轉身＋開心動作（讓玩家看見正面、也看見探測器），結束再轉回去；一走動立刻取消 */
const FR = { st: 0, t0: 0, next: 0, k: 0 };
function frontFrame(dt, now) {
  if (!me || !me.obj || !me.obj.userData || !me.obj.userData.acts) return;
  const idle = !me.moving && !(typeof TK !== 'undefined' && TK.on) && !(typeof TUT !== 'undefined' && TUT.on) && me.obj.visible && !(me.lockUntil && now < me.lockUntil);
  /* [S249] 正在「讓聲音變清楚」：專心面向聲音點，不轉向鏡頭、不做別的動作 */
  if (typeof SPOTTUNE !== 'undefined' && SPOTTUNE) {
    FR.st = 0; FR.k = 0; FR.next = now + 6000;
    if (!me.moving) { const sp = (SPOT.list || []).find(q => q.sp && q.sp.id === SPOT.nid && !q.got) || (SPOT.list || []).filter(q => q.g && q.g.visible && !q.got).sort((m, n) => Math.hypot(m.x - me.x, m.z - me.z) - Math.hypot(n.x - me.x, n.z - me.z))[0];
      if (sp) { const ty = Math.atan2(sp.x - me.x, sp.z - me.z); let dy = ty - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * Math.min(1, dt * 8); me.obj.rotation.y = Math.PI - me.yaw; } }
    return;
  }
  if (!FR.next) FR.next = now + 8000;
  if (FR.st === 0) { if (!idle) FR.next = Math.max(FR.next, now + 6000); else if (now >= FR.next) { FR.st = 1; FR.t0 = now; try { detAnim(me.obj, 'found'); } catch (e) {} } }
  else if (FR.st === 1) { if (!idle || now - FR.t0 > 3400) { FR.st = 2; FR.t0 = now; } }
  else if (now - FR.t0 > 700) { FR.st = 0; FR.next = now + 10000 + Math.random() * 10000; }
  FR.k += ((FR.st === 1 ? 1 : 0) - FR.k) * (1 - Math.exp(-dt * 5));
  if (FR.k > .003) { const p = me.obj.position, want = Math.atan2(cam.position.x - p.x, cam.position.z - p.z), cur = me.obj.rotation.y, df = Math.atan2(Math.sin(want - cur), Math.cos(want - cur)); me.obj.rotation.y = cur + df * FR.k; }
}
/* [S210] 探測器出現／收起的粒子：柔和小泡泡，從探測器位置往外飄散淡出 */
const DT_V = new THREE.Vector3();
const DP = { list: [], pool: null, tex: null, last: 0 };
function dpInit() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.85)'); gr.addColorStop(.75, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  DP.tex = new THREE.CanvasTexture(c); DP.tex.colorSpace = THREE.SRGBColorSpace; DP.pool = [];
  const cols = [0xffffff, 0xffd1e3, 0xcfe8ff, 0xfff2b8, 0xe6d5ff];
  for (let i = 0; i < 48; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: DP.tex, color: cols[i % cols.length], transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; s.renderOrder = 20; scene.add(s); DP.pool.push({ s, v: new THREE.Vector3(), age: 0, life: 1, sz: .3, on: false }); }
}
function dpBurst(pos, n, spd, up) {
  if (!DP.pool) dpInit();
  for (let k = 0; k < n; k++) { const p = DP.pool.find(q => !q.on); if (!p) break; const a = Math.random() * Math.PI * 2, r = (.35 + Math.random() * .65) * spd;
    p.on = true; p.age = 0; p.life = .7 + Math.random() * .5; p.sz = .16 + Math.random() * .2; p.v.set(Math.cos(a) * r, up * (.4 + Math.random() * .8), Math.sin(a) * r);
    p.s.position.copy(pos).add(new THREE.Vector3((Math.random() - .5) * .15, (Math.random() - .5) * .15, (Math.random() - .5) * .15)); p.s.visible = true; }
}
function dpTick(dt) {
  if (!DP.pool) return;
  for (const p of DP.pool) { if (!p.on) continue; p.age += dt; const t = p.age / p.life; if (t >= 1) { p.on = false; p.s.visible = false; continue; }
    p.s.position.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - Math.min(1, dt * 1.8)); p.v.y += dt * .35;
    p.s.material.opacity = (t < .15 ? t / .15 : 1 - (t - .15) / .85) * .9; p.s.scale.setScalar(p.sz * (.6 + .6 * Math.sin(Math.min(1, t * 1.6) * Math.PI * .5)) * (1 - t * .35)); }
}
/* [S215] 探測器放大＋舉高＋螢幕自動轉向（同 Unity PingDetectorTweak）：黑色螢幕平常朝 Ping 前方，找到（轉身／開心）時轉向鏡頭；改 DETK 的數字調整 */
const DETK = { scale: 1.8, raise: 0.17, side: 0.16, camWhenFound: true, trim: 0 };   /* [S228] side＝往 Ping 右手邊移（從背後看＝畫面右邊），避免被身體擋住；同 Unity PingDetectorTweak.side */
const _dq = new THREE.Vector3(), _dc = new THREE.Vector3(), _dm = new THREE.Matrix4(), _dr = new THREE.Matrix4(), _dt = new THREE.Matrix4(), _dt2 = new THREE.Matrix4();
function detFace(g, dt) {
  const u = g && g.userData; if (!u) return;
  if (u.dM === undefined) {
    u.dM = null; g.traverse(o => { if (!u.dM && o.isMesh && /^DetectorMesh/.test(o.name)) u.dM = o; });
    if (u.dM) {
      const m = u.dM, geo = m.geometry; u.dB = { p: m.position.clone(), q: m.quaternion.clone(), s: m.scale.clone() }; u.dW = 0;
      geo.computeBoundingBox(); u.dC = geo.boundingBox.getCenter(new THREE.Vector3());
      const pos = geo.attributes.position, uv = geo.attributes.uv, ix = geo.index, acc = new THREE.Vector3(); let n = 0;
      if (pos && uv) {
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), cr = new THREE.Vector3(), tri = ix ? ix.count / 3 : pos.count / 3;
        for (let t = 0; t < tri; t++) {
          const i0 = ix ? ix.getX(t * 3) : t * 3, i1 = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, i2 = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
          const cu = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3, cv = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
          if (cu < .195 || cu > .37 || cv < .01 || cv > .16) continue;   /* 貼圖上黑色螢幕那塊（glTF 的 v 由上往下） */
          a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
          cr.crossVectors(b.sub(a), c.sub(a)); acc.add(cr); n++;
        }
      }
      u.dNL = n > 20 && acc.lengthSq() > 1e-12 ? acc.normalize() : null;
      /* Ping 的正面：眼珠（Cube）在 Ping 自己座標裡偏哪邊 */
      g.updateMatrixWorld(true); let eye = null; g.traverse(o => { if (!eye && o.isMesh && o.name === 'Cube') eye = o; });
      u.dF = new THREE.Vector3(0, 0, 1);
      if (eye) { eye.geometry.computeBoundingBox(); const e = eye.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(eye.matrixWorld); g.worldToLocal(e); e.y = 0; if (e.lengthSq() > .0004) u.dF.copy(e.normalize()); }
    }
  }
  const m = u.dM; if (!m) return;
  m.position.copy(u.dB.p); m.quaternion.copy(u.dB.q); m.scale.copy(u.dB.s).multiplyScalar(DETK.scale);
  const par = m.parent; if (!par) return;
  par.updateWorldMatrix(true, false);
  if (Math.abs(par.matrixWorld.determinant()) < 1e-9 || !m.visible) return;   /* 探測器收起來（骨頭縮成 0）不處理 */
  m.updateWorldMatrix(false, false);
  let th = 0;
  if (u.dNL) {
    _dq.copy(u.dNL).transformDirection(m.matrixWorld); _dq.y = 0;
    if (_dq.lengthSq() > .04) {
      const found = DETK.camWhenFound && (u.det === 'turn' || u.det === 'happy');
      u.dW = (u.dW || 0) + ((found ? 1 : 0) - (u.dW || 0)) * (1 - Math.exp(-dt * 4));
      const a0 = Math.atan2(_dq.x, _dq.z), wrap = x => Math.atan2(Math.sin(x), Math.cos(x));
      _dc.copy(u.dF).transformDirection(g.matrixWorld); _dc.y = 0;
      let tf = wrap(Math.atan2(_dc.x, _dc.z) - a0);
      if (u.dW > .001 && typeof cam !== 'undefined') { _dc.copy(u.dC).applyMatrix4(m.matrixWorld); const dx = cam.position.x - _dc.x, dz = cam.position.z - _dc.z; if (dx * dx + dz * dz > 1e-4) tf += wrap(wrap(Math.atan2(dx, dz) - a0) - tf) * u.dW; }
      th = tf + DETK.trim * Math.PI / 180;
    }
  }
  _dc.copy(u.dC).applyMatrix4(m.matrixWorld);
  _dq.copy(u.dF).transformDirection(g.matrixWorld); _dq.y = 0; const rl = Math.hypot(_dq.x, _dq.z) || 1, rx = -_dq.z / rl * DETK.side, rz = _dq.x / rl * DETK.side;   /* [S228] Ping 的右手邊（前方×上） */
  _dt.makeTranslation(-_dc.x, -_dc.y, -_dc.z); _dr.makeRotationY(th); _dt2.makeTranslation(_dc.x + rx, _dc.y + DETK.raise, _dc.z + rz);
  _dm.copy(_dt2).multiply(_dr).multiply(_dt).multiply(m.matrixWorld);
  _dt.copy(par.matrixWorld).invert(); _dm.premultiply(_dt);
  _dm.decompose(m.position, m.quaternion, m.scale);
}
/* [S217] 往前移動的特效（同 Unity PingMoveTrail）：Ping 往前走／跑時，探測器與 Ping 背後留下一串柔和小泡泡；停下、後退不冒；離鏡頭 40 公尺外不冒。TRL.on=false 全關 */
const TRL = { on: false };   /* [S221] 她說跑步時的彩色粒子不好看 → 關掉（要開改 true；Unity 同步 PingMoveTrail.allowTrail=false） */
function detTrail(g, speed, dt) {
  const u = g && g.userData; if (!TRL.on || !u || speed < .6 || !g.visible || typeof cam === 'undefined' || g.position.distanceToSquared(cam.position) > 1600) return;
  u.tr = (u.tr || 0) + (8 + 14 * Math.min(1, Math.max(0, (speed - 1) / 3))) * dt;
  if (u.tr < 1) return; u.tr = Math.min(u.tr, 3);
  const sc = g.scale.x || 1, f = DT_V2.set(0, 0, 1); if (u.dF) f.copy(u.dF); f.transformDirection(g.matrixWorld); f.y = 0; f.normalize();
  while (u.tr >= 1) {
    u.tr -= 1; g.getWorldPosition(DT_V); DT_V.y += .55 * sc; DT_V.addScaledVector(f, -.35 * sc); dpBurst(DT_V, 1, .08, .25);
    if (u.dN && u.dN.visible) { u.dN.getWorldPosition(DT_V); DT_V.addScaledVector(f, -.12 * sc); dpBurst(DT_V, 1, .08, .25); }
  }
}
const DT_V2 = new THREE.Vector3();
function detFly(g, on, dt, now) {   /* [S209] 探測器由後往前飛（Blender 的 Detector_Fly→Detector_Float 有節奏地往前飛，關掉／沒電播 Detector_Stow 飛回背後縮掉）。跟 Unity 的 Detector 圖層一模一樣的動作檔 */
  dpTick(dt);
  const u = g && g.userData; if (!u || !u.acts || !u.acts.dfly || !u.acts.dflo || !u.acts.dstow) return;
  if (u.dN === undefined) { u.dN = null; g.traverse(o => { if (!u.dN && o.name === 'Detector' && !o.isMesh) u.dN = o; }); u.dS = 0; if (u.dN) u.dN.visible = false; }
  if (!u.dN) return;
  const A = u.acts, t = performance.now(), want = !!on && g.visible;
  if (want && (u.dS === 0 || u.dS === 3)) { A.dstow.stop(); A.dflo.stop(); u.dN.visible = true; A.dfly.reset().play(); u.dS = 1; u.dP = 0; g.updateMatrixWorld(true); u.dN.getWorldPosition(DT_V); dpBurst(DT_V, 14, 1.1, .9); u.dT = t + A.dfly.getClip().duration * 1000; }
  else if (want && u.dS === 1 && t < u.dT) { u.dP = (u.dP || 0) + dt; if (u.dP > .05) { u.dP = 0; u.dN.getWorldPosition(DT_V); dpBurst(DT_V, 2, .35, .35); } }   /* 飛出來的路上留一串泡泡 */
  else if (want && u.dS === 1 && t >= u.dT) { A.dflo.reset().play(); A.dflo.crossFadeFrom(A.dfly, .12, false); u.dS = 2; }
  else if (!want && (u.dS === 1 || u.dS === 2)) { A.dfly.stop(); A.dflo.stop(); A.dstow.reset().play(); u.dS = 3; u.dT = t + A.dstow.getClip().duration * 1000; }
  else if (!want && u.dS === 3 && t >= u.dT) { u.dN.getWorldPosition(DT_V); dpBurst(DT_V, 8, .7, .5); A.dstow.stop(); u.dN.visible = false; u.dS = 0; }
}
function setAnim(g, want) {   // 'idle' | 'walk' | 'run'
  const u = g.userData; if (!u.acts) return; if (want === 'run' && !u.acts.run) want = 'walk';
  if (u.det) { detTick(u, want); if (u.det) return; }
  if (u.jumpEnd && performance.now() < u.jumpEnd) return;   /* [S53c] 開心跳播放中不被走路／待機蓋掉 */
  if (!u.acts[want] || u.cur === want) return;
  const a = u.acts[want], b = u.acts[u.cur]; a.reset().play(); if (b) { if (/^(walk|run)$/.test(want) && /^(walk|run)$/.test(u.cur)) a.time = b.time / b.getClip().duration * a.getClip().duration;   /* [S411] 走↔跑接著同一隻腳，不從頭開始 */ a.crossFadeFrom(b, .2, false); } u.cur = want;
}
function playJump(g) {   /* [S53c] Ping 開心地往上跳一次（接委託時），播完自動回到走路／待機 */
  const u = g && g.userData; if (!u || !u.acts || !u.acts.jump) return; if (u.jumpEnd && performance.now() < u.jumpEnd) return;
  const a = u.acts.jump, b = u.acts[u.cur]; a.reset().play(); if (b) a.crossFadeFrom(b, .12, false); u.cur = 'jump'; u.jumpEnd = performance.now() + a.getClip().duration * 1000;
}
function makePingFallback(hex) {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(.9, 18, 14), unityMat(P_PING, { color: new THREE.Color(hex) })); body.position.y = 1; g.add(body); g.add(shadowDisc(1)); g.userData = { body, fb: true }; return g;
}
const PAL = ['#FFB5C1', '#E7BEF8', '#FFE59A', '#A9D3FF', '#B7E1D1', '#FFC9A3'];
const hueIdx = s => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
function setTag(g, name, col, flash, noTag) {   /* [S91] noTag＝只記名字給 HUD 用、頭上不放牌（自己） */   // 名字牌：底色＝玩家顏色混奶油黃（Unity：Lerp(玩家色, 奶油黃, .7)）；剛接任務多一行「接受任務成功」
  name = name || ''; g.userData.nm = name; g.userData.nmc = col ? '#' + col.getHexString() : ''; const key = name + '|' + (col ? col.getHexString() : '') + '|' + (flash ? 1 : 0); if (g.userData.tagName === key) return; g.userData.tagName = key;
  if (g.userData.tag) { const o = g.userData.tag; g.remove(o); o.material.map.dispose(); o.material.dispose(); g.userData.tag = null; }
  if (name && !noTag) { const bg = new THREE.Color('#FFF6BE');   /* [S13] 手機畫面也要看得到對方名字（自己的 name 是空的，不會有牌） */ if (col) bg.lerp(col, .3); const t = playerTag(flash ? '接受任務成功\n' + name : name, bg); t.position.set(0, CFG.nameTagY - .1, 0); g.add(t); g.userData.tag = t; }
}
function makePing(col, name, hex) {
  const idx = hueIdx(col), pc = pingColor(hex, col), g = M.ping ? actor('ping', pc) : makePingFallback('#' + pc.getHexString());
  g.add(shadowDisc(1.1));
  setTag(g, name, pc);
  return g;
}
/* [S320] 玩家離開時釋放這份 Ping 的 GPU 資源：避免進進出出（斷線、切背景、重整網頁都算離開又加入）一直留著用不到的材質／貼圖，
   玩越久、場上人越多就越卡、手機越燙。材質（lambertize/unityMat、shadowDisc 的 MeshBasicMaterial）每個 Ping 都是重新 new 的，不共用，
   可以直接丟；但模型的幾何（geometry）是 actor() 用 SkeletonUtils.clone 複製來的共用資料，其他人、之後加入的人都還要用，絕對不能 dispose
   ——只有 shadowDisc 自己 new 的幾何（標了 ownGeo）才一起丟。名字牌是自己的 canvas 貼圖，也要丟。 */
function disposePing(obj) {
  if (!obj) return;
  obj.traverse(o => {
    if (o.isMesh) {
      if (o.userData && o.userData.ownGeo && o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m) m.dispose(); });
    } else if (o.isSprite && o.material) {
      if (o.material.map) o.material.map.dispose();
      o.material.dispose();
    }
  });
  const mixer = obj.userData && obj.userData.mixer;
  if (mixer) { try { mixer.stopAllAction(); } catch (e) {} }
}
/* [T09b] 居民頭上的「？」：把 Unity RowanReactions.MakeMarkerSprite(true) 的算法照搬（奶油底、淡藍紫邊、藍紫色？、小尾巴、外發光） */
const mark = (() => {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N), d = im.data;
  const cream = [1, .973, .918], pink = [.68, .76, 1], coral = [.42, .52, 1], px = 2 / N, cl = (v, a, b) => Math.max(a, Math.min(b, v)), mx = (a, b, t) => a + (b - a) * t;
  const cap = (x, y, ax, ay, bx, by) => { const pax = x - ax, pay = y - ay, bax = bx - ax, bay = by - ay, h = cl((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1), dx = pax - bax * h, dy = pay - bay * h; return Math.hypot(dx, dy); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const nx = (x + .5) / N * 2 - 1, ny = 1 - (y + .5) / N * 2;   // 畫布 y 向下，Unity 貼圖 y 向上
    const dMain = Math.hypot(nx, ny - .12) - .68, dTail = Math.hypot(nx, ny + .7) - .13, k = .16, h = cl(.5 + .5 * (dTail - dMain) / k, 0, 1), sd = mx(dTail, dMain, h) - k * h * (1 - h);
    const fill = cl(.5 - sd / px, 0, 1), inner = cl(.5 - (sd + .07) / px, 0, 1), dDot = Math.hypot(nx, ny + .2) - .115;
    const ang = cl(Math.atan2(ny - .36, nx), -70 * Math.PI / 180, 160 * Math.PI / 180), ax = .2 * Math.cos(ang), ay = .36 + .2 * Math.sin(ang);
    const dArc = Math.hypot(nx - ax, ny - ay) - .09, dStem = cap(nx, ny, .068, .172, 0, .03) - .09, dSym = Math.min(dArc, dStem, dDot), m = cl(.5 - dSym / px, 0, 1);
    const glow = sd > 0 ? Math.exp(-sd * 9) * .3 : 0, a = Math.max(fill, glow * (1 - fill)), i = (y * N + x) * 4;
    for (let q = 0; q < 3; q++) { let v = mx(pink[q], cream[q], inner); v = mx(v, coral[q], m * inner); d[i + q] = v * 255; }
    d[i + 3] = a * 255;
  }
  g.putImageData(im, 0, 0); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false })); sp.center.set(.5, .12); sp.scale.set(1.2, 1.2, 1); sp.renderOrder = 11; return sp; })();   // center .12＝尾巴指著居民

/* [T09c] 「？」動態照搬 Unity RowanReactions：大小 1.28、離鏡頭越遠越大(每公尺+5%)、呼吸、彈出回彈、出現光環、偶爾飄粉色小泡泡 */
const MKFX = (() => {
  const mk = (N, f) => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const nx = (x + .5) / N * 2 - 1, ny = (y + .5) / N * 2 - 1, i = (y * N + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.max(0, Math.min(1, f(nx, ny))) * 255; } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return { ring: mk(64, (x, y) => 1 - Math.abs(Math.hypot(x, y) - .86) / .1), soft: mk(32, (x, y) => 1 - ss(0, 1, Math.hypot(x, y))), list: [] };
})();
function mkFxSprite(tex, col, size) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: col, transparent: true, depthTest: false, depthWrite: false })); m.renderOrder = 10; m.visible = false; m.userData = { t: -1, life: 1, size, vx: 0, vy: 0, ring: false }; scene.add(m); MKFX.list.push(m); return m; }
function mkPop(n, now) {   // 出現：兩圈光環往外擴散
  const p = new THREE.Vector3(); n.m.getWorldPosition(p); p.y += .55;
  for (let i = 0; i < 2; i++) { const r = mkFxSprite(MKFX.ring, 0xADC2FF, 1.9); Object.assign(r.userData, { t: now + i * 120, life: 700, ring: true, p0: p.clone() }); }
}
function mkFrame(n, now, dt) {
  const vis = n.m.visible;
  if (vis && !n.mShown) { n.mShown = true; n.mT = now; mkPop(n, now); } else if (!vis) n.mShown = false;
  if (!vis) return;
  const e0 = Math.min(1, (now - n.mT) / 500), e = 1 + 2.70158 * Math.pow(e0 - 1, 3) + 1.70158 * Math.pow(e0 - 1, 2);
  const wp = new THREE.Vector3(); n.m.getWorldPosition(wp);
  if (me && me.obj && cam.position.distanceTo(wp) < cam.position.distanceTo(me.obj.position) - 1) { n.m.scale.set(.001, .001, 1); return; }   /* [S336] 「？」比 Ping 還靠近鏡頭時收起來，不然會放大蓋住 Ping */
  const dist = cam.position.distanceTo(wp), ds = 1 + Math.max(0, dist - 4) * .05, w = Math.sin(now / 1000 * 5), sc = n.obj.scale.x || 1;
  n.m.scale.set((1 + .02 * w) * 1.28 * ds * Math.max(.001, e) / sc, (1 - .02 * w) * 1.28 * ds * Math.max(.001, e) / sc, 1);
  if (e0 >= .9 && now - (n.mPuff || 0) > 700) { n.mPuff = now; const b = mkFxSprite(MKFX.soft, 0xFFC7DB, .12 + Math.random() * .08); Object.assign(b.userData, { t: now, life: 1300, p0: wp.clone().add(new THREE.Vector3((Math.random() - .5) * .6, -.2, 0)), vx: (Math.random() - .5) * .3, vy: .5 }); }
}
function mkFxFrame(now) {
  for (let i = MKFX.list.length - 1; i >= 0; i--) {
    const s = MKFX.list[i], u = s.userData, a = (now - u.t) / u.life;
    if (u.t < 0 || a >= 1) { if (u.t >= 0) { scene.remove(s); s.material.dispose(); MKFX.list.splice(i, 1); } continue; }
    if (a < 0) { s.visible = false; continue; } s.visible = true;
    if (u.ring) { const k = 1 - (1 - a) * (1 - a), sz = u.size * 2 * (.25 + .75 * k); s.scale.set(sz, sz, 1); s.position.copy(u.p0); s.material.opacity = (1 - a) * .9; }
    else { const t = a * u.life / 1000, sz = u.size * (a < .15 ? a / .15 : 1 - (a - .15) / .85); s.scale.set(Math.max(.001, sz), Math.max(.001, sz), 1); s.position.set(u.p0.x + u.vx * t, u.p0.y + u.vy * t * .8 - (u.gr || 0) * t * t, u.p0.z + (u.vz || 0) * t); s.material.opacity = 1 - a * a; }
  }
}
const MAPLM = {};   /* [S127] 地圖用的固定地標：花店、奶奶家（LMK 是 Unity 匯出的原始地標，另一回事） */
const NPCS = [
  { id: 'flower', name: '花店老闆', x: -7.06, z: -9.4, kind: 'rowan', h: 6.3, r: 1.4 },
  { id: 'house', name: '奶奶', x: 59.2, z: 74.3, kind: 'mouse', h: 3.7, r: 1.1 }
];
function buildNpcs() {
  NPCS.forEach(n => {
    if (M[n.kind]) { n.obj = actor(n.kind); n.obj.rotation.y = n.face || 0; }
    else { n.obj = new THREE.Group(); const b = new THREE.Mesh(new THREE.CapsuleGeometry(.8, 1.4, 6, 12), unityMat(P_PING, { color: new THREE.Color(n.kind === 'rowan' ? '#E7BEF8' : '#D63A3A') })); b.position.y = 1.5; n.obj.add(b); }
    n.obj.add(shadowDisc(n.r));   // 居民頭上不顯示名字
    n.obj.position.copy(U(n.x, 0, n.z)); n.m = mark.clone(); n.m.visible = false;
    n.obj.updateMatrixWorld(true);
    { const bb = new THREE.Box3(); n.obj.traverse(o => { if (o.isMesh && o.geometry && o.geometry.type !== 'CircleGeometry') bb.expandByObject(o, true); });   // precise：吃骨架姿勢
      if (!bb.isEmpty() && isFinite(bb.max.y) && bb.max.y - bb.min.y < 12) { const top = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2); n.obj.worldToLocal(top); n.m.userData.bx = Math.abs(top.x) < .5 ? top.x : 0; n.m.userData.by = top.y + .85; } else { n.m.userData.bx = 0; n.m.userData.by = n.h + .2; } }
    n.m.position.set(n.m.userData.bx, n.m.userData.by - .4, 0); n.obj.add(n.m);
    scene.add(n.obj); n.col = { x: n.x, z: n.z, r: n.r }; colliders.push(n.col);
  });
}

/* [S2] 釣魚的青蛙（Unity Assets/Frog → models/frog.glb＋tex_frog／tex_frogrod.webp；位置／朝向來自 town_layout.json landmarks.frog＝[x, z, 朝向度]）
   平常釣魚；我走進 6 公尺內：轉向我、招手一輪（4 秒）；走出 9 公尺外，下次走近再招手。和 Unity FrogAnimDriver 同一套規則。沒載到模型就不放。 */
/* ═════════ [S2/S7] 釣魚的青蛙 NPC：位置、釣魚／招手動作、可對話 ═════════ */
const FROG = { on: false, x: -83.67, z: 25.14, face: 0, g: null, mixer: null, acts: {}, cur: '', hello: 0, near: false, rot: null };
function buildFrog(L) {
  try {
    const LMk = (L && L.landmarks) || {}; if (LMk.frog) { FROG.x = LMk.frog[0]; FROG.z = LMk.frog[1]; FROG.face = (LMk.frog[2] || 0) * Math.PI / 180; }
    if (!M.frog) return;
    const root = SkeletonUtils.clone(M.frog.scene), g = new THREE.Group(), inner = new THREE.Group();
    lambertize(root, 'frog', T.frog, null); FROG.rod = []; root.traverse(m => { if (m.isMesh) { m.castShadow = true; if (/^Rod_/.test(m.name)) FROG.rod.push(m); } });   /* [S444] 魚竿（含釣線、浮標）：講話時收起來 */
    inner.add(root); inner.scale.setScalar(MODELS.frog.s); inner.rotation.y = FACE.frog; g.add(inner); g.add(shadowDisc(1.2));
    g.position.copy(U(FROG.x, 0, FROG.z)); FROG.rot = Math.PI - FROG.face; g.rotation.y = FROG.rot;
    const mx = new THREE.AnimationMixer(root); (M.frog.animations || []).forEach(a => { const k = /fishing/i.test(a.name) ? 'fish' : /happy/i.test(a.name) ? 'happy' : /talk/i.test(a.name) ? 'talk' : /gloomy/i.test(a.name) ? 'gloomy' : ''; if (k) FROG.acts[k] = mx.clipAction(a); });
    if (FROG.acts.fish) { FROG.acts.fish.play(); FROG.cur = 'fish'; }
    FROG.g = g; FROG.mixer = mx; FROG.on = true; scene.add(g); colliders.push({ x: FROG.x, z: FROG.z, r: 1.2 }); NPCS.push({ id: 'frog', name: '釣魚的青蛙', x: FROG.x, z: FROG.z, kind: 'frog', h: 4, r: 1.2, obj: g, m: { visible: false, getWorldPosition: v => { g.getWorldPosition(v); v.y += 3; return v; } } });   /* [S7] 青蛙也能對話：加進 NPC 名單（靠近出現「和青蛙說話」、對話卡、線索） */
  } catch (e) { console.warn('frog', e); }
}
function frogPlay(k) { if (!FROG.acts[k] || FROG.cur === k) return; const a = FROG.acts[k], b = FROG.acts[FROG.cur]; a.reset().play(); if (b) a.crossFadeFrom(b, .5, false); FROG.cur = k; FROG.swAt = performance.now(); }   /* [S50] 混合 .25→.5 秒，換動作（尤其拿／放釣竿）不瞬間跳 */
function frogFrame(now, dt) {
  if (!FROG.on || !me) return;
  const dx = me.x - FROG.x, dz = me.z - FROG.z, d = Math.hypot(dx, dz);
  /* [S50] 要在 6 m 內停留 1.2 秒才招手；招手之間隔 30 秒；動作切換後至少維持 3 秒（說話除外）→ 路過不會突然放下釣竿、也不會一直切 */
  if (d <= 6) { FROG.dw = (FROG.dw || 0) + dt; if (!FROG.near && FROG.dw >= 1.2) { FROG.near = true; if (now - (FROG.lastHi || -1e9) >= 30000) { FROG.lastHi = now; FROG.hello = now + 4000; } } } else { FROG.dw = 0; if (d >= 9) FROG.near = false; }
  const wantAct = TK.on && TK.id === 'frog' ? (FROG.acts.talk ? 'talk' : 'happy') : now < FROG.hello ? 'happy' : 'fish';
  if (wantAct !== FROG.cur && (wantAct === 'talk' || !FROG.swAt || performance.now() - FROG.swAt >= 3000)) frogPlay(wantAct);
  /* [S444] 跟玩家講話時收起魚竿（免得擋畫面）；講完、換回釣魚姿勢混合完（0.5 秒）才拿回來 */
  if ((TK.on && TK.id === 'frog') || FROG.cur === 'talk') FROG.rodAt = now + 500;
  const rodShow = now >= (FROG.rodAt || 0); (FROG.rod || []).forEach(m => { m.visible = rodShow; });
  let want = Math.PI - FROG.face; if (d <= 6) want = Math.atan2(dx, -dz);
  let df = want - FROG.rot; df = Math.atan2(Math.sin(df), Math.cos(df)); FROG.rot += Math.sign(df) * Math.min(Math.abs(df), dt * 2.6);   /* 轉身速度約 150°/秒（同 FrogAnimDriver.turnSpeed） */
  FROG.g.rotation.y = FROG.rot; FROG.mixer.update(dt);
}

/* ═════════ [T10] 聲音（交給 play.html 播）：每 250 ms 回報附近的花與距離 ═════════ */
const TRK = [['花朵的共鳴聲', 'chime'], ['蘑菇的滴答聲', 'clock'], ['小草的啵啵聲', 'drop'], ['水草的氣泡聲', 'frog'], ['地底的敲擊聲', 'fire'], ['大樹的低鳴', 'owl'], ['風的旋律', 'bell'], ['遠方的鯨魚歌聲', 'down4'], ['遠方鯨歌', 'down4'], ['樹葉的沙沙聲', 'wind'], ['花瓣共鳴', 'chime'], ['蘑菇小電報', 'clock'], ['波波聲', 'drop'], ['水草呼吸', 'frog'], ['土裡悄悄話', 'fire'], ['大樹伸懶腰', 'owl'], ['雲朵的重量', 'bell'], ['降頻啾聲', 'down1'], ['池底低吟', 'down4'], ['放慢雨滴', 'down5'], ['冒泡泡', 'odd3'], ['玻璃呼吸', 'odd4'], ['爬樓梯', 'odd5'], ['低低震動', 'down2'], ['拉長和音', 'down3'], ['咕嚕嚕', 'odd1'], ['沙沙聲', 'odd2'], ['風鈴', 'chime'], ['水滴', 'drop'], ['時鐘', 'clock'], ['蟲鳴', 'cricket'], ['青蛙', 'frog'], ['火堆', 'fire'], ['貓頭鷹', 'owl'], ['小雞', 'chick'], ['鐘聲', 'bell'], ['海浪', 'sea'], ['風', 'wind']];   // 鳥叫、雨不做循環（只在事件裡出現）
const sndKey = tr => { for (const [w, k] of TRK) if (String(tr || '').includes(w)) return k; return ''; };
function post(o) { try { parent.postMessage(o, '*'); } catch (e) {} }
/* 【T-網頁介面分工】放在手機頁裡（iframe）時：頭上的名字牌／Blip 說話改由 play.html 左上角顯示、對話改用手機頁底部對話卡；Unity 維持頭上顯示。網址加 ?embed=1 可在單獨開啟時測試 */
const EMBED = window.parent !== window || new URLSearchParams(location.search).get('embed') === '1';
let hudKey = '';
function hudSend() {
  if (!EMBED || !me) return;
  const nm = g => ({ n: (g.userData && g.userData.nm) || '', c: (g.userData && g.userData.nmc) || '' });
  const o = { tunein: 'hud', me: nm(me.obj), others: Object.keys(others).map(k => nm(others[k].obj)).filter(x => x.n), blip: BLIP && BLIP.obj.visible && !RIT.on ? BLIP.say || '' : '', npc: VOICE.npc || null };
  const k = JSON.stringify(o); if (k === hudKey) return; hudKey = k; post(o);
}

/* ═════════ [P103] 線索台詞：Blip（靠近時輪播）＋釣魚的青蛙（碼頭附近出聲），文字全來自 sound_spots.json ═════════ */
const VOICE = { npc: null, bi: 0, fi: 0, tB: 0, tF: 0, fishC: null, found: 0, act: 0 };
/* [S12] 天氣心情：用天氣種類＋手機傳來的真實資料（濕度 rh、氣溫 at、風 wd）選台詞；回傳依序要試的心情 key */
function wxMoods() {
  let e = {}; try { e = (window.parent && window.parent.__env) || {}; } catch (x) {}
  const k = WEA.kind, m = [];
  if (k === 'rain' || k === 'fog' || (e.rh != null && e.rh > .68)) m.push('wet');
  if (k === 'wind' || (e.wd || 0) >= .4) m.push('windy');
  if (k === 'cloud' || k === 'partly') m.push('cloudy');
  if (e.rh != null && e.rh < .35) m.push('dry');
  if (e.at != null && e.at > .66) { m.push('warm'); m.push('dry'); }
  if (k === 'clear' || k === 'partly') m.push('sunny');
  return m;
}
function npcChat(name, short) {   /* 日常閒聊＋天氣台詞各取一句；回傳 [完整句, 短氣泡] */
  const C = SPOT.cfg || {}, out = [], wx = C._wx && C._wx[name], mo = wxMoods();
  const ch = (C._chat && C._chat[name]) || [];
  if (wx) for (const k of mo) if (wx[k]) { out.push(wx[k]); break; }
  ch.forEach(x => out.push(x));
  return out.map(x => Array.isArray(x) ? [x[0], x[1] || x[0]] : [x, x]);
}
/* [S57] 線索交換：Blip 說過某個聲音後，那位 NPC 才會說「在哪裡」（方向＋距離，相對你現在面向的方向）；沒聽過就只閒聊並提醒去聽 Blip */
function spotWhere(o) {
  try {
    const fw = new THREE.Vector3(); cam.getWorldDirection(fw); const rx = -fw.z, rz = fw.x, dx = o.x - me.x, dz = -(o.z - me.z), d = Math.hypot(dx, dz), a = Math.atan2(dx * rx + dz * rz, dx * fw.x + dz * fw.z);
    const D = ['前面', '右前方', '右邊', '右後方', '後面', '左後方', '左邊', '左前方'], k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
    return D[k] + '約 ' + (Math.max(1, Math.round(d / 10)) * 10) + ' 公尺';
  } catch (e) { return ''; }
}
/* [S401] 會透露聲音位置的話都先過這一關：探測器開著，或超過 HINT_WAIT 沒收到任何聲音（切到背景、教學中不算時間） */
const HINT_WAIT = 120000;
function hintOK() { return DET.on || (!!VOICE.found && performance.now() - VOICE.found > HINT_WAIT); }
function npcPool(name) {
  const C = SPOT.cfg || {}, sp = C.spots || [], hello = C._npc_hello && C._npc_hello[name], out = [];
  const mine = SPOT.list.filter(o => o.sp.npc === name && !o.got && !o.lost && spotAct(o));
  const known = hintOK() ? mine.filter(o => SPOT.heard[o.sp.id]) : [], unk = mine.filter(o => !SPOT.heard[o.sp.id]);
  known.forEach(o => { const c = o.sp.clue || '小鎮某處有聲音。', w = spotWhere(o); out.push([c + (/[。！？]$/.test(c) ? '' : '。') + (w ? '在你' + w + '。' : ''), '']); });
  if (!known.length) { if (hello) out.push([hello, '']); npcChat(name).forEach(x => out.push(x)); if (unk.length && hintOK()) out.push(['附近好像有聲音，去問問 Blip。', '']); }
  else { if (hello) out.push([hello, '']); }
  return out;
}
function voicePool(kind) {
  const C = SPOT.cfg || {}, sp = C.spots || [];
  if (kind === 'blip') {
    const chat = C._blip_chat || [], n = Object.keys(plantObjs).length, live = SPOT.list.filter(o => !o.got && !o.lost && spotAct(o)), nm = { '老鼠奶奶': '老鼠奶奶', '花店老闆': '花店老闆', '釣魚的青蛙': '釣魚的青蛙' };
    /* [S57] Blip 只說「聲音的樣子」＋指路給知道的人（還沒聽過的優先）；NPC 才知道在哪裡 */
    const clue = !hintOK() ? [] : live.filter(o => o.sp.npc !== 'Blip').sort((a, b) => (SPOT.heard[a.sp.id] ? 1 : 0) - (SPOT.heard[b.sp.id] ? 1 : 0)).map(o => { const s = o.sp, t = (s.bub || '聽到「' + s.name + '」了嗎？') + (nm[s.npc] ? '去問' + nm[s.npc] + '。' : ''); return [t, s.bub || s.name, s.id]; });
    const mood = n >= 6 ? [C._blip_lively] : n === 0 ? [C._blip_quiet] : [];
    return clue.concat(npcChat('Blip'), chat, mood).filter(Boolean).map(t => Array.isArray(t) ? t : [t, t]);   // [完整句, 頭頂短氣泡, 聲音點 id]
  }
  return npcPool('釣魚的青蛙');
}
/* [S97] Blip 依情境主動開口（不加按鈕）：每種情境各有一組句子輪流說、不重複；兩句之間至少隔 14 秒；點 Blip 本體立刻回一句最符合現在的話 */
const BCX = { last: 0, i: {}, gotN: -1, mvT: 0, mx: 0, mz: 0, nightSaid: 0, bridgeSaid: 0 };
const BCX_POOL = {
  got: ['收到了！它好像在笑。', '又一個！耳朵越來越靈了。', '種下去，小鎮會回應喔！'],
  night: ['晚上聲音小，靠近聽。', '路燈亮起來了。'],
  bridge: ['橋下面有水聲，你聽到了嗎？', '慢慢走，橋會輕輕響。'],
  detOn: ['探測器打開了，我也豎起耳朵一起聽！', '照著方向走，就能找到聲音。'],
  idle: ['停下來，閉眼聽聽看。', '打開探測器，我陪你找。', '小鎮好安靜，去找聲音吧！'],
  tap: ['在這！我在聽。', '嘿，怎麼戳我啦～', '要一起找聲音嗎？']
};
function blipPick(key) { const L = BCX_POOL[key]; if (!L) return ''; BCX.i[key] = (BCX.i[key] || 0) + 1; return L[(BCX.i[key] - 1) % L.length]; }
function blipCtx(now, force) {
  if (!BLIP || !BLIP.obj.visible || BLIP.srv || !me || RIT.on) return '';
  if (!force && (EVC.shot || now - BCX.last < 14000)) return '';
  const moved = Math.hypot(me.x - BCX.mx, me.z - BCX.mz); if (moved > .5) { BCX.mx = me.x; BCX.mz = me.z; BCX.mvT = now; }
  const gotN = SPOT.list ? SPOT.list.filter(o => o.got).length : 0; let key = '';
  if (BCX.gotN >= 0 && gotN > BCX.gotN) key = 'got';
  else if (force) key = DET.on ? 'detOn' : 'tap';
  else if (TOD.day < .3 && !BCX.nightSaid) { BCX.nightSaid = 1; key = 'night'; }
  else if (typeof WATER !== 'undefined' && WATER.on && me.gy > .6 && hintOK() && now - BCX.bridgeSaid > 60000) { BCX.bridgeSaid = now; key = 'bridge'; }
  else if (now - BCX.mvT > 20000) { BCX.mvT = now; key = 'idle'; }
  BCX.gotN = gotN; if (!key) return ''; BCX.last = now; return blipPick(key);
}
function voiceTick() {
  if (!me) return; const now = performance.now();
  try { const q = blipCtx(now, false); if (q) { BLIP.loc = q; BLIP.locT = now; VOICE.tB = now + 1500; blipBub(); } } catch (e) {}
  if (BLIP && BLIP.obj.visible && !RIT.on) {   // Blip：離 6 公尺內，每 7 秒換一句，說 5 秒
    const d = Math.hypot(BLIP.x - me.x, BLIP.z - me.z);
    if (BLIP.srv) BLIP.loc = '';
    else if (d < 6) { if (now - VOICE.tB > 7000) { VOICE.tB = now; const L = voicePool('blip'); if (L.length) { const q = L[VOICE.bi++ % L.length]; BLIP.loc = EMBED ? q[0] : q[1]; BLIP.locT = now; if (q[2]) SPOT.heard[q[2]] = now; } } else if (BLIP.loc && now - VOICE.tB > 5000) BLIP.loc = ''; }
    else BLIP.loc = '';
    blipBub();
  }
  // [S364][S401] 靜靜聽：探測器關著時不透露聲音位置；超過 2 分鐘沒收到聲音，才「隱約」說一次方向（不給距離），每 60 秒最多一次
  { const gap = VOICE.last ? now - VOICE.last : 0; VOICE.last = now; if (TUT.on) VOICE.found = now; else if (VOICE.found && (document.hidden || gap > 5000)) VOICE.found = Math.min(now, VOICE.found + gap); }
  if (!VOICE.found) VOICE.found = now; if (!DET.on && !TUT.on && !TK.on && !EVC.shot && now - VOICE.found > HINT_WAIT && now - (VOICE.tQ || 0) > 60000) {
    let nb = null; try { const fw = new THREE.Vector3(); cam.getWorldDirection(fw); const rx = -fw.z, rz = fw.x;
      SPOT.list.forEach(o => { if (o.got || !spotAct(o)) return; const dx = o.x - me.x, dz = -(o.z - me.z), d = Math.hypot(dx, dz); if (d < 60 && (!nb || d < nb.d)) nb = { d, a: Math.atan2(dx * rx + dz * rz, dx * fw.x + dz * fw.z) }; }); } catch (e) {}
    if (nb) { const D = ['前面', '右前方', '右邊', '右後方', '後面', '左後方', '左邊', '左前方'], k = ((Math.round(nb.a / (Math.PI / 4)) % 8) + 8) % 8; VOICE.tQ = now; VOICE.nQ = now; VOICE.npc = { who: '靜靜聽', text: '隱約聽到' + D[k] + '好像有聲音。' }; }
  }
  if (VOICE.nQ && now - VOICE.nQ > 5000) { VOICE.nQ = 0; if (VOICE.npc && VOICE.npc.who === '靜靜聽') VOICE.npc = null; }
  // 青蛙：站在釣魚碼頭 7 公尺內
  let near = false; if (WATER.on && WATER.fish) for (const h of WATER.fish) { if (Math.hypot(h.x - me.x, h.z - me.z) < 7) { near = true; break; } }
  if (!near && FROG.on && Math.hypot(FROG.x - me.x, FROG.z - me.z) < 7) near = true;   /* [S2] 青蛙在場景裡有位置：靠近牠 7 公尺也念線索 */
  if (near) { if (now - VOICE.tF > 7000) { VOICE.tF = now; const L = voicePool('frog'); if (L.length) { VOICE.npc = { who: '釣魚的青蛙', text: L[VOICE.fi++ % L.length][0] }; VOICE.nT = now; } } else if (VOICE.npc && now - VOICE.tF > 5500) VOICE.npc = null; }
  else if (VOICE.npc && VOICE.npc.who === '釣魚的青蛙') VOICE.npc = null;
  /* [S57] 花店老闆（花店）與老鼠奶奶（起司屋）：靠近 7 公尺內每 7 秒換一句，說 5.5 秒 */
  [['花店老闆', 'flower', 'tR', 'ri'], ['老鼠奶奶', 'house', 'tM', 'mi']].forEach(([who, id, tk, ik]) => { const n = NPCS.find(x => x.id === id); if (!n) return; const nr = Math.hypot(n.x - me.x, n.z - me.z) < 7 && !TK.on;
    if (nr) { if (now - (VOICE[tk] || 0) > 7000) { VOICE[tk] = now; const L = npcPool(who); if (L.length) { VOICE.npc = { who, text: L[(VOICE[ik] = (VOICE[ik] || 0) + 1) % L.length][0] }; VOICE.nT = now; } } else if (VOICE.npc && VOICE.npc.who === who && now - VOICE[tk] > 5500) VOICE.npc = null; }
    else if (VOICE.npc && VOICE.npc.who === who) VOICE.npc = null; });
}
setInterval(() => { if (PAUSED) return; try { voiceTick(); } catch (e) {} }, 500);
setInterval(() => { if (PAUSED) return; try { hudSend(); } catch (e) {} }, 500);
/* ═════════ [T21] 聲音點：小鎮裡會發出聲音的光點（探測器開啟才看得到／聽得到），靠近到 radius 內交給 play.html 的調頻面板 ═════════ */
const SPOT = { cfg: null, list: [], got: {}, t: 0 };
const UNL = new Set();   /* [S77] 這一輪收集到的聲音種類（伺服器 unlock＋自己剛收的）：收到對應聲音，小鎮的事件才開始 */
const unl = (...ks) => ks.some(k => UNL.has(k));
/* [T23] 開場教學：教學中只開「一個」離玩家 10～22 公尺的教學聲音點，活動範圍限縮在它附近；做完（play.html 送 tut off）才解鎖全圖 */
const TUT = { on: false, id: '', cx: 0, cz: 0, R: 28, edgeT: 0 };
SPOT.heard = {};   /* [S57] Blip 說過哪些聲音（id→時間） */
SPOT.unl = {};   // 已跟哪些居民聊過（flower／house）；有 gate 的聲音點要聊過才出現
const spotAct = o => (!TUT.on || o.sp.id === TUT.id) && (!o.sp.gate || !!SPOT.unl[o.sp.gate]) && !(SPOT.off && SPOT.off.has(o.sp.id));   /* [P128] 今天資料不合的聲音點（伺服器 spotOff）整個休息 */
function tutBird() {   /* 教學一律用鳥聲（s01 樹梢的鳥）：不在 9～24 公尺就搬到玩家附近，已收過也重來 */
  const o = SPOT.list.find(q => q.sp.id === 's01'); if (!o || !me) return null;
  const d0 = Math.hypot(o.x - me.x, o.z - me.z);
  if (d0 < 9 || d0 > 24 || o.lost) {
    for (let i = 0; i < 240; i++) { const a = Math.random() * 6.283, r = 12 + Math.random() * 8, x = me.x + Math.cos(a) * r, z = me.z + Math.sin(a) * r; if (spotFree(x, z) && !waterBlocked(x, z)) { o.x = x; o.z = z; o.g.position.copy(U(x, 0, z)); o.shown = false; o.born = performance.now(); break; } }
  }
  o.lost = false; o.got = false; delete SPOT.got[o.sp.id]; o.clue = o.sp.clue || ''; return { o, sc: 0 };
}
function tutStart() {
  if (!me || !SPOT.list.length) { TUT.on = false; return; }
  let best = tutBird(); if (!best) SPOT.list.forEach(o => { if (o.got || bandOf(o)) return; const d = Math.hypot(o.x - me.x, o.z - me.z), sc = Math.abs(d - 14); if (d >= 9 && d <= 24 && (!best || sc < best.sc)) best = { o, sc }; });
  if (!best) SPOT.list.forEach(o => { if (o.got || bandOf(o)) return; const d = Math.hypot(o.x - me.x, o.z - me.z); if (!best || d < best.sc) best = { o, sc: d }; });
  if (!best) { TUT.on = false; return; }
  TUT.on = true; TUT.id = best.o.sp.id; TUT.cx = me.x; TUT.cz = me.z; TUT.R = Math.min(170, Math.max(26, Math.hypot(best.o.x - me.x, best.o.z - me.z) + 14, Math.hypot(BIRD_HOME.x - me.x, BIRD_HOME.z - me.z) + 10));   /* 教學範圍要含小鳥，才走得到小鳥旁邊種花 */
}
try { SPOT.got = JSON.parse(localStorage.getItem('tunein.codex') || '{}') || {}; } catch (e) {}
try { const x = new XMLHttpRequest(); x.open('GET', './sound_spots.json?' + (Date.now() / 6e4 | 0), false); x.send(); if (x.status === 200) SPOT.cfg = JSON.parse(x.responseText); } catch (e) {}
function spotRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/* [S263] 聲音點不能卡在模型裡：除了圓形／方形碰撞，再用真實網格（SOLIDS）檢查——周圍 8 個方向 1.1 公尺內（膝／腰／頭高）有牆，或腳下 2.4 公尺內有屋頂、桌面、石頭頂，就不放 */
const SPOT_DIRS = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(Math.cos(i * .7854), 0, -Math.sin(i * .7854))), SPOT_DOWN = new THREE.Vector3(0, -1, 0);
function spotClear(x, z) {
  if (!RAYON || !SOLIDS.length) return true; RAYC.near = 0; RAYC.far = 1.1;
  for (const d of SPOT_DIRS) for (const h of [.4, 1, 1.6]) { RAYC.set(new THREE.Vector3(x, h, -z), d); if (RAYC.intersectObjects(SOLIDS, false).length) return false; }
  RAYC.far = 2.4; RAYC.set(new THREE.Vector3(x, 2.4, -z), SPOT_DOWN); const hs = RAYC.intersectObjects(SOLIDS, false); return !(hs.length && hs[0].point.y > .2);
}
function spotFree(x, z) {
  for (const c of colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + 1.6) return false;
  for (const b of boxes) if (x > b.x0 - 1.6 && x < b.x1 + 1.6 && z > b.z0 - 1.6 && z < b.z1 + 1.6) return false;
  return spotClear(x, z);
}
// 聲音點依「棲地」放：鳥在樹旁、水聲在河池塘邊、鈴聲在花店旁……（hab 設定在 sound_spots.json）；找不到棲地才隨機
/* [S57] 聲音點要放在「負責說明它的 NPC」附近（sound_spots.json 的 nearNpc，預設 45 公尺），玩家問完 NPC 才走得到；Blip 以小鎮出生點為中心 */
function npcPos(name) {
  const LM = (SPOT.L && SPOT.L.landmarks) || {};
  if (name === '花店老闆') return LM.rowan ? [LM.rowan[0], LM.rowan[1]] : [-7, -9.4];
  if (name === '老鼠奶奶') return LM.mouse ? [LM.mouse[0], LM.mouse[1]] : [59, 74];
  if (name === '釣魚的青蛙') { try { if (typeof FROG !== 'undefined' && FROG.on) return [FROG.x, FROG.z]; } catch (e) {} return LM.frog ? [LM.frog[0], LM.frog[1]] : [-83.7, 25]; }
  return LM.bird ? [LM.bird[0], LM.bird[1]] : [0, 0];
}
const nearR = () => (SPOT.cfg && SPOT.cfg.nearNpc) || 45;
function nearNpc(sp, x, z) { const p = npcPos(sp.npc); return Math.hypot(x - p[0], z - p[1]) <= nearR(); }
const inTown = (sp, x, z, maxR) => Math.hypot(x, z) <= maxR || (sp.npc === '釣魚的青蛙' && nearNpc(sp, x, z));
function aroundNpc(sp, rnd) { const p = npcPos(sp.npc), a = rnd() * 6.283, r = 6 + rnd() * (nearR() - 8); return [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r]; }
function spotAnchor(hab, L, rnd) {
  const pick = a => a && a.length ? a[Math.floor(rnd() * a.length)] : null, off = (x, z, r) => { const a = rnd() * 6.283, d = r * (.7 + rnd() * .6); return [x + Math.cos(a) * d, z + Math.sin(a) * d]; };
  const LM = L.landmarks || {};
  if (hab === 'tree') { const q = pick(L.trees); if (q) return off(q[1], q[3], 2.6); }
  if (hab === 'pine') { const q = pick(L.pines); if (q) return off(q[1], q[3], 2.4); }
  if (hab === 'bench') { const q = pick(L.benches); if (q) return off(q[1], q[3], 2.2); }
  if (hab === 'stone') { const q = pick((L.stones || []).filter(s => !/Shadow/.test(s[0]))); if (q) return off(q[1], q[3], 2.2); }
  if (hab === 'bush') { const q = pick(L.flowers.filter(s => !/^Flower_s/.test(s[0]))); if (q) return off(q[1], q[3], 2.4); }
  if (hab === 'shop') { const s = LM.shop || [-3.8, 0, -1.6]; return off(s[0], s[2], 6.5); }
  if (hab === 'cheese') { const s = LM.cheese || [47.4, 0, 93.5]; return off(s[0], s[2], 7); }
  if (hab === 'water' && WATER.on) {
    if (WATER.ponds.length && rnd() < .5) { const p = pick(WATER.ponds), a = rnd() * 6.283; return [p.x + Math.cos(a) * (p.r[Math.floor(a / 6.283 * 64) % 64] + 1.4), p.z + Math.sin(a) * (p.r[Math.floor(a / 6.283 * 64) % 64] + 1.4)]; }
    const i = 1 + Math.floor(rnd() * (WATER.river.length - 2)), R = WATER.river[i], side = rnd() < .5 ? 1 : -1, n = WATER.river[i + 1], tx = n[0] - R[0], tz = n[1] - R[1], l = Math.hypot(tx, tz) || 1;
    return [R[0] + (-tz / l) * side * (R[2] + 1.5), R[1] + (tx / l) * side * (R[2] + 1.5)];
  }
  if (hab === 'bridge' && WATER.zones.length) { const z = pick(WATER.zones); return off(z.x, z.z, 3.5); }
  if (hab === 'edge') { const a = rnd() * 6.283, r = 46 + rnd() * 10; return [Math.cos(a) * r, Math.sin(a) * r]; }
  return null;
}
/* [T21d] 聲音點會「走」：存活一段時間沒被收走就消失、換地方重生；調頻失敗（play 送 spotLost）也一樣，過幾秒在別處重生。間距、存活時間、重生延遲在 sound_spots.json（gap／life／relocDelay） */
const spotPost = (o, first) => { try { api('/spot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: o.sp.id, x: +o.x.toFixed(1), z: +o.z.toFixed(1), k: o.sp.k, type: o.sp.type, first: !!first }) }); } catch (e) {} };
function spotAdopt(list) {   /* P71：以伺服器的位置為準，所有手機和 Unity 看到同一批聲音點 */
  if (!list || !SPOT.list.length) return; const now = performance.now();
  list.forEach(s => { const o = spotGet(s.id); if (!o || (TUT.on && o.sp.id === TUT.id)) return; if (o.hop || SPOTTUNE || SPOT.nid === o.sp.id || (SPOT.pend && SPOT.pend.id === o.sp.id) || now < (o.fleeAt || 0) + 3000) return;   /* [S279] 剛逃跑（或正靠近／調頻）的點不聽伺服器的舊座標：不然逃完又被拉回原位、狀態被清掉，看起來就是判定亂掉 */
  if (Math.hypot(o.x - s.x, o.z - s.z) > .8) { o.x = s.x; o.z = s.z; o.g.position.copy(U(s.x, 0, s.z)); o.shown = false; o.born = now; o.life = spotLife(); } });
}
function spotLife() { const l = (SPOT.cfg && SPOT.cfg.life) || [150, 240]; return (l[0] + Math.random() * (l[1] - l[0])) * 1000; }
function spotRelocate(o, now) {
  const C = SPOT.cfg || {}, L = SPOT.L; if (!L) return; const gap = (C.gap || 22) * .8, maxR = C.maxR || 75; let x = 0, z = 0, ok = false, generic = false;
  const far = (x, z) => SPOT.list.every(q => q === o || Math.hypot(q.x - x, q.z - z) > gap) && (!me || Math.hypot(me.x - x, me.z - z) > 25);
  for (let i = 0; i < 160 && !ok; i++) { const an = spotAnchor(o.sp.hab, L, Math.random); if (!an) break; x = an[0]; z = an[1]; ok = inTown(o.sp, x, z, maxR) && nearNpc(o.sp, x, z) && spotFree(x, z) && !waterBlocked(x, z) && far(x, z); }
  for (let i = 0; i < 300 && !ok; i++) { const an = aroundNpc(o.sp, Math.random); x = an[0]; z = an[1]; ok = spotFree(x, z) && !waterBlocked(x, z) && far(x, z); generic = true; }
  if (!ok) { o.born = now; return; }
  o.x = x; o.z = z; o.flee = 0; o.shyMax = Math.random() < .4 ? 2 : 1; o.hop = null; o.g.position.copy(U(x, 0, z)); o.lost = false; o.shown = false; o.born = now; o.life = spotLife(); o.clue = generic ? '小鎮的某處有聲音' : (o.sp.clue || '');
  if (SPOT.nid === o.sp.id) SPOT.nid = '';
  spotPost(o, false);
}
/* [S218] 聲音點「噗」地消散：一圈柔光環＋一把往外飄開的小光點（被別人收走、關探測器、換聽法時，不再瞬間消失） */
function spotPoof(o) {
  if (!o || o.got || !o.g.visible || !(o.vis > .08) || typeof mkFxSprite !== 'function') return; const now = performance.now(), p = o.g.position.clone(); p.y += 1.2;
  const base = { env: 0xFFE59A, down: 0xB7E1D1, odd: 0xFFB5C1 }[o.sp.type] || 0xFFE59A, cols = [0xFFFFFF, base, 0xFFFFFF, 0xFFE7A8];
  const r = mkFxSprite(MKFX.ring, base, 1.5); Object.assign(r.userData, { t: now, life: 650, ring: true, p0: p.clone() });
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + Math.random() * .6, v = .7 + Math.random() * .9, s = mkFxSprite(MKFX.soft, cols[i % 4], .26 + Math.random() * .22); Object.assign(s.userData, { t: now, life: 650 + Math.random() * 350, p0: p.clone(), vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: .5 + Math.random() * .8, gr: .5 }); }
}
/* [S339] 兩人抓同一顆：正在調頻的人不打斷、一樣收得到；其他人看到它被收走要知道原因 */
let SPOTTUNE_ID = ''; const SHARED = {};
function spotTakenByOther(id) {
  const o = spotGet(id); if (!o || o.got) return;
  if (SPOTTUNE && SPOTTUNE_ID === id) { SHARED[id] = 1; post({ tunein: 'spotShared', id }); return; }
  const saw = DET.on && !o.lost && (o.vis || 0) > .3; spotLost(id); if (saw) post({ tunein: 'spotGone', id });
}
function sharedRelease(id) {   /* 關掉面板或走開後保留 15 秒，還可以回來抓；超過才讓它消失 */
  clearTimeout(SHARED['t' + id]); SHARED['t' + id] = setTimeout(() => { const o = spotGet(id); if (!SHARED[id] || (SPOTTUNE && SPOTTUNE_ID === id)) return; delete SHARED[id]; if (o && !o.got) spotLost(id); }, 15000);
}
function spotLost(id) { const o = spotGet(id); if (!o || o.got) return; try { spotPoof(o); } catch (e) {} o.lost = true; o.relocAt = performance.now() + (((SPOT.cfg && SPOT.cfg.relocDelay) || 10) * 1000); o.g.visible = false; o.shown = false; SPOT.nid = ''; post({ tunein: 'spotNear', on: false, id: '', type: '', k: '' }); }
/* [S77u] 聲音點徽章貼圖（tunein/spotico/*.png，與 Unity Resources/SoundIcons 同圖）；down4→sea、odd4→odd，其他同名 */
const SPOT_ICO_REV = 7;   /* 換圖時＋1，避免手機吃到舊快取 */
const SPOT_ICO = {}, SPOT_ICO_MAP = { down4: 'sea', odd4: 'odd' };
const SPOT_BALL = {};
function spotBall(type) {   /* [S83] 聲音點：黃色實心小圓球（不透明、軟軟的、有高光與腮紅感的暖色漸層；沒有臉、沒有圖案）；類型只用底部一圈極淡的色差分 */
  if (SPOT_BALL[type]) return SPOT_BALL[type];
  const rim = { env: '#FBE6A6', down: '#CDEBDD', odd: '#FFD6DD' }[type] || '#FBE6A6', c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = 'rgba(120,80,40,.16)'; g.beginPath(); g.ellipse(128, 214, 52, 11, 0, 0, Math.PI * 2); g.fill();   // 腳下的小影子
  const b = g.createRadialGradient(104, 98, 8, 128, 124, 78); b.addColorStop(0, '#FFFEF3'); b.addColorStop(.45, '#FFF4C6'); b.addColorStop(.85, '#FFEBA8'); b.addColorStop(1, rim);
  g.fillStyle = b; g.beginPath(); g.ellipse(128, 124, 76, 70, 0, 0, Math.PI * 2); g.fill();   // 微微壓扁的 Q 彈圓
  const r = g.createRadialGradient(128, 196, 4, 128, 190, 56); r.addColorStop(0, 'rgba(255,205,160,.22)'); r.addColorStop(1, 'rgba(255,205,160,0)'); g.fillStyle = r; g.beginPath(); g.ellipse(128, 124, 76, 70, 0, 0, Math.PI * 2); g.fill();   // 底部暖色反光
  g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(98, 90, 20, 13, -.55, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(130, 74, 5, 0, Math.PI * 2); g.fill();   // 大小兩個高光
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return (SPOT_BALL[type] = tx);
}
function spotIcon(k) {
  const n = SPOT_ICO_MAP[k] || k; if (SPOT_ICO[n]) return SPOT_ICO[n];
  const t = new THREE.TextureLoader().load('./spotico/' + n + '.png?r=' + SPOT_ICO_REV, tx => { tx.needsUpdate = true; }); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (SPOT_ICO[n] = t);
}
/* [S77u] 收下聲音 → 事件就在這個聲音點發生（k → 事件種類；鳥沒有事件）；與 Unity SoundSpotView→TownReactions.SpotEvent 同規則 */
const SPOT_EV = { clock: 'morse', drop: 'bubble', frog: 'bubble', chick: 'heart', chime: 'ring', bell: 'ring', odd4: 'ring', wind: 'leaf', down4: 'ripple', owl: 'fly', cricket: 'fly', fire: 'ember' };
const SPOT_MTN = { wind: 1, bell: 1, owl: 1, down2: 1, down3: 1, odd2: 1, odd4: 1 }, SPOT_FISH = { drop: 1, frog: 1, down5: 1, odd1: 1, odd3: 1, down4: 1, sea: 1 }, SPOT_CHICK = { cricket: 1, chick: 1, chime: 1, down1: 1 }, SPOT_MUSH = { odd5: 1, clock: 1, fire: 1 };   /* [S98] 全部聲音都歸到三個既有事件：魚跳／山唱歌／小雞公雞開心 */
function spotEvent(o) {   /* [S186] 她說「種完花才發生事件」：收下聲音點時不再觸發山唱歌／魚跳／小雞／蘑菇的事件（切鏡頭、引誘、提示牌），只在聲音點冒一下小特效；事件一律由「種下聲音花」(townReact／mountainSing) 觸發 */
  const k = o.sp.k, ek = SPOT_EV[k]; if (ek) { try { evFx(ek, o.x, o.z); } catch (e) {} }
}
function buildSpots(L) {
  SPOT.L = L; const C = SPOT.cfg; if (!C || !C.spots) return; const rnd = spotRng((Math.random() * 2147483647) | 0), COL = { env: 0xFFE59A, down: 0xB7E1D1, odd: 0xFFB5C1 };
  C.spots.forEach(sp => {
    let x = 0, z = 0, ok = false;
    for (let i = 0; i < 300 && !ok; i++) { const an = spotAnchor(sp.hab, L, rnd); if (!an) break; x = an[0]; z = an[1]; ok = inTown(sp, x, z, C.maxR || 75) && nearNpc(sp, x, z) && spotFree(x, z) && !waterBlocked(x, z) && SPOT.list.every(o => Math.hypot(o.x - x, o.z - z) > (C.gap || 22)); }
    if (!ok) sp.clue = '小鎮的某處有聲音';   // 找不到符合的棲地（太遠、被擋住）就不亂給線索
    for (let i = 0; i < 400 && !ok; i++) { const an = aroundNpc(sp, rnd); x = an[0]; z = an[1]; ok = spotFree(x, z) && !waterBlocked(x, z) && SPOT.list.every(o => Math.hypot(o.x - x, o.z - z) > Math.max(12, (C.gap || 22) * .7)); }
    if (!ok) return;
    const g = new THREE.Group(), col = COL[sp.type] || 0xFFE59A, bm = (o, op) => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    /* [T21b] 聲音小精靈：圓圓軟軟的小團子（淡色身體，沒有臉），會浮動；出現時彈出來，靠近會跳 */
    const pc = new THREE.Color(col).lerp(new THREE.Color(0xFFFFFF), .45), spr = new THREE.Group(); spr.position.y = 1.2; g.add(spr);
    /* [S77u] 聲音點造型：圓形徽章＋各聲音的圖案（與 Unity SoundIcons 同一批圖）；orb 仍是 .material.color 可調色的物件，收下時照舊染成金黃 */
    const orb = new THREE.Sprite(new THREE.SpriteMaterial({ map: spotBall(sp.type), transparent: true, depthWrite: false, fog: false })); orb.scale.set(1.1, 1.1, 1); orb.renderOrder = 8; spr.add(orb);
    /* [S173] 聲音點改成真的 3D 球（以前是一張畫好的圓球貼圖，永遠是平的）：有光源方向的明暗、邊緣柔光、高光、底部暖反光；夜晚整體提亮＋邊緣光加強，晚上也看得到。orb 貼圖保留給拖尾與狀態（透明度、顏色、被拉長）使用，這裡每幀跟著它 */
    orb.visible = false;
    const bU = { uR: { value: new THREE.Color({ env: 0xFBD98A, down: 0xBFE6D4, odd: 0xFFC3CF }[sp.type] || 0xFBD98A) }, uT: { value: new THREE.Color(1, 1, 1) }, uO: { value: 1 }, uN: { value: 0 } };
    const ball3d = new THREE.Mesh(new THREE.SphereGeometry(.37, 32, 24), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: bU,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uR; uniform vec3 uT; uniform float uO; uniform float uN; varying vec3 vN; varying vec3 vV; void main(){ vec3 n = normalize(vN); vec3 L = normalize(vec3(-.4, .65, .65)); float l = dot(n, L) * .5 + .5; vec3 c = mix(uR * 1.02, vec3(1., .93, .66), smoothstep(.1, .55, l)); c = mix(c, vec3(1., .985, .88), smoothstep(.55, 1., l)); float fr = pow(1. - max(dot(n, vV), 0.), 2.4); c += fr * vec3(1., .9, .7) * (.3 + .45 * uN); float sp = pow(max(dot(reflect(-L, n), vV), 0.), 28.); c += sp * .9; c = mix(c, vec3(1., .78, .66), smoothstep(.1, -.8, n.y) * .25); c *= 1. + uN * .3; gl_FragColor = vec4(c * uT, uO); }' }));
    ball3d.renderOrder = 8; ball3d.onBeforeRender = () => { bU.uO.value = orb.material.opacity; bU.uT.value.copy(orb.material.color); bU.uN.value = Math.max(0, Math.min(1, 1 - TOD.day)); const kx = orb.scale.x / 1.15, ky = orb.scale.y / 1.15; ball3d.scale.set(kx, ky, kx); }; spr.add(ball3d);
    const trail = [0, 1].map(() => { const t = new THREE.Sprite(orb.material.clone()); t.renderOrder = 7; t.visible = false; g.add(t); return t; });   /* [S77w] 融球移動的拖尾小水球 */
    const dk = new THREE.MeshBasicMaterial({ color: 0x5A3E6B }), pk = new THREE.MeshBasicMaterial({ color: 0xFF9DB5, transparent: true, opacity: .75 });
    const eyes = new THREE.Group(); spr.add(eyes);   // 不畫臉（眼睛組留空，避免其他程式出錯）
    /* [S33] 小呆毛移除（她不要） */
    const halo = new THREE.Mesh(new THREE.SphereGeometry(.85, 18, 14), bm(0, .22)); halo.position.y = 1.2; halo.visible = false; g.add(halo);   /* [S77z] 球後面那個大光暈盤很怪 → 不畫（保留物件避免其他程式出錯） */
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .1, 6, 1, true), bm(0, 0)); beam.visible = false; g.add(beam);   // 光柱取消（太生硬）；保留欄位避免其他程式出錯
    const ringMk = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: evTex('wave'), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.rotation.x = -Math.PI / 2; m.renderOrder = 4; return m; };   /* [S86] 貼地的柔和波圈（淡黃白、有外暈），取代以前生硬的細環 */
    const ring = ringMk(); ring.position.y = .07; g.add(ring); const ring2 = ringMk(); ring2.position.y = .08; g.add(ring2);
    let glow = null; try { glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: evTex('glow'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 })); glow.scale.set(1.6, 1.6, 1); glow.renderOrder = 7; spr.add(glow); } catch (e) { glow = null; }   /* [S86] 球後面一層柔光暈（參考圖 1 的光暈感） */
    g.userData.spr = spr; g.userData.eyes = eyes;
    g.position.copy(U(x, 0, z)); g.visible = false; scene.add(g);
    SPOT.list.push({ sp, x, z, g, orb, trail, halo, beam, ring, ring2, glow, still: 0, got: !!SPOT.got[sp.id], born: performance.now(), life: spotLife(), clue: sp.clue || '' });
  });
  SPOT.list.forEach(o => spotPost(o, true));
}
const DET = { on: false, band: 0 };   // band＝聽法：0 平常聽（日常聲）／1 放慢聽（降頻聲）／2 變調聽（說不清的聲）；只聽得到目前聽法的聲音
const bandOf = o => o.sp.type === 'down' ? 1 : o.sp.type === 'odd' ? 2 : 0;   // 依 type 分聽法；探測器：手機按下才開，開了才聽得到
/* [S432] 聲音點是實體的果凍球：正面撞上會被彈開（斜斜擦過就沿著邊滑）；出現在腳邊時把 Ping 輕輕彈出去一次 */
const SPOT_R = .6, BUMP = { t0: -1e9, dur: 260, len: .8, nx: 0, nz: 0, snd: 0 };
function spotSolid(o) { return !o.got && !o.lost && !o.hop && !!o.g && o.g.visible && (o.vis || 0) > .3; }
function spotBump(vx, vz, dt) {
  const now = performance.now();
  if (now - BUMP.t0 > BUMP.dur + 90) {
    const rr = SPOT_R + PR, ml = Math.hypot(vx, vz);
    for (const o of SPOT.list) {
      if (!spotSolid(o)) { o.inside = false; continue; }
      const dx = me.x - o.x, dz = me.z - o.z, d = Math.hypot(dx, dz), over = d < rr - .03;
      if (!over) o.inside = false;
      let hit = over && !o.inside;
      if (!over && ml > 0 && Math.hypot(me.x + vx - o.x, me.z + vz - o.z) < rr + .02) hit = -(dx * vx + dz * vz) / (d * ml) > .6;
      if (!hit) continue;
      o.inside = over; o.bumpT = now; BUMP.t0 = now; BUMP.nx = d > .01 ? dx / d : -Math.sin(me.yaw); BUMP.nz = d > .01 ? dz / d : -Math.cos(me.yaw);
      if (now - BUMP.snd > 900) { BUMP.snd = now; try { sfx && sfx.hop && sfx.hop(); } catch (e) {} try { navigator.vibrate && navigator.vibrate(25); } catch (e) {} }
      break;
    }
  }
  const t = (now - BUMP.t0) / BUMP.dur; if (t < 0 || t >= 1) return null;
  const s = 2 * BUMP.len / (BUMP.dur / 1000) * (1 - t) * Math.min(dt, .05);
  return { x: BUMP.nx * s, z: BUMP.nz * s };
}
function spotGet(id) { return SPOT.list.find(o => o.sp.id === id); }
function spotSave() { try { localStorage.setItem('tunein.codex', JSON.stringify(SPOT.got)); } catch (e) {} }
/* ═════════ [P116] 收到聲音時「小鎮自己動」：以聲音點為中心，一道輕輕的彈跳波往外傳（草、花、樹、房子、Ping 依距離先後彈一下），不放任何貼圖粒子；找到越多，草越愛搖 ═════════ */
const TOWNFX = { t0: -1e9, x: 0, z: 0, n: 0 }; window.__tfx = TOWNFX;
function townCount() { try { return Math.min(7, Object.keys(SPOT.got).length); } catch (e) { return 0; } }
let EVLIFT = { until: 0 };   /* [S176] 事件播放時整個小鎮短暫提亮 */
function townGlow() { const nk = Math.min(1, Math.max(0, 1 - TOD.day)), el = Math.max(0, Math.min(1, (EVLIFT.until - performance.now()) / 1200)); return { sat: townCount() * .02, gain: nk * .55 + nk * el * .9 };   /* [S176] 夜晚整體提亮（只有晚上）；事件中再多提亮 */ }
function townCelebrate(o, now) { TOWNFX.amp = 1; TOWNFX.t0 = now; TOWNFX.x = o.g.position.x; TOWNFX.z = o.g.position.z; }
/* [S411] Ping 的彈跳：整隻一起拉長壓扁（逐零件在 Shader 裡變形會讓眼睛、耳機跟身體分開） */
function pingBounce(o) {
  const g = o && o.obj, u = g && g.userData; if (!u || !u.inner) return; const B = UN.uBn.value; let bw = 0;
  if (B.w > 0) { const bd = Math.hypot(g.position.x - B.x, g.position.z - B.y), ph = B.z * 9 - bd; if (ph > 0 && ph < 5) bw = Math.min(1, Math.sin(ph / 5 * Math.PI) * Math.exp(-bd * (B.w > 1.5 ? .02 : .06)) * B.w); }
  u.inner.scale.set(u.is * (1 - bw * .08), u.is * (1 + bw * .14), u.is * (1 - bw * .08));
}
function townFxFrame(now, dt) {
  if (TOWNFX.fin && now >= TOWNFX.nx && me) { TOWNFX.nx = now + 2400; TOWNFX.t0 = now; TOWNFX.x = me.x; TOWNFX.z = me.z; TOWNFX.amp = 2.4; }   /* [P131] 結局合奏：同 Unity，每 2.4 秒從自己腳下一道大彈跳波 */
  const age = (now - TOWNFX.t0) / 1000, B = UN.uBn.value; if (age < 0 || age > 3.6) { if (B.w !== 0) B.set(0, 0, -99, 0); return; }
  B.set(TOWNFX.x, TOWNFX.z, age, Math.max(0, 1 - age / 3.6) * (TOWNFX.amp || 1));
}
function spotTake(id) {
  const o = spotGet(id); if (!o || o.got) return; o.hop = null; o.got = true; o.tk = performance.now(); VOICE.found = o.tk; SPOT.got[id] = Date.now(); spotSave(); try { if (o.sp && o.sp.k) UNL.add(o.sp.k); } catch (e) {}
  try { townCelebrate(o, performance.now()); } catch (e) { console.error('townCelebrate', e); }
  try { detAnim(me && me.obj, 'found'); } catch (e) {} DF.pulse = 1;   /* [S205] 收下聲音：Ping 轉一圈→開心 */
  try { spotEvent(o); } catch (e) {}   /* [S77u] 事件從聲音點發生 */
  try { cueFireAt(o.x, o.z); } catch (e) {}   /* [S14] 收到聲音：提示魚在附近河面跳一下慶祝 */   /* [P113] 收到聲音：小鎮整個反應 */
  post({ tunein: 'spotGot', id, n: Object.keys(SPOT.got).length, total: SPOT.list.length });
  try { api('/spotgot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, pid: PID }) }); } catch (e) {}
}
function spotReset() { VOICE.found = performance.now(); SPOT.unl = {}; SPOT.got = {}; SPOT.heard = {}; spotSave(); SPOT.list.forEach(o => { o.got = false; o.lost = true; o.relocAt = performance.now() + 400; o.hop = null; o.flee = 0; o.shown = false; o.seenOn = false; o.born = performance.now(); }); SPOT.nid = ''; }   /* [S77z11] 新的一輪：全部換新地方（以前原地復活，像是又出現同一個） */
/* [S77w] 聲音怕生：探測器找到它之後，Ping「跑」著靠近（4.6 公尺內）它會嚇一跳、蹦蹦跳開（最多 3 次，之後累了不跑）；用「走」的慢慢靠近就不會嚇到它。Unity 讀伺服器位置，同步看到它跳開 */
let SPOTTUNE = false;   /* [S199] 正在「讓聲音變清楚」＝已經抓住它，不准再逃 */
const SHY_MAX = 1;   /* [S77z10] 只躲一次：以前最多 3 次，玩家追著跳來跳去、重複調頻，不知道為什麼 */
/* [S77y] 回報「這個聲音點被我的探測器偵測到了」給伺服器：大螢幕（Unity）只畫被偵測到的點 */
const seenPost = (o, on) => { try { api('/spotseen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: o.sp.id, pid: PID, on: on ? 1 : 0, x: +o.x.toFixed(1), z: +o.z.toFixed(1), k: o.sp.k, type: o.sp.type }) }); } catch (e) {} };   /* [S262] 一併回報位置，Unity 同步 */
/* [S203] 聲音點接近判斷改良：①「走得到」＝玩家到聲音點的直線上沒有水（橋除外）、沒有大型建築／牆；隔著河、牆的不算靠近、也不會逃  ②逃跑距離 6.5→4.6 m、要朝它走滿 0.25 秒才逃（路過不算）  ③靠近／離開要持續一小段時間才切換（不閃）  ④它在跳走的 1.1 秒內保持原狀態 */
const FLEE_D = 4.6, REACH_BOX = 1.5;
/* [S275] 聲音點逃跑規則（判定）：
   ① 每顆聲音點出生時隨機決定「怕生程度」shyMax：60% 只躲 1 次、40% 躲 2 次（第 2 次跳得比較短）。
   ② 只有「玩家還在追」才逃：探測器開著、朝它走滿 0.25 秒、距離 < 4.6 m、走得到。
   ③ 玩家已經進入「靠近」(3.5 m 內，或手機已顯示可調頻／正在調頻) ＝ 抓住了，一律不再逃。
   ④ 逃跑中 (hop) 與跳完後 1.6 秒內不會再逃。 */
function catchR(o, R) { return o.flee > 0 ? 5 : R; }   /* [S338] 逃過一次的聲音：5 公尺就能抓（原 3.5） */
function spotCaught(o, d) { return SPOTTUNE || d < 3.5 || SPOT.nid === o.sp.id || (SPOT.pend && SPOT.pend.id === o.sp.id); }
function shyLeft(o) {
  /* [S330] 第一顆不逃；超過 90 秒沒收到新聲音，也不再逃 */
  { const c = Object.keys(SPOT.got || {}).length, n = performance.now(); if (c !== SPOT.easeN) { SPOT.easeN = c; SPOT.easeT = n; } if (!c || n - SPOT.easeT > 90000) return false; }
  return !(o.flee > 0); }   /* [S338] 一律只逃一次：逃過＝累了，下次靠近就抓得到 */
function spotReach(ox, oz) {
  /* [S316] 靠近了收不到：原本只檢查「Ping 腳下→聲音點」一條直線，擦到房子角、河灣就判成走不到（永遠不跳調頻）。現在直線被擋時，再試從身體左右各 1.3 公尺出發的兩條線，任一條通就算走得到；2.4 公尺內一律算走得到 */
  const dx = ox - me.x, dz = oz - me.z, d = Math.hypot(dx, dz); if (d < 2.4) return true;
  const line = (sx, sz) => { const ex = ox - sx, ez = oz - sz, l = Math.hypot(ex, ez), n = Math.ceil(l / .5);
    for (let i = 1; i < n; i++) { const t = i / n, x = sx + ex * t, z = sz + ez * t;
      if (waterBlocked(x, z)) return false;
      for (const b of boxes) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && Math.min(b.x1 - b.x0, b.z1 - b.z0) > REACH_BOX) return false; }
    return true; };
  if (line(me.x, me.z)) return true;
  const px = -dz / d * 1.3, pz = dx / d * 1.3;
  for (const k of [1, -1]) { const sx = me.x + px * k, sz = me.z + pz * k; if (!waterBlocked(sx, sz) && !boxes.some(b => sx > b.x0 && sx < b.x1 && sz > b.z0 && sz < b.z1) && line(sx, sz)) return true; }
  return false;
}
function hopB(t) {   /* [S274] 逃跑節奏：三拍「咻—停、咻—停、咻」，每拍先衝後頓（原本一路慢下來的單一曲線） */
  const u = Math.min(.9999, Math.max(0, t)) * 3, i = Math.floor(u), f = u - i, m = Math.min(1, f / .62), e = 1 - Math.pow(1 - m, 3);
  return { e: (i + e) / 3, v: f < .62 ? Math.pow(1 - m, 2) : 0, h: f < .62 ? Math.sin(m * Math.PI) : 0 };
}
function spotHop(o, now) {
  const C = SPOT.cfg || {}, maxR = C.maxR || 75; let ax = o.x - me.x, az = o.z - me.z; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
  for (let i = 0; i < 16; i++) {
    const ang = (Math.random() - .5) * (i < 9 ? 1.4 : 3.6), c = Math.cos(ang), sn = Math.sin(ang), dx = ax * c - az * sn, dz = ax * sn + az * c, dist = ((o.flee || 0) >= 1 ? 3.5 : 6) + Math.random() * 4, x = o.x + dx * dist, z = o.z + dz * dist;
    const dpl = Math.hypot(x - me.x, z - me.z); if (dpl < FLEE_D + 2.4 || dpl > 12) continue;   /* [S279] 落點離玩家 7～12 m：不會逃到旁邊就又「靠近」，也不會逃出探測範圍(14 m)消失 */
    if (!(inTown(o.sp, x, z, maxR) && spotFree(x, z) && !waterBlocked(x, z) && spotReach(x, z))) continue;   /* [S274] 逃到的地方玩家一定要走得到（隔河／牆就不跳），否則靠近了也收不到 */
    o.hop = { x0: o.x, z0: o.z, t0: now, dur: 1600 }; o.x = x; o.z = z; o.flee = (o.flee || 0) + 1; o.fleeAt = now + 1600; o.shown = true; o.t0 = now - 800;
    try { sfx && sfx.hop && sfx.hop(); } catch (e) {} spotPost(o, false); post({ tunein: 'spotHop', id: o.sp.id }); return true; }
  o.fleeAt = now + 1500; return false;
}
/* [S438] 最後一道防線：探測器沒開，畫面上就不准有聲音點（收下那 1.5 秒的動畫除外）。抓到就藏起來並回報 */
function spotGuard(now) {
  if (DET.on) return;
  for (const o of SPOT.list) {
    if (!o.g.visible || (o.got && o.tk && now - o.tk < 1600)) continue;
    o.g.visible = false; o.vis = 0; o.shown = false;
    if (now - (spotGuard.at || 0) > 5000) { spotGuard.at = now; post({ tunein: 'ballLeak', id: o.sp.id, got: o.got ? 1 : 0 }); }
  }
}
function spotFrame(now) {
  const C = SPOT.cfg; if (!C || !SPOT.list.length || !me) return; const R = C.radius || 3.5; let best = null;
  SPOT.list.forEach(o => {
    if (!spotAct(o)) { o.g.visible = false; o.shown = false; o.born = now; o.vis = 0; if (o.seenOn) { o.seenOn = false; seenPost(o, 0); } return; }
    if (o.lost) { if (now >= o.relocAt) spotRelocate(o, now); else { o.g.visible = false; return; } }
    else if (!o.got && !TUT.on && now - o.born > o.life && Math.hypot(o.x - me.x, o.z - me.z) > 30) spotRelocate(o, now);   /* 沒人收的聲音點：消失、換地方 */
    const d = Math.hypot(o.x - me.x, o.z - me.z), H = (C.hear || 14), tk = o.got && o.tk && (now - o.tk) < 1500, on0 = DET.on && !o.got && d < (o.shown ? H + 2.5 : H) && bandOf(o) === DET.band;
    if (on0) o.onT = now; const show = tk || (DET.on && (on0 || (o.shown && o.onT && now - o.onT < 350)));   /* [S432] 探測器沒開一律不顯示（原本關掉後的 0.35 秒緩衝會讓球又閃回來，大螢幕也跟著出現） */   /* P70：邊界遲滯＋離開後多留 0.35 秒，聲音點不會在範圍邊緣閃現 */
    if (show && !o.got) { o.offT = 0; if (!o.seenOn || now - o.seenAt > 1500) { o.seenOn = true; o.seenAt = now; seenPost(o, 1); } } else if (o.seenOn) { if (!o.offT) o.offT = now; if (now - o.offT > 1500) { o.seenOn = false; o.offT = 0; seenPost(o, 0); } }   /* [S172] 邊界附近來回走：「看見／看不見」要離開 1.5 秒才回報，大螢幕不會一直重播出現動畫 */
    /* [S77y] 出現／消失動畫：出現＝由地面鼓成球（變透明→實體、彈兩下）；消失＝像融球一樣壓扁、沉進地面、淡出 */
    { const vt = o.vt || now; o.vt = now; const dtv = Math.min(100, now - vt); o.vis = Math.max(0, Math.min(1, (o.vis == null ? 0 : o.vis) + (show ? dtv / 450 : -dtv / 420))); }
    if (o.got && !tk) o.vis = 0;   /* [S439] 收下的種子動畫播完就結束；原本球會再冒出來淡出 0.4 秒（探測器已自動關掉，看起來像自己跑出來） */
    if (!show && o.vis <= 0) { o.g.visible = false; o.shown = false; return; }
    o.g.visible = true;
    if (tk) {   /* [T21c] 收下的瞬間：小精靈縮成一顆金黃色種子，往上飄、消失（種子進口袋） */
      const t = (now - o.tk) / 1500; o.orb.material.opacity = 1 - Math.pow(Math.max(0, (t - .4) / .6), 1.5); const sp2 = o.g.userData.spr; sp2.scale.setScalar(1.45 * (1 - t * .72)); sp2.position.y = 1.2 + t * 1.8 + Math.sin(t * 22) * .05; o.g.userData.eyes.visible = t < .2;
      o.orb.material.color.lerp(new THREE.Color(0xFFFFFF), .25);   /* [S217] 原本染成深金黃(E8C47A)很髒 → 回到球原本的淡色，邊飄邊淡出 */ o.halo.material.opacity = .22 * (1 - t); o.ring.material.opacity = 0; o.ring2.material.opacity = 0; if (o.glow) o.glow.material.opacity = .4 * (1 - t); return; }
    const headOn = DET.on && me.moving && SM.f > .2 && d > .01 && ((o.x - me.x) * Math.sin(me.yaw) + (o.z - me.z) * Math.cos(me.yaw)) / d > .82;   /* [S77z9] 「正面衝過來」＝朝著它走、且它在正前方約 35° 內。（以前用「跑」判斷，但探測器開著時不能跑，所以永遠不會逃） */
    if (d < R + 2.6) { if (now - (o.rchT || 0) > 120) { o.rchT = now; o.rch = spotReach(o.x, o.z); } } else o.rch = true;   /* [S203] 走得到嗎（每 0.12 秒算一次，只算近的） */
    o.hoT = headOn ? (o.hoT || now) : 0; const headOk = headOn && now - o.hoT > 250;   /* [S203] 朝它走滿 0.25 秒才算「衝過來」 */
    if (show && !o.hop && !o.got && !SPOTTUNE && headOk && o.rch !== false && d < FLEE_D && shyLeft(o) && !spotCaught(o, d) && now > (o.fleeAt || 0)) spotHop(o, now);
    const near = Math.max(0, Math.min(1, 1 - d / H)), pu = (now / 900 + o.x) % 1;
    if (!o.shown) { o.shown = true; o.t0 = now; if (now - (o.fxAt || 0) > 9000) { o.fxAt = now; try { evFx('appear', o.x, o.z); } catch (e) {} } } const age = (now - o.t0) / 1000, pop = age < .7 ? 1 + Math.sin(Math.min(1, age / .7) * Math.PI * 2.2) * Math.exp(-age * 4) * .6 - Math.exp(-age * 6) : 1;   // 彈出來：由小變大、彈兩下
    const spr = o.g.userData.spr, hop = d < catchR(o, R) ? Math.abs(Math.sin(now / 260)) * .35 : 0;   // 靠近就開心地跳
    spr.position.y = 1.2 + Math.sin(now / 520 + o.x) * .12 + hop; spr.scale.setScalar(Math.max(.01, pop) * 1.45 * (1 + (d < R ? .12 : 0))); spr.scale.y *= 1 - hop * .12; spr.rotation.z = Math.sin(now / 700 + o.z) * .12;
    spr.rotation.y = Math.atan2(cam.position.x - o.g.position.x, cam.position.z - o.g.position.z); o.g.userData.eyes.scale.y = (now % 3200) < 140 ? .1 : 1;   // 面向鏡頭、偶爾眨眼
    { const w = Math.sin(now / 330 + o.x * 1.7) * .045; spr.scale.x *= 1 + w; spr.scale.y *= 1 - w; }   /* [S77w] 果凍般軟軟地呼吸 */
    if (o.bumpT && now - o.bumpT < 460) { const u = (now - o.bumpT) / 460, k = Math.sin(u * Math.PI * 3) * (1 - u) * .32; spr.scale.x *= 1 + k; spr.scale.y *= 1 - k; }   /* [S432] 被撞到：Q 彈抖兩下 */
    if (headOn && !spotCaught(o, d) && d < 10 && shyLeft(o) && !o.hop) spr.rotation.z += Math.sin(now / 38) * .16;   /* [S77w] 看到你跑過來會發抖（預告它要跳走） */
    if (o.hop) {   /* [S77w] 融球式逃跑：像水銀／史萊姆一樣貼地流過去——先被拉長（往移動方向）、拖出兩顆越來越小的水球、最後縮回圓球 */
      const H = o.hop, t = (now - H.t0) / H.dur, OS = 1.15;
      if (t >= 1) { o.hop = null; o.g.position.copy(U(o.x, 0, o.z)); o.orb.scale.set(OS, OS, 1); o.orb.material.rotation = 0; o.trail.forEach(q => { q.visible = false; }); }
      else {
        const hb = hopB(t), e = hb.e, px = H.x0 + (o.x - H.x0) * e, pz = H.z0 + (o.z - H.z0) * e; o.g.position.copy(U(px, 0, pz));
        const fw = new THREE.Vector3(); cam.getWorldDirection(fw); const rt = new THREE.Vector3(-fw.z, 0, fw.x).normalize(), ff = new THREE.Vector3(fw.x, 0, fw.z).normalize(), dd = U(o.x, 0, o.z).sub(U(H.x0, 0, H.z0));
        let sx = dd.dot(rt), sy = -dd.dot(ff) * .45; if (sx < 0) { sx = -sx; sy = -sy; }
        const sp0 = hb.v, st = 1 + .95 * sp0, th = 1 / Math.sqrt(st);
        o.orb.material.rotation = Math.atan2(sy, sx); o.orb.scale.set(OS * st, OS * th, 1);
        spr.position.y += hb.h * .35 - .25 * sp0; 
        o.trail.forEach((q, i) => {
          const tt = t - (i + 1) * .09, f = hopB(tt).e, vis = tt > 0 && t < .97; q.visible = vis; if (!vis) return;
          const qx = H.x0 + (o.x - H.x0) * f, qz = H.z0 + (o.z - H.z0) * f, w = U(qx, 0, qz); q.position.set(w.x - o.g.position.x, spr.position.y - .05 * i, w.z - o.g.position.z);
          const ss = OS * (.78 - .24 * i) * (1 - Math.pow(t, 2.2)); q.scale.set(ss * (1 + .3 * sp0), ss * (1 - .1 * sp0), 1); q.material.rotation = o.orb.material.rotation; q.material.opacity = .9;
        });
      }
    }
    if (o.glow) o.glow.material.opacity = (.42 + .12 * Math.sin(now / 420 + o.x)) * (o.vis * o.vis * (3 - 2 * o.vis));
    { const vv = o.vis, ee = vv * vv * (3 - 2 * vv); o.orb.material.opacity = ee; if (vv < 1) { const k2 = .2 + .8 * ee; spr.scale.x *= k2 * (1 + (1 - ee) * .45); spr.scale.y *= k2 * (.35 + .65 * ee); spr.position.y -= (1 - ee) * .95; } }
    o.halo.scale.setScalar(1 + Math.sin(now / 380 + o.z) * .12 + (d < R ? .4 : 0)); o.halo.material.opacity = .02 + near * .05;
    o.beam.material.opacity = .12 + near * .3; o.ring.scale.setScalar(1 + pu * 2.2); o.ring.material.opacity = (1 - pu) * .75; const p2 = (pu + .5) % 1; o.ring2.scale.setScalar(1 + p2 * 2.2); o.ring2.material.opacity = (1 - p2) * .5;
    if (o.vis < 1) { const ee = o.vis * o.vis * (3 - 2 * o.vis); o.halo.material.opacity *= ee; o.ring.material.opacity *= ee; o.ring2.material.opacity *= ee; }
    if (show && !o.hop && !o.got && (o.rch !== false || SPOT.nid === o.sp.id || (o.flee > 0 && d < R)) && d < catchR(o, R) + (SPOT.nid === o.sp.id ? 1.8 : 0) && (!best || d - (SPOT.nid === o.sp.id ? 3 : 0) < best.e)) best = { d, e: d - (SPOT.nid === o.sp.id ? 3 : 0), id: o.sp.id, type: o.sp.type, k: o.sp.k };   /* [S172] 遲滯：進到 3.5 m 才算靠近，要走出 5.3 m 才算離開（原本剛好站在邊界，一直開開關關像當機） */
  });
  { const want = DET.on && best ? best.id : '', holdHop = SPOT.nid && SPOT.list.some(q => q.hop && q.sp.id === SPOT.nid);
    if (holdHop || want === SPOT.nid) SPOT.pend = null;
    else if (!DET.on) { SPOT.pend = null; SPOT.nid = ''; post({ tunein: 'spotNear', on: false, id: '', type: '', k: '' }); try { detAnim(me && me.obj, 'end'); } catch (e) {} }
    else { const P = SPOT.pend; if (!P || P.id !== want) SPOT.pend = { id: want, t: now }; else if (now - P.t >= (want ? 150 : 450)) { SPOT.pend = null; SPOT.nid = want; post({ tunein: 'spotNear', on: !!want, id: want, type: best ? best.type : '', k: best ? best.k : '' }); try { detAnim(me && me.obj, want ? 'hold' : 'end'); } catch (e) {} } } }   /* [S203] 靠近要站穩 0.15 秒、離開要超過 0.45 秒才切換；它跳走的 1.1 秒內不變 */
}
/* [S376] 教學邊界：一排浮在草地上的半透明小泡泡，快走到邊界才淡淡浮出來（大小兩組＝只畫 2 次，手機不吃力） */
const TRING = { m: null };
function tringTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const f = g.createRadialGradient(32, 32, 6, 32, 32, 29); f.addColorStop(0, 'rgba(255,255,255,.08)'); f.addColorStop(.75, 'rgba(255,255,255,.38)'); f.addColorStop(1, 'rgba(255,255,255,.7)');
  g.fillStyle = f; g.beginPath(); g.arc(32, 32, 29, 0, 6.29); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(22, 21, 7, 4.5, -.7, 0, 6.29); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function tringMake() {
  const map = tringTex(), tint = [new THREE.Color('#FFD3E6'), new THREE.Color('#CDECFF'), new THREE.Color('#FFFFFF')];
  return [{ n: 20, size: .68, off: 0 }, { n: 19, size: .38, off: .5 }].map(q => {
    const geo = new THREE.BufferGeometry(), col = new Float32Array(q.n * 4);
    for (let i = 0; i < q.n; i++) { const e = (i - (q.n - 1) / 2) / (q.n / 2), c = tint[(i + (q.off ? 1 : 0)) % 3]; col.set([c.r, c.g, c.b, Math.max(0, 1 - e * e)], i * 4); }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(q.n * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const m = new THREE.Points(geo, new THREE.PointsMaterial({ map, size: q.size, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    m.frustumCulled = false; m.renderOrder = 6; scene.add(m); return { m, n: q.n, off: q.off };
  });
}
setInterval(() => {
  try {
    const dx = me && TUT.on ? me.x - TUT.cx : 0, dz = me && TUT.on ? me.z - TUT.cz : 0, d = Math.hypot(dx, dz), near = me && TUT.on ? Math.min(1, (d - (TUT.R - 11)) / 7) : 0;
    if (!(near > 0) || document.hidden) { if (TRING.m) TRING.m.forEach(q => { q.m.visible = false; }); return; }
    if (!TRING.m) TRING.m = tringMake();
    const a0 = Math.atan2(dx, dz), step = 1.5 / TUT.R, t = performance.now() / 1000;
    TRING.m.forEach(q => {
      const p = q.m.geometry.attributes.position, base = Math.round(a0 / step);   /* 角度對齊固定格子：玩家走動時泡泡待在原地，不跟著滑 */
      for (let i = 0; i < q.n; i++) {
        const k = base + i - (q.n >> 1), a = (k + q.off) * step, h = ((k * 37 + (q.off ? 11 : 0)) % 7 + 7) % 7 / 7, r = TUT.R + (h - .5) * .8, x = TUT.cx + Math.sin(a) * r, z = TUT.cz + Math.cos(a) * r;
        const v = U(x, groundY(x, z) + (q.off ? .75 + h * .7 : .3 + h * .3) + Math.sin(t * 1.5 + k * 1.7 + q.off * 4) * .12, z); p.setXYZ(i, v.x, v.y, v.z);
      }
      p.needsUpdate = true; q.m.material.opacity = near * .85; q.m.visible = true;
    });
  } catch (e) {}
}, 66);
window.__spot = { SPOT, DET, TUT, WATER, waterDist, onBridge, waterBlocked, spotReach, boxes, get SM() { return SM; }, get me() { return me; } };
function sndSend() {
  if (!DET.on) DET.lock = '';
  const l = [];
  for (const k in plantObjs) { const q = plantObjs[k], key = sndKey(q.p.tr); if (!key || (q.p.pub === 0 && q.p.pid !== PID)) continue; const [wx, wz] = mapToWorld(q.p.x, q.p.y), d = Math.hypot(wx - me.x, wz - me.z), g = Math.pow(Math.max(0, 1 - d / 45), 2); if (g > .02) l.push({ id: 'pl_' + k, k: key, g: +g.toFixed(2), d }); }
  if (DET.on) {
    const H = (SPOT.cfg && SPOT.cfg.hear) || 14, fw = new THREE.Vector3(); cam.getWorldDirection(fw); const rx = -fw.z, rz = fw.x, rl = Math.hypot(rx, rz) || 1;
    /* [S398] 同時聽到兩個聲音：鎖定一個。已經在收音範圍的優先；否則指最近的，另一個要再近 3 公尺以上才換 */
    { let near = null, cur = null, held = false;
      SPOT.list.forEach(o => { if (o.got || !spotAct(o) || bandOf(o) !== DET.band) return; const d = Math.hypot(o.x - me.x, o.z - me.z); if (!near || d < near.d) near = { o, d }; if (o.sp.id === DET.lock) cur = { d }; if (o.sp.id === SPOT.nid) held = true; });
      DET.lock = held ? SPOT.nid : cur && cur.d - near.d < 3 ? DET.lock : near ? near.o.sp.id : ''; }
    SPOT.list.forEach(o => {
      if (o.got || !spotAct(o) || bandOf(o) !== DET.band) return; const dx = o.x - me.x, dz = -(o.z - me.z), d = Math.hypot(dx, dz), Ha = H * 1.7, tt = Math.max(0, 1 - d / Ha), g = tt > 0 ? .05 + 1.1 * tt * tt : 0; if (g <= .02) return;
      const pan = d < .5 ? 0 : Math.max(-1, Math.min(1, ((dx * rx + dz * rz) / rl) / d));
      l.push({ id: 'sp_' + o.sp.id, k: o.sp.k, g: +g.toFixed(2), d, pan: +pan.toFixed(2), lp: Math.round(500 + Math.max(0, 1 - d / H) * 9000), lk: o.sp.id === DET.lock ? 1 : 0 });
    });
  }
  if (DET.on) {   // 探測器提示：最近那個還沒收的聲音點，方向（相對鏡頭，右為正）與距離
    let nb = null; const fw2 = new THREE.Vector3(); cam.getWorldDirection(fw2); const rx2 = -fw2.z, rz2 = fw2.x;
    SPOT.list.forEach(o => { if (o.got || !spotAct(o) || bandOf(o) !== DET.band) return; const dx = o.x - me.x, dz = -(o.z - me.z), d = Math.hypot(dx, dz); if (o.sp.id === DET.lock) nb = { d, shy: (o.flee || 0) > 0 ? 2 : shyLeft(o) ? 1 : 0, clue: o.clue || o.sp.clue || '', ang: Math.atan2(dx * rx2 + dz * rz2, dx * fw2.x + dz * fw2.z) }; });
    const tPost = performance.now(); if (tPost - (DET.pt || 0) >= 220) { DET.pt = tPost;   /* [S97] 探測資訊每 0.12 秒送一次（以前每幀送，還每幀重算 5 次清單，手機走路會抖） */
    post({ tunein: 'detInfo', bn: [0, 1, 2].map(b => SPOT.list.filter(o => !o.got && spotAct(o) && bandOf(o) === b).length), locked: TUT.on ? 0 : SPOT.list.filter(o => !o.got && o.sp.gate && !SPOT.unl[o.sp.gate]).length, left: SPOT.list.filter(o => !o.got && spotAct(o)).length, d: nb ? Math.round(nb.d) : -1, shy: nb ? nb.shy : 0, ang: nb ? +nb.ang.toFixed(2) : 0, clue: nb ? nb.clue : '' }); }
  }
  l.sort((a, b) => a.d - b.d); post({ tunein: 'snd', list: l.slice(0, 8).map(({ id, k, g, pan, lp, lk }) => pan !== undefined ? { id, k, g, pan, lp, lk } : { id, k, g }) });
}
addEventListener('message', e => { const d = e.data; if (!d) return; if (d.tunein === 'tuning') { SPOTTUNE = !!d.on; if (SPOTTUNE) SPOTTUNE_ID = d.id || SPOT.nid; else if (SHARED[SPOTTUNE_ID]) sharedRelease(SPOTTUNE_ID); if (SPOTTUNE) SPOT.list.forEach(o => { if (o.hop) { o.hop = null; try { o.g.position.copy(U(o.x, 0, o.z)); o.trail.forEach(q => { q.visible = false; }); } catch (e) {} } });   /* [S279] 中斷逃跑時，畫面位置對齊判定位置 */ } if (d.tunein === 'det') { DET.on = !!d.on; if (!DET.on) SPOT.list.forEach(o => { try { spotPoof(o); } catch (e) {} o.g.visible = false; o.vis = 0; o.shown = false; o.onT = 0; if (o.seenOn) { o.seenOn = false; seenPost(o, 0); } }); sndSend(); } if (d.tunein === 'band') { DET.band = d.v | 0; SPOT.list.forEach(o => { try { spotPoof(o); } catch (e) {} o.g.visible = false; o.shown = false; o.vis = 0; if (o.seenOn) { o.seenOn = false; seenPost(o, 0); } }); sndSend(); } if (d.tunein === 'spotTake') { delete SHARED[d.id]; spotTake(d.id); } if (d.tunein === 'spotLost') spotLost(d.id); if (d.tunein === 'unlock') { SPOT.unl = {}; (d.ids || []).forEach(k => { SPOT.unl[k] = 1; }); }
  if (d.tunein === 'birdMark') { BMARK.on = !!d.on; BMARK.who = d.who || ''; if (!BMARK.on && BIRD_LBL) BIRD_LBL.visible = false; return; } if (d.tunein === 'appearGo') { appearGo = true; ownTryAppear(); return; } if (d.tunein === 'tut') { if (d.on) { appearGo = true; ownTryAppear(); if (!spawned) return; tutStart(); } else TUT.on = false; post({ tunein: 'tutState', on: TUT.on }); } });

/* ═════════ [T11] 小鳥事件（Unity BirdArrival）：種下「鳥叫」→ 鏡頭切到降落點、星星特效、兩隻小鳥飛下來 ═════════ */
const PARTY = { on: false, tm: [], list: [], n: 0, wide: false };   /* [S436] 小鎮大合奏（聲音找齊後的收尾） */
const BIRD_HOME = { x: 1.84, z: .2 };   // Bird_Fin 在場景裡的位置（朝向 180°）
const B = { partner: null, flock: [], t0: 0, phase: 0, stars: [], done: false, pg: null, want: 0, next: null, tier: 1, go: [] };
/* [S397] 事件升級：同一類聲音「種對地方」第 1／3／5 次 → 三級。次數直接從伺服器的花清單算（每輪自動歸零，中途加入的人也算得出來） */
const EVUP = { bird: 0, chick: 0, fish: 0 };
const CHKX = { list: [], want: 0, until: 0, face: null };   // 院子裡多出來的小雞
const FSHX = { pool: null, run: [] };                       // 跟著跳的魚
const BIRD_SKY = { dx: 3, dz: 1, r: 2.6, y: 3.8 };          // 第 3 級整群繞圈：中心相對鴿子原位（往花店外側）
const BIRD_SPOTS = [[-1.4, -.6], [1.4, -.6], [-2.5, -1.7], [2.5, -1.5], [-1.1, -2.5], [1.2, -2.4]];
function starTex() {
  const cols = ['#FA96CD', '#BAE6FD', '#FEF3C9'], out = [];
  cols.forEach(col => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 128); [[0, .6], [.25, .32], [.5, .13], [.75, .03], [1, 0]].forEach(s => gr.addColorStop(s[0], 'rgba(' + parseInt(col.slice(1, 3), 16) + ',' + parseInt(col.slice(3, 5), 16) + ',' + parseInt(col.slice(5, 7), 16) + ',' + s[1] + ')'));
    g.fillStyle = gr; g.fillRect(-128, -128, 256, 256);
    const path = () => { g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 29 : 57, a = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.lineJoin = 'round'; };
    path(); g.lineWidth = 35; g.strokeStyle = '#F26DB5'; g.stroke(); g.fillStyle = '#F26DB5'; g.fill();
    path(); g.lineWidth = 20; g.strokeStyle = col; g.stroke(); g.fillStyle = col; g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; out.push(t);
  });
  return out;
}
let STAR_T = null;
function buildBirds() {
  if (!M.bird1) return; const p = actor('bird1'); p.add(shadowDisc(.5)); p.traverse(m => { if (m.isSkinnedMesh) m.castShadow = false; }); p.position.copy(U(BIRD_HOME.x, 0, BIRD_HOME.z)); p.rotation.y = 0; scene.add(p); B.partner = p;
  const col = { x: BIRD_HOME.x, z: BIRD_HOME.z, r: .5 }; colliders.push(col);
  B.pg = { obj: p, x: BIRD_HOME.x, z: BIRD_HOME.z, col, wait: 1.5, tg: null, spd: .45, flap: 0, landed: true };
}
function birdSpawn(side) {
  const b = actor('bird2'), sd = shadowDisc(.45); b.add(sd); b.traverse(m => { if (m.isSkinnedMesh) m.castShadow = false; }); b.visible = false; scene.add(b); birdActs(b);
  return { obj: b, sd, side, x: BIRD_HOME.x + side * 4, z: BIRD_HOME.z - 1, col: null, fl: null, wait: 2, tg: null, spd: .6, flap: 0, landed: false };
}
/* [S440] Bird_FlyIn 只有 1.96 秒，動畫裡還自帶「從高處、後方滑下來」的位移；整段循環會讓鳥飛到一半跳回高處重飛（跳針）。拆成兩段、位移固定在落地點，位置一律交給程式路徑：
   birdFlap＝前 1 秒拍翅膀（可循環）；birdLand＝後 1 秒收翅降落（只播一次，剛好在著地時播完） */
let BIRD_CLIPS = null;
function birdActs(o) {
  const u = o.userData, A = u.acts; if (!A || !A.clip || !u.mixer) return;
  if (!BIRD_CLIPS) {
    const c = A.clip.getClip().clone();
    c.tracks.forEach(t => { if (!/Root\.position$/.test(t.name)) return; const v = t.values, n = v.length, x = v[n - 3], y = v[n - 2], z = v[n - 1]; for (let i = 0; i < n; i += 3) { v[i] = x; v[i + 1] = y; v[i + 2] = z; } });
    BIRD_CLIPS = { fly: THREE.AnimationUtils.subclip(c, 'birdFlap', 0, 25, 24), land: THREE.AnimationUtils.subclip(c, 'birdLand', 24, 48, 24) };
  }
  A.fly = u.mixer.clipAction(BIRD_CLIPS.fly); A.land = u.mixer.clipAction(BIRD_CLIPS.land); A.land.setLoop(THREE.LoopOnce, 1); A.land.clampWhenFinished = true;
  A.wing = A.fly;   // 已經在場的鳥回應時原地拍翅膀
}
function birdLandSpot(i) {
  const o = BIRD_SPOTS[i % BIRD_SPOTS.length];
  for (const [dx, dz] of [[0, 0], [.8, 0], [-.8, 0], [0, -.8], [0, .8], [1.3, -1.2], [-1.3, -1.2]]) { const x = BIRD_HOME.x + o[0] + dx, z = BIRD_HOME.z + o[1] + dz; if (blipOpen(x, z, .35) && (!me || Math.hypot(me.x - x, me.z - z) > 1.6)) return [x, z]; }
  return [BIRD_HOME.x + o[0], BIRD_HOME.z + o[1]];
}
function birdPlay(f, k) {
  const u = f.obj.userData, A = u.acts; if (u.cur === k || !A[k]) return;
  const a = A[k], p = A[u.cur]; a.reset().play(); if (p && p !== a) a.crossFadeFrom(p, .25, false); u.cur = k;
}
function birdColDrop(f) { if (!f.col) return; const i = colliders.indexOf(f.col); if (i >= 0) colliders.splice(i, 1); f.col = null; }
function birdLanded(f) {
  f.fl = null; f.landed = true; f.tg = null; f.wait = 1 + Math.random() * 2.5;
  f.obj.visible = true; f.obj.position.copy(U(f.x, 0, f.z)); f.obj.rotation.y = 0; if (f.sd) f.sd.visible = true; birdPlay(f, 'idle');
  if (!f.col && f !== B.pg) { f.col = { x: f.x, z: f.z, r: .4 }; colliders.push(f.col); }
}
function birdTakeOff(f, now, delay, circle, sx, sy, sz, ex, ez, i) {
  birdColDrop(f); f.landed = false; f.tg = null;
  f.fl = { t0: now + delay, dur: circle ? 3800 : 2400, circle, sx, sy, sz, ex, ez, th: Math.PI * .5 + i * 1.05, on: false };
}
function birdFly(f, now) {
  const F = f.fl, k = (now - F.t0) / F.dur; if (k < 0) return false;
  if (!F.on) { F.on = true; F.s0 = f.obj.scale.x; F.pop = F.sy > .5; if (F.pop) f.obj.rotation.y = Math.PI - Math.atan2(F.ex - F.sx, F.ez - F.sz); }   // 天上新來的鳥：一出現就朝飛行方向
  birdPlay(f, F.dur - (now - F.t0) <= 960 ? 'land' : 'fly');
  const e = Math.min(1, k), ease = F.circle ? e * e * (3 - 2 * e) : 1 - (1 - e) * (1 - e), sm = (a, b, v) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
  const w = F.circle ? sm(0, .3, e) * (1 - sm(.7, 1, e)) : 0, wy = F.circle ? sm(0, .12, e) * (1 - sm(.85, 1, e)) : 0;   // 先升高再往外、先回到上方再降落，才不會穿過矮牆
  let x = F.sx + (F.ex - F.sx) * ease, z = F.sz + (F.ez - F.sz) * ease, y = F.sy * (1 - ease) * (1 - ease);
  if (w) { const th = F.th + e * Math.PI * 2, ox = BIRD_HOME.x + BIRD_SKY.dx + Math.cos(th) * BIRD_SKY.r, oz = BIRD_HOME.z + BIRD_SKY.dz + Math.sin(th) * BIRD_SKY.r; x += (ox - x) * w; z += (oz - z) * w; }
  if (wy) y += (BIRD_SKY.y - y) * wy;
  const dx = x - f.x, dz = z - f.z, dtf = Math.min(.1, (now - (F.last || now)) / 1000); F.last = now;   // [S440] 轉向用漸進的（以前起飛、落地那一格會瞬間轉 50～170 度）
  let ty = f.obj.rotation.y; if (e > .72) ty = 0; else if (dx * dx + dz * dz > 1e-6) ty = Math.PI - Math.atan2(dx, dz);   // 最後一段轉回正面再著地
  const dr = Math.atan2(Math.sin(ty - f.obj.rotation.y), Math.cos(ty - f.obj.rotation.y)); f.obj.rotation.y += dr * Math.min(1, dtf * 9);
  if (F.pop) f.obj.scale.setScalar(F.s0 * Math.min(1, .15 + (now - F.t0) / 300));   // 新鳥 0.3 秒內長出來，不是突然冒出
  if (f.sd) f.sd.visible = y < .6;   // 影子圓片跟著鳥身，飛高時先收起來
  f.x = x; f.z = z; f.obj.position.copy(U(x, y, z)); f.obj.visible = true;
  if (e >= 1) { f.x = F.ex; f.z = F.ez; birdLanded(f); return true; }
  return false;
}
/* 走動：花店附近挑一個走得到的點 → 走過去 → 停一下。不穿過模型，也不往玩家身上走 */
function birdOpen(x, z, self) {
  for (const c of colliders) if (c !== self.col && c.r > 0 && Math.hypot(c.x - x, c.z - z) < c.r + .25) return false;
  for (const b of boxes) if (x > b.x0 - .3 && x < b.x1 + .3 && z > b.z0 - .3 && z < b.z1 + .3) return false;
  return !waterBlocked(x, z);
}
function birdPath(f, tx, tz) {
  const d = Math.hypot(tx - f.x, tz - f.z), n = Math.max(1, Math.ceil(d / .35)), stuck = !birdOpen(f.x, f.z, f);   // 腳下被種花蓋住時，前 1 公尺先放行才走得出來
  for (let i = 1; i <= n; i++) { if (stuck && d * i / n < 1) continue; if (!birdOpen(f.x + (tx - f.x) * i / n, f.z + (tz - f.z) * i / n, f)) return false; }
  return true;
}
function birdStep(f, dt, now, rad) {
  if (f.wait > 0) { f.wait -= dt; birdPlay(f, f.flap > now && f.obj.userData.acts.wing ? 'wing' : 'idle'); return; }
  if (!f.tg) {
    for (let i = 0; i < 10 && !f.tg; i++) { const a = Math.random() * 6.283, r = .6 + Math.random() * (rad - .6), tx = BIRD_HOME.x + Math.cos(a) * r, tz = BIRD_HOME.z + Math.sin(a) * r;
      if (Math.hypot(tx - f.x, tz - f.z) > .7 && birdPath(f, tx, tz)) f.tg = [tx, tz]; }
    if (!f.tg) { f.wait = 1; return; }
  }
  const dx = f.tg[0] - f.x, dz = f.tg[1] - f.z, d = Math.hypot(dx, dz);
  if (d < .15) { f.tg = null; f.wait = 1.2 + Math.random() * 3; return; }
  const st = Math.min(d, f.spd * dt), nx = f.x + dx / d * st, nz = f.z + dz / d * st;
  if (me && Math.hypot(me.x - nx, me.z - nz) < 1.5 && Math.hypot(me.x - nx, me.z - nz) < Math.hypot(me.x - f.x, me.z - f.z)) { f.tg = null; f.wait = .4; return; }
  if (!birdOpen(nx, nz, f) && birdOpen(f.x, f.z, f)) { f.tg = null; f.wait = .6; return; }
  f.x = nx; f.z = nz; birdPlay(f, 'walk'); f.obj.position.copy(U(f.x, groundY(f.x, f.z), f.z));
  let dr = Math.PI - Math.atan2(dx, dz) - f.obj.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); f.obj.rotation.y += dr * Math.min(1, dt * 8);
}
function birdWalkOne(f, dt, now, rad) {
  if (f.fl) birdFly(f, now); else if (f.landed) birdStep(f, Math.min(dt, .1), now, rad);
  if (f.col) { f.col.x = f.x; f.col.z = f.z; }
  if (f.obj.visible && f.obj.userData.mixer && f.obj.position.distanceToSquared(cam.position) < 2500) f.obj.userData.mixer.update(dt);   // 遠處不更新動畫（省手機效能）
}
function birdWalkFrame(dt, now) {
  if (B.pg) birdWalkOne(B.pg, dt, now, B.done && !TUT.on && !B.phase ? 7 : 1.8);   // 平常只在花店旁小範圍走；鳥事件後走更遠
  for (const f of B.flock) birdWalkOne(f, dt, now, B.phase ? 3 : 7);
}
function birdTrigger(mine) {
  if (!M.bird2) return; const tier = evTier('bird');
  if (PARTY.on) mine = false;   /* [S436] 大合奏中鏡頭歸合奏管 */
  if (B.phase) { if (tier > B.tier) B.next = { mine: mine || !!(B.next && B.next.mine) }; return; }   // 正在演：級數變高就排下一場
  const want = tier * 2, old = B.flock.slice(), grew = old.length < want, again = !grew && !(mine && !B.mineShown);   /* [S439] 同 Unity：鳥變多才飛下來，不每種一株就重播 */
  if (again) for (const f of [B.pg, ...B.flock]) if (f && f.landed && !f.fl) { f.tg = null; f.wait = 3; f.flap = performance.now() + 3000; }   // 已經在場的鳥原地拍翅膀回應
  if (again && !mine) return;
  B.done = true; B.t0 = performance.now(); B.phase = 1; B.tier = tier; B.mine = mine; STAR_T = STAR_T || starTex();
  for (let i = old.length; i < want; i++) B.flock.push(birdSpawn(i % 2 ? 1 : -1));
  B.go = again ? [] : grew && tier < 3 ? B.flock.filter(f => !f.landed) : B.flock.slice();   // 新鳥飛下來；第一次到第 3 級整群繞一圈
  if (mine) B.mineShown = true;
  if (mine) {
    /* [P121] 只看正面：鏡頭一律站在小鳥正前方（小鳥朝 Unity -z），被擋住就小角度偏一點，不再從側面或後面拍 */
    const big = tier === 3 && !again, lx = BIRD_HOME.x + (big ? 1.8 : 0), lz = BIRD_HOME.z + (big ? .5 : 0);
    let cx = lx, cz = lz - (big ? 10.5 : 6.5), ok = false;
    for (const dist of big ? [10.5, 9, 7.5] : [6.5, 5.2, 4]) { for (const ang of [0, .3, -.3, .55, -.55]) {
      const x = lx + Math.sin(ang) * dist, z = lz - Math.cos(ang) * dist;
      if (spotFree(x, z) && !rayBlocked(x, z, lx, lz)) { cx = x; cz = z; ok = true; break; } } if (ok) break; }
    shot = { p: U(cx, big ? 3.4 : 2.3, cz), l: U(lx, big ? 2.3 : 1.25, lz), cine: true, until: B.t0 + (again ? 4500 : big ? 9200 : 8900) };
  }
}
/* 中途加入：直接把已經來過的鳥放在地上，不重播演出 */
function birdRestore() {
  if (!B.want || B.phase || !M.bird2 || !B.pg) return;
  for (let i = B.flock.length; i < B.want; i++) { const f = birdSpawn(i % 2 ? 1 : -1); [f.x, f.z] = birdLandSpot(i); birdLanded(f); B.flock.push(f); }
  B.tier = B.want / 2; B.done = true; B.want = 0;
}
const BMARK = { on: false, t: 0, vis: null };
const TDIR = { t: 0, on: false };
function dirAng(x, z) {   /* [S335] 目標在鏡頭前方的幾度：0 前、90 右、±180 後 */
  const f = cam.getWorldDirection(cam.position.clone()), v = U(x, 0, z).sub(U(me.x, 0, me.z));
  return Math.round(Math.atan2(v.z * f.x - v.x * f.z, v.x * f.x + v.z * f.z) * 180 / Math.PI);
}
function tutDirFrame(now) {   /* [S334] 教學聲音點不在畫面裡時，告訴網頁它在左邊還是右邊 */
  if (now - TDIR.t < 150) return; TDIR.t = now;
  const o = TUT.on && me && !cineOn ? SPOT.list.find(q => q.sp.id === TUT.id && !q.got) : null;
  if (!o) { if (TDIR.on) { TDIR.on = false; post({ tunein: 'tutDir', vis: true }); } return; }
  TDIR.on = true; cam.updateMatrixWorld();
  const p = U(o.x, 1.2, o.z), rel = p.clone().applyMatrix4(cam.matrixWorldInverse), v = p.clone().project(cam), d = Math.hypot(me.x - o.x, me.z - o.z);
  post({ tunein: 'tutDir', vis: d < 6 || (rel.z < 0 && Math.abs(v.x) < .85 && Math.abs(v.y) < .9), ang: dirAng(o.x, o.z), dist: Math.round(d) });
}
function birdMarkFrame(now) {
  if (!BMARK.on || cineOn || !me) return;
  if (BMARK.who === 'owner') {   // [S48] 教學第一步：指向花店老闆（只在畫面邊緣給方向＋距離；老闆進畫面或走近 8 公尺就收起）
    const on = NPCS.find(x => x.id === 'flower'); if (!on || now - BMARK.t < 150) return; BMARK.t = now;
    const p0 = U(on.x, 2.3, on.z), d0 = Math.hypot(me.x - on.x, me.z - on.z); cam.updateMatrixWorld();
    const rel0 = p0.clone().applyMatrix4(cam.matrixWorldInverse), v0 = p0.clone().project(cam);
    if (!FOUND.done.owner && d0 < 10) {
      const w = U(on.x, 4.2, on.z); if (on.m) { on.m.getWorldPosition(w); w.y += .9; }
      const q = w.clone().project(cam);
      if (rel0.z < 0 && (d0 < 5 || (Math.abs(q.x) < .85 && Math.abs(q.y) < .92))) foundShow('owner', '找到花店老闆了！', w, on.x, on.z, now);
    }
    post({ tunein: 'birdDir', vis: d0 < 8 || (rel0.z < 0 && Math.abs(v0.x) < .85 && Math.abs(v0.y) < .85), ang: dirAng(on.x, on.z), dist: Math.round(d0), who: '老闆' }); return;
  }
  const p = U(BIRD_HOME.x, 2.3, BIRD_HOME.z), dist = Math.hypot(me.x - BIRD_HOME.x, me.z - BIRD_HOME.z);
  if (now - BMARK.t < 150) return; BMARK.t = now;
  cam.updateMatrixWorld(); const rel = p.clone().applyMatrix4(cam.matrixWorldInverse), v = p.clone().project(cam);
  const vis = rel.z < 0 && Math.abs(v.x) < .85 && Math.abs(v.y) < .85;
  if (!FOUND.done.bird && vis && dist < 13) foundShow('bird', '找到小鳥了！', U(BIRD_HOME.x, 2.9, BIRD_HOME.z), BIRD_HOME.x, BIRD_HOME.z, now);
  post({ tunein: 'birdDir', vis, ang: dirAng(BIRD_HOME.x, BIRD_HOME.z), dist: Math.round(dist) });
}
/* [S373] 找到重要角色：頭上跳出「找到○○了！」名牌＋提示音（每次開頁各一次） */
const FOUND = { done: {}, cur: null };
function foundShow(key, text, pos, x, z, now) {   /* [S380] 畫面上不再跳名牌：文字交給下方任務卡，3D 裡只在腳下擴散一圈光環指出是誰 */
  if (FOUND.done[key]) return; FOUND.done[key] = 1; foundEnd();
  const rings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.8, 48), new THREE.MeshBasicMaterial({ color: '#FFE27A', transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.copy(U(x, .14, z)); m.renderOrder = 3; scene.add(m); return m; });
  FOUND.cur = { key, rings, t0: now }; post({ tunein: 'found', who: key });
}
function foundEnd() { const f = FOUND.cur; if (!f) return; f.rings.forEach(m => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }); FOUND.cur = null; }
function foundFx(now) {
  const f = FOUND.cur; if (!f) return; const t = now - f.t0; if (t > 2800 || cineOn) { foundEnd(); return; }
  f.rings.forEach((m, i) => { const q = (t - i * 450) / 1900, on = q > 0 && q < 1; m.visible = on; if (!on) return; m.scale.setScalar(1 + q * .7); m.material.opacity = (1 - q) * .95; });
}
let BIRD_LBL = null;
function birdLabel(until) {
  if (!BIRD_LBL) {
    const c = document.createElement('canvas'); c.width = 320; c.height = 96; const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.96)'; g.strokeStyle = '#3E2A5A'; g.lineWidth = 5; g.beginPath(); g.roundRect(6, 6, 308, 62, 31); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(144, 68); g.lineTo(160, 90); g.lineTo(176, 68); g.closePath(); g.fillStyle = 'rgba(255,255,255,.96)'; g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.96)'; g.fillRect(150, 62, 20, 8);
    g.fillStyle = '#3E2A5A'; g.font = '700 32px "Noto Sans TC",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('小鳥在這裡', 160, 38);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    BIRD_LBL = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); BIRD_LBL.scale.set(2.2, .66, 1); BIRD_LBL.renderOrder = 14; scene.add(BIRD_LBL);
  }
  BIRD_LBL.position.copy(U(BIRD_HOME.x, 2.9, BIRD_HOME.z)); BIRD_LBL.visible = true; BIRD_LBL.userData.until = until;
}
function birdFx(now) {
  foundFx(now);
  if (BIRD_LBL && BIRD_LBL.visible && now > BIRD_LBL.userData.until) BIRD_LBL.visible = false;
  birdRestore();
  if (!B.phase) return; const t = (now - B.t0) / 1000;
  if (B.phase === 1 && t > 1.3) {   // 星星環
    B.phase = 2; post({ tunein: 'snd', ev: 'bird' });
    for (let i = 0; i < 15; i++) { const big = i < 7, ci = big ? i % 3 : (Math.random() * 3) | 0, s = new THREE.Sprite(new THREE.SpriteMaterial({ map: STAR_T[ci], transparent: true, depthTest: false })), a = Math.random() * 6.283, life = 2.4 * (.85 + Math.random() * .15); s.renderOrder = 12;
      s.userData = { a, big, d: big ? 0 : .14, life, r0: Math.sqrt(Math.random()) * .9, sp: 3.83 * (.3 + Math.random() * .9), sz: big ? .76 + Math.random() * .33 : .29 + Math.random() * .21, rot0: (Math.random() - .5) * .7, w: (Math.random() - .5) * 1.6 }; s.visible = false; scene.add(s); B.stars.push(s); }
  }
  if (B.phase >= 2) {
    const fp = U(BIRD_HOME.x, 0, BIRD_HOME.z), fwd = new THREE.Vector3(); cam.getWorldDirection(fwd); const right = new THREE.Vector3().crossVectors(fwd, cam.up).normalize(), ts = t - 1.3;
    const SZC = [[0, 0], [.12, 1.4], [.26, 1], [.4, 1.12], [.52, .96], [.75, 1], [1, .7]], szAt = k => { for (let j = 1; j < SZC.length; j++) if (k <= SZC[j][0]) { const a = SZC[j - 1], b = SZC[j]; return a[1] + (b[1] - a[1]) * (k - a[0]) / (b[0] - a[0]); } return .7; };
    const DK = k => k <= .35 ? 1.4 * k - 1.2143 * k * k : .3412 + .55 * (k - .35) - .3308 * (k - .35) * (k - .35);
    B.stars.forEach(s => { const u = s.userData, tt = ts - u.d, k = tt / u.life; if (k <= 0 || k >= 1) { s.visible = false; return; } s.visible = true;
      const r = u.r0 + u.sp * u.life * DK(k), up = .589 * tt * tt;
      s.position.copy(fp).addScaledVector(right, Math.cos(u.a) * r).add(new THREE.Vector3(0, 2 + Math.sin(u.a) * r + up, 0)); s.scale.setScalar(Math.max(.01, u.sz * 1.8 * szAt(k))); s.material.rotation = u.rot0 + u.w * tt; s.material.opacity = k < .45 ? 1 : 1 - (k - .45) / .55; });
  }
  if (B.phase === 2 && t > 2.3) {
    B.phase = 3; const circle = B.tier === 3 || B.go.every(f => f.landed);
    B.go.forEach((f, i) => {
      const n = B.flock.indexOf(f), [ex, ez] = birdLandSpot(n);
      if (f.landed) birdTakeOff(f, now, i * 180, circle, f.x, 0, f.z, ex, ez, i);
      else birdTakeOff(f, now, i * 260, B.tier === 3, BIRD_HOME.x + f.side * (4 + (n >> 1)), 6, BIRD_HOME.z - 1, ex, ez, i);
    });
    if (B.tier === 3 && B.pg) { B.pg.tg = null; B.pg.wait = 3.5; B.pg.flap = now + 3500; }   // 灰鴿子在地上拍翅膀回應
    if (B.tier > 1 && B.go.length) rxSay([B.tier === 3 ? '整群鳥都來了！' : '鳥群變多了！'], BIRD_HOME.x, BIRD_HOME.z, true);
  }
  if (B.phase === 3 && B.flock.every(f => !f.fl)) { B.phase = 4; B.tEnd = now; }
  if (B.phase === 4 && now - B.tEnd > 2000) { B.phase = 0; B.stars.forEach(s => scene.remove(s)); B.stars = []; const nx = B.next; B.next = null; if (nx) birdTrigger(nx.mine); }
}
B.reset = () => {
  B.done = false; B.phase = 0; B.next = null; B.want = 0; B.tier = 1; B.go = []; B.mineShown = false; B.stars.forEach(s => scene.remove(s)); B.stars = [];
  B.flock.forEach(f => { birdColDrop(f); scene.remove(f.obj); }); B.flock = []; shot = null; if (BIRD_LBL) BIRD_LBL.visible = false;
  const p = B.pg; if (p) { p.x = BIRD_HOME.x; p.z = BIRD_HOME.z; p.tg = null; p.wait = 1.5; p.flap = 0; p.col.x = p.x; p.col.z = p.z; p.obj.position.copy(U(p.x, 0, p.z)); p.obj.rotation.y = 0; birdPlay(p, 'idle'); }
  EVUP.bird = EVUP.chick = EVUP.fish = 0; try { evExtraReset(); } catch (e) {}
};

/* ═════════ [S397] 事件升級：小雞變多、魚接力跳 ═════════ */
function evTier(cat) { const n = EVUP[cat] || 0; return n >= 5 ? 3 : n >= 3 ? 2 : 1; }
function evCount(list) {
  let bird = 0, chick = 0, fish = 0;
  for (const p of list) {
    const tr = String(p.tr || ''); if (/鳥/.test(tr)) { bird++; continue; }
    const c = rxCat(tr); if (c !== 'chick' && c !== 'fish') continue;
    try { const [x, z] = mapToWorld(p.x, p.y); if (c === 'chick') { if (Math.hypot(x - CHKL.home[0], z - CHKL.home[1]) <= RX_RANGE.chick + 5) chick++; } else if (rxFind('fish', x, z).inr.length) fish++; } catch (e) {}
  }
  EVUP.bird = bird; EVUP.chick = chick; EVUP.fish = fish;
  CHKX.want = chick >= 5 ? 6 : chick >= 3 ? 3 : 0;
}
function chickCenter() { let c = null; ACT.map.forEach(o => { if (o.k === 'rooster' && o.init) c = [o.g.position.x, -o.g.position.z]; }); return c || CHKL.home; }
/* [S433] 小雞／公雞用雞.blend 的真動畫（待機／走路／開心跳／沒精神）＋表情（只動眼睛、嘴、呆毛、雞冠、肉垂），和 Unity ChickenAnimDriver 同一套規則 */
const CHK_FACES = ['Happy', 'Tired', 'Sleepy', 'Sad', 'Surprised', 'Wink', 'Angry'];
function chickRig(o, root, clips) {
  const by = n => clips.find(a => a.name === n);
  o.mixer = new THREE.AnimationMixer(root); o.chk = true; o.hs = 0; o.cur = ''; o.face = {}; o.fsave = [];
  ['Idle', 'Walk', 'Happy', 'Tired'].forEach(n => { const c = by(n); if (c) o.acts[n.toLowerCase()] = o.mixer.clipAction(c); });
  const rest = new Map();
  CHK_FACES.forEach(n => {
    const c = by('Face_' + n); if (!c) return; const ch = [];
    c.tracks.forEach(tr => {
      const p = THREE.PropertyBinding.parseTrackName(tr.name), nd = root.getObjectByName(p.nodeName); if (!nd || !/^(Beak|Tuft|Eye_?[LR]$|Comb|Wattle)/.test(p.nodeName)) return;
      if (!rest.has(nd)) rest.set(nd, { p: nd.position.clone(), q: nd.quaternion.clone(), s: nd.scale.clone() }); const r = rest.get(nd), v = tr.values;
      if (p.propertyName === 'position') { const d = new THREE.Vector3(v[0], v[1], v[2]).sub(r.p); if (d.lengthSq() > 1e-12) ch.push({ nd, k: 'p', d }); }
      else if (p.propertyName === 'quaternion') { const d = r.q.clone().invert().multiply(new THREE.Quaternion(v[0], v[1], v[2], v[3])); if (Math.abs(d.w) < .99999) ch.push({ nd, k: 'q', d }); }
      else if (p.propertyName === 'scale') { const d = new THREE.Vector3(v[0] / r.s.x, v[1] / r.s.y, v[2] / r.s.z); if (Math.abs(d.x - 1) + Math.abs(d.y - 1) + Math.abs(d.z - 1) > .005) ch.push({ nd, k: 's', d }); }
    });
    o.face[n] = ch;
  });
}
function chickFaceName(o, hp, now) {
  const tap = now - (o.tapT || -1e9), by = now - (o.wbT || -1e9);
  if (tap < 2000 && o.tapC >= 3) return 'Angry';      /* 6 秒內連戳 3 下 */
  if (tap < 700 || by < 700) return 'Surprised';      /* 被戳、玩家突然靠過來 */
  if (tap < 1900) return 'Wink';
  if (hp) return 'Happy';
  if ((o.hs | 0) === 2) return 'Tired';
  if (RAIN.on || (WEA.cur && WEA.cur.rain > .15)) return 'Sad';
  if (UN.uNight.value > .6 && !o.mv) return 'Sleepy';
  return '';
}
function chickAnim(o, hp, dt, now, draw) {
  const A = o.acts, want = hp ? 'happy' : o.mv ? 'walk' : (o.hs | 0) === 2 ? 'tired' : 'idle';
  if (want !== o.cur && A[want]) { const nx = A[want], pv = A[o.cur]; nx.reset().play(); if (pv) nx.crossFadeFrom(pv, want === 'happy' ? .12 : .25, false); o.cur = want; }
  if (A.walk) A.walk.timeScale = Math.min(1.8, Math.max(.6, o.spd || 1));   /* 腳步快慢跟著移動速度（同 Unity matchWalkSpeed） */
  if (!draw) return;
  for (const f of o.fsave) { if (f.k === 'p') f.nd.position.copy(f.v); else if (f.k === 'q') f.nd.quaternion.copy(f.v); else f.nd.scale.copy(f.v); }   /* 先還原上一幀的表情，再讓動畫更新，避免越疊越歪 */
  o.fsave.length = 0; o.mixer.update(dt);
  for (const c of o.face[chickFaceName(o, hp, now)] || []) {
    const t = c.k === 'p' ? c.nd.position : c.k === 'q' ? c.nd.quaternion : c.nd.scale; o.fsave.push({ nd: c.nd, k: c.k, v: t.clone() });
    if (c.k === 'p') t.add(c.d); else t.multiply(c.d);
  }
}
function chickExtraAdd() {
  const i = CHKX.list.length, c = chickCenter(), o = actSpawn(['chick']); if (!o) return false;
  let x = c[0], z = c[1];
  for (let k = 0; k < 14; k++) { const a = .5 + i * Math.PI / 3 + k * .45, r = 2.1 + (i % 2) * .9 + (k > 6 ? .7 : 0), tx = c[0] + Math.cos(a) * r, tz = c[1] + Math.sin(a) * r; if (blipOpen(tx, tz, .35)) { x = tx; z = tz; break; } if (!k) { x = tx; z = tz; } }
  let s = .44 / o.gh; ACT.map.forEach(q => { if (q.k === 'chick' && q.init) s = q.g.scale.x; });
  o.x = x; o.z = z; o.s = s; o.born = performance.now(); o.ph = -i * .9;
  o.g.position.copy(U(x, groundY(x, z), z)); o.g.scale.setScalar(.01); o.g.visible = true;
  o.g.rotation.y = CHKX.face ? Math.PI - Math.atan2(CHKX.face[0] - x, CHKX.face[1] - z) : Math.PI - Math.atan2(c[0] - x, c[1] - z);
  o.col.x = x; o.col.z = z; o.col.r = .3; CHKX.list.push(o);
  try { pokeFx(U(x, .5, z), 'chick', false); } catch (e) {}
  return true;
}
function chickDrop() { const o = CHKX.list.pop(); if (!o) return; scene.remove(o.g); const i = colliders.indexOf(o.col); if (i >= 0) colliders.splice(i, 1); }
/* 小雞事件：第 2 級多幾隻；第 3 級全部照位置排順序跳（波浪） */
function chickUp(wx, wz, rr) {
  CHKX.until = performance.now() + 10000; CHKX.face = [wx, wz];
  const c = chickCenter(), wave = evTier('chick') === 3, all = [];
  ACT.map.forEach(o => { if (o.chk && Math.hypot(o.g.position.x - wx, -o.g.position.z - wz) <= rr) all.push(o); });
  CHKX.list.forEach(o => { o.g.rotation.y = Math.PI - Math.atan2(wx - o.x, wz - o.z); all.push(o); });
  all.forEach(o => { o.hsAt = 0; });
  if (wave) { all.sort((a, b) => Math.atan2(-a.g.position.z - c[1], a.g.position.x - c[0]) - Math.atan2(-b.g.position.z - c[1], b.g.position.x - c[0])); all.forEach((o, i) => { o.hsAt = performance.now() + i * 220; }); }   /* [S433] 一隻接一隻：同 Unity ChickenFamily.Wave（每隻晚 0.22 秒起跳） */
}
function chickExtraFrame(dt, now) {
  if (CHKX.list.length > CHKX.want) chickDrop();
  else if (CHKX.list.length < CHKX.want && now > (CHKX.next || 0)) { CHKX.next = now + (chickExtraAdd() ? 220 : 1500); }
  for (const o of CHKX.list) {
    const q = Math.min(1, (now - o.born) / 450), pop = q < 1 ? 1 + 2.7 * Math.pow(q - 1, 3) + 1.7 * Math.pow(q - 1, 2) : 1; o.g.scale.setScalar(Math.max(.01, o.s * pop));
    const hp = now < CHKX.until && !(now < o.hsAt);
    o.g.position.y = groundY(o.x, o.z);
    if (o.chk) chickAnim(o, hp, dt, now, o.g.position.distanceToSquared(cam.position) < 2500);
  }
}
function fishPool() {
  if (FSHX.pool) return FSHX.pool;
  const src = FISH.list.find(f => !f.cue && f.jump); if (!src) return null;
  FSHX.pool = [0, 1, 2].map(() => {
    const ud = src.g.userData; let g; src.g.userData = {}; try { g = SkeletonUtils.clone(src.g); } finally { src.g.userData = ud; }
    g.traverse(o => { if (o.isMesh) { const old = o.material; o.material = unityMat(P_FISH, { map: old.map || null, color: new THREE.Color(1, 1, 1), transparent: false, opacity: 1, depthWrite: true }); o.renderOrder = 3; o.frustumCulled = false; } });
    g.visible = false; g.scale.set(1, 1, 1); scene.add(g); const mx = new THREE.AnimationMixer(g), jp = mx.clipAction(src.jump.getClip()); jp.setLoop(THREE.LoopOnce, 1); jp.clampWhenFinished = true;
    return { g, mx, jp };
  });
  return FSHX.pool;
}
/* 第 2 級：原本那條跳完，前後再接 2 條；第 3 級：最後多一條大魚。位置要在水裡、避開橋 */
function fishShow(tier) {
  if (tier < 2) return; const p = fishPool(); if (!p) return;
  const t0 = FISH.jt, x0 = FISH.jx, z0 = FISH.jz, tx = FISH.jtx || 0, tz = FISH.jtz || 1, wy = FISH.list[0].wy;
  const inW = (x, z, m) => waterDist(x, z) < -m && !(WATER.hz || []).some(b => Math.hypot(x - b.x, z - b.z) < Math.max(b.hx, b.hz) + 2);
  const spec = [[450, -1.8, 1], [900, 1.8, 1]]; if (tier === 3) spec.push([1600, 0, 2.1]);
  FSHX.run.forEach(r => { r.f.g.visible = false; });
  FSHX.run = spec.map(([d, off, s], i) => { let x = x0 + tx * off, z = z0 + tz * off; if (!inW(x, z, .35)) { x = x0; z = z0; } return { f: p[i], t0: t0 + d, x, z, tx, tz, s, wy, dur: s > 1 ? 2100 : 1500, st: 0 }; });
}
function fishShowFrame(dt, now) {
  if (!FSHX.run.length) return; let live = 0;
  for (const r of FSHX.run) {
    const k = (now - r.t0) / r.dur, g = r.f.g; if (k < 0) { live++; continue; } if (k >= 1) { g.visible = false; continue; } live++;
    if (!r.st) { r.st = 1; g.scale.setScalar(r.s); r.f.jp.reset(); r.f.jp.timeScale = r.f.jp.getClip().duration / (r.dur / 1000); r.f.jp.play(); }
    const len = 1.8 * r.s, base = r.wy - .8 * r.s, top = r.wy + (r.s > 1 ? 2.6 : 1.5), x = r.x + r.tx * len * (k - .5), z = r.z + r.tz * len * (k - .5);
    g.position.set(x, base + (top - base) * Math.sin(k * Math.PI), -z); g.rotation.set((k - .5) * 1.4, Math.atan2(r.tx, -r.tz), 0, 'YXZ'); g.visible = !!WATER.on; r.f.mx.update(dt);
    if (r.st === 1 && k >= .14) { r.st = 2; splashBurst(x, r.wy, -z, true); fishSnd(x, z, .6); }
    if (r.st === 2 && k >= .84) { r.st = 3; splashBurst(x, r.wy, -z, true); fishSnd(x, z, 1); }
  }
  if (!live) FSHX.run = [];
}
function evExtraReset() {
  CHKX.want = 0; CHKX.until = 0; CHKX.face = null; while (CHKX.list.length) chickDrop();
  FSHX.run.forEach(r => { r.f.g.visible = false; }); FSHX.run = [];
}

/* ═════════ [T12] 太陽雨（Unity TownReactions）：白色短雨絲、輕微斜、落地冒水波圈，天色不變暗 ═════════ */
const RAIN = { on: false, t0: 0, mesh: null, rings: [], ri: 0 };
function buildRain() {
  const N = 900, pos = new Float32Array(N * 12), cor = new Float32Array(N * 8), idx = new Uint16Array(N * 6), rnd = Math.random;
  for (let i = 0; i < N; i++) { const bx = (rnd() - .5) * 30, by = rnd() * 12, bz = (rnd() - .5) * 30, sp = 1 + rnd() * .5; for (let k = 0; k < 4; k++) pos.set([bx, by, bz], i * 12 + k * 3); cor.set([-1, 0, 1, 0, -1, sp, 1, sp], i * 8); const v = i * 4; idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.BufferAttribute(cor, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uA: { value: 0 } },
    vertexShader: `uniform float uT; uniform vec3 uC; attribute vec2 corner; varying float vA;
      void main(){ vec3 b = position; float y = mod(b.y - uT * 11. * max(corner.y, 1.), 12.); vec2 xz = b.xz + vec2(.25, .1) * (12. - y) * .25; xz = mod(xz - uC.xz + 15., 30.) - 15.;
        vec3 p = vec3(uC.x + xz.x, y, uC.z + xz.y); vec3 dir = normalize(vec3(.22, -1., .08)); vec3 cv = normalize(p - cameraPosition); vec3 r = normalize(cross(dir, cv));
        float up = corner.y > .5 ? 1. : 0.; p += -dir * up * .1 + r * corner.x * .011; float dc = distance(p, cameraPosition); vA = smoothstep(0., 1.5, y) * smoothstep(3., 7., dc) * (1. - smoothstep(16., 26., dc));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uA; varying float vA; void main(){ gl_FragColor = vec4(vec3(1.), .85 * vA * uA); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 9; scene.add(mesh); RAIN.mesh = mesh;
  const rg = new THREE.RingGeometry(.82, 1, 24); rg.rotateX(-Math.PI / 2);
  for (let i = 0; i < 26; i++) { const r = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0, depthWrite: false })); r.visible = false; r.renderOrder = 8; scene.add(r); RAIN.rings.push({ m: r, t: -1 }); }
}
function rainTrigger() { if (!RAIN.mesh) return; RAIN.on = true; RAIN.t0 = performance.now(); RAIN.mesh.visible = true; post({ tunein: 'snd', ev: 'rain', on: true }); }
/* [W03] 天氣（伺服器給 kind：clear／partly／cloud／fog／rain／wind＋lv 強度）：每種天氣各有自己的光線、天空、色調與動態，數值慢慢漸變。測試：town3d.html?wx=rain&lv=1 */
const WX_BASE = { sun: SUN_COL.clone(), ambU: UN.uAmbU.value.clone(), ambM: UN.uAmbM.value.clone(), ambD: UN.uAmbD.value.clone() };
const WX_PROF = {   // [S384] 對齊 Unity WeatherFx：不再另外提亮、蓋霧白、加藍色環境光；天空三色與色偏用 Unity 的值
  clear:  { gain: .22, wg: 0, wf: 1, wr: 1, wc: 1, dim: .05,  sat: .97,  tint: [1, 1, 1],       lift: 0, sun: .9,  amb: .96,  cl: .66, wind: .1,  rain: 0, fog: 0, cs: 1,   top: C(.26, .56, .86), mid: C(.56, .74, .88), hor: C(.80, .89, .90) },
  partly: { gain: .22, wg: 0.1, wf: 1, wr: 1, wc: 0.9, dim: .08, sat: .96, tint: [1, 1, 1],       lift: 0, sun: .86, amb: .96,  cl: .5,  wind: .2,  rain: 0, fog: 0, cs: 1.6, top: C(.42, .66, .88), mid: C(.74, .85, .91), hor: C(.88, .93, .93) },
  cloud:  { gain: .3, wg: 0.4, wf: 0.9, wr: 1, wc: 0.4, dim: .09, sat: .93, tint: [-.03, -.01, 0], lift: 0, sun: .8,  amb: 1.0,  cl: .34, wind: .15, rain: 0, fog: 0, cs: 1,   top: C(.64, .71, .78), mid: C(.78, .83, .87), hor: C(.87, .90, .91) },
  fog:    { gain: .3, wg: 0.5, wf: 0.6, wr: 0.8, wc: 0.3, dim: .09, sat: .91, tint: [0, 0, 0],   lift: 0, sun: .8,  amb: 1.0,  cl: .3,  wind: 0,   rain: 0, fog: 1, cs: .4,  top: C(.76, .81, .83), mid: C(.83, .87, .88), hor: C(.9, .93, .93) },
  rain:   { gain: .5, wg: 0.55, wf: 1.3, wr: 3, wc: 0.2, dim: .2, sat: .85, tint: [-.08, -.03, 0], lift: 0, sun: .7, amb: 1.1,  cl: .3,  wind: .45, rain: 1, fog: 0, cs: 2,   top: C(.50, .57, .66), mid: C(.65, .71, .76), hor: C(.78, .82, .84) },
  wind:   { gain: .22, wg: 0, wf: 1.9, wr: 1, wc: 1.3, dim: .08, sat: .97, tint: [-.01, 0, 0],   lift: 0, sun: .9,  amb: .98,  cl: .6,  wind: 1,   rain: 0, fog: 0, cs: 5,   top: C(.30, .64, .95), mid: C(.68, .86, .95), hor: C(.86, .94, .95) }
};
const WEA = { kind: 'clear', lv: 1, snd: false, cx: 0, cur: null, tgt: null };
function wxTarget(k, lv) {   // 強度 lv 調整：雨越大越暗越灰、風越強雲越快
  const t = Object.assign({}, WX_PROF[k] || WX_PROF.clear); lv = Math.max(.2, Math.min(1, lv || 1));
  if (k === 'rain') { t.rain = lv; t.dim = .12 + .12 * lv; t.sun = .62 - .2 * lv; t.sat = .8 - .15 * lv; }
  if (k === 'wind') { t.wind = .5 + .5 * lv; t.cs = 2 + 4 * lv; }
  return t;
}
{ const p = WX_PROF.clear; WEA.cur = { wg: p.wg, wf: p.wf, wr: p.wr, wc: p.wc, gain: p.gain, dim: p.dim, sat: p.sat, lift: p.lift, sun: p.sun, amb: p.amb, cl: p.cl, wind: p.wind, rain: 0, fog: 0, cs: p.cs, tint: p.tint.slice(), top: p.top.clone(), mid: p.mid.clone(), hor: p.hor.clone() }; WEA.tgt = wxTarget('clear', 1); }
const wxFogEl = document.createElement('div');   // 霧：畫面中段一層淡白霧帶（沒有深度資料，用畫面疊色近似）
wxFogEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;z-index:3;background:linear-gradient(to bottom,rgba(232,238,238,.5) 0%,rgba(232,238,238,.12) 28%,rgba(232,238,238,.72) 50%,rgba(232,238,238,.28) 74%,rgba(232,238,238,.1) 100%)';
document.body.appendChild(wxFogEl);
/* ═════════ [S13] 時段（台灣時間 UTC+8）＋路燈：數值表直接取自 Unity WeatherFx.cs（KH／KS／KA／KM／KD／KSa／KY／KC／KTn／KTop／KMid／KHor），疊在天氣上面
   白天（9～15 點）＝原本的樣子；夜晚＝太陽變月光、天空換深藍、色調偏冷；路燈（Unity Assets/World/Lamp，town_layout.json 的 lamps）夜裡發亮、白天暗淡。
   測試：town3d.html?hour=21（指定幾點，0～24）；主控台 __setHour(21)／__setHour(null)＝回到真實時間 */
const TOD = { ov: -1, hour: 12, day: 1, sun: 1, amb: 1, mix: 0, dim: 0, sat: 1, col: C(1, 1, 1), tint: C(1, 1, 1), top: C(1, 1, 1), mid: C(1, 1, 1), hor: C(1, 1, 1) };
{ const hq = QP.get('hour'); if (hq !== null && hq !== '' && isFinite(+hq)) TOD.ov = +hq; }
window.__setHour = h => { TOD.ov = (h === null || h === undefined || !isFinite(+h)) ? -1 : +h; }; window.__TOD = TOD;
const TODK = {
  H: [0, 5.5, 6.5, 9, 15, 17.5, 18.5, 20, 24], S: [.30, .32, .70, 1, 1, .92, .55, .30, .30], A: [.60, .62, .90, 1, 1, .97, .82, .60, .60], M: [.85, .85, .55, 0, 0, .40, .65, .85, .85],
  D: [.20, .18, .04, 0, 0, .01, .08, .20, .20], Sa: [.92, .92, .94, 1, 1, .96, .90, .92, .92], Y: [0, 0, .40, 1, 1, .55, .20, 0, 0],
  C: [[.70, .80, 1], [.72, .82, 1], [1, .9, .8], [1, 1, 1], [1, 1, 1], [1, .94, .84], [1, .84, .76], [.70, .80, 1], [.70, .80, 1]],
  Tn: [[.84, .88, 1], [.86, .90, 1], [1, .97, .94], [1, 1, 1], [1, 1, 1], [1, .98, .95], [1, .96, .95], [.84, .88, 1], [.84, .88, 1]],
  Top: [[.22, .25, .34], [.25, .28, .37], [.58, .64, .84], [1, 1, 1], [1, 1, 1], [.55, .7, .9], [.36, .4, .58], [.22, .25, .34], [.22, .25, .34]],
  Mid: [[.32, .35, .44], [.35, .38, .47], [.9, .78, .76], [1, 1, 1], [1, 1, 1], [.95, .84, .74], [.62, .54, .62], [.32, .35, .44], [.32, .35, .44]],
  Hor: [[.44, .47, .55], [.48, .51, .58], [.96, .86, .76], [1, 1, 1], [1, 1, 1], [.97, .87, .72], [.82, .66, .62], [.44, .47, .55], [.44, .47, .55]]
};
function taiwanHour() { const d = new Date(Date.now() + 8 * 3600e3); return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600; }
function todUpdate() {
  const h = Math.min(24, Math.max(0, TOD.ov >= 0 ? TOD.ov : taiwanHour())); TOD.hour = h;
  let i = 0; while (i < TODK.H.length - 2 && h > TODK.H[i + 1]) i++;
  let f = Math.min(1, Math.max(0, (h - TODK.H[i]) / (TODK.H[i + 1] - TODK.H[i]))); f = f * f * (3 - 2 * f);
  const L = a => a[i] + (a[i + 1] - a[i]) * f, LC = (a, o) => o.setRGB(a[i][0] + (a[i + 1][0] - a[i][0]) * f, a[i][1] + (a[i + 1][1] - a[i][1]) * f, a[i][2] + (a[i + 1][2] - a[i][2]) * f);
  TOD.sun = L(TODK.S); TOD.amb = L(TODK.A); TOD.mix = L(TODK.M); TOD.dim = L(TODK.D); TOD.sat = L(TODK.Sa); TOD.day = L(TODK.Y);
  { const V = (a, v) => v.set(a[i][0] + (a[i + 1][0] - a[i][0]) * f, a[i][1] + (a[i + 1][1] - a[i][1]) * f, a[i][2] + (a[i + 1][2] - a[i][2]) * f); V(TOD_GK, UN.uGK.value); V(TOD_GP, UN.uGP.value); }
  { const nk = 1 - TOD.day; TOD.sun = 1 - (1 - TOD.sun) * .85; TOD.amb = 1 - (1 - TOD.amb) * .75; TOD.dim *= .8;   /* [S104] 夜晚係數回到 Unity WeatherFx（.85／.75／.8）；髒的原因是色偏不是亮度 */   /* [S97] 係數跟 Unity WeatherFx 完全一致（太陽 .85／環境光 .75／變暗 .8），網頁夜晚不再比 Unity 亮 */   /* [S66] 夜晚太暗難辨識 → 夜感減弱：夜晚太陽≈.58、環境光≈.80、額外變暗 .09 */  TOD.sat = TOD.sat + .03 * nk;   /* [S103] 夜晚飽和度不再被壓低（壓低＝灰灰髒髒） */ }   /* [S54] 夜感再加強：夜晚太陽≈.41、環境光≈.70（原 .57／.80），月光偏藍；仍不太暗、飽和度維持（同 Unity WeatherFx） */   /* [S32] 夜感加強一點（效果 40%→62%），但仍不太暗：夜晚太陽≈.57、環境光≈.8 */   /* [S13b] 夜晚不要太暗、太濃：效果減弱到約一半，並多降一點飽和度 */
  LC(TODK.C, TOD.col); LC(TODK.Tn, TOD.tint); LC(TODK.Top, TOD.top); LC(TODK.Mid, TOD.mid); LC(TODK.Hor, TOD.hor);
  const e = Math.max(0, Math.sin(Math.PI * (h - 6) / 12)), x = Math.min(1, Math.max(0, TOD.day / .4)), dayK = x * x * (3 - 2 * x);   /* 太陽高度：白天 24°→54°，夜晚固定 30°；方位從東慢慢走到西 */
  const pitch = (30 + (24 + (54 - 24) * e - 30) * dayK) * Math.PI / 180, yaw = (60 + (Math.min(18, Math.max(6, h)) - 12) * 7.5) * Math.PI / 180;
  SUN_DIR.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize(); TOD.dayK = dayK;
}
const LAMP = { ims: [], phase: [], halo: null, haloMat: null, mat: null, n: 0 };
window.__LAMP = LAMP; window.__tpU = (x, z) => { me.obj.position.x = x; me.obj.position.z = -z; me.x = x; me.z = z; };   /* 除錯：瞬移到 Unity 座標（x, z） */
const smooth01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
async function loadLamps() {
  const j = await loadLayout(), rows = (j.lamps || []).map(t => t.slice()); if (!rows.length) return;
  /* [S65] 路燈不插進建築：花店／起司屋的實體網格外框（略放大 1.4 m）蓋到的路燈，沿最近的邊推到外面 */
  { const bx = [], tb = new THREE.Box3(), sz = new THREE.Vector3(); ['shop', 'cheese'].forEach(k => { const o = M[k] && M[k].scene; if (!o) return; o.updateMatrixWorld(true); o.traverse(m => { if (!m.isMesh || !m.geometry) return; m.geometry.computeBoundingBox(); tb.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); tb.getSize(sz); if (tb.min.y > 2.5 || tb.max.y < .5 || (sz.x > 24 && sz.z > 24) || sz.x * sz.z < .25) return; bx.push({ x0: tb.min.x - 1.4, x1: tb.max.x + 1.4, z0: tb.min.z - 1.4, z1: tb.max.z + 1.4 }); }); });
    if (!j._fix) rows.forEach(t => { for (let k = 0; k < 4; k++) { const px = t[1], pz = -t[3], b = bx.find(q => px > q.x0 && px < q.x1 && pz > q.z0 && pz < q.z1); if (!b) break; const d = [px - b.x0, b.x1 - px, pz - b.z0, b.z1 - pz], i = d.indexOf(Math.min(...d)); if (i === 0) t[1] = b.x0 - .05; else if (i === 1) t[1] = b.x1 + .05; else if (i === 2) t[3] = -(b.z0 - .05); else t[3] = -(b.z1 + .05); } }); }
  const g = await retry(() => gl.loadAsync('./models/lamp.glb'));
  T.lamp_body = await loadTex('lamp_body'); T.lamp_globe = await loadTex('lamp_globe');
  const root = g.scene; root.updateMatrixWorld(true);
  const bodyMat = unityMat(P_HOUSE, { map: T.lamp_body, color: new THREE.Color(1, 1, 1) });
  { const im = T.lamp_globe.image, cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0); cx.fillStyle = 'rgba(255,247,222,.72)'; cx.fillRect(0, 0, cv.width, cv.height);   /* [S13e] 貼圖本身偏橘黃 → 蓋 72% 暖白（Unity _TexMix 只留一小部分貼圖），燈罩才是暖白黃 */
    const ct = new THREE.CanvasTexture(cv); ct.flipY = false; ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 4; T.lamp_globe = ct; }
  LAMP.mat = new THREE.MeshBasicMaterial({ map: T.lamp_globe, color: new THREE.Color(.8, .76, .62), toneMapped: false });
  const bodyParts = [], globeParts = [], gb = new THREE.Box3();
  root.traverse(o => { if (!o.isMesh) return; if (/Globe/i.test((o.material && o.material.name) || '')) { globeParts.push({ geometry: o.geometry, m: o.matrixWorld.clone() }); o.geometry.computeBoundingBox(); gb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
    else bodyParts.push({ geometry: o.geometry, material: bodyMat, name: o.name, kind: 'lamp', m: o.matrixWorld.clone() }); });
  const S0 = .7, list = rows.map(t => ({ p: U(t[1], 0, t[3]), ry: -t[4] * Math.PI / 180, s: S0 * Math.max(.6, t[5]) }));
  instParts(bodyParts, list, null, true);
  const d = new THREE.Object3D(), mm = new THREE.Matrix4(), gc = gb.getCenter(new THREE.Vector3());
  globeParts.forEach(pt => { const im = new THREE.InstancedMesh(pt.geometry, LAMP.mat, list.length);
    list.forEach((a, i) => { d.position.copy(a.p); d.rotation.set(0, a.ry, 0); d.scale.setScalar(a.s); d.updateMatrix(); mm.multiplyMatrices(d.matrix, pt.m); im.setMatrixAt(i, mm); im.setColorAt(i, new THREE.Color(1, 1, 1)); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = false; scene.add(im); LAMP.ims.push(im); });
  LAMP.phase = rows.map(t => ((t[1] * 12.9898 + t[3] * 78.233) % 6.2832 + 6.2832) % 6.2832);   /* 每盞燈各自的閃動相位（和 Unity 一樣用世界座標） */
  { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,244,215,.9)'); gr.addColorStop(.35, 'rgba(255,232,180,.3)'); gr.addColorStop(1, 'rgba(255,226,160,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const hm = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }); LAMP.haloMat = hm; LAMP.halo = new THREE.Group();
    list.forEach(a => { const sp = new THREE.Sprite(hm), c = gc.clone().multiplyScalar(a.s).applyAxisAngle(new THREE.Vector3(0, 1, 0), a.ry); sp.position.copy(a.p).add(c); sp.scale.setScalar(8.5); sp.renderOrder = 9; LAMP.halo.add(sp); }); scene.add(LAMP.halo); }
  rows.forEach(t => colliders.push({ x: t[1], z: t[3], r: .72 })); LAMP.n = rows.length;
}
function lampFrame(now) {
  if (!LAMP.n) return;
  const g = 1 - smooth01(.25, .75, TOD.day) * (1 - .12), n = LAMP.mat.color;   /* Unity LampGlow：白天只剩 12% 亮度 */
  n.setRGB(.84 + .16 * g, .83 + .15 * g, .78 + .1 * g).multiplyScalar(.86 + .75 * g);   /* [S107] 燈泡夜晚 1.16→1.61 倍 */
  LAMP.haloMat.opacity = 1 * Math.max(0, (g - .12) / .88); try { LAMP.halo.children.forEach(h => { if (h.scale) { if (!h.userData.s0) h.userData.s0 = h.scale.x; h.scale.setScalar(h.userData.s0 * (1 + .35 * (1 - TOD.day))); } }); } catch (e) {}   /* [S176] 夜晚光暈放大 */   /* [S107] 光暈 .62→.95 */ LAMP.halo.visible = LAMP.haloMat.opacity > .01;
  const col = new THREE.Color(); LAMP.ims.forEach(im => { for (let i = 0; i < LAMP.n; i++) { const k = 1 + .06 * Math.sin(now * .0016 + LAMP.phase[i]); im.setColorAt(i, col.setRGB(k, k, k)); } im.instanceColor.needsUpdate = true; });
}
function weatherSet(k, lv) { if (!WX_PROF[k]) return; WEA.kind = k; WEA.lv = lv || 1; WEA.tgt = wxTarget(k, WEA.lv); }
function weatherFx(dt) {
  const c = WEA.cur, t = WEA.tgt, s = Math.min(1, dt * .5), f = (a, b) => a + (b - a) * s;
  ['dim', 'sat', 'lift', 'sun', 'amb', 'cl', 'wind', 'rain', 'fog', 'cs', 'gain', 'wg', 'wf', 'wr', 'wc'].forEach(k => { c[k] = f(c[k], t[k]); });
  for (let i = 0; i < 3; i++) c.tint[i] = f(c.tint[i], t.tint[i]);
  c.top.lerp(t.top, s); c.mid.lerp(t.mid, s); c.hor.lerp(t.hor, s);
  todUpdate(); UN.uNight.value = Math.min(1, Math.max(0, 1 - TOD.day)); UN.uWxDim.value = Math.max(0, c.dim + TOD.dim - Math.max(0, Math.min(1, (EVLIFT.until - performance.now()) / 1200)) * .2); UN.uFogK.value = .2 + .5 * Math.min(1, c.fog);   /* [S54] 霧天遠景霧最多 .7（原 1.0）*/   /* [P135] Unity 晴天 m_Fog＝0，網頁原本永遠有 140→330 m 的霧（遠景發白）→ 只有霧天才加強 */  { const tg = townGlow(); UN.uWxSat.value = c.sat * TOD.sat - 1 + tg.sat; UN.uWxGain.value = c.gain + tg.gain; } UN.uWxLift.value = c.lift; if (window.__WU) { __WU.uWG.value = c.wg; __WU.uWF.value = c.wf; __WU.uWR.value = c.wr; __WU.uWC.value = c.wc; __WU.uWS.value.set(c.mid.r, c.mid.g, c.mid.b); __WU.uWD.value = c.rain * .06 + c.dim * .15 - c.fog * .06; { const rK = Math.min(1, c.rain), fK = Math.min(1, c.fog), k = Math.min(.55, .2 + .25 * rK + .2 * fK), dk = 1 - Math.min(.16, .08 * rK + .2 * c.dim);   /* [S4] 各天氣河水都要亮，基準＝Unity 晴天青綠 */ __WU.uWK.value.set(Math.min(1, (.36 * (1 - k) + c.mid.r * .80 * k) * dk + fK * .14 + rK * .1), Math.min(1, (.84 * (1 - k) + c.mid.g * .92 * k) * dk + fK * .14 + rK * .1), Math.min(1, (.84 * (1 - k) + c.mid.b * k) * dk + fK * .14 + rK * .1)); } } UN.uWxTint.value.set((1 + c.tint[0]) * TOD.tint.r - 1, (1 + c.tint[1]) * TOD.tint.g - 1, (1 + c.tint[2]) * TOD.tint.b - 1); UN.uCl.value = c.cl; UN.uWind.value = c.wind + townCount() * .06;
  SKY_TOP.copy(c.top).lerp(TOD.top, TOD.mix); SKY_MID.copy(c.mid).lerp(TOD.mid, TOD.mix); HOR.copy(c.hor).lerp(TOD.hor, TOD.mix);
  SUN_COL.copy(WX_BASE.sun).multiply(TOD.col).multiplyScalar(c.sun * TOD.sun); sun.intensity = Math.max(.15, c.sun * TOD.sun);   /* [S78c] 影子強度同 Unity WeatherFx：夜晚／黃昏影子變淡（.4～1）× 太陽強度（.75～1），不要又黑又硬 */ try { const dk = TOD.dayK == null ? 1 : TOD.dayK; sun.shadow.intensity = (.4 + .6 * dk) * (.75 + .25 * Math.min(1, Math.max(0, TOD.sun))); } catch (e) {}
  UN.uAmbU.value.copy(WX_BASE.ambU).multiplyScalar(c.amb * TOD.amb); UN.uAmbM.value.copy(WX_BASE.ambM).multiplyScalar(c.amb * TOD.amb); UN.uAmbD.value.copy(WX_BASE.ambD).multiplyScalar(c.amb * TOD.amb);
  wxFogEl.style.opacity = (c.fog * .40).toFixed(3);   /* [S54] 霧罩 .85→.40，霧天看得到遠處 */ WEA.cx += dt * c.cs;
}
function weatherRain(now, u) {
  if (RAIN.on) { WEA.snd = false; return; }
  const r = WEA.cur.rain;
  if (r > .02) {
    RAIN.mesh.visible = true; u.uA.value = r * .75;
    if (!WEA.snd) { WEA.snd = true; post({ tunein: 'snd', ev: 'rain', on: true }); }
    if (Math.random() < .15 + .3 * r) { const g = RAIN.rings[RAIN.ri++ % RAIN.rings.length]; g.t = now; g.m.position.set(me.obj.position.x + (Math.random() - .5) * 18, .06, me.obj.position.z + (Math.random() - .5) * 18); g.m.visible = true; }
  } else { if (WEA.snd) { WEA.snd = false; post({ tunein: 'snd', ev: 'rain', on: false }); } if (RAIN.mesh.visible) RAIN.mesh.visible = false; }
}
TOWNFX.fin = false; TOWNFX.nx = 0;
/* [S75] 跟 Blip 說話：手機問「這是什麼聲音？」「我找不到了」→ 這裡用小鎮裡的真實聲音點回答（story＝一段聲音的樣子；hint＝最近一個還沒收的聲音在哪個方向、約幾公尺） */
addEventListener('message', e => {
  const d = e.data; if (!d || d.tunein !== 'blipAsk' || !me) return; const out = { tunein: 'blipAns', rid: d.rid, kind: d.kind, ok: 0 };
  try {
    if (!hintOK()) out.wait = 1;
    else if (d.kind === 'hint') {
      const fw = new THREE.Vector3(); cam.getWorldDirection(fw); const rx = -fw.z, rz = fw.x; let nb = null;
      SPOT.list.forEach(o => { if (o.got || o.lost || !spotAct(o)) return; const dx = o.x - me.x, dz = -(o.z - me.z), dd = Math.hypot(dx, dz); if (!nb || dd < nb.d) nb = { d: dd, o, a: Math.atan2(dx * rx + dz * rz, dx * fw.x + dz * fw.z) }; });
      if (nb) { const D = ['前面', '右前方', '右邊', '右後方', '後面', '左後方', '左邊', '左前方'], k = ((Math.round(nb.a / (Math.PI / 4)) % 8) + 8) % 8; out.ok = 1; out.dir = D[k]; out.dist = Math.max(5, Math.round(nb.d / 5) * 5); out.sid = nb.o.sp.id; out.hab = nb.o.sp.hab || ''; }
    } else {
      const L = voicePool('blip'); if (L.length) { const q = L[VOICE.bi++ % L.length]; out.ok = 1; out.text = q[0]; out.short = q[1] || ''; if (q[2]) { out.sid = q[2]; SPOT.heard[q[2]] = performance.now(); } }
    }
  } catch (x) {}
  post(out);
});
addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'fin') TOWNFX.fin = !!d.on; if (d && d.tunein === 'weather') weatherSet(d.kind, +d.lv || 1); });
{ const qp = new URLSearchParams(location.search), q = qp.get('wx'); if (q) weatherSet(q, +qp.get('lv') || 1); }
function rainFx(now) {
  if (!RAIN.mesh) return; const u = RAIN.mesh.material.uniforms; u.uT.value = now / 1000; u.uC.value.set(me.obj.position.x, 0, me.obj.position.z);
  weatherRain(now, u);
  if (RAIN.on) { const t = (now - RAIN.t0) / 1000; u.uA.value = Math.max(0, Math.min(1, t / 1.5) * Math.min(1, (14 - t) / 2)); if (t > 14) { RAIN.on = false; RAIN.mesh.visible = false; post({ tunein: 'snd', ev: 'rain', on: false }); }
    if (Math.random() < .5) { const r = RAIN.rings[RAIN.ri++ % RAIN.rings.length]; r.t = now; r.m.position.set(me.obj.position.x + (Math.random() - .5) * 18, .06, me.obj.position.z + (Math.random() - .5) * 18); r.m.visible = true; } }
  RAIN.rings.forEach(r => { if (r.t < 0) return; const k = (now - r.t) / 700; if (k >= 1) { r.t = -1; r.m.visible = false; return; } r.m.scale.setScalar(.2 + k * .8); r.m.material.opacity = .7 * (1 - k); });
}
/* ═════════ [T13] Ping 出現特效：彈出＋地面波圈＋光柱＋往上飄的亮點（和 Unity 的 PingAppearFx 一致） ═════════ */
const APPEAR = [];
let apGeo = null;
function otherAppear(o, at) { const dl = at - srvNow(); if (dl > -(SPIN.total + 3.4) * 1000) pingAppear(o.obj, dl); }   // 別人的 Ping：照伺服器約好的時間落下；早就出現過就直接站著
let appearAsked = false;
const GATE = /[?&]gate=1/.test(location.search); let appearGo = !GATE;   /* 手機頁嵌入時：玩家按完第一個教學按鈕才讓 Ping 出現 */
function ownTryAppear() {   // 我的 Ping：位置到了＋畫面準備好 → 向伺服器要「出現時間」，網頁與 Unity 同一刻開始（重新整理回來拿到舊時間 → 不重播）
  if (meAppeared || appearAsked || !appearGo || !spawned || !PID || !readySent) return; appearAsked = true;
  api('/appear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid: PID }) }).then(r => {
    meAppeared = true; let dl = 300; if (r && r.at) { dl = r.at - r.now; SRVOFF = r.now - Date.now(); }
    if (dl < -(SPIN.total + 3.4) * 1000) { me.obj.scale.setScalar(1); return; }
    pingAppear(me.obj, dl);
  });
}
function pingAppear(obj, delay) {
  if (!obj) return;
  if (!apGeo) {   // 柔軟圓形光點貼圖：和 Unity PingAppearFx.GlowTex 同公式（透明度 = (1-距離)^2.2，邊緣漸隱）
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), im = x.createImageData(64, 64);
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const d = Math.hypot(i - 32, j - 32) / 32, p = (j * 64 + i) * 4; im.data[p] = im.data[p + 1] = im.data[p + 2] = 255; im.data[p + 3] = d >= 1 ? 0 : Math.round(255 * Math.pow(1 - d, 2.2)); }
    x.putImageData(im, 0, 0);
    apGeo = { tex: new THREE.CanvasTexture(c) }; apGeo.tex.colorSpace = THREE.SRGBColorSpace;
  }
  const grp = new THREE.Group(), gems = [], cA = new THREE.Color('#FFFFFF'), cB = new THREE.Color('#FFE699');   // 顏色在白色與暖黃之間隨機（Unity: sparkA / sparkB）
  for (let i = 0; i < AP.count; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: apGeo.tex, color: cA.clone().lerp(cB, Math.random()), transparent: true, opacity: 0, depthWrite: false, blending: THREE.NormalBlending })); m.renderOrder = 9;
    // 球殼分布（Unity Shape=Sphere、半徑1、厚度.35）：方向均勻、半徑在 0.65~1 之間（依體積取樣）
    const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1), r0 = 1 - AP.thick, r = Math.cbrt(r0 * r0 * r0 + Math.random() * (1 - r0 * r0 * r0)) * AP.radius;
    const dx = Math.sin(ph) * Math.cos(th), dy = Math.cos(ph), dz = Math.sin(ph) * Math.sin(th), sp = AP.spd[0] + Math.random() * (AP.spd[1] - AP.spd[0]);
    m.userData = { x: dx * r, y: AP.cy + dy * r, z: dz * r,
      vx: dx * sp + (Math.random() * 2 - 1) * AP.wind, vy: dy * sp + AP.up[0] + Math.random() * (AP.up[1] - AP.up[0]), vz: dz * sp + (Math.random() * 2 - 1) * AP.wind,
      life: AP.life[0] + Math.random() * (AP.life[1] - AP.life[0]), s: AP.size[0] + Math.random() * (AP.size[1] - AP.size[0]) };
    gems.push(m); grp.add(m);
  }
  scene.add(grp); obj.scale.setScalar(.001);
  APPEAR.push({ obj, grp, dots: gems, t0: performance.now() + (delay || 0), snd: false });
  if (me && obj === me.obj) me.lockUntil = performance.now() + (delay || 0) + SPIN.total * 1000 + 100;   // 出現動作中不能移動（Unity 也鎖）
}
/* Ping 出現的光點參數：和 Unity PingAppearFx.MakeSparks 逐項相同（要調兩邊一起改） */
const AP = { count: 26, radius: 1.0, thick: .35, cy: 1.1, spd: [.05, .25], wind: .15, up: [.15, .45], grav: .04 * 9.81, life: [2, 2.8], size: [.25, .6] };
/* 出現動作（和 Unity PingSpin 同一套，要改兩邊一起改）：從 3.1 公尺高直直落下 0.5 秒（重力，越落越快）→ 落地壓一下 0.3 秒（光點＋叮聲）→ 原地轉一圈 1.0 秒；共 1.8 秒，期間不能移動。開始時間由伺服器 /appear 的 at 決定，網頁和 Unity 同一刻開始 */
const SPIN = { drop: .5, hold: .3, spin: 1.0, h: 0 };   /* [P85] h=0：不再從高處落下，原地由小彈出（和 Unity PingSpin 同步） */
SPIN.total = SPIN.drop + SPIN.hold + SPIN.spin;
let SRVOFF = 0; const srvNow = () => Date.now() + SRVOFF;   // 伺服器時間 ≈ 本機時間 + SRVOFF（每次 /state 與 /appear 更新）
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
function appearFx(now) {
  for (let i = APPEAR.length - 1; i >= 0; i--) {
    const a = APPEAR[i], t = a.fz != null ? a.fz : (now - a.t0) / 1000, ts = t - SPIN.drop;   // ts＝落地後的秒數（光點從落地開始）
    if (t < 0) { a.obj.scale.setScalar(.001); continue; }
    const o = a.obj; if (a.base == null) a.base = o.rotation.y; const base = (me && o === me.obj) ? o.rotation.y : a.base; let rot = base, dy = 0, sx = 1, sy = 1;
    if (t < SPIN.drop) { const u = t / SPIN.drop, k = .15 + .95 * smooth(u); dy = 0; sx = k; sy = k; }                                                        // 直直落下（重力）
    else if (t < SPIN.drop + SPIN.hold) { const u = (t - SPIN.drop) / SPIN.hold, sq = Math.sin(u * Math.PI) * .1; sx = 1 + sq; sy = 1 - sq * 1.6; }   // 落地壓一下
    else if (t < SPIN.total) rot = base + Math.PI * 2 * smooth((t - SPIN.drop - SPIN.hold) / SPIN.spin);                              // 原地轉一圈
    o.rotation.y = t >= SPIN.total ? base : rot; o.position.y += dy; o.scale.set(sx, sy, sx);
    if (!a.snd && ts >= 0) { a.snd = true; a.grp.position.copy(o.position); a.grp.position.y -= dy; post({ tunein: 'snd', ev: 'appear' }); }   // 光點留在落地的位置（Unity 是世界座標模擬，不跟著 Ping 走）
    a.dots.forEach(d => { const u = d.userData, q = ts / u.life; if (ts < 0 || q > 1) { d.material.opacity = 0; return; }
      d.position.set(u.x + u.vx * ts, u.y + u.vy * ts + .5 * AP.grav * ts * ts, u.z + u.vz * ts);   // 往外飄＋隨機橫風＋輕微上浮
      const sz = q < .2 ? q / .2 : q < .7 ? 1 - .1 * (q - .2) / .5 : .9 * (1 - q) / .3;          // 大小曲線：0 → 1 → .9 → 0
      d.scale.setScalar(u.s * sz);
      d.material.opacity = q < .15 ? q / .15 : q < .7 ? 1 : (1 - q) / .3; });                    // 透明度：淡入 → 維持 → 淡出
    if (ts > 3.3) { o.scale.setScalar(1); scene.remove(a.grp); a.dots.forEach(m => m.material.dispose()); APPEAR.splice(i, 1); }
  }
}
/* ═════════ [S166] 聲音交換儀式（場景演出）：手機端 XS 流程每進一步就送 xsRit 過來。
   face＝兩人面對面定住 → count＝頭上各浮一顆聲音泡泡、一起上下浮動 → swap＝泡泡飛到對方頭上 → after＝頭上留一個 ♪ 約 3 秒 → 解除。
   安全：任何一方離開 14 公尺、對方消失、或 40 秒沒收到新訊息（手機斷線）就自動解除。 ═════════ */
const RIT = { on: false, ph: '', pid: '', t0: 0, last: 0, goAt: 0, cm: '#FDDB88', ct: '#ABE1FB', bm: null, bt: null, swapAt: 0, afterAt: 0, flip: false };
function ritTex(col, ch) {   /* [S301] 頭上浮的「聲音」改成種子（圓潤水滴形、無外框＋高光），跟手機卡片同一個造型；'?'＝還沒揭曉 */
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.save(); g.translate(17, 6); g.scale(2.4, 2.4);
  g.fillStyle = ch === '?' ? '#EEF0F8' : col; g.fill(new Path2D('M20 5C22 5 23.5 7.5 25.5 11.5C31.5 19.5 35.5 25.5 35.5 32C35.5 40.5 28.5 46 20 46C11.5 46 4.5 40.5 4.5 32C4.5 25.5 8.5 19.5 14.5 11.5C16.5 7.5 18 5 20 5Z'));
  g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(11.5, 29); g.quadraticCurveTo(11.5, 24, 16, 19.5); g.stroke();
  g.restore();
  if (ch === '?') { g.fillStyle = '#8A8AA0'; g.font = '700 50px ' + (typeof NT_FONT !== 'undefined' ? NT_FONT : 'sans-serif'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 84); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}
function ritBub(col, ch) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ritTex(col, ch), transparent: true, depthTest: false, depthWrite: false, fog: false })); s.renderOrder = 12; s.scale.set(.1, .1, 1); scene.add(s); return s; }
function ritDrop(s) { if (!s) return; try { scene.remove(s); s.material.map.dispose(); s.material.dispose(); } catch (e) {} }
function ritEnd() { ritDrop(RIT.bm); ritDrop(RIT.bt); RIT.bm = RIT.bt = null; RIT.on = false; RIT.ph = ''; RIT.pid = ''; }
addEventListener('message', e => {
  const d = e.data; if (!d || d.tunein !== 'xsRit') return; const now = performance.now();
  if (d.st === 'off') { if (RIT.ph === 'swap' || RIT.ph === 'after') return; ritEnd(); return; }   // 交換演出中不被「結束」打斷，自己播完
  RIT.last = now;
  if (d.st === 'face') { if (!RIT.on || RIT.pid !== d.pid) { ritEnd(); RIT.on = true; RIT.pid = d.pid; RIT.t0 = now; } RIT.ph = 'face'; return; }
  if (!RIT.on) { RIT.on = true; RIT.pid = d.pid || RIT.pid; RIT.t0 = now; }
  if (d.st === 'count') { RIT.ph = 'count'; RIT.cm = d.cm || RIT.cm; RIT.ct = d.ct || RIT.ct; RIT.goAt = now + (d.goIn || 3000); ritDrop(RIT.bm); ritDrop(RIT.bt); RIT.bm = ritBub(RIT.cm, '♪'); RIT.bt = ritBub(RIT.ct, '?'); RIT.t0 = now; return; }
  if (d.st === 'swap') { RIT.ph = 'swap'; RIT.swapAt = now; RIT.flip = false; if (!RIT.bm) { RIT.bm = ritBub(RIT.cm, '♪'); RIT.bt = ritBub(RIT.ct, '?'); } }
});
function ritFrame(now, dt) {
  if (!RIT.on) return;
  const o = others[RIT.pid];
  if (!o || !o.obj || !me || !me.obj || now - RIT.last > 40000 || Math.hypot(o.x - me.x, o.z - me.z) > 14) { ritEnd(); return; }
  me.lockUntil = Math.max(me.lockUntil || 0, now + 400); ctl.fwd = 0; ctl.turn = 0; me.moving = false;
  const ty = Math.atan2(o.x - me.x, o.z - me.z); let dy = ty - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * Math.min(1, dt * 6);   // 兩人轉向對方
  o.obj.rotation.y = Math.PI - Math.atan2(me.x - o.x, me.z - o.z);
  const hm = U(me.x, (me.gy || 0) + 2.5, me.z), ho = U(o.x, 2.5, o.z), t = (now - RIT.t0) / 1000;
  if (RIT.ph === 'face') return;
  if (RIT.ph === 'count') {   // 各自頭上浮一顆泡泡，一起輕輕上下浮動，越接近 0 越大
    const k = Math.max(0, Math.min(1, 1 - (RIT.goAt - now) / 3000)), sz = .75 + .35 * k, bob = Math.sin(t * 5) * .12;
    RIT.bm.position.set(hm.x, hm.y + bob, hm.z); RIT.bt.position.set(ho.x, ho.y + bob, ho.z); RIT.bm.scale.set(sz, sz, 1); RIT.bt.scale.set(sz, sz, 1);
    return;
  }
  if (RIT.ph === 'swap') {   // 泡泡拱形飛到對方頭上（0.9 秒）
    const p = Math.min(1, (now - RIT.swapAt) / 900), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2, arc = Math.sin(p * Math.PI) * 1.1, sz = .85 + Math.sin(p * Math.PI) * .25;
    RIT.bm.position.set(hm.x + (ho.x - hm.x) * e, hm.y + (ho.y - hm.y) * e + arc, hm.z + (ho.z - hm.z) * e); RIT.bt.position.set(ho.x + (hm.x - ho.x) * e, ho.y + (hm.y - ho.y) * e + arc, ho.z + (hm.z - ho.z) * e);
    RIT.bm.scale.set(sz, sz, 1); RIT.bt.scale.set(sz, sz, 1);
    if (p >= 1) {   // 到達：換成 ♪ 並進入餘韻
      try { RIT.bt.material.map.dispose(); RIT.bt.material.map = ritTex(RIT.ct, '♪'); RIT.bt.material.needsUpdate = true; } catch (e2) {}
      RIT.ph = 'after'; RIT.afterAt = now;
    }
    return;
  }
  if (RIT.ph === 'after') {   // 頭上各留一個 ♪ 約 3 秒，慢慢縮小淡出，然後解除
    const p = (now - RIT.afterAt) / 3000, f = p > .7 ? Math.max(0, 1 - (p - .7) / .3) : 1, sz = .85 * (.6 + .4 * f), bob = Math.sin(t * 4) * .1;
    RIT.bm.position.set(ho.x, ho.y + bob, ho.z); RIT.bt.position.set(hm.x, hm.y + bob, hm.z); RIT.bm.scale.set(sz, sz, 1); RIT.bt.scale.set(sz, sz, 1);
    RIT.bm.material.opacity = RIT.bt.material.opacity = f;
    if (p >= 1) ritEnd();
  }
}
let cineOn = false;
function fxFrame(now, dt) {
  try { ritFrame(now, dt); } catch (e) { RIT.on = false; console.warn(e); }   /* [S166] 聲音交換儀式 */
  { const cn = !!(shot && shot.cine && now < shot.until); if (cn !== cineOn) { cineOn = cn; post({ tunein: 'cine', on: cn }); } }
  birdMarkFrame(now); tutDirFrame(now); birdFx(now); rainFx(now); appearFx(now); if (appearGo && !appearAsked && !meAppeared) ownTryAppear();
  birdWalkFrame(dt, now);
  try { chickExtraFrame(dt, now); fishShowFrame(dt, now); } catch (e) { console.warn('evup', e); }
}
/* 新種下的花 → 觸發事件（剛打開頁面時已存在的花不觸發；新的一輪＝花變少，事件重置） */
let seenPlants = null, lastN = 0;

/* ═════════ [S77] 種下聲音的事件特效：鳥是星星，其他事件各有自己的形狀與動作（同 Unity EventFX.cs） ═════════
   鐘／風鈴＝黃色音波圈　水滴／泡泡／青蛙＝青色泡泡　小雞＝粉紅愛心　蘑菇電報／時鐘＝點與線　風＝薰衣草葉子　貓頭鷹／蟋蟀＝螢火蟲　土裡悄悄話＝火星　池底低吟／海＝貼地水波 */
const EVT = { tex: {}, list: [] };
/* [S79] 她給的 20 個圖形（fxicons/icNN_名稱.png）：evTex('ic08') 直接用；同 Unity EventFX 的 Resources/FxIcons */
const IC_FILES = ['sparkle4', 'sparkle4w', 'spike6', 'star_soft', 'bubble', 'clover', 'petal4', 'flower6', 'drop', 'bolt', 'dotstar', 'star5', 'circle', 'note1', 'note2', 'capsule', 'burst_g', 'rays', 'excl', 'burst_y'];
function evTex(name) {
  if (/^ic\d\d$/.test(name) && !EVT.tex[name]) { const i = +name.slice(2), t = new THREE.TextureLoader().load('fxicons/ic' + name.slice(2) + '_' + IC_FILES[i] + '.png?v=435');   /* [S168] 特效圖案重上色，加版本號避免吃到舊圖 */ t.colorSpace = THREE.SRGBColorSpace; EVT.tex[name] = t; }   /* [S85] 動物森友會風：全部圓潤、柔和漸層、白色高光、沒有深色描邊；音符、閃光星、泡泡、圓愛心 */
  if (EVT.tex[name]) return EVT.tex[name];
  const n = /^bx/.test(name) ? 192 : 128, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.translate(n / 2, n / 2); const u = n / 2;
  const lin = (c0, c1) => { const l = g.createLinearGradient(-u * .6, -u * .8, u * .6, u * .8); l.addColorStop(0, c0); l.addColorStop(1, c1); return l; };
  const shine = (x, y, rx, ry, a) => { g.save(); g.fillStyle = 'rgba(255,255,255,' + (a || .8) + ')'; g.beginPath(); g.ellipse(x, y, rx, ry, -.6, 0, 7); g.fill(); g.restore(); };
  const star4 = (r, k, fill) => { g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); const b = a + Math.PI / 4; g.lineTo(Math.cos(b) * r * k, Math.sin(b) * r * k); } g.closePath(); g.lineJoin = 'round'; g.lineWidth = u * .16; g.strokeStyle = fill; g.stroke(); g.fillStyle = fill; g.fill(); };
  const PAL = { Y: ['#FFFDE7', '#FFF59D'], P: ['#F8BBD0', '#F48FB1'], M: ['#E0F7FA', '#B2EBF2'], L: ['#E6ECF8', '#B9CAE8'] };   /* [S194] 換成她給的 4 組配色（人魚淚珊瑚／粉紅房間／荔枝／晨光） */   /* [S86g] 全部改成小鳥事件配色家族：芝士黃／桃桃粉／海鹽藍／淡紫 */
  const nw = /^(pt|f5|cm|cl)([YPML])$/.exec(name), bsm = /^bs([012])$/.exec(name), nn = /^(sp|dt|pi|gw|bx)([012])$/.exec(name);
  /* [S86e] 新圖形（參考圖 2 發光水滴、圖 3 四瓣花＋點點圓、圖 4 孟菲斯幾何）：逐像素距離場，Unity EventFX.cs 用同一套公式；座標 y 向上 */
  const cl01 = v => Math.max(0, Math.min(1, v)), hexc = h => { const v = parseInt(h.slice(1), 16); return [(v >> 16) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; }, mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], aa = (d, w) => cl01(-d / w + .5);
  const over = (d, q) => { const a = q[3] + d[3] * (1 - q[3]); if (a < 1e-4) return [0, 0, 0, 0]; return [(q[0] * q[3] + d[0] * d[3] * (1 - q[3])) / a, (q[1] * q[3] + d[1] * d[3] * (1 - q[3])) / a, (q[2] * q[3] + d[2] * d[3] * (1 - q[3])) / a, a]; };
  const dSeg = (x, y, ax, ay, bx, by) => { const px = x - ax, py = y - ay, qx = bx - ax, qy = by - ay, h = cl01((px * qx + py * qy) / (qx * qx + qy * qy)); return Math.hypot(px - qx * h, py - qy * h); };
  const nwFn = (kd, P) => {
    const c0 = hexc(P[0]), c1 = hexc(P[1]), W = [1, 1, 1];
    const out = (col, d, gk, ga) => [col[0], col[1], col[2], Math.max(aa(d, .06), d > 0 ? Math.exp(-d * gk) * ga : 0)];
    if (kd === 'pt') return (x, y) => { const L = .85, t = 1 - Math.pow(x / L, 2); const d = t <= 0 ? Math.abs(x) - L + .3 : (Math.abs(y - .06 * t) - .34 * t) * .85; return out(mix3(c1, c0, cl01(.5 + x * .5) * .7), d, 8, .25); };
    if (kd === 'f5') return (x, y) => { let d = 9; for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + i * Math.PI * 2 / 5; d = Math.min(d, Math.hypot(x - Math.cos(a) * .45, y - Math.sin(a) * .45) - .27); } d = Math.min(d, Math.hypot(x, y) - .24); let col = mix3(c1, c0, cl01(Math.hypot(x, y) * .9) * .6); const dc = Math.hypot(x, y) - .2; col = mix3(col, [1, .93, .6], aa(dc, .05)); col = mix3(col, [1, 1, 1], aa(Math.hypot(x, y) - .07, .04) * .9); return out(col, d, 7, .35); };
    if (kd === 'cm') return (x, y) => { const hx = x - .55, ds = dStar(hx, y, .27, .135); let o = [0, 0, 0, 0]; const t = (x + .92) / 1.37; if (t > 0 && t < 1.05) { const dt = Math.abs(y) - .16 * Math.min(1, t); const col = mix3(c1, [1, 1, 1], t * .5); o = [col[0], col[1], col[2], aa(dt, .05) * Math.pow(Math.min(1, t), 1.2) * 1]; } o = over(o, [c1[0], c1[1], c1[2], aa(ds - .1, .04)]); return over(o, [c0[0], c0[1], c0[2], aa(ds - .06, .04)]); };
    if (kd === 'cl') return (x, y) => { let d = 9; for (let i = 0; i < CLD.length; i++) d = smin(d, Math.hypot(x - CLD[i][0], y - CLD[i][1]) - CLD[i][2], .14); const col = mix3(c1, c0, cl01(.5 + y * .9) * .8); return out(col, d * .9, 6, .3); };
  };
  const wrapA = a => { const t = Math.PI * 2; return ((a % t) + t) % t; };
  const dStar = (x, y, ro, ri) => { const r = Math.hypot(x, y), seg = Math.PI * 2 / 5, m = wrapA(Math.atan2(y, x) - Math.PI / 2) % seg, ds = Math.min(m, seg - m) / (seg / 2); return r - (ro + (ri - ro) * ds); };
  const BSC = ['#FA96CD', '#BAE6FD', '#FEF3C9'], GL = [[0, .6], [.25, .32], [.5, .13], [.75, .03], [1, 0]];
  const glAt = r => { for (let i = 1; i < GL.length; i++) if (r <= GL[i][0]) { const a = GL[i - 1], b = GL[i]; return a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0]); } return 0; };
  const bsFn = i => { const fc = hexc(BSC[i]), rc = hexc('#F26DB5'); return (x, y) => { const d = dStar(x, y, .445, .227), r = Math.hypot(x, y); let o = [fc[0], fc[1], fc[2], glAt(r)]; o = over(o, [rc[0], rc[1], rc[2], aa(d - .137, .04)]); const f = mix3(fc, [1, 1, 1], .25 * Math.exp(-r * r * 6)); return over(o, [f[0], f[1], f[2], aa(d - .078, .04)]); }; };   /* [S86f] 小鳥事件的圓潤星（桃桃粉／海鹽藍／芝士黃＋粉紅外框＋柔光） */
  const RSC2 = ['#FF9CCB', '#9AD7F5', '#FFE9A0'];
  const dStarN = (x, y, ro, ri, nn2) => { const r = Math.hypot(x, y), seg = Math.PI * 2 / nn2, m = wrapA(Math.atan2(y, x) - Math.PI / 2) % seg, ds = Math.min(m, seg - m) / (seg / 2); return r - (ro + (ri - ro) * ds); };
  const nnFn = (kd, ci) => { const c = hexc(RSC2[ci]), W = [1, 1, 1];   /* [S86g] 新一組：閃光 sp／糖果圓點 dt／膠囊 pi／地面光環 gw／尖刺爆光 bx（Unity NnShape 同公式） */
    if (kd === 'sp') return (x, y) => { const r = Math.hypot(x, y), sd = Math.pow(Math.pow(Math.abs(x), .55) + Math.pow(Math.abs(y), .55), 1 / .55) - .82, col = mix3(c, W, Math.exp(-r * r * 14)); return [col[0], col[1], col[2], Math.max(aa(sd, .1), Math.exp(-r * r * 8) * .5)]; };
    if (kd === 'dt') return (x, y) => { const r = Math.hypot(x, y), d = r - .42, col = mix3(c, W, .35 * cl01(.5 + y * .8)); return [col[0], col[1], col[2], Math.max(aa(d, .06), d > 0 ? Math.exp(-r * r * 6) * .3 : 0)]; };
    if (kd === 'pi') return (x, y) => { const d = dSeg(x, y, -.32, 0, .32, 0) - .2, col = mix3(c, W, .35 * cl01(.5 + y * 1.2)); return [col[0], col[1], col[2], Math.max(aa(d, .06), d > 0 ? Math.exp(-d * 8) * .3 : 0)]; };
    if (kd === 'gw') return (x, y) => { const r = Math.hypot(x, y), core = cl01((.03 - Math.abs(r - .8)) / .02) * .9, soft = Math.exp(-Math.pow((r - .8) / .1, 2)) * .7, col = mix3(c, W, core); return [col[0], col[1], col[2], Math.max(core, soft)]; };
    return (x, y) => { const r = Math.hypot(x, y), d = dStarN(x, y, .98, .26, 12), col = mix3(c, W, Math.exp(-r * r * 10)); return [col[0], col[1], col[2], Math.max(aa(d, .05) * .95, glAt(r) * .9)]; };
  };
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
  const CLD = [[-.42, 0, .3], [-.1, .14, .36], [.26, .04, .32], [.5, -.08, .2], [-.08, -.16, .3], [.2, -.2, .24]];
  const RSC = ['#F48FB1', '#B2EBF2', '#FFF59D'];
  const rsFn = () => { const cs = RSC.map(hexc); return (x, y) => { const r = Math.hypot(x, y), th = wrapA(Math.atan2(y, x)), kk = Math.floor(th / (Math.PI / 3)), a = (kk + .5) * Math.PI / 3, dth = Math.abs(th - a), hl = .38; let d; if (dth <= hl) d = Math.abs(r - .7); else { const ph = dth - hl; d = Math.sqrt(Math.max(0, r * r + .49 - 1.4 * r * Math.cos(ph))); } d -= .09; const c = cs[kk % 3], col = mix3(c, [1, 1, 1], .25 * cl01(.5 + y * .8)); return [col[0], col[1], col[2], Math.max(aa(d, .06), d > 0 ? Math.exp(-d * 8) * .3 : 0)]; }; };
  const rgba = (h, a) => { const v = parseInt(h.slice(1), 16); return 'rgba(' + (v >> 16) + ',' + (v >> 8 & 255) + ',' + (v & 255) + ',' + a + ')'; };
  const sparkle = (r, q, rot, c0, c1, lw) => { g.save(); g.rotate(rot); g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 - Math.PI / 2, b = a + Math.PI / 4, na = a + Math.PI / 2; if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.quadraticCurveTo(Math.cos(b) * r * q, Math.sin(b) * r * q, Math.cos(na) * r, Math.sin(na) * r); } g.closePath(); const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, c0); f.addColorStop(.3, c0); f.addColorStop(1, c1); g.fillStyle = f; g.fill(); g.lineJoin = 'round'; g.lineWidth = lw || u * .025; g.strokeStyle = c1; g.stroke(); g.restore(); };
  const halo = (col, a0) => { const gl = g.createRadialGradient(0, 0, 0, 0, 0, u); gl.addColorStop(0, rgba(col, a0)); gl.addColorStop(1, rgba(col, 0)); g.fillStyle = gl; g.fillRect(-u, -u, n, n); };
  const NOTE = { note0: ['#F8BBD0', '#F48FB1'], note1: ['#E0F7FA', '#B2EBF2'], note2: ['#FFFDE7', '#FFF59D'] };
  if (name === 'bubble') { const r = g.createRadialGradient(0, 0, u * .15, 0, 0, u * .86); r.addColorStop(0, 'rgba(255,255,255,.1)'); r.addColorStop(.75, 'rgba(190,232,240,.42)'); r.addColorStop(1, 'rgba(160,220,235,.7)'); g.beginPath(); g.arc(0, 0, u * .86, 0, 7); g.fillStyle = r; g.fill(); g.lineWidth = u * .06; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke(); shine(-u * .34, -u * .36, u * .2, u * .12, .95); shine(u * .3, u * .32, u * .07, u * .07, .8); }
  else if (name === 'heart') { g.beginPath(); g.moveTo(0, u * .74); g.bezierCurveTo(-u * 1.05, u * .08, -u * .66, -u * .8, 0, -u * .3); g.bezierCurveTo(u * .66, -u * .8, u * 1.05, u * .08, 0, u * .74); g.closePath(); g.fillStyle = lin('#F8BBD0', '#F48FB1'); g.fill(); g.lineJoin = 'round'; g.lineWidth = u * .08; g.strokeStyle = '#F26DB5'; g.stroke(); shine(-u * .4, -u * .26, u * .17, u * .1, .85); }
  else if (name === 'shd') { const gl = g.createLinearGradient(-u, 0, u, 0); gl.addColorStop(0, 'rgba(255,255,255,0)'); gl.addColorStop(.35, '#FFFFFF'); gl.addColorStop(1, '#FFD3E0'); g.fillStyle = gl; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3; g.lineJoin = 'round'; g.shadowColor = 'rgba(255,200,225,.9)'; g.shadowBlur = 10; g.beginPath(); [[-.95, 0], [-.45, -.1], [-.18, .05], [.2, -.16], [.5, -.02], [.95, 0], [.5, .06], [.12, .2], [-.15, 0], [-.5, .12]].forEach((q, i) => i ? g.lineTo(q[0] * u, q[1] * u) : g.moveTo(q[0] * u, q[1] * u)); g.closePath(); g.fill(); g.stroke(); }   /* [S171] 放射尖刺碎片（參考圖：爆開時的閃電感碎片），粉彩白→粉 */
  else if (name === 'hring') { g.fillStyle = '#FFFFFF'; for (const [R0, N, rd] of [[.86, 36, .028], [.66, 26, .022], [.46, 18, .016]]) for (let i = 0; i < N; i++) { const a = i / N * 6.283; g.globalAlpha = .55 + .45 * Math.abs(Math.sin(i * 2.1)); g.beginPath(); g.arc(Math.cos(a) * R0 * u, Math.sin(a) * R0 * u, rd * u * 1.6, 0, 7); g.fill(); } g.globalAlpha = .28; g.strokeStyle = '#FFFFFF'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, .86 * u, 0, 7); g.stroke(); }   /* [S171] 地面網點光環（參考圖：爆炸時地面一圈網點橢圓） */
  else if (name === 'glow') { const gl = g.createRadialGradient(0, 0, 0, 0, 0, u); gl.addColorStop(0, 'rgba(255,252,235,.95)'); gl.addColorStop(.3, 'rgba(255,240,170,.55)'); gl.addColorStop(.65, 'rgba(255,232,150,.16)'); gl.addColorStop(1, 'rgba(255,232,150,0)'); g.fillStyle = gl; g.fillRect(-u, -u, n, n); }
  else if (name === 'wave') { const gl = g.createRadialGradient(0, 0, u * .5, 0, 0, u); gl.addColorStop(0, 'rgba(255,244,200,0)'); gl.addColorStop(.62, 'rgba(255,244,200,.14)'); gl.addColorStop(1, 'rgba(255,244,200,0)'); g.fillStyle = gl; g.fillRect(-u, -u, n, n); g.beginPath(); g.arc(0, 0, u * .8, 0, 7); g.lineWidth = u * .2; g.strokeStyle = 'rgba(255,236,160,.3)'; g.stroke(); g.beginPath(); g.arc(0, 0, u * .8, 0, 7); g.lineWidth = u * .07; g.strokeStyle = 'rgba(255,255,255,.95)'; g.stroke(); }
  else if (nw || bsm || nn || name === 'rs') { const fn = name === 'rs' ? rsFn() : bsm ? bsFn(+bsm[1]) : nn ? nnFn(nn[1], +nn[2]) : nwFn(nw[1], PAL[nw[2]]), im = g.createImageData(n, n), dd = im.data; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = fn((i + .5) / n * 2 - 1, 1 - (j + .5) / n * 2), q = (j * n + i) * 4; dd[q] = o[0] * 255; dd[q + 1] = o[1] * 255; dd[q + 2] = o[2] * 255; dd[q + 3] = o[3] * 255; } g.putImageData(im, 0, 0); }
  else if (NOTE[name]) { const cl = lin(NOTE[name][0], NOTE[name][1]); g.fillStyle = cl; g.strokeStyle = NOTE[name][1]; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.ellipse(-u * .26, u * .5, u * .34, u * .26, -.35, 0, 7); g.fill(); g.lineWidth = u * .13; g.beginPath(); g.moveTo(u * .02, u * .42); g.lineTo(u * .02, -u * .62); g.quadraticCurveTo(u * .1, -u * .3, u * .56, -u * .14); g.stroke(); shine(-u * .34, u * .42, u * .12, u * .07, .8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (EVT.tex[name] = t);
}
function evKind(tr) {
  tr = String(tr || '');
  if (/鳥|雨/.test(tr) && !/雨滴/.test(tr)) return null;   /* [S322] 「放慢雨滴」是水聲，不是下雨 */
  if (/蘑菇小電報|蘑菇的滴答|爬樓梯|時鐘/.test(tr)) return 'morse';
  if (/水滴|冒泡泡|波波|啵啵|氣泡|水草|青蛙|咕嚕|放慢雨滴/.test(tr)) return 'bubble';
  if (/小雞|降頻啾聲|啾/.test(tr)) return 'heart';
  if (/風鈴|花朵的共鳴/.test(tr)) return 'ring';   /* [S322] 花朵的共鳴聲原本沒有特效（Unity chime＝ring） */
  if (/旋律/.test(tr)) return 'ring';
  if (/風|沙沙/.test(tr)) return 'leaf';
  if (/鯨|低吟|海/.test(tr)) return 'ripple';
  if (/貓頭鷹|蟋蟀|蟲鳴|大樹伸懶腰|大樹的低鳴|低低震動/.test(tr)) return 'fly';
  if (/土裡悄悄話|地底的敲擊|火/.test(tr)) return 'ember';
  if (/鐘|鈴|花瓣共鳴|玻璃呼吸|拉長和音|雲朵/.test(tr)) return 'ring';
  return null;
}
function evFx(kind, wx, wz, soft, hy) {   /* [S293] soft＝柔和版：不放閃光／白色光暈／大光圈，只留主角圖案與少量同色星塵（小雞特寫鏡頭下原本一整片白） */
  if (!kind || !scene) return; EVLIFT.until = performance.now() + 5200; const g = new THREE.Vector3(wx, hy || 0, -wz), ps = [], rr = Math.random;
  const mk = (tex, o) => { const op = o || {}; if (soft && /^(flash|glow|wave|jit|core|hring|npool|rsr|dring)$/.test(op.role || '')) return { sp: { material: { color: { set() {} } }, renderOrder: 0 }, d: 0 }; let sp; if (op.flat) { sp = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: evTex(tex), transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); sp.rotation.x = -Math.PI / 2; } else sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: evTex(tex), transparent: true, depthWrite: false, opacity: 0, fog: false })); if (op.add) sp.material.blending = THREE.AdditiveBlending; sp.renderOrder = op.ro || 11; sp.visible = false; scene.add(sp); const p = Object.assign({ sp, d: 0, a: 0, r: 0, s: 1, i: 0, flat: false, tex }, op); p.s *= (kind === 'appear' ? .85 : 1.1); if (soft && p.role === 'dgl') p.s *= .5; ps.push(p); return p; };   /* [S80g] 事件圖案放大（.72→1.1）：太小看不出發生什麼 */   /* [S89] 全部特效圖案再縮小（事件 ×.72、聲音點出現 ×.85）*/
  let life = 2;
  const base = (full, cis) => {   /* [S86f] 以小鳥事件的星星爆開為基底：圓潤星（桃桃粉／海鹽藍／芝士黃）先快後慢往外炸＋中心閃光＋柔光暈＋波紋；各事件用 cis 換星星顏色、再加各自的參考圖元素 */
    const PL = ['Y', 'P', 'M', 'L'], CI = cis || [0, 1, 2];
    const lite = !full;   /* [S86i] 事件（非小鳥出現）只用小小的星星點綴＋地面色圈，讓各事件自己的圖案當主角，才看得出發生什麼 */
    mk('bx0', { ro: 12, role: 'flash', L: lite ? .35 : .5, s: lite ? 1.7 : 3.2 });
    mk('glow', { add: true, ro: 6, role: 'glow', L: 1.2, s: lite ? 3.2 : 5.2 });
    if (lite) mk('gw' + CI[0], { flat: true, ro: 3, role: 'wave', d: .05, L: 1.3, s: 3.4 }); else for (let i = 0; i < 2; i++) mk('wave', { flat: true, ro: 3, role: 'wave', d: .12 + i * .22, L: 1.4, s: 6 - i * .5 });
    const dir = (a0, a1) => { const an = rr() * 6.283, el = a0 + rr() * (a1 - a0); return { dx: Math.cos(an) * Math.cos(el), dz: Math.sin(an) * Math.cos(el), dy: Math.sin(el) }; };
    const bit = (tx, o) => mk(tx, Object.assign({ role: 'bit', d: rr() * .1, tw: (rr() - .5) * 4 }, o));
    const nb = full ? 7 : 0, nsm = full ? 8 : 0;   /* [S182] 非小鳥事件不再放一堆通用小圖案，只留各自的主角 */
    for (let i = 0; i < nb + nsm; i++) { const big = i < nb, ci = big ? CI[i % CI.length] : CI[(rr() * CI.length) | 0]; bit(full ? 'bs' + ci : ['ic03', 'ic11', 'ic00'][i % 3], { mode: 'bb', d: big ? 0 : .12, L: 2.4 * (.85 + rr() * .15) * .85, a: rr() * 6.283, r: Math.sqrt(rr()) * .9, v: 3.83 * (.3 + rr() * .9), s: (big ? .76 + rr() * .33 : .29 + rr() * .21) * (full ? 1 : .7), w: (rr() - .5) * 1.6, rot0: (rr() - .5) * .7, i }); }
    const np = full ? 6 : 0, nc = full ? 8 : 0;
    for (let i = 0; i < np; i++) bit(full ? 'sp' + (i % 3) : 'ic00', Object.assign(dir(0, 1), { mode: 'star', L: .9 + rr() * .5, v: 1 + rr() * 1.4, s: .34 + rr() * .14, i }));
    for (let i = 0; i < nc; i++) bit(full ? 'dt' + (i % 3) : 'ic12', Object.assign(dir(0, 1), { mode: 'dot', L: 1.5 + rr() * .5, v: .6 + rr(), s: .12 + rr() * .1, i }));
    const ex = (tx, n, o) => { for (let i = 0; i < n; i++) bit(tx, Object.assign(dir(.2, 1), { mode: 'star', i }, typeof o === 'function' ? o(i) : o)); };
    if (full) { mk('rs', { ro: 9, role: 'rsr', L: 1.3, s: 3.8 }); ex('f5P', 3, i => ({ L: 1.3 + rr() * .3, v: 1.2 + rr() * 1.2, s: .7 + rr() * .3, nr: 0 })); ex('clY', 2, () => ({ L: 1.2, v: .6 + rr() * .6, s: 1 + rr() * .3, nr: 1 })); ex('clL', 1, () => ({ L: 1.2, v: .6 + rr() * .6, s: .9, nr: 1 })); }
    return ex;
  };
  if (['ring', 'ripple', 'bubble', 'heart', 'morse', 'leaf', 'fly', 'ember', 'appear'].indexOf(kind) < 0) return;
  const EXK = base(kind === 'appear', {   /* [S80b] 全部事件都用小鳥事件的完整星星爆開當基底（原本只有 appear），各事件再疊自己的圖案 */  ring: [0, 1, 2], ripple: [1, 0], bubble: [1], heart: [0, 2], morse: [2, 1], leaf: [0, 2], fly: [0, 1, 2], ember: [2, 0] }[kind]);
  if (kind === 'ring') { life = 2.3; mk('rs', { ro: 9, role: 'rsr', L: 1.3, s: 3.2 }); for (let i = 0; i < 5; i++) mk(i % 3 === 0 ? 'ic07' : i % 3 === 1 ? 'ic06' : 'ic01', { d: i * .11, a: (i - 2) * .55 + (rr() - .5) * .2, s: .36 + rr() * .1, i }); for (let i = 0; i < 4; i++) mk(['ic00', 'ic01', 'ic02'][i % 3], { d: .05 + i * .2, a: rr() * 6.28, r: .3 + rr() * .9, s: .3 + rr() * .2, i }); }   /* [S85] 鐘／風鈴：音符蹦出來＋閃光 */
  else if (kind === 'ripple') { life = 2.6; for (let i = 0; i < 3; i++) { const p = mk('gw' + [1, 0, 1][i], { d: i * .45, flat: true }); p.sp.renderOrder = 3; } }
  else if (kind === 'bubble') { life = 2.2; for (let i = 0; i < 9; i++) mk(i % 3 === 0 ? 'ic08' : 'ic04', { d: rr() * .7, a: rr() * 6.28, r: rr() * .8, s: .22 + rr() * .3 }); }
  else if (kind === 'heart') { life = 2.2; EXK('ic11', 3, () => ({ L: 1.3 + rr() * .3, v: 1 + rr(), s: .6 + rr() * .2, nr: 0 })); for (let i = 0; i < 6; i++) mk(['ic05', 'ic07', 'ic06'][i % 3], { d: i * .12, a: rr() * 6.28, r: rr() * .6, s: .3 + rr() * .18 }); }
  else if (kind === 'morse') { life = 2.6; ['ic09', 'ic18', 'ic17'].forEach(t => EXK(t, 1, () => ({ L: 1.3, v: 1.6, s: .7 }))); for (let i = 0; i < 6; i++) { const dash = i === 1 || i === 4; mk(dash ? 'ic15' : 'ic12', { d: i * .18, i, s: dash ? .34 : .2 }); } }
  else if (kind === 'leaf') { life = 2.6; for (let i = 0; i < 8; i++) mk(i % 2 ? 'ic05' : 'ic06', { d: i * .1, a: i / 8 * 6.28, s: .36 + rr() * .15 }); }
  else if (kind === 'fly') { life = 3.2; EXK('sp2', 3, () => ({ L: 1.3, v: 1 + rr(), s: .4 }));  for (let i = 0; i < 9; i++) mk(i % 2 ? 'ic02' : 'ic01', { d: rr() * .8, a: rr() * 6.28, r: .4 + rr() * 1.4, s: .3 + rr() * .2, i }); }
  else if (kind === 'ember') { life = 1.8; EXK('clP', 2, () => ({ L: 1.3, v: .5 + rr() * .5, s: .8, nr: 1 })); EXK('clY', 1, () => ({ L: 1.3, v: .5, s: .7, nr: 1 })); for (let i = 0; i < 10; i++) mk(i % 2 ? 'ic19' : 'ic00', { d: rr() * .5, a: rr() * 6.28, r: rr() * .5, s: .14 + rr() * .12, i }); }
  else if (kind === 'appear') { life = 1.7; }
  else return;
  /* [S170] 夢幻層（所有事件共用，以小鳥事件的星星為底再延伸）：①兩層粉彩柔光慢慢呼吸擴散 ②一圈淡淡的光環往外飄 ③十幾顆粉彩星塵螺旋往上、忽明忽暗（像泡泡裡的亮粉） */
  try {
    /* [S182] 特效分配：每種事件只用「自己的主角圖案＋一個主色」，其餘層按需要打開（小鳥出現＝完整夢幻爆開；其他事件＝主角＋少量同色星塵）
       鈴／風鈴＝金色＋尖刺碎片　水波＝藍色圈圈　泡泡＝薄荷色泡泡　愛心＝粉紅　摩斯＝金色點線　葉子＝綠　飛行＝藍白＋拖尾星星　餘燼＝粉橘＋碎片 */
    const AP = kind === 'appear', KC = { ring: '#FFE7A8', ripple: '#D6DBFF', bubble: '#CFF1EE', heart: '#FFC9D6', morse: '#FFE7A8', leaf: '#CFF1EE', fly: '#D6DBFF', ember: '#FFC9D6' }[kind] || '#FFD3E0';
    const DC = AP ? ['#FFE7A8', '#FFC9D6', '#D6DBFF', '#CFF1EE'] : [KC, '#FFFFFF'], tint = (p, hex) => { try { p.sp.material.color.set(hex); } catch (e) {} };
    tint(mk('glow', { add: true, ro: 5, role: 'dgl', L: 2.6, s: AP ? 7.5 : 6, d: 0 }), AP ? '#FFD3E0' : KC); if (AP) tint(mk('glow', { add: true, ro: 5, role: 'dgl', L: 2.8, s: 6, d: .3 }), '#D6DBFF');
    tint(mk('rs', { ro: 8, role: 'dring', L: 2.2, s: 4.6, d: .1 }), '#FFFFFF');
    for (let i = 0; i < (AP ? 16 : 5); i++) tint(mk(i % 3 === 0 && AP ? 'ic01' : 'ic00', { add: true, ro: 13, role: 'dust', L: 2.2 + rr() * 1.4, s: .28 + rr() * .3, d: rr() * 1.1, a: rr() * 6.283, r: .35 + rr() * 1.5, i, tw: (rr() - .5) * 2 }), DC[i % DC.length]);
    /* [S171] 參考圖的三段節奏：①蓄力（原本的爆開延後 .32 秒，中心兩團粉紅／薄荷小光團不穩定抖動、色彩偏移）②爆發（白熱核心＋放射尖刺碎片＋地面網點光環）③餘韻（星星帶拖尾沿弧線飛出） */
    ps.forEach(p => { if (p.role !== 'dgl' && p.role !== 'dring' && p.role !== 'dust') p.d += .32; });
    tint(mk('glow', { add: true, ro: 12, role: 'jit', L: .36, s: 1.5, d: 0, i: 0 }), '#FFC0D8'); tint(mk('glow', { add: true, ro: 12, role: 'jit', L: .36, s: 1.5, d: 0, i: 1 }), '#BDEFF0');
    tint(mk('glow', { add: true, ro: 12, role: 'core', L: .5, s: 3.2, d: .3 }), '#FFFFFF');
    const SC = ['#FFFFFF', '#FFD3E0', '#FFE7A8', '#D6DBFF', '#CFF1EE'];
    if (AP || kind === 'ring' || kind === 'ember') for (let i = 0; i < (AP ? 8 : 5); i++) tint(mk('shd', { add: true, ro: 13, role: 'shard', L: .75, s: 1.2, ax: 2, ay: .45, d: .31 + rr() * .05, a: i / 8 * 6.283 + (rr() - .5) * .5, v: 1.3 + rr() * 1.1 }), SC[i % 5]);
    if (AP || kind === 'fly') for (let c = 0, nC = AP ? 5 : 3; c < nC; c++) { const a0 = c / nC * 6.283 + rr() * .8, vv = 2.2 + rr() * 1.6, cv = (rr() < .5 ? -1 : 1) * (.5 + rr() * .7); for (let j = 0; j < 5; j++) tint(mk(j === 0 ? 'ic11' : 'ic00', { add: j > 0, ro: 14, role: 'comet', L: 1.5, s: j === 0 ? .6 : .36, d: .42 + j * .045 + c * .05, a: a0, v: vv, cv, j, i: c }), SC[(c + 1) % 5]); }
    tint(mk('hring', { flat: true, add: true, ro: 3, role: 'hring', L: 1.8, s: 9, d: .34 }), '#FFFFFF');
    /* [S173] 夜晚補光：天黑時事件容易淹沒在暗色裡 → 地上多一圈暖色光池（像路燈照出來的）＋一團更亮的暖白光暈；特效貼圖不吃霧，遠處也不會變暗 */
    { const NK = Math.max(0, Math.min(1, 1 - TOD.day)); if (NK > .1) { const pl = mk('glow', { flat: true, add: true, ro: 2, role: 'npool', L: 3.4, s: 11, d: 0 }); tint(pl, '#FFE3B8'); pl.nk = NK; const wg = mk('glow', { add: true, ro: 6, role: 'dgl', L: 2.4, s: 3.2 + 1.6 * NK, d: .2 }); tint(wg, '#FFF1CE'); wg.nk = NK; life = Math.max(life, 3.8); } }
    life = Math.max(life, 3.6);
  } catch (e) { console.warn('dream', e); }
  EVT.list.push({ kind, g, ps, life, t0: performance.now() / 1000 });
}
function evFxFrame(now) {
  if (!EVT.list.length) return; const nowS = now / 1000, fwd = new THREE.Vector3(); cam.getWorldDirection(fwd); const right = new THREE.Vector3().crossVectors(fwd, cam.up); right.y = 0; right.normalize();
  for (let q = EVT.list.length - 1; q >= 0; q--) {
    const e = EVT.list[q], t = nowS - e.t0; let any = false;
    for (const p of e.ps) {
      const k = (t - p.d) / (p.L || e.life); if (k >= 1) { p.sp.visible = false; continue; } any = true; if (k <= 0) continue; p.sp.visible = true;
      let x = e.g.x, y = e.g.y, z = e.g.z, sc = 1, al = 1, rot = 0; const wob = Math.sin(k * 9 + p.a) * .25;
      switch (p.role ? 'appear' : e.kind) {
        case 'ring': if (p.tex.slice(0, 2) === 'sp') { x += Math.cos(p.a) * p.r; z += Math.sin(p.a) * p.r; y += 1.3 + k * .7; sc = p.s * 2 * Math.sin(k * Math.PI) * (.85 + .15 * Math.sin(nowS * 16 + p.i)); al = 1; rot = k * 2; }
          else { const ax = p.a * (.5 + k * 1.6); x += right.x * ax; z += right.z * ax; y += 1.2 + Math.sin(Math.min(1, k * 1.25) * Math.PI) * 1.3 + k * .5; sc = p.s * 2; al = k < .78 ? 1 : 1 - (k - .78) / .22; rot = Math.sin(k * 9 + p.i) * .3; } break;
        case 'appear': { if (p.role === 'jit') { const am = (1 - k) * .14, o = Math.sin(nowS * 70 + p.i * 3) * am * (p.i ? 1 : -1); x += right.x * o; z += right.z * o; y += 1.2 + Math.cos(nowS * 63 + p.i) * am * .8; sc = p.s * (1 - .55 * k) * (1 + .15 * Math.sin(nowS * 55 + p.i)); al = (k < .85 ? 1 : (1 - k) / .15) * .85; }
          else if (p.role === 'core') { y += 1.2; sc = p.s * (.25 + .9 * (1 - Math.pow(1 - k, 3))); al = Math.pow(1 - k, 1.6); }
          else if (p.role === 'shard') { const ez = 1 - Math.pow(1 - k, 3), r = .3 + p.v * ez; x += right.x * Math.cos(p.a) * r; z += right.z * Math.cos(p.a) * r; y += 1.2 + Math.sin(p.a) * r; sc = p.s * Math.min(1, k / .12 + .15) * (1 - .45 * k); rot = p.a; al = k < .7 ? 1 : 1 - (k - .7) / .3; }
          else if (p.role === 'comet') { const dist = p.v * (1 - Math.pow(1 - k, 2.2)), cu = p.cv * Math.sin(k * Math.PI), ax = Math.cos(p.a) * dist - Math.sin(p.a) * cu, ay = Math.sin(p.a) * dist + Math.cos(p.a) * cu; x += right.x * ax; z += right.z * ax; y += 1.2 + ay + k * .8 - k * k * .6; sc = p.s * (1 - p.j * .15) * Math.min(1, k / .12) * (1 - .4 * k); al = (1 - p.j * .18) * (k < .15 ? k / .15 : k > .7 ? (1 - k) / .3 : 1); rot = p.j ? 0 : k * 4; }
          else if (p.role === 'npool') { const ez = 1 - Math.pow(1 - k, 2); y += .06; sc = p.s * (.55 + .45 * ez); al = Math.sin(Math.min(1, k * 1.1) * Math.PI) * .75 * (p.nk || 1); }
          else if (p.role === 'hring') { y += .1; sc = p.s * (.25 + .75 * (1 - Math.pow(1 - k, 2.2))); al = Math.pow(1 - k, 1.2) * .8; }
          else if (p.role === 'dgl') { const ez = 1 - Math.pow(1 - k, 2); y += 1.2; sc = p.s * (.5 + .5 * ez) * (1 + .06 * Math.sin(nowS * 3 + p.d * 5)); al = Math.sin(Math.min(1, k * 1.15) * Math.PI) * .5; }
          else if (p.role === 'dring') { y += 1.2; const ez = 1 - Math.pow(1 - k, 1.8); sc = p.s * (.2 + .8 * ez); al = Math.pow(1 - k, 1.4) * .55; rot = k * .8; }
          else if (p.role === 'dust') { const an = p.a + k * 2.2; x += Math.cos(an) * p.r * (.5 + k * .6); z += Math.sin(an) * p.r * (.5 + k * .6); y += .5 + k * 2.8 + Math.sin(k * 7 + p.i) * .12; sc = p.s * (.6 + .4 * Math.sin(nowS * 6 + p.i * 1.9)) * Math.min(1, k / .15 + .2); al = Math.sin(k * Math.PI) * (.45 + .55 * Math.abs(Math.sin(nowS * 5 + p.i * 2.3))); rot = k * p.tw * 2; }
          else if (p.role === 'glow') { const ez = 1 - Math.pow(1 - k, 2); y += 1.2; sc = p.s * (.35 + .65 * ez); al = (1 - k) * (k < .12 ? k / .12 : 1) * .85; }
          else if (p.role === 'flash') { y += 1.2; sc = p.s * (.25 + .75 * (1 - Math.pow(1 - k, 2))); al = Math.pow(1 - k, 1.5); }
          else if (p.role === 'ring') { y += .1; const ez = 1 - Math.pow(1 - k, 2.4); sc = p.s * (.15 + .85 * ez); al = (k < .1 ? k / .1 : 1) * Math.pow(1 - k, 1.1) * .95; p.sp.rotation.z = k * 1.4; }
          else if (p.role === 'rsr') { const ez = 1 - Math.pow(1 - k, 2.2); y += 1.3; sc = p.s * (.25 + .75 * ez); al = (k < .12 ? k / .12 : 1) * Math.pow(1 - k, 1.2) * .95; rot = k * 1.6; }
          else if (p.role === 'wave') { y += .09; const ez = 1 - Math.pow(1 - k, 2.4); sc = p.s * (.12 + .88 * ez); al = Math.pow(1 - k, 1.3) * .9; }
          else if (p.mode === 'bb') { const F = .55, tt = t - p.d, DK = q => q <= .35 ? 1.4 * q - 1.2143 * q * q : .3412 + .55 * (q - .35) - .3308 * (q - .35) * (q - .35), SZ = [[0, 0], [.12, 1.4], [.26, 1], [.4, 1.12], [.52, .96], [.75, 1], [1, .7]]; let sz = .7; for (let j = 1; j < SZ.length; j++) if (k <= SZ[j][0]) { const a0 = SZ[j - 1], b0 = SZ[j]; sz = a0[1] + (b0[1] - a0[1]) * (k - a0[0]) / (b0[0] - a0[0]); break; }
            const r = (p.r + p.v * p.L * DK(k)) * F; x += right.x * Math.cos(p.a) * r; z += right.z * Math.cos(p.a) * r; y += 1.3 + Math.sin(p.a) * r + .589 * tt * tt * F; sc = Math.max(.01, p.s * 2.7 * F * sz); rot = p.rot0 + p.w * tt; al = k < .45 ? 1 : 1 - (k - .45) / .55; }
          else {
            const ez = 1 - Math.pow(1 - k, p.mode === 'sw' ? 2 : 3); x += p.dx * p.v * ez; z += p.dz * p.v * ez; y += 1.2 + p.dy * p.v * ez + (p.mode === 'dot' ? k * .8 : -k * k * (p.mode === 'sw' ? .2 : .9));
            if (p.mode === 'sw') { sc = p.s * Math.min(1, k / .12 + .3); al = k < .15 ? k / .15 : Math.pow(1 - (k - .15) / .85, 1.3); rot = Math.atan2(p.dy, p.dx * right.x + p.dz * right.z); }
            else { let pp = 1; if (k < .18) { const w = k / .18 - 1; pp = Math.max(.05, 1 + 2.7 * w * w * w + 1.7 * w * w); } const st = p.mode === 'hero' || p.mode === 'star'; sc = p.s * pp * (st ? .84 + .16 * Math.sin(nowS * 18 + p.i * 2) : 1) * (k > .65 ? 1 - (k - .65) / .35 * .6 : 1); al = p.mode === 'hero' ? (k > .7 ? 1 - (k - .7) / .3 : 1) : (k > .6 ? 1 - (k - .6) / .4 : 1); rot = st && !p.nr ? k * p.tw : 0; }
          } break; }
        case 'ripple': y += .12; sc = (.8 + 6.2 * (1 - Math.pow(1 - k, 2))) * 2; al = Math.pow(1 - k, 1.2) * .9; break;
        case 'bubble': x += Math.cos(p.a) * p.r + right.x * wob; z += Math.sin(p.a) * p.r + right.z * wob; y += .3 + k * 3.2; sc = p.s * 2 * (k > .85 ? 1 + (k - .85) * 6 : .6 + k * .6); al = k > .85 ? 1 - (k - .85) / .15 : .95; break;
        case 'heart': x += Math.cos(p.a) * p.r + right.x * Math.sin(k * 6 + p.a) * .3; z += Math.sin(p.a) * p.r + right.z * Math.sin(k * 6 + p.a) * .3; y += 1 + k * 2.4; sc = p.s * 2 * (k < .15 ? .2 + 1.05 * k / .15 : 1.25 - .25 * Math.min(1, (k - .15) / .1)); al = k < .7 ? 1 : 1 - (k - .7) / .3; rot = Math.sin(k * 7 + p.a) * .2; break;
        case 'morse': { const o = (p.i - 2.5) * .55; x += right.x * o; z += right.z * o; y += 1.7 + k * .5; const bl = k < .5 ? (Math.sin(k * 40) > -.2 ? 1 : .25) : 1; sc = p.s * 2 * Math.min(1, .3 + .7 * k / .08) * 1.6; al = bl * (k < .7 ? 1 : 1 - (k - .7) / .3); break; }
        case 'leaf': { const an = p.a + k * 5, rr = .4 + k * 2.2; x += Math.cos(an) * rr; z += Math.sin(an) * rr; y += .6 + k * 1.8; rot = an * 1.5; sc = p.s * 2; al = k < .15 ? k / .15 : k > .7 ? 1 - (k - .7) / .3 : 1; break; }
        case 'fly': x += Math.cos(p.a + k * 1.2) * p.r; z += Math.sin(p.a + k * 1.2) * p.r; y += .8 + p.i * .18 + Math.sin(k * 3 + p.a) * .3; sc = p.s * 2 * 2.2; al = Math.sin(k * Math.PI) * (.55 + .45 * Math.sin(nowS * 9 + p.i * 1.7)); break;
        case 'ember': x += Math.cos(p.a) * p.r + Math.sin(k * 8 + p.i) * .2; z += Math.sin(p.a) * p.r; y += .4 + k * 3.2; sc = p.s * 2 * (1 - k * .7); al = k < .8 ? 1 : 1 - (k - .8) / .2; rot = k * 3.5; break;
      }
      if (!p.role && e.kind !== 'ripple') sc *= 1.05;   /* [S90] 特效圖案縮小（原 1.9 太大）*/ //   /* [S86b] 事件本體圖案放大，遠看也看得到 */
      if (!p.role && e.kind !== 'ripple' && e.kind !== 'fly' && k < .16) { const q = k / .16 - 1; sc *= Math.max(.05, 1 + 2.70158 * q * q * q + 1.70158 * q * q); }   /* [S85] 出現時 Q 彈一下（過衝回彈） */
      p.sp.position.set(x, y, z); { const ZK = e.kind === 'appear' ? .66 : .46; /* [S97] 事件特效整體縮小（原本太大蓋住角色） */ const IK = /^ic\d\d$/.test(p.tex) ? 1.13 : 1;   /* [S169] 圖案縮成 75% 留邊給光暈，.85÷.75≈1.13 補回原本視覺大小 */ /* [S79] 新圖形有深藍描邊：縮小、略透明，畫面才柔和 */ p.sp.scale.set(sc * ZK * IK * (p.ax || 1), sc * ZK * IK * (p.ay || 1), 1); } p.sp.material.rotation = rot; p.sp.material.opacity = Math.max(0, Math.min(1, al)) * (/^ic\d\d$/.test(p.tex) ? .9 : 1);
    }
    if (!any) { e.ps.forEach(p => { scene.remove(p.sp); p.sp.material.dispose(); if (p.sp.geometry) p.sp.geometry.dispose(); }); EVT.list.splice(q, 1); }
  }
}
/* [S77] 測試：town3d.html?fx=1 → 上方一排按鈕，點一下就在前方 5 公尺放該種特效 */
window.__evfx = k => { try { const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0; f.normalize(); evFx(k, me.x + f.x * 5, me.z - f.z * 5); } catch (e) { console.warn(e); } };
try { if (/[?&]fx=1/.test(location.search)) { const bar = document.createElement('div'); bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;display:flex;flex-wrap:wrap;gap:6px;padding:8px;background:rgba(252,252,252,.9)'; [['ring', '鐘／風鈴'], ['bubble', '水滴／青蛙'], ['heart', '小雞'], ['morse', '蘑菇電報'], ['leaf', '風'], ['fly', '貓頭鷹／蟋蟀'], ['ember', '土裡悄悄話'], ['ripple', '鯨歌'], ['appear', '聲音點出現']].forEach(([k, n]) => { const b = document.createElement('button'); b.textContent = n; b.style.cssText = 'font:700 15px sans-serif;padding:10px 12px;border:2px solid #1F1F1F;border-radius:999px;background:#FDDB88;color:#1F1F1F'; b.onclick = () => window.__evfx(k); bar.appendChild(b); }); addEventListener('DOMContentLoaded', () => document.body.appendChild(bar)); if (document.body) document.body.appendChild(bar); } } catch (e) {}

/* ═════════ [S87] 種下聲音花 → 小鎮立刻看得到反應：聲音粒子從花飛向目標（山／河／小雞／蘑菇），目標做出反應；附近沒有目標就明講原因與方向 ═════════
   和 Unity TownReactions.EnvEvents 同規則（魚 12 m、山邊 25 m、小雞 60 m、蘑菇 40 m）。種之前也能預告：選了種子後，這裡種會不會有反應（envhint 傳給手機的種子盤） */
const RX = { sel: '', key: '', tk: 0 };
function rxCat(tr) {
  tr = String(tr || '');
  if (/蘑菇小電報|蘑菇的滴答|爬樓梯|時鐘|土裡悄悄話|地底的敲擊/.test(tr)) return 'mush';
  if (/水滴|冒泡泡|波波|啵啵|氣泡|放慢雨滴|青蛙|水草|咕嚕|鯨|低吟|海/.test(tr)) return 'fish';   /* [S276] 池底低吟（舊名鯨歌）、海浪是水邊聲音→魚跳；玻璃呼吸（清脆）改歸山唱歌 */
  if (/鳥|雨/.test(tr)) return null;
  if (/小雞|降頻啾聲|啾|花瓣共鳴|花朵的共鳴|風鈴|蟲鳴/.test(tr)) return 'chick';   /* [S321] 手機種花時送的名字是「風鈴」（chime 的 STOK），原本被下面的「風」判成山；Unity 一直把 chime 歸小雞，網頁要一致 */
  if (/風|鐘|雲朵|玻璃|沙沙|拉長和音|大樹伸懶腰|大樹的低鳴|低低震動|貓頭鷹/.test(tr)) return 'mtn';
  if (/火堆|螞蟻|地底|敲擊/.test(tr)) return 'mush';
  return null;
}
const RX_RANGE = { mtn: 25, fish: 10, chick: 16, mush: 16 }, RX_WHO = { mtn: '山', fish: '水邊', chick: '小雞', mush: '蘑菇' };
function rxFind(cat, x, z) {   /* x,z＝Unity 座標；回傳依距離排序的目標 */
  const items = [];
  if (cat === 'mtn') MSING.forEach(q => { const d0 = Math.hypot(x - q.x, z - q.z), k = Math.min(q.r, d0), ex = d0 > 1e-3 ? (x - q.x) / d0 : 0, ez = d0 > 1e-3 ? (z - q.z) / d0 : 0; items.push({ x: q.x + ex * k, z: q.z + ez * k, d: Math.max(0, d0 - q.r), q }); });
  else if (cat === 'fish') { if (WATER.on && WATER.river && WATER.river.length > 1) { const R = WATER.river; let bd = 1e9, bx = 0, bz = 0, bi0 = 0, bu0 = 0; for (let i = 0; i < R.length - 1; i++) { const ax = R[i][0], az = R[i][1], abx = R[i + 1][0] - ax, abz = R[i + 1][1] - az, l2 = abx * abx + abz * abz || 1, u = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / l2)), cx = ax + abx * u, cz = az + abz * u, d = Math.hypot(x - cx, z - cz); if (d < bd) { bd = d; bx = cx; bz = cz; bi0 = i; bu0 = u; } } const hw0 = R[bi0][2] + (R[bi0 + 1][2] - R[bi0][2]) * bu0; items.push({ x: bx, z: bz, d: Math.max(0, bd - hw0) }); }   /* [S198] 距離改從「河岸」算（原本從河中線算，寬河的岸邊反而被判太遠） */ WATER.ponds.forEach(pp => { if (!PONDF.on || !PONDF.list.length || PONDF.list[0].pd !== pp) return; const dx = x - pp.x, dz = z - pp.z, dd = Math.hypot(dx, dz); let a = Math.atan2(dz, dx); if (a < 0) a += Math.PI * 2; const f0 = a / (Math.PI * 2) * 64, i0 = Math.floor(f0) % 64, i1 = (i0 + 1) % 64, r = pp.r[i0] + (pp.r[i1] - pp.r[i0]) * (f0 - Math.floor(f0)); items.push(dd < r ? { x, z, d: 0, pond: pp } : { x: pp.x + Math.cos(a) * r, z: pp.z + Math.sin(a) * r, d: dd - r, pond: pp }); }); }   /* [S196] 魚事件：河邊或池塘邊（池塘裡也有魚），離水 9 公尺內才算 */
  else if (cat === 'chick') { ACT.map.forEach(o => { if (o.k === 'chick' || o.k === 'rooster') { const px = o.g.position.x, pz = -o.g.position.z; items.push({ x: px, z: pz, d: Math.hypot(px - x, pz - z) }); } }); if (!items.length) ((SPOT.L && SPOT.L.props) || []).forEach(t => { if (t[0] === 'rooster') items.push({ x: t[1], z: t[3], d: Math.hypot(t[1] - x, t[3] - z) }); }); }
  else if (cat === 'mush') MUSH.items.forEach(a => { if (a.hide) return; const st = MUSH.act.get(a), px = st ? st.x : a.t[1], pz = st ? st.z : a.t[3]; items.push({ x: px, z: pz, d: Math.hypot(px - x, pz - z), a }); });
  items.sort((p, q) => p.d - q.d); const R0 = RX_RANGE[cat] || 0;
  return { cat, items, inr: items.filter(o => o.d <= R0), near: items[0] || null };
}
function rxArrow(dx, dzU) {   /* 目標相對「鏡頭朝向」的箭頭 */
  const f = new THREE.Vector3(); cam.getWorldDirection(f); const tx = dx, tz = -dzU, a = Math.atan2(f.x * tz - f.z * tx, f.x * tx + f.z * tz), i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][i];
}
function rxTag(lines, ok) {   /* 小提示牌：字會自動縮到放得下 */
  const c = document.createElement('canvas'), g = c.getContext('2d'), W = 640, lh = 64; let fs = 46; const font = n => '700 ' + n + 'px "jf-full","PingFang TC","Microsoft JhengHei",system-ui,sans-serif';
  g.font = font(fs); let mw = Math.max(...lines.map(l => g.measureText(l).width)); if (mw > W - 90) { fs = Math.max(26, Math.floor(fs * (W - 90) / mw)); g.font = font(fs); mw = Math.max(...lines.map(l => g.measureText(l).width)); }
  const tw = Math.min(W - 16, mw + 80), H = lines.length * lh + 30; c.width = W; c.height = H + 14; g.font = font(fs);
  const x0 = (W - tw) / 2, bg = '#FFFFFF';
  g.fillStyle = 'rgba(42,26,68,.22)'; g.beginPath(); g.roundRect(x0, 10, tw, H, 34); g.fill(); g.fillStyle = bg; g.beginPath(); g.roundRect(x0, 4, tw, H, 34); g.fill(); 
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#2A1A44'; lines.forEach((l, i) => g.fillText(l, W / 2, 4 + 15 + lh / 2 + i * lh));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); const k = 2.3; sp.scale.set(k, k * c.height / W, 1); sp.renderOrder = 10; return sp;
}
function rxSay(lines, wx, wz, ok) {
  const sp = rxTag(lines, ok); sp.position.set(wx, 3.2, -wz); scene.add(sp); const t0 = performance.now();
  (function tick() { const a = (performance.now() - t0) / 1000; if (a >= 4.6) { scene.remove(sp); try { sp.material.map.dispose(); sp.material.dispose(); } catch (e) {} return; } sp.position.y = 3.2 + Math.min(a, 1.2) * .45; sp.material.opacity = a < .2 ? a / .2 : a > 4 ? (4.6 - a) / .6 : 1; requestAnimationFrame(tick); })();
}
function rxBeam(wx, wz, tx, tz, d0, cat, ty) {   /* [S188] ty＝目標高度（山：飛到山的臉那麼高，不再貼著山腳橫著飛一排點） */   /* 聲音粒子從花飛向目標，到了目標那邊再放該事件的特效 */
  const col = { mtn: 1, fish: 1, chick: 0, mush: 2 }[cat] || 0, ps = [], N = 8;
  for (let i = 0; i < N; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: evTex('sp' + ((i + col) % 3)), transparent: true, depthWrite: false, opacity: 0 })); sp.renderOrder = 9; sp.visible = false; scene.add(sp); ps.push(sp); }
  const t0 = performance.now() / 1000 + (d0 || 0), A = new THREE.Vector3(wx, 1.5, -wz), B = new THREE.Vector3(tx, ty || 1.4, -tz), dist = A.distanceTo(B), arc = Math.min(6, 1.2 + dist * .14), dur = Math.max(.9, Math.min(1.9, dist / 13)); let hit = false;
  (function tick() {
    const t = performance.now() / 1000 - t0;
    ps.forEach((sp, i) => { const k = (t - i * .07) / dur; if (k >= 1 || k <= 0) { sp.visible = false; return; } sp.visible = true; const e = k * k * (3 - 2 * k); sp.position.set(A.x + (B.x - A.x) * e, A.y + (B.y - A.y) * e + Math.sin(e * Math.PI) * arc, A.z + (B.z - A.z) * e); const s = .75 * (1 - .35 * k); sp.scale.set(s, s, 1); sp.material.opacity = k < .12 ? k / .12 : k > .8 ? (1 - k) / .2 : 1; sp.material.rotation = k * 5; });
    if (!hit && t > dur * .85) { hit = true; try { if (cat !== 'mtn') evFx({ fish: 'bubble', chick: 'heart', mush: 'morse' }[cat], tx, tz, cat === 'chick'); } catch (e) {} }   /* [S293] 小雞：只留愛心（柔和版），不再接「小鳥降落大星爆」和音符光圈（太多、太亮、蓋住小雞） */   /* [S79j] 小雞：愛心（預告）→ 到達時小鳥降落那種大星星爆開 → 音符飄起（Unity 同順序：heart／arrive／notes） */
    if (t < dur + N * .07 + .1) requestAnimationFrame(tick); else ps.forEach(sp => { scene.remove(sp); sp.material.dispose(); });
  })();
}
/* [S403] 蘑菇找落點：不壓到樹、房子、石頭、角色的碰撞框（sx,sz＝出發點，一開始就壓到的框不算，不然會卡住） */
function mushFree(x, z, r, sx, sz) {
  const from = sx !== undefined;
  for (const c of colliders) { if (c.mush) continue; const R = c.r + r; if (Math.hypot(c.x - x, c.z - z) < R && !(from && Math.hypot(c.x - sx, c.z - sz) < R)) return false; }
  for (const b of boxes) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r && !(from && sx > b.x0 - r && sx < b.x1 + r && sz > b.z0 - r && sz < b.z1 + r)) return false;
  return true;
}
/* 不跳到別朵蘑菇身上（本來就疊在一起的可以跳開） */
function mushCrowd(st, x, z) { for (const o of MUSH.act.values()) { if (o === st) continue; const ox = o.h ? o.h.x1 : o.x, oz = o.h ? o.h.z1 : o.z, d = Math.hypot(ox - x, oz - z); if (d < .75 && d < Math.hypot(ox - st.x, oz - st.z)) return true; } return false; }
/* 下一跳落在哪：直走不行就左右偏；都不行回傳 null */
function mushStep(st, tx, tz) {
  const D = Math.hypot(tx - st.x, tz - st.z), step = Math.min(D, D > 8 ? 1.7 : 1.15), base = Math.atan2(tz - st.z, tx - st.x); st.side = st.side || 1;
  for (let i = 0; i < 7; i++) {
    const off = i ? Math.ceil(i / 2) * .61 * (i % 2 ? st.side : -st.side) : 0, len = i ? Math.max(step, .8) : step, x = st.x + Math.cos(base + off) * len, z = st.z + Math.sin(base + off) * len;
    if ([.35, .65, 1].every(u => mushFree(st.x + (x - st.x) * u, st.z + (z - st.z) * u, .35, st.x, st.z)) && !mushCrowd(st, x, z)) { if (i) st.side = Math.sign(off); return [x, z]; }
  }
  st.side = -st.side; return null;
}
function mushLure(items, wx, wz) {   /* 蘑菇一跳一跳圍到花旁邊就留在那裡，新的一輪才回原位（Unity 有在跑時以 Unity 為準） */
  const now = performance.now(); if (ACT.uAny && now - ACT.uAny < 3500) return;   /* [S108] 原本註解寫「以 Unity 為準」但程式沒擋：網頁自己選一組蘑菇、自己決定圍的位置，會蓋掉 Unity 回報的位置＝兩邊不同步。Unity 在跑時只吃 /actors */
  const taken = []; MUSH.act.forEach((o, a) => { if (o.bx != null && !items.includes(a)) taken.push([o.bx, o.bz]); });
  MUSH.items.forEach(a => { if (!a.hide && !items.includes(a) && !MUSH.act.has(a) && Math.hypot(a.t[1] - wx, a.t[3] - wz) < 6) taken.push([a.t[1], a.t[3]]); });
  items.forEach((a, i) => {
    let st = MUSH.act.get(a); if (!st) { st = { x: a.t[1], y: a.t[2], z: a.t[3], ry: a.t[4], seen: now }; MUSH.act.set(a, st); }
    const a0 = Math.atan2(st.z - wz, st.x - wx); let tx = st.x, tz = st.z, ok = false;   /* 優先找自己這一側的空位，不用穿過花 */
    for (let r = 2.1; r <= 4.5 && !ok; r += .7) for (let j = 0; j < 12; j++) { const an = a0 + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * .5236, x = wx + Math.cos(an) * r, z = wz + Math.sin(an) * r; if (!taken.some(q => Math.hypot(q[0] - x, q[1] - z) < Math.max(.95, a.t[5] * .9)) && mushFree(x, z, .35)) { tx = x; tz = z; ok = true; break; } }
    taken.push([tx, tz]); st.lure = { until: now + Math.max(9000, Math.min(20000, 5000 + Math.hypot(tx - st.x, tz - st.z) * 650)), tx, tz, fx: wx, fz: wz }; st.rest = now + i * 130; st.h = null; st.fails = 0;
    st.bx = tx; st.bz = tz; st.br = Math.atan2(wx - tx, wz - tz) * 180 / Math.PI;
  });
}
const RX_OKTXT = { mtn: '山在回應你', fish: '魚聽到了！', chick: '小雞聽到了！', mush: '蘑菇收到電報了！' }, RX_NOTXT = { mtn: '山太遠了…', fish: '這裡沒有水…', chick: '這附近沒有小雞…', mush: '蘑菇太遠了…' }, RX_NAME = { mtn: '最近的山', fish: '最近的河', chick: '最近的小雞', mush: '最近的蘑菇' };
/* [S79] 事件鏡頭（手機視角）：只有「自己種的花」觸發的事件才切鏡，所以不會所有玩家同時看到同一個畫面。
   同 Unity：魚 5m 低角度、山＝山寬 1.2 倍略仰、小雞 3.5m、蘑菇 4.5m；切過去 0.3 秒左右、停 5～6 秒、冷卻 12 秒；對話／小鳥演出／別的鏡頭中不切 */
let evShotNext = 0;
/* [S79h] 種花的玩家要「親眼看到事件」：原本有 12 秒冷卻、對話／小鳥演出中就整個放棄、鏡頭固定看花（雞和蘑菇是從遠處跑來，常常根本沒拍到）。
   現在：① 自己種的花一定切（不吃冷卻，會蓋掉上一個事件鏡頭）；對話／小鳥演出中就排隊，最多等 7 秒；② 小雞／蘑菇：鏡頭放在花的另一側（迎面拍牠們衝過來），視線追著牠們；
   ③ 魚：視線追著跳起來的那條魚；④ 山：從小鎮中心那一側拍山的正面。和 Unity 事件鏡頭同一套角度 */
const EVQ = { req: null }, EVC = { shot: null, cat: '' };
function evShot(cat, wx, wz, T) { EVQ.req = { cat, wx, wz, T, exp: performance.now() + 7000 }; evShotTry(); }
function evShotPick(cx, cz, base, dist, camH, lookV, opt) {
  const mk = (x, z) => ({ p: U(x, camH, z), l: lookV });
  let first = null; const KS = opt && opt.ks || [1, .9, .8], OFFS = opt && opt.offs || [0, .6, -.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6];
  for (const k of KS) for (const off of OFFS) {
    const x = cx + Math.sin(base + off) * dist * k, z = cz + Math.cos(base + off) * dist * k; if (!first) first = mk(x, z);
    if (opt && opt.free ? opt.free(x, z) : (spotFree(x, z) && !rayBlocked(x, z, cx, cz))) return mk(x, z);
  }
  return first;
}
function evShotTry() {
  const r = EVQ.req; if (!r) return; const now = performance.now(); if (now > r.exp) { EVQ.req = null; return; }
  if (TK.on || B.phase || PAUSED || !me || (shot && shot.cine && now < shot.until)) return;   /* 對話／小鳥演出中：先排隊 */
  EVQ.req = null; const { cat, wx, wz, T } = r;
  let cx = wx, cz = wz, dist = 5.5, camH = 1.5, lookH = .6, dur = 6000, base = Math.atan2(me.x - wx, me.z - wz), lf = null, pf = null, pf0 = null;
  const fl3 = () => U(wx, .6, wz);
  const SMT = { x: null, z: 0, t: 0 }, sm = (gx, gz) => { const n = performance.now(); if (SMT.x === null) { SMT.x = gx; SMT.z = gz; } else if (n > SMT.t) { const k = 1 - Math.exp(-(n - SMT.t) / 1000 * 3); SMT.x += (gx - SMT.x) * k; SMT.z += (gz - SMT.z) * k; } SMT.t = n; return [SMT.x, SMT.z]; };   /* [S196] 鏡頭追的目標先低通（約 0.3 秒跟上）：動物位置是快照內插，鏡頭直接咬住會跟著抖 */
  const follow = (px, pz) => { dist = 4.8; camH = 1.0; dur = 8500; const dx = wx - px, dz = wz - pz; if (dx * dx + dz * dz > 4) base = Math.atan2(dx, dz); };   /* 鏡頭放在「牠們跑來方向」的前方＝花的另一側，迎面拍 */
  if (cat === 'chick') {
    const t = T[0]; let best = null, bd = 1e9; ACT.map.forEach(o => { if (o.k !== 'chick' && o.k !== 'rooster') return; const d = Math.hypot(o.g.position.x - (t ? t.x : wx), -o.g.position.z - (t ? t.z : wz)); if (d < bd) { bd = d; best = o; } });
    if (best) { follow(best.g.position.x, -best.g.position.z); dist = 3.8; camH = .9; dur = 9000; pf0 = p => { const g = best.g.position, sq = sm(g.x, -g.z), gx = sq[0], gz = sq[1], dx = wx - gx, dz = wz - gz, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, k = Math.max(1.2, Math.min(2.6, L - .6)); if (L > 1.8 && shot && shot.t0) shot.until = Math.min(shot.t0 + 15000, Math.max(shot.until, performance.now() + 2500)); p.copy(U(gx + ux * k - uz * .9, .8, gz + uz * k + ux * .9)); };   /* [S180] 鏡頭離地由 .5 抬到 .8，避免被草擋住 */ /* [S178] 超近特寫：鏡頭一路貼在領頭雞前方 1.2～2.6 m、離地 .5，拍牠開心跑向花 */ const V3 = new THREE.Vector3(); lf = () => { const g = best.g.position, sq = sm(g.x, -g.z), f = fl3(), dx = g.x - f.x, dz = g.z - f.z, L = Math.hypot(dx, dz) || 1; return V3.set(sq[0], .42, -sq[1]); if (L > 10) return V3.set(f.x + dx / L * 10, .45, f.z + dz / L * 10); if (L > 2.4) return V3.set(g.x, .4, g.z); const k = 1 - L / 2.4; return V3.set(g.x + (f.x - g.x) * k * .8, .4 + .2 * k, g.z + (f.z - g.z) * k * .8); }; }   /* [S172] 小雞特寫：鏡頭貼近放低（3.6 m、離地 .6）；10 m 外看著牠們跑來的方向，進到 10 m 就盯著領頭雞衝過來，2.4 m 內視線慢慢滑向花，拍到牠們圍著花開心跳；整段 6.5 秒（雞跑得更快了） */
    else { dist = 8.5; camH = 2.2; dur = 8000; }
  } else if (cat === 'mush') {
    const t = T[0], a = t && t.a; if (a) { const pos = () => { const st = MUSH.act.get(a); return sm(st ? st.x : a.t[1], st ? st.z : a.t[3]); }; const p0 = pos(); follow(p0[0], p0[1]); dist = 4.0; camH = .9; dur = 9000; pf0 = p => { const q = pos(), gx = q[0], gz = q[1], dx = wx - gx, dz = wz - gz, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, k = Math.max(1.4, Math.min(2.8, L - .6)); if (L > 1.8 && shot && shot.t0) shot.until = Math.min(shot.t0 + 15000, Math.max(shot.until, performance.now() + 2500)); p.copy(U(gx + ux * k - uz * .9, .8, gz + uz * k + ux * .9)); }; lf = () => { const q = pos(); return U(q[0], .45, q[1]); }; }   /* [S180] 蘑菇也改成貼近特寫：鏡頭停在領頭蘑菇前方 1.4～2.8 m、離地 .8（高過草、不被玩家擋住），一路跟著牠跳向花 */
  } else if (cat === 'fish') {
    const t = T[0]; if (t) { cx = t.x; cz = t.z; } const fj = FISH.jt && performance.now() - FISH.jt < 2000; if (fj) { cx = FISH.jx; cz = FISH.jz; base = Math.atan2(FISH.jtx || 0, FISH.jtz || 1); { const toMe = Math.atan2(me.x - cx, me.z - cz); let dA = toMe - base; dA = Math.atan2(Math.sin(dA), Math.cos(dA)); base += (dA >= 0 ? 1 : -1) * 1.1; } }   /* [S274] 魚鏡頭改側面（約 63°、站在靠玩家那一側），不再正對著魚頭拍 */ dist = fj ? 7.5 : 9; camH = fj ? 2.1 : 2.4; dur = 5500;   /* [S393] 4.2 m 在直向手機上太貼臉、河魚往前跳 4 m 會出框 → 拉到 7.5 m、高 2.1 */   /* [S198] 鏡頭放在魚「前進方向的正前方」：魚迎面跳向鏡頭 */   /* [S188] 鏡頭以「跳起來的那條魚」為中心、貼低一點從玩家那側拍（原本以河上最近點為中心，魚常在畫面邊緣） */   /* [S80d] 魚事件鏡頭太近→拉遠到 9 m、抬高 */
    lf = () => U(cx, fj ? .7 : .55, cz);   /* [S197] 魚事件鏡頭位置、視線都固定在跳起來的地點（不追著跳動的魚，畫面才穩） */
  } else if (cat === 'mtn') {
    const a = T[0], b = T[1]; if (!a) return; cx = b ? (a.x + b.x) / 2 : a.x; cz = b ? (a.z + b.z) / 2 : a.z; const span = (b ? Math.hypot(a.x - b.x, a.z - b.z) : 0) + 8;
    dist = Math.max(24, span * 2); camH = 4.0; lookH = 5.5; dur = 7500;   /* [S80e] 山也拉遠：整座山＋周圍都要入鏡，鏡頭抬高一點、多停 1 秒 */ base = Math.atan2(-cx, -cz);   /* 山的正面朝小鎮（沒有朝向資料時的備案） */
    { let bq = null, bd = 1e9; MSING.forEach(q => { const d = Math.hypot(q.x - a.x, q.z - a.z); if (d < bd) { bd = d; bq = q; } }); if (bq && bq.fx !== undefined) { cx = bq.x; cz = bq.z; base = Math.atan2(bq.fx, bq.fz); dist = Math.max(22, bq.r * 2.6 + 10); if (bq.h) { camH = Math.max(2, bq.h * .3); lookH = bq.h * .72; dist = Math.max(dist, bq.h * 2.1); } } }   /* [S137] 以最近的那座山為主，鏡頭放在山臉正前方（原本從小鎮中心＋偏 34° 拍，常變側面） */
  }
  let po = cat === 'fish' ? { ks: [1, 1.12, .92] } : null;   /* [S393] 被樹擋住時也不要縮回太近 */
  if (cat === 'chick' || cat === 'mush') {   /* [S200] 雞／蘑菇：只拍動物、不拍花和玩家（玩家暫時隱藏）；鏡頭站在牠們「前進方向的正前方」，一路退著拍牠們走過來：先慢慢推近、再拉遠 */
    let getPos = null, GRPR = 0;   /* [S265] GRPR＝整群雞的散開半徑 */
    if (cat === 'chick') { const t = T[0]; let best = null, bd = 1e9; ACT.map.forEach(o => { if (o.k !== 'chick' && o.k !== 'rooster') return; const d = Math.hypot(o.g.position.x - (t ? t.x : wx), -o.g.position.z - (t ? t.z : wz)); if (d < bd) { bd = d; best = o; } }); if (best) { const grp = []; ACT.map.forEach(o => { if ((o.k === 'chick' || o.k === 'rooster') && Math.hypot(o.g.position.x - best.g.position.x, o.g.position.z - best.g.position.z) < 7) grp.push(o);   /* [S314] 一群只算領頭雞 7 m 內的（原本 14 m：兩隻離很遠時，群中心是一塊空地，鏡頭拍到空地） */
         }); if (!grp.length) grp.push(best);   /* [S265] 公雞＋所有小雞當一群取景：看向整群中心，距離依散開範圍加大 */
        getPos = () => { let sx = 0, sz = 0; grp.forEach(o => { sx += o.g.position.x; sz += -o.g.position.z; }); sx /= grp.length; sz /= grp.length; let r = 0; grp.forEach(o => { r = Math.max(r, Math.hypot(o.g.position.x - sx, -o.g.position.z - sz)); }); GRPR = r; return sm(sx, sz); }; } }
    if (cat === 'chick' && !getPos && T[0] && T[0].d > 1.5) { const tx0 = T[0].x, tz0 = T[0].z; getPos = () => [tx0, tz0]; }   /* [S314] 沒有 Unity 回報的小雞時，鏡頭改拍最近的公雞／小雞位置（原本退回只看花，畫面裡根本沒有雞） */
    if (cat === 'mush') { const a0 = T[0] && T[0].a; if (a0) { const grp = T.slice(0, 5).map(o => o.a).filter(a => a && Math.hypot(a.t[1] - a0.t[1], a.t[3] - a0.t[3]) < 7);   /* [S406] 跟整群（領頭那朵 7 m 內）的中心 */
      getPos = () => { let sx = 0, sz = 0; grp.forEach(a => { const st = MUSH.act.get(a); sx += st ? st.x : a.t[1]; sz += st ? st.z : a.t[3]; }); return sm(sx / grp.length, sz / grp.length); }; } }
    try { if (me && me.obj) { me.obj.visible = false; EVC.hid = true; } } catch (e) {}
    if (getPos) {
      const p0 = getPos(); let ux = wx - p0[0], uz = wz - p0[1]; const L0 = Math.hypot(ux, uz); if (L0 > 1.5) { ux /= L0; uz /= L0; } else { ux = me.x - wx; uz = me.z - wz; const l2 = Math.hypot(ux, uz); if (l2 > .5) { ux /= l2; uz /= l2; } else { ux = 0; uz = 1; } }
      const ch = cat === 'chick' ? .8 : .95, ez = v => v * v * (3 - 2 * v); let angO = 0, kO = 1, chkT = 0, angS = null, kS = 1, tS = 0; const skip = cat === 'mush' ? new Set(MUSH.items.map(a => a.im)) : null;   /* [S322] 找視線的搜尋最多每 0.25 秒做一次（chkT／kO 記住上次結果），不再每幀最多 60 次射線 */ /* [S314] angO＝目前繞著動物轉的角度（被樹／房子擋住才換邊，不會每幀亂跳） */
      pf = p => { const q = getPos(), tt = (performance.now() - (shot && shot.t0 || now)) / 1000, la = Math.hypot(wx - q[0], wz - q[1]);
        if (false && la > 1.8 && shot && shot.t0) shot.until = Math.min(shot.t0 + 15000, Math.max(shot.until, performance.now() + 2500));
        let dd = tt < 4.5 ? 11 + (6.5 - 11) * ez(tt / 4.5) : 6.5 + (9 - 6.5) * ez(Math.min(1, (tt - 4.5) / 3.5)), hh = cat === 'mush' ? 1.5 : ch;   /* [S273] 蘑菇鏡頭拉遠（原 7→3.2→5.8 m、離地 .95 會貼進蘑菇傘穿模）：11→6.5→9 m、離地 1.5 */
        if (cat === 'chick') { const bb = Math.max(5.2, 3.4 + GRPR * 1.5); dd = tt < 4.5 ? bb + 2.4 - 2.4 * ez(tt / 4.5) : bb + 1.2 * ez(Math.min(1, (tt - 4.5) / 3.5)); hh = 2.3 + GRPR * .15; }   /* [S292] 小雞改特寫：整群約 4～5 m 寬，原本鏡頭 9～15 m 遠（被樹擋再縮），小雞只佔畫面一小塊 → 約 5～8 m、從略遠推近，再微微拉開，高度 2.3 俯拍避開前景草 */
        const nT = performance.now();   /* [S406] 原本：檢查失敗的那一幀用另一套位置，下一幀又跳回來＝畫面跳針 */
        if (!chkT || nT - chkT >= 250) { chkT = nT; let okp = false;
          for (const off of [angO, 0, .5, -.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) { const c0 = Math.cos(off), s0 = Math.sin(off), vx = ux * c0 - uz * s0, vz = ux * s0 + uz * c0; for (const kk of [1, .8, .65]) { const d = dd * kk, xx = q[0] + vx * d, zz = q[1] + vz * d; if (spotFree(xx, zz) && !rayBlocked(xx, zz, q[0], q[1], skip)) { angO = off; kO = kk; okp = true; break; } } if (okp) break; }   /* [S314] 鏡頭到動物之間不能有樹／房子擋住：被擋就繞著動物換個角度 */
          if (!okp && angS === null) { const min = cat === 'mush' ? 6 : 3; for (let i = 0; i < 5 && !spotFree(q[0] + ux * dd * kO, q[1] + uz * dd * kO); i++) kO = Math.max(min / dd, kO * .9); } }
        if (angS === null) { angS = angO; kS = kO; } else { const e = 1 - Math.exp(-Math.min(.1, (nT - tS) / 1000) * 2.5); angS += Math.atan2(Math.sin(angO - angS), Math.cos(angO - angS)) * e; kS += (kO - kS) * e; }
        tS = nT; const c1 = Math.cos(angS), s1 = Math.sin(angS), x = q[0] + (ux * c1 - uz * s1) * dd * kS, z = q[1] + (ux * s1 + uz * c1) * dd * kS; p.copy(U(x, hh, z)); };
      lf = () => { const q = getPos(); return U(q[0], cat === 'chick' ? .5 : .45, q[1]); };
      cx = p0[0]; cz = p0[1]; dist = cat === 'chick' ? 7.6 : 10; camH = cat === 'chick' ? 2.4 : 1.5; dur = 9000; base = Math.atan2(ux, uz); po = { offs: [0], ks: [1], free: () => true };
    } else {   /* 找不到動物：退回「花的側面、看向花」的固定鏡頭 */
      let ux = wx - me.x, uz = wz - me.z; const L = Math.hypot(ux, uz); if (L > .8) { ux /= L; uz /= L; } else { ux = Math.sin(me.yaw); uz = Math.cos(me.yaw); }
      cx = wx; cz = wz; dist = cat === 'chick' ? 8 : 5.2; camH = cat === 'chick' ? 2.2 : 1.3; dur = 8500; base = Math.atan2(-uz, ux); pf = null; lf = () => U(wx, .55, wz); lookH = .55;
      po = { offs: [0, .18, -.18, .36, -.36], ks: [1, .85, 1.12], free: (x, z) => !colliders.some(c => Math.hypot(c.x - x, c.z - z) < c.r + .8) };
    }
  }
  if (cat === 'mtn') {   /* [S167] 山事件鏡頭常停在大樹旁／樹幹後面，整個畫面只看到樹幹：先找「離樹夠遠、到山中間的視線沒有樹擋」的位置（正面 ±35° 內），都沒有才退回原本的寬鬆條件 */
    const clear = (x, z, pad, lpad) => { for (const c of colliders) { if (Math.hypot(c.x - x, c.z - z) < c.r + pad) return false; if (lpad > 0 && c.r < 5) { const vx = cx - x, vz = cz - z, L2 = vx * vx + vz * vz, k = L2 ? ((c.x - x) * vx + (c.z - z) * vz) / L2 : 0; if (k > .05 && k < .97 && Math.hypot(c.x - (x + vx * k), c.z - (z + vz * k)) < c.r + lpad) return false; } } return true; };
    let okS = false; const strict = { offs: [0, .2, -.2, .4, -.4, .62, -.62], ks: [1, 1.15, .85, 1.3, .7], free: (x, z) => { const r = clear(x, z, 4.5, 2.4); if (r) okS = true; return r; } };
    let pk0 = evShotPick(cx, cz, base, dist, camH, U(cx, lookH, cz), strict);
    po = okS ? null : { offs: [0, .22, -.22, .45, -.45], ks: [1, 1.15, 1.3, .85], free: (x, z) => !colliders.some(c => Math.hypot(c.x - x, c.z - z) < c.r + .8) };
    if (okS) {
      /* [S200] 山：鏡頭在山臉正前方「環繞掃過去」（±最多 28°，路徑上樹不擋才掃），山越高退得越遠一點，邊掃邊微微升高 */
      const px = pk0.p.x, pz = -pk0.p.z, bA = Math.atan2(px - cx, pz - cz), dd0 = Math.hypot(px - cx, pz - cz) * 1.3; let sw = 0; for (const sv of [.12, .24, .36, .5]) { const okA = [bA + sv, bA - sv].every(an => clear(cx + Math.sin(an) * dd0, cz + Math.cos(an) * dd0, 3.5, 0)); if (okA) sw = sv; else break; }
      if (sw >= .12) { dur = 9000; pf = p => { const tt = Math.max(0, Math.min(1, (performance.now() - (shot && shot.t0 || now)) / 8200)), e = tt * tt * (3 - 2 * tt), an = bA - sw + 2 * sw * e; p.copy(U(cx + Math.sin(an) * dd0, camH * (1 + .35 * e), cz + Math.cos(an) * dd0)); }; }
      shot = { p: pk0.p, l: pk0.l, lf, pf, t0: now, until: now + dur, r: 4 }; evShotNext = now + dur + 3000; EVC.shot = shot; EVC.cat = cat; try { post({ tunein: 'evcam', on: 1, cat, ms: dur }); } catch (e) {} return; }
  }   /* [S149] 山事件：只准小角度偏移（±25°）、不拿「射線被山本身擋住」當理由換邊，鏡頭才會停在山臉正前方 */
  const pk = evShotPick(cx, cz, base, dist, camH, U(cx, lookH, cz), po); if (!pk) return;
  shot = { p: pk.p, l: pk.l, lf, pf, t0: now, until: now + dur, r: (cat === 'chick' || cat === 'mush') ? 5 : 4 }; evShotNext = now + dur + 3000;
  if (cat === 'fish' && FISH.pj && FISH.pj.jmp && now < FISH.pj.jmp.t0 + 200) { FISH.pj.jmp.t0 = now + 1300; FISH.jt = now + 1300; FISH.jx = FISH.pj.x; FISH.jz = FISH.pj.z; }   /* [S268] 鏡頭開始才算起：池塘魚鏡頭到位後再跳（原本鏡頭還在移動時魚已經跳完） */
  EVC.shot = shot; EVC.cat = cat; try { post({ tunein: 'evcam', on: 1, cat, ms: dur }); } catch (e) {}   /* [S153] 通知手機：現在鏡頭被事件接管（顯示說明＋可點一下回到自己） */
}
setInterval(() => { try { { const live = !!(shot && performance.now() < shot.until && (shot.cine || shot === EVC.shot)); if (live && !EVC.hid && me && me.obj) { me.obj.visible = false; EVC.hid = true; } else if (!live && EVC.hid) { EVC.hid = false; if (me && me.obj) me.obj.visible = true; } } evShotTry(); if (EVC.shot && TK.on && shot === EVC.shot) shot = null;   /* [S185] 開始跟居民對話時，事件鏡頭立刻結束（原本鏡頭繼續跑，對話卡蓋掉半個畫面） */
  if (EVC.shot && (shot !== EVC.shot || performance.now() > EVC.shot.until)) { EVC.shot = null; post({ tunein: 'evcam', on: 0 }); } } catch (e) {} }, 250);
addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'evskip' && EVC.shot) { if (shot === EVC.shot) shot = null; EVC.shot = null; evShotNext = 0; post({ tunein: 'evcam', on: 0 }); } });   /* [S153] 玩家點「回到自己」→ 立刻結束事件鏡頭 */
function townReact(cat, wx, wz, mine) {
  const R = rxFind(cat, wx, wz), near = me && Math.hypot(wx - me.x, wz - me.z) < 45; if (!mine && !near) return;
  const ok = R.inr.length > 0; let lines;
  if (ok) {
    const T = R.inr.slice(0, cat === 'mush' ? 5 : cat === 'fish' ? 1 : 3); lines = [RX_OKTXT[cat]];
    if (cat === 'fish') { const jt0 = FISH.jt; if (!(T[0] && T[0].pond && pondFishCue(wx, wz, mine ? 1300 : 0))) cueFireAt(wx, wz, 9); if (FISH.jt !== jt0) { try { fishShow(evTier('fish')); } catch (e) { console.warn('fishShow', e); } } } else if (cat === 'mtn') mountainSing(wx, wz); else if (cat === 'mush') mushLure(T.map(o => o.a).filter(Boolean), wx, wz);
    T.forEach((o, i) => { if (cat === 'mtn' && o.q && o.q.h) { const q = o.q, dd = Math.hypot(wx - q.x, wz - q.z) || 1, fk = (q.fx || 0) * (wx - q.x) + (q.fz || 0) * (wz - q.z) >= 0 ? 1 : -1; rxBeam(wx, wz, q.x + (q.fx || 0) * q.r * .9 * fk, q.z + (q.fz || 0) * q.r * .9 * fk, i * .15, cat, q.h * .7); } else rxBeam(wx, wz, o.x, o.z, i * .15, cat); });
    if (cat === 'chick') { try { const tn = performance.now() + 10000, rr = Math.max(16, (RX_RANGE.chick || 0) + 2); ACT.map.forEach(o => { if (o.chk && Math.hypot(o.g.position.x - wx, -o.g.position.z - wz) <= rr) o.hsUntil = tn; }); chickUp(wx, wz, rr); } catch (e) {} }
    if ((cat === 'chick' || cat === 'fish') && evTier(cat) > 1) lines = [cat === 'chick' ? (evTier(cat) === 3 ? '小雞排排跳！' : '小雞越來越多！') : (evTier(cat) === 3 ? '大魚跳出來了！' : '好多魚一起跳！')];   /* [S293] 小雞看起來不開心：「開心跳」只在 Unity 回報時才播，網頁自己種花時牠們站著不動 → 觸發當下網頁也讓附近小雞／公雞跳 9 秒 */
    if (mine && !PARTY.on) { try { evShot(cat, wx, wz, R.inr); } catch (e) {} }
  } else { const n = R.near; lines = [RX_NOTXT[cat]]; if (n) lines.push(RX_NAME[cat] + '在 ' + rxArrow(n.x - wx, n.z - wz) + ' ' + Math.round(n.d) + ' 公尺'); else lines.push('先去找找看'); }
  if (ok) rxSay(lines, wx, wz, ok);   /* [S449] 種錯只在手機出一張卡，場景裡不再重複掛牌子 */
  if (mine && ok) setTimeout(() => { try { guideCheer({ mtn: '山聽到了～', fish: '魚跳起來了！', chick: '小雞開心跳！', mush: '蘑菇收到囉' }[cat] || '好聽！'); } catch (e) {} }, 900);   /* [S89] 取代 Blip 按鈕：種對地方，Blip 自己跑來回應一句 */
  if (mine) post({ tunein: 'react', cat, ok, text: lines.join('，') });
}
/* [S80g] 只能種在草地：不在小路、水裡、橋上 */
function onGrassHere(x, z) { try { if (onPathT(x, z, 24)) return false; if (WATER.on && (waterDist(x, z) < .6 || onBridge(x, z))) return false; } catch (e) {} return true; }
function rxEnvHint(sk) {   /* 選了種子 → 預告「種在現在這裡」會怎樣 */
  if (me && !onGrassHere(me.x, me.z)) return { ok: 0, g: 0, text: '這裡不是草地，走到草地上再種' };
  const ent = TRK.find(x => x[1] === sk), tr = ent ? ent[0] : (sk === 'bird' ? '鳥' : sk === 'rain' ? '雨' : ''), cat = rxCat(tr);
  if (sk === 'bird') { if (!me) return null; return Math.hypot(me.x - BIRD_HOME.x, me.z - BIRD_HOME.z) <= 10 ? { ok: 1, site: '小鳥旁', text: '這裡可以種花！小鳥會飛過來' } : { ok: 0, site: '小鳥旁', text: TUT.on ? '這顆要種在小鳥旁，小鳥才聽得到。' : '這裡沒有反應，看看地圖。' }; }   /* [S367] 鳥聲也要種在小鳥旁 */ if (sk === 'rain') return { ok: 1, text: '會下一陣太陽雨' };
  if (!cat) return { ok: 1, text: '種在哪裡都可以！' };
  if (!me) return null; const R = rxFind(cat, me.x, me.z);
  const SITE = { mtn: '山邊', fish: '河邊', chick: '小雞旁', mush: '蘑菇旁' }[cat];
  if (R.inr.length) return { ok: 1, site: SITE, text: '這裡可以種花！' + ({ mtn: '山會唱歌', fish: '魚會跳起來', chick: '小雞會開心跳', mush: '蘑菇會跳過來' }[cat]) };
  return { ok: 0, site: SITE, text: '這裡沒有反應，看看地圖。' };   /* [S116] 只說原因；去哪裡由按鈕、引路和地圖負責 */
}
setInterval(() => { try { if (!RX.sel || !me || document.hidden || PAUSED) return; const h = rxEnvHint(RX.sel); if (!h) return; const k = RX.sel + '|' + h.text, now = performance.now(); if (k !== RX.key || now - RX.tk > 4000) { RX.key = k; RX.tk = now; post({ tunein: 'envhint', k: RX.sel, ok: h.ok, g: h.g === 0 ? 0 : 1, text: h.text, site: h.site || '' });   /* [S97] site＝這顆聲音指定的種植地點（沒指定＝空） */ } } catch (e) {} }, 600);
/* ═════════ [S88] Blip 帶路：手機按 Blip（或口袋有聲音卻還沒種）→ Blip 跑到你身邊走在前面，地上畫出一排流動的光點，目標處立一根光柱；
   手上有種子＝帶你去「種了會有反應」的地方（山邊／河邊／小雞／蘑菇旁），沒種子＝帶你去最近還沒收的聲音點。Unity 的 Blip 在場時不另外生一隻，只畫光點與光柱 ═════════ */
const GD = { fixed: false, on: false, t0: 0, sel: '', tx: 0, tz: 0, ok: 0, d: 0, txt: '', tk: 0, dots: [], col: null, gb: null, gsay: '', auto: false, hold: 0 };
function rxBadge(cat) {   /* [S124] 種花地點的圓形圖標（和地圖上的同一個：白底珊瑚框＋該聲音的小圖） */
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.translate(64, 64);
  c.fillStyle = '#fff'; c.strokeStyle = '#EE6F80'; c.lineWidth = 9; c.beginPath(); c.arc(0, 0, 56, 0, Math.PI * 2); c.fill(); c.stroke();
  c.scale(3.3, 3.3); c.fillStyle = '#EE6F80'; c.beginPath();
  if (cat === 'fish') { c.ellipse(-1.5, 0, 6.5, 4.2, 0, 0, Math.PI * 2); c.moveTo(4, 0); c.lineTo(9, -4.5); c.lineTo(9, 4.5); }
  else if (cat === 'chick') { c.arc(0, 1, 6.4, 0, Math.PI * 2); c.moveTo(5, -.5); c.lineTo(10, 1); c.lineTo(5, 2.6); }
  else if (cat === 'mush') { c.arc(0, 1.2, 8.5, Math.PI, 0); c.closePath(); c.rect(-2.6, 1, 5.2, 6.4); }
  else { c.moveTo(-9, 6); c.lineTo(-3, -6); c.lineTo(1, 0); c.lineTo(4, -4); c.lineTo(9, 6); }
  c.closePath(); c.fill();
  const t = new THREE.CanvasTexture(cv); if ('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
}
function guideCompute(sel) {
  if (!me) return null;
  if (sel === 'bird') { const d = Math.hypot(BIRD_HOME.x - me.x, BIRD_HOME.z - me.z); return d <= 10 ? { ok: 1, tx: me.x, tz: me.z, d: 0, txt: '就是這裡！現在種就有反應' } : { ok: 0, tx: BIRD_HOME.x, tz: BIRD_HOME.z, d, txt: '往 ' + rxArrow(BIRD_HOME.x - me.x, BIRD_HOME.z - me.z) + ' 走 ' + Math.max(5, Math.round(d / 5) * 5) + ' 公尺，到小鳥旁邊種', lab: '小鳥旁', cat: 'bird' }; }
  if (sel) {
    const ent = TRK.find(x => x[1] === sel), tr = ent ? ent[0] : (sel === 'bird' ? '鳥' : sel === 'rain' ? '雨' : ''), cat = rxCat(tr);
    if (cat) {
      const R = rxFind(cat, me.x, me.z); if (R.inr.length) return { ok: 1, tx: me.x, tz: me.z, d: 0, txt: '就是這裡！現在種就有反應' };
      const n = R.near; if (!n) return { ok: 0, tx: me.x, tz: me.z, d: 0, txt: '目前在小鎮裡找不到' + RX_WHO[cat] + '，先種別的聲音吧', none: 1 };
      const rg = cat === 'mush' ? 3 : (RX_RANGE[cat] || 10) * .55 /* [S425] 蘑菇指到旁邊 3 公尺（原本 22 公尺外的空地） */, dx = me.x - n.x, dz = me.z - n.z, dd = Math.hypot(dx, dz) || 1, k = Math.min(rg, dd) / dd, sx = n.x + dx * k, sz = n.z + dz * k, d = Math.hypot(sx - me.x, sz - me.z);
      return { ok: 0, tx: sx, tz: sz, d, txt: '往 ' + rxArrow(sx - me.x, sz - me.z) + ' 走 ' + Math.max(5, Math.round(d / 5) * 5) + ' 公尺，到' + RX_WHO[cat] + '旁邊種', lab: cat === 'fish' ? '水邊' : RX_WHO[cat] + '旁', cat };
    }
    return { ok: 1, tx: me.x, tz: me.z, d: 0, txt: '這個聲音種在哪裡都可以。人多的地方更熱鬧。' };
  }
  let nb = null; SPOT.list.forEach(o => { if (o.got || o.lost || !spotAct(o)) return; const dd = Math.hypot(o.x - me.x, o.z - me.z); if (!nb || dd < nb.d) nb = { d: dd, o }; });
  if (!nb) return { ok: 1, tx: me.x, tz: me.z, d: 0, txt: '聲音都收集好了，去把它們種成花吧！', none: 1 };
  const o = nb.o; return { ok: 0, tx: o.x, tz: o.z, d: nb.d, txt: '往 ' + rxArrow(o.x - me.x, o.z - me.z) + ' 走 ' + Math.max(5, Math.round(nb.d / 5) * 5) + ' 公尺，那邊有聲音', spot: 1, lab: '聲音' };
}
function guideCheer(txt) {   /* Blip 跑來回應一下（種花有反應時）：不畫光點、不改提示膠囊，4 秒後離開 */
  if (!me || GD.on) return; guideStart('', false, true); if (!GD.on) return; GD.fixed = true; GD.ok = 1; GD.none = 1; GD.spot = 0; GD.txt = txt; GD.dots.forEach(sp => sp.visible = false); if (GD.col) { scene.remove(GD.col); GD.col.geometry.dispose(); GD.col.material.dispose(); GD.col = null; }
}
function guideStop() {
  GD.on = false; GD.fixed = false; GD.dots.forEach(sp => { scene.remove(sp); sp.material.dispose(); }); if (GD.dots[0]) { try { GD.dots[0].geometry.dispose(); } catch (e) {} } GD.dots = [];
  if (GD.col) { scene.remove(GD.col); GD.col.geometry.dispose(); GD.col.material.dispose(); GD.col = null; }
  if (GD.lbl) { scene.remove(GD.lbl); try { GD.lbl.material.map.dispose(); GD.lbl.material.dispose(); } catch (e) {} GD.lbl = null; }
  if (GD.rng) { scene.remove(GD.rng); try { GD.rng.geometry.dispose(); GD.rng.material.dispose(); } catch (e) {} GD.rng = null; }
  if (GD.gb) { scene.remove(GD.gb.obj); GD.gb = null; } post({ tunein: 'guideinfo', on: 0 });
}
function guideStart(sel, auto, quiet) {
  if (!me) return; if (GD.on) guideStop();
  const g = guideCompute(sel); if (!g) return;
  if (g.spot) { if (quiet || EVC.shot || (auto && !DET.on)) return; if (!hintOK()) { post({ tunein: 'hintSay', text: '打開探測器，我陪你找。' }); return; }   /* [S157] 聲音點不再畫引導線／光柱：只用一句話說方向，自己走自己找（自動提醒 60 秒最多一次） */
    try { const n = nearestSpot(); if (n && (!auto || performance.now() - HT.say > 60000)) { HT.say = performance.now(); htSet(n.s); post({ tunein: 'hintSay', text: '聲音在你的' + spotWhere(n.s) }); } } catch (e) {} return;
  }   /* [S107] 探測器沒開：不立光柱、不畫光點 */
  GD.on = true; GD.spot = !!g.spot; GD.t0 = performance.now(); GD.sel = sel || ''; GD.auto = !!auto; GD.hold = 0; Object.assign(GD, { tx: g.tx, tz: g.tz, ok: g.ok, d: g.d, txt: g.txt, none: g.none, lab: g.lab || '', cat: g.cat || '' }); GD.tk = 0;
  { const dg = new THREE.CircleGeometry(.3, 18); dg.rotateX(-Math.PI / 2); for (let i = 0; i < 10; i++) { const sp = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, depthWrite: false, opacity: 0 })); sp.renderOrder = 8; scene.add(sp); GD.dots.push(sp); } }   /* [S124] 指引＝地上一排白色小圓點（像地圖上的點點路線），不再是飄動的光點 */
  if (false && sel && !g.ok && !g.spot && g.lab) {   /* [S188] 她說種花地點只標在地圖上，小鎮裡不再立紅色圖標／光環 */   /* [S116] 種花地點：地上一圈光環＋頭上一塊「種花地點・山旁」牌子，遠遠就看得到、不只靠一根淡淡的光柱 */
    try {
      const tg = rxBadge(g.cat); tg.userData.r = 1; tg.material.depthTest = false; tg.renderOrder = 11; scene.add(tg); GD.lbl = tg;
      const rg = new THREE.RingGeometry(1.7, 2.1, 48); rg.rotateX(-Math.PI / 2); const rm = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#EE6F80', transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide })); rm.renderOrder = 7; scene.add(rm); GD.rng = rm;
    } catch (e) { console.warn('guide lbl', e); }
  }
  if (!(BLIP && BLIP.obj.visible) && M.blip) {   /* Unity 的 Blip 不在 → 網頁自己放一隻帶路的 Blip */
    const b = actor('blip'); b.traverse(m => { if (m.isMesh && /^Body00[45]$/.test(m.name) && m.material) m.material = new THREE.MeshBasicMaterial({ color: '#FBF4F4' }); }); b.add(shadowDisc(.8));
    const f = new THREE.Vector3(); cam.getWorldDirection(f); GD.gb = { obj: b, x: me.x - f.z * 2.6, z: me.z - f.x * 2.6,   /* [S448] 出現在 Ping 旁邊，不擋鏡頭 */ yaw: 0, mv: false, say: '', tag: null, appear: 0, tsMax: 1.8 };   /* [S448] 帶路 Blip 的腳步最快 1.8 倍速 */ b.position.copy(U(GD.gb.x, 0, GD.gb.z)); scene.add(b);
  }
  if (g.ok && !g.spot) { try { evFx('ring', me.x, me.z); } catch (e) {} }
  if (!quiet) guidePost(true);
}
function guidePost(force) {
  const dx = GD.tx - me.x, dz = GD.tz - me.z, f = new THREE.Vector3(); cam.getWorldDirection(f); const a = Math.atan2(f.x * -dz - f.z * dx, f.x * dx + f.z * -dz);
  post({ tunein: 'guideinfo', on: 1, ok: GD.ok ? 1 : 0, d: Math.round(GD.d), a, text: GD.txt, lab: GD.lab || '', auto: GD.auto ? 1 : 0, force: force ? 1 : 0, none: GD.none ? 1 : 0 });
}
function guideSay(t) {
  const b = GD.gb; if (!b || b.say === t) return; b.say = t; if (b.tag) { b.obj.remove(b.tag); b.tag.material.map.dispose(); b.tag.material.dispose(); b.tag = null; }
  if (t) { const ls = bubLines(t, 10, 3); const tg = nameTag(ls.join('\n'), '#FFF6BE', false); tg.position.set(0, CFG.blipBubbleY, 0); b.obj.add(tg); b.tag = tg; }
}
/* [S280] 網頁自己的帶路 Blip：①找空曠的位置站（離建築／樹／石頭 1.2 m 以上、不在水裡），②有碰撞框（Ping 擋得住它、它也不會穿進建築、不會疊在 Ping 身上） */
function blipOpen(x, z, m) {
  for (const c of colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + m) return false;
  for (const bx of boxes) if (x > bx.x0 - m && x < bx.x1 + m && z > bx.z0 - m && z < bx.z1 + m) return false;
  return !waterBlocked(x, z);
}
/* [S283] 路線檢查：從 (x0,z0) 走到 (x1,z1) 沿途每 0.5 m 都要是空的（Blip 不穿過建築／樹／石頭／水） */
function blipSegOpen(x0, z0, x1, z1, m) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .5));
  for (let i = 1; i <= n; i++) { const t = i / n; if (!blipOpen(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, m)) return false; }
  return true;
}
function blipPush(b) {
  const r = CFG.blipR; let nx = b.x, nz = b.z;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) { const dx = nx - c.x, dz = nz - c.z, rr = c.r + r, d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); nx = c.x + dx / d * rr; nz = c.z + dz / d * rr; } }
    for (const bx of boxes) {
      const cx = Math.max(bx.x0, Math.min(bx.x1, nx)), cz = Math.max(bx.z0, Math.min(bx.z1, nz)), dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz;
      if (d2 > 1e-8) { if (d2 < r * r) { const d = Math.sqrt(d2); nx = cx + dx / d * r; nz = cz + dz / d * r; } }
      else { const l = nx - bx.x0, rt = bx.x1 - nx, bo = nz - bx.z0, to = bx.z1 - nz, m = Math.min(l, rt, bo, to); if (m === l) nx = bx.x0 - r; else if (m === rt) nx = bx.x1 + r; else if (m === bo) nz = bx.z0 - r; else nz = bx.z1 + r; }
    }
    for (const k in others) { const o = others[k]; if (!o || o.x == null || !o.obj || !o.obj.visible) continue; const dx = nx - o.x, dz = nz - o.z, rr = PR + CFG.blipPing, d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); nx = o.x + dx / d * rr; nz = o.z + dz / d * rr; } }   /* [S426] Blip 也不穿過別人的 Ping */
    if (me) { const dx = nx - me.x, dz = nz - me.z, rr = PR + CFG.blipPing, d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); nx = me.x + dx / d * rr; nz = me.z + dz / d * rr; } }
  }
  if (WATER.on && waterBlocked(nx, nz) && !waterBlocked(b.x, b.z)) { nx = b.x; nz = b.z; }
  b.x = nx; b.z = nz;
}
function guideFrame(dt) {
  if (GD.on && GD.spot && !DET.on) { guideStop(); return; }   /* [S107] 引路中途關掉探測器也收起來 */
  if (!GD.on || !me) return; const now = performance.now(), age = (now - GD.t0) / 1000;
  if (now - GD.tk > 400 && !GD.fixed) {   /* 目標隨你走動重算（種子換了也跟著變） */
    GD.tk = now; const g = guideCompute(GD.sel); if (g) { const was = GD.txt; Object.assign(GD, { tx: g.tx, tz: g.tz, ok: g.ok, d: g.d, txt: g.txt, none: g.none, lab: g.lab || '' }); guidePost(was !== g.txt); }
    if (GD.ok && !GD.none && GD.d < 1) GD.hold += .4; if ((GD.ok && GD.hold > 3.2) || age > (GD.sel ? 75 : 22) || (GD.none && age > 4)) { guideStop(); return; }
  }
  if (GD.fixed && age > 4.2) { guideStop(); return; }
  const dx = GD.tx - me.x, dz = GD.tz - me.z, dd = Math.hypot(dx, dz) || 1, ux = dx / dd, uz = dz / dd, show = !GD.ok || GD.spot;
  GD.dots.forEach((sp, i) => { sp.visible = false; /* [S158] 白色點點引導線全部拿掉（種花地點只留光柱／圖標／Blip） */ if (!sp.visible) return; const n = GD.dots.length, L = Math.min(dd - 1.5, 18), r = 2.4 + (i / (n - 1)) * Math.max(0, L - 2.4), w = .5 + .5 * Math.sin(age * 4 - i * .8); sp.position.set(me.x + ux * r, .12, -(me.z + uz * r)); const sc = .75 + .45 * w; sp.scale.set(sc, 1, sc); sp.material.opacity = (.35 + .55 * w) * Math.min(1, age * 2); });
  if (GD.lbl) { const k = Math.max(2.6, Math.min(6.5, dd * .13)); GD.lbl.scale.set(k, k * (GD.lbl.userData.r || .5), 1); GD.lbl.position.set(GD.tx, 3.2 + k * .5 + .25 * Math.sin(age * 2.6), -GD.tz); GD.lbl.visible = dd > 3; }
  if (GD.rng) { const pu = 1 + .08 * Math.sin(age * 3.2); GD.rng.position.set(GD.tx, .14, -GD.tz); GD.rng.scale.set(pu, 1, pu); GD.rng.visible = dd > 2; }
  const b = GD.gb; if (b) {
    b.appear = Math.min(1, b.appear + dt * 3); const lead = Math.min(5, Math.max(0, dd - 1)), al = show ? lead : 1.6;
    if (!b.gT || now - b.gT > 350) {
      b.gT = now; const f = new THREE.Vector3(); cam.getWorldDirection(f); const fl = Math.hypot(f.x, f.z) || 1, fx = f.x / fl, fz = -f.z / fl, along = w => (w[0] - me.x) * fx + (w[1] - me.z) * fz;   /* [S448] 鏡頭往前的方向 */
      const keep = b.goal && b.pm && Math.hypot(me.x - b.pm[0], me.z - b.pm[1]) < 1.5 && ux * b.pu[0] + uz * b.pu[1] > .87 && along(b.goal) > -1 && blipOpen(b.goal[0], b.goal[1], 1.2);   /* [S448] 站位還能用就不換：原本每 0.35 秒重挑，兩個位置輪流被選中，Blip 一直來回繞圈 */
      if (!keep) { const C = show && dd < 7 ? [[0, 3.8], [0, -3.8], [-2, 2.8], [-2, -2.8]] : [[al, 3], [al, -3], [al, 5.5], [al, -5.5], [al * .5, 0], [-2, 2.5], [-2, -2.5]], at = q => [me.x + ux * q[0] - uz * q[1], me.z + uz * q[0] + ux * q[1]]; let pick = null, pi = -1;
      const W = C.map(at).concat([[me.x + fz * 3, me.z - fx * 3], [me.x - fz * 3, me.z + fx * 3]]), ok = i => along(W[i]) > -.5, ids = W.map((w, i) => i), order = ids.filter(ok).concat(ids.filter(i => !ok(i)));   /* [S448] 鏡頭側的位置排最後（不擋住 Ping） */
      if (b.ci >= 0 && b.ci < W.length && ok(b.ci)) order.unshift(b.ci);   /* [S448] 走動時優先沿用同一側 */
      for (const i of order) { const w = W[i]; if (blipOpen(w[0], w[1], 1.2) && blipSegOpen(b.x, b.z, w[0], w[1], CFG.blipR + .15)) { pick = w; pi = i; break; } }   /* [S283] 目標要空曠，而且從現在位置走過去沿途也要空（不穿牆） */
      if (!pick) { for (const i of order) { const w = W[i]; if (blipOpen(w[0], w[1], 1.2)) { pick = w; pi = i; b.x = w[0]; b.z = w[1]; b.appear = 0; b.stk = 0; break; } } }   /* [S283] 繞不過去：直接在玩家附近空曠處「出現」，不硬穿過去 */
      b.goal = pick || b.goal || [b.x, b.z]; if (pick) { b.ci = pi; b.pm = [me.x, me.z]; b.pu = [ux, uz]; b.off = [pick[0] - me.x, pick[1] - me.z]; } }
    }
    if (b.off) { const gx = me.x + b.off[0], gz = me.z + b.off[1]; if (blipOpen(gx, gz, 1.2)) b.goal = [gx, gz]; }   /* [S448] 走動時目標跟著 Ping 平順移動，不是一段一段跳 */
    const as = blipAside(b.goal[0], b.goal[1], b); if (as) b.goal = as; if (b.tag) b.tag.visible = !RIT.on;
    const mm = b.lm ? Math.hypot(me.x - b.lm[0], me.z - b.lm[1]) / Math.max(dt, .001) : 0; b.lm = [me.x, me.z]; b.pv = (b.pv || 0) + (Math.min(8, mm) - (b.pv || 0)) * Math.min(1, dt * 4);   /* [S448] Ping 目前的速度 */
    if (Math.hypot(b.goal[0] - b.x, b.goal[1] - b.z) > 10) { b.x = b.goal[0]; b.z = b.goal[1]; b.appear = 0; }   /* [S448] 落後太遠：直接在旁邊出現，不衝刺追 */
    const px = b.goal[0], pz = b.goal[1], ex = px - b.x, ez = pz - b.z, ed = Math.hypot(ex, ez), sp = Math.min(ed, dt * Math.min(Math.max(2.4, b.pv > .5 ? b.pv + 1.5 : 0), .4 + ed * 2));   /* [S448] Ping 站著時 2.4 公尺／秒散步；Ping 走動時比牠快一點點追上；快到時放慢（原本固定 6.5～16） */
    if (ed > .05) { b.x += ex / ed * sp; b.z += ez / ed * sp; } try { blipPush(b); } catch (e) {}
    if (!b.sT || now - b.sT > 1200) {   /* [S283] 卡住偵測：1.2 秒想走卻幾乎沒動 → 重挑目標；連續兩次還卡住 → 在空曠處重新出現 */
      if (b.sT && ed > 1.2 && Math.hypot(b.x - b.sx, b.z - b.sz) < .25) { b.stk = (b.stk || 0) + 1; b.gT = 0; b.pm = null; b.ci = -1; b.off = null; if (b.stk >= 2) { b.stk = 0; const C2 = [[al, 3], [al, -3], [-2, 2.5], [-2, -2.5]]; for (const q of C2) { const x = me.x + ux * q[0] - uz * q[1], z = me.z + uz * q[0] + ux * q[1]; if (blipOpen(x, z, 1.2)) { b.x = x; b.z = z; b.appear = 0; b.goal = [x, z]; b.pm = [me.x, me.z]; b.pu = [ux, uz]; break; } } } } else b.stk = 0;
      b.sx = b.x; b.sz = b.z; b.sT = now;
    }
    b.mv = ed > .5; let ty = show ? Math.atan2(ux, uz) : Math.atan2(me.x - b.x, me.z - b.z); if (ed > .6) ty = Math.atan2(ex, ez); let d = ty - b.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); b.yaw += d * Math.min(1, dt * 8);
    b.obj.position.copy(U(b.x, 0, b.z)); b.obj.rotation.y = Math.PI - b.yaw; b.obj.scale.setScalar(.2 + .8 * b.appear); blipAnim(b, dt, now);   /* [S423] */
    if (!RIT.on) guideSay(GD.fixed ? GD.txt.slice(0, 18) : '');   /* [S448] 帶路時不再掛「這邊～ N 公尺」小框（又小又糊、跟上方方向提示重複） */
  }
}
addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'guide') return; try { if (d.off) guideStop(); else guideStart(String(d.sel || ''), !!d.auto); } catch (x) { console.warn(x); } });

/* ═════════ [S116] 小鎮地圖：手機頁點「地圖」才開；開著時這裡每 0.4 秒回報我和其他玩家的位置（地圖座標 0–320×290），第一次另外送河、池塘、山、居民、小鳥的位置。
   不送聲音點位置（沒開探測器不提示聲音在哪）。選了種子時再附上「種在哪裡會有反應」的範圍（zone） ═════════ */
const MAPS = { on: false, sel: '' };
function mapPosts(full) {
  if (!me) return; const S2 = (x, z) => worldToMap(x, z).map(v => Math.round(v * 10) / 10), kx = 320 / AREA, ky = 290 / AREA;
  const o = { tunein: 'mapdata', kx, ky, me: S2(me.x, me.z).concat([+(me.yaw || 0).toFixed(2)]), others: Object.keys(others).map(k => { const q = others[k]; return q && q.x != null && q.obj && q.obj.visible !== false ? S2(q.x, q.z).concat([q.hex || '', q.nm || '']) : null; }).filter(Boolean) };
  if (full) { o.full = 1; o.river = WATER.on ? WATER.river.map(q => S2(q[0], q[1])) : []; o.mts = MSING.map(q => S2(q.x, q.z).concat([Math.round(q.r * 10) / 10])); o.npcs = NPCS.map(n => S2(n.x, n.z).concat([n.id, n.name])); o.lmk = [['shop'].concat(S2.apply(null, MAPLM.shop || [-7.06, -9.4])), ['home'].concat(S2.apply(null, MAPLM.home || [59.2, 74.3]))]; o.ponds = WATER.ponds.map(q => S2(q.x, q.z)); }   /* [S127] 花店、奶奶家、荷塘的圖示位置 */
  { const CL = (pts, cell, n) => { const m = new Map(); pts.forEach(p => { const k = Math.round(p[0] / cell) + ',' + Math.round(p[1] / cell), e = m.get(k) || { x: 0, z: 0, n: 0, p: [] }; e.x += p[0]; e.z += p[1]; e.n++; e.p.push(p); m.set(k, e); }); return [...m.values()].sort((a, b) => b.n - a.n).slice(0, n).map(e => { const ax = e.x / e.n, az = e.z / e.n; let q = e.p[0]; e.p.forEach(r => { if (Math.hypot(r[0] - ax, r[1] - az) < Math.hypot(q[0] - ax, q[1] - az)) q = r; }); return S2(q[0], q[1]); }); };   /* [S425] 標記放在真的那一隻／朵上（原本取平均，常落在空地） */
    const ch = []; ACT.map.forEach(q => { if (q.k === 'chick' || q.k === 'rooster') ch.push([q.g.position.x, -q.g.position.z]); }); if (!ch.length) ((SPOT.L && SPOT.L.props) || []).forEach(t => { if (t[0] === 'rooster') ch.push([t[1], t[3]]); });
    const R = WATER.on && WATER.river ? WATER.river : [], fs = []; if (R.length > 1) { fs.push(S2(R[Math.floor(R.length / 3)][0], R[Math.floor(R.length / 3)][1])); fs.push(S2(R[Math.floor(R.length * 2 / 3)][0], R[Math.floor(R.length * 2 / 3)][1])); }
    try { if (WATER.on && PONDF.on && PONDF.list.length) WATER.ponds.forEach(pp => { if (PONDF.list[0].pd === pp) fs.push(S2(pp.x, pp.z)); }); } catch (e) {}   /* [S253] 池塘裡有魚的池塘也是種花地點（rxFind 本來就算），地圖要標出來 */
    o.pz = { bird: [S2(BIRD_HOME.x, BIRD_HOME.z)], mtn: CL(MSING.map(q => [q.x, q.z]), 70, 2), fish: fs, chick: CL(ch, 60, 1), mush: CL(MUSH.items.filter(a => !a.hide).map(a => { const st = MUSH.act.get(a); return st ? [st.x, st.z] : [a.t[1], a.t[3]]; }), 55, 3) }; }   /* [S190] 地圖標示簡化：山 2、河 2、小雞 1、蘑菇 3 個大致區域（原本山一團、蘑菇一堆，太雜） */
  const sk = MAPS.sel || RX.sel;
  if (sk) {
    const ent = TRK.find(x => x[1] === sk), tr = ent ? ent[0] : (sk === 'bird' ? '鳥' : sk === 'rain' ? '雨' : ''), cat = rxCat(tr);
    if (sk === 'bird') o.zone = { cat: 'bird', site: '小鳥旁', inr: Math.hypot(me.x - BIRD_HOME.x, me.z - BIRD_HOME.z) <= 10 ? 1 : 0, rg: 10, c: [S2(BIRD_HOME.x, BIRD_HOME.z).concat([10])] };
    else if (!cat) o.zone = { any: 1 };
    else { const R = rxFind(cat, me.x, me.z), site = { mtn: '山邊', fish: '水邊', chick: '小雞旁', mush: '蘑菇旁' }[cat], rg = RX_RANGE[cat];
      o.zone = { cat, site, inr: R.inr.length ? 1 : 0, rg, c: cat === 'mtn' ? MSING.map(q => S2(q.x, q.z).concat([Math.round(q.r + rg)])) : cat === 'fish' ? WATER.ponds.map(q => S2(q.x, q.z).concat([Math.round(Math.max.apply(null, q.r) + rg)])) : R.items.slice(0, 6).map(t => S2(t.x, t.z).concat([rg])) }; }
  }
  post(o);
}
setInterval(() => { try { if (MAPS.on && !document.hidden) mapPosts(false); } catch (e) {} }, 400);
addEventListener('message', e => { const d = e.data; if (!d || d.tunein !== 'mapOn') return; MAPS.on = !!d.on; MAPS.sel = d.sel || ''; if (MAPS.on) { try { mapPosts(true); } catch (x) { console.warn(x); } } });
function plantEvents(list) {
  PARTY.list = list;
  if (seenPlants === null) { seenPlants = new Set(list.map(p => p.id)); lastN = list.length; try { evCount(list); B.want = EVUP.bird ? evTier('bird') * 2 : 0; } catch (e) {} return; }
  if (list.length < lastN && !list.some(p => seenPlants.has(p.id))) B.reset();   /* [S439] 只有整批清空（新回合）才收鳥；玩家刪一朵花不算 */
  lastN = list.length;
  if (list.some(p => !seenPlants.has(p.id))) { try { evCount(list); } catch (e) { console.warn(e); } }
  list.forEach(p => { if (seenPlants.has(p.id)) return; seenPlants.add(p.id); const tr = String(p.tr || ''); if (/鳥/.test(tr)) birdTrigger(p.pid === PID); if (/雨/.test(tr)) rainTrigger();
    /* [S61] 水聲（水滴／冒泡泡／青蛙／水草…）種在河邊 12 公尺內 → 魚跳；種在別處沒反應（Unity 同規則） */
    /* [S77] 風／鐘／雲朵 種在山邊 → 山唱歌（小雞、蘑菇電報由 Unity 帶著跑，網頁靠 /actors 同步看到） */
    try { const ek = evKind(tr); if (ek) { const [wx, wz] = mapToWorld(p.x, p.y); evFx(ek, wx, wz); } } catch (e) {}   /* [S77] 每種事件自己的特效 */
    try { const rc = rxCat(tr); if (rc) { const [wx, wz] = mapToWorld(p.x, p.y); townReact(rc, wx, wz, p.pid === PID); } } catch (e) { console.warn(e); } });   /* [S87] 魚／山／小雞／蘑菇的反應都走這裡：有飛向目標的粒子＋提示牌；沒目標就說明原因 */
}

/* ═════════ [S436] 小鎮大合奏：聲音找齊後，把這一輪解鎖過的事件用原本的動作和事件鏡頭各重演一次，最後拉高全景，上空放圖案煙火 ═════════ */
const PARTY_ORDER = ['bird', 'mtn', 'fish', 'chick', 'mush'];
function partyUnlocked() {   /* 依這一輪的聲音花判斷哪些事件發生過，記住花的位置 */
  const out = {};
  (PARTY.list || []).forEach(p => { try {
    const tr = String(p.tr || ''), [wx, wz] = mapToWorld(p.x, p.y);
    if (/鳥/.test(tr)) { out.bird = { wx, wz }; return; }
    const c = rxCat(tr); if (!c) return;
    if (rxFind(c, wx, wz).inr.length || (c === 'chick' && Math.hypot(wx - CHKL.home[0], wz - CHKL.home[1]) <= RX_RANGE.chick + 5)) out[c] = { wx, wz };
  } catch (e) {} });
  return out;
}
function partyAct(cat, o) {
  const { wx, wz } = o;
  if (cat === 'bird') { evFx('heart', BIRD_HOME.x, BIRD_HOME.z, true, .6); return; }
  const R = rxFind(cat, wx, wz), T = R.inr.length ? R.inr : R.items;
  if (cat === 'mtn') mountainSing(wx, wz);
  else if (cat === 'fish') { if (!(T[0] && T[0].pond && pondFishCue(wx, wz, 0))) cueFireAt(wx, wz, 9); }
  else if (cat === 'chick') { const tn = performance.now() + 15000, rr = Math.max(16, RX_RANGE.chick + 2); ACT.map.forEach(q => { if (q.chk && Math.hypot(q.g.position.x - wx, -q.g.position.z - wz) <= rr) q.hsUntil = tn; }); chickUp(wx, wz, rr); }
  else if (cat === 'mush') mushLure(T.slice(0, 5).map(q => q.a).filter(Boolean), wx, wz);
}
/* [S449] 一顆不中斷的鏡頭：每個事件停在看得到主角的位置（構圖沿用事件鏡頭），之間拉高滑過去；不切鏡、不閃白 */
function partyPose(cat, o) {
  if (cat === 'all') return { p: U(BIRD_HOME.x, 30, BIRD_HOME.z - 56).clone(), l: U(BIRD_HOME.x, 2, BIRD_HOME.z).clone() };
  let cx = o.wx, cz = o.wz, dist = 9, camH = 4, lookH = .6, base = Math.atan2(BIRD_HOME.x - o.wx, BIRD_HOME.z - o.wz);
  if (cat === 'bird') { cx = BIRD_HOME.x; cz = BIRD_HOME.z; base = Math.PI; dist = 6.5; camH = 2.3; lookH = 1.25; }
  else {
    const R = rxFind(cat, o.wx, o.wz), t = (R.inr.length ? R.inr : R.items)[0];
    if (cat === 'fish' && t) { cx = t.x; cz = t.z; camH = 3.4; }
    if (cat === 'mtn' && t) {
      cx = t.x; cz = t.z; base = Math.atan2(-cx, -cz); dist = 24; camH = 6; lookH = 5.5;
      let bq = null, bd = 1e9; MSING.forEach(q => { const d = Math.hypot(q.x - t.x, q.z - t.z); if (d < bd) { bd = d; bq = q; } });
      if (bq && bq.fx !== undefined) { cx = bq.x; cz = bq.z; base = Math.atan2(bq.fx, bq.fz); dist = Math.max(22, bq.r * 2.6 + 10); if (bq.h) { camH = Math.max(4, bq.h * .36); lookH = bq.h * .62; dist = Math.max(dist, bq.h * 2.1); } }
    }
  }
  /* 小雞、蘑菇會走動：鏡頭跟著整群的中心（只平移） */
  let live = null;
  if (cat === 'chick') {
    let best = null, bd = 1e9; ACT.map.forEach(q => { if (q.k !== 'chick' && q.k !== 'rooster') return; const d = Math.hypot(q.g.position.x - o.wx, -q.g.position.z - o.wz); if (d < bd) { bd = d; best = q; } });
    if (best) {
      const grp = []; ACT.map.forEach(q => { if ((q.k === 'chick' || q.k === 'rooster') && Math.hypot(q.g.position.x - best.g.position.x, q.g.position.z - best.g.position.z) < 7) grp.push(q); });
      live = () => { let x = 0, z = 0; grp.forEach(q => { x += q.g.position.x; z -= q.g.position.z; }); return [x / grp.length, z / grp.length]; };
      let r = 0; const c = live(); grp.forEach(q => { r = Math.max(r, Math.hypot(q.g.position.x - c[0], -q.g.position.z - c[1])); }); dist = Math.min(11, Math.max(6.5, 2 + r * 3)); camH = 1.6 + dist * .16; lookH = .3;   /* 直向畫面左右窄：距離依整群寬度拉開 */
    }
  }
  if (cat === 'mush') {
    const R = rxFind(cat, o.wx, o.wz), all = (R.inr.length ? R.inr : R.items).map(q => q.a).filter(Boolean), a0 = all[0];
    if (a0) {
      const grp = all.slice(0, 5).filter(a => Math.hypot(a.t[1] - a0.t[1], a.t[3] - a0.t[3]) < 7);
      live = () => { let x = 0, z = 0; grp.forEach(a => { const st = MUSH.act.get(a); x += st ? st.x : a.t[1]; z += st ? st.z : a.t[3]; }); return [x / grp.length, z / grp.length]; };
      dist = 7; camH = 2.6; lookH = .45;
    }
  }
  if (live) { const c = live(); cx = c[0]; cz = c[1]; base = Math.atan2(BIRD_HOME.x - cx, BIRD_HOME.z - cz); }
  const pk = evShotPick(cx, cz, base, dist, camH, U(cx, lookH, cz));
  const out = { p: pk.p.clone(), l: pk.l.clone() };
  if (live) { const x0 = cx, z0 = cz; out.move = () => { const c = live(), d = U(c[0], 0, c[1]).clone().sub(U(x0, 0, z0)); return d; }; }
  return out;
}
function partyBurst() {
  if (!shot) return; const l = shot.lf ? shot.lf() : shot.l; if (!l) return;
  const k = ['heart', 'ring', 'fly'][PARTY.n++ % 3], r = 13;
  evFx(k, l.x + (Math.random() - .5) * 2 * r, -l.z + (Math.random() - .5) * 2 * r, true, 5 + Math.random() * 7);
}
function partyStart() {
  if (PARTY.on || !me) return;
  PARTY.on = true; PARTY.n = 0; PARTY.wide = false; EVQ.req = null;
  const got = partyUnlocked(), cats = PARTY_ORDER.filter(c => got[c]), INTRO = 1700, SEG = 3000, HOLD = 5000, TOTAL = INTRO + cats.length * SEG + HOLD;
  post({ tunein: 'partyInfo', n: cats.length, of: PARTY_ORDER.length });
  me.lockUntil = performance.now() + 24000;
  const at = (ms, fn) => PARTY.tm.push(setTimeout(() => { if (PARTY.on) { try { fn(); } catch (e) { console.warn('[party]', e); } } }, ms));
  const t0 = performance.now(), keys = [{ t: 0, p: camPos.clone(), l: camLook.clone() }];
  cats.forEach((c, i) => { const k = partyPose(c, got[c]); keys.push(Object.assign({ t: INTRO + i * SEG }, k), Object.assign({ t: INTRO + i * SEG + 1500 }, k)); });   /* 到位後停 1.5 秒讓人看清楚 */
  const W = partyPose('all', { wx: BIRD_HOME.x, wz: BIRD_HOME.z });
  keys.push(Object.assign({ t: INTRO + cats.length * SEG + 900 }, W), { t: TOTAL + 2000, p: W.p.clone().lerp(W.l, .12), l: W.l });
  const tmp = new THREE.Vector3(), tml = new THREE.Vector3();
  const sample = () => {
    const t = performance.now() - t0; let i = 0; while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
    const A = keys[i], B = keys[i + 1], u = Math.max(0, Math.min(1, (t - A.t) / Math.max(1, B.t - A.t))), k = u * u * (3 - 2 * u);
    tmp.lerpVectors(A.p, B.p, k); tmp.y += Math.sin(k * Math.PI) * Math.min(16, A.p.distanceTo(B.p) * .24); tml.lerpVectors(A.l, B.l, k);
    if (A.move) { const d = A.move(); tmp.addScaledVector(d, 1 - k); tml.addScaledVector(d, 1 - k); }
    if (B.move) { const d = B.move(); tmp.addScaledVector(d, k); tml.addScaledVector(d, k); }
  };
  sample(); EVC.shot = null;
  shot = PARTY.shot = { p: tmp.clone(), l: tml.clone(), t0, until: t0 + TOTAL + 8000, r: 5, pf: v => { sample(); v.copy(tmp); }, lf: () => tml };
  cats.forEach((c, i) => at(INTRO + i * SEG - 250, () => { post({ tunein: 'partySeg', cat: c, i: i + 1, n: cats.length }); partyAct(c, got[c]); }));
  at(INTRO + cats.length * SEG + 600, () => { PARTY.wide = true; post({ tunein: 'partySeg', cat: 'all' }); cats.forEach(c => partyAct(c, got[c])); });
  for (let t = INTRO + cats.length * SEG + 1400; t < TOTAL; t += 1000) at(t, partyBurst);   /* 煙火只在最後全景放 */
}
function partyStop() {
  if (!PARTY.on) return; PARTY.on = false; PARTY.tm.forEach(clearTimeout); PARTY.tm = []; PARTY.shot = null; shot = null; EVC.shot = null; EVQ.req = null;
  if (me) { me.lockUntil = 0; if (me.obj) me.obj.visible = true; }
}
addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'party') { try { d.on ? partyStart() : partyStop(); } catch (x) { console.warn('[party]', x); } } });

/* ═════════ [T14] 我的 Ping、其他玩家 ═════════ */
let me = null; const others = {}, plantObjs = {};
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
/* [S341] 鏡頭防擋：Ping 和鏡頭之間被樹幹、房子擋住時，鏡頭沿原方向拉近，離開後慢慢退回（原本是整面變網點格子，像材質壞掉）。網址加 ?camfit=0 可關閉
   省電做法：每個物件只在 Ping 靠近時算一次「鏡頭高度範圍內的橢圓外框」並記住，之後只做 2D 幾何判斷（不打模型射線） */
const CF = { on: new URLSearchParams(location.search).get('camfit') !== '0', k: 1, want: 1, t: 0, ms: 0, list: [], n: -1 };
const CF_MIN = .55;  /* 最近拉到原本距離的幾成（.55 ≈ 3.6 公尺），太小 Ping 會塞滿畫面 */
const CF_DROP = 1;   /* 拉近時鏡頭同時壓低的幅度（公尺），越小越接近俯視 */
const CF_V = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function cfList() {   /* 會擋路的物件清單（樹葉有鏤空，不算遮擋） */
  CF.n = SOLIDS.length; CF.list = []; const m = new THREE.Matrix4(), sp = new THREE.Sphere();
  for (const o of SOLIDS) {
    if (o.material && o.material.map && o.material.map === T.treeleaf) continue;
    o.updateWorldMatrix(true, false); const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    for (let i = 0, n = o.isInstancedMesh ? o.count : 1; i < n; i++) {
      const w = o.matrixWorld.clone(); if (o.isInstancedMesh) { o.getMatrixAt(i, m); w.multiply(m); }
      sp.copy(g.boundingSphere).applyMatrix4(w); CF.list.push({ g, w, x: sp.center.x, z: sp.center.z, R: sp.radius, f: undefined });
    }
  }
}
function cfFoot(e) {   /* 高度 1.2～3.6 公尺（鏡頭視線經過的範圍）內的外框 */
  const p = e.g.attributes.position, ix = e.g.index, n = ix ? ix.count : p.count; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, top = 0;
  for (let j = 0; j + 2 < n; j += 3) {
    for (let k = 0; k < 3; k++) CF_V[k].fromBufferAttribute(p, ix ? ix.getX(j + k) : j + k).applyMatrix4(e.w);
    const [a, b, c] = CF_V, hi = Math.max(a.y, b.y, c.y); if (hi < 1.2 || Math.min(a.y, b.y, c.y) > 3.6) continue;
    x0 = Math.min(x0, a.x, b.x, c.x); x1 = Math.max(x1, a.x, b.x, c.x); z0 = Math.min(z0, a.z, b.z, c.z); z1 = Math.max(z1, a.z, b.z, c.z); top = Math.max(top, hi);
  }
  e.f = x1 < x0 ? null : { x: (x0 + x1) / 2, z: (z0 + z1) / 2, rx: Math.max(.05, (x1 - x0) / 2), rz: Math.max(.05, (z1 - z0) / 2), top };
}
function camFit(now, dt, fx, fz) {
  if (!CF.on || !SOLIDS.length) return 1;
  if (now - CF.t > 100) { CF.t = now; const t0 = performance.now(), hits = [], near = [], ox = me.x, oz = -me.z;
    if (CF.n !== SOLIDS.length) cfList();
    for (const e of CF.list) { if (Math.hypot(e.x - ox, e.z - oz) > e.R + CFG.camBack + 1) continue; if (e.f === undefined) cfFoot(e); if (e.f) near.push(e.f); }
    for (const s of [0, -.45, .45]) {   /* 中、左、右三條視線：兩條以上被擋才算，燈柱這種細的東西不會讓鏡頭忽近忽遠 */
      const dx = (me.x - fx * CFG.camBack + fz * s) - ox, dz = -(me.z - fz * CFG.camBack - fx * s) - oz; let best = 2;
      for (const f of near) {
        const px = (ox - f.x) / f.rx, pz = (oz - f.z) / f.rz, ux = dx / f.rx, uz = dz / f.rz, c = px * px + pz * pz - 1, b = px * ux + pz * uz;
        let t = 0;
        if (c < 0) { if (b >= 0) continue; }   /* Ping 在外框內（例如站在屋簷下）：鏡頭往物件中心退才算擋住 */
        else { const a = ux * ux + uz * uz, disc = b * b - a * c; if (disc < 0) continue; t = (-b - Math.sqrt(disc)) / a; if (t < 0 || t > 1.05) continue; }
        if (t < best && f.top >= 1.3 + (CFG.camHeight - 1.3) * t) best = t;
      }
      if (best < 2) hits.push(best);
    }
    hits.sort((a, b) => a - b); CF.want = hits.length > 1 ? Math.max(CF_MIN, Math.min(1, hits[1] - .1)) : 1;
    CF.ms = performance.now() - t0;
  }
  CF.k += (CF.want - CF.k) * (1 - Math.exp(-dt * (CF.want < CF.k ? 9 : 2.5)));   /* 拉近快、退回慢 */
  return CF.k;
}

/* ═════════ [T15] 輸入：play.html 的方向鍵用 postMessage 傳進來；電腦測試可用方向鍵 ═════════ */
const ctl = { fwd: 0, turn: 0, mx: 0, my: 0, sw: 0, gid: 0, spin: 0, fm: 0 };   // mx、my＝[S347] 圓鍵推的方向（畫面右、畫面上）
addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'jump') { try { playJump(me && me.obj); } catch (x) {} return; } if (d && d.tunein === 'tap') { tapGo(+d.x, +d.y, +d.spd || 1); return; } if (d && d.tunein === 'tapStop') { tapStop(); return; } if (d && d.tunein === 'ctl') { if (d.spd) TAP.spd = +d.spd; ctl.fwd = +d.fwd || 0; ctl.turn = +d.turn || 0; ctl.mx = +d.mx || 0; ctl.my = +d.my || 0; ctl.sw = +d.sw || 0; ctl.gid = +d.gid || 0; ctl.spin = +d.spin || 0; ctl.fm = +d.fm || 0; CTLDBG.n++; if (ctl.fwd || ctl.turn) CTLDBG.hit = performance.now(); } });
const CTLDBG = { n: 0, hit: 0, last: '' };   /* 除錯用：記收到方向訊息幾次；網址有 debug=1 時，手機頁會顯示小鎮目前的狀態 */
const held = {};
addEventListener('keydown', e => { held[e.key] = 1; }); addEventListener('keyup', e => { held[e.key] = 0; });
function keyCtl() { const f = (held.ArrowUp || held.w ? 1 : 0) - (held.ArrowDown || held.s ? 1 : 0), t = (held.ArrowRight || held.d ? 1 : 0) - (held.ArrowLeft || held.a ? 1 : 0); return [f, t]; }

/* 【除錯】顯示碰撞框：網址加 ?dbg=1，或按鍵盤 C（紅圈＝圓形、紅框＝方形）。要加／調碰撞框就看這個畫面 */
let colDbg = null; window.__col = { colliders, boxes }; window.__gl = { renderer, scene, cam };   /* 除錯：量畫面色彩用 */
function toggleColliders(on) {
  if (colDbg) { scene.remove(colDbg); colDbg = null; } if (!on) return;
  colDbg = new THREE.Group(); const mt = new THREE.LineBasicMaterial({ color: 0xff3366, depthTest: false, transparent: true }), ln = pts => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mt); l.renderOrder = 20; colDbg.add(l); };
  colliders.forEach(c => { const p = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * 6.2832; p.push(new THREE.Vector3(c.x + Math.cos(a) * c.r, .2, -(c.z + Math.sin(a) * c.r))); } ln(p); });
  boxes.forEach(b => ln([[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1], [b.x0, b.z0]].map(q => new THREE.Vector3(q[0], .2, -q[1]))));
  scene.add(colDbg);
}
addEventListener('keydown', e => { if (e.key === 'c' || e.key === 'C') toggleColliders(!colDbg); });
if (new URLSearchParams(location.search).get('dbg') === '1') setTimeout(() => toggleColliders(true), 4000);

/* ═════════ [T16] 移動（碰撞：圓形擋住樹、長椅、石頭、NPC、Blip；方形擋住房子；邊界） ═════════ */
const PR = .5;
/* [S175] 花店／起司屋整棟外框（牆、櫃檯、箱子等實體的聯集，世界座標）：出生點不能落在裡面 */
let FOOT = null;
function footBoxes() {
  if (FOOT) return FOOT; const out = [], tb = new THREE.Box3(), sz = new THREE.Vector3();
  ['shop', 'cheese'].forEach(k => { const o = M[k] && M[k].scene; if (!o) return; o.updateMatrixWorld(true); const u = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, n: 0 };
    o.traverse(m => { if (!m.isMesh || !m.geometry) return; m.geometry.computeBoundingBox(); tb.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); tb.getSize(sz); if (tb.min.y > 2.5 || tb.max.y < .5 || (sz.x > 24 && sz.z > 24) || sz.x * sz.z < .25) return; u.x0 = Math.min(u.x0, tb.min.x); u.x1 = Math.max(u.x1, tb.max.x); u.z0 = Math.min(u.z0, -tb.max.z); u.z1 = Math.max(u.z1, -tb.min.z); u.n++; });
    if (u.n) out.push(u); });
  if (out.length) FOOT = out; return out;
}
function pushOutSpawn(spawnOnly) {   /* 出現點保險：萬一伺服器給的位置落在樹／房子／石頭裡，把 Ping 推到旁邊空地（伺服器新版已會避開，這是舊版或固定點的保險） */
  for (let k = 0; k < 6; k++) {
    for (const c of colliders) { const dx = me.x - c.x, dz = me.z - c.z, rr = c.r + PR + .3, d2 = dx * dx + dz * dz; if (d2 < rr * rr) { const d = Math.sqrt(d2); if (d > 1e-3) { me.x = c.x + dx / d * rr; me.z = c.z + dz / d * rr; } else me.x = c.x + rr; } }
    for (const b of boxes) { const m = PR + .3; if (me.x > b.x0 - m && me.x < b.x1 + m && me.z > b.z0 - m && me.z < b.z1 + m) { const l = me.x - (b.x0 - m), r = (b.x1 + m) - me.x, t = me.z - (b.z0 - m), u = (b.z1 + m) - me.z, mn = Math.min(l, r, t, u); if (mn === l) me.x = b.x0 - m; else if (mn === r) me.x = b.x1 + m; else if (mn === t) me.z = b.z0 - m; else me.z = b.z1 + m; } }
  }
  if (spawnOnly) { try { for (let k = 0; k < 3; k++) for (const f of footBoxes()) { const m = 3.5; if (me.x > f.x0 - m && me.x < f.x1 + m && me.z > f.z0 - m && me.z < f.z1 + m) { const l = me.x - (f.x0 - m), r = (f.x1 + m) - me.x, t = me.z - (f.z0 - m), u = (f.z1 + m) - me.z, mn = Math.min(l, r, t, u); if (mn === l) me.x = f.x0 - m; else if (mn === r) me.x = f.x1 + m; else if (mn === t) me.z = f.z0 - m; else me.z = f.z1 + m; } } } catch (e) {} }   /* [S175] 出生點在花店／起司屋外框裡 → 從最近的一邊推出去（外框外再多 3.5 m） */
  /* [P134] 站在水裡（河／池塘）就往外找最近的乾地（離水 ≥3 m），Ping 不會出生在河中 */
  try { if (WATER.on && waterDist(me.x, me.z) < 3 && !onBridge(me.x, me.z)) { for (let r = 2; r <= 60; r += 2) { let hit = false; for (let a = 0; a < 16; a++) { const x = me.x + Math.cos(a / 16 * 6.2832) * r, z = me.z + Math.sin(a / 16 * 6.2832) * r; if (waterDist(x, z) >= 3 && freeAt(x, z)) { me.x = x; me.z = z; hit = true; break; } } if (hit) break; } } } catch (e) {}
}
/* [P93] 卡住保險：按著前進 1.2 秒幾乎沒位移（出生或走進碰撞／水面阻擋的死角）→ 先推出碰撞體，還是卡就找最近空地；連續卡兩次時搬到 3 公尺外 */
function freeAt(x, z) {
  if (waterBlocked(x, z)) return false;
  for (const c of colliders) { const dx = x - c.x, dz = z - c.z, rr = c.r + PR; if (dx * dx + dz * dz < rr * rr) return false; }
  for (const b of boxes) if (x > b.x0 - PR && x < b.x1 + PR && z > b.z0 - PR && z < b.z1 + PR) return false;
  return true;
}
const STK = { n: 0, x: 0, z: 0, again: 0 };
function unstick() {
  try { pushOutSpawn(); } catch (e) {}
  const far = STK.again >= 1;
  if (!far && freeAt(me.x, me.z)) { STK.again++; return; }
  for (let r = far ? 3 : 1.5; r <= 14; r += 1.5) for (let a = 0; a < 16; a++) { const x = me.x + Math.sin(a * .3927) * r, z = me.z + Math.cos(a * .3927) * r; if (Math.abs(x) < HALF - 2 && Math.abs(z) < HALF - 2 && freeAt(x, z)) { me.x = x; me.z = z; STK.again = 0; post({ tunein: 'dbg', s: 'unstick ' + x.toFixed(1) + ',' + z.toFixed(1) }); return; } }
}
function stuckGuard(dt) {
  const f = ctl.fwd || keyCtl()[0];
  if (!f || TK.on) { STK.n = 0; STK.x = me.x; STK.z = me.z; STK.again = 0; return; }
  STK.n += dt;
  if (STK.n > 1.2) { if (Math.hypot(me.x - STK.x, me.z - STK.z) < .4) unstick(); else STK.again = 0; STK.n = 0; STK.x = me.x; STK.z = me.z; }
}
/* ═════════ [S332] 試玩版：點地面走過去（只走直線，被擋住就停；不繞路） ═════════ */
const TAP = { on: false, x: 0, z: 0, spd: 1, best: 0, bt: 0, mk: null, rc: null };
function tapStop(blocked) {
  if (!TAP.on) return; TAP.on = false; if (TAP.mk) TAP.mk.visible = false; post({ tunein: 'tapState', on: false, blocked: !!blocked });
}
function tapGo(px, py, spd) {
  try {
    if (!me || TK.on) return;
    const cv = renderer.domElement, r = cv.getBoundingClientRect();
    const ev = new PointerEvent('pointerdown', { clientX: r.left + px, clientY: r.top + py, bubbles: true }); cv.dispatchEvent(ev);
    if (ev.__hit) { tapStop(); return; }   /* 點到小雞、蘑菇、Blip：照原本的互動，不走路 */
    TAP.rc = TAP.rc || new THREE.Raycaster(); TAP.rc.setFromCamera(new THREE.Vector2(px / r.width * 2 - 1, -(py / r.height) * 2 + 1), cam);
    const o = TAP.rc.ray.origin, d = TAP.rc.ray.direction; if (d.y > -.02) return;   /* 點到天空 */
    let h = 0, x = 0, z = 0; for (let i = 0; i < 3; i++) { const k = (h - o.y) / d.y; x = o.x + d.x * k; z = -(o.z + d.z * k); h = groundY(x, z); }
    const dx = x - me.x, dz = z - me.z, L = Math.hypot(dx, dz); if (L < .5) return; if (L > 22) { x = me.x + dx / L * 22; z = me.z + dz / L * 22; }
    x = Math.max(-HALF, Math.min(HALF, x)); z = Math.max(-HALF, Math.min(HALF, z));
    TAP.on = true; TAP.x = x; TAP.z = z; TAP.spd = spd; TAP.best = Math.hypot(x - me.x, z - me.z); TAP.bt = 0;
    if (!TAP.mk) { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xee6f80, transparent: true, opacity: .95, depthTest: false, side: THREE.DoubleSide });
      const a = new THREE.Mesh(new THREE.RingGeometry(.46, .62, 40), m), b = new THREE.Mesh(new THREE.CircleGeometry(.17, 24), m); a.rotation.x = b.rotation.x = -Math.PI / 2; a.renderOrder = b.renderOrder = 19; g.add(a, b); scene.add(g); TAP.mk = g; }
    TAP.mk.position.copy(U(x, groundY(x, z) + .08, z)); TAP.mk.visible = true;
    post({ tunein: 'tapState', on: true });
  } catch (e) {}
}
function tapAuto(dt) {
  if (!TAP.on) return null;
  const dx = TAP.x - me.x, dz = TAP.z - me.z, L = Math.hypot(dx, dz);
  if (L < .45) { tapStop(); return null; }
  let err = Math.atan2(dx, dz) - me.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
  const go = Math.abs(err) < (L < 1.5 ? .45 : .95);
  if (L < TAP.best - .2) { TAP.best = L; TAP.bt = 0; } else if (go) { TAP.bt += dt; if (TAP.bt > 1.1) { const edge = TUT.on && Math.hypot(me.x - TUT.cx, me.z - TUT.cz) > TUT.R - .4; tapStop(!edge); return null; } }
  if (TAP.mk) TAP.mk.scale.setScalar(1 + .14 * Math.sin(performance.now() / 160));
  return [go ? TAP.spd : 0, Math.max(-1, Math.min(1, err / .4)) * 1.25];
}
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const stickOn = () => !!(ctl.fwd && (ctl.mx || ctl.my));
/* [S349] 鏡頭永遠跟在 Ping 背後（轉彎、迴轉都平滑跟上），前面看得到、不會側著走 */
function camYawStep(dt) {
  if (me.camYaw == null) me.camYaw = me.yaw;
  const d = Math.min(dt, .1), df = wrapA(me.yaw - me.camYaw);
  if (ctl.fm && stickOn()) me.camYaw += ctl.fm === 2 ? df * (1 - Math.exp(-d * 3)) : Math.sin(df) * 1.1 * d;   /* [S368] 推哪走哪：鏡頭只慢慢帶；朝鏡頭走時不翻轉 */
  else if (!ctl.fm || performance.now() - (me.freeT || 0) > 600) me.camYaw += df * (1 - Math.exp(-d * (ctl.fm ? 2.5 : 5)));   /* 放開一下子後才回到背後 */
  return me.camYaw;
}
/* [S354] 圓鍵：上直走、左右轉彎（推越偏轉越快）、往下拉＝面向不變倒退走（取代 S349 的掉頭）。回傳速度倍率 */
function freeSteer(dt) {   /* [S368] 試玩 ?move=free：面向＝鏡頭方向＋手指方向，幾乎立刻轉過去 */
  me.spinTo = null; me.tk = 0; me.freeT = performance.now();
  if (me.camYaw == null) me.camYaw = me.yaw;
  if (ctl.fm === 2) { if (Math.abs(ctl.mx) > .25) me.yaw -= 1.1 * ctl.mx * dt; return 1; }
  const df = wrapA(me.camYaw + Math.atan2(ctl.mx, ctl.my) - me.yaw), m = 9 * dt;
  me.yaw += Math.max(-m, Math.min(m, df * (1 - Math.exp(-dt * 16))));
  return 1;
}
function stickSteer(dt) {
  if (ctl.fm) return freeSteer(dt);
  if (ctl.gid && ctl.gid !== me.sgid) { me.sgid = ctl.gid; me.yaw0 = me.yaw; }
  if (ctl.spin && ctl.gid) { me.tk = 0; me.spinTo = me.yaw0 + ctl.sw; spinStep(dt); return .45; }   // [S364] 繞圈：繞一圈角色也轉一圈
  me.spinTo = null;
  /* [S366] 轉向放柔：死區加大、推一半只微轉、最快每秒約 80 度、起步漸進 */
  const back = ctl.fwd < 0, dead = back ? .34 : (ctl.my > 0 ? .25 : 0), ax = Math.abs(ctl.mx);
  const raw = ax <= dead ? 0 : Math.sign(ctl.mx) * Math.pow((ax - dead) / (1 - dead), 1.6);
  me.tk = (me.tk || 0) + (raw - (me.tk || 0)) * (1 - Math.exp(-dt * 9));
  const k = me.tk;
  me.yaw += (back ? -1.1 : 1.4) * k * dt;
  return 1 - (back ? .3 : .45) * Math.abs(k);
}
function spinStep(dt) {   /* [S366] 面向追著手指畫的角度，限制最高轉速；手放開後繼續轉到畫到的角度 */
  const df = me.spinTo - me.yaw, m = 3.2 * dt;
  me.yaw += Math.max(-m, Math.min(m, df * Math.min(1, dt * 10)));
  if (Math.abs(df) < .02 || Math.abs(df) > 13) me.spinTo = null;
}
const SM = { f: 0, t: 0 };   /* [S53b] 輸入緩動：按下／放開不再瞬間起停（較不頓），約 0.08 秒內加速／減速 */
function step(dt) {
  if (typeof TK !== 'undefined' && TK.on) { tapStop(); me.moving = false; SM.f = SM.t = 0; return; }
  const [kf, kt] = keyCtl(), _m = (ctl.fwd || ctl.turn || kf || kt) ? (tapStop(), null) : tapAuto(dt), f0 = _m ? _m[0] : ctl.fwd || kf, t0 = _m ? _m[1] : ctl.turn || kt, ks = 1 - Math.exp(-Math.min(dt, .1) * 16), ksR = 1 - Math.exp(-Math.min(dt, .1) * 6);   /* [S89e] ksR：走→跑的加速放慢（約 0.35 秒），瞬間加到 1.7 倍會讓鏡頭追不上、動畫跟不上＝頓 */
  SM.tgt = f0;
  if (f0 > 1.05 && SM.f > .05 && SM.f < f0) SM.f = f0; else if (f0 > .05 && f0 <= 1.05 && SM.f > 1.05) SM.f = f0; else SM.f += (f0 - SM.f) * (f0 > 1.05 && f0 > SM.f ? ksR : ks);   /* [S216] 走↔跑立刻切換：已經在走時按跑＝直接到跑速、跑中放掉跑＝直接回走速（原本要約 0.35 秒慢慢加速／減速） */ SM.t += (t0 - SM.t) * ks; if (!f0 && Math.abs(SM.f) < .03) SM.f = 0; if (!t0 && Math.abs(SM.t) < .03) SM.t = 0;
  const f = SM.f, t = SM.t;
  let turnK = 1;
  if (stickOn()) turnK = stickSteer(Math.min(dt, .1));
  else { me.tk = 0; if (t || (me.lockUntil || 0) > performance.now()) me.spinTo = null; else if (me.spinTo != null) spinStep(Math.min(dt, .1)); me.yaw += t * (CFG.turnDeg * Math.PI / 180) * dt; }
  const sp = turnK * (f > 0 ? CFG.walkSpeed * Math.min(1.7, f) : f < 0 ? CFG.backSpeed * Math.min(1, -f) : 0);
  const stx = Math.sin(me.yaw) * sp * Math.sign(f) * dt, stz = Math.cos(me.yaw) * sp * Math.sign(f) * dt, kb = spotBump(stx, stz, dt);   /* [S432] 撞到聲音點：彈開的位移 */
  if (sp || kb) {
    let nx = me.x + (kb ? kb.x : stx), nz = me.z + (kb ? kb.z : stz);
    const dyn = BLIP && BLIP.init && BLIP.obj.visible ? [{ x: BLIP.x, z: BLIP.z, r: CFG.blipPing }] : [];
    try { if (GD.on && GD.gb && GD.gb.obj && GD.gb.obj.visible !== false) dyn.push({ x: GD.gb.x, z: GD.gb.z, r: CFG.blipPing }); } catch (e) {}   /* [S280] 網頁自己的帶路 Blip 也有碰撞框 */
    NPCS.forEach(n => { if (n.obj && n.obj.visible !== false && n.x != null) dyn.push({ x: n.x, z: n.z, r: n.kind === 'rowan' ? .75 : .6 }); });   /* [S135] 花店老闆、奶奶也擋路，不能穿過去 */
    for (const k in others) { const o = others[k]; if (o && o.obj && o.obj.visible !== false && o.x != null) dyn.push({ x: o.x, z: o.z, r: .85 }); }   /* [S12] 其他玩家的 Ping 也擋路，不能穿過去 */   // Blip 會走動：臨時的圓形碰撞框
    try { if (SPOT && SPOT.list) SPOT.list.forEach(o => { if (spotSolid(o) && Math.hypot(me.x - o.x, me.z - o.z) >= SPOT_R + PR - .03) dyn.push({ x: o.x, z: o.z, r: SPOT_R }); }); } catch (e) {}   /* [S432] 聲音點是實體：固定大小，走不穿（原本碰撞圈每幀跟著縮小，可以慢慢走進去）；已經重疊時交給 spotBump 彈出去 */
    { const sx = me.x, sz = me.z, mdx = nx - sx, mdz = nz - sz, ml = Math.hypot(mdx, mdz);   /* [S291] 一步走很遠（掉幀或跑步）會直接跳過 Blip／居民／別人：先做掃掠檢查，撞到圓的表面就停在表面並沿著邊滑 */
      if (ml > .2) for (const c of dyn) { const rr = c.r + PR, fx = sx - c.x, fz = sz - c.z, c0 = fx * fx + fz * fz - rr * rr; if (c0 < 0) continue; const ux = mdx / ml, uz = mdz / ml, bb = fx * ux + fz * uz, ds = bb * bb - c0; if (ds < 0) continue; const t = -bb - Math.sqrt(ds); if (t > 0 && t < ml) { const ex = sx + ux * t, ez = sz + uz * t, nxn = (ex - c.x) / rr, nzn = (ez - c.z) / rr, rem = ml - t, rx = ux * rem, rz = uz * rem, dn = rx * nxn + rz * nzn; nx = ex + (rx - nxn * dn) * .6; nz = ez + (rz - nzn * dn) * .6; } } }
    for (let pass = 0; pass < 2; pass++) {   // 跑兩輪：被一個推開後又撞到旁邊另一個時，也不會穿進去
    for (const c of colliders.concat(dyn)) { const dx = nx - c.x, dz = nz - c.z, rr = c.r + PR, d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); nx = c.x + dx / d * rr; nz = c.z + dz / d * rr; } }
    for (const b of boxes) {
      const cx = Math.max(b.x0, Math.min(b.x1, nx)), cz = Math.max(b.z0, Math.min(b.z1, nz)), dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz;
      if (d2 > 1e-8) { if (d2 < PR * PR) { const d = Math.sqrt(d2); nx = cx + dx / d * PR; nz = cz + dz / d * PR; } }
      else { const l = nx - b.x0, r = b.x1 - nx, bo = nz - b.z0, to = b.z1 - nz, m = Math.min(l, r, bo, to); if (m === l) nx = b.x0 - PR; else if (m === r) nx = b.x1 + PR; else if (m === bo) nz = b.z0 - PR; else nz = b.z1 + PR; }
    }
    }
    if (RAYON && SOLIDS.length && (nx !== me.x || nz !== me.z) && rayBlocked(me.x, me.z, nx, nz)) {   /* 前面有實體：先試只走 x、只走 z（貼牆滑），都被擋就停住 */
      if (!rayBlocked(me.x, me.z, nx, me.z)) nz = me.z; else if (!rayBlocked(me.x, me.z, me.x, nz)) nx = me.x; else { nx = me.x; nz = me.z; } }
    let hitW = false; const px = me.x, pz = me.z, hitE = Math.abs(nx) > HALF || Math.abs(nz) > HALF;
    if (WATER.on && waterBlocked(nx, nz)) { hitW = true; if (!waterBlocked(nx, me.z)) nz = me.z; else if (!waterBlocked(me.x, nz)) nx = me.x; else { nx = me.x; nz = me.z; } }   // 不能走進水裡（橋上可以）
    me.x = Math.max(-HALF, Math.min(HALF, nx)); me.z = Math.max(-HALF, Math.min(HALF, nz));
    if ((hitW || hitE) && Math.hypot(me.x - px, me.z - pz) < Math.abs(sp) * dt * .35) { me.wallT = (me.wallT || 0) + dt; if (me.wallT > .6) { me.wallT = 0; post({ tunein: 'wall', why: hitE ? 'edge' : 'water' }); tapStop(); } } else me.wallT = 0;   /* [S331] 被水／地圖邊擋住要說原因 */
    if (TUT.on) { const dx = me.x - TUT.cx, dz = me.z - TUT.cz, dd = Math.hypot(dx, dz); if (dd > TUT.R + 8) { TUT.cx = me.x; TUT.cz = me.z; } else if (dd > TUT.R) { me.x = TUT.cx + dx / dd * TUT.R; me.z = TUT.cz + dz / dd * TUT.R; const t = performance.now(); if (t - TUT.edgeT > 1500) { TUT.edgeT = t; post({ tunein: 'tutEdge', hard: 1 }); } } else if (dd > TUT.R - 7 && me.moving) { const t = performance.now(); if (t - TUT.edgeT > 5000) { TUT.edgeT = t; post({ tunein: 'tutEdge', near: 1 }); } } }   // 教學中不走太遠；[S261] 快到邊界先提醒一次，撞到邊界再提醒
  }
  me.moving = !!sp;
}

/* ═════════ [T17] 伺服器同步 ═════════ */
let base = null;
async function api(path, opt) {
  const SRV = (QP.get('server') || window.TUNEIN_SERVER || '').replace(/\/$/, '');   /* P74：網頁放在雲端、小鎮伺服器在自己電腦時，用 ?server= 或 config.js 指到伺服器 */
  const bs = base ? [base] : (SRV ? [SRV + '/api'] : []).concat(['/api', location.protocol === 'http:' ? 'http://' + location.hostname + ':8080/api' : 'https://' + location.hostname + ':8443/api']);
  for (const b of bs) { try { const r = await fetch(b + path, opt); if (r.ok) { base = b; return await r.json(); } } catch (e) {} }
  return null;
}
/* [S72] 多人防護：伺服器在 /state 的 pk 欄位回報「建議輪詢倍率」（人多或伺服器忙時 1→3），所有輪詢間隔乘上它；人少時 pk＝1，和以前完全一樣 */
let PK = 1; const DUE = {}; function due(k, base) { const n = performance.now(); if (n - (DUE[k] || 0) < base * PK - 40) return false; DUE[k] = n; return true; }
let lastPost = 0, inflight = false, lastDt = 0, lastM = -1, lastH = 0;
function postMove(now) {
  const dtNow = DET.on ? 1 : 0;   /* [S289] 探測器開關一變就馬上送，別人那邊才會立刻收放 */
  const mNow = !me.moving ? 0 : SM.f < 0 ? 3 : (SM.tgt || 0) > 1.05 ? 2 : 1;   /* [S369] 0 站著／1 走／2 跑／3 倒退 */
  const turned = now - lastPost >= 140 && Math.abs(wrapA(me.yaw - lastH)) > .25;
  if (!PID || inflight || (now - lastPost < 250 * PK && dtNow === lastDt && mNow === lastM && !turned)) return; lastPost = now; lastDt = dtNow; lastM = mNow; lastH = me.yaw; inflight = true;
  const [mx, my] = worldToMap(me.x, me.z);
  api('/move', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pid: PID, x: +mx.toFixed(1), y: +my.toFixed(1), dt: dtNow, m: mNow, h: +Math.atan2(-Math.cos(me.yaw) * 290, Math.sin(me.yaw) * 320).toFixed(2) }) }).finally(() => { inflight = false; });
}

/* [S3/S71] 聲音花共用幾何（S71 起＝喇叭花）：key＝尺寸；body＝彎莖＋兩片心形葉（頂點色），bell＝漏斗花冠（頂點色＝深淺，乘上玩家色），wave＝聲波圈，ring＝腳下光環。花冠獨立一個 mesh，播放時才能一張一合 */
const FLG = {}, FLM = {};
function flowerShared(sz) {
  const key = sz.toFixed(3); if (FLG[key]) return FLG[key];
  const d = new THREE.Object3D(), put = (geo, col, set) => { d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); set(d); d.updateMatrix(); const g2 = geo.clone(); g2.applyMatrix4(d.matrix); if (col) { const c = new THREE.Color(col), n = g2.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g2.setAttribute('color', new THREE.BufferAttribute(a, 3)); } g2.deleteAttribute('uv'); return g2; };
  const body = [];
  body.push(put(new THREE.CylinderGeometry(.035, .06, .95 * sz, 6), '#6BB872', o => o.position.set(0, .475 * sz, 0)));
  [-1, 1].forEach(sd => { body.push(put(new THREE.SphereGeometry(.17 * sz, 10, 8), '#79C27E', o => { o.scale.set(1.5, .2, 1); o.position.set(sd * .2 * sz, .34 * sz, 0); o.rotation.z = sd * .45; })); body.push(put(new THREE.SphereGeometry(.12 * sz, 8, 6), '#79C27E', o => { o.scale.set(1.2, .2, 1); o.position.set(sd * .12 * sz, .28 * sz, .09 * sz); o.rotation.z = sd * .3; })); });
  body.push(put(new THREE.SphereGeometry(.06 * sz, 8, 6), '#FFE08A', o => o.position.set(0, .93 * sz, 0)));   /* 花蕊（花冠中間透出來的一點黃） */
  /* 花冠：LatheGeometry 旋轉出漏斗（喉嚨細、花口外翻），花口做 5 個淺淺的瓣緣；頂點色＝喉嚨深、花口亮（乘上玩家色） */
  const prof = [[.03, 0], [.05, .1], [.085, .2], [.14, .3], [.23, .4], [.35, .48], [.43, .52]].map(q => new THREE.Vector2(q[0] * sz, q[1] * sz));
  const bell = new THREE.LatheGeometry(prof, 20), bp = bell.attributes.position, hh = .52 * sz, bc = new Float32Array(bp.count * 3);
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), t = Math.max(0, Math.min(1, y / hh)), th = Math.atan2(z, x), lob = .5 + .5 * Math.cos(5 * th), k = 1 + .07 * Math.pow(t, 2) * Math.cos(5 * th);
    bp.setXYZ(i, x * k, y - .035 * sz * lob * Math.pow(t, 3), z * k);
    const m = .62 + .38 * Math.pow(t, 1.1); bc[i * 3] = m; bc[i * 3 + 1] = m; bc[i * 3 + 2] = m;
  }
  bell.setAttribute('color', new THREE.BufferAttribute(bc, 3)); bell.deleteAttribute('uv'); bell.computeVertexNormals();
  const wave = new THREE.RingGeometry(.9, 1, 36); wave.rotateX(-Math.PI / 2);
  const ring = new THREE.RingGeometry(.5 * sz, .62 * sz, 32); ring.rotateX(-Math.PI / 2);
  return (FLG[key] = { body: mergeGeometries(body), bell, wave, ring, bodyM: FLM.body || (FLM.body = unityMat(P_BLOSSOM, { color: new THREE.Color(1, 1, 1), vertexColors: true })) });
}
window.__flowerShared = flowerShared;   /* 除錯用 */
const PCOL = ['#A9D3FF', '#FFB5C1', '#FFE59A'], PSZ = [.7, 1, 1.35];
/* [P86] 聲音花的節奏動作；走近花（3.2 公尺內）時通知手機出現小卡（回應／公開設定） */
function plantBeat(rh, now, k) {
  if (rh === 0) { const u = ((now / 1000 + k * .37) % 1.1) / 1.1; return 1 + .1 * Math.pow(Math.max(0, Math.sin(u * Math.PI)), 3); }
  if (rh === 1) { const u = (now / 1000 + k * .5) % 3, on = u < 1.4; return on ? 1 + .06 * Math.sin(u / 1.4 * Math.PI * 4) : 1; }
  return 1 + .04 * Math.sin(now / 520 + k);
}
/* [S71] 喇叭花「播放」動態：花冠隨節奏一張一合（花口變寬、略變矮）＋一圈聲波從花口散開淡出；沒在播的空檔（一陣一陣的花）花冠安靜、不發聲波。節奏同 plantBeat／Unity SoundGarden */
function plantPlay(q, now, k, on) {
  if (!q.bell) return;
  if (me && (Math.abs(q.obj.position.x - me.x) > 48 || Math.abs(q.obj.position.z + me.z) > 48)) { if (q.far !== 1) { q.far = 1; q.waves.forEach(w => w.visible = false); q.bell.scale.set(1, 1, 1); } return; } q.far = 0;   /* 48 公尺外不演（看不清楚，也少一點繪製） */ const rh = q.p.rh, tt = now / 1000; let b = 0, u = -1;   /* b＝花冠張開程度 0..1，u＝聲波進度 0..1（-1＝沒有） */
  if (rh === 0) { const x = ((tt + k * .37) % 1.1) / 1.1; b = Math.pow(Math.max(0, Math.sin(x * Math.PI)), 3); u = x; }
  else if (rh === 1) { const x = (tt + k * .5) % 3; if (x < 1.4) { b = .5 + .5 * Math.sin(x / 1.4 * Math.PI * 4); u = (x / 1.4 * 2) % 1; } }
  else { b = .5 + .5 * Math.sin(tt * 2.2 + k); u = ((tt * .55 + k * .13) % 1); }
  if (!on) { b = 0; u = -1; }
  /* [S77z19] 花朵「播放聲音」看得到：花冠張開的那一拍，放出和這個聲音同款的小效果（泡泡／葉子／愛心／漣漪…，同收聲音時的事件），附近 30 公尺內、同時最多 5 組、每朵至少隔 3.5 秒 */
  if (on && !(q.nook >= 2) && b > .85 && (q.fxT || 0) < tt && EVT.list.length < 5 && me && Math.abs(q.obj.position.x - me.x) < 30 && Math.abs(q.obj.position.z + me.z) < 30) { const ek = SPOT_EV[q.p.sk]; if (ek) { q.fxT = tt + 3.5 + Math.random() * 2; try { evFx(ek, q.obj.position.x, -q.obj.position.z); } catch (e) {} } }
  const w = 1 + .22 * b, h = 1 - .08 * b; q.bell.scale.set(w, h, w); q.bell.rotation.x = Math.sin(tt * 3 + k) * .05 * b;
  q.waves.forEach((wm, i) => { const x = u < 0 ? -1 : (u + i * .5) % 1; if (x < 0) { wm.visible = false; return; } wm.visible = true; const r = (.25 + x * 1.1) * q.sz; wm.scale.set(r, r, r); wm.material.opacity = .6 * Math.pow(1 - x, 1.6) * (i ? .6 : 1); });
}
function plantFree(q) { try { (q.waves || []).forEach(w => w.material.dispose()); } catch (e) {} }   /* [S71] 聲波圈的材質是每朵自己的，移除時釋放 */
/* ═════════ [S442] 同地點聚聲：約 8 公尺內的花算同一個角落，依「幾種聲音」分三種狀態
   1 種＝花自己偶爾冒特效（原本就有）；2 種＝角落裡的特效一起冒、聲音疊著響；3 種以上＝再加實驗一號圍過來跳 ═════════ */
const NOOK = { R: 8, gap: 8000, list: [], tk: 0, ring: null, seen: null };
function nookBuild(now) {
  const L = [];
  for (const q of Object.values(plantObjs)) { if (q.p.pub === 0 && q.p.pid !== PID) continue; const [x, z] = mapToWorld(q.p.x, q.p.y); let n = L.find(o => Math.hypot(o.ax - x, o.az - z) <= NOOK.R); if (!n) L.push(n = { id: q.p.id, ax: x, az: z, qs: [], kinds: new Map() }); n.qs.push(q); const key = q.p.sk || q.p.tr; if (!n.kinds.has(key)) n.kinds.set(key, { q, x, z }); }
  const old = new Map(NOOK.list.map(n => [n.id, n]));
  for (const n of L) {
    const k = [...n.kinds.values()]; n.lv = Math.min(3, k.length); n.x = k.reduce((a, o) => a + o.x, 0) / k.length; n.z = k.reduce((a, o) => a + o.z, 0) / k.length;
    const o = old.get(n.id); n.nx = o ? o.nx : 0; n.at = o ? (n.lv > o.lv ? now : o.at) : NOOK.seen ? now : 0;
    if (NOOK.seen && n.lv >= 2 && (!o || n.lv > o.lv)) { n.nx = now + 1600; n.full = 1; } else n.full = o ? o.full : 0;   /* 剛升級：稍等種花特效演完，用完整版演一次 */
    n.qs.forEach(q => { q.nook = n.lv; });
  }
  NOOK.list = L; NOOK.seen = 1;
  /* [S443] 實驗一號去哪個角落：3 種（常駐）＞好熱鬧圍花店＞2 種（常駐）＞剛種下的 1 種（60 秒） */
  const top = lv => L.filter(n => n.lv === lv).sort((a, b) => b.at - a.at || b.id - a.id)[0];
  NOOK.ring = top(3) || (expTier() === 3 ? null : top(2) || L.filter(n => n.lv === 1 && n.at && now - n.at < 60000).sort((a, b) => b.at - a.at)[0] || null);
}
function nookFrame(now) {
  if (now - NOOK.tk > 700) { NOOK.tk = now; nookBuild(now); }
  if (!me || PARTY.on) return;
  let best = null, bd = 10;
  for (const n of NOOK.list) { const d = Math.hypot(n.x - me.x, n.z - me.z); if (n.lv >= 2 && d < bd) { bd = d; best = n; } }
  for (const n of NOOK.list) {
    if (n.lv < 2 || now < n.nx || Math.hypot(n.x - me.x, n.z - me.z) > 30) continue;
    n.nx = now + NOOK.gap;
    n.kinds.forEach(o => { const ek = SPOT_EV[o.q.p.sk] || evKind(o.q.p.tr); if (ek) { try { evFx(ek, o.q.obj.position.x, -o.q.obj.position.z, n.full ? 0 : 1); } catch (e) {} } });
    n.full = 0;
    if (n === best && EMBED) post({ tunein: 'nook', sks: [...n.kinds.values()].map(o => o.q.p.sk || o.q.p.tr).filter(Boolean).slice(0, 3) });
  }
}
let PNEAR = { id: -1, sig: '' };
function plantNearFrame() {
  if (!me || !EMBED) return;
  let best = null, bd = 3.2;
  for (const k in plantObjs) { const q = plantObjs[k], [wx, wz] = mapToWorld(q.p.x, q.p.y), d = Math.hypot(wx - me.x, wz - me.z); if (d < bd && performance.now() - q.born > 700) { bd = d; best = q.p; } }
  const sig = best ? best.id + '|' + (best.pub === 0 ? 0 : 1) + '|' + (best.rx ? best.rx.l + ',' + best.rx.f + ',' + best.rx.w : '') : '';
  if (sig === PNEAR.sig) return; PNEAR.sig = sig;
  post(best ? { tunein: 'plantNear', id: best.id, pid: best.pid, nm: best.nm || '', mine: best.pid === PID, pub: best.pub === 0 ? 0 : 1, rx: best.rx || { l: 0, f: 0, w: 0 } } : { tunein: 'plantNear', id: -1 });
}
let spawned = false, firstStateDone = false, holdT = 0;
function holdView(on) { try { const cv = renderer.domElement; cv.style.transition = on ? 'none' : 'opacity .45s ease-out'; cv.style.opacity = on ? '0' : '1'; clearTimeout(holdT); if (on) holdT = setTimeout(() => holdView(false), 4000); } catch (e) {} }   // 換身分／重進時先藏畫面，等新位置確定再顯示，不會閃到舊位置或殘留的 Ping
/* ═════════ [S69] Unity 會自己跑來跑去的角色（實驗一號、公雞、小雞）：Unity ActorSync 每 0.2 秒回報 → server /actors → 這裡 ═════════
   以前這些角色在網頁完全沒有（或只是匯出當下的一個固定位置），所以兩邊永遠對不上。列 [款式, id, 外框中心x, 底y, 外框中心z, 轉向Y, 外框高, 走路中]；
   位置與縮放用和固定物件完全一樣的規則（外框置中、貼地、依外框高縮放），再用指數平滑追過去。沒有 models/<款式>.glb 就不顯示。 */
/* [S76] 香菇同步：Unity 的香菇會成群靠近／後退／蹦跳，網頁以前是固定實例所以永遠對不上。
   Unity（ActorSync）只回報「離開原位」的香菇：['mush', id, 外框中心x, 底y, 外框中心z, 轉向Y, 高, 動作中, 原位x, 原位z]；網頁用原位對到同一朵，改它在 InstancedMesh 裡的那一格；沒再收到：Unity 在跑＝它回原位了；Unity 沒跑＝留在被帶到的地方。 */
const MUSH = { items: [], act: new Map(), tmpD: new THREE.Object3D(), tmpM: new THREE.Matrix4() };
function mushRow(r, now) {
  const hx = r[8], hz = r[9]; let best = null, bd = .6; if (hx === undefined) return;
  for (const a of MUSH.items) { const h = a.t.h0 || [a.t[1], a.t[3]], d = Math.hypot(h[0] - hx, h[1] - hz); if (d < bd) { bd = d; best = a; } }
  if (!best) return; let st = MUSH.act.get(best);
  if (best.t.h0 && !r[7] && Math.hypot(r[2] - best.t.h0[0], r[4] - best.t.h0[1]) < .15) { r = r.slice(); r[2] = best.t[1]; r[4] = best.t[3]; }   /* [S426] 在家＝用挪開後的位置 */
  if (!st) { st = { x: best.t[1], y: best.t[2], z: best.t[3], ry: best.t[4] }; MUSH.act.set(best, st); }
  st.tx = r[2]; st.ty = r[3]; st.tz = r[4]; st.tr = r[5]; st.seen = now;
  { const sn = st.sn || (st.sn = []), ls = sn[sn.length - 1]; const tt = ACT.tS || now; if (!ls || Math.abs(r[2] - ls.x) + Math.abs(r[3] - ls.y) + Math.abs(r[4] - ls.z) > 1e-3 || Math.abs(r[5] - ls.r) > .05) { if (ls && ls.h > ls.t && ls.h < tt) sn.push({ t: ls.h, x: ls.x, y: ls.y, z: ls.z, r: ls.r }); const le = sn[sn.length - 1]; sn.push({ t: le && tt <= le.t ? le.t + 1 : tt, x: r[2], y: r[3], z: r[4], r: r[5] }); while (sn.length > 8) sn.shift(); } else ls.h = tt; }   /* [S185] 蘑菇也用快照補間 */
}
/* [S404] 碰撞框跟著蘑菇搬 */
function mushMoved(a, x, z) { a.cx = x; a.cz = z; if (a.t.cols) for (const q of a.t.cols) { q.c.x = x + q.ox; q.c.z = z + q.oz; } if (a.im) a.im.boundingSphere = null; }
function mushReset() {   /* 新的一輪：全部回原位 */
  MUSH.act.forEach((st, a) => { st.lure = st.h = st.sn = st.bx = st.w = null; st.seen = -1e9; st.hop = 0; st.x = a.t[1]; st.y = a.t[2]; st.z = a.t[3]; st.ry = a.t[4]; });
}
function freeXZ(x, z, r) {
  for (const c of colliders) { if (c.act || c.mush || !(c.r > 0)) continue; const dx = x - c.x, dz = z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); x = c.x + dx / d * rr; z = c.z + dz / d * rr; } }
  return [x, z];
}
function mushFrame(dt, now) {   /* [S403] 不再平移：不管目標從哪來（Unity／聲音花／回家），都用一跳一跳追過去 */
  if (!MUSH.act.size) return; const k = 1 - Math.exp(-dt * 16), d = MUSH.tmpD, mm = MUSH.tmpM, rt = now - ACT.dl;
  MUSH.act.forEach((st, a) => {
    if (st.lure) { const L = st.lure; if (now < L.until) { st.tx = L.tx; st.tz = L.tz; st.tr = Math.atan2(L.fx - st.x, L.fz - st.z) * 180 / Math.PI; st.seen = now; } else st.lure = null; }   /* [S87] 種蘑菇電報：圍到花旁邊 */
    const lost = now - st.seen > 1500, uni = !!ACT.uAny && ACT.uAny - st.seen > 1500;
    if (lost && uni) st.bx = null;   /* Unity 之後還在回報別的、卻沒有這朵＝它回原位了（新的一輪）；整個斷線就留著 */
    let tx = !lost ? st.tx : st.bx == null ? a.t[1] : st.bx, tz = !lost ? st.tz : st.bx == null ? a.t[3] : st.bz, trg = !lost ? st.tr : st.bx == null ? a.t[4] : st.br;
    if (Math.abs(tx - a.t[1]) + Math.abs(tz - a.t[3]) > .3) [tx, tz] = freeXZ(tx, tz, .35);   /* [S426] 被叫過去也不站進樹、燈、房子裡 */   /* [S404] 聲音花把它帶到哪就留在哪 */
    if (!lost && !st.lure && st.sn && st.sn.length) { const sn = st.sn; let kk = sn.length - 1;   /* [S185] Unity 位置落後 0.43 秒、在兩筆之間補間 */
      if (rt >= sn[kk].t) { const L = sn[kk]; tx = L.x; tz = L.z; trg = L.r; }
      else if (rt <= sn[0].t) { const L = sn[0]; tx = L.x; tz = L.z; trg = L.r; }
      else { while (kk > 0 && sn[kk - 1].t > rt) kk--; const A = sn[kk - 1], B = sn[kk], u = (rt - A.t) / Math.max(1, B.t - A.t); let q = B.r - A.r; q = ((q + 540) % 360) - 180; tx = A.x + (B.x - A.x) * u; tz = A.z + (B.z - A.z) * u; trg = A.r + q * u; } }
    if (!lost && !st.lure) { st.bx = tx; st.bz = tz; st.br = trg; }
    if (!st.h) {
      const D = Math.hypot(tx - st.x, tz - st.z);
      if (D <= .3) { const q = Math.min(1, dt * 5); st.x += (tx - st.x) * q; st.z += (tz - st.z) * q; st.fails = 0; }
      else if (now >= (st.rest || 0)) {
        const straight = () => { const q = Math.min(1, (D > 8 ? 1.9 : D > 1.2 ? 1.45 : 1.15) / D); return [st.x + (tx - st.x) * q, st.z + (tz - st.z) * q]; };
        let n = !st.lure && !lost ? straight() : mushStep(st, tx, tz);   /* 跟 Unity 時路線由 Unity 決定（它自己會繞），這裡只負責跳 */
        if (!n && (st.fails = (st.fails || 0) + 1) >= 4) { if (lost && uni) n = straight(); else { st.bx = st.x; st.bz = st.z; if (st.lure) { st.lure.tx = st.x; st.lure.tz = st.z; } } }   /* 花旁邊到不了就停在原地；Unity 放回原位時直接跳過去 */
        const big = !!MUSHA.d && D > 4 && Math.random() < .35;   /* [S408] 路途遠時偶爾大跳（同 Unity；Unity 是超過 8 公尺，網頁收集距離較短改 4） */
        if (n) { st.h = { x0: st.x, z0: st.z, x1: n[0], z1: n[1], t0: now, d: (520 + (a.ii % 5) * 18) * (big ? 1.6 : 1), big }; st.fails = 0; } else st.rest = now + 300;
      }
    }
    let y = a.t[2], sy = 1, fr = 0; const AN = a.anim && MUSHA.d;   /* [S408] fr＝動作貼圖第幾格（0＝站好） */
    if (st.h) { const h = st.h, p = Math.min(1, Math.max(0, (now - h.t0) / h.d)), T0 = h.big ? .3 : .22, T1 = h.big ? .78 : .8, hg = Math.max(.25, Math.min(.8, a.t[5] * .5)) * (h.big ? 1.5 : 1);
      if (AN && p < 1) { const c = AN.clips[h.big ? 'BigJump' : 'Hop']; fr = c[0] + p * (c[1] - 1); }
      if (p < T0) sy = 1 - .24 * Math.sin(p / T0 * 1.5708);
      else if (p < T1) { const u = (p - T0) / (T1 - T0); st.x = h.x0 + (h.x1 - h.x0) * u; st.z = h.z0 + (h.z1 - h.z0) * u; y += 4 * u * (1 - u) * hg; sy = u < .15 ? .76 + .42 * u / .15 : 1.18 - .12 * (u - .15) / .85; }
      else { const q = (p - T1) / (1 - T1); st.x = h.x1; st.z = h.z1; sy = q < .4 ? 1.06 - .3 * q / .4 : .76 + .24 * (q - .4) / .6; }
      trg = Math.atan2(h.x1 - h.x0, h.z1 - h.z0) * 180 / Math.PI;
      if (p >= 1) { st.h = null; st.rest = now + 90 + (a.ii % 3) * 40; }
    }
    if (AN) sy = 1 + (sy - 1) * .35;   /* 壓扁主要交給動作，避免兩層疊加（同 Unity） */
    st.y = y;
    if (st.hop) { const aa = (now - st.hop) / 1000;   /* [S195] 被戳／被走過：蹦一下；[S408] 用 Unity 的 DoubleHop（連跳兩下） */
      if (AN) { if (aa < 1) { const u = Math.min(1, Math.max(0, (aa * 2 - (aa < .5 ? 0 : 1) - .22) / .58)); y += 4 * u * (1 - u) * (st.hopA || .35); if (!st.h) { const c = AN.clips.DoubleHop; fr = c[0] + aa * (c[1] - 1); } } else st.hop = 0; }
      else if (aa < .8) y += Math.abs(Math.sin(aa * Math.PI * 2)) * (st.hopA || .35) * (1 - aa / .8); else st.hop = 0; }
    let dr = trg - st.ry; dr = ((dr + 540) % 360) - 180; st.ry += dr * k;
    if (!st.h && Math.abs(st.x - (a.cx === undefined ? a.t[1] : a.cx)) + Math.abs(st.z - (a.cz === undefined ? a.t[3] : a.cz)) > .05) mushMoved(a, st.x, st.z);
    const done = lost && !st.h && !st.hop && Math.hypot(st.x - tx, st.z - tz) < .02 && Math.abs(dr) < 1 && (st.bx == null || Math.hypot(st.bx - a.t[1], st.bz - a.t[3]) < .3);   /* 搬走的不算結束，位置要一直留著 */
    if (done) { st.x = a.t[1]; st.y = y = a.t[2]; st.z = a.t[3]; st.ry = a.t[4]; mushMoved(a, st.x, st.z); }
    if (!a.im) return; const w = st.w; if (!done && w && Math.abs(w[0] - st.x) + Math.abs(w[1] - y) + Math.abs(w[2] - st.z) < .002 && Math.abs(w[3] - st.ry) < .2 && w[4] === sy && w[5] === fr) return; st.w = [st.x, y, st.z, st.ry, sy, fr];   /* 站著沒動就不重寫 */
    a.im.frustumCulled = false;
    const sub = a.hide && (done || y < -.3), sc0 = sub ? 1e-4 : (a.s0 || a.s), sxz = 1 + (1 - sy) * .65; d.position.copy(U(st.x, y, st.z)); d.rotation.set(0, Math.PI - st.ry * Math.PI / 180, 0); d.scale.set(sc0 * sxz, sc0 * sy, sc0 * sxz); d.updateMatrix(); mm.multiplyMatrices(d.matrix, a.pm); a.im.setMatrixAt(a.ii, mm); a.im.instanceMatrix.needsUpdate = true; d.scale.setScalar(1); if (a.anim) { a.anim.array[a.ii] = fr; a.anim.needsUpdate = true; }
    if (done) MUSH.act.delete(a);
  });
}
const ACT = { map: new Map(), busy: false, lam: {}, gd: null, dl: 450 };   /* [S185] dl＝角色顯示延遲（毫秒）：Unity 位置每 0.4 秒才來一筆，改成「落後一筆」在兩筆之間補間，走路才會連續 */   /* [S77z16] gd＝小鎮熱鬧度（/state 的 garden），實驗一號依它變心情 */
const ACT_MAT = { rooster: { 'Material.001': 'tex', 'Material.002': [.2, .12, .11], 'Material.003': [.94, .78, .35], 'Material.004': [.93, .45, .42] }, chick: { 'Material.004': [.93, .45, .42], 'Material.005': 'tex', 'Material.007': [.2, .12, .11] } };   /* 身體＝貼圖；眼睛深褐、嘴黃、雞冠紅 */
/* [S76] 走動角色的材質整理（只做一次）：FBX2glTF 轉出來每個材質都是同一個粉紅，身體貼圖、其他部位用 Unity 材質的純色；以材質名稱對照。固定擺放的雞（placeAnimProp）也要先走這一步，不然共用模型先被換掉，走動的雞就全粉紅 */
function actPrep(k) {
  const base = M[k] && M[k].scene; if (!base || base.userData.actPrep) return; base.userData.actPrep = 1;
  const E = ACT_MAT[k];
  base.traverse(o => { if (!o.isMesh || !o.material) return; const mt = o.material, nm = mt.name || '';
    if (E && E[nm] !== undefined) { if (E[nm] === 'tex') mt.name = 'Body_Mat'; else { mt.name = 'Solid'; mt.color = C(E[nm][0], E[nm][1], E[nm][2]); mt.map = null; } }
    else if (/Sweat/i.test(nm)) { mt.name = 'Solid'; mt.color = C(.62, .84, .98); mt.map = null; } });   /* 實驗一號的汗滴：淡藍純色 */
  lambertize(base, k, T[k]);
}
function actSpawn(r) {
  const k = r[0]; if (!M[k] || !M[k].scene) return null;
  const base = M[k].scene;
  if ((TEXS[k] || []).length && !T[k]) return null;   /* [S76] 貼圖還沒載好就先不生（下一輪再試），不然會永久定成沒貼圖的粉紅 */
  actPrep(k);
  const mb = modelBox(k), bb = mb.b, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, by = bb.min.y;
  const root = SkeletonUtils.clone(base), g = new THREE.Group(); root.position.set(-cx, -by, -cz); g.add(root);
  root.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
  g.visible = false; scene.add(g);
  const o = { k, g, gh: mb.s.y || 1, tx: 0, ty: 0, tz: 0, tr: 0, mv: 0, seen: 0, init: false, mixer: null, acts: {}, cur: '' };
  /* [S77z17] 會跑來跑去的角色（實驗一號、小雞、公雞…任何新增的款式）自動有碰撞框：圓形跟著角色走，Ping 不會穿過去；角色被收掉時一起移除 */
  o.fp = Math.max(mb.s.x, mb.s.z) * .5; o.col = { x: 0, z: 0, r: 0, act: 1 }; colliders.push(o.col);
  const clips = (M[k].animations || []).filter(a => a.duration > .05);
  if (k === 'exp1' && clips.length) {   /* [S77z16] 實驗一號：照動畫名稱分好（走／開心走／待機／開心待機／笑／歡呼），依熱鬧度切換，和 Unity Exp1Wander 同規則 */
    o.mixer = new THREE.AnimationMixer(root); o.exp = true; try { o.g.userData.__exp = true; } catch (e) {} o.hat = 20 + Math.random() * 24; o.happy = false; o.once = 0; o.cheerT = 0; o.tier = -1; o.gigT = 0;
    const nm = { Walk: 'walk', Walk_Happy: 'walkH', Idle: 'idle', Idle_Happy: 'idleH', Giggle: 'giggle', Happy: 'cheer', Curious: 'curious', Surprise: 'surprise', Panic: 'panic', Relief: 'relief', Fall: 'fallB', Fall_L: 'fallL', Fall_R: 'fallR', GetUp: 'upB', GetUp_L: 'upL', GetUp_R: 'upR' };
    clips.forEach(a => { const n = nm[String(a.name).replace(/^.*Exp1_/, '')]; if (n && !o.acts[n]) { const ac = o.mixer.clipAction(a); if (/giggle|cheer|curious|surprise|panic|relief/.test(n)) { ac.setLoop(THREE.LoopOnce, 1); ac.clampWhenFinished = false; } else if (/^(fall|up)[LRB]$/.test(n)) { ac.setLoop(THREE.LoopOnce, 1); ac.clampWhenFinished = true; } o.acts[n] = ac; } });
    if (!o.acts.idle) o.acts.idle = o.mixer.clipAction(clips[0]); o.acts.idle.play(); o.cur = 'idle';
  } else
  if ((k === 'chick' || k === 'rooster') && clips.length) {   /* [S433] 雞.blend 匯出的多段動畫 */
    chickRig(o, root, clips);
  } else
  if (clips.length) { o.mixer = new THREE.AnimationMixer(root); clips.forEach(a => { const n = /walk|run/i.test(a.name) ? 'walk' : /idle/i.test(a.name) ? 'idle' : ''; if (n && !o.acts[n]) o.acts[n] = o.mixer.clipAction(a); }); if (!o.acts.idle) o.acts.idle = o.mixer.clipAction(clips[0]); o.acts.idle.play(); o.cur = 'idle'; }
  return o;
}
async function actPoll() {
  if (ACT.busy || document.hidden || PAUSED || !due('ac', 200 * Math.min(PK, 1.5) / PK)) return; ACT.busy = true;   /* [S192] 人多時伺服器會叫手機放慢（PK 最高 3）；小雞、蘑菇的位置最多放慢到 0.3 秒，不然補間會斷斷續續 */
  try {
    let j = null; try { j = await api('/actors'); } catch (e) {} const now = performance.now();   /* [S89] 伺服器連不上時也要放備援的實驗一號 */
    const age = j && j.n && j.ut ? Math.max(0, Math.min(1200, j.n - j.ut)) : 0, tS = now - age; ACT.tS = tS;
    if (j && j.a) { const gap = now - (ACT.rx || now); ACT.rx = now; if (gap > 0 && gap < 1500) { const want = Math.min(1000, Math.max(450, gap + 250)); ACT.dl += want > ACT.dl ? Math.min(12, want - ACT.dl) : -Math.min(3, ACT.dl - want); } }   /* [S392] 網路慢就多緩衝一點，順了再慢慢縮回 */   /* [S187] 資料在伺服器放了多久＝age；快照時間扣掉它，才是 Unity 真正的時間，不受網路抖動影響 */
    const rowsU = ((j && j.a) || []); if (rowsU.some(r => r[0] === 'exp1')) ACT.expU = now; if (rowsU.length) ACT.uAny = now;   /* [S108] Unity 有在回報＝Unity 在跑 */
    const rows = rowsU.slice(); const nU = rowsU.filter(r => r[0] === 'exp1').length;
    if (!ACT.expU || now - ACT.expU > 3500) expLocal(rows, now);
    else if (nU < 7) { const tmp = []; expLocal(tmp, now); tmp.filter(t => !rowsU.some(r => r[0] === 'exp1' && Math.hypot(r[2] - t[2], r[4] - t[4]) < 8)).slice(0, 10 - nU).forEach(t => rows.push(t)); }   /* [S97] Unity 只回報 1～3 隻時，網頁補到 6 隻（補的避開 Unity 那幾隻 8 公尺內），兩邊都看得到好幾隻 */   /* [S90] Unity 沒帶實驗一號（沒開 Unity）時，網頁自己放 4 隻小範圍閒晃，不再整個消失 */
    if (rowsU.some(r => r[0] === 'chick' || r[0] === 'rooster')) { ACT.chkU = now; chkDrop(true); }   /* [S351] 小雞備援 */
    else if (!ACT.chkU || now - ACT.chkU > 3500) { chkDrop(false); chkLocal(rows, now); }
    rows.forEach(r => { if (r[0] === 'mush') { mushRow(r, now); return; } if (r[0] === 'mouse') { const mn = NPCS.find(x => x.kind === 'mouse'); if (mn) { mn.tx = r[2]; mn.tz = r[4]; mn.mvU = r[7] ? 1 : 0; mn.home = Math.PI - r[5] * Math.PI / 180; mn.sync = now; } return; }   /* [S72] 老鼠奶奶在 Unity 會隨機走動（MouseWander），網頁照 Unity 即時位置走，不再站在固定點 */
      const id = r[0] + ':' + r[1]; let o = ACT.map.get(id); if (!o) { o = actSpawn(r); if (!o) return; ACT.map.set(id, o); }
      o.seen = now; const p = U(r[2], r[3], r[4]), trN = Math.PI - r[5] * Math.PI / 180; const sn = o.sn || (o.sn = []), ls = sn[sn.length - 1];
      if (!ls || Math.abs(p.x - ls.x) + Math.abs(p.z - ls.z) > 1e-3 || Math.abs(trN - ls.r) > 1e-3) { if (ls && Math.hypot(p.x - ls.x, p.z - ls.z) > 25) sn.length = 0; else if (ls && ls.h > ls.t && ls.h < tS) sn.push({ t: ls.h, x: ls.x, y: ls.y, z: ls.z, r: ls.r }); const le = sn[sn.length - 1]; sn.push({ t: le && tS <= le.t ? le.t + 1 : tS, x: p.x, y: p.y, z: p.z, r: trN }); while (sn.length > 8) sn.shift(); } else ls.h = tS;   /* [S185] 收到的位置存成快照；重複的（伺服器還沒更新）不存，不然補間會出現停頓 */
      o.pt = now; o.tx = p.x; o.ty = p.y; o.tz = p.z; o.tr = trN; o.mvU = r[7]; if (o.exp) { o.eid = String(r[1]); o.local = o.eid[0] === 'w'; o.uf = r.length > 8 ? (r[8] | 0) : 0; } if (o.chk) o.hs = r.length > 8 ? (r[8] | 0) : 0; o.vx = 0; o.vz = 0; if (o.mv === undefined) o.mv = r[7]; o.g.scale.setScalar(r[6] / o.gh); });
    ACT.map.forEach((o, id) => { if (now - o.seen > 6000) { scene.remove(o.g); ACT.map.delete(id); expFallDrop(o); const ci = colliders.indexOf(o.col); if (ci >= 0) colliders.splice(ci, 1); } });   /* Unity 關了／角色消失：6 秒後收掉 */
  } catch (e) {}
  ACT.busy = false;
}
/* [S90] 網頁自己的實驗一號（備援）：4 隻各自繞著「家」走走停停，欄位格式同 Unity /actors：[款式, id, x, y, z, 朝向度, 身高, 走路中] */
const EXPL = { list: null, t: 0 };
/* [S89] 實驗一號固定出生點（x, z；Unity 座標）：小鎮中心附近的空地，和 Unity Exp1Wander.WebHomes 同一組（本體＋5 隻＝6 隻）。原本放在離出生點 70～85 公尺外，被「太遠就隱藏」剔除，所以網頁永遠看不到 */
const EXP_HOMES = [[22, 0], [-11, 19.1], [-21.8, -2.9], [-5.7, -21.2], [18.3, -23.8], [-18.7, 45.8], [48.6, 39.6], [-33.4, 37], [-48, -40.3], [46, 0]];   /* [S178] 6→10 個（和 Unity Exp1Wander.WebHomes 同一組同順序） */
/* [S89b] 實驗一號依小鎮熱鬧度「行為」跟著變（不只換動畫）：
   0 靜悄悄＝膽小：慢慢走、小範圍、玩家走近就躲開
   1 慢慢熱鬧＝好奇：正常速度、停下來轉頭看玩家
   2 熱鬧起來＝開心：走快、範圍變大、走路時一蹦一蹦
   3 好熱鬧＝派對：全部往小鎮中心集合、圍著轉、一直蹦跳（歡呼動作由 expMood 負責）
   Unity Exp1Wander 同規則（速度／躲避／集合點） */
function expTier() { const g = ACT.gd, loud = g ? +g.loud || 0 : 0, lv = g ? +g.lv || 0 : 0; return lv >= 2 ? 3 : loud >= 32 ? 2 : loud >= 18 ? 1 : 0; }
const EXP_SPD = [1.0, 1.5, 2.1, 2.6], EXP_PARTY = [22, 0];
function expSlot(e, i) { const a = i * 2.399 + 1, r = 1.2 + (i % 3) * 1.1; return [e.hx + Math.cos(a) * r, e.hz + Math.sin(a) * r]; }   /* 派對時沒進圈的：在自己家附近 1.2～3.4 公尺 */
/* [S440] 好熱鬧時的圍圈跳舞（和 Unity Exp1Wander 同規則）：離花店最近的 4 隻繞開建築走過去圍成一圈，到齊後繞圈 5 秒、停下面向中間一起歡呼 5 秒 */
const RING = { c: null, r: 2.4, list: [], born: 0, t0: 0, retry: 0, plan: 0, key: '' };
function ringOpen(x, z) {
  for (const c of colliders) if (!c.act && Math.hypot(c.x - x, c.z - z) < c.r + .55) return false;
  for (const bx of boxes) if (x > bx.x0 - .55 && x < bx.x1 + .55 && z > bx.z0 - .55 && z < bx.z1 + .55) return false;
  return !waterBlocked(x, z);
}
function ringCenter(base, around) {   /* around＝圍著角落的花跳：中間有花沒關係，只要圈上走得通 */
  for (let d = 0; d <= 14; d += 1.5) for (let k = 0; k < (d ? 12 : 1); k++) {
    const x = base[0] + Math.cos(k / 12 * 6.283) * d, z = base[1] + Math.sin(k / 12 * 6.283) * d;
    let ok = around ? !waterBlocked(x, z) : ringOpen(x, z);
    for (let i = 0; i < 16 && ok; i++) { const a = i / 16 * 6.283; ok = ringOpen(x + Math.cos(a) * RING.r, z + Math.sin(a) * RING.r) && ringOpen(x + Math.cos(a) * (RING.r + .7), z + Math.sin(a) * (RING.r + .7)); }
    if (ok) return [x, z];
  }
  return null;
}
function ringPath(x0, z0, x1, z1) {   /* A* 繞路（格子 0.8 公尺），再把可以直走的段落拉直 */
  const S = .8, K = (i, j) => (i + 512) * 1024 + j + 512, ni = Math.round((x1 - x0) / S), nj = Math.round((z1 - z0) / S);
  const open = [[0, 0, Math.hypot(ni, nj)]], g = new Map([[K(0, 0), 0]]), from = new Map(), done = new Set(), seen = new Map();
  const free = (i, j) => { const k = K(i, j); let v = seen.get(k); if (v === undefined) { v = ringOpen(x0 + i * S, z0 + j * S); seen.set(k, v); } return v; };
  const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .4); for (let q = 1; q <= n; q++) if (!ringOpen(a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n)) return false; return true; };
  for (let n = 0; n < 9000 && open.length; n++) {
    let b = 0; for (let q = 1; q < open.length; q++) if (open[q][2] < open[b][2]) b = q;
    const [i, j] = open.splice(b, 1)[0], k = K(i, j); if (done.has(k)) continue; done.add(k);
    if (Math.abs(i - ni) <= 1 && Math.abs(j - nj) <= 1) {
      const pts = [[x1, z1]]; let p = [i, j]; while (p && (p[0] || p[1])) { pts.unshift([x0 + p[0] * S, z0 + p[1] * S]); p = from.get(K(p[0], p[1])); }
      const out = []; let at = [x0, z0], q = 0; while (q < pts.length) { let far = q; for (let m = Math.min(pts.length - 1, q + 12); m > q; m--) if (clear(at, pts[m])) { far = m; break; } at = pts[far]; out.push(at); q = far + 1; } return out;
    }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const a = i + di, c = j + dj; if ((!di && !dj) || Math.abs(a) > 500 || Math.abs(c) > 500 || !free(a, c) || (di && dj && (!free(a, j) || !free(i, c)))) continue;
      const k2 = K(a, c), cost = g.get(k) + (di && dj ? 1.414 : 1); if (g.has(k2) && g.get(k2) <= cost) continue; g.set(k2, cost); from.set(k2, [i, j]); open.push([a, c, cost + Math.hypot(ni - a, nj - c) * 1.2]);
    }
  }
  return null;
}
function ringStart(now) {
  if (now < RING.retry) return; RING.retry = now + 10000;
  const nk = NOOK.ring; RING.n = nk ? [1, 2, 4][nk.lv - 1] : 4; RING.r = RING.n === 4 ? 2.4 : 1.8; const c = RING.c = nk ? ringCenter([nk.x, nk.z], 1) : ringCenter(EXP_PARTY); if (!c) return;
  const ang = e => Math.atan2(e.z - c[1], e.x - c[0]);
  RING.list = EXPL.list.slice().sort((a, b) => Math.hypot(a.x - c[0], a.z - c[1]) - Math.hypot(b.x - c[0], b.z - c[1])).slice(0, RING.n).sort((a, b) => ang(a) - ang(b));   /* 依方位分站位，路線不交叉 */
  EXPL.list.forEach(e => { e.noRing = false; });
  const a0 = ang(RING.list[0]); RING.list.forEach((e, i) => { e.ra = a0 + i * 2 * Math.PI / RING.n; e.path = null; e.there = false; });
  RING.born = now; RING.t0 = 0; RING.retry = 0;
}
function ringSwap(e) {   /* 走不到的換下一隻最近的補位 */
  e.noRing = true; const c = RING.c, i = RING.list.indexOf(e), d = o => Math.hypot(o.x - c[0], o.z - c[1]);
  const n = EXPL.list.filter(o => !o.noRing && !RING.list.includes(o)).sort((a, b) => d(a) - d(b))[0];
  if (!n) { RING.list.splice(i, 1); return; }
  n.ra = e.ra; n.path = null; n.there = false; RING.list[i] = n;
}
function ringStep(e, dt, now) {
  const c = RING.c; if (!RING.t0) { const n = RING.list.filter(o => o.there).length; if (n === RING.list.length || (now - RING.born > 45000 && n >= Math.min(3, RING.list.length))) RING.t0 = now; }
  const t = RING.t0 ? (now - RING.t0) / 1000 : 0, a = e.ra + (RING.n === 4 ? Math.floor(t / 10) * 5 + Math.min(t % 10, 5) : 0) * .25;
  const sx = c[0] + Math.cos(a) * RING.r, sz = c[1] + Math.sin(a) * RING.r;
  let tx = sx, tz = sz, spd = .9;
  if (!e.there) {
    if (Math.hypot(sx - e.x, sz - e.z) < .35) e.there = true;
    else {
      if (!e.path) { if (RING.plan === now) { e.mv = 0; return; } RING.plan = now; e.path = ringPath(e.x, e.z, sx, sz); e.pi = 0; if (!e.path) { ringSwap(e); e.mv = 0; return; } }
      while (e.pi < e.path.length - 1 && Math.hypot(e.path[e.pi][0] - e.x, e.path[e.pi][1] - e.z) < .3) e.pi++;
      [tx, tz] = e.path[e.pi]; spd = 1.8;
      if (e.pi === e.path.length - 1 && Math.hypot(tx - e.x, tz - e.z) < .3) e.path = null;
    }
  }
  const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz), st = Math.min(d, spd * dt);
  if (st > .02) { e.x += dx / d * st; e.z += dz / d * st; e.ry = Math.atan2(dx, dz) * 180 / Math.PI; e.mv = 1; }
  else { e.mv = 0; e.ry = Math.atan2(c[0] - e.x, c[1] - e.z) * 180 / Math.PI; }
}
function expLocal(rows, now) {
  if (!M.exp1 || !M.exp1.scene) return;
  if (!EXPL.list) EXPL.list = EXP_HOMES.map((h, i) => ({ id: 'w' + i, hx: h[0], hz: h[1], x: h[0], z: h[1], tx: h[0], tz: h[1], ry: Math.random() * 360, wait: i * 1.3, mv: 0 }));
  const dt = EXPL.t ? Math.min(1, (now - EXPL.t) / 1000) : .4; EXPL.t = now;
  const tier = expTier(); EXPL.tier = tier;
  let px = 1e9, pz = 1e9; if (me && me.obj) { px = me.obj.position.x; pz = -me.obj.position.z; }   /* Three→Unity z 取負 */
  { const want = NOOK.ring ? 'n' + NOOK.ring.id + '_' + NOOK.ring.lv : tier === 3 ? 'party' : '';   /* [S440] 好熱鬧圍花店；[S442] 有 3 種聲音的角落就改圍那裡 */
    if (want !== RING.key) { RING.key = want; RING.list = []; RING.retry = 0; RING.c = null; }
    if (want && !RING.list.length) ringStart(now); }
  EXPL.list.forEach((e, idx) => {
    if (RING.list.includes(e)) { e.tier = tier; e.pm = 'ring'; ringStep(e, dt, now); rows.push(['exp1', e.id, e.x, 0, e.z, e.ry, 1.6, e.mv]); return; }
    if (e.holdT > performance.now()) { e.mv = 0; rows.push(['exp1', e.id, e.x, 0, e.z, e.ry, 1.6, 0]); return; }   /* [S443] 驚喜／慌張中站住 */
    const pm = tier === 3 ? 'sc' : '';   /* 好熱鬧：4 隻圍圈跳舞、其餘散落各處各自跳 */
    const dp = Math.hypot(px - e.x, pz - e.z);
    if (e.tier !== tier || e.pm !== pm) { e.tier = tier; e.pm = pm; if (tier === 3) { const sl = expSlot(e, idx); e.tx = sl[0]; e.tz = sl[1]; e.wait = Math.random() * 1.5; } else if (e.tier !== undefined) { e.wait = 0; e.tx = e.hx; e.tz = e.hz; } }   /* 級別改變：派對立刻集合，退場回家 */
    if (dp > 7) e.holdT = 0;
    if (tier === 0 && dp < 5 && e.holdT) { const dx = e.x - px, dz = e.z - pz, d = Math.max(.1, Math.hypot(dx, dz)); e.tx = e.x + dx / d * 6; e.tz = e.z + dz / d * 6; e.wait = 0; }   /* 膽小：躲開玩家 */
    if (e.wait > 0) { e.wait -= dt; e.mv = 0; if (tier === 1 && dp < 7) e.ry = Math.atan2(px - e.x, pz - e.z) * 180 / Math.PI; }   /* 好奇：停下來看玩家 */
    else { const dx = e.tx - e.x, dz = e.tz - e.z, d = Math.hypot(dx, dz);
      if (d < .4) { e.wait = (tier === 3 ? .5 : 2) + Math.random() * (tier >= 2 ? 3 : 5); e.mv = 0;
        const a = Math.random() * 6.283;
        if (tier === 3) { { const r = 1 + Math.random() * 2.2; e.tx = e.hx + Math.cos(a) * r; e.tz = e.hz + Math.sin(a) * r; e.wait = 1.5 + Math.random() * 2; } }   /* [S185] 派對：圈上面朝花店原地跳／四散時在自己家附近換位置跳 */
        else { const r = (tier === 0 ? 1.5 : 2) + Math.random() * (tier === 2 ? 11 : tier === 1 ? 8 : 4); e.tx = e.hx + Math.cos(a) * r; e.tz = e.hz + Math.sin(a) * r; } }
      else { const st = Math.min(d, EXP_SPD[tier] * .75 * dt * 1.5), nx = e.x + dx / d * st, nz = e.z + dz / d * st;
        if (!blipOpen(nx, nz, .5) && blipOpen(e.x, e.z, .5)) { for (let k = 0; k < 8; k++) { const a2 = Math.random() * 6.283, r2 = 2 + Math.random() * 4, ux = e.x + Math.cos(a2) * r2, uz = e.z + Math.sin(a2) * r2; if (blipSegOpen(e.x, e.z, ux, uz, .5)) { e.tx = ux; e.tz = uz; break; } } e.mv = 0; e.wait = .4; }   /* [S310] 前面有樹／建築／石頭／水：停一下、換一個走得到的目標，不穿過去 */
        else { e.x = nx; e.z = nz; e.ry = Math.atan2(dx, dz) * 180 / Math.PI; e.mv = 1; } } }
    rows.push(['exp1', e.id, e.x, 0, e.z, e.ry, 1.6, e.mv]);
  });
}
/* [S351] 網頁自己的公雞＋小雞（備援）：Unity 沒開／沒回報時，牠們在原本的雞窩附近散步（座標＝Unity ChickenFamily），Unity 一回報就讓位。欄位同 /actors 第 1～9 欄 */
const CHKL = { list: null, t: 0, home: [35.4, -29.8] };
function chkDrop(local) { ACT.map.forEach((o, id) => { if ((o.k !== 'chick' && o.k !== 'rooster') || (id.indexOf(':w') > 0) !== local) return; scene.remove(o.g); ACT.map.delete(id); const ci = colliders.indexOf(o.col); if (ci >= 0) colliders.splice(ci, 1); }); }
function chkLocal(rows, now) {
  const hx = CHKL.home[0], hz = CHKL.home[1];
  if (!CHKL.list) CHKL.list = [[0, 0], [-.25, .9], [.25, 1.45], [-.25, 2], [.25, 2.55]].map((p, i) => ({ k: i ? 'chick' : 'rooster', id: 'w' + i, x: hx + p[0], z: hz + p[1], tx: hx, tz: hz, ry: 180, wait: 1.5, mv: 0 }));
  const dt = CHKL.t ? Math.min(.6, (now - CHKL.t) / 1000) : .2; CHKL.t = now;
  CHKL.list.forEach((e, i) => {
    e.mv = 0;
    if (!i) {   /* 公雞：在雞窩 4.5 公尺內走走停停，前面有東西就換方向 */
      const dx = e.tx - e.x, dz = e.tz - e.z, d = Math.hypot(dx, dz);
      if (e.wait > 0) e.wait -= dt;
      else if (d < .3) { const a = Math.random() * 6.283, r = 1.5 + Math.random() * 3; e.tx = hx + Math.cos(a) * r; e.tz = hz + Math.sin(a) * r; e.wait = 2 + Math.random() * 3; }
      else { const st = Math.min(d, .8 * dt), nx = e.x + dx / d * st, nz = e.z + dz / d * st;
        if (!blipOpen(nx, nz, .5) && blipOpen(e.x, e.z, .5)) { e.tx = hx; e.tz = hz; e.wait = .6; } else { e.x = nx; e.z = nz; e.ry = Math.atan2(dx, dz) * 180 / Math.PI; e.mv = 1; } }
    } else {   /* 小雞：排隊跟著前一隻 */
      const p = CHKL.list[i - 1], dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
      if (d > 1) { const st = Math.min(d - 1, Math.min(2.2, d * 1.4) * dt); e.x += dx / d * st; e.z += dz / d * st; e.ry = Math.atan2(dx, dz) * 180 / Math.PI; e.mv = st > .02 ? 1 : 0; }
    }
    rows.push([e.k, e.id, e.x, groundY(e.x, e.z), e.z, e.ry, i ? .44 : 1.45, e.mv, 0]);
  });
}
setInterval(actPoll, 200);   /* [S202] 以前 0.4 秒才取一次位置、卻只落後 0.3 秒＝一半的畫面沒有下一筆可補間，小雞走走停停像一格一格；改 0.2 秒取一次、落後 0.45 秒（伺服器叫手機放慢時也還有緩衝） */
/* [S77z16] 實驗一號跟著小鎮熱鬧度變心情（和 Unity Exp1Wander.TownReact 同規則）：
   <18 靜悄悄＝原本；18–31 慢慢熱鬧；32–44 熱鬧起來＝每隻到自己門檻（20～44）就變開心（開心走路／待機）並笑一下；≥45(lv2) 好熱鬧＝全部開心、各自錯開後歡呼，之後每 25～50 秒偶爾再歡呼；熱鬧度歸零回到原樣 */
function exGroup(o) { let n = 0; ACT.map.forEach(p => { if (p !== o && p.exp && p.g.position.distanceToSquared(o.g.position) < 30) n++; }); return n >= 2; }
function expMood(o, dt) {
  const gd = ACT.gd, loud = gd ? +gd.loud || 0 : 0, lv = gd ? +gd.lv || 0 : 0, A = o.acts, now = performance.now();
  const nr = NOOK.ring, nd = nr ? Math.hypot(o.g.position.x - (RING.c ? RING.c[0] : nr.x), -o.g.position.z - (RING.c ? RING.c[1] : nr.z)) : 1e9;
  const inNook = !!(nr && nr.lv >= 3 && nd < 7), look = nr && nr.lv < 3 && !o.mv && nd < 3.4 ? nr.lv : 0;   /* [S443] 角落 1 種＝好奇看、2 種＝驚喜再咯咯笑、3 種＝圍圈歡呼 */
  const tier = inNook || lv >= 2 ? 3 : loud >= 32 ? 2 : loud >= 18 ? 1 : 0, wantH = look === 2 || tier >= 3 || (tier >= 1 && loud >= o.hat);
  const play = n => { const nx = A[n]; if (!nx) return false; const pv = A[o.cur]; nx.reset().play(); if (pv && pv !== nx) nx.crossFadeFrom(pv, .3, false); o.cur = n; return true; };
  if (o.fall) { o.poke = 0; o.mixer.update(dt); return; }   /* [S445] 跌倒／爬起中：不插別的動作 */
  if (o.poke) { o.poke = 0; if (now > o.once && play('giggle')) { o.once = now + 1800; o.gigT = now + 4000; } }   /* [S195] 被戳：笑一下 */
  if (wantH !== o.happy) { o.happy = wantH; if (wantH && !look && now > o.once && now > o.gigT && play('giggle')) { o.once = now + 1800; o.gigT = now + 4000; } }
  if (tier !== o.tier) { if (tier === 3 && o.tier >= 0) o.cheerT = now + 300 + Math.random() * 2200; o.tier = tier; }
  if (tier === 3 && exGroup(o)) {   /* [S440] 圍圈中：一停下來就一起歡呼，不各自亂跳 */
    o.cheerT = 0; if (o.mv) { o.stopT = 0; o.cheered = 0; } else if (!o.stopT) o.stopT = now; else if (!o.cheered && now - o.stopT > 500 && now > o.once) { if (play('cheer')) o.once = now + 3800; o.cheered = 1; } }
  else if (tier === 3) { if (o.cheerT && now > o.cheerT && now > o.once) { if (play('cheer')) { o.once = now + 2200; } o.cheerT = now + 25000 + Math.random() * 25000; } else if (!o.cheerT) o.cheerT = now + 8000 + Math.random() * 17000; } else o.cheerT = 0;
  /* [S443] 膽小反應（同 Unity Exp1Wander）：不開心時玩家靠近＝驚喜、很近＝慌張、走遠＝鬆一口氣；停下來偶爾好奇 */
  if (!o.happy && !look && !inNook && !(TK.on && TK.id === 'exp1' && TK.g === o.g) && now > o.once && me && me.obj) {
    const pd = o.g.position.distanceTo(me.obj.position), fk = tier === 0 ? 1 : tier === 1 ? .65 : .35, cd = now > (o.reactT || 0);
    const a = cd && pd < 1.8 * fk ? 'panic' : cd && pd < 4 * fk ? 'surprise' : o.scared && pd > 7 ? 'relief' : o.wasMv && !o.mv && Math.random() < .3 ? 'curious' : '';
    if (a && play(a)) {
      o.once = now + 3800; if (a === 'panic' || a === 'surprise') { o.reactT = now + 8000; o.scared = 1; } else if (a === 'relief') o.scared = 0;
      const le = EXPL.list && EXPL.list.find(q => Math.hypot(q.x - o.g.position.x, q.z + o.g.position.z) < 1.5); if (le) le.holdT = now + 3800;   /* 做動作時站住 */
    }
  }
  o.wasMv = o.mv;
  if (!look) o.look = 0; else if (now > o.once && (!o.look || now > o.lookT)) { if (play(look === 1 ? 'curious' : o.look ? 'giggle' : 'surprise')) { o.look = 1; o.once = now + 3800; o.lookT = now + 6000; } }
  if (now > o.once) { const want = (o.mv ? (o.happy ? 'walkH' : 'walk') : (o.happy ? 'idleH' : 'idle')), w2 = A[want] ? want : (o.mv && A.walk ? 'walk' : 'idle'); if (w2 !== o.cur) play(w2); }
  { const d2 = o.g.position.distanceToSquared(cam.position);   /* [S89c] 遠處降頻：<20m 每幀、20～45m 每 3 幀一次、更遠不更新（6 隻同時出現手機會掉幀） */
    if (d2 < 400) { o.mixer.update(dt); o.acc = 0; } else if (d2 < 2025) { o.acc = (o.acc || 0) + dt; if ((o.lf = (o.lf || 0) + 1) % 3 === 0) { o.mixer.update(o.acc); o.acc = 0; } } }
}
/* [S310] 實驗一號不穿過其他模型：每幀把牠推出樹／石頭／建築／路燈／居民／種下的花的碰撞範圍（Unity 回報的位置若穿進去，畫面上也會貼著邊緣滑過去）；別的角色（act）不算，免得互相推擠 */
function exOut(g, rad) {
  const r = rad || .5; let nx = g.position.x, nz = -g.position.z; const x0 = nx, z0 = nz;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) { if (c.act || !(c.r > 0)) continue; const dx = nx - c.x, dz = nz - c.z, rr = c.r + r, d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); nx = c.x + dx / d * rr; nz = c.z + dz / d * rr; } }
    for (const bx of boxes) {
      const cx = Math.max(bx.x0, Math.min(bx.x1, nx)), cz = Math.max(bx.z0, Math.min(bx.z1, nz)), dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz;
      if (d2 > 1e-8) { if (d2 < r * r) { const d = Math.sqrt(d2); nx = cx + dx / d * r; nz = cz + dz / d * r; } }
      else { const l = nx - bx.x0, rt = bx.x1 - nx, bo = nz - bx.z0, to = bx.z1 - nz, m = Math.min(l, rt, bo, to); if (m === l) nx = bx.x0 - r; else if (m === rt) nx = bx.x1 + r; else if (m === bo) nz = bx.z0 - r; else nz = bx.z1 + r; }
    }
  }
  if (nx !== x0 || nz !== z0) { g.position.x = nx; g.position.z = -nz; }
}
/* [S445] 實驗一號跌倒／爬起（同 Unity Exp1Wander）：走路時偶爾絆倒（40～90 秒）、被自己的 Ping 撞到往反方向倒（有音效）、躺一下再爬起。Unity 有開時絆倒跟著 Unity（/actors 第 9 欄：1～3 倒左右後、4～6 爬起） */
const EXF = { x: null, z: null, vx: 0, vz: 0 }, EXF_SIDE = ['L', 'R', 'B'];
function expAnim(o, n, fade) { const nx = o.acts[n]; if (!nx) return false; const pv = o.acts[o.cur]; nx.reset().play(); if (pv && pv !== nx) nx.crossFadeFrom(pv, fade, false); o.cur = n; return true; }
function expSnd(n) { post({ tunein: 'snd', ev: 'exp1', n }); }
/* 倒下的方向要有空間：照模型實際倒地範圍量（身高 1.6 時，左右伸到 1.85、往後 1.3），不插進樹、房子、石頭、花、水、居民、玩家、別的角色 */
const EXF_REACH = { L: [[.75, .85], [1.15, .7]], R: [[.75, .85], [1.15, .7]], B: [[.45, .85]] };
function expDir(o, s) { const th = o.g.rotation.y, fx = Math.sin(th), fz = Math.cos(th), d = s === 'L' ? [fz, -fx] : s === 'R' ? [-fz, fx] : [-fx, -fz]; return [d[0], -d[1]]; }   /* 回傳 Unity 座標的方向 */
function expFallRoom(o, s) {
  const k = o.gh * o.g.scale.y / 1.6, ox = o.g.position.x, oz = -o.g.position.z, [dx, dz] = expDir(o, s);
  for (const [d, r] of EXF_REACH[s]) {
    const x = ox + dx * d * k, z = oz + dz * d * k, R = r * k, near = (px, pz, pr) => Math.hypot(px - x, pz - z) < R + pr;
    for (const c of colliders) if (c !== o.col && c !== o.fcol && c.r > 0 && near(c.x, c.z, c.r)) return false;
    for (const b of boxes) if (x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R) return false;
    if (waterBlocked(x, z)) return false;
    if (me && near(me.x, me.z, .5)) return false;
    for (const id in others) { const p = others[id]; if (p && p.obj && p.obj.visible && near(p.obj.position.x, -p.obj.position.z, .5)) return false; }
    for (const n of NPCS) if (n.obj && n.obj.visible && near(n.obj.position.x, -n.obj.position.z, n.r * .7)) return false;
    if (BLIP && BLIP.obj.visible && near(BLIP.obj.position.x, -BLIP.obj.position.z, .6)) return false;
    try { if (SPOT && SPOT.list) for (const q of SPOT.list) if (spotSolid(q) && near(q.x, q.z, SPOT_R)) return false; } catch (e) {}
  }
  return true;
}
function expFallDrop(o) { const i = o.fcol ? colliders.indexOf(o.fcol) : -1; if (i >= 0) colliders.splice(i, 1); o.fcol = null; }
function expFall(o, s, bump, fromU) {
  const pick = [s, ...EXF_SIDE.filter(q => q !== s)].find(q => expFallRoom(o, q));
  if (!pick || !expAnim(o, 'fall' + pick, .1)) return false;   /* 四面都擠＝不倒 */
  o.fall = { s: pick, up: 0, at: performance.now(), wait: (1.8 + Math.random() * 2) * 1000, bump, u: fromU }; o.hopT = 0; o.poke = 0; o.mv = 0; o.vx = 0; o.vz = 0;
  if (o.ry0 !== undefined && o.g.children[0]) o.g.children[0].position.y = o.ry0;
  expFallDrop(o); const k = o.gh * o.g.scale.y / 1.6, [dx, dz] = expDir(o, pick), d = (pick === 'B' ? .55 : .9) * k;
  o.fcol = { x: o.g.position.x + dx * d, z: -o.g.position.z + dz * d, r: .7 * k, act: 1 }; colliders.push(o.fcol);   /* 倒著的身體也擋得住 Ping／其他角色 */
  if (bump) expSnd('bump');
  return true;
}
function expRise(o) { const f = o.fall; if (!expAnim(o, 'up' + f.s, .05)) { o.fall = null; expFallDrop(o); return; } f.up = 1; f.at = performance.now(); if (f.bump) expSnd('getup'); }
function expFallStep(o, dt) {
  const now = performance.now(), talk = TK.on && TK.id === 'exp1' && TK.g === o.g;
  if (!o.local && o.uf !== o.ufPrev) { o.ufPrev = o.uf; const f = o.fall;   /* Unity 的跌倒狀態改變時照著做；手機自己撞倒的進行中就不打斷 */
    if (!f || f.u) {
      if (o.uf >= 1 && o.uf <= 3) expFall(o, EXF_SIDE[o.uf - 1], false, true);
      else if (f && !f.up) expRise(o);
    } }
  const f = o.fall;
  if (f) {
    if (!f.up) { const a = o.acts['fall' + f.s]; if (a) a.timeScale = a.time < 1.15 ? 2.4 : 1.35; }   /* 倒下前的晃動加快：約 0.8 秒落地（跟 Unity 一樣） */
    const fa = o.acts['fall' + f.s]; if (!f.up && !f.u && now - f.at > f.wait && (!fa || fa.time >= fa.getClip().duration * .95 || now - f.at > f.wait * 3)) expRise(o);   /* 倒完才爬起（手機很慢時也不會倒一半就起來） */
    else if (f.up && (o.acts['up' + f.s].time >= o.acts['up' + f.s].getClip().duration * .95 || now - f.at > o.acts['up' + f.s].getClip().duration * 2000)) {   /* 動畫播完才結束（手機很慢時最多等 2 倍時間） */ o.fall = null; expFallDrop(o); o.once = 0; o.reactT = now + 5000; o.scared = 0; o.cu = 1; o.bumpAt = now + 6000; }   /* 爬起後先不要馬上又嚇一跳／又被撞倒 */
    if (o.fall && o.local) { const le = EXPL.list && EXPL.list.find(q => q.id === o.eid); if (le) le.holdT = now + 500; }   /* 網頁自己的那隻：躺著不走 */
    return;
  }
  if (talk) return;
  if (me && me.obj && now > (o.bumpAt || 0)) {   /* 撞到：夠近（剛好碰到身體）而且 Ping 正朝他走 */
    const dx = me.obj.position.x - o.g.position.x, dz = me.obj.position.z - o.g.position.z, d = Math.hypot(dx, dz);
    if (d > .05 && d < o.gh * o.g.scale.x * .55 + .92 && -(EXF.vx * dx + EXF.vz * dz) / d > .6) {
      const ux = dx / d, uz = dz / d, fx = Math.sin(o.g.rotation.y), fz = Math.cos(o.g.rotation.y), side = -ux * fz + uz * fx;
      o.bumpAt = now + 9000; if (!expFall(o, side > .5 ? 'L' : side < -.5 ? 'R' : ux * fx + uz * fz > 0 ? 'B' : Math.random() < .5 ? 'L' : 'R', true, false) && now > (o.once || 0) && expAnim(o, 'surprise', .2)) o.once = now + 3800;   /* 沒空間倒：只嚇一跳 */
      return;
    }
  }
  if (o.local && o.mv && !(EXPL.list && RING.list.some(q => q.id === o.eid))) {   /* 走路時偶爾自己絆倒（圍圈中不會） */
    if (!(o.fallT > 0)) o.fallT = 40 + Math.random() * 50;
    o.fallT -= dt; if (o.fallT <= 0 && now > (o.once || 0)) expFall(o, EXF_SIDE[Math.random() * 3 | 0], false, false);
  }
}
function actFrame(dt) {
  const t = 1 - Math.exp(-dt * 12);
  { const p = me && me.obj ? me.obj.position : null; if (p && EXF.x !== null && dt > 0) { const vx = (p.x - EXF.x) / dt, vz = (p.z - EXF.z) / dt, ok = Math.hypot(vx, vz) < 20; EXF.vx = ok ? vx : 0; EXF.vz = ok ? vz : 0; } else EXF.vx = EXF.vz = 0; EXF.x = p ? p.x : null; EXF.z = p ? p.z : null; }
  try { const mn = NPCS.find(x => x.kind === 'mouse'); if (mn && mn.obj) { const live = mn.sync && performance.now() - mn.sync < 5000; mn.mvNow = !!(live && mn.mvU && !(TK.on && TK.id === mn.id)); if (live && !(TK.on && TK.id === mn.id)) { const k2 = 1 - Math.exp(-dt * 6), dx = mn.tx - mn.x, dz = mn.tz - mn.z; if (dx * dx + dz * dz > 400) { mn.x = mn.tx; mn.z = mn.tz; } else { mn.x += dx * k2; mn.z += dz * k2; } mn.obj.position.copy(U(mn.x, 0, mn.z)); if (mn.col) { mn.col.x = mn.x; mn.col.z = mn.z; } } } } catch (e) {}
  ACT.map.forEach(o => { const g = o.g; if (o.exp && (o.fall || (TK.on && TK.id === 'exp1' && TK.g === g))) o.sx = o.sz = 0; if (o.sx || o.sz) { g.position.x -= o.sx; g.position.z -= o.sz; } const exA = o.vx || o.vz ? Math.min(.55, (performance.now() - (o.pt || 0)) / 1000) : 0;
    if (o.exp && o.init && TK.on && TK.id === 'exp1' && TK.g === g && me) { o.mv = 0; o.vx = 0; o.vz = 0; o.tx = g.position.x; o.tz = g.position.z; o.tr = Math.PI - Math.atan2(me.x - g.position.x, me.z + g.position.z); }   /* [S135] 跟實驗一號對話：停下腳步、轉身面向玩家（Unity 回報的位置／朝向在對話中不採用） */
    if (!o.init) { g.position.set(o.tx, o.ty, o.tz); g.rotation.y = o.tr; o.init = true; g.visible = true; }
    else { const frz = o.exp && ((TK.on && TK.id === 'exp1' && TK.g === g && me) || o.fall), px0 = g.position.x, pz0 = g.position.z; if (o.fall) { o.mv = 0; o.spd = 0; }
      let tx = o.tx, ty = o.ty, tz = o.tz, tr = o.tr; const sn = o.sn;
      if (frz) { o.cu = 1; tx = px0; tz = pz0; if (o.fall) tr = g.rotation.y; }
      else if (sn && sn.length) { const rt = performance.now() - ACT.dl; let k = sn.length - 1;
        if (rt >= sn[k].t) { const L = sn[k], P = sn[k - 1]; tx = L.x; ty = L.y; tz = L.z; tr = L.r; if (P && L.t > P.t && o.mvU && rt - L.t < 600) { const kv = 1000 / (L.t - P.t), ex = Math.min(.25, (rt - L.t) / 1000); if (Math.hypot(L.x - P.x, L.z - P.z) * kv < 14) { tx += (L.x - P.x) * kv * ex; tz += (L.z - P.z) * kv * ex; } } }
        else if (rt <= sn[0].t) { tx = sn[0].x; ty = sn[0].y; tz = sn[0].z; tr = sn[0].r; }
        else { while (k > 0 && sn[k - 1].t > rt) k--; const A = sn[k - 1], B = sn[k], u = (rt - A.t) / Math.max(1, B.t - A.t); let dr0 = B.r - A.r; dr0 = Math.atan2(Math.sin(dr0), Math.cos(dr0)); tx = A.x + (B.x - A.x) * u; ty = A.y + (B.y - A.y) * u; tz = A.z + (B.z - A.z) * u; tr = A.r + dr0 * u; } }   /* [S185] 小雞／公雞／實驗一號：落後 0.43 秒，在最近兩筆 Unity 位置之間線性補間（取代 S178 的「往前推算」：推算在對方轉彎／停下時會彈回）；沒新資料時最多再往前 0.25 秒 */
      const dx = tx - px0, dz = tz - pz0, dd = Math.hypot(dx, dz);
      if (dd > 30) { g.position.x = tx; g.position.z = tz; o.cu = 0; } else if (dd > 1e-4) { const st = Math.min(dd, dd * (1 - Math.exp(-dt * 28)), (o.cu ? 5 : 16) * dt); g.position.x += dx / dd * st; g.position.z += dz / dd * st; if (o.cu && dd < .3) o.cu = 0; }
      g.position.y += (ty - g.position.y) * t; let d = tr - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * t;
      { const sp = Math.hypot(g.position.x - px0, g.position.z - pz0) / Math.max(dt, .001); o.spd = (o.spd || 0) + (sp - (o.spd || 0)) * Math.min(1, dt * 6); if (!frz) o.mv = o.spd > .5 ? 1 : o.spd < .2 ? 0 : o.mv; } }   /* [S185] 走／停的動畫依「實際畫面上有沒有在動」切換，不再用 Unity 的旗標（它比畫面早 0.4 秒，會變成還沒動就先踏步） */
    if (o.hopT) { const a = (performance.now() - o.hopT) / 1000, rt = g.children[0]; if (rt) { if (o.ry0 === undefined) o.ry0 = rt.position.y; if (a < 1) rt.position.y = o.ry0 + Math.abs(Math.sin(a * Math.PI * (o.hopBig ? 3 : 2))) * (o.hopBig ? .65 : .45) * (1 - a) / Math.max(.2, g.scale.x); else { rt.position.y = o.ry0; o.hopT = 0; } } }   /* [S195] 被戳／被走過：蹦一下（只動模型本體，不影響 Unity 同步來的位置） */
    if (o.exp && o.init && !(TK.on && TK.id === 'exp1' && TK.g === g)) { try { exOut(g); } catch (e) {} }   /* [S310] 實驗一號不穿模 */
    if (o.col) { o.col.x = g.position.x; o.col.z = -g.position.z; o.col.r = o.init ? Math.max(.45, Math.min(1.4, o.fp * g.scale.x * 1.0)) : 0; }   /* [S77z17] 碰撞圓跟著角色（Three→Unity z 取負） */
    if (o.exp) { expFallStep(o, dt); expMood(o, dt); const tr = ACT.gd ? expTier() : 0; if (tr >= 2 && !o.fall && !(o.cur === 'giggle' || o.cur === 'cheer')) { const f = tr === 3 ? 7 : 5, am = tr === 3 ? .16 : .08; if (o.mv || tr === 3) g.position.y = o.ty + Math.abs(Math.sin(performance.now() / 1000 * f + (o.hat || 0))) * am; } }   /* [S77z16] 實驗一號依熱鬧度換心情／動作 */
    else
    if (o.chk && o.mixer) { const pn = performance.now(), hp = !(pn < (o.hsAt || 0)) && ((o.hs | 0) === 1 || pn < (o.hsUntil || 0));   /* [S433] 動作和 Unity 同步：開心＝跳、沒精神、走、站 */
      chickAnim(o, hp, dt, pn, g.position.distanceToSquared(cam.position) < 6400); }
    else
    if (o.mixer) { const want = o.mv && o.acts.walk ? 'walk' : 'idle'; if (want !== o.cur && o.acts[want]) { const nx = o.acts[want], pv = o.acts[o.cur]; nx.reset().play(); if (pv) nx.crossFadeFrom(pv, .3, false); o.cur = want; }
      if (g.position.distanceToSquared(cam.position) < 6400) o.mixer.update(dt); } });
  try { chickUnstack(dt); } catch (e) {}
}
/* [S407] 小雞／公雞不互相穿模：照畫面上的實際身寬推開（小雞寬≈身高），只改顯示位置，不改 Unity／備援的原始位置。公雞不動，小雞讓開；順便推出花、樹、房子 */
const CHKP = [], CHKQ = { position: { x: 0, z: 0 } };
function chickPairs() {
  for (let i = 0; i < CHKP.length; i++) for (let j = i + 1; j < CHKP.length; j++) {
    const a = CHKP[i], b = CHKP[j]; let dx = b.x - a.x, dz = b.z - a.z; const min = a.r + b.r + .06, d2 = dx * dx + dz * dz; if (d2 >= min * min) continue;
    let d = Math.sqrt(d2); if (d < 1e-3) { dx = Math.cos(i * 2.4 + j); dz = Math.sin(i * 2.4 + j); d = 0; } else { dx /= d; dz /= d; }
    if (a.big === 2 && b.big === 2) continue; const over = min - d, wa = a.big === b.big ? .5 : a.big > b.big ? 0 : 1; a.x -= dx * over * wa; a.z -= dz * over * wa; b.x += dx * over * (1 - wa); b.z += dz * over * (1 - wa);
  }
}
function chickUnstack(dt) {
  CHKP.length = 0; const keep = Math.exp(-dt * 2.5);   /* 沿用上一幀的推開量（慢慢歸零）：左右順序固定，不會一閃一跳 */
  const add = (o, x, z) => { const big = o.k === 'rooster' ? 1 : 0; CHKP.push({ o, big, rx: x, rz: z, x: x + (o.sx || 0) * keep, z: z + (o.sz || 0) * keep, r: Math.max(.04, o.gh * o.g.scale.x * (big ? .39 : o.exp ? .55 : .52)) }); };
  const fix = (x, z, r) => CHKP.push({ o: null, big: 2, rx: x, rz: z, x, z, r });   /* [S425] 站著不讓的：玩家、居民、Blip */
  ACT.map.forEach(o => { if (!o.init) return; if (o.exp && (o.fall || (TK.on && TK.id === 'exp1' && TK.g === o.g))) { fix(o.g.position.x, o.g.position.z, .8); if (o.fcol) fix(o.fcol.x, -o.fcol.z, .8); return; } if (o.k === 'chick' || o.k === 'rooster' || o.exp) add(o, o.g.position.x, o.g.position.z); });
  for (const o of CHKX.list) add(o, o.x, -o.z);
  if (!CHKP.length) return;
  if (me && me.obj) fix(me.obj.position.x, me.obj.position.z, .8);
  for (const k in others) { const p = others[k].obj; if (p && p.visible) fix(p.position.x, p.position.z, .8); }
  for (const n of NPCS) if (n.obj && n.obj.visible) fix(n.obj.position.x, n.obj.position.z, n.r * .7);
  if (BLIP && BLIP.obj.visible) fix(BLIP.obj.position.x, BLIP.obj.position.z, .8);
  for (let k = 0; k < 3; k++) chickPairs();
  for (const q of CHKP) { if (q.big) continue; if (q.o.exp) continue; CHKQ.position.x = q.x; CHKQ.position.z = q.z; exOut(CHKQ, q.r); if (Math.hypot(CHKQ.position.x - q.x, CHKQ.position.z - q.z) < .6) { q.x = CHKQ.position.x; q.z = CHKQ.position.z; } }
  for (let k = 0; k < 3; k++) chickPairs();
  for (const q of CHKP) {
    const o = q.o; if (!o) continue; let sx = q.x - q.rx, sz = q.z - q.rz; const m = Math.hypot(sx, sz); if (m > 1.2) { sx *= 1.2 / m; sz *= 1.2 / m; }
    o.sx = sx; o.sz = sz; o.g.position.x = q.rx + sx; o.g.position.z = q.rz + sz; if (o.col) { o.col.x = o.g.position.x; o.col.z = -o.g.position.z; }
  }
}
/* ---- Blip（粉紅貝雷帽兔子）：位置/朝向/說話由 Unity 經 server /state 的 blip 欄位同步 ---- */
let BLIP_FAST = false;
let BLIP = null; window.__blip = () => BLIP; window.__pm = () => me; window.__appear = d => pingAppear(me.obj, d || 0);   // 除錯：重播出現動作
function applyBlip(b, tr) {
  if (!M.blip) return;
  if (!b) { if (BLIP) { BLIP.nullT = BLIP.nullT || performance.now(); if (performance.now() - BLIP.nullT > 5000) BLIP.obj.visible = false; } return; }   /* [S11] 偶爾一兩次沒收到不立刻藏起來，連續 5 秒沒訊號才藏 */
  if (!BLIP) { const g = actor('blip'); g.traverse(m => { if (m.isMesh && /^Body00[45]$/.test(m.name) && m.material) { m.material = new THREE.MeshBasicMaterial({ color: '#FBF4F4' });   /* 眼睛的白瞳：原本被改成灰粉色看起來像黑洞 */ } }); g.add(shadowDisc(.8)); scene.add(g); BLIP = { obj: g, x: 0, z: 0, yaw: 0, init: false, say: '' }; }
  const [wx, wz] = mapToWorld(b.x, b.y), nowT = performance.now();
  BLIP.nullT = 0; BLIP.obj.visible = true;
  { /* [S439] 先記「新資料到之前，手上最新的點多舊了」決定要晚多久播；再把伺服器給的整段路徑接上 */
    const Q = BLIP.q, L = Q && Q[Q.length - 1], age = L ? nowT - L.t : 0; if (age > 0 && age < 2000) { const H = BLIP.ages || (BLIP.ages = []); H.push(age); if (H.length > 32) H.shift(); BLIP.peak = H.slice().sort((m, n) => n - m)[Math.min(1, H.length - 1)]; }   /* 取近 32 次裡第二大：單次頓一下不算，反覆發生才拉長 */
    if (b.t) { const o = nowT - +b.t; BLIP.off = BLIP.off === undefined || o < BLIP.off || o - BLIP.off > 3000 ? o : BLIP.off + (o - BLIP.off) * .02; }
    if (Array.isArray(tr) && tr.length) { for (const s of tr) { const [sx, sz] = mapToWorld(s[1], s[2]); blipPut(BLIP, sx, sz, +s[3] || 0, +s[0], nowT, String(s[5] || '')); } }
    else blipPut(BLIP, wx, wz, +b.yaw || 0, +b.t || 0, nowT, String(b.emo || '')); }
  if (!BLIP.init) { BLIP.x = wx; BLIP.z = wz; BLIP.yaw = BLIP.tyaw = +b.yaw || 0; BLIP.tx = wx; BLIP.tz = wz; BLIP.init = true; }
  BLIP.srv = String(b.say || ''); blipBub();   // [P103] Unity 有說話就用 Unity 的；沒有就用靠近時的本地線索台詞
}
/* [S423] Blip 走路三件事：①位置排隊後「晚一點點」照時間播（更新節奏不齊也不會一頓一頓）②腳步倍速跟著實際移動速度 ③走／停看畫面上有沒有真的在動 */
function blipPut(b, x, z, yaw, st, now, emo) {
  const Q = b.q || (b.q = []), last = Q[Q.length - 1];
  if (st && last && st <= last.st) return;                            // 已經收過的點
  let t = st ? st + b.off : now;
  if (last) { t = Math.max(t, last.t + 1); if (t - last.t > 2000 || Math.hypot(x - last.x, z - last.z) > 8) Q.length = 0; }
  Q.push({ t, x, z, yaw, st, emo: emo || '' }); if (Q.length > 40) Q.shift();
}
function blipPlay(b, now, dt) {
  const Q = b.q; if (!Q || !Q.length) return;
  const want = Math.min(1500, Math.max(450, (b.peak || 450) + 80)); b.lag = b.lag === undefined ? 600 : b.lag + Math.max(-120 * dt, Math.min(300 * dt, want - b.lag));   // [S439] 依實際網路快慢晚 0.45～1.5 秒播，慢慢調整不跳
  const rt = now - b.lag;
  let i = Q.length - 1; while (i > 0 && Q[i].t > rt) i--;
  const p = Q[i], n = Q[i + 1], k = n ? Math.max(0, Math.min(1, (rt - p.t) / (n.t - p.t))) : 0, q = n || p;
  b.emo = p.emo;   /* [S424] 表情跟位置一起排隊，時間才對得上 */
  b.tx = p.x + (q.x - p.x) * k; b.tz = p.z + (q.z - p.z) * k;
  b.tyaw = p.yaw + Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)) * k;
}
function blipAnim(b, dt, now) {                                               /* 倍速同 Unity 的 BlipAnimDriver：速度 ÷ 1.8，限 0.7～3 倍 */
  const u = b.obj.userData; if (!u.mixer) return;
  let v = b.px === undefined ? 0 : Math.hypot(b.x - b.px, b.z - b.pz) / Math.max(dt, .001); if (v > 20) v = 0;
  const turn = b.pyaw === undefined ? 0 : Math.abs(Math.atan2(Math.sin(b.yaw - b.pyaw), Math.cos(b.yaw - b.pyaw))) / Math.max(dt, .001);
  b.px = b.x; b.pz = b.z; b.pyaw = b.yaw;
  b.sv = (b.sv || 0) + (v - (b.sv || 0)) * Math.min(1, dt * 8);
  b.going = b.going ? b.sv > .12 : b.sv > .3; if (turn > .7) b.turnT = now;
  const em = b.emo ? 'e_' + b.emo.toLowerCase() : '';
  /* [S424] 同 Unity：走路優先 → Unity 傳來的表情 → 說話時 Idle_Normal → 待機 */
  setAnim(b.obj, b.going || now - (b.turnT || -1e9) < 300 ? 'walk' : u.acts[em] ? em : b.srv && u.acts.e_idle_normal ? 'e_idle_normal' : 'idle');
  const a = u.acts.walk; if (a) a.timeScale += ((b.going ? Math.min(b.tsMax || 3, Math.max(.7, b.sv / 1.8)) : 1) - a.timeScale) * Math.min(1, dt * 4);
  u.mixer.update(dt);
}
function blipBub() {
  if (!BLIP) return; const say = RIT.on ? '' : BLIP.srv || BLIP.loc || '';
  if (say !== BLIP.say) {   // 說話泡泡：奶油底（Unity WorldTags Blip bubble），高 2.5 m
    BLIP.say = say; const u = BLIP.obj.userData;
    if (u.bub) { BLIP.obj.remove(u.bub); u.bub.material.map.dispose(); u.bub.material.dispose(); u.bub = null; }
    if (say && !EMBED) { const ls = bubLines(say, CFG.bubbleChars, CFG.bubbleLines); const t = nameTag(ls.join('\n'), '#FFF6BE', true); t.position.set(0, CFG.blipBubbleY, 0); BLIP.obj.add(t); u.bub = t; }
  }
}

const STEPS = { px: null, pz: null, acc: 0, o: {} };
function stepSfx(now) {
  if (!me) return;
  if (STEPS.px === null) { STEPS.px = me.x; STEPS.pz = me.z; }
  const dm = Math.hypot(me.x - STEPS.px, me.z - STEPS.pz); STEPS.px = me.x; STEPS.pz = me.z;
  if (me.moving && dm > 0 && dm < 2) { STEPS.acc += dm; if (STEPS.acc >= 1.5) { STEPS.acc = 0; post({ tunein: 'step', v: 1 }); } } else if (!me.moving) STEPS.acc = Math.min(STEPS.acc, 1);
  for (const k in others) {
    const o = others[k]; if (o.tx == null) continue; const q = STEPS.o[k] || (STEPS.o[k] = { x: o.x, z: o.z, acc: 0 });
    const mv = Math.hypot(o.x - q.x, o.z - q.z); q.x = o.x; q.z = o.z; if (mv > 2) continue;
    if (mv > .004) { q.acc += mv; if (q.acc >= 1.5) { q.acc = 0; const d = Math.hypot(o.x - me.x, o.z - me.z), g = Math.max(0, 1 - d / 16) * .5; if (g > .03) post({ tunein: 'step', v: g }); } }
  }
}
function blipAside(x, z, cur) {   /* [S387] 交換聲音／收集聲音時，Blip 站到旁邊（回傳要去的位置；不用讓就回 null） */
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
  const nw = performance.now(); blipPlay(BLIP, nw, dt);
  if (BLIP.cx === undefined) { BLIP.cx = BLIP.x; BLIP.cz = BLIP.z; BLIP.ox = BLIP.oz = 0; }   /* [S439] cx/cz＝照 Unity 走的位置；推出模型另外算成偏移 */
  const as = blipAside(BLIP.tx, BLIP.tz, { x: BLIP.cx, z: BLIP.cz }); let walkY = null;
  if (as || BLIP.back) {   /* [S387] 用走的過去／走回來，不瞬間跳位置 */
    const gx = as ? as[0] : BLIP.tx, gz = as ? as[1] : BLIP.tz, ex = gx - BLIP.cx, ez = gz - BLIP.cz, ed = Math.hypot(ex, ez), st = Math.min(ed, dt * 5);
    if (ed > .05) { BLIP.cx += ex / ed * st; BLIP.cz += ez / ed * st; }
    BLIP.back = !!as || ed > .6; if (ed > .4) walkY = Math.atan2(ex, ez);
  } else { const a = Math.min(1, dt * 10); BLIP.cx += (BLIP.tx - BLIP.cx) * a; BLIP.cz += (BLIP.tz - BLIP.cz) * a; }
  let d = (walkY === null ? BLIP.tyaw : walkY) - BLIP.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); BLIP.yaw += d * Math.min(1, dt * 8);
  { /* [S439] 原本直接把位置推出模型：穿過中心時會一下子彈到另一邊（跳幀）。改成偏移量慢慢移（每秒最多 6 公尺） */
    const p = { x: BLIP.cx, z: BLIP.cz }; try { blipPush(p); } catch (e) {}
    const wx = p.x - BLIP.cx - BLIP.ox, wz = p.z - BLIP.cz - BLIP.oz, wl = Math.hypot(wx, wz), k = wl > 0 ? Math.min(1, dt * 6 / wl) : 0;
    BLIP.ox += wx * k; BLIP.oz += wz * k; BLIP.x = BLIP.cx + BLIP.ox; BLIP.z = BLIP.cz + BLIP.oz; }
  BLIP.obj.position.copy(U(BLIP.x, 0, BLIP.z)); BLIP.obj.rotation.y = Math.PI - BLIP.yaw;
  blipAnim(BLIP, dt, nw);   /* [S423] */
}
let RES = null;
const PERFQ = /[?&]perf=1/.test(location.search), FAKE_N = Math.min(150, +((location.search.match(/[?&]fake=(\d+)/) || [])[1]) || 0), FK = [];
function fakePlayers(nw) {   /* [S192] 壓力測試：網址加 ?fake=人數 → 在這支手機的小鎮裡多放 N 個隨機走動的假玩家（只在自己畫面，不送伺服器），看畫面會不會卡 */
  const HX = ['#FFB5C1', '#BFE8D2', '#FFD3A8', '#D6DBFF', '#FFE7A8', '#CFF1EE'];
  while (FK.length < FAKE_N) { const i = FK.length; FK.push({ pid: 'fk' + i, x: 40 + Math.random() * 240, y: 40 + Math.random() * 200, a: Math.random() * 6.283, t: nw }); }
  return FK.map((f, i) => { const dt = Math.min(2, (nw - f.t) / 1000); f.t = nw; f.a += (Math.random() - .5) * 1.2; f.x = Math.max(20, Math.min(300, f.x + Math.cos(f.a) * 3 * dt)); f.y = Math.max(20, Math.min(270, f.y + Math.sin(f.a) * 3 * dt)); return { pid: f.pid, name: 'F' + i, col: 'flower', hex: HX[i % HX.length], x: f.x, y: f.y, at: nw - 20000 }; });
}
const PERF = { js: 0, r: 0, el: null };
function perfShow() {
  if (!PERFQ) return; if (!PERF.el) { const e = document.createElement('pre'); e.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99;margin:0;padding:6px 8px;border-radius:8px;background:rgba(0,0,0,.7);color:#9FFFB5;font:11px/1.35 monospace;pointer-events:none;white-space:pre'; document.body.appendChild(e); PERF.el = e; }
  const i = renderer.info, n = Object.keys(others).length; PERF.el.textContent = 'fps ' + (QG.fps || '-') + '  畫質lv ' + QG.lv + '  鎖幀 ' + (LOCK.on ? 1 : 0) + '\nJS ' + PERF.js.toFixed(1) + 'ms  繪製 ' + PERF.r.toFixed(1) + 'ms\ncalls ' + i.render.calls + '  tris ' + (i.render.triangles / 1000).toFixed(0) + 'k\ngeo ' + i.memory.geometries + '  tex ' + i.memory.textures + '\n玩家 ' + n + (FAKE_N ? '(假 ' + FAKE_N + ')' : '') + '  角色 ' + ACT.map.size + '  特效 ' + EVT.list.length + '  PK ' + PK + '\n場景物件 ' + scene.children.length + '  跑了 ' + Math.round(performance.now() / 60000) + ' 分' + (performance.memory ? '  堆 ' + Math.round(performance.memory.usedJSHeapSize / 1048576) + 'MB' : '');   /* [S193] 加場景物件數與時間：看「玩越久越卡」時哪個數字越長越多 */
}
if (PERFQ) setInterval(() => { try { perfShow(); } catch (e) {} }, 500);
/* [S330] 聲音累積：之前回合／之前幾天種下的花留在原地（最多 20 朵，兩個 InstancedMesh，不投影，不發熱） */
const ECHO = { key: '', stem: null, head: null };
function echoSync(list) {
  if (!Array.isArray(list)) return; const L = list.slice(-20), key = L.map(h => h.t).join(','); if (key === ECHO.key) return; ECHO.key = key;
  if (!ECHO.stem) {   /* [S425] 改用和現在種花同一朵喇叭花（原本是球＋棍子） */
    const fp = flowerShared(.8);
    ECHO.stem = new THREE.InstancedMesh(fp.body, fp.bodyM, 20);
    ECHO.head = new THREE.InstancedMesh(fp.bell, mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }), 20);
    for (const m of [ECHO.stem, ECHO.head]) { m.frustumCulled = false; scene.add(m); }
  }
  const o = new THREE.Object3D(), col = new THREE.Color(), HUES = [0xF5C3D6, 0xC9C6F5, 0xFDE3A0];
  L.forEach((h, i) => {
    const y = groundY(h.x, h.y), p = U(h.x + ((i % 3) - 1) * .45, y, h.y + ((i % 2) - .5) * .5);
    o.position.set(p.x, y, p.z); o.rotation.set(0, i * 2.4, 0); o.updateMatrix(); ECHO.stem.setMatrixAt(i, o.matrix);
    o.position.y = y + .72; o.rotation.set(0, i * 2.4, .22); o.updateMatrix(); ECHO.head.setMatrixAt(i, o.matrix); ECHO.head.setColorAt(i, col.setHex(HUES[(h.rh || 0) % 3]));
  });
  for (const m of [ECHO.stem, ECHO.head]) { m.count = L.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}
/* [S437] 其他玩家的 Ping：收到的位置先排隊，晚一點點照時間等速走過去。原本約 0.9 秒收一次、收到就衝過去再停住，看起來像瞬移 */
function peerPush(o, x, z, lag) {
  const t = performance.now(), b = o.buf || (o.buf = []), L = b[b.length - 1]; o.lag = lag;
  if (!L) { b.push({ t, x, z }); o.rx = t; return; }
  const d = Math.hypot(x - L.x, z - L.z); if (d < .03) { o.rx = t; return; }   // 記下「最後一次還看到他在原地」的時間
  if (d > 20) { o.rx = t; o.buf = [{ t, x, z }]; o.x = x; o.z = z; return; }   // 重生／重置：直接換位置
  if (o.rx - L.t > 450) b.push({ t: o.rx, x: L.x, z: L.z });   // 真的站了一陣子才又動：停著的時間不算進走路裡（單純網路慢不算停）
  o.rx = t; b.push({ t, x, z }); while (b.length > 16) b.shift();
}
function peerAt(o, t) {
  const b = o.buf; if (!b || !b.length) return null;
  while (b.length > 2 && b[1].t <= t) b.shift();
  const A = b[0], B = b[1]; if (!B || t <= A.t) return A;
  const k = Math.min(1, (t - A.t) / Math.max(1, B.t - A.t));
  return { x: A.x + (B.x - A.x) * k, z: A.z + (B.z - A.z) * k };
}
function peersFast(list) {
  const t = performance.now();
  for (const q of list) { const o = others[q[0]]; if (!o || o.tx == null) continue; const w = mapToWorld(q[1], q[2]); o.fastT = t; o.mv = q[3] | 0; o.tx = w[0]; o.tz = w[1]; peerPush(o, w[0], w[1], 500 * PK); }
}
function applyState(j) {
  try { echoSync(j && j.old); } catch (e) {}
  if (!j || !me) return; if (FAKE_N) { j = Object.assign({}, j); j.players = (j.players || []).concat(fakePlayers(Date.now() + (SRVOFF || 0))); } if (j.pk) PK = Math.max(1, Math.min(3, +j.pk || 1));
  if (j.round !== undefined) { const rk = j.epoch + ':' + j.round; if (applyState._mk !== undefined && applyState._mk !== rk) mushReset(); applyState._mk = rk; }
  try { SPOT.off = new Set(j.spotOff || []); } catch (e) {}
  try { if (j.garden) ACT.gd = j.garden; } catch (e) {}   /* [S77z16] 熱鬧度給實驗一號用 */
  try { if (Array.isArray(j.unlock)) { if (!j.unlock.length && UNL.size && j.round !== applyState._r) UNL.clear(); j.unlock.forEach(k => UNL.add(k)); applyState._r = j.round; } } catch (e) {}
  try { spotAdopt(j.spots); } catch (e) {}
  /* [S77z12] 自動單人／多人：多人時別人收走的聲音點，我這邊也消失（過幾秒在別處重生）；單人（multi＝0）完全不受影響 */
  try { if (Array.isArray(j.spotFx)) { const mx = j.spotFx.reduce((m, f) => Math.max(m, f.n || 0), 0); if (applyState._fx == null) applyState._fx = mx; else { j.spotFx.forEach(f => { if ((f.n || 0) > applyState._fx && f.multi && f.pid && f.pid !== PID) { try { spotTakenByOther(f.id); } catch (e) {} } }); applyState._fx = Math.max(applyState._fx, mx); } } } catch (e) {}
  if (j.now) SRVOFF = j.now - Date.now();
  if (j.residents) RES = j.residents;
  try { if (!BLIP_FAST) applyBlip(j.blip); } catch (e) { console.warn('blip', e); }   /* [S11] 快速通道 /blip 能用就只聽它，兩條線交錯送舊位置會讓 Blip 來回跳 */
  (j.players || []).forEach(p => {
    if (p.pid === PID) { if (meAppeared && !p.at && Date.now() - (window.__reAskT || 0) > 3000) { window.__reAskT = Date.now(); api('/appear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid: PID }) }); }   /* [P92] 伺服器重置後我重新加入（出現時間歸零）→ 再要一次出現時間，Unity 的 Ping 才會顯示（原本只要一次，之後 Unity 永遠把我藏著） */ if (M.ping) { const k = (p.hex || '') + '|' + (p.col || ''); if (me.ck !== k) { me.ck = k; tintPing(me.obj, pingColor(p.hex, p.col)); } } setTag(me.obj, p.name, undefined, false, true); if (!spawned) { const [wx, wz] = mapToWorld(p.x, p.y); me.x = wx; me.z = wz; pushOutSpawn(true); spawned = true; camPos.set(0, 0, 0); holdView(false); try { updateGrass(me.x, me.z, true); } catch (e) {} if (readySent || !PID) {} if (PID && !meAppeared) me.obj.scale.setScalar(.001); ownTryAppear(); } return; }
    const [wx, wz] = mapToWorld(p.x, p.y); let o = others[p.pid];
    if (!o) {
      o = others[p.pid] = { obj: makePing(p.col, p.name || '', p.hex), x: wx, z: wz }; scene.add(o.obj);
      if (p.at === undefined) { if (firstStateDone) pingAppear(o.obj, 0); }   // 舊版伺服器（沒有出現時間）：照舊
      else if (!p.at) { o.wait = true; o.obj.visible = false; }               // 這位玩家的手機還沒準備好：先不顯示
      else otherAppear(o, p.at);
    } else if (o.wait && p.at) { o.wait = false; o.obj.visible = true; otherAppear(o, p.at); }
    setTag(o.obj, p.name); o.dt = p.dt ? 1 : 0; o.hex = p.hex || ''; o.nm = p.name || ''; o.seen = performance.now(); if (!o.fastT || o.seen - o.fastT > 2000) { o.mv = p.mv | 0; o.tx = wx; o.tz = wz; peerPush(o, wx, wz, 1100 * PK); }   /* [S437] 快速通道有資料時不吃這邊較舊的位置 */
  });
  const live = new Set((j.players || []).filter(p => p.pid !== PID).map(p => p.pid)); Object.keys(others).forEach(k => { if (!live.has(k)) { disposePing(others[k].obj); scene.remove(others[k].obj); delete others[k]; } });
  // 種下的聲音花
  const PLS = (j.plants || []).filter(p => p.pub !== 0 || p.pid === PID);   /* [P86] 別人設成私人的花，這支手機看不到、聽不到 */
  const ids = new Set(PLS.map(p => p.id));
  plantEvents(PLS);
  if (!window.__plSeeded && !window.__plSeedT) window.__plSeedT = setTimeout(() => { window.__plSeeded = true; }, 1500);
  Object.keys(plantObjs).forEach(k => { if (!ids.has(+k)) { plantFree(plantObjs[k]); scene.remove(plantObjs[k].obj); { const ci = colliders.indexOf(plantObjs[k].col); if (ci >= 0) colliders.splice(ci, 1); } delete plantObjs[k]; } });
  PLS.forEach(p => {
    if (plantObjs[p.id]) { plantObjs[p.id].p = p; return; } const [wx, wz] = mapToWorld(p.x, p.y), g = new THREE.Group(), sz = (PSZ[p.wt] || 1) * 1.6;
    // 聲音花（和 Unity SoundGarden.Build 同一個造型）：細莖＋兩片葉＋中心＋6 片花瓣＋腳下淡光環
    let pc = new THREE.Color(PCOL[p.pt] || '#FFB5C1'); const qq = Math.max(0, Math.min(1, p.q == null ? 1 : p.q)); let pcol = new THREE.Color('#FFFFFF').lerp(pc, .45 + .55 * qq);
    if (p.hex && /^#[0-9a-fA-F]{6}$/.test(p.hex)) { pc = new THREE.Color(p.hex); pcol = new THREE.Color(p.hex).lerp(new THREE.Color('#FFFFFF'), .25).lerp(pc, qq); }   /* [P95] 花朵用玩家馬卡龍色（和 Unity 一致） */
    /* [S3] 效能：同尺寸的花共用同一份幾何（莖＋葉＋花心合併成一個、花瓣合併成一個），材質依顏色共用；
       一朵花從 14 個物件（14 份幾何＋14 個材質）降到 4 個物件、0 份新幾何，種得再多也不增加記憶體、移除也不會洩漏。畫面和之前完全一樣 */
    const fp = flowerShared(sz), pk = pcol.getHexString();
    const bodyM = fp.bodyM, bellM = FLM['b' + pk] || (FLM['b' + pk] = mat(pcol, { vertexColors: true, side: THREE.DoubleSide })), ringM = FLM['r' + pk] || (FLM['r' + pk] = new THREE.MeshBasicMaterial({ color: pcol, transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
    g.add(new THREE.Mesh(fp.body, bodyM)); const hl = new THREE.Mesh(fp.ring, ringM); hl.position.y = .05; g.add(hl);
    /* [S71] 喇叭花冠（播放時一張一合）＋兩圈從花口散開的聲波（每朵各自的材質，才能各自淡出；移除時一起釋放） */
    const bellMesh = new THREE.Mesh(fp.bell, bellM); bellMesh.position.y = .9 * sz; bellMesh.rotation.z = .22; g.add(bellMesh);
    const wcol = pcol.clone().lerp(new THREE.Color('#FFFFFF'), .35), waves = [0, 1].map(() => { const wm = new THREE.Mesh(fp.wave, new THREE.MeshBasicMaterial({ color: wcol, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })); wm.position.set(.1 * sz, 1.42 * sz, 0); wm.visible = false; g.add(wm); return wm; });
    g.add(shadowDisc(.45 * sz)); g.position.copy(U(wx, 0, wz)); g.scale.setScalar(.01); scene.add(g); plantObjs[p.id] = { obj: g, born: performance.now(), p, bell: bellMesh, waves, sz };
    /* 小鎮多了東西一定要有碰撞框：種下的花是圓形碰撞（半徑和 Unity SoundGarden 的 0.3 一樣）；種在腳下時把 Ping 往後推出去，不穿模 */
    const plc = { x: wx, z: wz, r: .3 }; colliders.push(plc); plantObjs[p.id].col = plc;
    if (window.__plSeeded) { try { plantAnnounce(g, sz, p, pc); } catch (e) {} }   /* [P95] 新種的花：同色漣漪＋3 秒署名浮字（初次載入不演） */
    if (me) { const ddx = me.x - wx, ddz = me.z - wz, dd = Math.hypot(ddx, ddz), rr = plc.r + PR + .05; if (dd < rr) { if (dd > .05) { me.x = wx + ddx / dd * rr; me.z = wz + ddz / dd * rr; } else { me.x = wx - Math.sin(me.yaw) * rr; me.z = wz - Math.cos(me.yaw) * rr; } } }
  });
}

/* ═════════ [T18] 對話（Unity Detector 的 ModernDialogue／GrandmaLines）：鏡頭切到兩人側面，點一下換下一句 ═════════ */
const SNDN = { bird: '樹上的鳥鳴', chime: '花朵的共鳴聲', clock: '蘑菇的滴答聲', chick: '蛋殼裡的小雞聲', rain: '雨聲', drop: '小草的啵啵聲', frog: '水草的氣泡聲', cricket: '草叢的蟲鳴', fire: '地底的敲擊聲', owl: '大樹的低鳴', sea: '海浪', wind: '樹葉的沙沙聲', bell: '風的旋律' };
const SPK = { 老闆: '花店老闆', 奶奶: '老鼠奶奶', 青蛙: '釣魚的青蛙' };
/* ═════════ [S7] 居民對話：名字對照、備用台詞（NPC_FALL）、「每次只說一條線索」的規則（visitLines）═════════ */
const NPC_WHO = { flower: ['花店老闆', '老闆'], house: ['老鼠奶奶', '奶奶'], frog: ['釣魚的青蛙', '青蛙'] };
const NPC_FALL = { flower: '歡迎來玩！聽到喜歡的聲音，就把它種成花吧～', house: '嗯？你也聽到了嗎？草和泥土一直在小聲聊天呢。', frog: '噓——我正在釣魚呢。不過今天水面很安靜，正好可以好好聽聽聲音。' };
function talkLines(id) {   /* [P106/S7] 只用新台詞（sound_spots.json 的 _npc_hello），青蛙也能聊 */
  const w = NPC_WHO[id] || NPC_WHO.flower, H = SPOT.cfg && SPOT.cfg._npc_hello && SPOT.cfg._npc_hello[w[0]];
  return [w[1] + '：' + (H || NPC_FALL[id] || NPC_FALL.flower)];
}
function hintLines(id) {   /* [P98/S7] 這位居民的聲音線索：sound_spots.json 每點的 npc／clue */
  const w = NPC_WHO[id]; if (!w) return [];
  const L = (SPOT.cfg && SPOT.cfg.spots || []).filter(x => x.npc === w[0] && x.clue); if (!L.length) return [];
  return L.map(x => w[1] + '：' + x.clue);
}
/* [S48] 教學前：花店老闆用 3 小段話說世界觀（來自 她確認的方向：安靜的小鎮→聲音散落→收聲音種成花）；不走 splitLines，一段就是一頁 */
const OWNER_INTRO = [
  '老闆：歡迎來到聲音小鎮！以前這裡總是滴滴答答的，花一聽到聲音就會醒來。',
  '老闆：但現在太安靜了，花都低著頭，不肯開花。聲音沒有消失，只是散落在小鎮各處。',
  '老闆：用你的探測器就能找到它們。把聲音收集起來，再種成花，小鎮就會慢慢熱鬧起來。'
];
const TK = { on: false, id: '', lines: [], i: 0, cnt: {} };
const TALKED = {};   /* [S376] 這次聊過的居民 */
let CTX = { seeds: 0, pl: 0, tut: 0, ow: 0, gt: [] };   /* [S15] 手機頁回報的進度：居民依此說「下一步該做什麼」 */
addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'ctx') { CTX = { seeds: d.seeds | 0, pl: d.pl | 0, tut: d.tut | 0, ow: d.ow | 0, gt: Array.isArray(d.gt) ? d.gt : [] }; RX.sel = String(d.sel || ''); if (!RX.sel) RX.key = ''; } });
function cutTxt(text, mx) {   /* [S185] 對話分頁：只在「。！？」整句結束處換頁；一頁最多兩句（合計 ≤ 30 字）；單句超過 42 字才在逗號處分成幾頁（每頁 ≤ 24 字），太短的尾巴併回前一頁 */
  const GOAL = 30, HARD = 42, s = String(text || '').trim(); if (!s) return [''];
  const sen = s.split(/(?<=[。！？!?][」』）)]*)\s*/).map(x => x.trim()).filter(Boolean), out = []; let cur = '';
  sen.forEach(x => {
    if (x.length > HARD) { if (cur) { out.push(cur); cur = ''; } const parts = []; let c2 = ''; x.split(/(?<=[，、；：,;])/).forEach(y => { if (c2 && (c2 + y).length > 24) { parts.push(c2); c2 = y; } else c2 += y; }); if (c2) parts.push(c2); if (parts.length > 1 && parts[parts.length - 1].length < 6) { parts[parts.length - 2] += parts.pop(); } parts.forEach(q => out.push(q)); return; }
    if (cur && (cur + x).length > GOAL) { out.push(cur); cur = x; } else cur += x; });
  if (cur) out.push(cur);
  return out.map(x => x.replace(/[，、,；;：:]+$/, '')).filter(Boolean);
}
function splitLines(ls) { const o = []; ls.forEach(l => { const m = /^(.+?)：([\s\S]*)$/.exec(l); if (!m) { o.push(l); return; } cutTxt(m[2], 22).forEach(t => o.push(m[1] + '：' + t)); }); return o; }
function ctxLine(id) {   /* [S15] 玩家不知道下一步時，來問居民就一定有答案 */
  const nm = (NPC_WHO[id] || NPC_WHO.flower)[1], near = id === 'flower' ? '我旁邊' : id === 'house' ? '我家附近' : '水邊';
  if (CTX.seeds > 0) return nm + '：口袋裡有聲音了！打開地圖，找地方種花吧。';
  if (!CTX.pl) return nm + '：想找聲音嗎？打開下方的探測器，照著方向走吧！';
  return '';
}
/* [S7] 對話不一次全講完：第一次只打招呼＋賣關子；之後每找他一次才說一條線索，並引誘去找別的居民 */
/* [S55] 居民的方向線索：問居民不只聽閒聊，還會說「哪個方向、大約多遠有聲音」（挑離玩家最近、還沒收的聲音點）→ 有理由去找 NPC，單人也比較容易找到 */
/* [S157] 聲音大概在哪：方向（相對鏡頭）＋距離＋附近地標。居民說明、Blip 提示、偏離提醒共用；不再畫引導線，讓玩家自己走、自己找 */
function placeNear(x, z) {
  try {
    const L = LMK || {}, c = [];
    if (L.shop) c.push(['花店', L.shop[0], L.shop[2]]); if (L.mouse) c.push(['奶奶家', L.mouse[0], L.mouse[1]]); if (L.frog) c.push(['釣魚青蛙', L.frog[0], L.frog[1]]);
    let nm = '', bd = 1e9; c.forEach(p => { const d = Math.hypot(p[1] - x, p[2] - z); if (d < bd) { bd = d; nm = p[0]; } });
    let rd = 1e9; if (WATER.on) WATER.river.forEach(p => { const d = Math.hypot(p[0] - x, p[1] - z) - (p[2] || 0); if (d < rd) rd = d; });
    if (rd < 8 && rd <= bd) return '靠近河邊'; if (bd < 30) return '在' + nm + '附近'; return '';
  } catch (e) { return ''; }
}
function nearestSpot() { let best = null, bd = 1e9; SPOT.list.forEach(s => { if (s.got || s.lost || !s.g || !spotAct(s)) return; const d = Math.hypot(s.x - me.x, s.z - me.z); if (d < bd) { bd = d; best = s; } }); return best ? { s: best, d: bd } : null; }
const HT = { s: null, minD: 0, t0: 0, last: 0, px: 0, pz: 0, say: 0 };   /* 問過方向的那顆聲音：之後走偏了就提醒一次 */
function htSet(s) { HT.s = s; HT.minD = Math.hypot(s.x - me.x, s.z - me.z); HT.t0 = HT.last = performance.now(); HT.px = s.x; HT.pz = s.z; }
setInterval(() => { try {
  const s = HT.s; if (!s || !me || document.hidden || PAUSED || TK.on || TUT.on) return; const now = performance.now();
  if (s.got || s.lost || now - HT.t0 > 240000 || Math.hypot(s.x - HT.px, s.z - HT.pz) > 3) { HT.s = null; return; }   /* 收走、消失、換地方、太久都不追 */
  const d = Math.hypot(s.x - me.x, s.z - me.z); if (d < 14) { HT.s = null; return; }
  if (d < HT.minD) { HT.minD = d; return; }
  if (DET.on && d > HT.minD + 22 && d > 30 && now - HT.last > 25000) { HT.last = now; HT.minD = d; post({ tunein: 'hintSay', drift: 1, text: '偏了喔，聲音在' + spotWhere(s).replace(/約.*$/, '') }); }
} catch (e) {} }, 1000);
function dirLine(id) {
  try {
    const w = NPC_WHO[id]; if (!w || !SPOT.list.length || typeof me === 'undefined' || !me) return '';
    const n = nearestSpot(); if (!n) return '';
    if (!hintOK()) return w[1] + '：打開探測器，慢慢走、仔細聽。';
    htSet(n.s);
    if (n.d < 28) return w[1] + '：聲音就在附近！打開探測器，慢慢走、仔細聽。';
    const pl = placeNear(n.s.x, n.s.z);
    return w[1] + '：聲音在你的' + spotWhere(n.s) + '。' + (pl ? '那邊' + pl + '，' : '') + '往那個方向走，邊走邊聽就會發現。';
  } catch (e) { return ''; }
}
/* [S80a] 收集到（調清楚）的聲音，才能在小鎮裡跟 Blip、實驗一號聊：Blip 講小知識、實驗一號用「嗶嗶」反應；一次聊一個已收的聲音，下次換下一個 */
function palList() {
  const o = []; if (!CTX.gt || !CTX.gt.length || typeof me === 'undefined' || !me) return o;
  try { if (BLIP && BLIP.init && BLIP.obj.visible) o.push({ id: 'blip', name: 'Blip', pal: 1, x: BLIP.x, z: BLIP.z, obj: BLIP.obj }); } catch (e) {}
  try { let b = null, bd = 1e9; ACT.map.forEach(a => { if (!a.exp || !a.g.visible || a.fall) return; const x = a.g.position.x, z = -a.g.position.z, d = Math.hypot(x - me.x, z - me.z); if (d < bd) { bd = d; b = { id: 'exp1', name: 'EX1', pal: 1, x, z, obj: a.g }; } }); if (b) o.push(b); } catch (e) {}
  return o;
}
function palOf(id) { return palList().find(x => x.id === id) || null; }
function palLines(id) {
  const g = CTX.gt || [], k = TK.cnt[id] = (TK.cnt[id] || 0) + 1, s = g[(k - 1) % g.length]; if (!s) return [(id === 'blip' ? 'Blip' : 'EX1') + '：先去收一個聲音吧。'];
  const nm = s[0], bub = s[1], egg = s[2];
  if (id === 'blip') return ['Blip：你把「' + nm + '」調清楚了！'].concat(egg ? ['Blip：' + egg] : []).concat(k === 1 && g.length < 3 ? ['Blip：多收集幾個聲音，小鎮就會更熱鬧喔！'] : []);
  const EO = ['嗶！你剛剛收的「' + nm + '」，我也有聽到耶！', '欸，是「' + nm + '」！我好喜歡這個聲音。', '「' + nm + '」聽起來好舒服，可以再讓我聽一次嗎？'];   /* [S149] 實驗一號改日常口吻，不說「味道」 */
  return ['EX1：' + EO[(k - 1) % EO.length]].concat(bub ? ['EX1：' + bub] : []).concat(g.length >= 3 && k % 3 === 0 ? ['EX1：你收了好多聲音耶，好厲害！'] : []);
}
function visitLines(id) {
  const k = TK.cnt[id] = (TK.cnt[id] || 0) + 1, w = NPC_WHO[id] || NPC_WHO.flower, nm = w[1];
  const oth = Object.keys(NPC_WHO).filter(x => x !== id), ot = NPC_WHO[oth[k % oth.length]][0];
  const cp = npcChat(w[0]), cl = cp.length ? nm + '：' + cp[(k - 1) % cp.length][0] : '';   /* [S12] 閒聊＋天氣台詞 */
  const cx = ctxLine(id);
  const dl = !CTX.tut ? dirLine(id) : '';   /* 教學完成後才給方向 */
  if (k === 1) return cx ? [cx].concat(talkLines(id)) : talkLines(id).concat(dl ? [dl] : []).concat(cl ? [cl] : []);   /* [S15] 有下一步要提示時，提示放最前面 */
  if (cx) return [cx].concat(cl ? [cl] : []);
  if (dl && k % 2 === 0) return [dl].concat(cl ? [cl] : []);   /* 偶數次：給方向；奇數次：給個性線索 */
  const H = hintLines(id).filter(l => l.indexOf('打開探測器') < 0);
  if (!H.length) return [nm + '：我想不到新的了。去問問' + ot + '，他說不定知道。'];
  return [H[(k - 2) % H.length]].concat(cl ? [cl] : [nm + '：' + ot + '好像也聽過。去找他聊聊？']);
}
/* [S138] 居民記得你：見面次數、上次聊的話題存在這台手機（localStorage），台詞依熟悉度變化；對話最後一句改成「你想做什麼」的選擇 */
const NMEM = (() => { try { return JSON.parse(localStorage.getItem('tunein.npcmem') || '{}') || {}; } catch (e) { return {}; } })();
function nmemSave() { try { localStorage.setItem('tunein.npcmem', JSON.stringify(NMEM)); } catch (e) {} }
function nmemGreet(id) {   /* 第 2 次起，開場多一句「認得你」；依次數與種花數變化，不重複同一句 */
  const w = NPC_WHO[id]; if (!w) return ''; const m = NMEM[id] || (NMEM[id] = { n: 0, pk: {} }); const n = m.n; m.n = n + 1; nmemSave();
  if (n < 1) return ''; const nm = w[1], pl = CTX.pl | 0;
  const pool = [];
  if (n === 1) pool.push(nm + '：欸，又見面了！');
  if (pl >= 3) pool.push(nm + '：你已經種下 ' + pl + ' 朵聲音花了，小鎮也變得越來越熱鬧！');
  else if (pl >= 1) pool.push(nm + '：我看到你種的花了，聽起來不錯喔。');
  if (n >= 4) pool.push(nm + '：你常來找我呢，我記得你。');
  if (m.last === 'share') pool.push(nm + '：上次你給我聽的聲音，我還在回味。');
  else if (m.last === 'chat') pool.push(nm + '：今天也想隨便聊聊嗎？');
  else if (m.last === 'hint') pool.push(nm + '：上次的線索有幫上忙嗎？');
  if (!pool.length) pool.push(nm + '：嗨，你來啦。');
  return pool[(n - 1) % pool.length];
}
function talkChoices(id) {   /* 回傳目前能選的項目；教學中、老闆世界觀、朋友（Blip／實驗一號）不出選項 */
  if (!NPC_WHO[id] || CTX.tut || (id === 'flower' && CTX.ow) || TK.picked) return null;
  const c = [{ k: 'hint', t: '問問聲音在哪' }, { k: 'chat', t: '隨便聊聊' }];
  if (CTX.gt && CTX.gt.length) c.push({ k: 'share', t: '讓你聽聽我收的聲音' });
  return c;
}
function talkPick(k) {
  if (!TK.on || TK.picked) return; const id = TK.id, w = NPC_WHO[id]; if (!w) return; TK.picked = k;
  const nm = w[1], m = NMEM[id] || (NMEM[id] = { n: 1, pk: {} }); m.last = k; m.pk[k] = (m.pk[k] || 0) + 1; nmemSave();
  let L = [];
  if (k === 'hint') { const dl = dirLine(id), H = hintLines(id).filter(l => l.indexOf('打開探測器') < 0); L = dl ? [dl] : H.length ? [H[(m.pk.hint - 1) % H.length]] : [nm + '：我暫時想不到新的線索了，去問問其他居民吧！']; }
  else if (k === 'chat') { const cp = npcChat(w[0]); L = cp.length ? [nm + '：' + cp[(m.pk.chat - 1) % cp.length][0]] : [nm + '：今天小鎮好安靜呢。']; }
  else if (k === 'share') { const g = CTX.gt || [], q = g[(m.pk.share - 1) % g.length]; L = q ? [nm + '：哇，是「' + q[0] + '」！' + (q[2] ? '' : '聽起來好特別。')].concat(q[2] ? [nm + '：' + q[2]] : []) : [nm + '：嗯嗯，我在聽。']; try { if (id === 'flower') window.__rowanHappy(); else if (id === 'house') window.__mouseAct && window.__mouseAct('wave'); } catch (e) {} }
  TK.lines = TK.lines.slice(0, TK.i + 1).concat(splitLines(L)); TK.i++; talkShow();
}
function talkShow() {
  const m = /^(.+?)：(.*)$/.exec(TK.lines[TK.i]) || ['', '', TK.lines[TK.i]];
  if (EMBED) { post({ tunein: 'dlgLine', x: TK.x, z: TK.z, id: TK.id, who: SPK[m[1]] || m[1], text: m[2], i: TK.i, n: TK.lines.length, ch: TK.i >= TK.lines.length - 1 ? talkChoices(TK.id) : null }); return; }   // 手機頁用自己的對話卡（有「繼續」按鈕），這裡不畫
  document.getElementById('dn').textContent = SPK[m[1]] || m[1]; document.getElementById('dt').textContent = m[2];
  document.getElementById('dk').textContent = TK.i < TK.lines.length - 1 ? '點一下繼續' : '點一下結束';
}
function talkStart(id) {
  const n = NPCS.find(x => x.id === id) || palOf(id); if (!n) return;
  if (Math.hypot(n.x - me.x, n.z - me.z) > CFG.talkRange + 2) { post({ tunein: 'hintSay', text: '再靠近一點才能說話' }); return; }   /* [S160] 所有對話都要在 NPC 附近才能開始（含過期的按鈕、Blip／實驗一號） */
  if (TK.on) talkEnd(false);   // 上一段沒結束（例如對話中被重置）：先收掉再重開，不會卡住
   TALKED[id] = 1; if (n.m) n.m.visible = false;
   TK.on = true; TK.id = id; TK.x = n.x; TK.z = n.z; TK.g = n.pal ? n.obj : null; TK.picked = ''; TK.lines = id === 'flower' && CTX.ow ? splitLines(OWNER_INTRO.slice()) : splitLines(n.pal ? palLines(id) : visitLines(id)); TK.i = 0;
  if (!n.pal && !(id === 'flower' && CTX.ow) && !CTX.tut) { try { const gr = nmemGreet(id); if (gr) TK.lines = splitLines([gr]).concat(TK.lines); } catch (e) {} }
  ctl.fwd = 0; ctl.turn = 0; me.moving = false;
  const dx = n.x - me.x, dz = n.z - me.z, d = Math.hypot(dx, dz) || 1; me.yaw = Math.atan2(dx, dz); if (id !== 'frog' && !n.pal) n.obj.rotation.y = Math.PI - Math.atan2(-dx, -dz);
  const mx = (n.x + me.x) / 2, mz = (n.z + me.z) / 2, sx = -dz / d, sz = dx / d;   // 兩人連線的側邊
  const ux = dx / d, uz = dz / d;
  /* [S60] 鏡頭依居民的實際身高算：青蛙等高個子以前只看到腳邊、頭被切掉。距離＝讓「身高×1.45」剛好放進畫面高度，看的高度在身體中段偏上 */
  let H = 1.8; try { const bb = new THREE.Box3().setFromObject((n.m && n.m.isObject3D) ? n.m : n.obj);   /* [S66] 青蛙的 n.m 是假物件 → 以前一直量失敗、退回 1.8 m；改量真正的 n.obj */ H = Math.min(6, Math.max(1.2, bb.max.y - bb.min.y)); } catch (e) {}
  const half = Math.tan((cam.fov || 50) * Math.PI / 360), fit = Math.max(4, (H * .75) / half + d * .5);
  const bk = id === 'flower' ? 6 : Math.min(11, fit), camY = id === 'flower' ? 3.8 : Math.max(2.2, H * .62 + .6), lookY = id === 'flower' ? 1.0 : H * .5;
  shot = { p: U(me.x - ux * bk + sx * 2.2, camY, me.z - uz * bk + sz * 2.2), l: U(mx + ux * 1.2, lookY, mz + uz * 1.2), until: 1e15 };
  document.getElementById('dlg').hidden = EMBED; talkShow();   // 手機頁裡：對話卡在 play.html；單獨開啟時才用這裡的對話框
}
function talkEnd(notify) { try { if (TK.on && TK.id === 'flower') window.__rowanHappy(); } catch (e) {} TK.on = false; shot = null; document.getElementById('dlg').hidden = true; post({ tunein: 'dlgClose' }); if (notify) post({ tunein: 'talkEnd', id: TK.id }); }
function talkNext() { if (!TK.on) return; if (++TK.i >= TK.lines.length) talkEnd(true); else talkShow(); }
/* [S195] 戳小動物＋走過去的反應（只在自己這支手機看得到，不送伺服器；Unity 位置不受影響）
   戳：小雞／公雞／實驗一號／蘑菇，手指落在 60 px 內、人在 8 公尺內 → 蹦一下＋頭上冒圖案＋叮聲（6 秒內連戳 3 下 → 大一點的回應）；太遠會提示走近。
   走過去：慢慢走近小雞／蘑菇 1.5 公尺內 → 牠們自己蹦一下＋一顆小亮點（每隻 7～9 秒才一次，不吵） */
const POKE = { t: 0, n: new Map(), wb: 0, far: 0 };
function pokeFx(p, kind, big) {
  const t0 = performance.now() / 1000, rr = Math.random, ps = [], CF = { chick: ['heart', 'ic00'], rooster: ['ic13', 'ic11', 'ic00'], mush: ['ic00', 'ic04', 'ic12'], exp1: ['heart', 'ic00', 'ic13'], walk: ['ic00'] }[kind] || ['ic00'], N = kind === 'walk' ? 2 : big ? 9 : 5;
  for (let i = 0; i < N; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: evTex(CF[i % CF.length]), transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: 0 })); sp.renderOrder = 12; sp.visible = false; scene.add(sp); ps.push({ sp, a: i / N * 6.283 + rr(), v: .7 + rr() * .7, d: i * .06, L: .9 + rr() * .5, s: (kind === 'walk' ? .3 : .46) * (.8 + rr() * .5) * (big ? 1.25 : 1) }); }
  (function tick() {
    const t = performance.now() / 1000 - t0; let any = false;
    for (const q of ps) { const k = (t - q.d) / q.L; if (k >= 1) { q.sp.visible = false; continue; } any = true; if (k <= 0) continue; const sn = Math.sin(k * Math.PI); q.sp.visible = true; q.sp.position.set(p.x + Math.cos(q.a) * .55 * k * (big ? 1.3 : 1), p.y + k * 1.2 * q.v, p.z + Math.sin(q.a) * .55 * k * (big ? 1.3 : 1)); q.sp.scale.setScalar(q.s * (.5 + .5 * sn)); q.sp.material.opacity = Math.min(1, sn * 1.8); q.sp.material.rotation = Math.sin(k * 5 + q.a) * .3; }
    if (any) requestAnimationFrame(tick); else ps.forEach(q => { scene.remove(q.sp); q.sp.material.dispose(); });
  })();
}
function pokeAct(o, now) {
  const c = (POKE.n.get(o) || 0) + 1; POKE.n.set(o, c); setTimeout(() => { if (POKE.n.get(o) === c) POKE.n.delete(o); }, 6000);
  const big = c % 3 === 0, h = o.gh * o.g.scale.x; o.hopT = now; o.hopBig = big; o.tapT = now; o.tapC = c; if (o.exp) o.poke = now;
  pokeFx(new THREE.Vector3(o.g.position.x, o.g.position.y + h * 1.05 + .2, o.g.position.z), o.k, big); post({ tunein: 'poke', k: o.k, big: big ? 1 : 0, c });
}
function pokeMush(a, now, walk) {
  let st = MUSH.act.get(a); if (!st) { st = { x: a.t[1], y: a.t[2], z: a.t[3], ry: a.t[4], tx: a.t[1], ty: a.t[2], tz: a.t[3], tr: a.t[4] }; MUSH.act.set(a, st); }
  st.seen = now; st.hop = now; st.hopA = walk ? .2 : .4;
  const c = walk ? 0 : (POKE.n.get(a) || 0) + 1; if (!walk) { POKE.n.set(a, c); setTimeout(() => { if (POKE.n.get(a) === c) POKE.n.delete(a); }, 6000); }
  pokeFx(U(st.x, st.y + .9, st.z), walk ? 'walk' : 'mush', !walk && c % 3 === 0); if (!walk) post({ tunein: 'poke', k: 'mush', big: c % 3 === 0 ? 1 : 0, c });
}
function pokeFrame(dt, now) {
  if (!me || !me.moving || TK.on || now - POKE.wb < 160) return; POKE.wb = now;
  ACT.map.forEach(o => { if ((o.k !== 'chick' && o.k !== 'rooster') || !o.init || now - (o.wbT || 0) < 9000) return; if (Math.hypot(o.g.position.x - me.x, -o.g.position.z - me.z) < 1.6) { o.wbT = now; o.hopT = now; o.hopBig = false; pokeFx(new THREE.Vector3(o.g.position.x, o.g.position.y + o.gh * o.g.scale.x + .2, o.g.position.z), 'walk', false); } });
  let n = 0; for (const a of MUSH.items) { if (now - (a.wbT || 0) < 7000) continue; const st = MUSH.act.get(a), ux = st ? st.x : a.t[1], uz = st ? st.z : a.t[3]; if (Math.abs(ux - me.x) < 1.5 && Math.abs(uz - me.z) < 1.5 && Math.hypot(ux - me.x, uz - me.z) < 1.4) { a.wbT = now; pokeMush(a, now, true); if (++n >= 2) break; } }
}
renderer.domElement.addEventListener('pointerdown', e => {
  try {
    if (EMBED === false || !me || TK.on) return; const now = performance.now(); if (now - POKE.t < 380) return;
    const r = renderer.domElement.getBoundingClientRect(); if (BLIP && BLIP.obj && BLIP.obj.visible) { const v = BLIP.obj.position.clone(); v.y += .8; v.project(cam); if (v.z < 1 && Math.hypot(e.clientX - (r.left + (v.x * .5 + .5) * r.width), e.clientY - (r.top + (-v.y * .5 + .5) * r.height)) < 64) return; }   /* 點 Blip 本人是問路，不是戳 */
    let best = null, bd = 60, bx = 0, bz = 0;
    const test = (v, ref, ux, uz) => { v.project(cam); if (v.z > 1) return; const d = Math.hypot(e.clientX - (r.left + (v.x * .5 + .5) * r.width), e.clientY - (r.top + (-v.y * .5 + .5) * r.height)); if (d < bd) { bd = d; best = ref; bx = ux; bz = uz; } };
    ACT.map.forEach(o => { if (!o.init || !o.g.visible || (o.k !== 'chick' && o.k !== 'rooster' && o.k !== 'exp1')) return; test(new THREE.Vector3(o.g.position.x, o.g.position.y + o.gh * o.g.scale.x * .5, o.g.position.z), { o }, o.g.position.x, -o.g.position.z); });
    MUSH.items.forEach(a => { const st = MUSH.act.get(a), ux = st ? st.x : a.t[1], uy = st ? st.y : a.t[2], uz = st ? st.z : a.t[3]; if (Math.abs(ux - me.x) > 16 || Math.abs(uz - me.z) > 16) return; test(U(ux, uy + .45, uz), { a }, ux, uz); });
    if (!best) return; POKE.t = now;
    if (Math.hypot(bx - me.x, bz - me.z) > 8) { if (now - POKE.far > 3000) { POKE.far = now; post({ tunein: 'hintSay', text: '走近一點才能摸摸牠' }); } return; }
    e.__hit = 1; if (best.o) pokeAct(best.o, now); else pokeMush(best.a, now, false);
  } catch (e2) {}
});
/* [S90] 點 Blip 本人＝問路／聊天（取代手機畫面的 Blip 按鈕）：把 Blip 投影到螢幕，手指落在 64px 內就通知外層 */
renderer.domElement.addEventListener('pointerdown', e => {
  try { if (!BLIP || !BLIP.obj || !BLIP.obj.visible || EMBED === false) return; const v = BLIP.obj.position.clone(); v.y += .8; v.project(cam); if (v.z > 1) return; const r = renderer.domElement.getBoundingClientRect(), sx = r.left + (v.x * .5 + .5) * r.width, sy = r.top + (-v.y * .5 + .5) * r.height; if (Math.hypot(e.clientX - sx, e.clientY - sy) < 64) { if (Math.hypot(BLIP.x - me.x, BLIP.z - me.z) > CFG.talkRange + 2) { post({ tunein: 'hintSay', text: '走近一點才能找 Blip' }); return; }   /* [S161] 點 Blip 問路也要靠近 */ e.__hit = 1; post({ tunein: 'blipTap' }); try { const q = blipCtx(performance.now(), true); if (q) { BLIP.loc = q; BLIP.locT = performance.now(); VOICE.tB = performance.now() + 1500; blipBub(); } } catch (y) {} } } catch (x) {}
});
document.getElementById('dlg').addEventListener('pointerdown', e => { e.preventDefault(); talkNext(); });
/* 【T-新一輪重置】play.html 開新一輪時通知：對話、種下的花、其他玩家、鳥／雨事件、Blip 泡泡全部回到開場，並重新出生 */
function resetWorld() {
  if (TK.on) talkEnd(false); TK.cnt = {};
  Object.keys(plantObjs).forEach(k => { plantFree(plantObjs[k]); scene.remove(plantObjs[k].obj); { const ci = colliders.indexOf(plantObjs[k].col); if (ci >= 0) colliders.splice(ci, 1); } delete plantObjs[k]; });
  Object.keys(others).forEach(k => { disposePing(others[k].obj); scene.remove(others[k].obj); delete others[k]; });
  seenPlants = null; lastN = 0; try { B.reset(); } catch (e) {} mushReset();
  RES = null; spawned = false; meAppeared = false; appearAsked = false; appearGo = !GATE; camPos.set(0, 0, 0); nearId = ''; holdView(true);   /* 重置時先藏起來，等新位置確定再淡入，不露出舊位置 */
  if (BLIP && BLIP.obj.userData.bub) { BLIP.obj.remove(BLIP.obj.userData.bub); BLIP.obj.userData.bub = null; BLIP.say = ''; }
  api('/state').then(applyState).catch(() => {});
}
addEventListener('message', e => { const d = e.data; if (d && d.tunein === 'pause') PAUSED = !!d.on; if (d && d.tunein === 'reset') { resetWorld(); spotReset(); } if (d && d.tunein === 'talk') talkStart(d.id); if (d && d.tunein === 'talkNext') talkNext(); if (d && d.tunein === 'talkPick') talkPick(String(d.k || '')); if (d && d.tunein === 'talkStop' && TK.on) talkEnd(false); if (d && d.tunein === 'pid' && d.pid && d.pid !== PID) { PID = d.pid; holdView(true); if (others[PID]) { disposePing(others[PID].obj); scene.remove(others[PID].obj); delete others[PID]; } spawned = false; meAppeared = !!d.restore; camPos.set(0, 0, 0); api('/state').then(applyState).catch(() => {}); } });

/* ═════════ [T19] 靠近居民：通知 play.html 顯示「說話」按鈕 ═════════ */
let nearId = '';
function npcPosFrame(now) {   /* [S15] 把居民頭上的畫面位置回報給手機頁，說話鈕就貼在居民旁邊（不再固定在畫面上方） */
  if (!nearId || now - (npcPosFrame.t || 0) < 90) return; npcPosFrame.t = now; const n = NPCS.find(x => x.id === nearId) || palOf(nearId); if (!n || (!n.m && !n.pal)) return;
  const wp = new THREE.Vector3(); (n.pal ? n.obj : n.m).getWorldPosition(wp); wp.y += .4; wp.project(cam); const W = innerWidth, H = innerHeight;
  post({ tunein: 'npcPos', id: nearId, x: (wp.x * .5 + .5) * W, y: (-wp.y * .5 + .5) * H, w: W, h: H, ok: wp.z < 1 ? 1 : 0 });
}
const QM = { m: new WeakMap(), list: [], last: 0 };
function qmEntry(n) {   /* [S180] Blip／實驗一號頭上的「？」：跟花店老闆同一顆（mark），掛在角色身上、依各自頭頂高度擺放 */
  const o = n.obj; if (!o) return null; let e = QM.m.get(o); if (e) return e;
  e = { obj: o, m: mark.clone(), mShown: false, mT: 0 }; e.m.visible = false; o.updateMatrixWorld(true);
  let bx = 0, by = 3.2;
  try { const bb = new THREE.Box3(); o.traverse(c => { if (c.isMesh && c.geometry && c.geometry.type !== 'CircleGeometry') bb.expandByObject(c, true); });
    if (!bb.isEmpty() && isFinite(bb.max.y) && bb.max.y - bb.min.y < 12) { const top = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2); o.worldToLocal(top); bx = Math.abs(top.x) < .5 ? top.x : 0; by = top.y + .85; } } catch (er) {}
  e.m.position.set(bx, by - .4, 0); o.add(e.m); QM.m.set(o, e); QM.list.push(e); return e;
}
function qmFrame(now) {   /* [S180] 靠近能說話的 Blip／實驗一號：頭上浮出跟花店老闆一樣的「？」，走遠或對話中就收起 */
  if (!scene) return; const dt = Math.min(.1, (now - (QM.last || now)) / 1000); QM.last = now;
  const want = null;   /* [S376] Blip／實驗一號：靠近時已經有「聊聊」鈕，不再同時掛「？」 */
  QM.list.forEach(e => { e.m.visible = e === want && e.obj.visible !== false; if (e.m.visible) mkFrame(e, now, dt); else e.mShown = false; });
}
/* [S336] 居民擋在鏡頭和 Ping 中間（或鏡頭鑽進身體）時，只有這一幀不畫他；畫完馬上還原，碰撞、對話、剔除都不受影響 */
const OCC = [];
function occHide() {
  OCC.length = 0; if (!me || !me.obj || camOverride || (shot && performance.now() < shot.until)) return;
  const cx = cam.position.x, cz = cam.position.z, dx = me.obj.position.x - cx, dz = me.obj.position.z - cz, L2 = dx * dx + dz * dz || 1;
  NPCS.forEach(n => { const o = n.obj; if (!o || !o.visible || n.kind === 'frog') return; const ox = o.position.x - cx, oz = o.position.z - cz, r = n.r || 1.2, k = (ox * dx + oz * dz) / L2;
    if (Math.hypot(ox, oz) < r + 2 || (k > 0 && k < .8 && Math.hypot(ox - dx * k, oz - dz * k) < r + .6)) { o.visible = false; OCC.push(o); } });
}
function occShow() { while (OCC.length) OCC.pop().visible = true; }
const HUD_P = new THREE.Vector3();
function underHud(n) {   /* [S379] 「？」會被畫面上緣切掉、或鑽到左右兩排按鈕底下時先不顯示 */
  n.m.getWorldPosition(HUD_P); HUD_P.y += 1.06; HUD_P.project(cam); if (HUD_P.z > 1) return false;   /* 圖示最上緣 */
  const x = (HUD_P.x + 1) / 2, y = (1 - HUD_P.y) / 2 * innerHeight, on = n.m.visible;
  return y < (on ? 4 : 12) || (y < (on ? 90 : 100) && (x < .33 || (x > .54 && !TUT.on && !BMARK.on)));
}
function checkNear() {
  let best = null, bd = 1e9;
  NPCS.forEach(n => { const d = Math.hypot(n.x - me.x, n.z - me.z); n.want = !TK.on && !TALKED[n.id] && d < (n.want ? 16 : 14) && d > CFG.talkRange + (n.want ? .3 : 1.5); n.m.visible = n.want && !underHud(n); if (d < bd) { bd = d; best = n; } });
  palList().forEach(n => { const d = Math.hypot(n.x - me.x, n.z - me.z); if (d < bd) { bd = d; best = n; } });   /* [S80a] Blip／實驗一號（要先收集過聲音才算） */
  let id = best && bd < CFG.talkRange ? best.id : '';
  if (nearId && id !== nearId) { const cur = NPCS.find(n => n.id === nearId) || palList().find(n => n.id === nearId); if (cur) { const cd = Math.hypot(cur.x - me.x, cur.z - me.z); if (cd < CFG.talkRange + 2 && (!id || bd > cd - 1.5)) id = nearId; } }   /* [S80g] 遲滯：已在對話範圍內，要走出 +2 公尺才算離開，換人要近 1.5 公尺以上才換 → 邊界不再一直閃 */
  if (id !== nearId) { nearId = id; try { parent.postMessage({ tunein: id ? 'near' : 'far', id, name: best ? best.name : '' }, '*'); } catch (e) {} }
}

/* ═════════ [T20] 主迴圈 ═════════ */
let READY_AT = 0, readySent = false, meAppeared = false; const WD = { t: 0 };
let last = performance.now(), fr = 0, camOverride = null, shot = null;
/* [P89] 自動畫質（卡就降、不升回，避免忽高忽低）：每 2 秒看平均幀率，低於 45 fps 依序 ①像素比降到 1.25／1 ②陰影圖 1024 ③關光暈；?q=0 關閉 */
const SHADOW_EVERY = /[?&]sh=1(&|$)/.test(location.search);
const SH = { k: '', n: (location.search.match(/[?&]sh=(\d+)/) || [])[1] | 0 || 4 };   /* [S110] 陰影更新間隔（?sh=數字 可調，預設 4；?sh=1 每幀） */
const QG = { on: !/[?&]q=0/.test(location.search), t0: 0, n: 0, lv: 0, warm: 0, prev: 0 };
function qGov(now, dt) {
  if (!QG.on || document.hidden) return; const rd = QG.prev ? now - QG.prev : 0; QG.prev = now; if (rd > 400 || rd <= 0) { QG.t0 = 0; QG.n = 0; return; } QG.play = (QG.play || 0) + rd;   // 切分頁／暫停回來的那一幀不算；[S292] 累計實際遊玩毫秒
  if (++QG.warm < 45) return;   // [S9] 前 45 張（載入、編譯 shader）不算（原 90）
  QG.n++; if (!QG.t0) QG.t0 = now; if (now - QG.t0 < 1500) return;   // [S9] 每 1.5 秒量一次，用「真實」幀間隔（原本用被截斷的 dt，量不出真正多卡）
  const fps = QG.n * 1000 / (now - QG.t0); QG.t0 = 0; QG.n = 0; QG.fps = Math.round(fps);
  if (fps >= 27) QG.slow = 0;
  if (LOCK.on && fps < 27 && !LOCK.fail) { if (!IS_TOUCH) { LOCK.on = false; LOCK.fail = true; post({ tunein: 'perf', lv: QG.lv, fps: QG.fps, lock: 0 }); return; } if (!QG.slow) { QG.slow = 1; return; } }   /* [S399] 手機一律保持鎖 30 fps：以前慢一次就永久解除，之後全速畫圖、越玩越燙。只有連續兩次都慢才往下降畫質 */   /* [S106] 鎖了還跑不到 27 fps＝鎖幀反而讓節奏忽 33／66 ms → 解除，改用降畫質 */
  if (!LOCK.on && !LOCK.fail && fps < 50 && fps >= 33 && !/[?&]lock=0/.test(location.search)) { LOCK.on = true; post({ tunein: 'perf', lv: QG.lv, fps: QG.fps, lock: 1 }); return; }   /* [S97] 先鎖 30 fps，下一輪再看夠不夠 */
  if (IS_TOUCH && !/[?&]heat=0/.test(location.search)) {   /* [S292] 手機玩到後段發燙卡住：量測時畫面物件數、貼圖、記憶體都不增長，問題是「同樣的重量連續畫很久」→ 手機過熱降頻。不等卡了才降，改依累計遊玩時間主動減載：4 分鐘起鎖 30 fps（少畫一半）、7 分鐘起畫質 lv2（陰影圖縮小、關光暈）、12 分鐘起 lv4（遠草、遠角色少畫） */
    const pm = (QG.play || 0) / 60000;
    if (pm >= 4 && !QG.heatL && !LOCK.on && !LOCK.fail && !/[?&]lock=0/.test(location.search)) { QG.heatL = 1; LOCK.on = true; post({ tunein: 'perf', lv: QG.lv, fps: QG.fps, lock: 1 }); return; }
    const want = pm >= 15 ? 6 : pm >= 8 ? 4 : pm >= 3 ? 2 : 0;   /* [S328] 提早減載：3 分鐘起畫質 lv2（陰影圖縮小、關光暈）、8 分鐘起 lv4（遠草、遠角色少畫）、15 分鐘起 lv6（像素比 1、草只畫 20 公尺） */
    if (QG.lv < want) { while (QG.lv < want) { QG.lv++; qgStep(QG.lv); } resize(); post({ tunein: 'perf', lv: QG.lv, fps: QG.fps, heat: 1 }); return; }
  }
  if (fps >= (LOCK.on ? 27 : 36) || QG.lv >= 6) return;
  QG.lv++; qgStep(QG.lv);
  resize();
  post({ tunein: 'perf', lv: QG.lv, fps: QG.fps });
}
function qgStep(lv) {
  if (lv === 1) { sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  else if (lv === 2) { BLOOM.on = false; if (glowCv) glowCv.style.display = 'none'; }
  else if (lv === 3) { renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), 1.5)); }
  else if (lv === 4) { GSHOW = 34; CHAR_K = .7; }   /* [S9] 還是卡＝畫得太多東西（不是解析度）：草只畫 34 公尺內、遠處角色提早不畫 */
  else if (lv === 5) { GSHOW = 26; CHAR_K = .5; renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), 1.25)); }
  else if (lv === 6) { GSHOW = 20; renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), 1.15)); }
}
/* [S9] 遠處的角色（居民、青蛙、魚、其他玩家）整組不畫：角色骨架網格不做視錐剔除，160 個網格每幀全畫（影片卡頓的主因之一）。只收回「我們自己藏起來的」，不動別處設的 visible */
let CHAR_K = IS_TOUCH ? .62 : 1;   /* [S329] 手機角色剔除再收緊（78→約48 公尺）：實測遠處蒙皮角色一整組就 13～18 萬三角形 */
function charCull() {
  const mp = me && me.obj ? me.obj.position : null; if (!mp) return;
  for (const ch of scene.children) {
    let sk = ch.userData.__sk; if (sk === undefined) { sk = false; ch.traverse(o => { if (o.isSkinnedMesh) sk = true; }); ch.userData.__sk = sk; }
    if (!sk || ch === me.obj || (BLIP && ch === BLIP.obj)) continue;   /* [S11] Blip 自己有顯示／隱藏邏輯（applyBlip），不在這裡剔除，否則每 0.25 秒被叫出來又被藏起來＝閃爍 */
    const R = (ch.userData.__exp ? 48 : ch.children.length === 1 ? 52 : 78) * CHAR_K, d = Math.min(Math.hypot(ch.position.x - mp.x, ch.position.z - mp.z), Math.hypot(ch.position.x - cam.position.x, ch.position.z - cam.position.z));   /* [S185] 離玩家遠、但在鏡頭附近的角色也要畫：事件鏡頭跟著小雞／公雞跑到玩家 52 公尺外時，原本牠們被當成「太遠」藏起來，畫面只剩空草地 */ /* [S89c] 實驗一號 48m 外不畫 */
    if (d > R) { if (ch.visible) { ch.visible = false; ch.userData.__cul = true; } }
    else if (ch.userData.__cul && d < R - 4) { ch.visible = true; ch.userData.__cul = false; }   /* [S381] 4 公尺緩衝：站在邊界不再忽隱忽現 */
  }
  if (IS_TOUCH) propCull(mp);
}
/* [S329] 手機發熱主因＝GPU 每幀畫約 185 萬三角形：遠方（鏡頭與玩家都超過 85 公尺）的靜態高面數場景（單組 1.5～2 萬以上）整組不畫。山群（Vert／Cube001）是遠景背板，不剔除；含實例化網格的不剔除（邊界不準） */
const PROP_R = 85;
function propCull(mp) {
  const k = CHAR_K / .62;
  for (const ch of scene.children) {
    let pc = ch.userData.__pc;
    if (pc === undefined) {
      pc = null;
      if (!ch.userData.__sk && !ch.isLight && ch.children.length) {
        let tri = 0, inst = false, mtn = false, sk = false;
        ch.traverse(o => { if (o.isInstancedMesh) inst = true; if (o.isSkinnedMesh) sk = true; if (/^(Vert|Cube001)$/.test(o.name || '')) mtn = true; if (o.isMesh && o.geometry) { const g = o.geometry; tri += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
        if (mtn) ch.traverse(o => { if (o.isMesh) o.castShadow = false; });   /* 山群在 100 公尺外，影子打不到玩家附近，卻讓陰影那一輪多畫約 50 萬三角形 */
        if (!inst && !mtn && !sk && tri >= 15000) { ch.updateWorldMatrix(true, true); pc = new THREE.Box3().setFromObject(ch); }
      }
      ch.userData.__pc = pc;
    }
    if (!pc) continue;
    const dx = Math.max(pc.min.x - mp.x, 0, mp.x - pc.max.x), dz = Math.max(pc.min.z - mp.z, 0, mp.z - pc.max.z), cx = Math.max(pc.min.x - cam.position.x, 0, cam.position.x - pc.max.x), cz = Math.max(pc.min.z - cam.position.z, 0, cam.position.z - pc.max.z);
    const d = Math.min(Math.hypot(dx, dz), Math.hypot(cx, cz)), R = PROP_R * k;
    if (d > R) { if (ch.visible) { ch.visible = false; ch.userData.__pcul = true; } }
    else if (ch.userData.__pcul && d < R - 6) { ch.visible = true; ch.userData.__pcul = false; }
  }
}
window.__dbg = { CF, scene, renderer, cam, PF, get me() { return me; }, ctl, react: (c, x, z, m) => townReact(c, x, z, m), get shot() { return shot; }, camPos, camLook, MUSH, ACT, FISH, MSING, WATER, PONDF, rxFind };   /* [S9] 除錯用：在瀏覽器 Console 量每幀繪製量（不影響遊戲） */
let PAUSED = false;   /* [S3] 結算頁／離場卡／選 Ping 頁用不到 3D：手機叫我暫停，不畫圖、不輪詢，省電也不發燙（回到探索再繼續） */
const DTS = { v: 0 };
const LOCK = { on: IS_TOUCH && !/[?&]lock=0/.test(location.search), at: 0 };   /* [S328] 手機一開始就鎖 30 fps（少畫一半）：以前要玩滿 4 分鐘才鎖，前 4 分鐘滿速跑 60 fps 就先熱起來了；鎖了還跑不到 27 fps 才會自動解除 */   /* [S97] 幀率鎖定：實測約 38 fps 且忽快忽慢（隔 1～2 幀才換一張），不如固定每 2 個螢幕幀畫一張（30 fps、間隔一致），看起來順很多 */
/* [S113] 老師手機玩到一半突然走不動：主迴圈沒有任何保護——只要某一幀丟出例外（或 iOS 回收 WebGL），requestAnimationFrame 沒再排下一幀，整個小鎮就永遠停住。改成：①每幀包 try/catch，出錯也一定排下一幀（並補畫一張）；②2.5 秒沒跑任何一幀就自動重排（用 gen 編號避免變成兩條迴圈）；③WebGL 遺失時擋掉預設行為、4 秒沒恢復就重載小鎮 */
const FRM = { gen: 0, id: 0, t: 0, q: false, err: 0, msg: '', ctxLost: false };
function sched() { const g = FRM.gen; FRM.q = true; FRM.id = requestAnimationFrame(t => { if (g === FRM.gen) frame(t); }); }
function frame(now) {
  FRM.q = false; FRM.t = performance.now();
  try { frameBody(now); } catch (e) {
    FRM.err++; FRM.msg = String(e && e.message || e); if (FRM.err < 6 || FRM.err % 300 === 0) console.warn('[frame]', e);
    try { post({ tunein: 'ferr', n: FRM.err, m: FRM.msg.slice(0, 80) }); } catch (x) {}
    try { renderer.render(scene, cam); } catch (x) {}
  }
  if (!FRM.q) sched();
}
setInterval(() => { try { if (document.hidden || PAUSED || FRM.ctxLost || !FRM.t) return; if (performance.now() - FRM.t > 2500) { FRM.gen++; try { cancelAnimationFrame(FRM.id); } catch (x) {} FRM.t = performance.now(); post({ tunein: 'ferr', n: -1, m: 'loop revived' }); sched(); } } catch (e) {} }, 1000);
try { const cv0 = renderer.domElement; cv0.addEventListener('webglcontextlost', e => { e.preventDefault(); FRM.ctxLost = true; post({ tunein: 'ferr', n: -2, m: 'webgl lost' }); setTimeout(() => { if (FRM.ctxLost) { try { location.reload(); } catch (x) {} } }, 4000); }); cv0.addEventListener('webglcontextrestored', () => { FRM.ctxLost = false; FRM.t = performance.now(); }); } catch (e) {}
function frameBody(now) {
  if (PAUSED) { last = now; FRM.q = true; sched(); return; }
  if (LOCK.on && now - LOCK.at < 29) { sched(); return; } LOCK.at = now;
  /* [S77v] 手機實測約 30 FPS 且幀間隔忽長忽短（隔 1～3 幀才更新一次）→ 走路卡卡抖抖。移動／鏡頭／動畫一律用「平滑後的幀間隔」，位置每幀前進量一致，不再忽快忽慢 */
  const dtRaw = Math.min(.1, (now - last) / 1000); last = now; fr++;
  DTS.v = DTS.v ? DTS.v + (dtRaw - DTS.v) * (dtRaw > DTS.v * 2.5 ? .5 : .12) : dtRaw; const dt = Math.min(.05, Math.max(.004, dtRaw > DTS.v * 2.2 ? DTS.v * 1.6 : dtRaw));   /* [S103] 位移／鏡頭／動畫用真實幀間隔：幀間隔忽長忽短時，固定步長會讓畫面上的移動忽快忽慢＝抖動；只把單次卡頓尖峰壓成 1.6 倍平均，避免突然暴衝 */
  if (GATE && now - (CTLDBG.t || 0) > 700) { CTLDBG.t = now; const sg = [CTLDBG.n, +!!appearGo, +!!spawned, +!!meAppeared, me && me.lockUntil > now ? 1 : 0, ctl.fwd, ctl.turn, TK.on ? 1 : 0, Math.round(me ? me.x : 0), Math.round(me ? me.z : 0)].join(','); if (sg !== CTLDBG.last) { CTLDBG.last = sg; post({ tunein: 'dbg', s: 'n=' + CTLDBG.n + ' go=' + +!!appearGo + ' pid=' + +!!PID + ' sp=' + +!!spawned + ' ap=' + +!!meAppeared + ' lock=' + (me && me.lockUntil > now ? 1 : 0) + ' f=' + ctl.fwd + ' t=' + ctl.turn + ' talk=' + (TK.on ? 1 : 0) + ' x=' + (me ? me.x.toFixed(1) : '-') + ' z=' + (me ? me.z.toFixed(1) : '-') }); } }
  if (GATE && appearGo && !meAppeared && me && me.obj) { if (!WD.t) WD.t = now; if (now - WD.t > 5000) { WD.t = 0; if (!spawned) { try { pushOutSpawn(true); } catch (e) {} spawned = true; camPos.set(0, 0, 0); holdView(false); } meAppeared = true; appearAsked = true; try { pingAppear(me.obj, 200); } catch (e) { me.obj.scale.setScalar(1); } } } else if (meAppeared) WD.t = 0;   /* 保險：6 秒內出現流程沒完成（伺服器沒回等）就直接播出現動畫，Ping 不會一直隱形、方向鍵不會一直鎖住 */
  if (me && (me.lockUntil > now || RIT.on || (GATE && !meAppeared))) { ctl.fwd = 0; ctl.turn = 0; }
  if ((ctl.fwd || ctl.turn) && CTLDBG.hit && now - CTLDBG.hit > 1500) { ctl.fwd = 0; ctl.turn = 0; }   /* P62：放開的訊息漏掉時，1.5 秒沒收到心跳就自動停下，Ping 不會一直自己走 */
  step(dt); try { stuckGuard(dt); } catch (e) {} postMove(now); try { checkNear(); } catch (e) { if (fr % 300 === 0) console.warn('[near]', e); }   /* [S391] 找附近居民出錯也不能讓整個畫面停住 */
  me.gy = (me.gy || 0) + (groundY(me.x, me.z) - (me.gy || 0)) * (1 - Math.exp(-dt * 24));   /* [S77] 貼地平滑改成跟幀率無關 */ me.obj.position.copy(U(me.x, me.gy, me.z)); me.obj.rotation.y = Math.PI - me.yaw; try { frontFrame(dt, now); } catch (e) {}   // Three 的 z 取負：朝向 (sin, -cos)
  if (me.obj.userData.mixer) {
    me.run = (SM.tgt || 0) > 1.05 && SM.f > .05;   /* [S216] 看「按的是跑還是走」，不再等平滑後的數值過門檻（會慢半拍） */   /* [S77] 走／跑切換加遲滯（探測器開著 fwd=.7 時不再在門檻上來回切換＝跳動作） */
    setAnim(me.obj, me.moving ? (me.run ? 'run' : 'walk') : 'idle');
    { const ua = me.obj.userData, ac = ua.acts && ua.acts[ua.cur]; if (ac && (ua.cur === 'walk' || ua.cur === 'run')) { const tsT = Math.max(.6, Math.min(1.65, CFG.walkSpeed * Math.min(1.7, Math.abs(SM.f)) / (ua.cur === 'run' ? 4.2 : 2.5))); ua.ts = ua.ts == null ? tsT : ua.ts + (tsT - ua.ts) * (1 - Math.exp(-dt * 8)); ac.setEffectiveTimeScale(SM.f < -.05 ? -ua.ts : ua.ts); }   /* [S77z18] 腳步速度慢慢跟上，不再每格亂跳 */ }   /* [S77] 腳步動畫速度跟著實際移動速度（不滑步） */
    me.obj.userData.mixer.update(dt); try { detFly(me.obj, DET.on, dt, now); } catch (e) {} try { detFace(me.obj, dt); } catch (e) {} try { if (me.moving && SM.f > .2) detTrail(me.obj, CFG.walkSpeed * Math.min(1.7, SM.f), dt); } catch (e) {}
  }
  else if (me.obj.userData.body) me.obj.userData.body.position.y = 1 + (me.moving ? Math.abs(Math.sin(now / 110)) * .15 : 0);
  for (const k in others) {
    const o = others[k]; if (o.tx == null) continue;
    const q = peerAt(o, now - (o.lag || 500)) || { x: o.x, z: o.z }, a = 1 - Math.exp(-dt * 14), nx = o.x + (q.x - o.x) * a, nz = o.z + (q.z - o.z) * a, mv = Math.hypot(nx - o.x, nz - o.z);
    o.spd = (o.spd || 0) + (mv / Math.max(dt, .001) - (o.spd || 0)) * (1 - Math.exp(-dt * 8));   /* [S437] 速度取平均：走／跑動作不會一下一下切換 */
    if (mv > .004 && o.spd > .3) { let h = Math.atan2(nx - o.x, -(nz - o.z)); if (o.mv === 4) h += Math.PI; o.obj.rotation.y += wrapA(h - o.obj.rotation.y) * (1 - Math.exp(-dt * 12)); }   /* 轉身用轉的；倒退時面向不翻過去 */
    o.x = nx; o.z = nz; o.obj.position.copy(U(o.x, 0, o.z));
    if (o.obj.userData.mixer) { setAnim(o.obj, o.spd > 5.2 ? 'run' : o.spd > .6 ? 'walk' : 'idle'); o.obj.userData.mixer.update(dt); try { detFace(o.obj, dt); } catch (e) {} try { if (o.spd > .6) detTrail(o.obj, o.spd, dt); } catch (e) {} try { detFly(o.obj, !!o.dt && o.obj.visible, 0, now); } catch (e) {} }   /* [S289] 別人的探測器：對方有開才飛出來，沒開就收起來（原本從沒收過，一直露在外面） */
  }
  pingBounce(me); for (const k in others) pingBounce(others[k]);
  stepSfx(now);
  blipFrame(dt); try { guideFrame(dt); } catch (e) { console.warn(e); }
  for (const k in plantObjs) { const q = plantObjs[k], t = Math.min(1, (now - q.born) / 600), e = 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2); q.obj.scale.setScalar(Math.max(.01, e)); q.obj.rotation.y = Math.sin(now / 900 + +k) * .15; q.obj.rotation.z = Math.sin(now / 1300 + +k) * .035; plantPlay(q, now, +k, t >= 1); }   /* [P86] 節奏：和 Unity SoundGarden 一樣——一下一下＝脈動、一陣一陣＝忽搖忽停、連續＝一直輕搖 */
  if (fr % 10 === 0) plantNearFrame();
  try { nookFrame(now); } catch (e) { NOOK.list = []; NOOK.ring = null; }
  NPCS.forEach(n => { if (n.kind === 'frog') return; try { if (n.obj && !(TK.on && TK.id === n.id)) { if (n.home == null) n.home = n.obj.rotation.y; const nx = n.x - me.x, nz = n.z - me.z, want = (!n.mvNow && Math.hypot(nx, nz) < 9) ? Math.PI - Math.atan2(-nx, -nz) : n.home; let df = want - n.obj.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); n.obj.rotation.y += df * Math.min(1, dt * 4); } } catch (e) {} try { n.m.position.y = n.m.userData.by - .4 + Math.sin(now / 1000 * 3.2) * .12; if (n.kind === 'rowan') rowanFrame(n, now, dt); if (n.kind === 'mouse') mouseFrame(n, now, dt); if (n.obj.userData.mixer) n.obj.userData.mixer.update(dt); mkFrame(n, now, dt); } catch (e) {} }); try { frogFrame(now, dt); } catch (e) {} try { mkFxFrame(now); } catch (e) {} try { animPropsFrame(dt); pondMotionFrame(performance.now() / 1000); } catch (e) {}   /* [S7b] 單一 NPC 出錯不能讓整個畫面迴圈停掉（會卡在載入條） */
  { const p = me.obj.position, c = sun.shadow.camera, tx = (c.right - c.left) / sun.shadow.mapSize.x, st = Math.max(1, Math.round(2 / tx)) * tx;   /* [S381] 影子範圍照光的方向、一次移動整數個陰影像素：原本照地面每 2 公尺跳一次，像素對不齊＝影子邊緣閃 */
    SH_R.crossVectors(SH_UP, SUN_DIR).normalize(); SH_V.crossVectors(SUN_DIR, SH_R);
    const q = a => Math.round((p.x * a.x + p.z * a.z) / st) * st, u = q(SH_R), v = q(SH_V); SH.cell = u + ',' + v;
    sun.target.position.set(0, 0, 0).addScaledVector(SH_R, u).addScaledVector(SH_V, v).addScaledVector(SUN_DIR, q(SUN_DIR)); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 90); }
  UN.uTime.value = now / 1000; try { dustFrame(now); } catch (e) { DUST.n = 0; } try { evFxFrame(now); } catch (e) { EVT.list.length = 0; } updateGrass(me.x, me.z); grassChunkFrame(me.x, me.z); fxFrame(now, dt); try { fishFrame(dt, now); } catch (e) {} try { actFrame(dt); } catch (e) {} try { mushFrame(dt, performance.now()); } catch (e) {} try { pokeFrame(dt, performance.now()); } catch (e) {} weatherFx(dt); try { lampFrame(now); } catch (e) {} spotFrame(now, dt); try { townFxFrame(now, dt); } catch (e) { if (!window.__tfxErr) { window.__tfxErr = 1; console.error('townFxFrame', e); } } if (fr % 15 === 0) sndSend();
  try { treeLodFrame(); } catch (e) { TLOD.on = false; } try { puffFrame(now, dt); } catch (e) { PF.off = true; if (PF.pts) PF.pts.visible = false; }   /* [S9] 腳步白煙 */
  window.__sky.position.copy(cam.position); window.__skyMat.uniforms.t.value = WEA.cx;
  // 鏡頭（Unity CameraFollow）：在 Ping 後方 6.5 公尺、高 3.5 公尺，看向前方 3.5 公尺、高 1.2 公尺
  const cy = camYawStep(dt), fx = Math.sin(cy), fz = Math.cos(cy);
  const cf = camFit(now, dt, fx, fz), back = CFG.camBack * cf, high = CFG.camHeight - (1 - cf) * CF_DROP;
  /* 拉近後調整視線角度，讓 Ping 留在畫面同一個高度（cf = 1 時和原本完全一樣） */
  const pa0 = Math.atan2(CFG.camHeight - .8, CFG.camBack) - Math.atan2(CFG.camHeight - 1.2, CFG.camBack + CFG.camLookAhead);
  const lookY = high - (back + CFG.camLookAhead) * Math.tan(Math.atan2(high - .8, back) - pa0);
  const target = U(me.x - fx * back, high, me.z - fz * back), look = U(me.x + fx * CFG.camLookAhead, lookY, me.z + fz * CFG.camLookAhead);
  if (!camPos.lengthSq()) { camPos.copy(target); camLook.copy(look); }
  const k = 1 - Math.exp(-dt * 10); if (!(shot && now < shot.until)) { camPos.lerp(target, k); camLook.lerp(look, k); }
  if (PARTY.on && PARTY.shot) shot = PARTY.shot;   /* [S449] 合奏長鏡頭不被其他事件（小鳥飛走、對話結束）打斷 */
  if (shot && now < shot.until) { if (shot.pf) shot.pf(shot.p); const sk = 1 - Math.exp(-dt * (shot.r || 10)); camPos.lerp(shot.p, sk); camLook.lerp(shot.lf ? shot.lf() : shot.l, sk); }
  if (camOverride) { cam.position.copy(camOverride.p); cam.lookAt(camOverride.l); } else { cam.position.copy(camPos); cam.lookAt(camLook); }
  // 遠處的區塊整組不畫
  /* 區塊不再依距離整組關掉（整張地圖才 270 公尺，關掉會在遠處突然冒出來）；看不到的由 three 的視錐剔除自動略過 */
  if (fr % 8 === 0) { try { charCull(); } catch (e) {} }
  /* [S72] 陰影圖是最吃手機的一步（2048 的圖每幀重畫所有樹、花、角色）：幀率夠高（≥52）每幀畫；不夠高就隔一幀畫一次，角色陰影慢半拍但不明顯，整體約省 1/4 的繪製時間。?sh=1 回到每幀畫 */
  renderer.shadowMap.autoUpdate = false;
  /* [S110] 隔一幀畫一次陰影會讓「重幀／輕幀」交替（影片逐幀分析：新畫面間隔 1,3,1,3… 偶數延遲自相關 +0.3~0.4），走路就卡卡閃現。改成：幀率夠高每幀畫；不夠高時只在「陰影相機跨到新的 2 公尺格」或每 SH.n 幀才畫，重幀少一半以上、也不再規律交替 */
  { const tk = SH.cell, mv = tk !== SH.k; SH.k = tk; renderer.shadowMap.needsUpdate = SHADOW_EVERY || (QG.fps || 60) >= 52 || (mv && (!IS_TOUCH || (fr % 3) === 0)) || !sun.shadow.map || (fr % SH.n) === 0; }
  try { tagsFrame(); } catch (e) {} { const tj = performance.now(); PERF.js += (tj - FRM.t - PERF.js) * .1; try { occHide(); } catch (e) {} try { spotGuard(now); } catch (e) {} renderer.render(scene, cam); renderer.info.render.frame++;   /* [S411] 身體分離的主因：three r170 在陰影那一步會把「這幀的骨架已更新」記到下一幀的編號上，下一幀若沒畫陰影（手機隔幀畫），身體就停在上一幀、眼睛耳機卻往前。畫完多加 1，下一幀一定重算骨架 */ try { occShow(); } catch (e) {} PERF.r += (performance.now() - tj - PERF.r) * .1; } try { npcPosFrame(now); } catch (e) {} try { qmFrame(now); } catch (e) {} glowFrame(); qGov(now, dt); sched();
  if (!readySent && READY_AT && fr >= READY_AT) { readySent = true; ownTryAppear(); document.getElementById('load').hidden = true; parent.postMessage({ tunein: 'ready' }, '*'); }
}


/* [S87] 種花卡一下的原因：第一次出某種特效時，才現場逐像素畫貼圖＋上傳顯卡（手機上一次要幾百毫秒）。改成進小鎮後在空檔一張一張先畫好，再把種花用的材質先編譯 */
function evWarm() {
  const names = ['bx0', 'glow', 'wave', 'bs0', 'bs1', 'bs2', 'sp0', 'sp1', 'sp2', 'dt0', 'dt1', 'dt2', 'gw0', 'gw1', 'gw2', 'rs', 'note0', 'note1', 'note2', 'ic13', 'ic14', 'heart', 'bubble', 'pi0', 'pi1', 'pi2', 'f5P', 'f5Y', 'clY', 'clL', 'cmY', 'cmP', 'cmM', 'ptY', 'ptP', 'ptL', 'bx2'];
  let i = 0; const gap = EMBED ? 140 : 70;
  const step = () => {
    if (i < names.length) { try { const t = evTex(names[i]); try { renderer.initTexture(t); } catch (e) {} } catch (e) {} i++; setTimeout(step, gap); return; }
    try { const fp = flowerShared(1.6), mm = mat(new THREE.Color('#FFB5C1'), { vertexColors: true, side: THREE.DoubleSide }), dm = new THREE.Mesh(fp.bell, mm); dm.position.y = -300; scene.add(dm); renderer.compile(scene, cam); scene.remove(dm); mm.dispose(); } catch (e) {}
    try { if (M.bird2) { const bw = birdSpawn(1); bw.obj.visible = true; bw.obj.position.y = -300; renderer.compile(scene, cam); bw.obj.traverse(m => { if (m.material && m.material.map) renderer.initTexture(m.material.map); }); scene.remove(bw.obj); } } catch (e) {}   /* [S439] 飛下來的鳥先載好，事件開始那一下才不會頓 */
  };
  setTimeout(step, 2500);
}
async function boot() {
  const lt = document.getElementById('lt');
  const T0 = performance.now(), prof = new URLSearchParams(location.search).get('prof') === '1', mark = s => { if (prof) console.log('PROF ' + s + ' ' + Math.round(performance.now() - T0)); };
  const pGrass = fetch('grass_points.bin?v=' + (Date.now() / 6e5 | 0)).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null), pState = api('/state').catch(() => null), pMask = loadMask(), pLayout = loadLayout(), pModels = loadModels();   // 狀態、地圖遮罩、配置、模型 同時開始載入（以前是一個等一個）
  let L; try { L = await pLayout; } catch (e) { lt.textContent = '小鎮還沒準備好，請重新整理頁面再試一次。'; return; }
  await pModels; mark('models'); buildGround(await pMask); mark('ground');
  buildWorld(L); buildNpcs(); buildFrog(L); buildSpots(L); { const gb = await pGrass; if (!(gb && buildStaticGrass(gb))) buildGrass(); } buildBirds(); buildRain(); mark('built');
  me = { x: 6.37, z: -18.48, yaw: 0, moving: false, obj: null };
  { const tp = (QP.get('tp') || '').split(',').map(Number); if (tp.length === 2 && isFinite(tp[0]) && isFinite(tp[1])) { me.x = tp[0]; me.z = tp[1]; } }   /* 測試用：?tp=x,z 直接站到 Unity 座標（例：?tp=23,120） */
  me.obj = makePing('flower', ''); scene.add(me.obj);
  // 先把第一份狀態拿到（我的位置、其他人、花），整個場景一次長好，才讓畫面出現
  try { applyState(await Promise.race([pState, new Promise(r => setTimeout(r, 4000))])); } catch (e) {} mark('state');
  firstStateDone = true;
  { let busy = false; setInterval(async () => { if (busy || document.hidden || PAUSED || !due('st', EMBED ? 900 : 500)) return; busy = true; try { applyState(await api('/state')); } catch (e) {} busy = false; }, EMBED ? 900 : 500); }   /* [S60] 手機頁裡手機自己已在輪詢：小鎮畫面放慢到 0.9 秒一次，少一半請求與解析 */   /* [P132] 上一個請求沒回來就不再送，不疊請求 */
  /* [T17b] Blip 專用快速通道：伺服器有 GET /blip 才用（沒有就維持上面 /state 的 0.5 秒），每 0.25 秒一次，跟 Unity BlipSync 的回報節奏一樣 */
  { let busy2 = false; setInterval(async () => { if (busy2 || document.hidden || PAUSED || !due('bl', 250)) return; busy2 = true; try { const j = await api('/blip'); if (j && typeof j === 'object' && 'blip' in j) { BLIP_FAST = true; applyBlip(j.blip, j.tr); } if (j && Array.isArray(j.pl)) peersFast(j.pl); } catch (e) {} busy2 = false; }, 250); }   /* [P132] 後段卡頓：原 120ms＝每秒 8 次請求疊在一起，改 250ms＋不重疊 */   // 狀態輪詢（秒）：Blip 走路、說話要跟 Unity 同步，所以 0.5 秒一次
  updateGrass(me.x, me.z, true); camPos.set(0, 0, 0);
  try { if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, cam), new Promise(r => setTimeout(r, 6000))]); else renderer.compile(scene, cam); mark('compile'); const seenT = new Set(); scene.traverse(o => { const ms = o.material ? [].concat(o.material) : []; ms.forEach(m => { for (const k of ['map', 'alphaMap', 'emissiveMap']) { const t = m[k]; if (t && !seenT.has(t)) { seenT.add(t); try { renderer.initTexture(t); } catch (e) {} } } }); }); } catch (e) {}   // 貼圖先全部送進顯卡，第一次看到樹和花叢才不會卡一下才長出來
  lt.textContent = '快好了，再等一下…'; parent.postMessage({ tunein: 'prog', p: 99 }, '*');
  READY_AT = 8; sched(); mark('ready'); loadLate(); try { evWarm(); } catch (e) {}
  if (DEBUG) { window.__rx = { guideCheer, guideStart, guideStop, guideCompute, townReact, rxFind, rxEnvHint, rxCat, RX, mushLure }; window.__ap = pingAppear; window.__AP = APPEAR; window.__me = me; window.__scene = scene; window.__r = renderer; window.__cam = cam; window.__talk = talkStart; window.__B = B; window.__npc = id => NPCS.find(n => n.id === id); window.__bird = () => birdTrigger(true); window.__rain = rainTrigger; window.__setCam = (p, l) => { camOverride = p ? { p: U(p[0], p[1], p[2]), l: U(l[0], l[1], l[2]) } : null; }; }
}
boot();
