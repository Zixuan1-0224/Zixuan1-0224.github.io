// 產生「全部文字清單.md」：A=NPC對話清單.md（人工整理）＋B=其餘全部畫面文字（自動掃描程式）
// 用法：node textdump.cjs   （每次改版後重跑即可更新）
const fs=require('fs'),path=require('path');
const ROOT=__dirname, cjk=/[\u4e00-\u9fff]/;
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const ver=(()=>{try{return JSON.parse(read('ver.json')).v}catch(e){return '?'}})();
const partA=fs.existsSync(path.join(ROOT,'NPC對話清單.md'))?read('NPC對話清單.md'):'';
const A=partA.replace(/\s+/g,'');
function extract(src){
  const out=[];let i=0;const n=src.length;
  const prevSig=j=>{j--;while(j>=0&&/\s/.test(src[j]))j--;return j>=0?src[j]:''};
  function tmpl(){const st=i;i++;let s='';
    while(i<n&&src[i]!=='`'){
      if(src[i]==='\\'){s+=src.substr(i,2);i+=2;continue}
      if(src[i]==='$'&&src[i+1]==='{'){s+='⟨變數⟩';i+=2;scan(true);i++;continue}
      s+=src[i++]}
    i++;out.push({raw:s,pos:st})}
  function scan(stop){let d=0;
    while(i<n){const c=src[i];
      if(c==='/'&&src[i+1]==='/'){while(i<n&&src[i]!=='\n')i++;continue}
      if(c==='/'&&src[i+1]==='*'){const e=src.indexOf('*/',i+2);i=e<0?n:e+2;continue}
      if(c==="'"||c==='"'){const st=i;i++;let s='';
        while(i<n&&src[i]!==c){if(src[i]==='\\'){s+=src.substr(i,2);i+=2}else{if(src[i]==='\n')break;s+=src[i++]}}
        i++;out.push({raw:s,pos:st});continue}
      if(c==='`'){tmpl();continue}
      if(c==='/'){const p=prevSig(i);
        if(p===''||'(,=:[!&|?{};+-*%<>~^'.includes(p)){i++;let cl=false;
          while(i<n){const x=src[i];if(x==='\\'){i+=2;continue}if(x==='\n')break;
            if(cl){if(x===']')cl=false}else if(x==='[')cl=true;else if(x==='/'){i++;break}i++}
          while(/[a-z]/.test(src[i]||''))i++;continue}
        i++;continue}
      if(c==='{'){d++;i++;continue}
      if(c==='}'){if(stop&&d===0)return;d--;i++;continue}
      i++}}
  scan(false);return out}
const unesc=s=>s.replace(/\\u([0-9a-fA-F]{4})/g,(m,h)=>String.fromCharCode(parseInt(h,16))).replace(/\\n/g,' ').replace(/\\(.)/g,'$1');
function pieces(raw){
  const r=unesc(raw),res=[];
  const at=/(?:aria-label|title|placeholder|alt)\s*=\s*"([^"]*)"/g;let m;
  while((m=at.exec(r)))res.push(m[1]);
  let s=r.replace(/[\w:-]+\s*=\s*"[^"]*"/g,'').replace(/[\w:-]+\s*=\s*'[^']*'/g,'');
  s=s.replace(/^[\s"'\/]*>/,'\u0001').replace(/<[\w\/!][^>]*$/,'\u0001').replace(/<[^>]*>/g,'\u0001').replace(/&nbsp;/g,' ').replace(/&[a-z]+;/g,' ');
  s.split('\u0001').forEach(x=>res.push(x));
  return res.map(x=>x.replace(/\s+/g,' ').trim()).filter(x=>x.length>=2&&cjk.test(x))}
const noise=/#define|^姿璇哎噗通名字$|^的地得了著過嗎呢吧啊喔啦呀們$/;
const codey=/(function\s*\(|=>|\bvar\b|\bconst\b|\breturn\b|querySelector|\.style\.|uniform |vec[234]|\{\s*\}|;\s*$)/;
function funcAt(L,idx){for(let k=idx;k>=0;k--){const l=L[k];
  const m=l.match(/^\s*(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/)||l.match(/^\s*(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/);
  if(m)return m[1]}return '（檔案頂層）'}
function scanJs(f){
  const src=read(f),L=src.split('\n'),starts=[0];for(let i=0;i<src.length;i++)if(src[i]==='\n')starts.push(i+1);
  const lineOf=p=>{let a=0,b=starts.length-1;while(a<b){const m=(a+b+1)>>1;if(starts[m]<=p)a=m;else b=m-1}return a};
  const groups=new Map(),debug=[],seen=new Set();
  for(const t of extract(src)){const ln=lineOf(t.pos);
    for(const p of pieces(t.raw)){
      if(codey.test(p)&&(p.match(/[\u4e00-\u9fff]/g)||[]).length/p.length<.5)continue;
      if(noise.test(p))continue;const key=p;if(A.includes(p.replace(/\s+/g,'')))continue;
      const isDbg=/console\.|new Error|\.warn\(/.test(L[ln]);
      if(isDbg){if(!seen.has('d'+key)){seen.add('d'+key);debug.push([ln+1,p])}continue}
      const fn=funcAt(L,ln);if(!groups.has(fn))groups.set(fn,{first:ln+1,items:[],set:new Set()});
      const g=groups.get(fn);if(g.set.has(p))continue;g.set.add(p);g.items.push([ln+1,p])}}
  return {groups,debug}}
function scanHtml(f){const src=read(f).replace(/<script[\s\S]*?<\/script>/g,'').replace(/<style[\s\S]*?<\/style>/g,'').replace(/<!--[\s\S]*?-->/g,'');
  const out=[],seen=new Set();for(const p of pieces(src)){if(A.includes(p.replace(/\s+/g,''))||seen.has(p))continue;seen.add(p);out.push(p)}return out}
function scanCs(dir){const res=[];(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);
  if(e.isDirectory())walk(p);else if(e.name.endsWith('.cs')){const L=fs.readFileSync(p,'utf8').split('\n'),items=[],seen=new Set();
    L.forEach((l,i)=>{if(/\[(Tooltip|Header|ContextMenu|Obsolete)|Debug\.(Log|Warning|Error)|LogWarning|LogError|\bthrow\b|\bnew\s+\w*Exception/.test(l))return;const code=l.replace(/\/\/.*$/,'');const re=/"((?:[^"\\\n]|\\.)*)"/g;let m;
      while((m=re.exec(code))){const s=unesc(m[1]);if(cjk.test(s)&&!seen.has(s)){seen.add(s);items.push([i+1,s])}}});
    if(items.length)res.push([path.relative(dir,p).replace(/\\/g,'/'),items])}}})(dir);return res}
