# syntax=docker/dockerfile:1
# The site and the redirections of the other domains. MODE=preview builds without the missing fields, closed to robots.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /site
COPY package.json site.config.json ./
COPY tools/build.mjs ./tools/
COPY tools/build ./tools/build
COPY content ./content
COPY assets ./assets
ARG MODE=production
RUN case "$MODE" in production) npm run -s build ;; preview) npm run -s preview ;; *) echo "MODE is production or preview" >&2; exit 1 ;; esac \
    && find dist/public -type f \( -name '*.html' -o -name '*.css' -o -name '*.txt' -o -name '*.xml' \) -exec gzip -9 -k -n {} +

FROM nginxinc/nginx-unprivileged:stable-alpine-slim@sha256:5d8bb9437d74a600ec5dbf90c035451c724dc33eac8d3a71078f6f8612c345f6
# Corrections published since that image.
USER root
# nginx comes from its own repository, whose signing key is in the image; its version is pinned there.
RUN . /etc/os-release \
    && apk add --no-cache --upgrade --repositories-file /dev/null -X "https://nginx.org/packages/alpine/v${VERSION_ID%.*}/main" nginx \
    && apk upgrade --no-cache
USER 101
COPY deploy/nginx.conf /etc/nginx/nginx.conf
COPY deploy/headers.conf /etc/nginx/site/
COPY --from=build /site/dist/pages.map /site/dist/forms.map /etc/nginx/site/
COPY --from=build /site/dist/public /srv/site
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
# The start scripts of the base image would write in a folder that is read-only.
ENTRYPOINT ["nginx", "-g", "daemon off;"]
