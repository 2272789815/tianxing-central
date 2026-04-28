export interface ConsultationTurn {
  agentId: string
  agentName: string
  role: string
  model: string
  response: string
  status: 'pending' | 'speaking' | 'done' | 'error'
  startedAt?: number
  completedAt?: number
}

export interface CollaborationEvent {
  id: string
  type: 'delegation' | 'consultation' | 'task-push' | 'session-open'
  title: string
  detail: string
  createdAt: number
  status?: 'pending' | 'running' | 'done' | 'error' | 'resolved'
  transcript?: ConsultationTurn[]
  summary?: string
}

const STORAGE_KEY = 'openclaw-office:collaboration-events'

export function getCollaborationEvents(): CollaborationEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as CollaborationEvent[]) : []
  } catch {
    return []
  }
}

export function saveCollaborationEvents(events: CollaborationEvent[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(events))
}

export function clearCollaborationEvents() {
  localStorage.removeItem(STORAGE_KEY)
}

export function appendCollaborationEvent(event: Omit<CollaborationEvent, 'id' | 'createdAt'>) {
  const events = getCollaborationEvents()
  const next: CollaborationEvent = {
    id: String(Date.now()),
    createdAt: Date.now(),
    status: 'pending',
    ...event
  }
  const merged = [next, ...events].slice(0, 20)
  saveCollaborationEvents(merged)
  return merged
}

export function updateCollaborationEvent(eventId: string, patch: Partial<CollaborationEvent>) {
  const events = getCollaborationEvents()
  const merged = events.map((event) => (event.id === eventId ? { ...event, ...patch } : event))
  saveCollaborationEvents(merged)
  return merged
}
