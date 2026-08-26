import { nextEditPrediction } from '@marimo-team/codemirror-ai'
import type { EditorState } from '@codemirror/state'
import { requestAiCompletion } from '../ai'
import { useAiStore } from '../../stores/useAiStore'

const PROMPT_HEADER = `You are an inline code completion engine inside a code editor.
Complete the code at the <CURSOR> position.
Rules:
- Reply with the code that should be INSERTED at <CURSOR>, nothing else.
- No explanations, no markdown fences, no repetition of surrounding code.
- If nothing sensible can be inserted, reply with an empty response.`

function stripCodeFence(reply: string) {
  const fenced = /```[^\n]*\n([\s\S]*?)```/.exec(reply)
  return (fenced ? fenced[1] : reply).trimEnd()
}

/**
 * Ghost-text "next edit" suggestions powered by the user's active AI provider
 * (same provider store as the SOLO chat). Resolves to null whenever no usable
 * provider is configured, which simply disables suggestions.
 */
export function inlinePredictionExtension() {
  return nextEditPrediction({
    delay: 700,
    acceptOnClick: true,
    fetchFn: async (state: EditorState) => {
      const { activeProviderId, providers, keys } = useAiStore.getState()
      const provider = providers.find((item) => item.id === activeProviderId)
      const apiKey = provider ? keys[provider.id] : undefined
      const pos = state.selection.main.head
      if (!provider || !apiKey || !provider.model.trim()) return { oldText: '', newText: '', from: pos, to: pos }
      if (pos === 0 && state.doc.length === 0) return { oldText: '', newText: '', from: pos, to: pos }
      const prefix = state.doc.sliceString(Math.max(0, pos - 8000), pos)
      const suffix = state.doc.sliceString(pos, Math.min(state.doc.length, pos + 4000))
      try {
        const reply = await requestAiCompletion(provider, apiKey, [
          {
            id: 'inline-completion',
            role: 'user',
            content: `${PROMPT_HEADER}\n\n${prefix}<CURSOR>${suffix}`,
          },
        ])
        const insert = stripCodeFence(reply)
        if (!insert || insert === prefix.slice(-insert.length)) return { oldText: '', newText: '', from: pos, to: pos }
        return { oldText: '', newText: insert, from: pos, to: pos }
      } catch {
        return { oldText: '', newText: '', from: pos, to: pos }
      }
    },
  })
}
