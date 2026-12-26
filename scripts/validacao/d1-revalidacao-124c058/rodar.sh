#!/usr/bin/env bash
cd /home/user/Sistema_Restaurante
export TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
SUM=/tmp/d14/summary.tsv
run() { name="$1"; shift; log="/tmp/d14/$(echo "$name" | tr ' :/' '___').log"
  s=$(date +%s); st=$(date -u +%H:%M:%S); env "$@" > "$log" 2>&1; rc=$?; e=$(date +%s)
  printf "%s\t%s\t%s\t%ss\n" "$name" "$rc" "$st" "$((e-s))" >> $SUM; }
E2EENV=(DATABASE_MIGRATION_URL=postgres://postgres:postgres@localhost:5432/restaurante DATABASE_URL=postgres://app_login:app_login@localhost:5432/restaurante BETTER_AUTH_SECRET=segredo-da-ci-com-mais-de-trinta-e-dois-caracteres BETTER_AUTH_URL=http://localhost:3000 MAILER=file MAIL_DIR=.mail MENU_PHOTOS=file MENU_PHOTO_DIR=.menu-photos ERROR_REPORTER=file ERROR_DIR=.errors)
freshdb() { docker exec sistema_restaurante-db-1 psql -U postgres -d postgres -qc "drop database if exists restaurante with (force)" -c "create database restaurante" >/dev/null
  env "${E2EENV[@]}" pnpm db:migrate >/dev/null && env "${E2EENV[@]}" pnpm db:dev-login >/dev/null && env "${E2EENV[@]}" pnpm db:ci-settings >/dev/null; }
case "$1" in
 static) run "format:check" pnpm format:check; run lint pnpm lint; run typecheck pnpm typecheck; run "test:unit" pnpm test:unit ;;
 integ) run "test:integration" pnpm test:integration
   for g in menu cash staff billing stock orders audit comandas access monitoring; do run "test:$g" pnpm test:$g; done ;;
 mut) run "test:mutation" pnpm test:mutation ;;
 browser) rm -rf .next; run build "${E2EENV[@]}" pnpm build
   freshdb; run "test:e2e" "${E2EENV[@]}" NODE_OPTIONS="--require /tmp/axehook/hook.cjs" AXE_LOG=/tmp/axehook/e2e.jsonl E2E_START="pnpm start" pnpm test:e2e
   freshdb; run "test:screens" "${E2EENV[@]}" PATH=/tmp/axehook/bin:$PATH pnpm test:screens ;;
esac
echo "fase $1 fim $(date -u +%T)" >> $SUM
