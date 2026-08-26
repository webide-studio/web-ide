// Generates a VAPID key pair suitable for `wrangler secret put`.
// Usage: node scripts/generate-vapid.mjs
import { webcrypto as crypto } from 'node:crypto'

const base64Url = (bytes) => Buffer.from(bytes).toString('base64url')

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))

if (!privateJwk.d || publicRaw.length !== 65 || publicRaw[0] !== 4) {
  throw new Error('unexpected VAPID key material')
}

console.log('VAPID_PUBLIC_KEY=' + base64Url(publicRaw))
console.log('VAPID_PRIVATE_KEY=' + privateJwk.d)
console.log('')
console.log('Store them as worker secrets:')
console.log('  npx wrangler secret put VAPID_PUBLIC_KEY')
console.log('  npx wrangler secret put VAPID_PRIVATE_KEY')
console.log('  npx wrangler secret put ADMIN_TOKEN   # any long random string you choose')
