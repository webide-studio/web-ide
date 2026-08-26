// At-rest protection for persisted secrets (AI provider API keys).
//
// The plaintext never reaches disk-readable storage in the clear. Values are
// sealed into a versioned envelope `{ v, iv, data }`, encrypted with AES-GCM,
// and written to an OPFS file; the wrapping key is a non-extractable CryptoKey
// that lives only inside IndexedDB, so raw storage copies (disk access,
// leaked backups) cannot recover the secrets without executing in this origin.
//
// Residual risk: any script running in this origin can call the same public
// crypto APIs to decrypt — this hardens storage theft, not XSS.

const databaseName = 'web-ide-keystore'
const storeName = 'keys'
const keyId = 'ai'
const envelopeVersion = 1
const secretsDirectory = 'web-ide-secrets'

type SecretEnvelope = { v: number; iv: string; data: string }

let wrappingKey: Promise<CryptoKey> | null = null

async function openSecretsDirectory(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle(secretsDirectory, { create: true })
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Each transaction carries exactly one request: IndexedDB auto-commits a
// transaction as soon as it yields with no pending requests, so a get-then-put
// sequence inside one transaction would die between the two awaits.
function loadWrappingKey(): Promise<CryptoKey> {
  return openDatabase().then(async (database) => {
    const existing = await requestAsPromise(
      database.transaction(storeName, 'readonly').objectStore(storeName).get(keyId),
    )
    if (existing instanceof CryptoKey) return existing
    const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    await requestAsPromise(
      database.transaction(storeName, 'readwrite').objectStore(storeName).put(generated, keyId),
    )
    return generated
  })
}

function getWrappingKey(): Promise<CryptoKey> {
  wrappingKey ??= loadWrappingKey().catch((error) => {
    wrappingKey = null
    throw error
  })
  return wrappingKey
}

export async function loadSecrets(storageKey: string): Promise<Record<string, string>> {
  try {
    // Drop the envelope artifact left in localStorage by earlier versions.
    localStorage.removeItem(storageKey)
    const directory = await openSecretsDirectory()
    const file = await directory.getFileHandle(storageKey)
    const text = await (await file.getFile()).text()
    if (!text) return {}
    const envelope = JSON.parse(text) as Partial<SecretEnvelope>
    if (envelope.v !== envelopeVersion || typeof envelope.iv !== 'string' || typeof envelope.data !== 'string')
      return {}
    const key = await getWrappingKey()
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
      key,
      base64ToBytes(envelope.data),
    )
    const secrets: unknown = JSON.parse(new TextDecoder().decode(plain))
    return secrets !== null && typeof secrets === 'object' ? (secrets as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export async function saveSecrets(storageKey: string, secrets: Record<string, string>): Promise<void> {
  const key = await getWrappingKey()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(JSON.stringify(secrets)),
  )
  const envelope: SecretEnvelope = {
    v: envelopeVersion,
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(data)),
  }
  const directory = await openSecretsDirectory()
  const writable = await directory.getFileHandle(storageKey, { create: true }).then((file) => file.createWritable())
  await writable.write(JSON.stringify(envelope))
  await writable.close()
}
