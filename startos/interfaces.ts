import { sdk } from './sdk'
import { i18n } from './i18n'
import { uiPort } from './utils'

export const setInterfaces = sdk.setupInterfaces(async ({ effects }) => {
  // Keep the tunnel's host and forwarded scheme intact. The app only accepts
  // credentialed requests from the operator's exact trusted peer.
  const site = await sdk.MultiHost.of(effects, 'website').bindPort(uiPort, {
    protocol: 'http',
    preferredExternalPort: uiPort,
    addSsl: { alpn: ['http/1.1'], preferredExternalPort: 8447 },
    proxy: null,
  })
  return [
    await site.export([
      sdk.createInterface(effects, {
        id: 'website',
        name: i18n('Testnet5 explorer and faucet'),
        description: i18n('Browse blocks and request test coins'),
        type: 'ui',
        masked: false,
        schemeOverride: null,
        username: null,
        path: '/',
        query: {},
      }),
    ]),
  ]
})
