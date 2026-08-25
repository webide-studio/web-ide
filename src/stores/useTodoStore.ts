import { create } from 'zustand'

export type TodoStatus = 'pending' | 'in_progress' | 'completed'

export type TodoItem = {
  content: string
  status: TodoStatus
}

/**
 * 会话级 Agent 待办列表：由 todo_list 工具读写，仅保存在内存中，
 * 供 Agent 在多步骤任务中维护计划并让用户实时查看进度。
 */
type TodoStore = {
  items: TodoItem[]
  setItems: (items: TodoItem[]) => void
}

export const useTodoStore = create<TodoStore>((set) => ({
  items: [],
  setItems: (items) => set({ items }),
}))
