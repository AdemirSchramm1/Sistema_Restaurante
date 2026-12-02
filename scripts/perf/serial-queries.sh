#!/bin/bash
# Profundidade de um carregamento: as consultas de cada conexão (pid), em ordem. Precisa de
# log_statement = all. Uso: scripts/perf/serial-queries.sh <arquivo do cookie> <tela> [base]
since=$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)
curl -s -o /dev/null -H "Cookie: $(cat $1)" "${3:-http://localhost:3000}$2" ${4:+"${@:4}"}
sleep 0.8
docker logs --since $since sistema_restaurante-db-1 2>&1 | grep -E "LOG:  (statement|execute)" | sed -E 's/^[^[]*\[([0-9]+)\] LOG:  (statement|execute[^:]*): /\1 /' | cut -c1-110 | awk '{pid=$1; $1=""; c[pid]++; print pid, c[pid], $0}' | sort -s -k1,1n | awk '{print}' 
