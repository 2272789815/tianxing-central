export interface StoredChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
}

export interface StoredChatSession {
  id: string
  agentName: string
  agentRole: string
  title: string
  model: string
  messages: StoredChatMessage[]
  updatedAt: number
}

export async function listRuntimeSessions(): Promise<StoredChatSession[]> {
  try {
    const sessions = await window.electronAPI.sessions.list()
    return Array.isArray(sessions) ? sessions as StoredChatSession[] : []
  } catch {
    return []
  }
}

export async function upsertRuntimeSession(session: StoredChatSession): Promise<void> {
  const settings = await window.electronAPI.settings.load()
  const existing = Array.isArray(settings.sessions) ? settings.sessions as StoredChatSession[] : []
  const next = [session, ...existing.filter((item) => item.id !== session.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 100)
  await window.electronAPI.settings.save({ sessions: next })
}
