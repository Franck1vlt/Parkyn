# Fonctions partagées par les hooks. Sans jq (absent de Git Bash).
file_path() {
  local f
  f=$(sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
  f="${f//\\\\//}"; f="${f//\\//}"
  printf '%s' "$f"
}