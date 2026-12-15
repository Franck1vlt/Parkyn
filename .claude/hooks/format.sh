#!/usr/bin/env bash
# Formate le fichier front modifié. Le Java est formaté en fin de tâche et vérifié en CI.
f=$(sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
f="${f//\\\\//}"; f="${f//\\//}"
case "$f" in
  */parkyn-web/*.ts|*/parkyn-web/*.html|*/parkyn-web/*.css|*/parkyn-web/*.scss)
    cd "$CLAUDE_PROJECT_DIR/parkyn-web" && npx prettier --write "$f" >/dev/null 2>&1 ;;
esac
exit 0