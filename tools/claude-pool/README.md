# claude-pool

A local proxy that rotates Claude Code across several Claude accounts. `claude-pool` with no command prints its usage.

## Where the tokens live

Each setup-token entry of `~/.config/claude-pool/accounts.json` names a `service` (`<alias>-oauth-token`) and an `account` (its email). The pool keeps no token in that file; each OS's own secret store holds it.

| OS | Setup tokens (`add`) | Claude Code's own login (the `native` entry) |
| --- | --- | --- |
| macOS | Keychain item with that service and account | Keychain item `Claude Code-credentials` |
| Linux | systemd encrypted credential `~/.config/credstore.encrypted/<service>.<account>`, sealed to the machine (TPM2) and the user | `$CLAUDE_CONFIG_DIR/.credentials.json` (`~/.claude` when unset) |

On Linux the pool reads a token from `$CREDENTIALS_DIRECTORY/<service>.<account>` when systemd hands the service that credential (`LoadCredentialEncrypted=`). Otherwise it pipes the sealed file through `systemd-creds --user decrypt`. `add` reads the token from stdin and pipes it through `systemd-creds --user encrypt`, so the token never appears in an argv or a plain file. `CLAUDE_POOL_CREDSTORE` moves the credential folder.

To store a token by hand: `systemd-creds --user encrypt --name=<service>.<account> - ~/.config/credstore.encrypted/<service>.<account>`, with the token on stdin.
