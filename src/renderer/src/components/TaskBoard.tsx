import { useEffect, useMemo, useState } from 'react'
import { appendCollaborationEvent } from '../lib/collaboration'
import { getTasksFromDb, initDatabase, isUsingFallbackStorage, saveTasksToDb } from '../lib/db'
import { sendGatewayMessage } from '../lib/gateway'
import { waitForGatewayRunReply } from '../lib/gatewayRun'
import { DEFAULT_AGENTS } from '../lib/agents'

export type TaskStatus = 'todo' | 'inprogress' | 'confirm' | 'blocked' | 'done'
export type TaskPriority = 'high' | 'medium' | 'low'
export type TaskExecutorType = 'user' | 'agent' | 'multi_agent' | 'hybrid'
export type TaskExecutionState = 'not_started' | 'agent_running' | 'user_action_required' | 'waiting_tool' | 'waiting_context' | 'failed_retrying' | 'paused' | 'completed'

export interface TaskLogEntry {
  id: string
  time: number
  type: 'system' | 'user' | 'agent' | 'status' | 'error'
  text: string
}

export interface Task {
  id: string
  title: string
  description: string
  project: string
  status: TaskStatus
  priority: TaskPriority
  owner: string
  assignee?: string
  goal: string
  context_summary: string
  next_action: string
  acceptance_criteria: string
  requires_user_confirm: boolean
  artifacts: string[]
  logs: TaskLogEntry[]
  recovery: string
  executor_type: TaskExecutorType
  executor_id: string
  execution_mode: 'single_step' | 'chain'
  execution_state: TaskExecutionState
  required_context: string
  allowed_tools: string[]
  current_blocker: string
  failure_policy: string
  output_artifacts: string[]
  created_at: number
  updated_at: number
  createdAt?: number
  resultStatus?: 'none' | 'pushed' | 'resolved'
  linked_session_id?: string
  source?: string
}

interface TaskBoardProps {
  onOpenAgentSession?: (assignee?: string, taskTitle?: string) => void
  resolvedTaskTitles?: string[]
}

const STATUS_FLOW: TaskStatus[] = ['todo', 'inprogress', 'confirm', 'blocked', 'done']

const columns: { id: TaskStatus; title: string; desc: string; tone: string; dot: string }[] = [
  { id: 'todo', title: '待处理', desc: '还没开始，等待分派', tone: 'from-slate-500/20 to-slate-500/5', dot: 'bg-slate-300' },
  { id: 'inprogress', title: '执行中', desc: '正在推进或 Agent 处理中', tone: 'from-cyan-500/20 to-cyan-500/5', dot: 'bg-cyan-300' },
  { id: 'confirm', title: '等待确认', desc: '需要你拍板或补充信息', tone: 'from-amber-500/20 to-amber-500/5', dot: 'bg-amber-300' },
  { id: 'blocked', title: '已阻塞', desc: '缺上下文、权限或工具失败', tone: 'from-rose-500/20 to-rose-500/5', dot: 'bg-rose-300' },
  { id: 'done', title: '已完成', desc: '已产出结果，可复盘', tone: 'from-emerald-500/20 to-emerald-500/5', dot: 'bg-emerald-300' }
]

function nowId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

function normalizeLegacyStatus(status: unknown): TaskStatus {
  if (status === 'todo' || status === 'inprogress' || status === 'confirm' || status === 'blocked' || status === 'done') return status
  return 'todo'
}

export function createTaskDraft(title: string, owner: string): Task {
  const now = Date.now()
  return {
    id: nowId('task'),
    title: title.trim(),
    description: '',
    project: '默认项目',
    status: 'todo',
    priority: 'medium',
    owner,
    assignee: owner,
    goal: title.trim(),
    context_summary: '',
    next_action: '',
    acceptance_criteria: '',
    requires_user_confirm: false,
    artifacts: [],
    logs: [{ id: nowId('log'), time: now, type: 'system', text: '任务已创建。' }],
    recovery: '',
    executor_type: 'agent',
    executor_id: owner,
    execution_mode: 'single_step',
    execution_state: 'not_started',
    required_context: '',
    allowed_tools: [],
    current_blocker: '',
    failure_policy: '失败后记录原因，进入已阻塞，等待用户确认继续。',
    output_artifacts: [],
    created_at: now,
    updated_at: now,
    createdAt: now,
    resultStatus: 'none',
    linked_session_id: `task-${now}`,
    source: 'manual'
  }
}

