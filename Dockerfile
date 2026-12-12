# Phase 9.4 — Dockerized Playwright Execution Runtime
# Base image matches @playwright/test floor while syncing exact lockfile browser revision.
ARG PLAYWRIGHT_IMAGE=mcr.microsoft.com/playwright:v1.49.0-noble
FROM ${PLAYWRIGHT_IMAGE}

WORKDIR /app

# Deterministic dependency installation
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npx playwright install chromium

# Copy framework source (secrets & local artifacts excluded via .dockerignore)
COPY . .

# Prepare writable runtime directories for non-root execution
RUN mkdir -p /app/.auth /app/reports /app/blob-report /app/playwright-merged-report /app/.context/telemetry \
    && chown -R pwuser:pwuser /app

ENV CI=true \
    HEADLESS=true \
    WORKERS=2 \
    RETRIES=1 \
    PW_BLOB_DIR=/app/blob-report

USER pwuser

CMD ["npx", "playwright", "test"]
