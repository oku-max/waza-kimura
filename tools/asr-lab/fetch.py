# 2026-12-10 に作った書き起こし（50件）を AssemblyAI から取り直す。音声は要らない。
# 使い方: LAB=<作業場所> NODE は不要。python3 tools/asr-lab/fetch.py
# 鍵はプロキシのシークレットが付ける（環境「waza-kimura」）。srt も一緒に取る（Haiku の後直し用）。
import json,os,urllib.request
LAB=os.environ.get('LAB','./asr-out'); os.makedirs(LAB+'/out',exist_ok=True)
ids=json.load(open(os.path.join(os.path.dirname(__file__),'ids.json')))
def get(u):
  return urllib.request.urlopen(urllib.request.Request(u,headers={'authorization':os.environ.get('ASSEMBLYAI_API_KEY','x')})).read()
for n,v in ids.items():
  for c,tid in v['transcripts'].items():
    j=json.loads(get(f'https://api.assemblyai.com/v2/transcript/{tid}'))
    open(f'{LAB}/out/{n}.{c}.txt','w').write(j.get('text') or '')
    open(f'{LAB}/out/{n}.{c}.srt','wb').write(get(f'https://api.assemblyai.com/v2/transcript/{tid}/srt'))
    print(n,c,j['status'])
