import { FileHelper, z } from '@start9labs/start-sdk'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { accountCode, newVersion, validOrigin, validPeer } from '../utils'
import {
  changeSettings,
  defaults,
  policy,
  requireSettings,
  store,
} from '../fileModels/store.json'

const { InputSpec, Value } = sdk
const settingsAction = {
  access: 'user',
  group: null,
  warning: null,
  allowedStatuses: 'any',
  visibility: 'enabled',
} as const

export const ingress = sdk.Action.withInput(
  'ingress',
  {
    ...settingsAction,
    name: i18n('Configure HTTPS'),
    description: i18n(
      'Use a dedicated host and an isolated proxy. Saving pauses payouts.',
    ),
  },
  InputSpec.of({
    origin: Value.text({
      name: i18n('Exact HTTPS origin'),
      required: false,
      default: null,
      placeholder: 'https://testnet5.info',
      maxLength: 300,
    }),
    proxy: Value.text({
      name: i18n('Trusted proxy IP'),
      required: false,
      default: null,
      description: i18n(
        'Enter the immediate peer. Clear both fields to disable sign-in.',
      ),
    }),
    cloudflare: Value.toggle({
      name: i18n('Use Cloudflare visitor IPs for explorer limits'),
      description: i18n(
        'Enable only after verifying that Cloudflare overwrites CF-Connecting-IP and only the isolated proxy can forward it.',
      ),
      default: false,
    }),
  }),
  async () => {
    const { origin, proxy, cloudflare } = requireSettings(
      await store.read().once(),
    )
    return { origin, proxy, cloudflare }
  },
  async ({ effects, input }) => {
    const { origin, proxy, cloudflare } = input
    if (
      (origin || proxy || cloudflare) &&
      (!origin || !validOrigin(origin) || !proxy || !validPeer(proxy))
    )
      throw new Error(
        i18n('Enter a lowercase HTTPS origin without a path and one proxy IP.'),
      )
    await changeSettings(effects, () => ({ origin, proxy, cloudflare }))
    return {
      version: '1',
      title: i18n('Payouts paused'),
      message: null,
      result: null,
    }
  },
)

export function provider(name: 'github' | 'discord' | 'x') {
  const title = { github: 'GitHub', discord: 'Discord', x: 'X' }[name]
  return sdk.Action.withInput(
    'configure-' + name,
    {
      ...settingsAction,
      name: i18n('Configure sign-in') + ' · ' + title,
      description: i18n(
        'Replace both credentials or remove this provider. Saving pauses payouts.',
      ),
    },
    InputSpec.of({
      client_id: Value.text({
        name: i18n('Client ID'),
        required: false,
        default: null,
        maxLength: 512,
      }),
      client_secret: Value.text({
        name: i18n('Client secret'),
        required: false,
        default: null,
        maxLength: 512,
        masked: true,
      }),
      remove: Value.toggle({ name: i18n('Remove provider'), default: false }),
    }),
    async () => ({
      client_id: (await store.read().once())?.[name]?.client_id ?? null,
    }),
    async ({ effects, input }) => {
      const { client_id, client_secret, remove } = input
      if (remove) {
        await changeSettings(effects, () => ({ [name]: null }))
      } else {
        if (
          !client_id ||
          !client_secret ||
          client_id.includes(':') ||
          !/^[!-~]+$/.test(client_id) ||
          !/^[!-~]+$/.test(client_secret)
        )
          throw new Error(
            i18n('Enter both credentials or remove this provider.'),
          )
        await changeSettings(effects, () => ({
          [name]: { client_id, client_secret },
        }))
      }
      return {
        version: '1',
        title: i18n('Payouts paused'),
        message: null,
        result: null,
      }
    },
  )
}

