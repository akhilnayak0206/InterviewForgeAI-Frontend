#!/usr/bin/env bash
# Usage: scripts/upload-screenshots.sh <name> <png>...
# Pushes PNGs to the orphan branch `pr-screenshots` under <name>/ and prints
# markdown image links to paste into the PR. Never touches your working branch.
set -euo pipefail
name="$1"; shift
repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)
tmp=$(mktemp -d)
trap 'git worktree remove --force "$tmp" 2>/dev/null || true' EXIT
git fetch -q origin pr-screenshots 2>/dev/null || true
if git show-ref -q refs/remotes/origin/pr-screenshots; then
  git worktree add -q "$tmp" origin/pr-screenshots --detach
else
  git worktree add -q --detach "$tmp"
  git -C "$tmp" checkout -q --orphan pr-screenshots
  git -C "$tmp" rm -rfq . 2>/dev/null || true
fi
mkdir -p "$tmp/$name"
for f in "$@"; do cp "$f" "$tmp/$name/"; done
git -C "$tmp" add -A
git -C "$tmp" commit -qm "screenshots: $name"
git -C "$tmp" push -q origin HEAD:pr-screenshots
sha=$(git -C "$tmp" rev-parse HEAD)
for f in "$@"; do
  b=$(basename "$f")
  echo "![${b%.png}](https://raw.githubusercontent.com/$repo/$sha/$name/$b)"
done
