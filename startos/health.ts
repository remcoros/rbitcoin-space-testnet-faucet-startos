import { z } from '@start9labs/start-sdk'
import { i18n } from './i18n'
import { testnet5Genesis } from './utils'
import { signerStatus } from './admin'
import { canSignIn, type Settings } from './fileModels/store.json'

const chain = z.looseObject({
  chain: z.string(),
  blocks: z.int(),
  headers: z.int(),
  initialblockdownload: z.boolean(),
})
const readiness = z.looseObject({
  networks: z.looseObject({
    testnet5: z.looseObject({
      rpc: z.string(),
      electrum: z.boolean(),
      address_index: z.enum(['unknown', 'on', 'off']),
    }),
  }),
})

export async function checkNode(rpc: URL, cookie: string, signal: AbortSignal) {
  const options = {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  }
  async function call(method: string, params: number[]) {
    const response = await fetch(rpc, {
      ...options,
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Basic ' + Buffer.from(cookie).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: method, method, params }),
    })
    if (!response.ok) throw new Error('RPC failed')
    return z.looseObject({ result: z.unknown() }).parse(await response.json())
      .result
  }
  try {
    const [genesis, info] = await Promise.all([
      call('getblockhash', [0]),
      call('getblockchaininfo', []),
    ])
    const state = chain.parse(info)
    if (genesis !== testnet5Genesis || state.chain !== 'testnet5')
      return {
        result: 'failure' as const,
        message: i18n('Wrong network. Check rbitcoin Testnet5'),
      }
    if (state.initialblockdownload || state.blocks !== state.headers)
      return {
        result: 'starting' as const,
        waiting: true,
        message:
          i18n('Waiting for Testnet5 synchronization') +
          ' ' +
          state.blocks +
          '/' +
          state.headers,
      }
    return {
      result: 'success' as const,
      message: i18n('Testnet5 node synchronized'),
    }
  } catch {
    return {
      result: 'failure' as const,
      message: i18n('Check Testnet5 RPC and credentials'),
    }
  }
}

export async function checkIndex(
  site: string,
  esplora: string,
  signal: AbortSignal,
) {
  const options = {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    redirect: 'error' as const,
  }
  try {
    const [ready, tip] = await Promise.all([
      fetch(site + '/readyz', options),
      fetch(esplora + '/blocks/tip/height', options),
    ])
    const state = readiness.parse(await ready.json()).networks.testnet5
    if (state.address_index === 'unknown')
      return {
        result: 'starting' as const,
        waiting: true,
        message: i18n('Waiting for the address history index'),
      }
    if (
      state.rpc !== 'ok' ||
      state.address_index !== 'on' ||
      !state.electrum ||
      !tip.ok ||
      !/^\d+$/.test((await tip.text()).trim())
    )
      throw new Error('Index not ready')
    return {
      result: 'success' as const,
      message: i18n('Electrum, Esplora and the address index are ready'),
    }
  } catch {
    return {
      result: 'failure' as const,
      message: i18n(
        'Enable RPC, Electrum, Esplora and the address history index',
      ),
    }
  }
}

export function signerChecks(settings: Settings) {
  // Coalesce concurrent checks into one wallet scan. Do not retain stale data.
  let pending: ReturnType<typeof signerStatus> | undefined
  function read(signal: AbortSignal) {
    pending ??= signerStatus(settings.version, 'status', signal).finally(() => {
      pending = undefined
    })
    return pending
  }
  const offline = {
    result: 'failure' as const,
    message: i18n('Check the signer and its logs'),
  }
  return {
    signer: async (signal: AbortSignal) => {
      try {
        const value = await read(signal)
        if (
          value.recovery !== settings.recovery ||
          value.paused !== !settings.enabled
        )
          return offline
        return {
          result: 'success' as const,
          message: i18n('Signer is responding'),
        }
      } catch {
        return offline
      }
    },
    funding: async (signal: AbortSignal) => {
      try {
        const { spendable, node_ready, deposits_limited, can_enable } =
          await read(signal)
        if (deposits_limited)
          return {
            result: 'failure' as const,
            message: i18n(
              'Deposit scan incomplete. Only recorded change is available. Check the node before funding or retiring',
            ),
          }
        if (!node_ready || spendable === null)
          return {
            result: 'failure' as const,
            message: i18n('Balance unknown. Check the node and index'),
          }
        if (settings.retired)
          return {
            result: 'disabled' as const,
            message: i18n('Faucet retired'),
          }
        if (spendable < settings.policy.payout)
          return {
            result: 'failure' as const,
            message: i18n('Add confirmed Testnet5 funds'),
          }
        if (!can_enable && !settings.recovery)
          return {
            result: 'failure' as const,
            message: i18n('Check funds, fees and pending payments'),
          }
        return {
          result: 'success' as const,
          message: i18n('Spendable balance') + ' · ' + spendable + ' sats',
        }
      } catch {
        return offline
      }
    },
    claims: async (signal: AbortSignal) => {
      if (settings.recovery)
        return {
          result: 'disabled' as const,
          message: i18n('Complete recovery before enabling payouts'),
        }
      if (settings.retired)
        return { result: 'disabled' as const, message: i18n('Faucet retired') }
      if (!settings.enabled)
        return { result: 'disabled' as const, message: i18n('Payouts paused') }
      try {
        const state = await read(signal)
        if (!state.node_ready || !canSignIn(settings))
          return {
            result: 'failure' as const,
            message: i18n('Check Testnet5 and sign-in settings'),
          }
        if (state.slots >= settings.policy.limit)
          return {
            result: 'starting' as const,
            waiting: true,
            message: i18n('Waiting for a free payout slot'),
          }
        if (!state.available)
          return {
            result: 'failure' as const,
            message: i18n('Check funds, fees and pending payments'),
          }
        return {
          result: 'success' as const,
          message: i18n('Signer accepts claims'),
        }
      } catch {
        return offline
      }
    },
  }
}
