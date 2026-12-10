import json,sys,re,subprocess,os
S='/tmp/claude-0/s/625137063437/scratchpad'
C={n:[None,v['lang'],v['title']] for n,v in json.load(open(os.path.join(os.path.dirname(__file__),'ids.json'))).items()}  # 音声の Drive の id は片付け済み
PR="Martial arts (Brazilian jiu-jitsu) instructional video. An instructor explains and demonstrates techniques to the camera, naming positions, grips and body parts."
env=dict(os.environ,OUT=S+'/out/',NODE_USE_ENV_PROXY='1')
procs=[]
for cfg in sys.argv[1:]:
  for n,(fid,lang,title) in C.items():
    if os.path.exists(f'{S}/out/{n}.{cfg}.txt'): continue
    p={'language_detection':True} if cfg=='base' else {'language_code':lang}
    if cfg in('prompt','both'): p['prompt']=PR
    if cfg in('kt','both'): p['keyterms_prompt']=[w.strip() for w in re.split(r'[、,，（）()]| vs | - ',title) if len(w.strip())>1]
    url=f'https://drive.usercontent.google.com/download?id={fid}&export=download&confirm=t'
    procs.append(subprocess.Popen(['node','tools/asr-lab/aai.mjs',url,n,cfg,json.dumps(p,ensure_ascii=False)],cwd='/home/user/waza-kimura',env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True))
for pr in procs: print(pr.communicate()[0].strip())
