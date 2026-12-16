#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export COPYFILE_DISABLE=1
host=$(sed -n 's/^SERVER_HOST=//p' deploy/.env.production)
[[ "$host" =~ ^[a-zA-Z0-9.-]+$ ]]
remote=(ssh -o BatchMode=yes -o ConnectTimeout=12 "root@$host")
dc="cd /opt/atoms-demo && docker compose -p atoms-demo -f compose.server.yml"
route() { "${remote[@]}" "bash -s -- $1" < deploy/route.sh; }
case "${1:-}" in
  route) route add;;
  tunnel) exec ssh -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -N -L 127.0.0.1:18400:127.0.0.1:18400 "root@$host" ;;
  status) "${remote[@]}" "$dc ps";;
  down) route remove; "${remote[@]}" "$dc down";;
  up) "${remote[@]}" "$dc up -d --wait"; route add;;
  deploy)
    # macOS mktemp defaults to /var/folders, which breaks the release build below; use $HOME.
    work=$(mktemp -d "$HOME/.atoms-build.XXXXXX")
    trap 'rm -rf "$work"' EXIT
    out="$work/release"
    if [[ -n "${ATOMS_RELEASE_DIR:-}" ]]; then out="$ATOMS_RELEASE_DIR"; else bash deploy/build-release.sh "$out"; fi
    for target in api web; do
      docker build --platform linux/amd64 --pull=false -t "atoms-demo-$target:local" -f deploy/Dockerfile.release "$out/$target"
    done
    docker save atoms-demo-api:local atoms-demo-web:local | gzip -1 | "${remote[@]}" 'docker load'
    "${remote[@]}" 'umask 077; mkdir -p /opt/atoms-demo'
    tar -C deploy -czf - compose.server.yml Caddyfile | "${remote[@]}" 'tar -xzf - -C /opt/atoms-demo'
    node --input-type=module <<'JS' | "${remote[@]}" 'set -e; umask 077; cd /opt/atoms-demo; if ! test -s .env; then echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)" >.env; fi; cat >backend.env.next; test -s backend.env.next; mv backend.env.next backend.env'
import {parseEnv} from "node:util";
import {readFileSync} from "node:fs";
const env=parseEnv(readFileSync("apps/backend/.env","utf8"));
if(!env.DEEPSEEK_API_KEY || !(env.SEARCH_API_KEY||env.BOCHA_API_KEY))throw Error("缺少后端密钥");
for(const k of ["DEEPSEEK_API_KEY","DEEPSEEK_MODEL","DEEPSEEK_BASE_URL","SEARCH_PROVIDER","SEARCH_URL","SEARCH_API_KEY","BOCHA_API_KEY","AGENT_MAX_STEPS","AGENT_MAX_SEARCH_CALLS","AGENT_MAX_WRITE_ATTEMPTS","AGENT_TIMEOUT_MS","SEARCH_TIMEOUT_MS","SEARCH_CANDIDATE_LIMIT","SEARCH_RESULT_LIMIT","MAX_PROMPT_LENGTH","MAX_REQUESTS_PER_MINUTE","MAX_ACTIVE_RUNS","MAX_DAILY_RUNS","MAX_SESSION_DAILY_RUNS","SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","SUPABASE_ATTACHMENT_BUCKET","ATTACHMENT_LOCAL_DIR","ATTACHMENT_MAX_BYTES","ATTACHMENT_PROJECT_MAX_BYTES","ATTACHMENT_UPLOAD_CONCURRENCY","ATTACHMENT_READ_CHARS","DEEPSEEK_OCR_URL","ATTACHMENT_OCR_ENABLED"]){
 if(env[k])console.log(k+"="+JSON.stringify(env[k]).replaceAll("$","$$$$"));
}
JS
    "${remote[@]}" "$dc up -d --wait db && $dc run --rm --no-deps api node dist/migrate.js && $dc up -d && for i in \$(seq 1 30); do curl -fsS http://127.0.0.1:18400/api/health && break; sleep 2; done && curl -fsS http://127.0.0.1:18400/api/health && curl -fsS -o /dev/null http://127.0.0.1:18400/"
    route add
    ;;
  *) echo "usage: bash deploy/server.sh deploy|route|status|up|down|tunnel"; exit 2;;
esac
