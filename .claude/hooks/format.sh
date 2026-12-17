#!/usr/bin/env bash
# Formate le fichier front modifié. Le Java est formaté en fin de tâche et vérifié en CI.
source "$CLAUDE_PROJECT_DIR/.claude/hooks/lib.sh"
f=$(file_path)
case "$f" in
  */parkyn-web/*.ts|*/parkyn-web/*.html|*/parkyn-web/*.css|*/parkyn-web/*.scss)
    cd "$CLAUDE_PROJECT_DIR/parkyn-web" && npx prettier --write "$f" >/dev/null 2>&1 ;;
esac
exit 0