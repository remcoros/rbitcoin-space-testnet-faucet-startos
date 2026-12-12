import { sdk } from './sdk'
import { i18n } from './i18n'
import { nodePackageId, nodeVersions } from './utils'

export const dependencies = sdk.Dependencies.of().addDependency(
  sdk.Dependency.required(nodePackageId, {
    description: i18n(
      'Enable RPC, Electrum, Esplora and the address history index',
    ),
    metadata: {
      title: 'rbitcoin Testnet5',
      icon: 'assets/rbitcoin.png',
    },
    kind: 'running',
    versionRange: nodeVersions.map((v) => '=' + v).join(' || '),
    healthChecks: ['rpc', 'electrum', 'esplora'],
  }),
)
