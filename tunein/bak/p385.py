import sys
R=sys.argv[1]
def patch(f,pairs):
    s=open(R+'/'+f,'rb').read().decode('utf-8')
    for a,b,n in pairs:
        assert s.count(a)==n,(f,a[:70],s.count(a)); s=s.replace(a,b)
    open(R+'/'+f,'wb').write(s.encode('utf-8'))
# [S385] 手機白天調暗：清晨 ×.955、中午 ×.91、傍晚 ×.918、黃昏 ×.966；夜晚不變
patch('js/town3d.js',[
 ('[.009, -.027, -.204]','[-.036, -.071, -.240]',1),        # 清晨
 ('[.001, .069, .039]','[-.089, -.027, -.055]',2),          # 中午（9、15 點）
 ('[.07, .003, -.11]','[-.018, -.079, -.183]',1),           # 傍晚
 ('[-.114, -.169, -.279]','[-.144, -.197, -.304]',1),       # 黃昏
 ('/* [S384] 各時段校色（清晨／中午／傍晚／夜晚，和 Unity 公螢幕比色） */','/* [S384] 各時段校色（清晨／中午／傍晚／夜晚，和 Unity 公螢幕比色）；[S385] 白天手機再調暗約一成（覺得太亮／太暗改 TOD_GK：越負越暗） */',1),
])
patch('js/play.main.js',[("town3d.html?v=449","town3d.html?v=450",1)])
patch('play.html',[("CUR = 549","CUR = 550",1),("play.main.js?v=549","play.main.js?v=550",1)])
patch('town3d.html',[("town3d.js?v=405","town3d.js?v=406",1)])
patch('ver.json',[("549","550",1)])
