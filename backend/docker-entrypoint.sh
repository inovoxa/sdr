#!/bin/sh
set -e

# Docker secrets: para cada env VAR_FILE apontando p/ um arquivo (ex.: secret
# montado em /run/secrets/...), exporta VAR com o conteúdo. Mantém o segredo
# fora do yaml e da config do serviço — só materializado em runtime.
for var_file in $(env | grep '_FILE=' | cut -d= -f1); do
  file=$(printenv "$var_file")
  var="${var_file%_FILE}"
  if [ -f "$file" ]; then
    export "$var=$(cat "$file")"
  fi
done

echo "[SDR] Aguardando banco de dados..."
until npx prisma db push --accept-data-loss 2>/dev/null; do
  echo "[SDR] Banco indisponível, tentando novamente em 3s..."
  sleep 3
done

echo "[SDR] Banco pronto. Iniciando servidor..."
exec "$@"