export function normalizeTask(task: Partial<Task> & { createdAt?: number; status?: unknown }): Task {
  const now = Date.now()
  const title = task.title?.trim() || '未命名任务'
  const owner = task.owner || task.assignee || DEFAULT_AGENTS[0]?.name || '未分配'
  const createdAt = task.created_at || task.createdAt || now
  return {
    id: task.id || nowId('task'),
    title,
    description: task.description || '',
    project: task.project || '默认项目',
    status: normalizeLegacyStatus(task.status),
    priority: task.priority || 'medium',
    owner,
    assignee: task.assignee || owner,
    goal: task.goal || title,
    context_summary: task.context_summary || task.description || '',
    next_action: task.next_action || '',
    acceptance_criteria: task.acceptance_criteria || '',
    requires_user_confirm: Boolean(task.requires_user_confirm),
    artifacts: Array.isArray(task.artifacts) ? task.artifacts : [],
    logs: Array.isArray(task.logs) && task.logs.length > 0 ? task.logs : [{ id: nowId('log'), time: createdAt, type: 'system', text: '任务从旧数据迁移。' }],
    recovery: task.recovery || '',
    executor_type: task.executor_type || 'agent',
    executor_id: task.executor_id || owner,
    execution_mode: task.execution_mode || 'single_step',
    execution_state: task.execution_state || (normalizeLegacyStatus(task.status) === 'done' ? 'completed' : 'not_started'),
    required_context: task.required_context || '',
    allowed_tools: Array.isArray(task.allowed_tools) ? task.allowed_tools : [],
    current_blocker: task.current_blocker || '',
    failure_policy: task.failure_policy || '失败后记录原因，进入已阻塞，等待用户确认继续。',
    output_artifacts: Array.isArray(task.output_artifacts) ? task.output_artifacts : [],
    created_at: createdAt,
    updated_at: task.updated_at || now,
    createdAt,
    resultStatus: task.resultStatus || 'none',
    linked_session_id: task.linked_session_id || `task-${task.id || createdAt}`,
    source: task.source || ''
  }
}

function taskWithLog(task: Task, text: string, type: TaskLogEntry['type'] = 'system'): Task {
  const time = Date.now()
  return {
    ...task,
    updated_at: time,
    createdAt: task.created_at,
    logs: [{ id: nowId('log'), time, type, text }, ...task.logs].slice(0, 50)
  }
}

function statusLabel(status: TaskStatus) {
  return columns.find((column) => column.id === status)?.title ?? status
}

function priorityLabel(priority: TaskPriority) {
  const labels: Record<TaskPriority, string> = { high: '高优先级', medium: '中优先级', low: '低优先级' }
  return labels[priority]
}

function executorTypeLabel(type: TaskExecutorType) {
  const labels: Record<TaskExecutorType, string> = { user: '用户执行', agent: '单 Agent 执行', multi_agent: '多 Agent 协作', hybrid: '人机协作' }
  return labels[type]
}

function executionStateLabel(state: TaskExecutionState) {
  const labels: Record<TaskExecutionState, string> = {
    not_started: '未开始',
    agent_running: 'Agent 执行中',
    user_action_required: '等待用户处理',
    waiting_tool: '等待工具',
    waiting_context: '等待上下文',
    failed_retrying: '失败重试中',
    paused: '已暂停',
    completed: '已完成'
  }
  return labels[state]
}

function logTypeLabel(type: TaskLogEntry['type']) {
  const labels: Record<TaskLogEntry['type'], string> = { system: '系统', user: '用户', agent: 'Agent', status: '状态', error: '错误' }
  return labels[type]
}

function canEnterInProgress(task: Task) {
  return Boolean(task.goal.trim() && task.next_action.trim() && task.executor_type && task.executor_id.trim())
}

function getAgentForTask(task: Task) {
  return DEFAULT_AGENTS.find((agent) => agent.name === task.executor_id || agent.name === task.owner || agent.id === task.executor_id) ?? DEFAULT_AGENTS[0]
}

function buildTaskExecutionPrompt(task: Task) {
  return [
    '你正在执行天行中枢任务看板中的一张任务卡片。请只处理这张任务，不要扩展到无关事项。',
    `任务标题：${task.title}`,
    `项目：${task.project}`,
    `优先级：${priorityLabel(task.priority)}`,
    `任务目标：\n${task.goal}`,
    `下一步动作：\n${task.next_action}`,
    task.context_summary ? `上下文摘要：\n${task.context_summary}` : '',
    task.acceptance_criteria ? `验收标准：\n${task.acceptance_criteria}` : '',
    task.current_blocker ? `当前阻塞：\n${task.current_blocker}` : '',
    task.recovery ? `恢复建议：\n${task.recovery}` : '',
    task.output_artifacts.length > 0 ? `已有产物：\n${task.output_artifacts.join('\n')}` : '',
    '请输出：1）本次执行结果；2）如果完成，给出产物/验证方式；3）如果未完成，给出下一步动作和阻塞点。'
  ].filter(Boolean).join('\n\n')
}

