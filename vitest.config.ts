import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'web',
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          include: ['src/**/*.test.{ts,tsx}'],
          coverage: {
            provider: 'v8',
            reporter: ['text', 'html', 'json'],
            include: [
              'src/utils/**/*.ts',
              'src/i18n/terminalMessages.ts',
              'src/components/ide/Explorer.tsx',
              // Worker RPC 标准层
              'src/workers/rpc.ts',
              // GitHub Actions 客户端
              'src/services/githubActionsClient.ts',
              // Agent 工具模块（index.ts 经 ideAiAgent mock 规避，不计入）
              'src/services/agent/toolkit.ts',
              'src/services/agent/registry.ts',
              'src/services/agent/githubTools.ts',
              'src/services/agent/interactionTools.ts',
              'src/services/agent/workspaceTools.ts',
              'src/services/agent/terminalTools.ts',
              // AI 协议模块
              'src/services/ai/index.ts',
              'src/services/ai/http.ts',
              'src/services/ai/loop.ts',
              'src/services/ai/registry.ts',
              'src/services/ai/providers/openai.ts',
              'src/services/ai/providers/anthropic.ts',
              'src/services/ai/providers/gemini.ts',
            ],
            exclude: ['src/test/**', '**/*.d.ts', '**/*.test.ts', '**/*.test.tsx'],
            thresholds: { lines: 80, functions: 80, statements: 80, branches: 75 },
          },
        },
      },
      {
        test: {
          name: 'server',
          environment: 'node',
          include: ['server/src/**/*.test.ts'],
        },
      },
    ],
  },
})
