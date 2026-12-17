#!/usr/bin/env bash
# Builds the clean-room image with Docker and loads it into microsandbox.
#   build-image.sh
# Needs Docker and msb (microsandbox). Removes Docker's copy afterwards: msb
# keeps its own.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
tag=claude-clean:2.1.333-git
archive=$(mktemp -t claude-clean.XXXXXX).tar
trap 'rm -f "$archive"' EXIT

docker build -q -t "$tag" "$here/image"
docker save -o "$archive" "$tag"
msb image load --input "$archive"
docker image rm "$tag" >/dev/null
msb image list | grep claude-clean
