# claude-pool

A local proxy that rotates Claude Code across several Claude accounts. `claude-pool` with no command prints its usage.

## Which account a session uses

1. The account the session is pinned to: the one that answered its last request. The pool forgets a pin after 24 hours without a request.
2. With no pin, the first usable account in the order of `rotation` in `~/.config/claude-pool/accounts.json`. The account Claude Code is logged in with gets no preference.

A session moves only when its account hits a quota limit, Anthropic refuses its subscription (the pool tries that account again after 10 minutes), the token the pool holds for it stops working, or it leaves the rotation. It then goes to the first usable account of the list and is pinned there. It does not move back when the old account resets, because the prompt cache belongs to one account.

To change the order, reorder the entries of `rotation` in that file. The running pool reloads the file by itself, as soon as it changes. The change moves no pinned session; it affects only sessions with no pin. `add` and `include` put an account at the end of the list.

Changes made during a reload are taken in by one more reload after it, so the way the file is saved decides what the pool logs:

- `claude-pool add`, `include`, `exclude` and `remove`, and an editor that replaces the file in one step, cause one reload.
- An editor that writes into the file in place can cause two. When the pool reads the file while it is still empty or half written, it logs `config: kept the previous accounts (…)` first.
- An editor that moves the old file away and then writes a new one makes the pool log `config: kept the previous accounts (ENOENT …)` first, because for a moment there is no file.

When the saved file is valid, the pool always ends with that file and the line `config: reloaded`. Until it reads the complete file, it serves with the previous accounts.

## Where the tokens live

Each setup-token entry of `~/.config/claude-pool/accounts.json` names a `service` (`<alias>-oauth-token`) and an `account` (its email). The pool keeps no token in that file. The token is the item of that service and account in the OS keyring, read and written with [`@zukhruf/keyring`](https://github.com/JanuaryLabs/zukhruf/tree/main/packages/keyring): the Keychain on macOS, the Secret Service on Linux. On Linux the pool needs a Secret Service on its session bus; without one, each read fails and the account is unavailable.

| OS    | Setup tokens (`add`)                                    | Claude Code's own login (the `native` entry)                                                                     |
| ----- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| macOS | keyring item of the entry's service and account         | Keychain item `Claude Code-credentials`, with `-<8 hex digits>` when `CLAUDE_CONFIG_DIR` is set, account `$USER` |
| Linux | keyring item of the entry's service and account         | `$CLAUDE_CONFIG_DIR/.credentials.json` (`~/.claude` when unset)                                                  |

The native entry follows Claude Code's own rule. Its folder is `CLAUDE_SECURESTORAGE_CONFIG_DIR` when that is set, else `CLAUDE_CONFIG_DIR`, else `~/.claude`. On macOS, when one of the two variables names the folder, the Keychain service ends in `-` and the first 8 hex digits of the sha256 of the folder's path (#7524).

`add` reads the token from stdin (a pipe, or the terminal with echo off) and stores it in the keyring, so the token never appears in an argv or a file.

To store a token by hand: `keyring set <service> <account>`, the `keyring` command of `@zukhruf/keyring` (`npx keyring` in this repository), which reads the token from stdin or asks for it.
