#!/bin/sh
# Once, before the first `pnpm dev`: core's keys in dev/secrets, the stack's passwords in dev/.env,
# a fresh database with retail's role, and retail's .env to match. Files that exist stay as they are.
set -eu
dev="$(cd "$(dirname "$0")" && pwd)"
secrets="$dev/secrets"
stack="$dev/.env"
retail="$dev/../.env"
compose="docker compose -f $dev/compose.yml --env-file $stack"

mkdir -p "$secrets" && chmod 700 "$secrets"
[ -f "$secrets/core_signing_key.pem" ] || openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$secrets/core_signing_key.pem"
[ -f "$secrets/core_jwt_secret" ] || openssl rand -base64 48 | tr -d '\n' > "$secrets/core_jwt_secret"
[ -f "$secrets/core_encryption_key" ] || openssl rand -base64 48 | tr -d '\n' > "$secrets/core_encryption_key"

if [ ! -f "$stack" ]; then
  {
    echo "DATA_OWNER_PASSWORD=$(openssl rand -hex 16)"
    echo "DATA_APP_PASSWORD=$(openssl rand -hex 16)"
    echo "RETAIL_PLUGIN_SECRET=$(openssl rand -hex 24)"
    echo "RETAIL_DATA_PASSWORD=$(openssl rand -hex 16)"
  } > "$stack"
  chmod 600 "$stack"
  echo "wrote $stack"
fi

if [ -f "$retail" ]; then
  echo "$retail exists, left as is"
  exit 0
fi

value() { sed -n "s/^$1=//p" "$stack"; }

docker volume create "${POSTGRES_VOLUME:-retail-dev-postgres}" > /dev/null
$compose up -d --wait postgres
$compose run --rm core node dist/migrate.js
$compose run --rm --no-deps core node dist/plugin-role.js retail > /dev/null
echo "ALTER ROLE erxes_plugin_retail PASSWORD :'pw';" |
  $compose exec -T postgres psql -U erxes -d erxes -v ON_ERROR_STOP=1 -v pw="$(value RETAIL_DATA_PASSWORD)"

{
  echo "PORT=3399"
  echo "DATA_URL=postgres://erxes_plugin_retail:$(value RETAIL_DATA_PASSWORD)@127.0.0.1:5434/erxes"
  echo "CORE_URL=http://localhost:3400"
  echo "PLUGIN_SECRET=$(value RETAIL_PLUGIN_SECRET)"
  echo "PUBLIC_URL=http://localhost:3399"
  echo "UI_ENTRY_URL=http://localhost:3099/remoteEntry.js"
} > "$retail"
chmod 600 "$retail"
echo "wrote $retail"
