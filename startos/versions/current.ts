import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '0.6.0:2',
  releaseNotes: {
    en_US:
      'Builds now use a pinned faucet revision on both architectures. The package links directly to the faucet guide.',
    es_ES:
      'Las compilaciones de ambas arquitecturas usan una revisión fija del faucet. El paquete enlaza directamente a la guía del faucet.',
    de_DE:
      'Beide Architekturen verwenden denselben festgelegten Quellstand. Das Paket verlinkt direkt auf die Faucet-Anleitung.',
    pl_PL:
      'Obie architektury korzystają z tej samej ustalonej wersji kodu. Pakiet zawiera bezpośredni odnośnik do instrukcji Testnet5 Faucet.',
    fr_FR:
      'Les deux architectures utilisent la même révision du code. Le paquet renvoie directement au guide de Testnet5 Faucet.',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
