#!/usr/bin/env bash
# Builds the images, starts them and checks the container setup (#74). Needs
# Docker 28+, curl and python3 on the host. It uses its own compose project
# (spur-smoke) with a fake Claude token, and removes it with its volumes.
# No model is called. Needs openssl and ss too. Run from the repository root: docker/smoke.sh
set -euo pipefail
cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
listener=""
export SPUR_TOKEN_PATH="$tmp/claude-token" SPUR_HTTPS_PORT="${SMOKE_HTTPS_PORT:-18443}"
export SPUR_ALLOW_WEB_FETCH=false SPUR_EGRESS_BLOCK="" SPUR_IMPORT_PATH=import SPUR_MEMORY_LIMIT=2g
printf 'sk-ant-oat01-not-a-real-token\n' > "$SPUR_TOKEN_PATH"
chmod 444 "$SPUR_TOKEN_PATH"

# --env-file /dev/null: this installation's .env must not steer the test.
compose() { docker compose --env-file /dev/null -p spur-smoke "$@"; }
in_spur() { compose exec -T spur "$@"; }
step() { printf '\n== %s\n' "$*"; }
fail() { echo "  FAIL: $*" >&2; exit 1; }

cleanup() {
  status=$?
  [ -n "$listener" ] && kill "$listener" 2>/dev/null
  [ "$status" -ne 0 ] && compose logs --tail 50 >&2
  compose down -v --remove-orphans >/dev/null 2>&1
  rm -rf "$tmp"
  exit "$status"
}
trap cleanup EXIT

step 'build and start'
compose down -v --remove-orphans >/dev/null 2>&1
compose up -d --build --wait

token=$(compose logs --no-log-prefix spur | grep -A2 'Access token' | tail -n 1 | tr -d '[:space:]')
[ -n "$token" ] || fail 'no access token in the log'
origin="https://localhost:$SPUR_HTTPS_PORT"

step 'HTTPS and login through Caddy'
for _ in $(seq 30); do
  compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$tmp/root.crt" >/dev/null 2>&1 &&
    curl -fsS --cacert "$tmp/root.crt" -o /dev/null "$origin/login" 2>/dev/null && break
  sleep 1
done
code=$(curl -sS --cacert "$tmp/root.crt" -o /dev/null -w '%{http_code}' "$origin/")
[ "$code" = 303 ] || fail "without a login, / answered $code"
echo '  ok: nothing but the login page without a token'
curl -sS --cacert "$tmp/root.crt" -D "$tmp/headers" -o /dev/null -c "$tmp/jar" \
  -H "Origin: $origin" --data-urlencode "token=$token" "$origin/login"
grep -qi '^set-cookie: __Host-.*Secure' "$tmp/headers" || fail 'no secure session cookie'
grep -qi '^alt-svc:' "$tmp/headers" && fail 'HTTP/3 is advertised but its port is not published'
grep -qi '^strict-transport-security:' "$tmp/headers" && fail 'HSTS is sent with the local authority'
code=$(curl -sS --cacert "$tmp/root.crt" -b "$tmp/jar" -o /dev/null -w '%{http_code}' "$origin/")
[ "$code" = 200 ] || fail "signed in, / answered $code"
echo '  ok: signed in over HTTPS'

step 'hardening'
[ "$(in_spur id -u)" = 1000 ] || fail 'not running as uid 1000'
in_spur touch /app/probe 2>/dev/null && fail 'the root filesystem is writable'
in_spur grep -q '^CapEff:\s*0*$' /proc/self/status || fail 'the app has capabilities'
in_spur sh -c "tr '\0' '\n' < /proc/1/environ" | grep -q OAUTH_TOKEN && fail 'the server environment holds the token'
echo '  ok: non-root, read-only, no capabilities, token not in the server environment'
in_spur node -e "JSON.parse(require('fs').readFileSync('/etc/claude-code/managed-settings.json','utf8'))" ||
  fail 'the CLI cannot read its policy file'
