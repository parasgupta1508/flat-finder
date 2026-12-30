#!/usr/bin/env bash
# Put web/dist on the gh-pages branch, which GitHub Pages serves. Build first: cd web && npm run build
set -euo pipefail
cd "$(dirname "$0")/.."
test -f web/dist/index.html && test -f web/dist/data/gov/news.json
tmp="$(mktemp -d)/pages"
git fetch -q origin gh-pages
git worktree add -q --detach "$tmp" origin/gh-pages
trap 'git worktree remove --force "$tmp"' EXIT
git -C "$tmp" rm -rq .
cp -r web/dist/. "$tmp"/
touch "$tmp/.nojekyll"
git -C "$tmp" add -A
if git -C "$tmp" diff --cached --quiet; then echo "nothing to publish"; exit 0; fi
git -C "$tmp" -c user.name=parasgupta1508 -c user.email=25431089+parasgupta1508@users.noreply.github.com commit -qm "Publish site $(date +%F)"
git -C "$tmp" push -q origin HEAD:gh-pages
echo "pushed $(git -C "$tmp" rev-parse --short HEAD)"
