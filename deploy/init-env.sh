#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)

cd "$ROOT_DIR"

if [ -f .env ]; then
  echo ".env already exists; leaving it unchanged."
  exit 0
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required to generate LITELLM_MASTER_KEY." >&2
  exit 1
fi

cp .env.production.example .env
SECRET="sk-$(openssl rand -hex 24)"
sed -i "s|^LITELLM_MASTER_KEY=.*|LITELLM_MASTER_KEY=$SECRET|" .env
chmod 600 .env

echo "Created .env with a generated LITELLM_MASTER_KEY."
echo
echo "Next:"
echo "  1. Fill OPENCODE_API_KEY (and any other provider keys) in .env."
echo "  2. Run: docker compose -f docker-compose.prod.yml --env-file .env pull app"
echo "  3. Run: docker compose -f docker-compose.prod.yml --env-file .env up -d"
echo
echo "For an existing Nginx host, install deploy/nginx/zheta.asterki.xyz.conf"
echo "and point zheta.asterki.xyz at this server."