function jsonTexts(f){const o=JSON.parse(read(f)),out=[];(function w(x,k){if(/(^|\.)(_說明|_unused)/.test(k))return;if(typeof x==='string'){if(cjk.test(x)&&!A.includes(x.replace(/\s+/g,'')))out.push([k,x])}else if(x&&typeof x==='object')for(const kk in x)w(x[kk],k?k+'.'+kk:kk)})(o,'');return out}

const o=[];const P=s=>o.push(s);
P(`# 《Tune In》全部文字清單（v${ver}）`);
P(`> 自動產生：\`node textdump.cjs\`（改版後重跑就會更新）。`);
P(`> **A 部分**＝人工整理的 NPC 對話（誰說什麼，來自 \`NPC對話清單.md\`）。**B 部分**＝程式裡其餘全部玩家看得到的文字（自動掃描，已排除 A 已列過的句子）。`);
P(`> B 部分格式：粗體＝文字上方最近的函式名（只是定位用，可能不精準）；\`L數字\`＝行號（每次改版會變）；⟨變數⟩＝程式會代入名字或數字。`);
P(`> 不含：Unity 的 Inspector 提示與 Debug 訊息、設定檔裡的開發說明與已停用的舊聲音、Unity 場景／Prefab 裡直接寫在 TextMeshPro 上的字（要在 Unity 內另外查）、圖片裡的字。`);
P('');P('---');P('');P('# A. NPC 對話與聲音（人工整理）');P('');
P(partA.replace(/^# .*\n/,'').replace(/^## 目錄[\s\S]*?(?=\n## )/,''));
P('');P('---');P('');P('# B. 其餘全部文字（自動掃描）');P('');
let total=0;
for(const f of ['js/play.main.js','js/town3d.js']){const {groups,debug}=scanJs(f);
  P(`## B-${f==='js/play.main.js'?1:2}. ${f==='js/play.main.js'?'手機頁（js/play.main.js）':'3D 小鎮頁（js/town3d.js）'}`);P('');
  for(const [fn,g] of groups){P(`**${fn}**`);for(const [ln,p] of g.items){P(`- ${p}　\`L${ln}\``);total++}P('')}
  if(debug.length){P(`**開發除錯訊息（玩家看不到，只出現在主控台）**`);for(const [ln,p] of debug)P(`- ${p}　\`L${ln}\``);P('')}}
P('## B-3. 靜態頁面（play.html / town3d.html）');P('');
for(const f of ['play.html','town3d.html']){if(!fs.existsSync(path.join(ROOT,f)))continue;const a=scanHtml(f);if(a.length){P(`**${f}**`);a.forEach(x=>{P(`- ${x}`);total++});P('')}}
P('## B-4. 設定檔（ui_config.json / sound_spots.json 其餘欄位 / config.js）');P('');
for(const f of ['ui_config.json','sound_spots.json']){if(!fs.existsSync(path.join(ROOT,f)))continue;const a=jsonTexts(f);if(a.length){P(`**${f}**`);a.forEach(([k,x])=>{P(`- \`${k}\`：${x}`);total++});P('')}}
if(fs.existsSync(path.join(ROOT,'config.js'))){const a=extract(read('config.js')).flatMap(t=>pieces(t.raw)).filter(x=>!A.includes(x.replace(/\s+/g,'')));if(a.length){P('**config.js**');[...new Set(a)].forEach(x=>{P(`- ${x}`);total++});P('')}}
const cs=path.join(ROOT,'../../../../../Assets/Scripts');
P('## B-5. Unity（Assets/Scripts）');P('');
if(fs.existsSync(cs)){for(const [f,items] of scanCs(cs)){P(`**${f}**`);items.forEach(([ln,s])=>{P(`- ${s}　\`L${ln}\``);total++});P('')}}
else P('（找不到 Unity 專案資料夾，略過）');
fs.writeFileSync(path.join(ROOT,'全部文字清單.md'),o.join('\n'));
console.log('完成：B 部分共',total,'句；總行數',o.length);
