import sys,re
P=sys.argv[1]+'/js/town3d.js'
b=open(P,'rb').read(); s=b.decode('utf-8')
def rep(a,bb,n=1):
    global s
    c=s.count(a); assert c==n,(a[:70],c); s=s.replace(a,bb)
# 影子：單次平滑取樣（不再隨機抖點）
rep("renderer.shadowMap.type = IS_TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;","renderer.shadowMap.type = THREE.PCFSoftShadowMap;   /* [S384] 影子邊緣改平滑取樣 */")
i=s.index("  float ign = fract(52.9829189*fract(dot(gl_FragCoord.xy"); j=s.index("#endif\nvec3 Ld", i) if "#endif\nvec3 Ld" in s[i:i+900] else s.index("#endif\r\nvec3 Ld", i)
nl='\r\n' if '\r\n' in s else '\n'
s=s[:i]+"  shAtt = smoothstep(.05, .95, getShadow( directionalShadowMap[ 0 ], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[ 0 ] ));"+nl+s[j:]
open(P,'wb').write(s.encode('utf-8'))
import sys
P=sys.argv[1]+'/js/town3d.js'
s=open(P,'rb').read().decode('utf-8')
i=s.index("const WX_PROF = {"); j=s.index("const WEA = {", i)
nl='\r\n' if '\r\n' in s else '\n'
block=['const WX_PROF = {   // [S384] 對齊 Unity WeatherFx：不再另外提亮、蓋霧白、加藍色環境光；天空三色與色偏用 Unity 的值',
"  clear:  { gain: .22, wg: 0, wf: 1, wr: 1, wc: 1, dim: .05,  sat: .97,  tint: [1, 1, 1],       lift: 0, sun: .9,  amb: .96,  cl: .66, wind: .1,  rain: 0, fog: 0, cs: 1,   top: C(.26, .56, .86), mid: C(.56, .74, .88), hor: C(.80, .89, .90) },",
"  partly: { gain: .22, wg: 0.1, wf: 1, wr: 1, wc: 0.9, dim: .08, sat: .96, tint: [1, 1, 1],       lift: 0, sun: .86, amb: .96,  cl: .5,  wind: .2,  rain: 0, fog: 0, cs: 1.6, top: C(.42, .66, .88), mid: C(.74, .85, .91), hor: C(.88, .93, .93) },",
"  cloud:  { gain: .3, wg: 0.4, wf: 0.9, wr: 1, wc: 0.4, dim: .09, sat: .93, tint: [-.03, -.01, 0], lift: 0, sun: .8,  amb: 1.0,  cl: .34, wind: .15, rain: 0, fog: 0, cs: 1,   top: C(.64, .71, .78), mid: C(.78, .83, .87), hor: C(.87, .90, .91) },",
"  fog:    { gain: .3, wg: 0.5, wf: 0.6, wr: 0.8, wc: 0.3, dim: .09, sat: .91, tint: [0, 0, 0],   lift: 0, sun: .8,  amb: 1.0,  cl: .3,  wind: 0,   rain: 0, fog: 1, cs: .4,  top: C(.76, .81, .83), mid: C(.83, .87, .88), hor: C(.9, .93, .93) },",
"  rain:   { gain: .5, wg: 0.55, wf: 1.3, wr: 3, wc: 0.2, dim: .2, sat: .85, tint: [-.08, -.03, 0], lift: 0, sun: .7, amb: 1.1,  cl: .3,  wind: .45, rain: 1, fog: 0, cs: 2,   top: C(.50, .57, .66), mid: C(.65, .71, .76), hor: C(.78, .82, .84) },",
"  wind:   { gain: .22, wg: 0, wf: 1.9, wr: 1, wc: 1.3, dim: .08, sat: .97, tint: [-.01, 0, 0],   lift: 0, sun: .9,  amb: .98,  cl: .6,  wind: 1,   rain: 0, fog: 0, cs: 5,   top: C(.30, .64, .95), mid: C(.68, .86, .95), hor: C(.86, .94, .95) }",
'};']
s=s[:i]+nl.join(block)+nl+s[j:]
open(P,'wb').write(s.encode('utf-8'))
import sys
R=sys.argv[1]
def patch(f,pairs):
    s=open(R+'/'+f,'rb').read().decode('utf-8')
    for a,b,n in pairs:
        assert s.count(a)==n,(f,a[:70],s.count(a)); s=s.replace(a,b)
    open(R+'/'+f,'wb').write(s.encode('utf-8'))
