# syntax=docker/dockerfile:1

FROM oven/bun:1-debian AS base
ARG TARGETARCH=amd64

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    xz-utils \
    sqlite3 \
    ffmpeg \
    librsvg2-bin \
    poppler-utils \
    zip \
    unzip \
    python3 \
    python3-numpy \
    python3-scipy \
    python3-sympy \
    python3-pint \
  && rm -rf /var/lib/apt/lists/*

# Typst (multi-arch static musl binary)
RUN set -eux; \
    case "${TARGETARCH}" in \
      amd64) TYPST_ARCH="x86_64" ;; \
      arm64) TYPST_ARCH="aarch64" ;; \
      *) echo "Unsupported arch: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://github.com/typst/typst/releases/latest/download/typst-${TYPST_ARCH}-unknown-linux-musl.tar.xz" -o /tmp/typst.tar.xz; \
    tar -xf /tmp/typst.tar.xz --strip-components=1 -C /usr/local/bin "typst-${TYPST_ARCH}-unknown-linux-musl/typst"; \
    rm -f /tmp/typst.tar.xz; \
    chmod +x /usr/local/bin/typst

# OpenCode v2 CLI
ENV OPENCODE_DISABLE_AUTOUPDATE=1
RUN set -eux; \
    curl -fsSL https://opencode.ai/v2/install | bash; \
    if [ -x /root/.opencode/bin/opencode ]; then \
      cp /root/.opencode/bin/opencode /usr/local/bin/opencode; \
    elif [ -x /root/.local/bin/opencode ]; then \
      cp /root/.local/bin/opencode /usr/local/bin/opencode; \
    fi; \
    chmod +x /usr/local/bin/opencode

RUN useradd -m -u 10001 -s /bin/bash jarvis \
  && mkdir -p /app /data/db /data/workspaces /data/opencode \
  && chown -R jarvis:jarvis /app /data

FROM oven/bun:1-debian AS deps-backend
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile

FROM deps-backend AS build-backend
COPY tsconfig.json ./
COPY src ./src
RUN bun run build

FROM oven/bun:1-debian AS build-web
WORKDIR /app
COPY web/package.json web/bun.lock* ./web/
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --cwd web --frozen-lockfile || bun install --cwd web
COPY web ./web
RUN bun run --cwd web build

FROM base AS runtime
WORKDIR /app

# Copy layers from least-frequently changed to most-frequently changed for maximum cache reuse
COPY --from=deps-backend --chown=jarvis:jarvis /app/node_modules ./node_modules
COPY --chown=jarvis:jarvis package.json tsconfig.json ./
COPY --chown=jarvis:jarvis migrations ./migrations
COPY --chown=jarvis:jarvis docker/entrypoint.sh ./docker/entrypoint.sh
RUN chmod +x /app/docker/entrypoint.sh
COPY --chown=jarvis:jarvis .opencode ./.opencode
COPY --from=build-backend --chown=jarvis:jarvis /app/dist ./dist
COPY --from=build-web --chown=jarvis:jarvis /app/web/dist ./web/dist
COPY --chown=jarvis:jarvis src ./src

USER jarvis
ENV NODE_ENV=production
EXPOSE 4098

ENTRYPOINT ["/app/docker/entrypoint.sh"]
CMD ["bot"]
