import { z } from '@start9labs/start-sdk'
import { i18n } from './i18n'
import { testnet5Genesis } from './utils'
import { fundingWarning, signerStatus, type SignerStatus } from './admin'
import { payoutsEnabled, type Settings } from './fileModels/store.json'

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
    if (state.rpc !== 'ok')
      return {
        result: 'failure' as const,
        message: i18n('Check Testnet5 RPC and credentials'),
      }
    if (!state.electrum)
      return {
        result: 'failure' as const,
        message: i18n('Check the Electrum connection'),
      }
    if (ready.status !== 200) throw new Error('Explorer not ready')
    if (!tip.ok || !/^\d+$/.test((await tip.text()).trim()))
      return {
        result: 'failure' as const,
        message: i18n('Check Esplora and its block height'),
      }
    if (state.address_index === 'unknown')
      return {
        result: 'starting' as const,
        waiting: true,
        message: i18n('Waiting for the address history index'),
      }
    if (state.address_index !== 'on')
      return {
        result: 'failure' as const,
        message: i18n('Enable the address history index'),
      }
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
  // The socket has its own deadline. A canceled check only stops its own wait.
  let pending: ReturnType<typeof signerStatus> | undefined
  function read(signal: AbortSignal) {
    signal.throwIfAborted()
    const scan = (pending ??= signerStatus(settings.version).finally(() => {
      pending = undefined
    }))
    return new Promise<SignerStatus>((resolve, reject) => {
      const cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
      scan
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', cancel))
    })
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
          value.paused !== !payoutsEnabled(settings)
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
        const state = await read(signal)
        const { spendable, can_enable, pending, unresolved } = state
        const warning = fundingWarning(state)
        if (warning || spendable === null)
          return {
            result: 'failure' as const,
            message:
              warning ?? i18n('Balance unknown. Check the node and index'),
          }
        if (settings.retired)
          return {
            result: 'disabled' as const,
            message: i18n('Faucet retired'),
          }
        if (spendable < settings.policy.payout)
          return {
            result: 'failure' as const,
            message:
              pending || unresolved
                ? i18n('Funds are reserved. Reconcile pending payments')
                : i18n('Add confirmed Testnet5 funds'),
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
      try {
        const state = await read(signal)
        if (!settings.enabled && !state.paused) return offline
        if (state.paused && (!settings.enabled || payoutsEnabled(settings)))
          return {
            result: 'disabled' as const,
            message: i18n('Payouts paused'),
          }
        if (!state.node_ready || !payoutsEnabled(settings))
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