echo '  ok: the CLI policy file is readable'
in_spur claude --version
in_spur resources/pandoc/pandoc-linux-x64 --version | head -n 1
cli_env=$(compose exec -T -e SPUR_CLAUDE_BIN=/usr/bin/env -e SOMETHING_ELSE=1 spur claude)
grep -q '^CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-not-a-real-token$' <<<"$cli_env" || fail 'the CLI did not get the token'
grep -qE '^(SOMETHING_ELSE|SPUR_|NOVEL_ENGINE_)' <<<"$cli_env" && fail 'the CLI got variables it should not have'
echo '  ok: the CLI gets the token and a short list of variables'

step 'book, DOCX and EPUB'
compose exec -T -e ORIGIN="$origin" -e TOKEN="$token" -e PHASE=create spur node - < docker/smoke-client.js

step 'network, page fetching off'
# A real listener on the host, so "cannot connect" means blocked and not just closed.
mkdir "$tmp/empty"
host_port="${SMOKE_HOST_PORT:-18999}"
(cd "$tmp/empty" && exec python3 -I -m http.server "$host_port" --bind 0.0.0.0 >/dev/null 2>&1) &
listener=$!
host_ip=$(hostname -I | awk '{print $1}')
bridge_ip=$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}')
curl -fs --retry 10 --retry-connrefused --retry-delay 1 -o /dev/null "http://$host_ip:$host_port/" || fail "the test listener did not start on $host_ip:$host_port"
echo "  ok: the host itself can reach $host_ip:$host_port"
net_check() { compose exec -T spur node - "$@" < docker/net-check.js; }
always_blocked=(
  "direct:$host_ip:$host_port" "direct:$bridge_ip:$host_port" direct:host.docker.internal:80
  direct:1.1.1.1:443 direct:example.com:443
  "proxy-refused:$host_ip:443" "proxy-refused:$bridge_ip:443" proxy-refused:127.0.0.1:443
  proxy-refused:spur:443 proxy-refused:api.anthropic.com:80
)
net_check "${always_blocked[@]}" proxy-refused:example.com:443 proxy-allowed:api.anthropic.com:443

step 'network, page fetching on'
SPUR_ALLOW_WEB_FETCH=true compose up -d --wait
export SPUR_ALLOW_WEB_FETCH=true
net_check "${always_blocked[@]}" proxy-allowed:example.com:443 proxy-allowed:api.anthropic.com:443
export SPUR_ALLOW_WEB_FETCH=false

step 'recreate the containers'
compose up -d --build --force-recreate --wait
compose exec -T -e ORIGIN="$origin" -e TOKEN="$token" -e PHASE=check spur node - < docker/smoke-client.js
echo '  ok: the access token still works'

step 'own hostname on its own address, certificate from files'
# What the home-network setup does (#94), with a made-up name, a loopback address
# and a self-signed certificate. The DuckDNS mode needs an account and is not run here.
lan_name=spur.test lan_ip=127.0.0.2
mkdir -m 755 "$tmp/certs"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$lan_name" -addext "subjectAltName=DNS:$lan_name" \
  -keyout "$tmp/certs/privkey.pem" -out "$tmp/certs/fullchain.pem" 2>/dev/null
