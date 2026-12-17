# The clean-room image of the evals: Node and a pinned Claude Code, nothing of
# the user's (no memory, settings, skills or hooks). build-image.sh loads it
# into microsandbox as claude-clean:2.1.333-git. Change the version in both
# files together, and re-run the evals: a new CLI version can change results.
FROM node:lts-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g @anthropic-ai/claude-code@2.1.333 \
  && claude --version && git --version
# No telemetry or update checks from the VM; the network allows only the APIs.
# The CA of msb's TLS interception, which --secret needs to swap the keys in.
ENV CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 NODE_EXTRA_CA_CERTS=/.msb/tls/ca.pem
