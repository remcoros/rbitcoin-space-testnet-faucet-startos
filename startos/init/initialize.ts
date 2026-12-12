import { randomBytes } from 'node:crypto'
import { chmod } from 'node:fs/promises'
import { sdk } from '../sdk'
import { i18n } from '../i18n'
import {
  newVersion,
  signerBinary,
  walletMount,
  writableDirectory,
} from '../utils'
import { changeSettings, defaults, store } from '../fileModels/store.json'
import { finishRecovery } from '../actions/operations'

export const initialize = sdk.setupOnInit(async (effects, kind) => {
  await chmod(sdk.volumes.startos.path, 0o700)
  if (kind === 'install') {
    await writableDirectory(sdk.volumes.wallet.path)
    await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'faucet' },
      sdk.Mounts.of().mountVolume(walletMount),
      'wallet-init',
      async (sub) => {
        await sub.execFail([signerBinary, 'init', walletMount.mountpoint])
      },
    )
    await store.write(effects, {
      identity_key: randomBytes(32).toString('hex'),
      version: newVersion(),
      enabled: false,
      recovery: false,
      retired: false,
      policy: defaults,
      operator: null,
      origin: null,
      proxy: null,
      cloudflare: false,
      github: null,
      discord: null,
      x: null,
    })
  }
  if (kind === 'restore') {
    await changeSettings(effects, () => ({ recovery: true }))
  }
  if (await store.read((settings) => settings.recovery).const(effects)) {
    await sdk.action.createOwnTask(effects, finishRecovery, 'important', {
      reason: i18n(
        'Check signer copies, payment history and pending transactions after restore',
      ),
    })
  }
})
