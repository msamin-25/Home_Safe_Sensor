# Dev image for the web app. Build context is the repo root because the app
# imports shared/vectors (the same golden vectors the Python tests use).
FROM node:22-alpine
WORKDIR /srv
COPY shared /srv/shared
COPY frontend/package.json frontend/package-lock.json /srv/frontend/
RUN cd /srv/frontend && npm ci --no-audit --no-fund
COPY frontend /srv/frontend
WORKDIR /srv/frontend
EXPOSE 5173
CMD ["npx", "vite", "--host", "0.0.0.0", "--port", "5173"]
