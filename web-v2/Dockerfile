FROM node:26-alpine AS deps

RUN apk add --no-cache git openssh-client

# Mirror the dev-box two-level layout (kob/kobbler/web-v2 and kob/koblibs) so the
# "file:../../koblibs" path in package.json resolves for npm. `npm install`
# (rather than `npm ci`) is used because platform-specific optional deps
# (lightningcss, etc.) aren't fully resolved in the lockfile.
COPY --from=koblibs . /src/koblibs
WORKDIR /src/mono/web-v2
COPY package.json package-lock.json ./
# postinstall copies jassub's runtime files into static/
COPY scripts ./scripts
RUN --mount=type=cache,target=/root/.npm npm install

FROM deps AS dev

COPY . .
COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
EXPOSE 5196
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

FROM deps AS builder

COPY --from=settings-catalog catalog.json /src/mono/api/settings/catalog.json
COPY . .
RUN npm run build

FROM nginx:1.31.11-alpine AS prod
LABEL org.opencontainers.image.source="https://github.com/Kobbler-Media/kobbler"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /src/mono/web-v2/build /usr/share/nginx/kobbler
EXPOSE 80
