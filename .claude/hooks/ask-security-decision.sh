#!/usr/bin/env bash
# Sans jq (absent de Git Bash) : extrait "file_path" et convertit les \\ Windows en /
# Fichiers sensibles (sécurité, accès, infra, dépendances) : force une validation de Franck avant l'édition.
f=$(sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
f="${f//\\\\//}"
f="${f//\\//}"
lower=$(printf '%s' "$f" | tr '[:upper:]' '[:lower:]')

category=""
case "$lower" in
  */app/parkyn/security/*|*/app/parkyn/tenant/*) category="sécurité backend (authentification, autorisations, multi-tenant, limitation de débit)" ;;
  */db/migration/*.sql) category="schéma de base ou catalogue de permissions (migration Flyway)" ;;
  */application*.properties|*/application*.yml) category="configuration de l'API (secrets, JWT, CORS, cookies, proxys de confiance)" ;;
  */nginx/*|*/docker-compose*.yml|*/dockerfile*|*/.env.example) category="infrastructure et exposition réseau" ;;
  */pom.xml|*/package.json) category="dépendances du projet" ;;
  */parkyn-web/src/app/*auth*|*/parkyn-web/src/app/*guard*|*/parkyn-web/src/app/*interceptor*|*/parkyn-web/src/environments/*) category="sécurité frontend (session, tokens, guards, interceptors, environnements)" ;;
  */authorizationmatrixtest*) category="matrice de tests d'autorisation" ;;
esac

marker="$CLAUDE_PROJECT_DIR/.claude/state/approved-task.md"
branch=$(git -C "$CLAUDE_PROJECT_DIR" branch --show-current)
if [ -n "$category" ] && [ -f "$marker" ] \
   && [ "$(head -n 1 "$marker" | tr -d '\r')" = "$branch" ]; then
  exit 0 
fi

if [ -n "$category" ]; then
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"Décision de sécurité ou d architecture : %s. Fichier : %s. Franck décide, pas Claude."}}\n' "$category" "$f"
fi
exit 0
