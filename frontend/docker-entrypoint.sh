#!/bin/sh
set -e
if [ -n "$OAUTH2_PROXY_OIDC_ISSUER_URL" ]; then
    export OAUTH2_PROXY_OIDC_ISSUER_URL=$(echo "$OAUTH2_PROXY_OIDC_ISSUER_URL" | sed 's/%22$//' | sed 's/"$//' | sed 's/^"//' | sed 's|/\.well-known/openid-configuration||g')
fi
oauth2-proxy --config /etc/oauth2-proxy.cfg &
export SSO_ENABLED="${SSO_ENABLED:-false}"
export VITE_API_URL="${VITE_API_URL:-}"
# Template lives outside /usr/share/nginx/html so a ConfigMap/volume on
# /usr/share/nginx/html/config.js cannot block startup (avoids cp/envsubst failures on restart).
CONFIG_JS_TEMPLATE="${CONFIG_JS_TEMPLATE:-/etc/fieldfix/config.js.template}"
if [ ! -r "$CONFIG_JS_TEMPLATE" ]; then
  CONFIG_JS_TEMPLATE=/usr/share/nginx/html/config.js
fi
envsubst '${VITE_API_URL} ${SSO_ENABLED}' \
  < "$CONFIG_JS_TEMPLATE" \
  > /tmp/config.js
exec nginx -g 'daemon off;'