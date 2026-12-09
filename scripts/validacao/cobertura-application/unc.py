import json,sys
d=json.load(open(sys.argv[1]))
for f,v in sorted(d.items()):
  n=f.replace('/tmp/med/','')
  if '/schema/' in n or n.endswith('-input.ts'): continue
  ul=sorted({v['statementMap'][k]['start']['line'] for k,c in v['s'].items() if c==0})
  ub=[]
  for k,cs in v['b'].items():
    for i,c in enumerate(cs):
      if c==0:
        loc=v['branchMap'][k]['loc'] if not v['branchMap'][k]['locations'][i].get('start',{}).get('line') else v['branchMap'][k]['locations'][i]
        ub.append(loc['start']['line'])
  uf=[v['fnMap'][k]['name']+'@'+str(v['fnMap'][k]['loc']['start']['line']) for k,c in v['f'].items() if c==0]
  if ul or ub or uf: print(n,'\n  lines',ul,'\n  branches',sorted(set(ub)),'\n  fns',uf)
