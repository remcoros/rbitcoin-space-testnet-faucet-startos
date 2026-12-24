import { setupManifest } from '@start9labs/start-sdk'
import image from './image.json'
import { long, short } from './i18n'

export const manifest = setupManifest({
  id: 'rbitcoin-space-testnet-faucet',
  title: 'rbitcoin.space Testnet5 Faucet',
  license: 'MIT AND CC-BY-4.0',
  packageRepo:
    'https://github.com/remcoros/rbitcoin-space-testnet-faucet-startos',
  upstreamRepo: 'https://github.com/remcoros/rbitcoin-space',
  marketingUrl:
    'https://github.com/remcoros/rbitcoin-space/tree/testnet5-faucet',
  donationUrl: null,
  description: { short, long },
  volumes: ['startos', 'wallet', 'history', 'runtime'],
  images: {
    faucet: {
      source: image.source,
      arch: ['x86_64', 'aarch64'],
    },
  },
})
