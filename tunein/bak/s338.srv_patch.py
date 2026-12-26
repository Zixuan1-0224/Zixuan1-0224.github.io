import sys
p=sys.argv[1]; s=open(p,encoding='utf-8',newline='').read()
a="      else if (c0 && Math.hypot(c0.x - px, c0.z - pz) > 0.3) { c0.x = px; c0.z = pz; c0.v = (c0.v || 0) + 1; spotsSave(); }"
b="      /* [S338] 「看得到」只負責補建，不再覆蓋位置：兩支手機同時看到時會互相把聲音點拉回舊座標（搬位置一律走 /spot） */"
assert s.count(a)==1; open(p,'w',encoding='utf-8',newline='').write(s.replace(a,b))
