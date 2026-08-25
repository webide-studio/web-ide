import type { WorkspaceFile } from './workspace'

export type RuntimeBuildResult = { entryPath?: string; javascript?: string; css?: string; diagnostics: string[] }

/** 项目运行时契约：`ProjectRuntimeClient` 与 `project-runtime.worker.ts` 的唯一接口定义。 */
export type RuntimeRpc = {
  build: (payload: { files: WorkspaceFile[]; htmlEntryPath?: string }) => Promise<RuntimeBuildResult>
}
