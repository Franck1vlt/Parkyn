#!/bin/bash
cd "$CLAUDE_PROJECT_DIR" || exit 0
if ! ./mvnw -q test > /tmp/test.log 2>&1; then
  tail -30 /tmp/test.log >&2; exit 2
fi