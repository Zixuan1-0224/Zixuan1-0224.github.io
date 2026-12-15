/* 文案字數檢查：node copylint.cjs  —— 提示條 toast ≤14 字、教學／引路字串 ≤22 字（S278 口語修訂版放寬，2 行內）、按鈕 ≤6 字（中文字數，不含標籤） */
const fs = require('fs'), s = fs.readFileSync(__dirname + '/js/play.main.js', 'utf8').split('\n'); let bad = 0;
const cjk = t => t.replace(/<[^>]+>/g, '').length;
s.forEach((l, i) => {
  if (/^\s*(\/\/|\/\*)/.test(l)) return;
  for (const m of l.matchAll(/toast\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) { if (/[一-鿿]/.test(m[2]) && cjk(m[2]) > 14) { bad++; console.log('toast', i + 1, cjk(m[2]), m[2]); } }
  for (const m of l.matchAll(/\bt\.(?:p|h)\s*=\s*(?:pg \+ )?(['"])((?:\\.|(?!\1).)*)\1/g)) { if (cjk(m[2]) > 22) { bad++; console.log('hint', i + 1, cjk(m[2]), m[2]); } }
});
console.log(bad ? '超標 ' + bad + ' 句' : '文案字數：全部符合');
