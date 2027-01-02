FROM oven/bun:1-debian AS base
ARG TARGETARCH=amd64

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    xz-utils \
    sqlite3 \
    ffmpeg \
    chromium \
    librsvg2-bin \
    poppler-utils \
    zip \
    unzip \
    python3 \
    python3-venv \
    python3-numpy \
    python3-scipy \
    python3-sympy \
    python3-pint \
  && rm -rf /var/lib/apt/lists/*

# Typst & uv (runtime uname -m detection for x86_64/arm64 even on classic Docker builder)
RUN set -eux; \
    case "$(uname -m)" in \
      x86_64|amd64) ARCH="x86_64" ;; \
      aarch64|arm64) ARCH="aarch64" ;; \
      *) echo "Unsupported arch: $(uname -m)" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://github.com/typst/typst/releases/latest/download/typst-${ARCH}-unknown-linux-musl.tar.xz" -o /tmp/typst.tar.xz; \
    tar -xf /tmp/typst.tar.xz --strip-components=1 -C /usr/local/bin "typst-${ARCH}-unknown-linux-musl/typst"; \
    rm -f /tmp/typst.tar.xz; \
    chmod +x /usr/local/bin/typst; \
    curl -fsSL "https://github.com/astral-sh/uv/releases/latest/download/uv-${ARCH}-unknown-linux-gnu.tar.gz" -o /tmp/uv.tar.gz; \
    tar -xzf /tmp/uv.tar.gz --strip-components=1 -C /usr/local/bin "uv-${ARCH}-unknown-linux-gnu/uv" "uv-${ARCH}-unknown-linux-gnu/uvx"; \
    rm -f /tmp/uv.tar.gz; \
    chmod +x /usr/local/bin/uv /usr/local/bin/uvx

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

# Google Antigravity CLI (native linux/amd64 and linux/arm64)
RUN set -eux; \
    curl -fsSL https://antigravity.google/cli/install.sh | bash -s -- --dir /usr/local/bin; \
    chmod +x /usr/local/bin/agy

RUN useradd -m -u 10001 -s /bin/bash jarvis \
  && mkdir -p /app /data/db /data/workspaces /data/opencode /data/antigravity/home /data/sandbox \
  && chown -R jarvis:jarvis /data

FROM oven/bun:1-debian AS deps-backend
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile && chmod -R a+rX /app/node_modules

FROM deps-backend AS build-backend
COPY tsconfig.json ./
COPY src ./src
RUN bun run build && chmod -R a+rX /app/dist

FROM oven/bun:1-debian AS build-web
WORKDIR /app
COPY web/package.json web/bun.lock ./web/
RUN bun install --cwd web --frozen-lockfile
COPY web/index.html web/tsconfig.json web/vite.config.ts ./web/
COPY web/src ./web/src
RUN bun run --cwd web build && chmod -R a+rX /app/web/dist

FROM base AS runtime
WORKDIR /app

# Copy layers ordered least-changing -> most-changing with permissions already set (no giant overlayfs chmod copy-up)
COPY --from=deps-backend /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY migrations ./migrations
COPY docker/entrypoint.sh ./docker/entrypoint.sh
RUN chmod 755 /app/docker/entrypoint.sh
COPY .opencode ./.opencode
COPY --from=build-backend /app/dist ./dist
COPY src ./src
COPY --from=build-web /app/web/dist ./web/dist

USER jarvis
ENV NODE_ENV=production
EXPOSE 4098

ENTRYPOINT ["/app/docker/entrypoint.sh"]
CMD ["bot"]
