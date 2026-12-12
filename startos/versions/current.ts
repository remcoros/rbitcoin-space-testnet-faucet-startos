import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '0.6.0:3',
  releaseNotes: {
    en_US:
      'Checks existing payments before retrying, recovers confirmed change from older backups and confirms when payouts have paused. The explorer now has read-only access to the node.',
    es_ES:
      'Se comprueban los pagos antes de reintentarlos, se recupera el cambio confirmado de copias anteriores y se confirma la pausa de los pagos. El explorador solo tiene acceso de lectura al nodo.',
    de_DE:
      'Prüft Zahlungen vor einem erneuten Versuch, erkennt bestätigtes Wechselgeld aus älteren Sicherungen und bestätigt die Auszahlungspause. Der Explorer hat nur Lesezugriff auf den Node.',
    pl_PL:
      'Sprawdza płatności przed ponowną próbą, odzyskuje potwierdzoną resztę ze starszych kopii zapasowych i potwierdza wstrzymanie wypłat. Eksplorator ma dostęp do węzła tylko do odczytu.',
    fr_FR:
      'Les paiements sont vérifiés avant chaque nouvelle tentative. Le service retrouve la monnaie confirmée après restauration d’une ancienne sauvegarde et confirme la suspension des paiements. L’explorateur accède au nœud en lecture seule.',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
