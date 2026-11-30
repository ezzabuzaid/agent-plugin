#!/bin/sh
# Registers the push guard (README.md "Install") as a user-level git 2.54
# pre-push config hook. Undo:
#   git config --global --remove-section hook.push-guard
set -e
package=$(cd "$(dirname "$0")" && pwd -P)
git config --global --replace-all hook.push-guard.event pre-push
git config --global --replace-all hook.push-guard.command "sh '$package/hook.sh'"
git config --global --get-regexp '^hook\.push-guard'
