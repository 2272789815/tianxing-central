export type AgentRole = 'manager' | 'engineer' | 'tester' | 'custom'

export interface AgentProfile {
  id: string
  name: string
  role: AgentRole
  customRoleLabel?: string
  description: string
  model: string
  status: 'idle' | 'busy' | 'offline'
  sessionId: string
}

const DEFAULT_AGENT_MODEL = 'Test/gpt-5.5'

export const DEFAULT_AGENTS: AgentProfile[] = [
  {
    id: 'pm-1',
    name: '项目经理',
    role: 'manager',
    description: '负责任务拆解、调度和汇总',
    model: DEFAULT_AGENT_MODEL,
    status: 'idle',
    sessionId: 'office-pm-1'
  },
  {
    id: 'eng-1',
    name: '研发工程师',
    role: 'engineer',
    description: '负责实现代码与技术方案',
    model: DEFAULT_AGENT_MODEL,
    status: 'idle',
    sessionId: 'office-eng-1'
  },
  {
    id: 'qa-1',
    name: '测试工程师',
    role: 'tester',
    description: '负责验证、测试与质量把关',
    model: DEFAULT_AGENT_MODEL,
    status: 'idle',
    sessionId: 'office-qa-1'
  }
]

export async function listRuntimeAgents(): Promise<AgentProfile[]> {
  try {
    const agents = await window.electronAPI.agents.list()
    return agents.length > 0 ? agents : DEFAULT_AGENTS
  } catch {
    return DEFAULT_AGENTS
  }
}
