<p align="center">
  <img src="icon.svg" alt="rbitcoin.space logo" width="21%" />
</p>

# rbitcoin.space Testnet5 Faucet on StartOS

> Everything not listed in this document follows the upstream explorer. See the Documentation section of `instructions.md` for the upstream guides.

This package runs the [rbitcoin.space faucet fork](https://github.com/remcoros/rbitcoin-space/tree/testnet5-faucet) as a Testnet5 explorer with an isolated wallet. It has a separate service ID and data from the standalone explorer.

## Table of Contents

The sections below cover the operator controls and the package's runtime contract.

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

## Image and Container Runtime

The package requires StartOS 0.4.3 or later. The explorer, private RPC reader and signer share an image and run as UID and GID 65532 in separate containers. The [image specification](startos/manifest/image.json) pins the application commit, which includes upstream [rbitcoin.space 0.7.0](https://github.com/smolcars/rbitcoin-space/releases/tag/v0.7.0). The [faucet guide](https://github.com/remcoros/rbitcoin-space/blob/testnet5-faucet/docs/FAUCET.md) covers the trust boundary and payment recovery.

The image includes DB-IP Lite data under CC BY 4.0. Its attribution is installed at `/usr/share/doc/rbitcoin-space/DB-IP.md`. [IP Geolocation by DB-IP](https://db-ip.com/)

Build inside a [StartOS packaging workspace](https://docs.start9.com/packaging/environment-setup.html) with Git, jq and Docker Buildx. For both platforms on an x86 host, run the following in the package directory.

```sh
npm_config_allow_git=all npm ci
make x86 arm
```

For one platform, use `make x86` or `make arm`. An ARM host builds ARM natively. Use a Buildx builder with the OCI exporter and install `flock` (part of util-linux on Linux). Separate Make invocations in the same checkout wait for each other until packaging finishes. Use `make x86 arm` to build both platforms from one image archive.

With `ociLayout` selected, Make archives the exact commit from `../rbitcoin-space` or fetches that commit into a temporary directory if missing. Set `FORK` to use a different local checkout. Buildx writes `faucet.oci.tar` and records the commit on each platform. `make image` builds just this archive. `make image-dev` builds the local working tree into `faucet-dev.oci.tar`, which the package never consumes.

Release builds select a public GHCR image by digest. The tag workflow verifies anonymous access, the index digest and the source commit on both architectures before the package build can use the signing key. See [UPDATING.md](UPDATING.md) for the switch to a published image.

- `explorer` uses the image entrypoint, `/usr/local/bin/rbitcoin-space`, to serve Solid assets, explorer requests, sign-in, claims and receipts.
- `rpc-reader` runs `/usr/local/bin/faucet-signer rpc-reader` on `127.0.0.1:18353`. It accepts a temporary password, restricts calls to the explorer's RPC methods and reads the node cookie for each request. The explorer starts after this listener is ready.
- `signer` runs `/usr/local/bin/faucet-signer`. It owns the wallet and journal. The signer starts independently of the website. The signer may restart without taking explorer browsing down.
- `wallet-init` runs the signer’s `init /wallet` command in a temporary subcontainer only on fresh install.

## Volume and Data Layout

The web process has no mount for the node cookie, wallet, management socket or StartOS settings. A read-only directory mount lets it connect to the claim socket without replacing that socket.

| Volume | Mounts | Contents |
| --- | --- | --- |
| `startos` | None | Private `store.json` with settings and installation identity |
| `wallet` | Signer and install helper at `/wallet`, read-write | `wallet.key`, `journal.sqlite` with SQLite side files and the paused policy marker |
| `history` | Explorer at `/data`, read-write | Rebuildable explorer history |
| `runtime` | Separate `web` and `signer` directories each at `/settings`, read-only | Generated launch settings |
| `runtime` | `claims` at `/run/faucet` in both containers, writable only by signer | `claims.sock` accepts status, account-bound receipt lookups and constrained claims |
| `runtime` | `admin` at `/admin` in signer only, read-write | `admin.sock` serves operator requests from StartOS |

## File Models

The package seeds `startos/store.json` once. Actions update it atomically, change the configuration version and pause payouts unless explicitly enabling them. Missing or invalid installation secrets prevent normal startup. Restore a consistent backup instead of replacing a lost key. Avoid hand edits.

If an older installation stored a multicast proxy address, the package disables sign-in, Cloudflare visitor IP handling and spending. Use **Configure HTTPS** to supply the direct proxy's unicast IP. Wallet data and provider credentials are preserved.

A preview writes `runtime/policy-review.json` with proposed limits, the current configuration version and an expiring confirmation code. A newer preview replaces it. The signer keeps sweep approvals in memory.

Startup regenerates `web.json` with the origin, trusted peer, provider credentials, identity key, age rule, displayed policy and claim socket. It regenerates `signer.json` separately with spending controls, account exception, node addresses, wallet and socket paths. Manual changes to these files are lost. The explorer reads its site, node and logging options from the environment at launch.

## Dependencies

**rbitcoin Testnet5** version `0.10.2:0` or `0.10.2:1` is required. The package checks the provider version and exported volume, then resolves the current bridge addresses of `rpc`, `electrum` and `esplora`. Those three checks must be healthy on the node. Enable the script-hash index for address lookups.

The signer and RPC reader each mount the node's `public` directory read-only at `/mnt/rbitcoin-testnet5`, mapping the root-owned RPC cookie to UID 65532. StartOS reads the cookie through the signer mount for its private node health check. A reactive read tracks replacements. A missing provider, binding or cookie leaves a failing node check. Both supported node versions use a common RPC credential. The explorer receives only a temporary loopback password. The RPC reader has no wallet, application settings or socket mounts.

## Network Access and Interfaces

`website` is the only interface. It serves HTTP and WebSocket upgrades on port 8086 with a StartOS TLS binding preferring port 8447. HTTP proxy processing is disabled to preserve the tunnel's forwarded scheme. The application requires an exact HTTPS origin, Host and trusted immediate peer for sign-in. A peer shared with untrusted clients is unsuitable.

Set the trusted proxy to `cloudflared` when the Cloudflare Tunnel package on the same StartOS server connects directly to the faucet. The wrapper watches that package's container IP in StartOS and reloads the faucet when the address changes. If no address is available, the explorer stays online while sign-in and payouts are disabled. For another direct proxy, enter its unicast IP.

By default tunnel visitors share the proxy's explorer limits. The optional Cloudflare setting passes only the resolved proxy IP in `TRUSTED_PROXIES` and selects `CF-Connecting-IP` in `TRUSTED_PROXY_HEADER`. Enable this only after verifying isolation of the immediate peer and that Cloudflare overwrites the header. The trusted client address also determines the limit of 32 pending sign-ins per client. There are 1,024 pending slots in total. The account eligibility rules are unchanged. Both variables are absent when disabled.

The Rust signer has no network listener. The explorer's public APIs remain accessible without sign-in. Request logging, client address logging, analytics, MCP and general transaction submission are disabled.

## Installation and First-Run Flow

Fresh installation initializes the wallet in an empty directory and creates a random account identity key. Payouts start paused. Configuration changes restart the daemons, invalidate active browser sessions and require explicit re-enabling. The explorer name defaults to `testnet5.info` until an origin is set, then uses up to 40 characters of its hostname.

## Actions

All actions are user-only. Settings writes are local and interrupt service briefly. Network probes and wallet checks can take several seconds. Successful settings updates invalidate outstanding policy previews.

| Action | Use and consequences |
| --- | --- |
| Configure HTTPS | Set a dedicated origin and either `cloudflared` or the direct proxy IP. To disable sign-in, clear both fields with Cloudflare limits off. Saving pauses payouts. |
| Configure sign-in · GitHub, Discord or X | Replace credentials or remove one provider. Secret fields never prefill. Other providers keep their settings. GitHub must report an empty scope. Missing or broader grants fail before profile lookup. |
| Set operator account | Replace or remove the single repeat exception. Stores only the keyed account code. Existing history and all other limits remain in force. |
| Preview payout policy | Stage limits and inspect the resulting total without changing active settings. Repeating replaces the previous code. |
| Save payout policy | Apply the staged policy once within ten minutes. Rejects stale approvals and pauses payouts. |
| Inspect funding | Read the return address, spendable balance, reserved slots and transaction counts without changing state. |
| Enable payouts | Check the configured site over HTTPS without redirects, match its configuration version and enabled providers, then check signer readiness and funds. Pending or unresolved payments may reserve all funds. A ready node then permits enabling retries of the saved transfers. New payments still need spendable funds. A later pause invalidates a concurrent enable request. |
| Pause payouts | Wait for the running signer to confirm signing and automatic rebroadcast have stopped. The signer persists a pause marker for the old policy. Timeout means the stop is unconfirmed. When stopped, the service saves the pause for its next start. Already submitted transactions can still confirm. |
| Reconcile transactions | Recheck saved transactions. May retry identical signed bytes while enabled or a previous retirement sweep when retired. Observe only during recovery. |
| Complete recovery | Require operator review, a ready node and no unchecked transactions left for this restore. Releases the restore lock once and keeps signing paused. |
| Retire faucet | After pausing and settling transactions, permanently close claims and hide return prompts. Sends nothing. |
| Preview retirement sweep | Obtain the exact amount, fee, excluded funds, destination, expiry and confirmation code. Repeating invalidates the previous preview. |
| Confirm retirement sweep | Revalidate the preview under the signer lock and request the transfer once. The result is a transaction ID. Reconcile before retrying an uncertain submission. |

## Tasks

Restoring raises an **important** task for **Complete recovery** on this service. The explorer can start during recovery. The task clears on successful completion and returns on a later restore. Provider settings must be configured on the node itself.

## Health Checks

Normal checks allow ten seconds for startup. Missing node prerequisites and the claim mode have no grace period.

| Check | Evidence and response |
| --- | --- |
| `rpc-reader` | Requires a listening loopback port. Check the RPC reader process and node cookie. |
| `explorer` | Requires a successful HTTP response from `/testnet5/`. Check explorer logs and available storage. |
| `node` | Authenticated genesis, chain and synchronization checks. Inspect the provider's RPC status and wait for block and header counts to agree. |
| `index` | Explorer readiness must report working RPC, Electrum and address history. Esplora must return a numeric tip. Check the node APIs and index build. |
| `signer` | Requires an admin reply with matching version and spending mode. Verify the wallet and journal are present and only one process owns them. |
| `funding` | Checks the signer's balance and funding scan. Missing measurements call for a node check. A limited scan requires reviewing the node's script lookup limits before accepting more returns. |
| `claims` | Disabled while paused, recovering or retired. Wait for rolling slots, review fee bounds and reconcile unresolved transactions. A ready signer does not establish that an external provider will accept a login. |

## Backups and Restore

StartOS copies the complete `wallet` and `startos` volumes with the service stopped. Treat the backup as a spending secret. It includes the wallet, journal, signed transactions, input reservations, payout history, keyed identities, settings and provider credentials. It excludes rebuildable explorer history, the node, runtime files, sockets, approvals and sessions.

Create a StartOS backup before updating. Explorer 0.7.0 upgrades `history/testnet5.sqlite` on first start, from schema 22 to 32 when updating from 0.6.0. The migration is one way. For an older installation, restore the matching pre-upgrade package and faucet backup. Use a separate pre-upgrade copy of the `history` volume taken with the service stopped if you need to preserve that explorer data. An empty `history` volume rebuilds as the explorer runs. Keep other signer copies stopped during recovery.

Restore changes the configuration version, pauses spending and blocks automatic rebroadcast. The signer checks both wallet addresses for confirmed coins. Unconfirmed change always needs a journal match. Unspent change missing from the journal triggers a history warning. This signal can disappear after spending. An incomplete scan blocks completion of recovery. The signer tracks unchecked records for this configuration version across restarts. Reconciliation checks batches. A settings change starts a fresh scan. Review unresolved reservations even when the remaining count is zero. Keep other signer copies stopped. Compare the backup date with later payments and resolve any uncertainty before completing recovery. A stale backup may lack eligibility history that cannot be reconstructed from the chain. Retain the original journal whenever possible.

## Limitations and Differences

This service supports only Testnet5. Validate it on the target server before accepting deposits.

1. It cannot verify that a proxy IP identifies only the tunnel. Check ingress isolation separately before enabling sign-in.
2. The operator must confirm there is only one active signer across hosts. A local wallet lock cannot detect a restored copy elsewhere.
3. Per-provider account checks depend on the web process. The signer enforces amounts, global limits and transaction policy independently.
4. A source build needs the pinned application commit locally or on GitHub. The standalone explorer image lacks the faucet signer.

## Quick Reference for AI Consumers

These identifiers match the package's runtime definitions.

```yaml
package_id: rbitcoin-space-testnet-faucet
image_specification: startos/manifest/image.json
architectures: [x86_64, aarch64]
subcontainers: [explorer, rpc-reader, signer, wallet-init]
volumes:
  startos: null
  wallet: /wallet
  history: /data
  runtime: [/settings, /run/faucet, /admin]
file_models: [startos/store.json, runtime/policy-review.json]
startos_managed_env_vars:
  - FAUCET_CONFIG
  - FAUCET_SIGNER_CONFIG
  - NODE_RPC
  - NODE_COOKIE
  - READER_PORT
  - READER_PASSWORD
  - LISTEN_ADDR
  - SITE_NAME
  - SITE_URL
  - TRUSTED_PROXIES
  - TRUSTED_PROXY_HEADER
  - WEB_DIR
  - DATA_DIR
  - TESTNET5_RPC_HOST
  - TESTNET5_RPC_PORT
  - TESTNET5_RPC_USER
  - TESTNET5_RPC_PASSWORD
  - TESTNET5_ELECTRUM_ADDR
  - TESTNET5_ESPLORA_URL
  - BROADCAST_ENABLED
  - MCP_ENABLED
  - LOG_REQUESTS
  - LOG_CLIENT_ADDR
  - CLOUDFLARE_WEB_ANALYTICS
dependencies: [rbitcoin-testnet5]
interfaces:
  website: { type: ui, port: 8086 }
actions:
  - ingress
  - configure-github
  - configure-discord
  - configure-x
  - policy-preview
  - policy-save
  - status
  - pause
  - enable
  - operator
  - reconcile
  - finish-recovery
  - retire
  - preview-sweep
  - confirm-sweep
tasks:
  - { action: finish-recovery, severity: important }
health_checks: [rpc-reader, explorer, node, index, signer, funding, claims]
```
