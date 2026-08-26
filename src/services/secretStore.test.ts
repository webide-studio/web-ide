import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { readFakeOpfsFile, writeFakeOpfsFile } from '../test/fakeOpfs'
import { loadSecrets, saveSecrets } from './secretStore'

describe('secretStore', () => {
  it('round-trips secrets into OPFS without ever storing plaintext', async () => {
    await saveSecrets('test-secrets', { provider: 'secret-key' })
    const raw = readFakeOpfsFile('web-ide-secrets', 'test-secrets') ?? ''
    expect(raw).not.toBe('')
    expect(raw).not.toContain('secret-key')
    expect(JSON.parse(raw)).toMatchObject({ v: 1 })
    expect(localStorage.getItem('test-secrets')).toBeNull()
    await expect(loadSecrets('test-secrets')).resolves.toEqual({ provider: 'secret-key' })
  })

  it('returns nothing for tampered envelopes or legacy plaintext values', async () => {
    writeFakeOpfsFile('web-ide-secrets', 'test-secrets-tampered', '{"v":1,"iv":"AAAAAAAAAAAAAAAA","data":"AAAA"}')
    await expect(loadSecrets('test-secrets-tampered')).resolves.toEqual({})
    localStorage.setItem('test-secrets-legacy', '{"provider":"legacy-key"}')
    await expect(loadSecrets('test-secrets-legacy')).resolves.toEqual({})
    expect(localStorage.getItem('test-secrets-legacy')).toBeNull()
    writeFakeOpfsFile('web-ide-secrets', 'test-secrets-empty', '')
    await expect(loadSecrets('test-secrets-empty')).resolves.toEqual({})
    await expect(loadSecrets('test-secrets-missing')).resolves.toEqual({})
  })

  it('reuses one wrapping key across saves', async () => {
    await saveSecrets('test-secrets-a', { a: 'one' })
    await saveSecrets('test-secrets-b', { b: 'two' })
    await expect(loadSecrets('test-secrets-a')).resolves.toEqual({ a: 'one' })
    await expect(loadSecrets('test-secrets-b')).resolves.toEqual({ b: 'two' })
  })

  it('keeps stored values verbatim; filtering belongs to callers', async () => {
    await saveSecrets('test-secrets-shapes', { a: '', b: 'kept' })
    await expect(loadSecrets('test-secrets-shapes')).resolves.toEqual({ a: '', b: 'kept' })
  })
})
