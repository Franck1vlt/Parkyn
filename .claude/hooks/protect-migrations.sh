#!/usr/bin/env bash
# Sans jq (absent de Git Bash) : extrait "file_path" et convertit les \\ Windows en /
cd "$CLAUDE_PROJECT_DIR" || exit 0
source "$CLAUDE_PROJECT_DIR/.claude/hooks/lib.sh"
f=$(file_path)
case "$f" in
  */db/migration/*.sql)
    if git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
      echo "Migration Flyway déjà commitée : crée une nouvelle migration V<n+1>." >&2
      exit 2
    fi
    ;;
esac
exit 0