chmod 644 "$tmp/certs/privkey.pem" "$tmp/certs/fullchain.pem"
lan() { SPUR_TLS=files SPUR_HOSTNAME=$lan_name SPUR_LAN_ADDRESS=$lan_ip SPUR_CERT_DIR="$tmp/certs" compose "$@"; }
lan up -d --wait
lan_origin="https://$lan_name:$SPUR_HTTPS_PORT"
curl_lan() { curl -sS --resolve "$lan_name:$SPUR_HTTPS_PORT:$lan_ip" --cacert "$tmp/certs/fullchain.pem" "$@"; }
curl_lan -o "$tmp/login.html" "$lan_origin/login"
grep -qi '<form' "$tmp/login.html" || fail "no login form on $lan_origin"
echo "  ok: $lan_origin serves the login page with the supplied certificate"
# AGPL section 13: the sign-in page links to the source of the running version.
grep -q 'href="https://github.com/Foozinator/novel-engine' "$tmp/login.html" || fail 'the login page has no source link'
echo '  ok: the login page links to the source'
# Caddy answers only for the configured name: any other name gets an empty page.
curl_lan -o "$tmp/other.html" -H 'Host: localhost' "$lan_origin/login"
grep -qi '<form' "$tmp/other.html" && fail 'a request for another host name got the login page'
echo '  ok: another host name gets nothing'
curl_lan -D "$tmp/lan-headers" -o /dev/null "$lan_origin/login"
grep -qi '^strict-transport-security: max-age=' "$tmp/lan-headers" || fail 'no HSTS with a supplied certificate'
grep -qi '^alt-svc:' "$tmp/lan-headers" && fail 'HTTP/3 is advertised but its port is not published'
echo '  ok: HSTS with a supplied certificate, no HTTP/3 advertised'
curl_lan -o /dev/null -c "$tmp/lan-jar" -H "Origin: $lan_origin" --data-urlencode "token=$token" "$lan_origin/login"
code=$(curl_lan -b "$tmp/lan-jar" -o /dev/null -w '%{http_code}' "$lan_origin/")
[ "$code" = 200 ] || fail "signed in on the new name, / answered $code"
echo '  ok: signed in on the new name'
curl_lan -b "$tmp/lan-jar" "$lan_origin/api/runtime" | grep -q '"sourceUrl":"https://' || fail 'the app was not told where its source is'
echo '  ok: the app knows where its source is'
bound=$(lan port caddy 443)
[ "$bound" = "$lan_ip:$SPUR_HTTPS_PORT" ] || fail "caddy is published on $bound, not $lan_ip:$SPUR_HTTPS_PORT"
others=$(lan ps --format '{{.Service}}={{.Ports}}' | grep -v '^caddy=' | grep -F -- '->' || true)
[ -z "$others" ] || fail "something besides caddy publishes a port: $others"
echo "  ok: only caddy publishes a port, on $bound"
listening=$(ss -Hltn "sport = :$SPUR_HTTPS_PORT" | awk '{print $4}')
[ "$listening" = "$lan_ip:$SPUR_HTTPS_PORT" ] || fail "the host listens on: $listening"
echo '  ok: nothing listens on IPv6 or on another address'

step 'failed logins are counted per device, not per proxy'
[ "$(in_spur printenv SPUR_TRUST_PROXY)" = true ] || fail 'the server is not told to read the client address Caddy forwards'
# From inside the container, as Caddy would call: two devices named by X-Forwarded-For.
throttle=$(compose exec -T -e ORIGIN="$lan_origin" -e TOKEN="$token" spur node - <<'JS'
const http = require('node:http');
const host = new URL(process.env.ORIGIN).host;
const post = (device, token) => new Promise((resolve, reject) => {
  const body = new URLSearchParams({ token }).toString();
  const req = http.request({ host: '127.0.0.1', port: 8420, method: 'POST', path: '/login',
    headers: { Host: host, Origin: process.env.ORIGIN, 'X-Forwarded-For': device, 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': body.length } },
    (res) => { res.resume(); resolve(res.statusCode); });
  req.on('error', reject);
  req.end(body);
});
(async () => {
  const noisy = [];
  for (let i = 0; i < 6; i++) noisy.push(await post('192.0.2.10', 'wrong'));
  console.log(noisy.join(' '), await post('192.0.2.10', 'wrong'), await post('192.0.2.20', process.env.TOKEN));
})();
JS
)
[ "$throttle" = '401 401 401 401 401 429 429 303' ] || fail "login throttle answered: $throttle"
echo '  ok: five wrong tokens from one device lock that device out, not the owner'
# Through Caddy for real. Loopback connections reach Caddy through Docker's userland proxy, so
# every source looks like the bridge gateway here and per-device separation can't be shown;
# what can be shown is that a forwarded-for header sent by the client does not dodge the throttle.
codes=
for i in 1 2 3 4 5 6; do
  codes="$codes $(curl_lan -o /dev/null -w '%{http_code}' -H "Origin: $lan_origin" --data-urlencode 'token=wrong' "$lan_origin/login")"
done
[ "${codes# }" = '401 401 401 401 401 429' ] || fail "wrong tokens through Caddy answered:$codes"
[ "$(curl_lan -o /dev/null -w '%{http_code}' -H "Origin: $lan_origin" -H 'X-Forwarded-For: 192.0.2.99' --data-urlencode "token=$token" "$lan_origin/login")" = 429 ] ||
  fail 'a forwarded-for header sent by the client got past the throttle'
echo '  ok: through Caddy, a client-supplied forwarded-for header does not dodge the throttle'

step 'back to the defaults'
compose up -d --wait

step 'passed'
