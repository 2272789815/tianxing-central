import type { AgentProfile } from './agents'

export type MeetingMode = 'single' | 'roundtable' | 'parallel'
export type MeetingMessageStatus = 'pending' | 'speaking' | 'done' | 'error'

export interface MeetingParticipant {
  agentId: string
  name: string
  role: string
  model: string
  sessionId: string
  enabled: boolean
  order: number
}

export interface MeetingMessage {
  id: string
  speakerType: 'user' | 'agent' | 'system'
  speakerId?: string
  speakerName: string
  role?: string
  model?: string
  content: string
  mode?: MeetingMode
  round: number
  status: MeetingMessageStatus
  createdAt: number
  updatedAt: number
}

export interface MeetingRecord {
  id: string
  title: string
  topic: string
  participants: MeetingParticipant[]
  messages: MeetingMessage[]
  summary?: string
  taskDraft?: string
  status: 'active' | 'archived'
  createdAt: number
  updatedAt: number
}

const STORAGE_KEY = 'openclaw-office:meetings:v1'

function nowId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

export function createParticipantsFromAgents(agents: AgentProfile[]): MeetingParticipant[] {
  return agents.filter((agent) => agent.status !== 'offline').slice(0, 3).map((agent, index) => ({
    agentId: agent.id,
    name: agent.name,
    role: agent.role === 'custom' ? agent.customRoleLabel || '自定义角色' : agent.role === 'manager' ? '项目经理' : agent.role === 'engineer' ? '研发工程师' : '测试工程师',
    model: agent.model,
    sessionId: agent.sessionId,
    enabled: true,
    order: index
  }))
}

export function createMeeting(agents: AgentProfile[], title = '新的会议'): MeetingRecord {
  const ts = Date.now()
  return {
    id: nowId('meeting'),
    title,
    topic: '',
    participants: createParticipantsFromAgents(agents),
    messages: [],
    status: 'active',
    createdAt: ts,
    updatedAt: ts
  }
}

export function createMeetingMessage(input: Omit<MeetingMessage, 'id' | 'createdAt' | 'updatedAt'>): MeetingMessage {
  const ts = Date.now()
  return {
    id: nowId('msg'),
    createdAt: ts,
    updatedAt: ts,
    ...input
  }
}

export function loadMeetings(): MeetingRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as MeetingRecord[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveMeetings(meetings: MeetingRecord[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(meetings.slice(0, 50)))
}

export function formatMeetingTranscript(meeting: MeetingRecord): string {
  const header = [`会议：${meeting.title}`, meeting.topic ? `议题：${meeting.topic}` : ''].filter(Boolean).join('\n')
  const body = meeting.messages.map((message) => `【${message.speakerName}${message.role ? ` · ${message.role}` : ''}】\n${message.content || '（空）'}`).join('\n\n')
  return [header, body].filter(Boolean).join('\n\n')
}

export function getMeetingContext(meeting: MeetingRecord, limit = 12): string {
  const messages = meeting.messages.slice(-limit)
  return messages.map((message) => `【${message.speakerName}${message.role ? ` · ${message.role}` : ''}】\n${message.content}`).join('\n\n')
}
