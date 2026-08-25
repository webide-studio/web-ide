import type { StorageRpc } from '../types/storageRpc'
import { createRpcClient } from '../workers/rpc'

const defaultScope = 'default'
const createStorageWorker = () => new Worker(new URL('../workers/opfs.worker.ts', import.meta.url), { type: 'module' })

/**
 * OPFS 存储客户端：`StorageRpc` 契约的类型化代理。
 * 默认 scope 映射到旧版 OPFS 目录，多工作区引入前创建的数据无需迁移。
 */
class OpfsClient {
  private rpc = createRpcClient<StorageRpc>(createStorageWorker)

  hydrate(seedFiles: Parameters<StorageRpc['hydrate']>[0]['seedFiles'], scope = defaultScope) {
    return this.rpc.hydrate({ seedFiles, scope })
  }

  saveFile(file: Parameters<StorageRpc['saveFile']>[0]['file'], scope = defaultScope) {
    return this.rpc.saveFile({ file, scope })
  }

  deleteFile(id: string, scope = defaultScope) {
    return this.rpc.deleteFile({ id, scope })
  }

  saveFolder(folder: Parameters<StorageRpc['saveFolder']>[0]['folder'], scope = defaultScope) {
    return this.rpc.saveFolder({ folder, scope })
  }

  deleteFolder(id: string, scope = defaultScope) {
    return this.rpc.deleteFolder({ id, scope })
  }

  replaceWorkspace(snapshot: Parameters<StorageRpc['replaceWorkspace']>[0]['snapshot'], scope = defaultScope) {
    return this.rpc.replaceWorkspace({ snapshot, scope })
  }

  clearWorkspace(scope = defaultScope) {
    return this.rpc.clearWorkspace({ scope })
  }
}

export const opfsClient = new OpfsClient()
