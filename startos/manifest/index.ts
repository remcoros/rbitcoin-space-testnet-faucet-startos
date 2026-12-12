import { setupManifest } from '@start9labs/start-sdk'
import { long, short } from './i18n'

export const manifest = setupManifest({
  id: 'rbitcoin-space-testnet-faucet',
  title: 'rbitcoin.space Testnet5 Faucet',
  license: 'MIT',
  packageRepo:
    'https://github.com/remcoros/rbitcoin-space-testnet-faucet-startos',
  upstreamRepo: 'https://github.com/remcoros/rbitcoin-space',
  marketingUrl: 'https://github.com/remcoros/rbitcoin-space',
  donationUrl: null,
  description: { short, long },
  volumes: ['startos', 'wallet', 'history', 'runtime'],
  images: {
    faucet: {
      source: { ociLayout: { path: './faucet.oci.tar' } },
      arch: ['x86_64', 'aarch64'],
    },
  },
})
