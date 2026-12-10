#!/usr/bin/env bash
# Backup lógico extra, fora do Neon (docs/sistema/07-operacao.md, seção 3).
#
#   scripts/operacao/backup.sh <pasta-de-saída>
#
# Ambiente:
#   BACKUP_DATABASE_URL   produção com o papel dono (de preferência o compute só de leitura).
#   BACKUP_AGE_RECIPIENT  chave pública do age (age1...). Sem ela o arquivo sai sem criptografia,
#                         o que só vale para teste local; a CI recusa.
#
# Gera, na pasta:
#   <nome>.dump(.age)  pg_dump no formato custom, cifrado com age
#   <nome>.inicio      hora UTC do início do dump (o dump é uma foto do banco nesse instante)
# e imprime o nome. O pg_dump é o da imagem postgres:17, a mesma versão do Neon (ADR 0002).
set -euo pipefail

out=${1:?Uso: backup.sh <pasta-de-saída>}
: "${BACKUP_DATABASE_URL:?Defina BACKUP_DATABASE_URL}"
mkdir -p "$out"
out=$(cd "$out" && pwd)

name="restaurante-$(date -u +%Y-%m-%dT%H%MZ)"
date -u +%Y-%m-%dT%H:%M:%SZ > "$out/$name.inicio"

# A URL vai por variável de ambiente, nunca na linha de comando (não aparece em `ps` nem no log).
docker run --rm --network host -e BACKUP_DATABASE_URL postgres:17 \
  sh -c 'pg_dump --format=custom --compress=9 --dbname="$BACKUP_DATABASE_URL"' > "$out/$name.dump"

# O arquivo tem de ser legível pelo pg_restore e trazer as tabelas de negócio.
docker run --rm -v "$out:/b:ro" postgres:17 pg_restore --list "/b/$name.dump" > "$out/$name.lista"
for table in restaurants orders table_tabs tab_payments stock_movements stock_balances audit_log; do
  grep -q "TABLE DATA public $table " "$out/$name.lista" || {
    echo "Backup sem os dados da tabela $table" >&2
    exit 1
  }
done
rm "$out/$name.lista"

if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  age --recipient "$BACKUP_AGE_RECIPIENT" --output "$out/$name.dump.age" "$out/$name.dump"
fi

echo "$name"
