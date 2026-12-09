#!/bin/bash
f=$(jq -r '.tool_input.file_path')
case "$f" in
  *.java) ./mvnw -q spotless:apply ;;
  *.ts|*.html|*.scss) npx prettier --write "$f" ;;
esac