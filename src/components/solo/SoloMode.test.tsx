import { I18nextProvider } from 'react-i18next'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import { useAiStore } from '../../stores/useAiStore'
import { SoloMode } from './SoloMode'

const send = vi.fn()
const cancel = vi.fn()
const resolveToolApproval = vi.fn()

function renderSolo(props = { onSwitchToIde: vi.fn(), onOpenSettings: vi.fn() }) {
  return { ...render(<I18nextProvider i18n={i18n}><SoloMode {...props} /></I18nextProvider>), props }
}

describe('SOLO mode', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    send.mockReset()
    cancel.mockReset()
    resolveToolApproval.mockReset()
    useAiStore.setState({
      providers: [{ id: 'provider', name: 'Test provider', protocol: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'model-a' }],
      activeProviderId: 'provider', keys: { provider: 'key' }, messages: [], isResponding: false, activeToolCall: null, pendingToolCall: null, send, cancel, resolveToolApproval,
    })
  })

  it('sends a message and provides an IDE escape hatch', async () => {
    const user = userEvent.setup()
    const { props } = renderSolo()
    await user.type(screen.getByLabelText('AI message'), 'Help me plan')
    await user.keyboard('{Enter}')
    expect(send).toHaveBeenCalledWith('Help me plan')
    await user.click(screen.getByRole('button', { name: 'Open IDE' }))
    expect(props.onSwitchToIde).toHaveBeenCalled()
  })

  it('opens provider settings from the empty conversation state', async () => {
    const user = userEvent.setup()
    const { props } = renderSolo()
    await user.click(screen.getByRole('button', { name: 'Provider settings' }))
    expect(props.onOpenSettings).toHaveBeenCalled()
    expect(screen.getByText('A calmer place to think and build.')).toBeInTheDocument()
  })

  it('asks for approval before a destructive agent tool runs', async () => {
    const user = userEvent.setup()
    useAiStore.setState({ isResponding: true, pendingToolCall: { id: 'call', name: 'workspace_write_file', input: { path: 'README.md' }, destructive: true } })
    renderSolo()
    expect(screen.getByText('Approval required')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Allow once' }))
    expect(resolveToolApproval).toHaveBeenCalledWith(true)
  })
})
