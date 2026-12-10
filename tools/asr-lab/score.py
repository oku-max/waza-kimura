import re,unicodedata,sys
import os
S=os.environ.get('LAB','./asr-out')+'/'
CF=sys.argv[1:] or ['base','lang','prompt','kt','both']
def norm(t,ja):
  t=unicodedata.normalize('NFKC',t).lower()
  if not ja: t=re.sub(r"\b(uh|um)\b",'',t)
  return re.sub(r'[\W_]','',t)
def d(a,b):
  p=list(range(len(b)+1))
  for i in range(1,len(a)+1):
    c=[i]
    for j in range(1,len(b)+1): c.append(min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!=b[j-1])))
    p=c
  return p[-1]
for grp,names in [('日本語・考える組',['j08q2','j04q1']),('日本語・確かめる組',['j08q5','j09q3','j09q5']),('英語・考える組',['e409','e502']),('英語・確かめる組',['e304','e310','e402'])]:
  ja=grp.startswith('日'); print(grp)
  for c in CF:
    E=L=0; per=[]
    for n in names:
      r=norm(open(S+f'ref/{n}.txt').read(),ja); h=norm(open(S+f'out/{n}.{c}.txt').read(),ja)
      e=d(r,h); E+=e; L+=len(r); per.append(f'{n}:{e}')
    print(f'  {c:7}{100*E/L:5.2f}%  誤り{E:3d}/{L}字  {" ".join(per)}')
