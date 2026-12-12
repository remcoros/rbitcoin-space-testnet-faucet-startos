import { FileHelper, z, type T } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { i18n } from '../i18n'
import { newVersion, validOrigin, validPeer } from '../utils'

const credential = z.string().regex(/^[!-~]{1,512}$/)
const client = z
  .looseObject({
    client_id: credential.refine((id) => !id.includes(':')),
    client_secret: credential,
  })
  .nullable()
const code = z.string().regex(/^[0-9a-f]{64}$/)
const epoch = z.string().regex(/^[0-9a-f]{32}$/)

export const policy = z.looseObject({
  payout: z.int().min(1000).max(100_000_000),
  limit: z.int().min(1).max(10_000),
  repeat_days: z.int().min(0).max(36_500),
  min_age_months: z.int().min(0).max(1_200),
  max_chain: z.int().min(1).max(64),
  max_fee_rate: z.int().min(1).max(1_000),
  max_fee: z.int().min(1).max(1_000_000),
  maintenance: z.boolean(),
})

export const defaults = {
  payout: 1_000_000,
  limit: 500,
  repeat_days: 0,
  min_age_months: 6,
  max_chain: 8,
  max_fee_rate: 10,
  max_fee: 10_000,
  maintenance: true,
}

// Never repair malformed settings with fresh credentials or a new identity.
const schema = z.looseObject({
  identity_key: code,
  version: epoch,
  enabled: z.boolean(),
  recovery: z.boolean(),
  retired: z.boolean(),
  policy,
  operator: code.nullable(),
  origin: z.string().refine(validOrigin).nullable(),
  proxy: z.string().refine(validPeer).nullable(),
  cloudflare: z.boolean().default(false),
  github: client,
  discord: client,
  x: client,
})

export type Settings = z.infer<typeof schema>
export const store = FileHelper.json(
  { base: sdk.volumes.startos, subpath: 'store.json' },
  schema,
)

export function requireSettings(value: Settings | null) {
  if (!value)
    throw new Error(i18n('Missing faucet settings. Restore a backup.'))
  return value
}

export function canSignIn(settings: Settings) {
  return Boolean(
    settings.origin &&
    settings.proxy &&
    (settings.github || settings.discord || settings.x),
  )
}

// Changing any setting invalidates the displayed quote and pauses spending.
// A stale enable or approval must never undo a more recent pause.
export async function changeSettings(
  effects: T.Effects,
  change: (current: Settings) => Partial<Settings>,
  expectedVersion?: string,
) {
  await store.update(effects, (value) => {
    const current = requireSettings(value)
    if (expectedVersion && current.version !== expectedVersion) {
      throw new Error(i18n('Settings changed. Review them and try again.'))
    }
    const next = {
      ...current,
      enabled: false,
      ...change(current),
      version: newVersion(),
    }
    if (next.enabled && (next.recovery || next.retired || !canSignIn(next))) {
      throw new Error(i18n('Check recovery, ingress and sign-in settings.'))
    }
    return next
  })
}
