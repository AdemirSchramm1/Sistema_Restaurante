import json,collections,re,sys
routes=sys.argv[1].split(',')
def load(path):
    asyncout=collections.defaultdict(set); parts=collections.defaultdict(lambda: collections.defaultdict(int))
    for l in open(path):
        o=json.loads(l)
        if o.get('route') not in routes: continue
        if o['type']=='group' and o['kind']=='async':
            for f in o['outputs']: asyncout[o['route']].add(f)
        if o['type']=='part' and '/static/chunks/' in o['filename']:
            parts[o['route']][(o['filename'],o['source_path'])]+=o['size']
    res={}
    for r in routes:
        init=collections.defaultdict(int)
        for (fn,src),z in parts[r].items():
            if fn in asyncout[r]: continue
            s=src.replace('[project]/','')
            if 'node_modules' in s: s='nm:'+re.sub(r'.*node_modules/','',s).split('/')[0]
            init[s]+=z
        res[r]=init
    return res
b=load('graph-base.jsonl'); m=load('graph-main.jsonl')
for r in routes:
    bb,mm=b[r],m[r]; print(f'== {r}: base {sum(bb.values())/1024:.1f} kB, main {sum(mm.values())/1024:.1f} kB, diff {(sum(mm.values())-sum(bb.values()))/1024:+.1f} kB')
    keys=set(bb)|set(mm); d=sorted(((mm.get(k,0)-bb.get(k,0),k) for k in keys), key=lambda x:-abs(x[0]))
    for dv,k in d:
        if abs(dv)>=150: print(f'   {dv/1024:+6.1f} kB {"(novo) " if k not in bb else ""}{k[:95]}')
