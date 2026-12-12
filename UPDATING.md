# Updating the faucet

The source is the dedicated Testnet5 faucet branch of [remcoros/rbitcoin-space](https://github.com/remcoros/rbitcoin-space). The initial local build uses upstream `v0.6.0` plus the faucet changes. Review changes in the fork before updating the wrapper.

1. Verify the fork's upstream base, workspace version, locked dependencies and Dockerfile image digests. Check the signer initialization command, socket protocol, both configuration schemas and the explorer environment against the wrapper.
2. Recheck the target `rbitcoin-testnet5` provider's manifest, exported RPC cookie permissions, bridge ports and health checks. Change `nodeVersion` in `startos/utils.ts` only after testing the provider. Keep the guard and manifest requirement aligned.
3. Match the root license and icon to the application. Update `startos/versions/current.ts` with the new version and localized release notes. Preserve any required data migration.
4. Set `FORK_REVISION` in the Makefile to the full reviewed fork commit. Build and inspect both architectures from that revision. Run `make image` to refresh the local OCI archive and `npm_config_allow_git=all make x86 arm` to package it. Confirm both binaries and assets in the archive and inspect each package manifest.
5. Before release, replace the local `images.faucet.source.ociLayout` in `startos/manifest/index.ts` with the verified tag and multi-architecture digest of the published fork image. Check that both architectures resolve to the reviewed revision. Rebuild and verify the resulting packages.
