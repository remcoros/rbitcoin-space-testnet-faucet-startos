# rbitcoin.space Testnet5 Faucet

**Keep payouts paused until you have tested your sign-in route and backed up the wallet.** Use Testnet5 coins only. Several networks accept addresses starting with `tb1`, so check the network in the sending wallet.

## Documentation

- [Faucet guide](https://github.com/remcoros/rbitcoin-space/blob/testnet5-faucet/docs/FAUCET.md) — wallet isolation, payout rules and recovery.
- [rbitcoin.space explorer documentation](https://github.com/smolcars/rbitcoin-space/tree/master/docs) — explorer features, API and storage.

## Before updating

This package requires StartOS 0.4.3 or later. Make a fresh StartOS backup before updating to explorer 0.7.0. It protects the wallet, claim journal, settings and sign-in credentials. Keep the backup private.

The explorer updates its SQLite database on startup. Returning to an older version requires the pre-upgrade faucet backup and matching package. Explorer history can rebuild from an empty volume. To keep the old history for rollback, take a separate copy of the history volume with the faucet stopped.

## Getting set up

1. Install **rbitcoin Testnet5** version `0.10.2:0` or `0.10.2:1` first. Under **Client APIs**, enable **JSON-RPC**, **Electrum server** and **Esplora REST API**. If the node prompts you, run **Generate RPC credentials**. Under **Indexes**, enable **Address history index**. Wait for the node and index to synchronize.
2. Open **Testnet5 explorer and faucet**. You can browse without signing in. Use **Faucet** in the navigation to see the current payment amount and availability.
3. Use a dedicated hostname with a valid HTTPS certificate. Route it to the single website, preserving the Host header, paths, query strings and WebSocket upgrades. Have your proxy replace the forwarded scheme with the actual client scheme. Disable caching and request logging for `/auth/*` and `/testnet5/app/faucet*`.
4. In **Configure HTTPS**, enter the origin without a trailing slash, such as `https://testnet5.info`. For **Trusted proxy**, enter `cloudflared` if the Cloudflare Tunnel service on this StartOS server connects directly to the faucet. The faucet follows that service's IP when it changes. For another proxy, enter the IP of the proxy that connects directly to the faucet. Check that direct clients cannot impersonate the proxy by setting forwarded headers. If you cannot distinguish the proxy from other clients, leave both fields blank.
5. Register your sign-in applications with the callbacks below. Keep existing Testnet4 callbacks. Substitute your own origin if different. Use **Configure sign-in** for each provider, then test each sign-in and return to the faucet while payments are still paused.
6. Use **Inspect funding** to get your Testnet5 deposit address. Make a secure backup before funding. Send test coins, wait for confirmation and check the spendable balance. If the deposit scan is incomplete, check the node's address index limits before accepting more deposits.
7. Review the limits below. Use **Enable payouts** when you are ready. The service must be able to reach the configured HTTPS site and verify its certificate, sign-in configuration, node and funding.

| Provider | Callback |
| --- | --- |
| GitHub | `https://testnet5.info/auth/callback/github` |
| Discord | `https://testnet5.info/auth/callback/discord` |
| X | `https://testnet5.info/auth/callback/x` |

GitHub must return a token with an empty scope. If GitHub sign-in fails, check whether a shared application already has broader permissions before changing it.

By default everyone behind the same proxy shares the explorer’s limits on requests, live updates and 32 pending sign-ins. With a Cloudflare tunnel you can turn on **Use Cloudflare visitor IPs for explorer limits** in **Configure HTTPS**. First verify that Cloudflare replaces any visitor-supplied `CF-Connecting-IP` header and that only your isolated proxy can forward it to the explorer. Leave it off if unsure. Account age and payout rules stay the same.

Sign-in makes outbound connections to the selected providers. If you use a tunnel to hide your server’s address, route outbound traffic through a suitable gateway too.

If an older configuration used a multicast proxy address, sign-in and spending stay off after an update or restore. Use **Configure HTTPS** to enter the correct origin and trusted proxy. Test sign-in before enabling payouts.

## Managing payments

**Preview payout policy** shows the maximum amount recipients could receive in a rolling day at the new settings. Copy the code into **Save payout policy** within ten minutes. Saving settings pauses payments and signs visitors out.

- The default payment is 1,000,000 sats. Up to 500 payments in a rolling 24-hour window means up to 5 tBTC for recipients at that amount. Fees are additional. A pending or unresolved payment can hold a slot.
- The initial fee limits are 10 sat/vB and 10,000 sats per transaction. These apply separately to each payment and reserve transaction. Check them against node policy before opening.
- Each provider account can claim once by default. Choose a positive number of days to allow repeat claims. Accounts must be six calendar months old unless you change that setting. Zero months disables the age check.
- Each independent funding output initially supports up to eight unconfirmed payouts. The wallet can prepare reserve outputs to reduce delays. The node may require waiting for a confirmation earlier.
- **Set operator account** lets one numeric GitHub ID repeat claims after submission. The age rule, payment count, funding and duplicate checks still apply. Removing the exception preserves history.

If pending or unresolved payments reserve all available funds, **Enable payouts** can still allow the signer to retry those transfers. The node must be ready. New claims require enough spendable funds for the payout and fee.

Use **Pause payouts** to stop new payments and automatic retries. Wait for confirmation from the signer. If you see **Pausing payouts** or a timeout, check the wallet and claim status before assuming payments have stopped. A stopped service saves the pause for its next start. Visitors can still read their receipts. Use **Reconcile transactions** to check uncertain payments before retrying. When payments are enabled, it can resend an existing transaction. A confirmed transfer cannot be undone.

If the browser shows **Checking payment**, wait for the receipt check. Retry only the same request if offered. Local acceptance means your node has the transaction. Confirmation and visibility on other nodes can take longer.

## Recovering from a backup

Keep regular backups, especially after payments and credential changes. A backup contains wallet keys and sign-in secrets. Keep it private.

After restoring, leave any other copy stopped. Run **Inspect funding** and **Reconcile transactions**. Check **Transactions left to check** and repeat reconciliation until the count reaches zero. Changing settings during recovery starts that review again. Compare payment counts and records with the original wallet, and check for payments made since the backup. The wallet checks both its receiving and change addresses. If a scan is incomplete, check the node and address index before continuing. A history warning means the signer found confirmed change missing from this backup. The warning can disappear after spending. The chain alone cannot recover which accounts already claimed. If in doubt, keep payouts paused.

Use **Complete recovery** only after that review. It leaves payments paused. Recheck the HTTPS route and credentials before choosing **Enable payouts**.

## Closing the faucet

Pause payouts and reconcile outstanding payments. Wait for confirmation and resolve uncertain transactions before choosing **Retire faucet**. Retirement permanently closes claims and hides the return prompt. It does not move funds.

Use **Preview retirement sweep** to check the destination, exact fee, amount you will receive and excluded funds. Enter its code in **Confirm retirement sweep** within two minutes. If submission is uncertain, reconcile first. Reconciliation can retry a saved retirement transfer. Keep the wallet and its backup for later returns.
