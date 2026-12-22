import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '0.6.0:4',
  releaseNotes: {
    en_US:
      'Set the trusted proxy to cloudflared in Configure HTTPS to follow the Cloudflare Tunnel service’s IP address after restarts and updates.',
    es_ES:
      'Usa cloudflared como proxy de confianza en Configurar HTTPS para seguir la dirección IP del servicio Cloudflare Tunnel tras reinicios y actualizaciones.',
    de_DE:
      'Setze den vertrauenswürdigen Proxy unter HTTPS konfigurieren auf cloudflared, damit die IP-Adresse des Cloudflare-Tunnel-Dienstes nach Neustarts und Updates automatisch übernommen wird.',
    pl_PL:
      'Ustaw zaufane proxy na cloudflared w Konfiguruj HTTPS, aby używać aktualnego adresu IP usługi Cloudflare Tunnel po ponownym uruchomieniu lub aktualizacji.',
    fr_FR:
      'Choisissez cloudflared comme proxy de confiance dans Configurer HTTPS pour suivre l’adresse IP du service Cloudflare Tunnel après un redémarrage ou une mise à jour.',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
