import { z } from '@start9labs/start-sdk'
import { createConnection } from 'node:net'
import { sdk } from './sdk'
import { i18n } from './i18n'

type Request =
  | { op: 'status' }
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
  const timeout = AbortSignal.timeout(request.op === 'status' ? 12_000 : 60_000)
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
