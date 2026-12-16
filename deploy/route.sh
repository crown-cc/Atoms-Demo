#!/usr/bin/env bash
# Run over SSH. Only edit the marked block, preserving the bind-mounted inode.
set -euo pipefail
cd /opt/atoms-demo
exec 9>/opt/pinly/.deploy.lock
flock -w 60 9
gateway=pinly-gateway-1
file=/opt/pinly/deploy/infrastructure/Caddyfile
edge=atoms-demo-edge
case "$1" in
  add)
    docker network inspect "$edge" >/dev/null 2>&1 || docker network create --internal "$edge"
    for container in "$gateway" atoms-demo-gateway-1; do
      if ! docker network inspect -f '{{range .Containers}}{{println .Name}}{{end}}' "$edge" | grep -Fxq "$container"; then
        docker network connect "$edge" "$container"
      fi
    done
    docker exec "$gateway" wget -qO- http://atoms-demo-gateway-1/api/health
    ;;
  remove) ;;
  *) exit 2;;
esac
# A file bind mount can still point to a previous inode after Pinly releases.
docker exec "$gateway" cat /etc/caddy/Caddyfile | sed '/^# BEGIN atoms-demo$/,/^# END atoms-demo$/d' > Caddyfile.mounted
cp "$file" Caddyfile.before
sed '/^# BEGIN atoms-demo$/,/^# END atoms-demo$/d' "$file" > Caddyfile.next
cmp Caddyfile.mounted Caddyfile.next
if [[ "$1" = add ]]; then
  if grep -Fq atoms-demo.odddh.xin Caddyfile.next; then echo 'Domain already configured'; exit 1; fi
  cat >>Caddyfile.next <<'SITE'
# BEGIN atoms-demo
atoms-demo.odddh.xin {
  header X-Robots-Tag "noindex, nofollow"
  reverse_proxy atoms-demo-gateway-1:80 {
    flush_interval -1
  }
}
# END atoms-demo
SITE
fi
active=$(docker exec "$gateway" wget -qO- http://127.0.0.1:2019/config/apps/http/servers/)
if ! cmp -s Caddyfile.next "$file" || { [[ "$1" = add ]] && [[ "$active" != *atoms-demo.odddh.xin* ]]; } || { [[ "$1" = remove ]] && [[ "$active" = *atoms-demo.odddh.xin* ]]; }; then
  docker exec -i "$gateway" caddy validate --adapter caddyfile --config - <Caddyfile.next
  cat Caddyfile.next > "$file"
  if ! docker exec -i "$gateway" caddy reload --adapter caddyfile --config - < "$file"; then
    cat Caddyfile.before > "$file"
    docker exec -i "$gateway" caddy reload --adapter caddyfile --config - < "$file"
    exit 1
  fi
fi
if [[ "$1" = remove ]] && docker network inspect "$edge" >/dev/null 2>&1; then
  for container in "$gateway" atoms-demo-gateway-1; do
    if docker network inspect -f '{{range .Containers}}{{println .Name}}{{end}}' "$edge" | grep -Fxq "$container"; then
      docker network disconnect "$edge" "$container"
    fi
  done
  docker network rm "$edge"
fi
