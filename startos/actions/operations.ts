import { z } from '@start9labs/start-sdk'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import {
  admin,
  savePaused,
  fundingWarning,
  preview,
  signerStatus,
  sweep,
} from '../admin'
import {
  canSignIn,
  changeSettings,
  requireSettings,
  store,
  type Settings,
} from '../fileModels/store.json'

const { InputSpec, Value } = sdk
const operation = {
  access: 'user',
  allowedStatuses: 'only-running',
  visibility: 'enabled',
  warning: null,
  group: null,
} as const

function row(name: string, value: string | number, masked = false) {
  return {
    type: 'single' as const,
    name,
    description: null,
    value: String(value),
    masked,
    copyable: true,
    qr: false,
    launchable: false,
  }
}

export function inspect(op: 'status' | 'reconcile') {
  const status = op === 'status'
  const title = status
    ? i18n('Inspect funding')
    : i18n('Reconcile transactions')
  return sdk.Action.withoutInput(
    op,
    {
      ...operation,
      name: title,
      description: status
        ? i18n('Show the Testnet5 address, funds and payment counts.')
        : i18n('Check saved payments against the node.'),
      warning: status
        ? null
        : i18n(
            'May resubmit saved transactions when enabled or a previous retirement sweep.',
          ),
    },
    async () => {
      const current = requireSettings(await store.read().once())
      const s = await signerStatus(current.version, op)
      return {
        version: '1',
        title,
        message: fundingWarning(s, true),
        result: {
          type: 'group',
          value: [
            row(i18n('Testnet5 funding address'), s.address),
            row(
              i18n('Spendable balance'),
              s.spendable === null ? i18n('Unknown') : s.spendable + ' sats',
            ),
            row(
              i18n('Reserved payout slots'),
              s.slots + ' / ' + current.policy.limit,
            ),
            ...(s.recovery
              ? [row(i18n('Transactions left to check'), s.recovery_remaining)]
              : []),
            row(i18n('Pending'), s.pending),
            row(i18n('Unresolved'), s.unresolved),
            row(i18n('Unconfirmed'), s.unconfirmed),
            row(i18n('Confirmed'), s.confirmed),
          ],
        },
      }
    },
  )
}

export const pause = sdk.Action.withoutInput(
  'pause',
  {
    ...operation,
    name: i18n('Pause payouts'),
    allowedStatuses: 'any',
    description: i18n('Stop signing and automatic rebroadcast.'),
    warning: i18n('Payments already sent cannot be canceled.'),
  },
  async ({ effects }) => {
    return {
      version: '1',
      title: await savePaused(effects),
      message: null,
      result: null,
    }
  },
)

const providers = ['github', 'discord', 'x'] as const
const publicStatus = z.looseObject({
  secure: z.literal(true),
  version: z.string(),
  providers: z.array(z.string()),
})

// Bound the decoded body regardless of Content-Length or compression.
async function readStatus(response: Response) {
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error('Invalid response')
  }
  const reader = response.body.getReader()
  const body = Buffer.alloc(16_384)
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (size + value.byteLength > body.length) {
      await reader.cancel()
      throw new Error('Oversized response')
    }
    body.set(value, size)
    size += value.byteLength
  }
  return publicStatus.parse(JSON.parse(body.toString('utf8', 0, size)))
}

// Probe only the explicitly configured HTTPS origin. A matching installation
// must advertise exactly the configured providers, without duplicates.
async function verifyIngress(settings: Settings) {
  if (!canSignIn(settings))
    throw new Error(
      i18n('Check the HTTPS origin, trusted proxy and providers.'),
    )
  let result: z.infer<typeof publicStatus>
  try {
    const response = await fetch(settings.origin + '/testnet5/app/faucet', {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
      credentials: 'omit',
    })
    result = await readStatus(response)
  } catch {
    throw new Error(
      i18n(
        'Check the HTTPS origin and trusted proxy. The site did not return a secure faucet status.',
      ),
    )
  }
  if (result.version !== settings.version)
    throw new Error(i18n('Settings changed. Review them and try again.'))
  const expected = providers.filter((p) => settings[p])
  if (
    result.providers.length !== expected.length ||
    !expected.every((p) => result.providers.includes(p))
  )
    throw new Error(
      i18n(
        'The sign-in providers on the site do not match StartOS. Check each provider.',
      ),
    )
}

export const enable = sdk.Action.withInput(
  'enable',
  {
    ...operation,
    name: i18n('Enable payouts'),
    description: i18n(
      'Verify the HTTPS site, node and funding before starting payments.',
    ),
  },
  InputSpec.of({
    checked: Value.acknowledgement({
      name: i18n(
        'I tested sign-in and verified that only my proxy can supply the HTTPS header.',
      ),
    }),
  }),
  async () => ({}),
  async ({ effects }) => {
    const current = requireSettings(await store.read().once())
    if (current.recovery || current.retired)
      throw new Error(i18n('Check recovery, ingress and sign-in settings.'))
    await verifyIngress(current)
    const s = await signerStatus(current.version)
    // A prior payment can reserve the last input. Let the signer retry the
    // recorded bytes even if no funds are available for a new payout.
    const retry = s.pending > 0 || s.unresolved > 0
    if (
      s.recovery ||
      !s.node_ready ||
      s.spendable === null ||
      (!retry && (!s.can_enable || s.spendable < current.policy.payout))
    )
      throw new Error(i18n('Check funds, fees and pending payments'))
    await changeSettings(effects, () => ({ enabled: true }), current.version)
  },
)

