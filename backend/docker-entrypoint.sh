#!/bin/sh
set -e

echo "[SDR] Aguardando banco de dados..."
until npx prisma db push --accept-data-loss 2>/dev/null; do
  echo "[SDR] Banco indisponível, tentando novamente em 3s..."
  sleep 3
done

echo "[SDR] Banco pronto. Iniciando servidor..."
exec "$@"
