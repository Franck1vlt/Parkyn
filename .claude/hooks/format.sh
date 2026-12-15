#!/bin/bash
cd "$CLAUDE_PROJECT_DIR" || exit 0
f=$(jq -r '.tool_input.file_path')
case "$f" in
  *.java) ./mvnw -q spotless:apply ;;
  *.ts|*.html|*.scss) npx prettier --write "$f" ;;
esac