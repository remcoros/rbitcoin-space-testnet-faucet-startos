import { z, type T } from '@start9labs/start-sdk'
import { createConnection } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { sdk } from './sdk'
import { i18n } from './i18n'
import {
  changeSettings,
  requireSettings,
  store,
  type Settings,
} from './fileModels/store.json'

type Request =
  | { op: 'status' }
  | { op: 'pause'; version: string }
  | { op: 'reconcile'; version: string }
  | { op: 'preview'; version: string; destination: string }
  | { op: 'sweep'; version: string; token: string }

const count = z.int().nonnegative()
const status = z.looseObject({
  version: z.string(),
  address: z.string(),
  spendable: count.nullable(),
  slots: count,
  pending: count,
  unresolved: count,
  confirmed: count,
  unconfirmed: count,
  available: z.boolean(),
  can_enable: z.boolean(),
  node_ready: z.boolean(),
  deposits_limited: z.boolean(),
  history_gap: z.boolean(),
  paused: z.boolean(),
  recovery: z.boolean(),
  recovery_remaining: count,
})
export const preview = z.looseObject({
  destination: z.string(),
  fee: count,
  amount: count,
  excluded: count,
  token: z.hash('sha256'),
  expires: count,
})
export const sweep = z.looseObject({ txid: z.hash('sha256') })

// This socket is visible to the StartOS action runtime and signer only.
// Do not forward arbitrary messages or log a request, token or server response.
function exchange(request: Request, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(
    request.op === 'status' || request.op === 'pause' ? 12_000 : 60_000,
  )
  const abort = signal ? AbortSignal.any([timeout, signal]) : timeout
  return new Promise((resolve, reject) => {
    const socket = createConnection({
      path: sdk.volumes.runtime.subpath('admin/admin.sock'),
      signal: abort,
    })
    let buffer = Buffer.alloc(0)
    socket.once('connect', () => socket.write(JSON.stringify(request) + '\n'))
    socket.on('error', reject)
    socket.on('close', () => reject(new Error('Closed admin socket')))
    socket.on('data', (chunk) => {
      if (buffer.length + chunk.length > 65536) return socket.destroy()
      buffer = Buffer.concat([buffer, chunk])
      const end = buffer.indexOf(10)
      if (end < 0) return
      socket.destroy()
      try {
        resolve(JSON.parse(buffer.subarray(0, end).toString('utf8')))
      } catch {
        reject(new Error('Invalid admin reply'))
      }
    })
  })
}

export async function admin<T>(
  request: Request,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
) {
  const reply = await exchange(request, signal).catch(() => null)
  const parsed = schema.safeParse(reply)
  if (!parsed.success) {
    if (z.looseObject({ error: z.literal('stale') }).safeParse(reply).success)
      throw new Error(i18n('Settings changed. Review them and try again.'))
    throw new Error(
      request.op === 'sweep' || request.op === 'preview'
        ? i18n(
            'Check the destination, preview and unsettled payments. Reconcile before retrying.',
          )
        : i18n('Check the signer and its logs'),
    )
  }
  return parsed.data
}

export async function signerStatus(
  version: string,
  op: 'status' | 'reconcile' = 'status',
  signal?: AbortSignal,
) {
  const result = await admin(
    op === 'status' ? { op } : { op, version },
    status,
    signal,
  )
  if (result.version !== version)
    throw new Error(i18n('Settings changed. Review them and try again.'))
  return result
}

export type SignerStatus = Awaited<ReturnType<typeof signerStatus>>

export function fundingWarning(s: SignerStatus, inspect = false) {
  if (!s.node_ready || s.spendable === null)
    return i18n('Balance unknown. Check the node and index')
  if (s.deposits_limited)
    return i18n(
      'Wallet scan incomplete. Deposits or change outputs may be missing. Check the node before funding or retiring',
    )
  if (s.history_gap && (s.recovery || inspect))
    return i18n(
      'Recovered coins without matching claim history. Review missing payments before enabling payouts',
    )
  return null
}

// Explicit Pause always requires confirmation. Configuration edits need
// the same handshake if they turn off a previously enabled faucet.
export async function savePaused(
  effects: T.Effects,
  change?: (current: Settings) => Partial<Settings>,
  expectedVersion?: string,
) {
  const current = requireSettings(await store.read().once())
  const version = await changeSettings(
    effects,
    change ?? (() => ({})),
    expectedVersion ?? current.version,
  )
  if (change && !current.enabled) return i18n('Settings saved')
  return confirmPause(effects, current.version, version)
}

// A settings write schedules a restart. Waiting for that restart inside an
// action can block it. Ask the current signer to durably disable its version.
async function confirmPause(
  effects: T.Effects,
  previous: string,
  version: string,
) {
  const service = await sdk
    .getStatus(effects)
    .once()
    .catch(() => null)
  if (service?.desired.main === 'stopped' && service.started === null)
    return i18n('Service stopped. Payouts will remain paused on startup.')

  const display = (
    result: 'starting' | 'failure' | 'disabled',
    message: string,
  ) =>
    effects
      .setHealth({
        id: 'claims',
        name: i18n('Claim availability'),
        ...(result === 'starting' ? { result, waiting: true } : { result }),
        message,
      })
      .catch(() => null)

  await display('starting', i18n('Pausing payouts'))
  const signal = AbortSignal.timeout(12_000)
  const ack = await admin(
    { op: 'pause', version: previous },
    z.looseObject({ paused: z.literal(true), version: z.literal(previous) }),
    signal,
  ).catch(() => null)
  // The socket may disappear during restart. Only the next, paused signer
  // can stand in for an acknowledgement from the previous one.
  let confirmed = Boolean(ack)
  while (!confirmed && !signal.aborted) {
    const next = await signerStatus(version, 'status', signal).catch(() => null)
    if (next) {
      confirmed = next.paused
      break
    }
    await delay(500, undefined, { signal }).catch(() => null)
  }
  if ((await store.read().once())?.version !== version)
    throw new Error(i18n('Settings changed. Review them and try again.'))
  if (!confirmed) {
    const message = i18n(
      'Pause requested but unconfirmed. Stop the service and check the signer.',
    )
    await display('failure', message)
    throw new Error(message)
  }
  await display('disabled', i18n('Payouts paused'))
  return i18n('Payouts paused')
}
