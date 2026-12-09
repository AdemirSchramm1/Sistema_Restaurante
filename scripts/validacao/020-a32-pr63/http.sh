#!/usr/bin/env bash
# Item 5: tempo do GET /api/tela/carimbo (mediana de 15, time_total) com o banco direto, a 5 ms e a 20 ms.
# Uso (da raiz do repositório, depois do pnpm build): /tmp/a32v/http.sh <banco> <id da conta aberta>
set -u
db=$1; tab=$2; out=/tmp/a32v/http-$db.txt; : > $out
pids=()
for spec in "3000 5432" "3001 5441" "3002 5442"; do
  set -- $spec
  DATABASE_URL=postgres://app_login:app_login@localhost:$2/$db PORT=$1 nohup pnpm start -p $1 > /tmp/a32v/start-$1.log 2>&1 &
done
for p in 3000 3001 3002; do for i in $(seq 60); do curl -s -o /dev/null localhost:$p && break; sleep 1; done; done
for p in 3000 3001 3002; do
  echo "## $db porta $p ($([ $p = 3000 ] && echo direto || ([ $p = 3001 ] && echo 5 ms || echo 20 ms)))" >> $out
  METRIC=time_total BASE_URL=http://localhost:$p scripts/perf/ttfb.sh /tmp/a32v/cookie-$db.txt \
    "/api/tela/carimbo?tela=cozinha" "/api/tela/carimbo?tela=garcom" "/api/tela/carimbo?tela=lancar" \
    "/api/tela/carimbo?tela=caixa" "/api/tela/carimbo?tela=conta&id=$tab" >> $out
done
curl -s -H "Cookie: $(cat /tmp/a32v/cookie-$db.txt)" "localhost:3000/api/tela/carimbo?tela=caixa" >> $out; echo >> $out
pkill -f next-server; pkill -f "next start"; sleep 2
cat $out