export const finishRecovery = sdk.Action.withInput(
  'finish-recovery',
  {
    ...operation,
    name: i18n('Complete recovery'),
    warning: i18n(
      'Wallet scans can recover coins but cannot restore missing claim records. Inspect funding before continuing.',
    ),
    description: i18n(
      'Recheck saved transactions and release the recovery lock. Payments stay paused.',
    ),
  },
  InputSpec.of({
    single: Value.acknowledgement({
      name: i18n('This is the only active copy of the wallet.'),
    }),
    history: Value.acknowledgement({
      name: i18n(
        'I reviewed pending payments, unresolved transactions and missing history since the backup.',
      ),
    }),
  }),
  async () => ({}),
  async ({ effects }) => {
    const current = requireSettings(await store.read().once())
    if (!current.recovery) throw new Error(i18n('No recovery in progress.'))
    const s = await signerStatus(current.version, 'reconcile')
    if (
      !s.node_ready ||
      s.spendable === null ||
      s.deposits_limited ||
      !s.recovery ||
      !s.paused
    )
      throw new Error(i18n('Check the node and reconcile transactions.'))
    // A reconcile request checks a bounded batch. Keep all spending disabled
    // until the signer has observed every transaction for this restore.
    if (s.recovery_remaining !== 0)
      throw new Error(
        i18n('Reconcile transactions again. Remaining') +
          ' ' +
          s.recovery_remaining,
      )
    await changeSettings(effects, () => ({ recovery: false }), current.version)
  },
)

export const retire = sdk.Action.withInput(
  'retire',
  {
    ...operation,
    name: i18n('Retire faucet'),
    description: i18n(
      'Pause and settle all payments first. Keep the wallet for late returns.',
    ),
  },
  InputSpec.of({
    confirmed: Value.acknowledgement({
      name: i18n(
        'Permanently stop claims and hide the return address. No funds move yet.',
      ),
    }),
  }),
  async () => ({}),
  async ({ effects }) => {
    const current = requireSettings(await store.read().once())
    await requireSettled(current)
    await changeSettings(effects, () => ({ retired: true }), current.version)
  },
)

async function requireSettled(current: Settings) {
  const s = await signerStatus(current.version)
  if (
    current.enabled ||
    current.recovery ||
    !s.paused ||
    s.recovery ||
    !s.node_ready ||
    s.pending ||
    s.unresolved ||
    s.unconfirmed ||
    s.deposits_limited
  )
    throw new Error(
      i18n('Pause payouts and reconcile outstanding payments first.'),
    )
}

async function requireRetired() {
  const current = requireSettings(await store.read().once())
  if (!current.retired)
    throw new Error(i18n('Retire the faucet before sweeping.'))
  await requireSettled(current)
  return current.version
}

export const previewSweep = sdk.Action.withInput(
  'preview-sweep',
  {
    ...operation,
    name: i18n('Preview retirement sweep'),
    description: i18n('Check the destination, exact fee and net amount.'),
  },
  InputSpec.of({
    destination: Value.text({
      name: i18n('Testnet5 destination'),
      required: true,
      default: null,
      maxLength: 90,
    }),
  }),
  async () => ({}),
  async ({ input }) => {
    const version = await requireRetired()
    const result = await admin(
      { op: 'preview', version, destination: input.destination },
      preview,
    )
    return {
      version: '1',
      title: i18n('Preview retirement sweep'),
      message: i18n(
        'Use the code in Confirm retirement sweep before it expires.',
      ),
      result: {
        type: 'group',
        value: [
          row(i18n('Testnet5 destination'), result.destination),
          row(i18n('Transaction fee'), result.fee + ' sats'),
          row(i18n('Net amount'), result.amount + ' sats'),
          row(i18n('Excluded funds'), result.excluded + ' sats'),
          row(i18n('Expires'), new Date(result.expires * 1000).toISOString()),
          row(i18n('Preview code'), result.token, true),
        ],
      },
    }
  },
)

export const confirmSweep = sdk.Action.withInput(
  'confirm-sweep',
  {
    ...operation,
    name: i18n('Confirm retirement sweep'),
    description: i18n('Send the reviewed amount to the previewed destination.'),
  },
  InputSpec.of({
    token: Value.text({
      name: i18n('Preview code'),
      required: true,
      default: null,
      masked: true,
      minLength: 64,
      maxLength: 64,
    }),
    confirmed: Value.acknowledgement({
      name: i18n(
        'I checked the destination and fee. This transfer cannot be undone.',
      ),
    }),
  }),
  async () => ({}),
  async ({ input }) => {
    const version = await requireRetired()
    const result = await admin(
      { op: 'sweep', version, token: input.token },
      sweep,
    )
    return {
      version: '1',
      title: i18n('Sweep transaction'),
      message: i18n(
        'Reconcile transactions to check submission and confirmation.',
      ),
      result: {
        type: 'single',
        value: result.txid,
        masked: false,
        copyable: true,
        qr: false,
        launchable: false,
      },
    }
  },
)
