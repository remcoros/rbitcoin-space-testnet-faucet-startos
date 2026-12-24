import {
  ExtendedVersion,
  FileHelper,
  VersionRange,
} from '@start9labs/start-sdk'
import * as fs from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { sdk } from './sdk'
import { i18n } from './i18n'
import {
  store,
  requireSettings,
  payoutsEnabled,
  webClient,
} from './fileModels/store.json'
import { checkIndex, checkNode, signerChecks } from './health'
import {
  claimsSocket,
  cloudflaredPackageId,
  cookieMountpoint,
  cookiePath,
  nodeMinimumVersion,
  nodePackageId,
  nodePorts,
  nodeVersionRange,
  signerBinary,
  readerPort,
  uiPort,
  validPeer,
  walletMount,
  writableDirectory,
} from './utils'

const supportedNodeVersions = VersionRange.parse(nodeVersionRange)

// These private directories are mounted read-only and independently.
// Never serialize the entire store into either subcontainer.
async function configure(name: 'web' | 'signer', config: object) {
  const path = sdk.volumes.runtime.subpath(name)
  await writableDirectory(path)
  const file = path + '/' + name + '.json'
  await fs.writeFile(file + '.new', JSON.stringify(config), { mode: 0o400 })
  await fs.chown(file + '.new', 65532, 65532)
  await fs.rename(file + '.new', file)
}

