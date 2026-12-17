#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
repo="$PWD"
[[ "$(node -v)" = "v$(cat .nvmrc)" ]]
out=${1:?output directory}
mkdir -p "$out"
out=$(cd "$out" && pwd)
# macOS mktemp defaults to /var/folders (/var -> /private/var symlink), which corrupts
# `pnpm deploy --legacy` bin linking (EACCES mkdir /private/var/...). Use a $HOME temp dir.
work=$(mktemp -d "$HOME/.atoms-build.XXXXXX")
trap 'rm -rf "$work"' EXIT
export COPYFILE_DISABLE=1 NEXT_TELEMETRY_DISABLED=1
tar --exclude=node_modules --exclude=dist --exclude=.next --exclude='.env*' --exclude='*.tsbuildinfo' -cf - apps packages package.json pnpm-lock.yaml pnpm-workspace.yaml | tar -xf - -C "$work"
cd "$work"
pnpm install --frozen-lockfile --prefer-offline
pnpm build
pnpm --filter @atoms/backend deploy --legacy --prod "$out/api"
cp "$repo/deploy/react-smoke.mjs" "$out/api/react-smoke.mjs"
cp -R apps/web/.next/standalone "$out/web"
cp -R apps/web/.next/static "$out/web/apps/web/.next/static"
