import subprocess,re,functools
run=lambda *a: subprocess.run(a,capture_output=True,text=True).stdout
@functools.lru_cache(None)
def pr(c): return run('/tmp/pr.sh',c).strip() or '?'
mech=re.compile(r'newRestaurant\(|useTableTabs|useTabMode|seedMenu\(|^\s*import |^\s*\} from |^\s*[A-Za-z_]+,\s*$')
notes={
'tests/integration/cash/reconciliation-random.test.ts':'consultas do sorteio ganharam `order by` e um caso com planejador por índice; mesmas asserções de dinheiro (51374a0)',
'tests/screens/operations.spec.ts':'cozinha usa `tapAndSave` (espera o servidor gravar) antes de ir ao garçom (69af80f); desconto/cortesia novos (deb503e)',
'tests/integration/menu/photo-route.test.ts':'resposta de erro ganhou `message` pronta; asserção mais forte (exige código E mensagem) (ef4bf4e)',
'src/components/menu/upload-photo.test.ts':'cliente lê a mensagem pronta do servidor; 400 sem mensagem vira falha de envio (ef4bf4e)',
'src/components/menu/photo-field.test.tsx':'a falha do envio agora traz a mensagem pronta (tipo UploadResult); mesmo cenário e mesma tela de erro (ef4bf4e)',
'src/components/menu/new-product-form.test.tsx':'a falha do envio da foto traz a mensagem pronta; mesmo cenário (ef4bf4e)',
'src/components/menu/appearance-form.test.tsx':'a falha do envio do logo/capa traz a mensagem pronta; mesmo cenário (ef4bf4e)',
'src/components/ui/link.test.tsx':'mock do next/link passa target e onClick para o teste novo do menu sem internet (058b0fd)',
}
rows=[]
for f in open('/tmp/new99.txt').read().split():
    d=run('git','diff','-U0','22bb69f','origin/main','--',f).splitlines()
    rem=[l[1:] for l in d if l.startswith('-') and not l.startswith('---')]
    add=[l for l in d if l.startswith('+') and not l.startswith('+++')]
    real=[r for r in rem if r.strip() and not mech.search(r)]
    cs=run('git','log','--no-merges','--format=%h','22bb69f..origin/main','--',f).split()
    cp=', '.join(f"{c} ({pr(c)})" for c in reversed(cs))
    if f in notes: cls='Sim, intencional: '+notes[f]
    elif not rem: cls='Não (só acréscimo)'
    elif not real: cls='Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports)'
    else: cls='REVISAR'
    rows.append((f,cp,len(rem),len(add),cls))
with open('/mnt/project-files/validacao-testes-d1-2026-12-25/d12-outros-99.md','w') as o:
    o.write('| # | Arquivo | Commits (PR) | Linhas -/+ | Mudou o comportamento testado? |\n|---|---|---|---|---|\n')
    for i,(f,cp,r,a,cls) in enumerate(rows,1): o.write(f'| {i} | {f} | {cp} | -{r}/+{a} | {cls} |\n')
print(sum(1 for r in rows if r[4]=='REVISAR'), sum(1 for r in rows if r[4].startswith('Não (só a')), sum(1 for r in rows if 'preparo' in r[4]))
