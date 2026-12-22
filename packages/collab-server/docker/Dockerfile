# The Editora sync server, from npm. Build: docker build -t editora-collab docker/
# Run:   docker run -p 1234:1234 -e EDITORA_COLLAB_SECRET=... -v editora-data:/data editora-collab
FROM node:22-alpine

ARG VERSION=latest
WORKDIR /app
# pg is only loaded when DATABASE_URL is set.
RUN npm install --omit=dev --no-audit --no-fund --no-update-notifier "@editora/collab-server@${VERSION}" pg@8 \
  && npm cache clean --force \
  && mkdir /data && chown node:node /data

USER node
ENV NODE_ENV=production PORT=1234 DATA_DIR=/data
VOLUME /data
EXPOSE 1234
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- "http://127.0.0.1:${PORT}/health" || exit 1
# SIGTERM (docker stop) saves every open room before exiting.
STOPSIGNAL SIGTERM
CMD ["node", "node_modules/@editora/collab-server/bin/editora-collab-server.js"]
