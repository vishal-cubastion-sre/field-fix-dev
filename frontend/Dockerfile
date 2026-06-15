FROM art.t3.daimlertruck.com:443/osprey-docker-local/node:18-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM art.t3.daimlertruck.com:443/osprey-docker-local/alpine:3.19 AS oauth2-downloader
ARG OAUTH2_PROXY_VERSION=7.4.0
RUN apk add --no-cache curl ca-certificates \
  && curl -fsSL -o /tmp/oauth2-proxy.tgz "https://github.com/oauth2-proxy/oauth2-proxy/releases/download/v${OAUTH2_PROXY_VERSION}/oauth2-proxy-v${OAUTH2_PROXY_VERSION}.linux-amd64.tar.gz" \
  && tar -xzf /tmp/oauth2-proxy.tgz -C /tmp \
  && mv "/tmp/oauth2-proxy-v${OAUTH2_PROXY_VERSION}.linux-amd64/oauth2-proxy" /oauth2-proxy
FROM art.t3.daimlertruck.com:443/osprey-docker-local/nginx:alpine
RUN mkdir -p /var/cache/nginx/client_temp \
             /var/cache/nginx/proxy_temp \
             /var/cache/nginx/fastcgi_temp \
             /var/cache/nginx/uwsgi_temp \
             /var/cache/nginx/scgi_temp \
    && chown -R nginx:nginx /var/cache/nginx \
    && chown -R nginx:nginx /var/log/nginx \
    && chown -R nginx:nginx /etc/nginx/conf.d \
    && touch /var/run/nginx.pid \
    && chown -R nginx:nginx /var/run/nginx.pid \
    && chown -R nginx:nginx /usr/share/nginx/html
COPY --from=oauth2-downloader /oauth2-proxy /usr/local/bin/oauth2-proxy
RUN chmod 755 /usr/local/bin/oauth2-proxy
COPY oauth2-proxy.cfg /etc/oauth2-proxy.cfg
RUN chmod 644 /etc/oauth2-proxy.cfg
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod 755 /docker-entrypoint.sh
# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html
# Runtime envsubst template outside web root — avoids dev Helm mounting a file at
# /usr/share/nginx/html/config.js (common) breaking cp/envsubst on every pod restart.
RUN mkdir -p /etc/fieldfix \
    && cp /usr/share/nginx/html/config.js /etc/fieldfix/config.js.template \
    && rm -f /usr/share/nginx/html/config.js \
    && chown nginx:nginx /etc/fieldfix/config.js.template \
    && chmod 644 /etc/fieldfix/config.js.template
# Copy nginx configs
COPY nginx-main.conf /etc/nginx/nginx.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
USER nginx
EXPOSE 8080
ENTRYPOINT ["/docker-entrypoint.sh"]

