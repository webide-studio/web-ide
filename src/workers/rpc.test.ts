import { describe, expect, it } from 'vitest'
import { createRpcClient, type RpcClient } from './rpc'

type FakeListener = (event: { data?: unknown; message?: string }) => void

class FakeWorker {
  onMessage: FakeListener[] = []
  onError: FakeListener[] = []
  sent: Array<{ id: number; method: string; payload?: unknown }> = []
  terminated = false

  addEventListener(type: string, listener: FakeListener) {
    if (type === 'message') this.onMessage.push(listener)
    if (type === 'error') this.onError.push(listener)
  }
  postMessage(data: { id: number; method: string; payload?: unknown }) {
    this.sent.push(data)
  }
  terminate() {
    this.terminated = true
  }
  receive(response: { id: number; ok: boolean; result?: unknown; error?: string }) {
    this.onMessage.forEach((listener) => listener({ data: response }))
  }
  crash(message: string) {
    this.onError.forEach((listener) => listener({ message }))
  }
}

type MathContract = {
  add: (payload: { a: number; b: number }) => Promise<number>
  boom: (payload: undefined) => Promise<void>
}

function setup() {
  const workers: FakeWorker[] = []
  const spawn = () => {
    const worker = new FakeWorker()
    workers.push(worker)
    return worker as unknown as Worker
  }
  const client = createRpcClient<MathContract>(spawn)
  return { client: client as RpcClient<MathContract>, workers }
}

describe('createRpcClient', () => {
  it('sends standardized envelopes and resolves typed results', async () => {
    const { client, workers } = setup()
    const promise = client.add({ a: 2, b: 3 })
    expect(workers[0].sent).toEqual([{ id: 0, method: 'add', payload: { a: 2, b: 3 } }])
    workers[0].receive({ id: 0, ok: true, result: 5 })
    await expect(promise).resolves.toBe(5)
  })

  it('turns structured worker errors into rejections', async () => {
    const { client, workers } = setup()
    const promise = client.boom(undefined)
    workers[0].receive({ id: 0, ok: false, error: 'boom happened' })
    await expect(promise).rejects.toThrow('boom happened')
  })

  it('rejects every pending call when the worker crashes, then recovers on next use', async () => {
    const { client, workers } = setup()
    const first = client.add({ a: 1, b: 1 })
    workers[0].crash('worker died')
    await expect(first).rejects.toThrow('worker died')

    const second = client.add({ a: 1, b: 1 })
    expect(workers).toHaveLength(2)
    expect(workers[1].sent[0]).toMatchObject({ method: 'add' })
    const id = workers[1].sent[0].id
    workers[1].receive({ id, ok: true, result: 2 })
    await expect(second).resolves.toBe(2)
  })

  it('dispose terminates the worker and rejects pending calls', async () => {
    const { client, workers } = setup()
    const pending = client.add({ a: 1, b: 1 })
    client.dispose()
    await expect(pending).rejects.toThrow('Worker was disposed')
    expect(workers[0].terminated).toBe(true)
  })
})
