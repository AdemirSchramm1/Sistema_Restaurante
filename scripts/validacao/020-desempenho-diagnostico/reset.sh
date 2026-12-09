#!/bin/bash
# reset.sh N : deixa exatamente N pedidos clonados abertos
P="docker exec sistema_restaurante-db-1 psql -U postgres -d restaurante"
$P -qc "update orders set status='DELIVERED', status_changed_at=now(), version=version+1 where number>=10000 and status in ('RECEIVED','PREPARING','READY')" 
$P -v n=$1 -f /clone.sql 2>&1 | grep -iE "error|RECEIVED|PREPARING|READY"
