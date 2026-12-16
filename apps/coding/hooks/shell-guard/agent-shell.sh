# Runs before each Bash and Monitor command of a Claude Code session: the coding plugin's
# SessionStart hook (source-agent-shell.ts) writes `source '<this file>'` into the session's
# CLAUDE_ENV_FILE, whose text Claude Code runs in front of the command. An interactive shell is
# untouched.
#
# Both bash (4 or newer) and zsh read this one file. Claude Code runs the shell that
# CLAUDE_CODE_SHELL names, else the one $SHELL names, and the shared settings set
# CLAUDE_CODE_SHELL=bash on every machine at once (Ezz 2026-12-07: agents write bash, and the
# tool is called Bash). The shell guard checks every command as bash. A machine where Claude
# Code cannot run that bash falls back to zsh: this file then says so once on stderr and keeps
# the zsh options below, so the command still runs as it did before the switch. So the file
# uses only syntax both shells parse.
#
# zsh only, because bash already behaves so by default:
# SH_WORD_SPLIT: an unquoted $VAR splits as in bash. Agents write bash; about 15
# memories recorded the failure, where a list reached a command as one argument.
# NO_NOMATCH: an unmatched glob stays as text instead of failing the word. 92% of
# 5,382 "no matches found" results in 45 days ended with exit 0.
# NO_EQUALS: `=word` stays text, instead of becoming the path of a command. Only 1 real
# command in 45 days named a command this way, and 1,314 were separators such as `echo =====`.
#
# Proof, 2026-11-09: 2,087 real commands that reach rm, replayed in a sandbox under the old
# and the new shell. None of them changed target, except one the old shell got wrong.
#
# bash only: globstar makes `**/` recursive, as zsh's is and as agents write it (94 commands
# since 2026-11-26); without it bash reads `**` as `*`, one level, with no error. globstar
# and the other forms the shell rules assume came in bash 4.0, and macOS ships bash 3.2 as
# /bin/bash, so an older bash says so once on stderr and the command still runs.
if [ -n "${ZSH_VERSION-}" ]; then
  echo "agent-shell.sh: the Bash tool runs zsh, but the shell rules expect bash; set CLAUDE_CODE_SHELL=bash in the shared settings" >&2
  setopt SH_WORD_SPLIT NO_NOMATCH NO_EQUALS
elif [ -n "${BASH_VERSION-}" ]; then
  if [ "${BASH_VERSINFO-0}" -ge 4 ]; then
    shopt -s globstar
  else
    echo "agent-shell.sh: the bash on PATH is $BASH_VERSION, older than 4; the shell rules assume bash 4+, so put a newer bash first on PATH" >&2
  fi
fi

# The settings env points Claude Code at tools/claude-pool (127.0.0.1:47800), and Claude Code
# copies its env to every command it runs. A command is not Claude Code: a benchmark such as
# WindTunnel refuses to run with ANTHROPIC_BASE_URL set, and an SDK script must reach Anthropic
# itself. A `claude` started here reads the settings again, so it still goes through the pool.
unset ANTHROPIC_BASE_URL

# In a repository whose CI writes the shared Nx cache (zukhruf, deepagents, sdk-it, elt), Nx in a
# command, and in the snapshot of the git pre-push hook, reads the results CI already has. The
# server URL and its token are the items of service nx-cache-local in the OS keyring (the Keychain
# on macOS, the Secret Service on Linux), accounts NX_SELF_HOSTED_REMOTE_CACHE_SERVER and
# NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN. The `keyring` command of @zukhruf/keyring reads them,
# from this repository's node_modules/.bin, which the file finds from CLAUDE_ENV_FILE, its own path:
# Claude Code pastes the text, so the shell has no path of the file in $0. npx would add its own
# start to every read. A read starts node, 25-160 ms on devbox (measured 2026-12-07), and this file
# runs before every command, so where the user has a runtime folder ($XDG_RUNTIME_DIR, else
# /run/user/$UID: tmpfs, mode 700, emptied at reboot), as Linux has, each value is read once per
# boot into it and from there after (Ezz 2026-12-07). macOS has no such folder, so there each
# command reads the keyring, and no secret goes to a disk.
# Nx 24.0.6 fails the whole run when a read from the remote cache fails: getBatch in cache.js has
# no catch (zukhruf #6678/#6679). So the variables are set only while the server answered
# GET <url>/ready lately. A stamp in $TMPDIR, shared by every session of this user, keeps the answer:
# 'up' counts for 120 s, 'down' for 60 s, so a down server costs at most one probe a minute and
# the usual command starts only git config, a stat and one secret read. Every failure sets nothing
# and prints nothing, and the helpers below are removed again, so the command's shell holds no
# name of this file.
__agent_shell_secret() {
  local keyring="${CLAUDE_ENV_FILE%/*}/../../../../node_modules/.bin/keyring"
  local runtime="${XDG_RUNTIME_DIR:-/run/user/$UID}"
  local cache="$runtime/agent-shell/nx-cache-local.$1"
  if [[ ! -d $runtime ]]; then
    "$keyring" get nx-cache-local "$1"
    return
  fi
  if [[ ! -r $cache ]]; then
    ( umask 077 && mkdir -p "$runtime/agent-shell" &&
      "$keyring" get nx-cache-local "$1" > "$cache.$$" &&
      mv -f "$cache.$$" "$cache" ) || { rm -f "$cache.$$"; return 1; }
  fi
  printf %s "$(<"$cache")"
}
# A stamp counts while it is younger than $2 seconds. GNU stat takes -c and BSD stat takes -f,
# and a Mac can have either first on PATH, so the GNU form is tried first.
__agent_shell_fresh() {
  local mtime
  mtime=$(\command stat -c %Y "$1" 2>/dev/null || \command stat -f %m "$1" 2>/dev/null) || return 1
  (( ${EPOCHSECONDS:-$(\command date +%s)} - mtime < $2 ))
}
__agent_shell_nx_cache() {
  local origin url token
  local up="${TMPDIR:-/tmp}/nx-cache-local.up" down="${TMPDIR:-/tmp}/nx-cache-local.down"
  origin=$(git config --get remote.origin.url 2>/dev/null) || return 0
  # A case pattern, not a regex: zsh's =~ sets $MATCH and $match, and bash's sets BASH_REMATCH.
  case ${origin%.git} in
    *[/:]JanuaryLabs/zukhruf | *[/:]JanuaryLabs/deepagents | *[/:]JanuaryLabs/sdk-it | *[/:]ezzabuzaid/elt) ;;
    *) return 0 ;;
  esac
  if __agent_shell_fresh "$up" 120; then
    read -r url 2>/dev/null < "$up" || return 0
  else
    __agent_shell_fresh "$down" 60 && return 0
    url=$(__agent_shell_secret NX_SELF_HOSTED_REMOTE_CACHE_SERVER 2>/dev/null) || return 0
    [[ -n $url ]] || return 0
    if ! curl --fail --silent --max-time 2 "$url/ready" >/dev/null 2>&1; then
      : 2>/dev/null > "$down"
      return 0
    fi
    { printf '%s\n' "$url" > "$up.$$" && mv -f "$up.$$" "$up"; } 2>/dev/null
  fi
  [[ -n $url ]] || return 0
  token=$(__agent_shell_secret NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN 2>/dev/null) || return 0
  [[ -n $token ]] || return 0
  export NX_SELF_HOSTED_REMOTE_CACHE_SERVER="$url" NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN="$token"
}
__agent_shell_nx_cache
unset -f __agent_shell_secret __agent_shell_fresh __agent_shell_nx_cache
