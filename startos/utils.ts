import { createHmac, randomBytes } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { BlockList, isIP } from 'node:net'
import { sdk } from './sdk'

export const uiPort = 8086
export const readerPort = 18353
export const cloudflaredPackageId = 'cloudflared'
export const nodePackageId = 'rbitcoin-testnet5'
export const nodeMinimumVersion = '0.10.0:0'
export const nodeVersionRange = `>=${nodeMinimumVersion}`
export const nodePorts = { rpc: 18352, electrum: 50005, esplora: 3005 }
export const cookieMountpoint = '/mnt/rbitcoin-testnet5'
export const cookiePath = cookieMountpoint + '/.cookie'
export const claimsSocket = '/run/faucet/claims.sock'
export const signerBinary = '/usr/local/bin/faucet-signer'
export const walletMount = {
  volume: sdk.volumes.wallet,
  subpath: null,
  mountpoint: '/wallet',
  readonly: false,
}
export const testnet5Genesis =
  '00000000000008c1637e7d3252dc1c333d4546fd6fff6a474b200d674a91d497'

export function newVersion() {
  return randomBytes(16).toString('hex')
}

export function accountCode(id: string, key: string) {
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update('faucet-v1\0github\0' + id)
    .digest('hex')
}

export function validOrigin(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.origin !== value || url.port === '0')
      return false
    // Keep this in sync with the explorer's SITE_URL parser. The URL API
    // alone accepts labels which would prevent the explorer from starting.
    const host = url.hostname
    if (host.startsWith('[')) return isIP(host.slice(1, -1)) === 6
    return (
      host.length <= 253 &&
      host
        .split('.')
        .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    )
  } catch {
    return false
  }
}

// BlockList matches the IPv4 rules against mapped IPv6 literals too.
const invalidPeers = new BlockList()
invalidPeers.addAddress('0.0.0.0')
invalidPeers.addAddress('255.255.255.255')
invalidPeers.addAddress('::', 'ipv6')
const multicast = new BlockList()
multicast.addSubnet('224.0.0.0', 4)
multicast.addSubnet('ff00::', 8, 'ipv6')

// Earlier packages allowed multicast addresses in stored settings.
export function validStoredPeer(value: string) {
  const family = isIP(value)
  return (
    family !== 0 &&
    !value.includes('%') &&
    !invalidPeers.check(value, family === 6 ? 'ipv6' : 'ipv4')
  )
}

export function validPeer(value: string) {
  return (
    validStoredPeer(value) &&
    !multicast.check(value, isIP(value) === 6 ? 'ipv6' : 'ipv4')
  )
}

export function validProxy(value: string) {
  return value === cloudflaredPackageId || validPeer(value)
}

export async function writableDirectory(path: string) {
  await fs.mkdir(path, { recursive: true, mode: 0o700 })
  await fs.chown(path, 65532, 65532)
  await fs.chmod(path, 0o700)
}