function buildRecoveryContext(task: Task) {
  const latestLogs = task.logs.slice(0, 8).map((log) => `- ${new Date(log.time).toLocaleString('zh-CN')} [${logTypeLabel(log.type)}] ${log.text}`).join('\n')
  return [
    `# 任务恢复上下文包`,
    `任务ID：${task.id}`,
    `关联会话：${task.linked_session_id || `task-${task.id}`}`,
    `标题：${task.title}`,
    `项目：${task.project}`,
    `状态：${statusLabel(task.status)} / ${executionStateLabel(task.execution_state)}`,
    `负责人：${task.owner}`,
    `执行者：${executorTypeLabel(task.executor_type)} / ${task.executor_id}`,
    `目标：\n${task.goal || '未填写'}`,
    `下一步：\n${task.next_action || '未填写'}`,
    task.context_summary ? `上下文摘要：\n${task.context_summary}` : '',
    task.acceptance_criteria ? `验收标准：\n${task.acceptance_criteria}` : '',
    task.current_blocker ? `当前阻塞：\n${task.current_blocker}` : '',
    task.recovery ? `恢复建议：\n${task.recovery}` : '',
    task.output_artifacts.length > 0 ? `产物：\n${task.output_artifacts.join('\n\n')}` : '',
    latestLogs ? `最近日志：\n${latestLogs}` : '',
    '请基于以上上下文继续推进该任务，不要要求用户重新描述任务背景。'
  ].filter(Boolean).join('\n\n')
}

