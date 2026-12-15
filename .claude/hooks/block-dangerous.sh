#!/usr/bin/env bash
# Bloque les commandes destructrices. Lit le JSON brut : pas besoin de jq.
input=$(cat)
patterns=(
  'git push'
  'rm -rf'
  'flyway[^"]*clean'
  'docker system prune'
  'docker[ -]compose[^"]*down[^"]*(-v|--volumes)'
  'docker volume (rm|prune)'
  'git reset --hard',
  'db/migration[^"]*\.sql'
)
for p in "${patterns[@]}"; do
  if printf '%s' "$input" | grep -Eq -- "$p"; then
    echo "Commande bloquée ($p) : demande à Franck." >&2
    exit 2
  fi
done
exit 0