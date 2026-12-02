#!/bin/bash
# Deixa exatamente N pedidos abertos no restaurante de exemplo, clonados de pedidos entregues
# (número >= 10000). Uso: scripts/perf/open-orders.sh 50
P="docker exec sistema_restaurante-db-1 psql -U postgres -d restaurante"
$P -qc "update orders set status='DELIVERED', status_changed_at=now(), version=version+1 where number>=10000 and status in ('RECEIVED','PREPARING','READY')" 
docker cp "$(dirname "$0")/clone-orders.sql" sistema_restaurante-db-1:/clone.sql
$P -v n=$1 -f /clone.sql 2>&1 | grep -iE "error|RECEIVED|PREPARING|READY"