function TaskBoard({ onOpenAgentSession, resolvedTaskTitles = [] }: TaskBoardProps): JSX.Element {
  const [tasks, setTasks] = useState<Task[]>([])
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [selectedAssignee, setSelectedAssignee] = useState(DEFAULT_AGENTS[0]?.name ?? '项目经理')
  const [dbStatus, setDbStatus] = useState<'loading' | 'sqlite' | 'fallback'>('loading')
  const [pushMessage, setPushMessage] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState<string>('')
  const [detailLogText, setDetailLogText] = useState('')
  const [artifactText, setArtifactText] = useState('')
  const [blockerText, setBlockerText] = useState('')
  const [recoveryText, setRecoveryText] = useState('')
  const [runningTaskId, setRunningTaskId] = useState<string>('')
  const [detailTab, setDetailTab] = useState<'basic' | 'flow' | 'context' | 'logs'>('basic')

  const selectedTask = useMemo(() => tasks.find((task) => task.id === selectedTaskId) ?? null, [selectedTaskId, tasks])
  const taskStats = useMemo(() => {
    const count = (status: TaskStatus) => tasks.filter((task) => task.status === status).length
    return {
      total: tasks.length,
      todo: count('todo'),
      inprogress: count('inprogress'),
      confirm: count('confirm'),
      blocked: count('blocked'),
      done: count('done'),
      high: tasks.filter((task) => task.priority === 'high' && task.status !== 'done').length,
      recentDone: tasks.filter((task) => task.status === 'done' && Date.now() - task.updated_at < 24 * 60 * 60 * 1000).length
    }
  }, [tasks])

  useEffect(() => {
    if (!selectedTask) {
      setArtifactText('')
      setBlockerText('')
      setRecoveryText('')
      return
    }
    setBlockerText(selectedTask.current_blocker)
    setRecoveryText(selectedTask.recovery)
  }, [selectedTask?.id])

  useEffect(() => {
    const loadTasks = async () => {
      try {
        await initDatabase()
        const savedTasks = await getTasksFromDb()
        setTasks(savedTasks.map(normalizeTask))
        setDbStatus(isUsingFallbackStorage() ? 'fallback' : 'sqlite')
      } catch {
        setDbStatus('fallback')
      }
    }
    void loadTasks()
    window.addEventListener('openclaw-office:tasks-updated', loadTasks)
    window.addEventListener('focus', loadTasks)
    return () => {
      window.removeEventListener('openclaw-office:tasks-updated', loadTasks)
      window.removeEventListener('focus', loadTasks)
    }
  }, [])

  useEffect(() => {
    if (dbStatus === 'loading') return
    void saveTasksToDb(tasks.map(normalizeTask))
  }, [dbStatus, tasks])

  useEffect(() => {
    if (resolvedTaskTitles.length === 0) return
    setTasks((prev) => prev.map((task) => (resolvedTaskTitles.includes(task.title) ? taskWithLog({ ...task, resultStatus: 'resolved', status: 'done', execution_state: 'completed' }, 'Agent 会话结果已回填，任务标记为已完成。', 'agent') : task)))
  }, [resolvedTaskTitles])

  const updateTask = (id: string, updater: (task: Task) => Task) => {
    setTasks((prev) => prev.map((task) => (task.id === id ? normalizeTask(updater(normalizeTask(task))) : task)))
  }

  const addTask = () => {
    if (!newTaskTitle.trim()) return
    setTasks([createTaskDraft(newTaskTitle, selectedAssignee), ...tasks])
    setNewTaskTitle('')
  }

  const deleteTask = (id: string) => {
    setTasks(tasks.filter((task) => task.id !== id))
    if (selectedTaskId === id) setSelectedTaskId('')
  }

  const clearDoneTasks = () => {
    setTasks(tasks.filter((task) => task.status !== 'done'))
  }

  const clearAllTasks = () => {
    if (!window.confirm('确定清空当前任务看板吗？这个操作会删除所有任务卡片。')) return
    setTasks([])
    setSelectedTaskId('')
  }

  const moveTaskToStatus = (id: string, status: TaskStatus) => {
    updateTask(id, (task) => {
      if (status === 'inprogress' && !canEnterInProgress(task)) {
        setPushMessage('进入执行中需要先补齐：任务目标、下一步动作、执行者类型和执行者。')
        return taskWithLog(task, '尝试进入执行中失败：缺少 goal / next_action / executor。', 'error')
      }
      const nextState: TaskExecutionState = status === 'inprogress' ? 'agent_running' : status === 'confirm' ? 'user_action_required' : status === 'blocked' ? 'paused' : status === 'done' ? 'completed' : 'not_started'
      return taskWithLog({ ...task, status, execution_state: nextState, resultStatus: status === 'done' ? 'resolved' : task.resultStatus }, `状态切换为：${statusLabel(status)}。`, 'status')
    })
  }

  const moveTask = (id: string, direction: 'left' | 'right') => {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    const index = STATUS_FLOW.indexOf(task.status)
    const target = STATUS_FLOW[Math.max(0, Math.min(STATUS_FLOW.length - 1, index + (direction === 'right' ? 1 : -1)))]
    moveTaskToStatus(id, target)
  }

  const runTaskWithAgent = async (task: Task) => {
    const normalized = normalizeTask(task)
    if (!canEnterInProgress(normalized)) {
      setPushMessage('执行任务前需要补齐任务目标、下一步动作和执行者。请打开详情侧栏补齐。')
      setSelectedTaskId(normalized.id)
      return
    }
    if (normalized.executor_type === 'user') {
      updateTask(normalized.id, (item) => taskWithLog({ ...item, status: 'confirm', execution_state: 'user_action_required', requires_user_confirm: true }, '该任务执行类型为 user，已转入等待用户处理。', 'status'))
      return
    }
    const agent = getAgentForTask(normalized)
    const sessionId = normalized.linked_session_id || `task-${normalized.id}`
    setRunningTaskId(normalized.id)
    setPushMessage(`正在让 ${agent?.name ?? normalized.executor_id} 执行任务「${normalized.title}」...`)
    updateTask(normalized.id, (item) => taskWithLog({ ...item, linked_session_id: sessionId, status: 'inprogress', execution_state: 'agent_running', current_blocker: '', resultStatus: 'pushed' }, `开始调用 ${agent?.name ?? normalized.executor_id} 执行任务。关联会话：${sessionId}`, 'agent'))
    try {
      const result = await sendGatewayMessage({ text: buildTaskExecutionPrompt(normalized), model: agent?.model, sessionId })
      let output = result.reply?.trim() || ''
      if (result.ok && !output && result.runId) {
        output = await waitForGatewayRunReply(result.runId, (partial) => {
          updateTask(normalized.id, (item) => ({ ...item, execution_state: 'agent_running', updated_at: Date.now(), output_artifacts: partial.trim() ? [partial.trim(), ...item.output_artifacts.filter((artifact) => artifact !== partial.trim())].slice(0, 8) : item.output_artifacts }))
        })
      }
      if (!result.ok) output = `执行失败：${result.reply || 'Gateway 返回失败'}`
      const finalOutput = output || 'Agent 没有返回可显示内容。'
      updateTask(normalized.id, (item) => taskWithLog({
        ...item,
        status: result.ok ? 'confirm' : 'blocked',
        execution_state: result.ok ? 'user_action_required' : 'paused',
        requires_user_confirm: result.ok,
        current_blocker: result.ok ? item.current_blocker : finalOutput,
        output_artifacts: result.ok ? [finalOutput, ...item.output_artifacts].slice(0, 8) : item.output_artifacts
      }, result.ok ? `Agent 执行完成，等待确认。\n${finalOutput}` : finalOutput, result.ok ? 'agent' : 'error'))
      setPushMessage(result.ok ? `任务「${normalized.title}」已由 Agent 执行完成，等待确认。` : `任务「${normalized.title}」执行失败，已转入阻塞。`)
      appendCollaborationEvent({ type: 'task-push', title: `执行任务：${normalized.title}`, detail: finalOutput.slice(0, 500) })
    } catch (err) {
      const message = `执行异常：${err instanceof Error ? err.message : String(err)}`
      updateTask(normalized.id, (item) => taskWithLog({ ...item, status: 'blocked', execution_state: 'paused', current_blocker: message }, message, 'error'))
      setPushMessage(message)
    } finally {
      setRunningTaskId('')
    }
  }

  const pushTaskToAgent = (task: Task) => {
    void runTaskWithAgent(task)
  }

  const updateSelectedField = <K extends keyof Task>(field: K, value: Task[K]) => {
    if (!selectedTask) return
    updateTask(selectedTask.id, (task) => ({ ...task, [field]: value, updated_at: Date.now() }))
  }

  const addManualLog = () => {
    if (!selectedTask || !detailLogText.trim()) return
    updateTask(selectedTask.id, (task) => taskWithLog(task, detailLogText.trim(), 'user'))
    setDetailLogText('')
  }

  const startOrResumeTask = () => {
    if (!selectedTask) return
    void runTaskWithAgent(selectedTask)
  }

  const markWaitingConfirm = () => {
    if (!selectedTask) return
    updateTask(selectedTask.id, (task) => taskWithLog({ ...task, status: 'confirm', execution_state: 'user_action_required', requires_user_confirm: true }, '任务已转入等待确认：需要用户拍板后继续。', 'status'))
  }

  const markBlocked = () => {
    if (!selectedTask) return
    const blocker = blockerText.trim() || selectedTask.current_blocker.trim() || '未填写阻塞原因。'
    const recovery = recoveryText.trim() || selectedTask.recovery.trim()
    updateTask(selectedTask.id, (task) => taskWithLog({ ...task, status: 'blocked', execution_state: 'paused', current_blocker: blocker, recovery }, `任务已标记为阻塞。原因：${blocker}${recovery ? `\n恢复建议：${recovery}` : ''}`, 'error'))
  }

  const completeTask = () => {
    if (!selectedTask) return
    const artifact = artifactText.trim()
    updateTask(selectedTask.id, (task) => taskWithLog({
      ...task,
      status: 'done',
      execution_state: 'completed',
      resultStatus: 'resolved',
      output_artifacts: artifact ? [...task.output_artifacts, artifact] : task.output_artifacts,
      artifacts: artifact ? [...task.artifacts, artifact] : task.artifacts
    }, artifact ? `任务已完成。产物：${artifact}` : '任务已完成。', 'status'))
    setArtifactText('')
  }

  const addArtifact = () => {
    if (!selectedTask || !artifactText.trim()) return
    const artifact = artifactText.trim()
    updateTask(selectedTask.id, (task) => taskWithLog({ ...task, output_artifacts: [...task.output_artifacts, artifact], artifacts: [...task.artifacts, artifact] }, `记录产物：${artifact}`, 'system'))
    setArtifactText('')
  }

  const openLinkedSession = (task: Task) => {
    onOpenAgentSession?.(task.executor_id || task.owner, task.title)
    setPushMessage(`已打开任务「${task.title}」的关联执行会话：${task.linked_session_id || `task-${task.id}`}`)
  }

  const copyRecoveryContext = async (task: Task) => {
    const context = buildRecoveryContext(normalizeTask(task))
    await navigator.clipboard.writeText(context)
    setPushMessage(`已复制任务「${task.title}」的恢复上下文包。`)
    updateTask(task.id, (item) => taskWithLog(item, '已复制恢复上下文包。', 'system'))
  }

  const dbStatusText = dbStatus === 'sqlite' ? 'SQLite 本地数据库' : dbStatus === 'fallback' ? 'LocalStorage 回退模式' : '数据库初始化中'

  return (
    <div className="flex h-full overflow-hidden p-6 text-slate-100">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="mb-5 rounded-[2rem] border border-white/10 bg-slate-950/55 p-5 shadow-2xl shadow-black/25 backdrop-blur-xl">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.25em] text-cyan-300/70">Task Operations 2.0</div>
              <h2 className="text-2xl font-bold text-white">任务调度看板</h2>
              <p className="mt-1 text-sm text-slate-500">{dbStatusText} · 五泳道、执行日志、恢复点和任务详情统一管理</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTask()} placeholder="输入新的作战任务..." className="min-w-[260px] rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-2 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-300/60" />
              <select value={selectedAssignee} onChange={(e) => setSelectedAssignee(e.target.value)} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-sm text-white outline-none">
                {DEFAULT_AGENTS.map((agent) => <option key={agent.id} value={agent.name}>{agent.name}</option>)}
              </select>
              <button onClick={addTask} className="rounded-2xl bg-cyan-400 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300">添加任务</button>
              <button onClick={clearDoneTasks} disabled={!tasks.some((task) => task.status === 'done')} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10 disabled:opacity-50">清理已完成</button>
              <button onClick={clearAllTasks} disabled={tasks.length === 0} className="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-4 py-2 text-sm text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-50">清空看板</button>
            </div>
          </div>
        </header>

        {pushMessage && <div className="mb-4 rounded-2xl border border-cyan-300/20 bg-cyan-400/10 p-3 text-sm text-cyan-100">{pushMessage}</div>}

        <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 2xl:grid-cols-8">
          {[
            ['总任务', taskStats.total, 'text-slate-200'],
            ['待处理', taskStats.todo, 'text-slate-300'],
            ['执行中', taskStats.inprogress, 'text-cyan-200'],
            ['等待确认', taskStats.confirm, 'text-amber-200'],
            ['已阻塞', taskStats.blocked, 'text-rose-200'],
            ['已完成', taskStats.done, 'text-emerald-200'],
            ['高优先级', taskStats.high, 'text-fuchsia-200'],
            ['24h完成', taskStats.recentDone, 'text-lime-200']
          ].map(([label, value, tone]) => (
            <div key={label} className="rounded-3xl border border-white/10 bg-slate-950/45 p-3 shadow-lg shadow-black/10">
              <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">{label}</div>
              <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div>
            </div>
          ))}
        </section>

        <div className="flex-1 overflow-x-auto pb-2">
          <div className="grid min-w-[1480px] grid-cols-5 gap-4">
            {columns.map((col) => {
              const colTasks = tasks.filter((t) => t.status === col.id)
              return (
                <section key={col.id} className={`min-h-[540px] rounded-[2rem] border border-white/10 bg-gradient-to-b ${col.tone} p-4 shadow-xl shadow-black/20`}>
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                        <h3 className="font-semibold text-white">{col.title}</h3>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{col.desc}</p>
                    </div>
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-300">{colTasks.length}</span>
                  </div>
                  <div className="space-y-3">
                    {colTasks.map((task) => {
                      const normalized = normalizeTask(task)
                      return (
                        <article key={task.id} onClick={() => setSelectedTaskId(task.id)} className={`cursor-pointer rounded-3xl border p-4 shadow-lg shadow-black/20 transition hover:border-cyan-300/25 hover:bg-slate-900/70 ${selectedTaskId === task.id ? 'border-cyan-300/40 bg-cyan-400/10' : 'border-white/10 bg-slate-950/55'}`}>
                          <div className="mb-3 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h4 className="line-clamp-2 font-medium text-white">{normalized.title}</h4>
                              {(normalized.context_summary || normalized.description) && <p className="mt-1 max-h-16 overflow-hidden text-sm leading-5 text-slate-500">{normalized.context_summary || normalized.description}</p>}
                            </div>
                            <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-1 text-[11px] text-slate-400">{new Date(normalized.created_at).toLocaleDateString('zh-CN')}</span>
                          </div>
                          <div className="mb-3 flex flex-wrap gap-2 text-xs">
                            <span className="rounded-full bg-cyan-400/10 px-2.5 py-1 text-cyan-200">{normalized.owner || '未分配'}</span>
                            <span className="rounded-full bg-violet-400/10 px-2.5 py-1 text-violet-200">{priorityLabel(normalized.priority)}</span>
                            <span className="rounded-full bg-amber-400/10 px-2.5 py-1 text-amber-200">{executionStateLabel(normalized.execution_state)}</span>
                          </div>
                          <div className="mb-3 text-xs text-slate-500">
                            <div className="truncate">下一步：{normalized.next_action || '未填写'}</div>
                            {normalized.current_blocker && <div className="mt-1 truncate text-rose-200">阻塞：{normalized.current_blocker}</div>}
                          </div>
                          <div className="mb-3 flex gap-2">
                            {col.id !== 'todo' && <button onClick={(e) => { e.stopPropagation(); moveTask(task.id, 'left') }} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-300 hover:bg-white/10">← 回退</button>}
                            {col.id !== 'done' && <button onClick={(e) => { e.stopPropagation(); moveTask(task.id, 'right') }} className="rounded-xl border border-cyan-300/20 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-100 hover:bg-cyan-400/20">推进 →</button>}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <button disabled={runningTaskId === task.id} onClick={(e) => { e.stopPropagation(); pushTaskToAgent(normalized) }} className="rounded-2xl bg-indigo-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-indigo-300 disabled:opacity-50">{runningTaskId === task.id ? '执行中' : '执行'}</button>
                            <button onClick={(e) => { e.stopPropagation(); openLinkedSession(normalized) }} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10">会话</button>
                            <button onClick={(e) => { e.stopPropagation(); deleteTask(task.id) }} className="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-3 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-400/20">删除</button>
                          </div>
                        </article>
                      )
                    })}
                    {colTasks.length === 0 && <div className="rounded-3xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-600">暂无任务</div>}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      </div>

      {selectedTask && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm" onClick={() => setSelectedTaskId('')}>
          <section className="m-4 flex w-[min(1120px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950 shadow-2xl shadow-black/50" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-white/10 bg-slate-900/80 p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs tracking-[0.18em] text-cyan-300/70">任务详情大面板</div>
                  <h3 className="mt-2 truncate text-xl font-semibold text-white">{selectedTask.title}</h3>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-cyan-100">{statusLabel(selectedTask.status)}</span>
                    <span className="rounded-full bg-violet-400/10 px-3 py-1 text-violet-100">{priorityLabel(selectedTask.priority)}</span>
                    <span className="rounded-full bg-amber-400/10 px-3 py-1 text-amber-100">{executionStateLabel(selectedTask.execution_state)}</span>
                    <span className="rounded-full bg-white/[0.06] px-3 py-1 text-slate-300">{selectedTask.owner || '未分配'}</span>
                  </div>
                </div>
                <button onClick={() => setSelectedTaskId('')} className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10">关闭</button>
              </div>
              <div className="mt-5 grid grid-cols-4 gap-2 rounded-2xl bg-slate-950/60 p-1 text-sm">
                {[
                  ['basic', '基础信息'],
                  ['flow', '执行闭环'],
                  ['context', '上下文'],
                  ['logs', `日志产物 ${selectedTask.logs.length}`]
                ].map(([id, label]) => (
                  <button key={id} onClick={() => setDetailTab(id as 'basic' | 'flow' | 'context' | 'logs')} className={`rounded-xl px-3 py-2 font-semibold transition ${detailTab === id ? 'bg-cyan-400 text-slate-950' : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'}`}>{label}</button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-6">
              {detailTab === 'basic' && (
                <div className="grid grid-cols-2 gap-5">
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-xs text-slate-500">标题</span>
                    <input value={selectedTask.title} onChange={(e) => updateSelectedField('title', e.target.value)} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">项目</span>
                    <input value={selectedTask.project} onChange={(e) => updateSelectedField('project', e.target.value)} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">优先级</span>
                    <select value={selectedTask.priority} onChange={(e) => updateSelectedField('priority', e.target.value as TaskPriority)} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none">
                      <option value="high">高优先级</option>
                      <option value="medium">中优先级</option>
                      <option value="low">低优先级</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">负责人</span>
                    <input value={selectedTask.owner} onChange={(e) => { updateSelectedField('owner', e.target.value); updateSelectedField('assignee', e.target.value) }} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">执行者</span>
                    <input value={selectedTask.executor_id} onChange={(e) => updateSelectedField('executor_id', e.target.value)} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">执行类型</span>
                    <select value={selectedTask.executor_type} onChange={(e) => updateSelectedField('executor_type', e.target.value as TaskExecutorType)} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none">
                      <option value="user">用户执行</option>
                      <option value="agent">单 Agent 执行</option>
                      <option value="multi_agent">多 Agent 协作</option>
                      <option value="hybrid">人机协作</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">子状态</span>
                    <select value={selectedTask.execution_state} onChange={(e) => updateSelectedField('execution_state', e.target.value as TaskExecutionState)} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none">
                      <option value="not_started">未开始</option>
                      <option value="agent_running">Agent 执行中</option>
                      <option value="user_action_required">等待用户处理</option>
                      <option value="waiting_tool">等待工具</option>
                      <option value="waiting_context">等待上下文</option>
                      <option value="failed_retrying">失败重试中</option>
                      <option value="paused">已暂停</option>
                      <option value="completed">已完成</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">任务目标 *</span>
                    <textarea value={selectedTask.goal} onChange={(e) => updateSelectedField('goal', e.target.value)} rows={8} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">下一步动作 *</span>
                    <textarea value={selectedTask.next_action} onChange={(e) => updateSelectedField('next_action', e.target.value)} rows={8} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" placeholder="没有下一步动作的任务不能进入执行中" />
                  </label>
                  <label className="col-span-2 flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
                    <input type="checkbox" checked={selectedTask.requires_user_confirm} onChange={(e) => updateSelectedField('requires_user_confirm', e.target.checked)} />
                    该任务执行前需要用户确认
                  </label>
                </div>
              )}

              {detailTab === 'flow' && (
                <div className="grid grid-cols-2 gap-5">
                  <div className="rounded-3xl border border-cyan-300/15 bg-cyan-400/[0.04] p-5">
                    <div className="mb-4 text-base font-semibold text-cyan-200">执行闭环</div>
                    <div className="grid grid-cols-2 gap-3">
                      <button onClick={startOrResumeTask} disabled={runningTaskId === selectedTask.id} className="rounded-2xl bg-cyan-400 px-4 py-4 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50">{runningTaskId === selectedTask.id ? '执行中...' : '继续任务'}</button>
                      <button onClick={markWaitingConfirm} className="rounded-2xl bg-amber-300 px-4 py-4 text-sm font-semibold text-slate-950 transition hover:bg-amber-200">等待确认</button>
                      <button onClick={markBlocked} className="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-4 py-4 text-sm font-semibold text-rose-200 transition hover:bg-rose-400/20">标记阻塞</button>
                      <button onClick={completeTask} className="rounded-2xl bg-emerald-400 px-4 py-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300">完成任务</button>
                    </div>
                  </div>
                  <div className="rounded-3xl border border-violet-300/15 bg-violet-400/[0.04] p-5">
                    <div className="mb-4 text-base font-semibold text-violet-200">会话与恢复</div>
                    <div className="rounded-2xl bg-slate-950/60 p-4 text-sm text-slate-300">
                      <div className="text-xs text-slate-500">关联执行会话</div>
                      <div className="mt-2 break-all font-mono text-cyan-100">{selectedTask.linked_session_id || `task-${selectedTask.id}`}</div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <button onClick={() => openLinkedSession(selectedTask)} className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-4 text-sm text-slate-200 transition hover:bg-white/10">打开会话</button>
                      <button onClick={() => void copyRecoveryContext(selectedTask)} className="rounded-2xl bg-violet-400 px-4 py-4 text-sm font-semibold text-slate-950 transition hover:bg-violet-300">复制恢复包</button>
                    </div>
                  </div>
                </div>
              )}

              {detailTab === 'context' && (
                <div className="grid grid-cols-2 gap-5">
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">上下文摘要</span>
                    <textarea value={selectedTask.context_summary} onChange={(e) => updateSelectedField('context_summary', e.target.value)} rows={12} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">验收标准</span>
                    <textarea value={selectedTask.acceptance_criteria} onChange={(e) => updateSelectedField('acceptance_criteria', e.target.value)} rows={12} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">阻塞原因</span>
                    <textarea value={blockerText} onChange={(e) => setBlockerText(e.target.value)} rows={8} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" placeholder="点“标记阻塞”时写入" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">恢复建议 / 继续条件</span>
                    <textarea value={recoveryText} onChange={(e) => setRecoveryText(e.target.value)} rows={8} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none" />
                  </label>
                </div>
              )}

              {detailTab === 'logs' && (
                <div className="grid grid-cols-2 gap-5">
                  <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
                    <div className="mb-3 text-base font-semibold text-slate-300">产物记录</div>
                    <div className="flex gap-3">
                      <input value={artifactText} onChange={(e) => setArtifactText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addArtifact()} className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none" placeholder="产物路径 / 结果摘要" />
                      <button onClick={addArtifact} disabled={!artifactText.trim()} className="rounded-2xl border border-white/10 bg-white/[0.06] px-5 py-3 text-sm text-slate-200 disabled:opacity-50">记产物</button>
                    </div>
                    <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto rounded-2xl bg-slate-950/50 p-3">
                      {selectedTask.output_artifacts.length === 0 && <div className="text-sm text-slate-500">暂无产物</div>}
                      {selectedTask.output_artifacts.map((artifact, index) => <div key={`${artifact}-${index}`} className="break-all rounded-xl bg-white/[0.03] p-3 text-xs text-slate-300">{artifact}</div>)}
                    </div>
                  </div>
                  <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
                    <div className="mb-3 text-base font-semibold text-slate-300">执行日志</div>
                    <div className="mb-4 flex gap-3">
                      <input value={detailLogText} onChange={(e) => setDetailLogText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addManualLog()} placeholder="追加日志..." className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none" />
                      <button onClick={addManualLog} disabled={!detailLogText.trim()} className="rounded-2xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 disabled:opacity-50">记录</button>
                    </div>
                    <div className="max-h-[420px] space-y-2 overflow-y-auto">
                      {selectedTask.logs.map((log) => (
                        <div key={log.id} className="rounded-2xl bg-slate-950/70 p-3 text-xs text-slate-300">
                          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span>{logTypeLabel(log.type)}</span>
                            <span>{new Date(log.time).toLocaleString('zh-CN')}</span>
                          </div>
                          <div className="whitespace-pre-wrap leading-5">{log.text}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default TaskBoard
