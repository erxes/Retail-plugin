# The POS hub, one per shop: what `pnpm image:pos-context` built on the host (the bundled hub,
# its deployed package and lockfile in .runtime-pos) and the till UI it serves. Build from the
# repo root: docker build -f pos/Dockerfile .

# libSQL is native: its production dependencies install here, for the image's platform, at the
# versions the deployed lockfile pins. The deploy drops the workspace's catalog, so the lockfile
# guides the install rather than freezing it; the dev dependencies (the retail API, bundled into
# dist) point at the host's checkout, so they go first. The deploy's pnpm-workspace.yaml also drops
# the workspace's minimumReleaseAgeExclude, so erxes' own packages are exempted again here, as in
# the root pnpm-workspace.yaml: a core release is installed the day it is published.
FROM node:26-bookworm-slim AS deps
WORKDIR /app
COPY .runtime-pos/ ./
RUN node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('package.json'));delete p.devDependencies;fs.writeFileSync('package.json',JSON.stringify(p))" \
  && printf "minimumReleaseAgeExclude:\n  - '@erxes/*'\n" >> pnpm-workspace.yaml \
  && rm -rf node_modules && npx -y pnpm@11.5.2 install --prod --no-frozen-lockfile --ignore-scripts

FROM node:26-bookworm-slim
# The runtime only runs node; npm and corepack bring their own dependencies (and advisories).
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
COPY --chown=node:node --from=deps /app/ ./
COPY --chown=node:node pos/ui/dist/ ./ui/
# The hub's SQLite file lives on a volume, so orders waiting to sync survive a new image.
RUN mkdir /data && chown node:node /data
VOLUME /data
ENV NODE_ENV=production PORT=3489 UI_DIR=/app/ui DATA_URL=file:/data/pos.db
USER node
EXPOSE 3489
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.mjs"]
