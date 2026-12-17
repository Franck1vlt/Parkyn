export CLAUDE_PROJECT_DIR="$PWD"
f="$PWD/parkyn-api/src/main/java/app/parkyn/security/SecurityConfig.java"
test_hook() {
  printf '{"tool_input":{"file_path":"%s"}}' "$f" | bash .claude/hooks/ask-security-decision.sh
  echo "[code $?]"
}

# A. Sans marqueur : une question est posée
rm -rf .claude/state; test_hook

# B. Marqueur pour la branche courante : rien ne sort
mkdir -p .claude/state
printf '%s\nTâche : test\n' "$(git branch --show-current)" > .claude/state/approved-task.md
test_hook

# C. Marqueur d'une autre branche : la question revient
printf 'feat/autre-tache\n' > .claude/state/approved-task.md; test_hook

# D. Fin de ligne Windows : rien ne sort, grâce à tr -d '\r'
printf '%s\r\n' "$(git branch --show-current)" > .claude/state/approved-task.md; test_hook

rm -rf .claude/state