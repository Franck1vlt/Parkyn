#!/usr/bin/env bash
# Teste les hooks avec des entrées simulées. Usage : bash .claude/hooks/tests/run.sh
cd "$(dirname "$0")/../../.." || exit 1
export CLAUDE_PROJECT_DIR="$PWD"
H=.claude/hooks
fail=0

# check <nom> <code attendu> <json> <commande...>
check() {
  local name=$1 expected=$2 json=$3; shift 3
  printf '%s' "$json" | "$@" >/dev/null 2>&1
  local got=$?
  if [ "$got" = "$expected" ]; then echo "OK    $name"
  else echo "ÉCHEC $name (attendu $expected, obtenu $got)"; fail=1; fi
}
cmd()  { printf '{"tool_input":{"command":"%s"}}' "$1"; }
file() { printf '{"tool_input":{"file_path":"%s"}}' "$PWD/$1"; }

# block-dangerous.sh
check "down -v bloqué"         2 "$(cmd 'docker compose down -v')" bash $H/block-dangerous.sh
check "down simple autorisé"   0 "$(cmd 'docker compose down')"    bash $H/block-dangerous.sh
check "flyway clean bloqué"    2 "$(cmd './mvnw flyway:clean')"    bash $H/block-dangerous.sh
check "git push bloqué"        2 "$(cmd 'git push origin dev')"    bash $H/block-dangerous.sh
check "reset --hard bloqué"    2 "$(cmd 'git reset --hard HEAD')"  bash $H/block-dangerous.sh

# guard-agent-paths.sh
check "test-writer : pas de code"  2 "$(file parkyn-api/src/main/java/app/parkyn/X.java)"     bash $H/guard-agent-paths.sh tests
check "test-writer : tests ok"     0 "$(file parkyn-api/src/test/java/app/parkyn/XTest.java)" bash $H/guard-agent-paths.sh tests
check "code-writer : pas de tests" 2 "$(file parkyn-api/src/test/java/app/parkyn/XTest.java)" bash $H/guard-agent-paths.sh code
check "code-merger : docs ok"      0 "$(file docs/lots/lot-1a-checklist.md)"                  bash $H/guard-agent-paths.sh docs

# protect-migrations.sh
check "migration commitée protégée" 2 "$(file parkyn-api/src/main/resources/db/migration/V10__normalize_existing_emails.sql)" bash $H/protect-migrations.sh

# ask-security-decision.sh : sans marqueur, une question est attendue
out=$(file parkyn-api/src/main/java/app/parkyn/security/SecurityConfig.java | bash $H/ask-security-decision.sh)
case "$out" in *'"ask"'*) echo "OK    sécurité : question posée" ;; *) echo "ÉCHEC sécurité : pas de question"; fail=1 ;; esac

exit $fail