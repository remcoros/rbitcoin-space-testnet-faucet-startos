import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '0.7.0:0',
  releaseNotes: {
    en_US:
      'Updates the explorer to rbitcoin.space 0.7.0 with a full-screen view and revised block, transaction and mining pages. Requires StartOS 0.4.3 or later and rbitcoin Testnet5 0.10.0:0 or later. Back up the faucet before updating. The explorer database migrates on startup. Keep a separate pre-update copy of its history if you need that data when returning to an older version. [Upstream release notes](https://github.com/smolcars/rbitcoin-space/releases/tag/v0.7.0)',
    es_ES:
      'Actualiza el explorador a rbitcoin.space 0.7.0, con vista a pantalla completa y páginas renovadas de bloques, transacciones y minería. Requiere StartOS 0.4.3 o posterior y rbitcoin Testnet5 0.10.0:0 o posterior. Haz una copia de seguridad del faucet antes de actualizar. La base de datos del explorador se migra al iniciar. Guarda por separado una copia del historial anterior a la actualización si necesitas esos datos al volver a una versión anterior. [Notas de la versión original](https://github.com/smolcars/rbitcoin-space/releases/tag/v0.7.0)',
    de_DE:
      'Aktualisiert den Explorer auf rbitcoin.space 0.7.0 mit Vollbildansicht und überarbeiteten Block-, Transaktions- und Mining-Seiten. Erfordert StartOS 0.4.3 oder neuer und rbitcoin Testnet5 0.10.0:0 oder neuer. Sichere den Faucet vor dem Update. Beim Start wird die Explorer-Datenbank migriert. Bewahre eine separate Sicherung des Verlaufs von vor dem Update auf, wenn du diese Daten in einer älteren Version benötigst. [Versionshinweise des Upstream-Projekts](https://github.com/smolcars/rbitcoin-space/releases/tag/v0.7.0)',
    pl_PL:
      'Aktualizuje eksplorator do rbitcoin.space 0.7.0, dodaje widok pełnoekranowy i odświeża strony bloków, transakcji oraz wydobycia. Wymaga StartOS 0.4.3 lub nowszego oraz rbitcoin Testnet5 0.10.0:0 lub nowszego. Przed aktualizacją utwórz kopię zapasową faucetu. Baza danych eksploratora jest migrowana podczas uruchamiania. Zachowaj osobną kopię historii sprzed aktualizacji, jeśli potrzebujesz tych danych po powrocie do starszej wersji. [Informacje o wydaniu źródłowym](https://github.com/smolcars/rbitcoin-space/releases/tag/v0.7.0)',
    fr_FR:
      'Met à jour l’explorateur vers rbitcoin.space 0.7.0 avec une vue plein écran et des pages de blocs, de transactions et de minage remaniées. Nécessite StartOS 0.4.3 ou ultérieur et rbitcoin Testnet5 0.10.0:0 ou ultérieur. Sauvegardez le faucet avant la mise à jour. La base de données de l’explorateur est migrée au démarrage. Conservez une copie séparée de l’historique d’avant la mise à jour si vous avez besoin de ces données en revenant à une version antérieure. [Notes de version du projet amont](https://github.com/smolcars/rbitcoin-space/releases/tag/v0.7.0)',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