export const operator = sdk.Action.withInput(
  'operator',
  {
    ...settingsAction,
    name: i18n('Set operator account'),
    description: i18n(
      'Bypass only the repeat interval for one GitHub account. Saving pauses payouts.',
    ),
  },
  InputSpec.of({
    id: Value.text({
      name: i18n('Numeric GitHub user ID'),
      required: false,
      default: null,
      masked: true,
      maxLength: 20,
    }),
    remove: Value.toggle({ name: i18n('Remove exception'), default: false }),
  }),
  async () => ({}),
  async ({ effects, input }) => {
    const { id, remove } = input
    if (remove) {
      await changeSettings(effects, () => ({ operator: null }))
    } else {
      if (
        !id ||
        !/^[1-9][0-9]{0,19}$/.test(id) ||
        BigInt(id) > 18446744073709551615n
      )
        throw new Error(
          i18n('Enter a numeric GitHub ID or remove the exception.'),
        )
      await changeSettings(effects, (s) => ({
        operator: accountCode(id, s.identity_key),
      }))
    }
    return {
      version: '1',
      title: i18n('Payouts paused'),
      message: null,
      result: null,
    }
  },
)

const pending = FileHelper.json(
  { base: sdk.volumes.runtime, subpath: 'policy-review.json' },
  z.looseObject({
    version: z.string(),
    token: z.string(),
    expires: z.int(),
    policy,
  }),
)
function field(
  key: keyof Omit<typeof defaults, 'maintenance'>,
  name: string,
  min: number,
  max: number,
  units: string | null = null,
) {
  return Value.number({
    name,
    min,
    max,
    units,
    default: defaults[key],
    required: true,
    integer: true,
    step: 1,
  })
}

export const previewPolicy = sdk.Action.withInput(
  'policy-preview',
  {
    ...settingsAction,
    name: i18n('Preview payout policy'),
    description: i18n(
      'Review the 24-hour total before saving. Zero days allows one lifetime claim. Zero months disables the age check.',
    ),
  },
  InputSpec.of({
    payout: field(
      'payout',
      i18n('Payout per claim'),
      1000,
      100_000_000,
      'sats',
    ),
    limit: field('limit', i18n('Payouts per rolling 24 hours'), 1, 10_000),
    repeat_days: field('repeat_days', i18n('Days between claims'), 0, 36_500),
    min_age_months: field(
      'min_age_months',
      i18n('Minimum account age in months'),
      0,
      1200,
    ),
    max_chain: field(
      'max_chain',
      i18n('Unconfirmed payouts per funding output'),
      1,
      64,
    ),
    max_fee_rate: field(
      'max_fee_rate',
      i18n('Maximum fee rate'),
      1,
      1000,
      'sat/vB',
    ),
    max_fee: field(
      'max_fee',
      i18n('Maximum fee per transaction'),
      1,
      1_000_000,
      'sats',
    ),
    maintenance: Value.toggle({
      name: i18n('Prepare reserve outputs automatically'),
      default: defaults.maintenance,
    }),
  }),
  async () => requireSettings(await store.read().once()).policy,
  async ({ effects, input }) => {
    const { version } = requireSettings(await store.read().once())
    const { payout, limit } = input
    const token = newVersion()
    await pending.write(effects, {
      version,
      policy: input,
      token,
      expires: Date.now() + 600_000,
    })
    return {
      version: '1',
      title: i18n('24-hour payouts, excluding fees'),
      message:
        payout +
        ' × ' +
        limit +
        ' = ' +
        payout * limit +
        ' sats (' +
        ((payout * limit) / 1e8).toFixed(8) +
        ' tBTC). ' +
        i18n('Copy the code to Save payout policy within ten minutes.'),
      result: {
        type: 'single',
        value: token,
        masked: true,
        copyable: true,
        qr: false,
        launchable: false,
      },
    }
  },
)

export const savePolicy = sdk.Action.withInput(
  'policy-save',
  {
    ...settingsAction,
    name: i18n('Save payout policy'),
    description: i18n('Apply the reviewed limits and pause payouts.'),
  },
  InputSpec.of({
    token: Value.text({
      name: i18n('Preview code'),
      required: true,
      default: null,
      masked: true,
      maxLength: 32,
    }),
  }),
  async () => ({}),
  async ({ effects, input }) => {
    const review = await pending.read().once()
    if (!review || input.token !== review.token || Date.now() >= review.expires)
      throw new Error(i18n('Preview the policy again.'))
    await changeSettings(
      effects,
      () => ({ policy: review.policy }),
      review.version,
    )
    return {
      version: '1',
      title: i18n('Payouts paused'),
      message: null,
      result: null,
    }
  },
)
