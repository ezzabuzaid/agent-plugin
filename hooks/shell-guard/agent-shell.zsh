# Runs before each Bash and Monitor command of a Claude Code session, through
# CLAUDE_ENV_FILE in the Claude Code settings. An interactive shell is untouched.
#
# SH_WORD_SPLIT: an unquoted $VAR splits as in bash. Agents write bash; about 15
# memories recorded the failure, where a list reached a command as one argument.
# NO_NOMATCH: an unmatched glob stays as text instead of failing the word. 92% of
# 5,382 "no matches found" results in 45 days ended with exit 0.
# NO_EQUALS: `=word` stays text, instead of becoming the path of a command. Only 1 real
# command in 45 days named a command this way, and 1,314 were separators such as `echo =====`.
#
# Proof, 2026-11-09: 2,087 real commands that reach rm, replayed in a sandbox under the old
# and the new shell. None of them changed target, except one the old shell got wrong.
setopt SH_WORD_SPLIT NO_NOMATCH NO_EQUALS

# The settings env points Claude Code at tools/claude-pool (127.0.0.1:47800), and Claude Code
# copies its env to every command it runs. A command is not Claude Code: a benchmark such as
# WindTunnel refuses to run with ANTHROPIC_BASE_URL set, and an SDK script must reach Anthropic
# itself. A `claude` started here reads the settings again, so it still goes through the pool.
unset ANTHROPIC_BASE_URL

# In a repository whose CI writes the shared Nx cache (zukhruf, deepagents, sdk-it, elt), Nx in a
# command, and in the snapshot of the git pre-push hook, reads the results CI already has. The
# server URL and its token come from each OS's own secret store: on macOS the Keychain service
# nx-cache-local; on Linux the systemd encrypted credentials nx-cache-local.<account> in
# ~/.config/credstore.encrypted, decrypted by `systemd-creds --user` with the bytes on stdin.
# A decrypt through the TPM2 takes about 1.3 s on devbox (measured 2026-12-06) and this file runs
# before every command, so on Linux each value is decrypted once per boot into the user's
# runtime folder ($XDG_RUNTIME_DIR: tmpfs, mode 700, emptied at reboot) and read from there.
# Nx 24.0.6 fails the whole run when a read from the remote cache fails: getBatch in cache.js has
# no catch (zukhruf #6678/#6679). So the variables are set only while the server answered
# GET <url>/ready lately. A stamp in $TMPDIR, shared by every session of this user, keeps the answer:
# 'up' counts for 120 s, 'down' for 60 s, so a down server costs at most one probe a minute and
# the usual command starts only git config and one secret read. Every failure sets nothing and
# prints nothing.
__agent_shell_secret() {
  case $OSTYPE in
    darwin*) security find-generic-password -s nx-cache-local -a "$1" -w ;;
    linux*)
      local name="nx-cache-local.$1" runtime="${XDG_RUNTIME_DIR:-/run/user/$UID}"
      local cache="$runtime/agent-shell/$name"
      if [[ ! -r $cache ]]; then
        [[ -d $runtime ]] || return 1
        ( umask 077 && mkdir -p "$runtime/agent-shell" &&
          systemd-creds --user decrypt --name="$name" - - < "$HOME/.config/credstore.encrypted/$name" > "$cache.$$" &&
          mv -f "$cache.$$" "$cache" ) || { rm -f "$cache.$$"; return 1; }
      fi
      print -rn -- "$(<"$cache")"
      ;;
    *) return 1 ;;
  esac
}
() {
  local origin url token
  local up="${TMPDIR:-/tmp}/nx-cache-local.up" down="${TMPDIR:-/tmp}/nx-cache-local.down"
  local -a fresh
  origin=$(git config --get remote.origin.url 2>/dev/null) || return 0
  [[ $origin == *[/:](JanuaryLabs/(zukhruf|deepagents|sdk-it)|ezzabuzaid/elt)(.git|) ]] || return 0
  fresh=( "$up"(N.ms-120) )
  if (( ${#fresh} )); then
    read -r url 2>/dev/null < "$up" || return 0
  else
    fresh=( "$down"(N.ms-60) )
    (( ${#fresh} )) && return 0
    url=$(__agent_shell_secret NX_SELF_HOSTED_REMOTE_CACHE_SERVER 2>/dev/null) || return 0
    [[ -n $url ]] || return 0
    if ! curl --fail --silent --max-time 2 "$url/ready" >/dev/null 2>&1; then
      : 2>/dev/null > "$down"
      return 0
    fi
    { print -r -- "$url" > "$up.$$" && mv -f "$up.$$" "$up"; } 2>/dev/null
  fi
  [[ -n $url ]] || return 0
  token=$(__agent_shell_secret NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN 2>/dev/null) || return 0
  [[ -n $token ]] || return 0
  export NX_SELF_HOSTED_REMOTE_CACHE_SERVER="$url" NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN="$token"
}
unfunction __agent_shell_secret