export const main = sdk.setupMain(async ({ effects }) => {
  function nodeFailure(message: string) {
    return sdk.Daemons.of(effects).addHealthCheck('node', {
      ready: {
        display: i18n('Testnet5 node'),
        trigger: sdk.trigger.onceTrigger,
        gracePeriod: 0,
        fn: () => ({ result: 'failure', message }),
      },
      requires: [],
    })
  }
  const supported = await sdk
    .getServiceManifest(effects, nodePackageId, (m) => {
      if (m?.id !== nodePackageId || !m.volumes.includes('public')) return false
      try {
        return ExtendedVersion.parse(m.version).satisfies(supportedNodeVersions)
      } catch {
        return false
      }
    })
    .const()
  if (!supported)
    return nodeFailure(
      i18n('Install rbitcoin Testnet5 ${version} or later', {
        version: nodeMinimumVersion,
      }),
    )

  const address = (hostId: keyof typeof nodePorts) =>
    sdk.host
      .getBridgeAddress(effects, {
        packageId: nodePackageId,
        hostId,
        internalPort: nodePorts[hostId],
        ssl: false,
      })
      .const()
  const [rpc, electrum, esplora] = await Promise.all([
    address('rpc'),
    address('electrum'),
    address('esplora'),
  ])
  if (!rpc || !electrum || !esplora)
    return nodeFailure(
      i18n('Enable RPC, Electrum, Esplora and the address history index'),
    )

  const settings = requireSettings(await store.read().const(effects))
  const { identity_key, version, origin, github, discord, x, policy } = settings
  const followsCloudflared = settings.proxy === cloudflaredPackageId
  let proxy = settings.proxy
  if (followsCloudflared) {
    // Authenticate the incoming socket peer using the live package IP.
    // Drop trust when the package is removed.
    const installed = await sdk
      .getServiceManifest(effects, cloudflaredPackageId, (m) => Boolean(m))
      .const()
    const ip = installed
      ? await sdk
          .getContainerIp(effects, { packageId: cloudflaredPackageId })
          .const()
      : null
    proxy = ip && validPeer(ip) ? ip : null
  }
  const runtimeSettings = { ...settings, proxy }
  const rpcUrl = new URL('http://' + rpc)
  const esploraUrl = 'http://' + esplora
  const { runtime, history } = sdk.volumes
  await Promise.all([
    writableDirectory(history.path),
    writableDirectory(runtime.subpath('claims')),
    writableDirectory(runtime.subpath('admin')),
    configure('web', {
      origin: proxy ? origin : null,
      proxy: origin ? proxy : null,
      payout: policy.payout,
      repeat_days: policy.repeat_days,
      min_age_months: policy.min_age_months,
      version,
      identity_key,
      github: webClient(github),
      discord: webClient(discord),
      x: webClient(x),
      socket: claimsSocket,
    }),
    configure('signer', {
      enabled: payoutsEnabled(runtimeSettings),
      recovery: settings.recovery,
      retired: settings.retired,
      maintenance: policy.maintenance,
      version,
      payout: policy.payout,
      limit: policy.limit,
      repeat_days: policy.repeat_days,
      max_chain: policy.max_chain,
      max_fee_rate: policy.max_fee_rate,
      max_fee: policy.max_fee,
      operator: settings.operator,
      rpc: rpcUrl.origin,
      cookie: cookiePath,
      esplora: esploraUrl,
      wallet_dir: walletMount.mountpoint,
      socket: claimsSocket,
      admin_socket: '/admin/admin.sock',
    }),
  ])
  const nodeMount = {
    dependencyId: nodePackageId,
    volumeId: 'public' as const,
    subpath: null,
    mountpoint: cookieMountpoint,
    readonly: true,
    idmap: [{ fromId: 0, toId: 65532 }],
  }
  const signer = sdk.SubContainer.of(
    effects,
    { imageId: 'faucet' },
    sdk.Mounts.of()
      .mountVolume(walletMount)
      .mountVolume({
        volume: runtime,
        subpath: 'signer',
        mountpoint: '/settings',
        readonly: true,
      })
      .mountVolume({
        volume: runtime,
        subpath: 'claims',
        mountpoint: '/run/faucet',
        readonly: false,
      })
      .mountVolume({
        volume: runtime,
        subpath: 'admin',
        mountpoint: '/admin',
        readonly: false,
      })
      .mountDependency(nodeMount),
    'signer',
  )
  // The node replaces its root-owned 0600 cookie by rename. Subscribe through
  // the directory mount so the private node health check tracks rotations.
  const cookie = (
    await FileHelper.string((await signer.rootfs) + cookiePath)
      .read()
      .const(effects)
  )?.trimEnd()
  if (!cookie || !/^[^:\r\n]+:[^\r\n]+$/.test(cookie))
    return nodeFailure(i18n('Check Testnet5 RPC and credentials'))
  // The explorer receives only this per-launch loopback credential. The
  // separate reader has no settings, wallet, claims or admin mount.
  const readerPassword = randomBytes(32).toString('hex')
  const ip = await sdk.getContainerIp(effects).const()
  const site =
    'http://' + (ip.includes(':') ? '[' + ip + ']' : ip) + ':' + uiPort
  const checks = signerChecks(runtimeSettings)
  return sdk.Daemons.of(effects)
    .addDaemon('rpc-reader', {
      subcontainer: sdk.SubContainer.of(
        effects,
        { imageId: 'faucet' },
        sdk.Mounts.of().mountDependency(nodeMount),
        'rpc-reader',
      ),
      exec: {
        command: [signerBinary, 'rpc-reader'],
        env: {
          NODE_RPC: rpcUrl.origin,
          NODE_COOKIE: cookiePath,
          READER_PORT: String(readerPort),
          READER_PASSWORD: readerPassword,
        },
      },
      ready: {
        display: i18n('Explorer RPC listener'),
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, readerPort, {
            successMessage: i18n('Explorer RPC listener'),
            errorMessage: i18n('Check the explorer RPC connection'),
          }),
      },
      requires: [],
    })
    .addDaemon('explorer', {
      subcontainer: sdk.SubContainer.of(
        effects,
        { imageId: 'faucet' },
        sdk.Mounts.of()
          .mountVolume({
            volume: history,
            subpath: null,
            mountpoint: '/data',
            readonly: false,
          })
          .mountVolume({
            volume: runtime,
            subpath: 'web',
            mountpoint: '/settings',
            readonly: true,
          })
          .mountVolume({
            volume: runtime,
            subpath: 'claims',
            mountpoint: '/run/faucet',
            readonly: true,
          }),
        'explorer',
      ),
      exec: {
        command: sdk.useEntrypoint(),
        env: {
          LISTEN_ADDR: '[::]:' + uiPort,
          WEB_DIR: '/srv/web',
          SITE_NAME: origin
            ? new URL(origin).hostname.slice(0, 40)
            : 'testnet5.info',
          ...(origin ? { SITE_URL: origin } : {}),
          ...(settings.cloudflare && origin && proxy
            ? {
                TRUSTED_PROXIES: proxy,
                TRUSTED_PROXY_HEADER: 'CF-Connecting-IP',
              }
            : {}),
          DATA_DIR: '/data',
          FAUCET_CONFIG: '/settings/web.json',
          TESTNET5_RPC_HOST: '127.0.0.1',
          TESTNET5_RPC_PORT: String(readerPort),
          TESTNET5_RPC_USER: 'explorer',
          TESTNET5_RPC_PASSWORD: readerPassword,
          TESTNET5_ELECTRUM_ADDR: electrum,
          TESTNET5_ESPLORA_URL: esploraUrl,
          BROADCAST_ENABLED: 'false',
          MCP_ENABLED: 'false',
          LOG_REQUESTS: 'off',
          LOG_CLIENT_ADDR: 'false',
          CLOUDFLARE_WEB_ANALYTICS: 'false',
        },
      },
      ready: {
        display: i18n('Testnet5 explorer'),
        fn: (signal) =>
          sdk.healthCheck.checkWebUrl(effects, site + '/testnet5/', {
            accept: (r) => r.ok,
            signal,
            successMessage: i18n('Explorer is responding'),
            errorMessage: i18n('Check the explorer logs'),
          }),
      },
      requires: ['rpc-reader'],
    })
    .addDaemon('signer', {
      subcontainer: signer,
      exec: {
        command: [signerBinary],
        env: { FAUCET_SIGNER_CONFIG: '/settings/signer.json' },
      },
      ready: { display: i18n('Wallet signer'), fn: checks.signer },
      requires: [],
    })
    .addHealthCheck('node', {
      ready: {
        display: i18n('Testnet5 node'),
        fn: (signal) => checkNode(rpcUrl, cookie, signal),
      },
      requires: [],
    })
    .addHealthCheck('index', {
      ready: {
        display: i18n('Address history'),
        fn: (signal) => checkIndex(site, esploraUrl, signal),
      },
      requires: ['explorer'],
    })
    .addHealthCheck('funding', {
      ready: { display: i18n('Funding'), fn: checks.funding },
      requires: [],
    })
    .addHealthCheck('claims', {
      ready: {
        display: i18n('Claim availability'),
        fn:
          followsCloudflared &&
          !proxy &&
          !settings.recovery &&
          !settings.retired
            ? () => ({
                result: 'failure',
                message: i18n(
                  'Start the Cloudflare Tunnel service to restore sign-in.',
                ),
              })
            : checks.claims,
        gracePeriod: 0,
      },
      requires: [],
    })
})