nl='\r\n' if b'\r\n' in open(R+'/js/town3d.js','rb').read() else '\n'
tb=lambda *r:'['+', '.join(r)+']'
night_k,night_p='[-.236, -.284, -.392]','[-.011, -.214, -.307]'
dawn_k,dawn_p='[.009, -.027, -.204]','[.005, .028, .066]'
noon_k,noon_p='[.001, .069, .039]','[-.194, .071, -.049]'
gold_k,gold_p='[.07, .003, -.11]','[-.081, -.158, .07]'
dusk_k,dusk_p='[-.114, -.169, -.279]','[-.039, -.192, -.156]'
R2="  return pow(clamp(g, 0., 1.), vec3(2.2));"
patch('js/town3d.js',[
 (R2,"  g = (1. + uGK) * pow(max(g, vec3(0.)), 1. + uGP);   /* [S384] 依 Unity 公螢幕各時段錄影校色，數值在 TODK.GK／GP（存「和 1 的差」） */"+nl+R2,1),
 ("uniform vec3 uWxTint;","uniform vec3 uWxTint, uGK, uGP;",1),
 ("uWxTint: { value: new THREE.Vector3(0, 0, 0) },","uWxTint: { value: new THREE.Vector3(0, 0, 0) }, uGK: { value: new THREE.Vector3() }, uGP: { value: new THREE.Vector3() },",1),
 ("const TINT_SAT = 1.6;","/* [S384] 各時段校色（清晨／中午／傍晚／夜晚，和 Unity 公螢幕比色） */"+nl+
   "const TOD_GK = "+tb(night_k,night_k,dawn_k,noon_k,noon_k,gold_k,dusk_k,night_k,night_k)+";"+nl+
   "const TOD_GP = "+tb(night_p,night_p,dawn_p,noon_p,noon_p,gold_p,dusk_p,night_p,night_p)+";"+nl+"const TINT_SAT = 1.6;",1),
 ("TOD.sat = L(TODK.Sa); TOD.day = L(TODK.Y);","TOD.sat = L(TODK.Sa); TOD.day = L(TODK.Y);"+nl+
   "  { const V = (a, v) => v.set(a[i][0] + (a[i + 1][0] - a[i][0]) * f, a[i][1] + (a[i + 1][1] - a[i][1]) * f, a[i][2] + (a[i + 1][2] - a[i][2]) * f); V(TOD_GK, UN.uGK.value); V(TOD_GP, UN.uGP.value); }",1),
])
patch('css/town3d.css',[("rgba(20,40,60,0) 58%,rgba(20,40,60,.20) 100%","rgba(30,24,20,0) 58%,rgba(30,24,20,.14) 100%",1)])
# 方向框只留「方向＋公尺」
s=open(R+'/js/play.main.js','rb').read().decode('utf-8')
i=s.index("'<b>' + way + ' ' + I.d + ' 公尺</b>' + (I.clue"); j=s.index("   /* [S95]",i)
s=s[:i]+"'<b>' + way + ' ' + I.d + ' 公尺</b>';   /* [S384] 只留方向和距離，線索小字拿掉 */"+s[j:]
open(R+'/js/play.main.js','wb').write(s.encode('utf-8'))
patch('js/play.main.js',[("town3d.html?v=448","town3d.html?v=449",1)])
patch('play.html',[("CUR = 548","CUR = 549",1),("play.main.js?v=548","play.main.js?v=549",1)])
patch('town3d.html',[("town3d.js?v=404","town3d.js?v=405",1),("town3d.css?v=5","town3d.css?v=6",1)])
patch('ver.json',[("548","549",1)])
