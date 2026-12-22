import { FileHelper, z, type T } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { i18n } from '../i18n'
import {
  cloudflaredPackageId,
  newVersion,
  validOrigin,
  validProxy,
  validStoredPeer,
} from '../utils'

const credential = z.string().regex(/^[!-~]{1,512}$/)
const client = z
  .looseObject({
    client_id: credential.refine((id) => !id.includes(':')),
    client_secret: credential,
  })
  .nullable()
const code = z.string().regex(/^[0-9a-f]{64}$/)
const epoch = z.string().regex(/^[0-9a-f]{32}$/)

export const bounds = {
  payout: { min: 1_000, max: 100_000_000 },
  limit: { min: 1, max: 10_000 },
  repeat_days: { min: 0, max: 36_500 },
  min_age_months: { min: 0, max: 1_200 },
  max_chain: { min: 1, max: 64 },
  max_fee_rate: { min: 1, max: 1_000 },
  max_fee: { min: 1, max: 1_000_000 },
}

function integer({ min, max }: { min: number; max: number }) {
  return z.int().min(min).max(max)
}

export const policy = z.looseObject({
  payout: integer(bounds.payout),
  limit: integer(bounds.limit),
  repeat_days: integer(bounds.repeat_days),
  min_age_months: integer(bounds.min_age_months),
  max_chain: integer(bounds.max_chain),
  max_fee_rate: integer(bounds.max_fee_rate),
  max_fee: integer(bounds.max_fee),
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
  proxy: z
    .union([
      z.literal(cloudflaredPackageId),
      z.string().refine(validStoredPeer),
    ])
    .nullable(),
  cloudflare: z.boolean().default(false),
  github: client,
  discord: client,
  x: client,
})

export type Settings = z.infer<typeof schema>

// Keep recovery and Configure HTTPS usable for older stores. Never pass a
// multicast peer to either daemon or resume spending with that configuration.
const readableSettings = schema.transform((value): Settings => {
  if (value.proxy && !validProxy(value.proxy)) {
    return {
      ...value,
      enabled: false,
      origin: null,
      proxy: null,
      cloudflare: false,
    }
  }
  return value
})

export const store = FileHelper.json(
  { base: sdk.volumes.startos, subpath: 'store.json' },
  readableSettings,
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

export function payoutsEnabled(settings: Settings) {
  return (
    settings.enabled &&
    !settings.recovery &&
    !settings.retired &&
    canSignIn(settings)
  )
}

// Preserve unknown fields in the settings store, but the web process accepts
// only these two values and must never receive other restored records.
export function webClient(value: Settings['github']) {
  return (
    value && { client_id: value.client_id, client_secret: value.client_secret }
  )
}

// Changing any setting invalidates the displayed quote and pauses spending.
// A stale enable or approval must never undo a more recent pause.
export async function changeSettings(
  effects: T.Effects,
  change: (current: Settings) => Partial<Settings>,
  expectedVersion?: string,
) {
  const version = newVersion()
  await store.update(effects, (value) => {
    const current = requireSettings(value)
    if (expectedVersion && current.version !== expectedVersion) {
      throw new Error(i18n('Settings changed. Review them and try again.'))
    }
    const next = {
      ...current,
      enabled: false,
      ...change(current),
      version,
    }
    if (next.enabled && !payoutsEnabled(next)) {
      throw new Error(i18n('Check recovery, ingress and sign-in settings.'))
    }
    return next
  })
  return version
}
