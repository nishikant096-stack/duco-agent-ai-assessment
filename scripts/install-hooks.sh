#!/usr/bin/env bash
# Activates the repo's git hooks (semantic commit check + "no direct push to main").
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
chmod +x scripts/hooks/*
git config core.hooksPath scripts/hooks
echo "Git hooks installed (core.hooksPath=scripts/hooks)."
