/**
 * Worker 消息协议的标准化层：所有主线程 ↔ Worker 通信使用统一的
 * `{ id, method, payload }` 请求信封与 `{ id, ok, result | error }` 响应信封。
 * 契约（方法 → 入参/返回）在 `src/types/*Rpc.ts` 中声明一次，
 * 客户端与 Worker 两侧分别经 createRpcClient / serveRpc 获得编译期校验。
 */

export type RpcRequest = { id: number; method: string; payload?: unknown }
export type RpcResponse = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }

/** 一个 RPC 契约：方法名 → (payload) => result。 */
export type RpcContract = Record<string, (payload: never) => unknown>

export type RpcClient<C extends RpcContract> = {
  [M in keyof C]: C[M] extends (payload: infer P) => infer R ? (payload: P) => Promise<Awaited<R>> : never
} & {
  dispose(): void
}

/** 主线程侧：把任意 Worker 工厂升级为类型化 RPC 客户端。 */
export function createRpcClient<C extends RpcContract>(createWorker: () => Worker): RpcClient<C> {
  let worker: Worker | null = null
  let sequence = 0
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (reason: Error) => void }>()

  const getWorker = () => {
    if (worker) return worker
    worker = createWorker()
    worker.addEventListener('message', (event: MessageEvent<RpcResponse>) => {
      const entry = pending.get(event.data.id)
      if (!entry) return
      pending.delete(event.data.id)
      if (event.data.ok) entry.resolve(event.data.result)
      else entry.reject(new Error(event.data.error))
    })
    worker.addEventListener('error', (event) => {
      const error = new Error(event.message || 'Worker stopped unexpectedly')
      pending.forEach((entry) => entry.reject(error))
      pending.clear()
      worker = null
    })
    return worker
  }

  const call = (method: string, payload: unknown) =>
    new Promise((resolve, reject) => {
      const id = sequence++
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      try {
        getWorker().postMessage({ id, method, payload } satisfies RpcRequest)
      } catch (error) {
        pending.delete(id)
        reject(error instanceof Error ? error : new Error('Unable to start worker'))
      }
    })

  const dispose = () => {
    const error = new Error('Worker was disposed')
    pending.forEach((entry) => entry.reject(error))
    pending.clear()
    worker?.terminate()
    worker = null
  }

  return new Proxy({ dispose } as RpcClient<C>, {
    get(target, property: string | symbol) {
      if (property in target) return target[property as keyof typeof target]
      return (payload: unknown) => call(String(property), payload)
    },
  })
}

/** Worker 侧：注册契约实现，自动包装响应信封并把异常收敛为结构化错误。 */
export function serveRpc<C extends RpcContract>(contract: C): void {
  const handlers = contract as unknown as Record<string, (payload: never) => unknown>
  self.addEventListener('message', (event: MessageEvent<RpcRequest>) => {
    void (async () => {
      const { id, method, payload } = event.data
      const handler = handlers[method]
      if (!handler)
        return self.postMessage({ id, ok: false, error: `unsupported rpc method: ${method}` } satisfies RpcResponse)
      try {
        return self.postMessage({ id, ok: true, result: await handler(payload as never) } satisfies RpcResponse)
      } catch (error) {
        return self.postMessage({
          id,
          ok: false,
          error: error instanceof Error ? error.message : 'Unknown worker error',
        } satisfies RpcResponse)
      }
    })()
  })
}
