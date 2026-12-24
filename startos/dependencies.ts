import { sdk } from './sdk'
import { i18n } from './i18n'
import { nodePackageId, nodeVersionRange } from './utils'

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
    versionRange: nodeVersionRange,
    healthChecks: ['rpc', 'electrum', 'esplora'],
  }),
)
