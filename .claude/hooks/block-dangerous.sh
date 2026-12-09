#!/bin/bash
cmd=$(jq -r '.tool_input.command')
if echo "$cmd" | grep -Eq 'git push|rm -rf|flyway.*clean|docker system prune'; then
  echo "Commande interdite : demande à Franck." >&2; exit 2
fi