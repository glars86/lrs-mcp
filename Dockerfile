FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.mjs bridge.mjs buyer.mjs workflows.mjs catalog.json ./
USER node
CMD ["node", "server.mjs"]
