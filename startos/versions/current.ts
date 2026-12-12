import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '0.6.0:1',
  releaseNotes: {
    en_US:
      'Fixed GitHub sign-in, added provider icons and shortened the claim rules.',
    es_ES:
      'Se corrigió el inicio de sesión con GitHub, se añadieron los iconos de los proveedores y se resumieron las reglas para solicitar monedas.',
    de_DE:
      'Die Anmeldung mit GitHub wurde korrigiert, Anbietersymbole wurden hinzugefügt und die Auszahlungsregeln gekürzt.',
    pl_PL:
      'Poprawiono logowanie przez GitHub, dodano ikony dostawców i skrócono opis zasad wypłat.',
    fr_FR:
      'Correction de la connexion avec GitHub, ajout des icônes des fournisseurs et simplification du texte des conditions de demande.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
