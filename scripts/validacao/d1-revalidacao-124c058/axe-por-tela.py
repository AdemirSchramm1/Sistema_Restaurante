import json,sys,re,collections
from urllib.parse import urlparse
rows=[json.loads(l) for f in sys.argv[1:] for l in open(f)]
def norm(u):
    p=urlparse(u).path
    p=re.sub(r'[0-9a-f]{8}-[0-9a-f-]{27,}','[id]',p)
    p=re.sub(r'/convite/[^/]+','/convite/[token]',p); p=re.sub(r'/cardapio/[A-Za-z0-9_-]{16,}','/cardapio/[token]',p)
    p=re.sub(r'/lancar/[^/]+','/lancar/[mesa]',p)
    return p
c=collections.Counter(norm(r['url']) for r in rows)
print(len(rows),'chamadas;', sum(1 for r in rows if not (r['title'] or '').strip()),'sem título;', sum(1 for r in rows if r['docTitleViolation']),'com document-title')
for r in rows:
    if not (r['title'] or '').strip(): print('SEM TITULO', r['url'], r['t'])
for k,v in sorted(c.items()): print(v,k)
