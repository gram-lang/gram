# Pre-baked CI image for Forgejo Actions runners (local + VPS).
# Rebuild on runners whenever Bun or Node.js version changes:
#   docker build -t gram-ci:bun1.4-node22 -f .forgejo/ci/Dockerfile .
FROM oven/bun:1.4.0

ARG NODE_VERSION=22.23.5

RUN apt-get update -qq \
	&& apt-get install -y -qq --no-install-recommends git ca-certificates curl \
	&& rm -rf /var/lib/apt/lists/* \
	&& curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.gz" \
		| tar -xz -C /usr/local --strip-components=1 \
	&& git config --global --add safe.directory '*' \
	&& bun --version && node --version && npm --version && git --version
