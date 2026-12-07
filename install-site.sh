#!/bin/sh
# Run once with sudo: notes.pi-mole.com -> the pi-notes container (127.0.0.1:8094).
set -e
[ "$(id -u)" = 0 ] || { echo "run it with sudo"; exit 1; }
cat > /etc/caddy/sites-enabled/notes.caddy <<'C'
# Pi Notes: handwritten notebooks synced between devices (docker container pi-notes, ~me/pi-notes).
http://notes.pi-mole.com {
	reverse_proxy 127.0.0.1:8094
}
C
cfg=/etc/cloudflared/config.yml
cp "$cfg" "$cfg.bak-notes"
h=notes.pi-mole.com
if ! grep -q "hostname: $h\$" "$cfg"; then
  sed -i "s/^  - service: http_status:404/  - hostname: $h\n    service: http:\/\/localhost:80\n&/" "$cfg"
fi
cloudflared tunnel ingress validate --config "$cfg"
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl reload caddy
systemctl restart cloudflared
echo "notes.pi-mole.com is set up"
