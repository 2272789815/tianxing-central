import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentProfile } from '../lib/agents'
import { sendGatewayMessage } from '../lib/gateway'
import { waitForGatewayRunReply } from '../lib/gatewayRun'
import { getModelLabel } from '../lib/models'
import { useModelCatalog } from '../contexts/ModelCatalogContext'
import { appendCollaborationEvent } from '../lib/collaboration'
import { getTasksFromDb, initDatabase, saveTasksToDb } from '../lib/db'
import type { Task } from './TaskBoard'
import { createTaskDraft, normalizeTask } from './TaskBoard'
import {
  createMeeting,
  createMeetingMessage,
  formatMeetingTranscript,
  getMeetingContext,
  loadMeetings,
  saveMeetings,
  type MeetingMessage,
  type MeetingMode,
  type MeetingParticipant,
  type MeetingRecord
} from '../lib/meetings'

interface MeetingRoomViewProps {
  agents: AgentProfile[]
  onSendToMainSession?: (summary: string) => void
}

function sortParticipants(participants: MeetingParticipant[]): MeetingParticipant[] {
  return [...participants].filter((item) => item.enabled).sort((a, b) => a.order - b.order)
}

interface MeetingTaskDraftItem {
  draftId: string
  selected: boolean
  title: string
  description: string
  assignee?: string
  priority: 'high' | 'medium' | 'low'
  acceptance_criteria: string
}

function parseTaskDraft(taskDraft: string): MeetingTaskDraftItem[] {
  const chunks = taskDraft
    .split(/\n(?=\s*(?:[-*]\s*)?(?:【任务】|任务[:：]|\d+[.)、]))/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
  const source = chunks.length > 0 ? chunks : taskDraft.split(/\n{2,}/).map((chunk) => chunk.trim()).filter(Boolean)
  return source.map((chunk, index) => {
    const titleMatch = chunk.match(/【任务】\s*([^\n]+)/) ?? chunk.match(/任务[:：]\s*([^\n]+)/) ?? chunk.match(/^(?:[-*]\s*)?(?:\d+[.)、]\s*)?([^\n]+)/)
    const assigneeMatch = chunk.match(/【负责人建议】\s*([^\n]+)/) ?? chunk.match(/负责人建议[:：]\s*([^\n]+)/) ?? chunk.match(/负责人[:：]\s*([^\n]+)/)
    const acceptanceMatch = chunk.match(/【验收标准】\s*([^\n]+)/) ?? chunk.match(/验收标准[:：]\s*([^\n]+)/)
    const priorityMatch = chunk.match(/【优先级】\s*([^\n]+)/) ?? chunk.match(/优先级[:：]\s*([^\n]+)/)
    const title = (titleMatch?.[1] ?? '会议任务').replace(/^【.*?】/, '').trim()
    const rawPriority = priorityMatch?.[1]?.toLowerCase() || ''
    const priority = rawPriority.includes('高') || rawPriority.includes('high') ? 'high' : rawPriority.includes('低') || rawPriority.includes('low') ? 'low' : 'medium'
    return {
      draftId: `draft-${index}-${title.slice(0, 16)}`,
      selected: true,
      title: title || '会议任务',
      description: chunk,
      assignee: assigneeMatch?.[1]?.trim(),
      priority,
      acceptance_criteria: acceptanceMatch?.[1]?.trim() || ''
    }
  }).filter((task) => task.title)
}

function buildMeetingHandoff(meeting: MeetingRecord): string {
  const latestOutputs = meeting.messages
    .filter((message) => message.speakerType === 'system' || message.role === '会议产出')
    .slice(-3)
    .map((message) => `## ${message.speakerName}\n${message.content}`)
  const latestExecution = [...meeting.messages]
    .reverse()
    .find((message) => message.speakerType === 'agent' && message.mode === 'single' && message.content.trim())

  return [
    `会议：${meeting.title}`,
    meeting.topic ? `议题：${meeting.topic}` : '',
    meeting.summary ? `## 会议纪要\n${meeting.summary}` : '',
    meeting.taskDraft ? `## 任务清单 / 执行方案\n${meeting.taskDraft}` : '',
    latestExecution ? `## 最近执行/细化结果\n【${latestExecution.speakerName}${latestExecution.role ? ` · ${latestExecution.role}` : ''}】\n${latestExecution.content}` : '',
    latestOutputs.length > 0 && !meeting.summary && !meeting.taskDraft ? latestOutputs.join('\n\n') : '',
    '请基于以上精简会议交接内容继续统筹，不要要求用户重新提供完整逐字稿。'
  ].filter(Boolean).join('\n\n')
}

function MeetingRoomView({ agents, onSendToMainSession }: MeetingRoomViewProps): JSX.Element {
  const { catalog } = useModelCatalog()
  const [meetings, setMeetings] = useState<MeetingRecord[]>([])
  const [activeMeetingId, setActiveMeetingId] = useState<string>('')
  const [input, setInput] = useState('')
  const [mode, setMode] = useState<MeetingMode>('roundtable')
  const [speakerId, setSpeakerId] = useState('')
  const [executorId, setExecutorId] = useState('')
  const [executionGoal, setExecutionGoal] = useState('根据会议结论给出具体执行方案。')
  const [meetingSearch, setMeetingSearch] = useState('')
  const [meetingFilter, setMeetingFilter] = useState<'all' | 'active' | 'archived'>('active')
  const [customParticipantName, setCustomParticipantName] = useState('')
  const [customParticipantRole, setCustomParticipantRole] = useState('外部顾问')
  const [customParticipantModel, setCustomParticipantModel] = useState(catalog.primary || catalog.models[0]?.fullId || 'Test/gpt-5.5')
  const [showAddParticipant, setShowAddParticipant] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [stopRequested, setStopRequested] = useState(false)
  const stopRequestedRef = useRef(false)
  const [notice, setNotice] = useState('')
  const [taskImportDrafts, setTaskImportDrafts] = useState<MeetingTaskDraftItem[]>([])
  const [showTaskImportReview, setShowTaskImportReview] = useState(false)

  useEffect(() => {
    const stored = loadMeetings()
    const initial = stored.length > 0 ? stored : [createMeeting(agents, '默认会议')]
    setMeetings(initial)
    setActiveMeetingId(initial[0]?.id ?? '')
  }, [agents])

  useEffect(() => {
    if (meetings.length > 0) saveMeetings(meetings)
  }, [meetings])

  const activeMeeting = meetings.find((meeting) => meeting.id === activeMeetingId) ?? meetings[0]
  const filteredMeetings = meetings.filter((meeting) => {
    const statusMatch = meetingFilter === 'all' || meeting.status === meetingFilter
    const keyword = meetingSearch.trim().toLowerCase()
    const keywordMatch = !keyword || meeting.title.toLowerCase().includes(keyword) || meeting.topic.toLowerCase().includes(keyword) || meeting.messages.some((message) => message.content.toLowerCase().includes(keyword) || message.speakerName.toLowerCase().includes(keyword))
    return statusMatch && keywordMatch
  })
  const participants = sortParticipants(activeMeeting?.participants ?? [])
  const activeSpeaker = participants.find((participant) => participant.agentId === speakerId) ?? participants[0]
  const activeExecutor = participants.find((participant) => participant.agentId === executorId) ?? participants[0]

  useEffect(() => {
    const firstParticipantId = participants[0]?.agentId
    if (!firstParticipantId) return
    if (!participants.some((participant) => participant.agentId === speakerId)) setSpeakerId(firstParticipantId)
    if (!participants.some((participant) => participant.agentId === executorId)) setExecutorId(firstParticipantId)
  }, [executorId, participants, speakerId])

  const updateMeeting = useCallback((meetingId: string, updater: (meeting: MeetingRecord) => MeetingRecord) => {
    setMeetings((prev) => prev.map((meeting) => (meeting.id === meetingId ? { ...updater(meeting), updatedAt: Date.now() } : meeting)))
  }, [])

  const appendMessages = useCallback((meetingId: string, messages: MeetingMessage[]) => {
    updateMeeting(meetingId, (meeting) => ({ ...meeting, messages: [...meeting.messages, ...messages] }))
  }, [updateMeeting])

  const updateMessage = useCallback((meetingId: string, messageId: string, patch: Partial<MeetingMessage>) => {
    updateMeeting(meetingId, (meeting) => ({
      ...meeting,
      messages: meeting.messages.map((message) => (message.id === messageId ? { ...message, ...patch, updatedAt: Date.now() } : message))
    }))
  }, [updateMeeting])

  const requestStop = () => {
    stopRequestedRef.current = true
    setStopRequested(true)
    setNotice('已请求停止：当前已发出的模型请求会等待返回，顺序圆桌不会继续下一位。')
  }

  const createNewMeeting = () => {
    const meeting = createMeeting(agents, `会议 ${meetings.length + 1}`)
    setMeetings((prev) => [meeting, ...prev])
    setActiveMeetingId(meeting.id)
    setInput('')
    setNotice('已创建新会议。')
  }

  const toggleParticipant = (participantId: string) => {
    if (!activeMeeting || isRunning) return
    updateMeeting(activeMeeting.id, (meeting) => ({
      ...meeting,
      participants: meeting.participants.map((participant) => (participant.agentId === participantId ? { ...participant, enabled: !participant.enabled } : participant))
    }))
  }

  const moveParticipant = (participantId: string, direction: 'up' | 'down') => {
    if (!activeMeeting || isRunning) return
    updateMeeting(activeMeeting.id, (meeting) => {
      const ordered = [...meeting.participants].sort((a, b) => a.order - b.order)
      const index = ordered.findIndex((participant) => participant.agentId === participantId)
      const targetIndex = direction === 'up' ? index - 1 : index + 1
      if (index < 0 || targetIndex < 0 || targetIndex >= ordered.length) return meeting
      const next = [...ordered]
      const [item] = next.splice(index, 1)
      next.splice(targetIndex, 0, item)
      const reordered = next.map((participant, order) => ({ ...participant, order }))
      return { ...meeting, participants: reordered }
    })
  }

  const removeParticipant = (participantId: string) => {
    if (!activeMeeting || isRunning) return
    updateMeeting(activeMeeting.id, (meeting) => ({
      ...meeting,
      participants: meeting.participants.filter((participant) => participant.agentId !== participantId).map((participant, order) => ({ ...participant, order }))
    }))
  }

  const addCustomParticipant = () => {
    if (!activeMeeting || isRunning || !customParticipantName.trim()) return
    const ts = Date.now()
    const participant: MeetingParticipant = {
      agentId: `custom-${ts}`,
      name: customParticipantName.trim(),
      role: customParticipantRole.trim() || '外部顾问',
      model: customParticipantModel,
      sessionId: `meeting-custom-${ts}`,
      enabled: true,
      order: activeMeeting.participants.length
    }
    updateMeeting(activeMeeting.id, (meeting) => ({ ...meeting, participants: [...meeting.participants, participant] }))
    setCustomParticipantName('')
    setShowAddParticipant(false)
    setNotice(`已添加参会成员：${participant.name}`)
  }

  const archiveMeeting = () => {
    if (!activeMeeting || isRunning) return
    updateMeeting(activeMeeting.id, (meeting) => ({ ...meeting, status: meeting.status === 'archived' ? 'active' : 'archived' }))
  }

  const deleteMeeting = () => {
    if (!activeMeeting || isRunning) return
    const remaining = meetings.filter((meeting) => meeting.id !== activeMeeting.id)
    const next = remaining.length > 0 ? remaining : [createMeeting(agents, '默认会议')]
    setMeetings(next)
    setActiveMeetingId(next[0].id)
    setNotice('会议已删除。')
  }

  const runParticipant = useCallback(async (meetingId: string, participant: MeetingParticipant, prompt: string, round: number, modeForMessage: MeetingMode) => {
    const message = createMeetingMessage({
      speakerType: 'agent',
      speakerId: participant.agentId,
      speakerName: participant.name,
      role: participant.role,
      model: participant.model,
      content: '',
      mode: modeForMessage,
      round,
      status: 'speaking'
    })
    appendMessages(meetingId, [message])
    try {
      const result = await sendGatewayMessage({ text: prompt, model: participant.model, sessionId: participant.sessionId })
      let finalReply = result.reply?.trim() || ''
      if (result.ok && !finalReply && result.runId) {
        finalReply = await waitForGatewayRunReply(result.runId, (partial) => updateMessage(meetingId, message.id, { content: partial, status: 'speaking' }))
      }
      if (!result.ok) finalReply = `错误：${result.reply || 'Gateway 返回失败'}`
      updateMessage(meetingId, message.id, { content: finalReply || '没有收到可显示回复。', status: result.ok && finalReply ? 'done' : 'error' })
      return finalReply
    } catch (err) {
      const errorText = `请求失败：${err instanceof Error ? err.message : String(err)}`
      updateMessage(meetingId, message.id, { content: errorText, status: 'error' })
      return errorText
    }
  }, [appendMessages, updateMessage])

  const sendToMeeting = useCallback(async () => {
    if (!activeMeeting || !input.trim() || participants.length === 0 || isRunning) return
    const meetingId = activeMeeting.id
    const question = input.trim()
    const round = Math.max(1, ...activeMeeting.messages.map((message) => message.round + 1))
    const userMessage = createMeetingMessage({
      speakerType: 'user',
      speakerName: '主持人',
      content: question,
      mode,
      round,
      status: 'done'
    })
    appendMessages(meetingId, [userMessage])
    setInput('')
    stopRequestedRef.current = false
    setStopRequested(false)
    setIsRunning(true)

    const baseMeeting = { ...activeMeeting, messages: [...activeMeeting.messages, userMessage] }
    const contextBeforeRound = getMeetingContext(baseMeeting, 12)

    if (mode === 'single') {
      if (!activeSpeaker) {
        setIsRunning(false)
        return
      }
      setNotice(`${activeSpeaker.name} 正在发言...`)
      const prompt = [
        '你正在参加一个持续会议室。主持人指定你发言。只代表你自己，不要模拟其他成员。',
        `你的身份：${activeSpeaker.name}（${activeSpeaker.role}）`,
        `会议上下文：\n${contextBeforeRound}`,
        `主持人最新问题：${question}`,
        '请给出清晰、有立场、可执行的回答。'
      ].join('\n\n')
      await runParticipant(meetingId, activeSpeaker, prompt, round, 'single')
    }

    if (mode === 'roundtable') {
      setNotice('顺序圆桌开始：成员将逐个发言。')
      const priorThisRound: string[] = []
      for (const [index, participant] of participants.entries()) {
        if (stopRequestedRef.current) break
        const prompt = [
          '你正在参加一个持续会议室。规则：不要抢答；只在轮到你时发言；必须参考主持人的问题和前面成员观点。',
          `当前发言顺序：${index + 1}/${participants.length}`,
          `你的身份：${participant.name}（${participant.role}）`,
          `会议历史摘要/最近记录：\n${contextBeforeRound}`,
          priorThisRound.length > 0 ? `本轮前序发言：\n${priorThisRound.join('\n\n')}` : '本轮前序发言：暂无，你是本轮第一位发言者。',
          `主持人最新问题：${question}`,
          '请补充、修正或反驳前序观点；不要简单重复；最后给出可执行建议。'
        ].join('\n\n')
        const response = await runParticipant(meetingId, participant, prompt, round, 'roundtable')
        priorThisRound.push(`【${participant.name}】\n${response}`)
      }
    }

    if (mode === 'parallel') {
      setNotice('并行征询开始：成员将同时给出独立意见。')
      await Promise.all(participants.map((participant) => {
        const prompt = [
          '你正在参加一个持续会议室。本轮是并行征询：你不会看到其他成员本轮回答，请独立给出观点。',
          `你的身份：${participant.name}（${participant.role}）`,
          `会议上下文：\n${contextBeforeRound}`,
          `主持人最新问题：${question}`,
          '请从你的角色角度给出独立、具体、可执行的意见。'
        ].join('\n\n')
        return runParticipant(meetingId, participant, prompt, round, 'parallel')
      }))
    }

    setNotice(stopRequestedRef.current ? '本轮会议已停止。' : '本轮会议已完成。')
    setIsRunning(false)
    setStopRequested(false)
    stopRequestedRef.current = false
  }, [activeMeeting, activeSpeaker, appendMessages, input, isRunning, mode, participants, runParticipant])

  const transcript = activeMeeting ? formatMeetingTranscript(activeMeeting) : ''

  const generateMeetingOutput = useCallback(async (kind: 'summary' | 'tasks') => {
    if (!activeMeeting || !transcript || isRunning) return
    setIsRunning(true)
    setNotice(kind === 'summary' ? '正在生成会议纪要...' : '正在生成任务清单...')
    const participantNames = participants.map((participant) => participant.name).join('、') || '当前参会成员'
    const prompt = kind === 'summary'
      ? [
        '请根据以下会议记录生成结构化会议纪要。',
        '格式：一、核心结论；二、主要分歧；三、关键依据；四、下一步建议。',
        transcript
      ].join('\n\n')
      : [
        '请根据以下会议记录生成可执行任务清单。',
        `格式要求：每条任务包含【任务】【负责人建议】【验收标准】【优先级】。负责人建议优先从当前参会成员中选择：${participantNames}。`,
        transcript
      ].join('\n\n')
    try {
      const result = await sendGatewayMessage({ text: prompt, sessionId: `meeting-output-${activeMeeting.id}` })
      let output = result.reply?.trim() || ''
      if (result.ok && !output && result.runId) output = await waitForGatewayRunReply(result.runId)
      if (!result.ok) output = `生成失败：${result.reply || 'Gateway 返回失败'}`
      updateMeeting(activeMeeting.id, (meeting) => ({
        ...meeting,
        [kind === 'summary' ? 'summary' : 'taskDraft']: output || '没有生成可显示内容。',
        messages: [
          ...meeting.messages,
          createMeetingMessage({
            speakerType: 'system',
            speakerName: kind === 'summary' ? '会议纪要' : '任务清单',
            role: '会议产出',
            content: output || '没有生成可显示内容。',
            round: Math.max(1, ...meeting.messages.map((message) => message.round + 1)),
            status: result.ok && output ? 'done' : 'error'
          })
        ]
      }))
      setNotice(kind === 'summary' ? '会议纪要已生成并写入会议记录。下一步建议：生成任务清单。' : '任务清单已生成并写入会议记录。下一步建议：点击“导入任务看板”。')
    } catch (err) {
      setNotice(`生成失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setIsRunning(false)
    }
  }, [activeMeeting, isRunning, participants, transcript, updateMeeting])

  useEffect(() => {
    if (!activeMeeting?.taskDraft) {
      setTaskImportDrafts([])
      setShowTaskImportReview(false)
      return
    }
    setTaskImportDrafts(parseTaskDraft(activeMeeting.taskDraft).slice(0, 8))
    setShowTaskImportReview(false)
  }, [activeMeeting?.id, activeMeeting?.taskDraft])

  const updateTaskImportDraft = (draftId: string, patch: Partial<MeetingTaskDraftItem>) => {
    setTaskImportDrafts((prev) => prev.map((item) => (item.draftId === draftId ? { ...item, ...patch } : item)))
  }

  const toggleAllTaskImportDrafts = (selected: boolean) => {
    setTaskImportDrafts((prev) => prev.map((item) => ({ ...item, selected })))
  }

  const importTasksToBoard = useCallback(async () => {
    if (!activeMeeting?.taskDraft || isRunning) return
    const selectedDrafts = taskImportDrafts.filter((task) => task.selected && task.title.trim()).slice(0, 8)
    if (selectedDrafts.length === 0) {
      setNotice('没有勾选可导入的任务。')
      return
    }
    setIsRunning(true)
    try {
      await initDatabase()
      const existing = (await getTasksFromDb()).map(normalizeTask)
      const existingTitles = new Set(existing.map((task) => task.title.trim().toLowerCase()))
      const tasksToImport = selectedDrafts.filter((task) => !existingTitles.has(task.title.trim().toLowerCase()))
      if (tasksToImport.length === 0) {
        setNotice('任务看板中已存在这些任务，没有重复导入。')
        return
      }
      const now = Date.now()
      const nextTasks: Task[] = [
        ...tasksToImport.map((task, index) => {
          const owner = task.assignee || participants[0]?.name || '未分配'
          return normalizeTask({
            ...createTaskDraft(task.title, owner),
            id: `meeting-task-${now}-${index}`,
            description: `来源会议：${activeMeeting.title}\n\n${task.description}`,
            project: activeMeeting.title || '会议任务',
            priority: task.priority,
            context_summary: `来源会议：${activeMeeting.title}\n${activeMeeting.topic || ''}`.trim(),
            next_action: task.description,
            acceptance_criteria: task.acceptance_criteria,
            created_at: now + index,
            updated_at: now + index,
            createdAt: now + index,
            logs: [{ id: `meeting-log-${now}-${index}`, time: now + index, type: 'system', text: `从会议「${activeMeeting.title}」任务清单导入。` }]
          })
        }),
        ...existing
      ]
      await saveTasksToDb(nextTasks)
      window.dispatchEvent(new CustomEvent('openclaw-office:tasks-updated'))
      appendCollaborationEvent({
        type: 'task-push',
        title: `会议任务导入：${activeMeeting.title}`,
        detail: `已从会议任务清单导入 ${tasksToImport.length} 个待处理任务。`
      })
      setNotice(`已导入 ${tasksToImport.length} 个任务到任务看板。未勾选或重复标题不会导入。`)
      setTaskImportDrafts((prev) => prev.map((item) => (tasksToImport.some((task) => task.draftId === item.draftId) ? { ...item, selected: false } : item)))
    } catch (err) {
      setNotice(`导入任务失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setIsRunning(false)
    }
  }, [activeMeeting, isRunning, participants, taskImportDrafts])

  const executeMeetingOutcome = useCallback(async () => {
    if (!activeMeeting || !activeExecutor || !transcript || isRunning) return
    const goal = executionGoal.trim() || '根据会议结论给出具体执行方案。'
    setIsRunning(true)
    setNotice(`${activeExecutor.name} 正在执行会议结论...`)
    const round = Math.max(1, ...activeMeeting.messages.map((message) => message.round + 1))
    const instruction = [
      '你被指定为会议结论执行者。请基于完整会议记录、会议纪要和任务清单进行处理。',
      `你的身份：${activeExecutor.name}（${activeExecutor.role}）`,
      `执行目标：${goal}`,
      transcript,
      activeMeeting.summary ? `会议纪要：\n${activeMeeting.summary}` : '',
      activeMeeting.taskDraft ? `任务清单：\n${activeMeeting.taskDraft}` : '',
      '请输出可直接执行的结果。如果是方案，请给步骤；如果是实现建议，请给改动范围；如果是测试，请给验证清单。'
    ].filter(Boolean).join('\n\n')
    try {
      await runParticipant(activeMeeting.id, activeExecutor, instruction, round, 'single')
      appendCollaborationEvent({
        type: 'task-push',
        title: `执行会议结论：${activeMeeting.title}`,
        detail: `已指定 ${activeExecutor.name} 根据会议结论继续处理。`
      })
      setNotice(`${activeExecutor.name} 已完成会议结论执行。`)
    } catch (err) {
      setNotice(`执行失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setIsRunning(false)
    }
  }, [activeExecutor, activeMeeting, executionGoal, isRunning, runParticipant, transcript])

  if (!activeMeeting) {
    return <div className="p-6 text-slate-400">会议室加载中...</div>
  }

  return (
    <div className="grid h-full grid-cols-[260px_minmax(0,1fr)_380px] gap-4 overflow-hidden p-5 text-slate-100">
      <aside className="flex min-h-0 flex-col rounded-[2rem] border border-white/10 bg-slate-950/55 p-4">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-violet-300/70">Meetings</div>
            <h2 className="text-lg font-bold text-white">会议室</h2>
          </div>
          <button onClick={createNewMeeting} disabled={isRunning} className="rounded-xl bg-violet-400 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50">新建</button>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <button onClick={archiveMeeting} disabled={isRunning} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 transition hover:bg-white/10 disabled:opacity-50">{activeMeeting.status === 'archived' ? '取消归档' : '归档会议'}</button>
          <button onClick={deleteMeeting} disabled={isRunning} className="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-3 py-2 text-xs text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-50">删除会议</button>
        </div>
        <div className="mb-3 space-y-2">
          <input value={meetingSearch} onChange={(e) => setMeetingSearch(e.target.value)} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600" placeholder="搜索会议/发言..." />
          <div className="grid grid-cols-3 gap-1">
            <button onClick={() => setMeetingFilter('active')} className={`rounded-xl px-2 py-1 text-[11px] ${meetingFilter === 'active' ? 'bg-violet-400 text-slate-950' : 'bg-white/[0.06] text-slate-400'}`}>活跃</button>
            <button onClick={() => setMeetingFilter('archived')} className={`rounded-xl px-2 py-1 text-[11px] ${meetingFilter === 'archived' ? 'bg-violet-400 text-slate-950' : 'bg-white/[0.06] text-slate-400'}`}>归档</button>
            <button onClick={() => setMeetingFilter('all')} className={`rounded-xl px-2 py-1 text-[11px] ${meetingFilter === 'all' ? 'bg-violet-400 text-slate-950' : 'bg-white/[0.06] text-slate-400'}`}>全部</button>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {filteredMeetings.map((meeting) => (
            <button key={meeting.id} onClick={() => !isRunning && setActiveMeetingId(meeting.id)} className={`w-full rounded-2xl p-3 text-left transition ${meeting.id === activeMeeting.id ? 'bg-violet-400/15 text-violet-100 ring-1 ring-violet-300/30' : 'bg-white/[0.035] text-slate-400 hover:bg-white/[0.07] hover:text-slate-100'}`}>
              <div className="truncate text-sm font-medium">{meeting.title}</div>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>{meeting.messages.length} 条记录</span>
                {meeting.status === 'archived' && <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-slate-400">已归档</span>}
              </div>
            </button>
          ))}
          {filteredMeetings.length === 0 && <div className="rounded-2xl border border-dashed border-white/10 p-5 text-center text-xs text-slate-600">没有匹配的会议</div>}
        </div>
      </aside>

      <main className="flex min-h-0 flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/55">
        <header className="border-b border-white/10 p-5">
          <input value={activeMeeting.title} onChange={(e) => updateMeeting(activeMeeting.id, (meeting) => ({ ...meeting, title: e.target.value || '未命名会议' }))} className="w-full bg-transparent text-2xl font-bold text-white outline-none" />
          <input value={activeMeeting.topic} onChange={(e) => updateMeeting(activeMeeting.id, (meeting) => ({ ...meeting, topic: e.target.value }))} className="mt-2 w-full bg-transparent text-sm text-slate-400 outline-none placeholder:text-slate-600" placeholder="会议主题 / 长期目标（可选）" />
        </header>

        <section className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {activeMeeting.messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center text-slate-500">
              <div>
                <div className="mb-4 text-5xl">🏛️</div>
                <div className="text-sm">这是一个持续会议空间。输入问题后，会议记录会自动保存。</div>
              </div>
            </div>
          ) : activeMeeting.messages.map((message) => (
            <article key={message.id} className={`rounded-3xl border p-4 ${message.speakerType === 'user' ? 'ml-auto max-w-[82%] border-cyan-300/20 bg-cyan-400/10' : message.status === 'error' ? 'border-rose-300/20 bg-rose-400/10' : 'border-white/10 bg-white/[0.045]'}`}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="text-sm font-semibold text-white">{message.speakerName}{message.role ? ` · ${message.role}` : ''}</div>
                <span className={`rounded-full px-2 py-1 text-[11px] ${message.status === 'done' ? 'bg-emerald-400/10 text-emerald-200' : message.status === 'speaking' ? 'bg-cyan-400/10 text-cyan-200' : message.status === 'error' ? 'bg-rose-400/10 text-rose-200' : 'bg-white/[0.06] text-slate-400'}`}>{message.status === 'speaking' ? '发言中' : message.status === 'done' ? '完成' : message.status === 'error' ? '错误' : '等待'}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-200">{message.content || '正在组织发言...'}</p>
            </article>
          ))}
        </section>

        <footer className="border-t border-white/10 p-4">
          <textarea value={input} onChange={(e) => setInput(e.target.value)} disabled={isRunning} rows={3} className="mb-3 w-full resize-none rounded-3xl border border-white/10 bg-slate-900/70 px-4 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-violet-300/60" placeholder="作为主持人提出问题或追问..." />
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setMode('single')} disabled={isRunning} className={`rounded-2xl px-3 py-2 text-xs font-semibold ${mode === 'single' ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300'}`}>指定发言</button>
            <button onClick={() => setMode('roundtable')} disabled={isRunning} className={`rounded-2xl px-3 py-2 text-xs font-semibold ${mode === 'roundtable' ? 'bg-violet-400 text-slate-950' : 'bg-white/[0.06] text-slate-300'}`}>顺序圆桌</button>
            <button onClick={() => setMode('parallel')} disabled={isRunning} className={`rounded-2xl px-3 py-2 text-xs font-semibold ${mode === 'parallel' ? 'bg-amber-300 text-slate-950' : 'bg-white/[0.06] text-slate-300'}`}>并行征询</button>
            {mode === 'single' && (
              <select value={speakerId} onChange={(e) => setSpeakerId(e.target.value)} disabled={isRunning} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none">
                {participants.map((participant) => <option key={participant.agentId} value={participant.agentId}>{participant.name}</option>)}
              </select>
            )}
            {isRunning && <button onClick={requestStop} disabled={stopRequested} className="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-4 py-2 text-sm font-semibold text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-50">{stopRequested ? '停止中...' : '停止本轮'}</button>}
            <button onClick={sendToMeeting} disabled={!input.trim() || participants.length === 0 || isRunning} className="ml-auto rounded-2xl bg-violet-400 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-violet-300 disabled:cursor-not-allowed disabled:opacity-50">{isRunning ? '会议进行中...' : '发送到会议'}</button>
          </div>
          {notice && <div className="mt-3 rounded-2xl border border-violet-300/20 bg-violet-400/10 px-3 py-2 text-xs text-violet-100">{notice}</div>}
        </footer>
      </main>

      <aside className="flex min-h-0 flex-col rounded-[2rem] border border-white/10 bg-slate-950/55 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">参会成员</h3>
            <div className="mt-1 text-xs text-slate-500">{participants.length}/{activeMeeting.participants.length} 已启用 · 按顺序圆桌发言</div>
          </div>
          <button onClick={() => setShowAddParticipant((value) => !value)} disabled={isRunning} className="shrink-0 rounded-2xl bg-violet-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-violet-300 disabled:opacity-50">{showAddParticipant ? '收起' : '添加'}</button>
        </div>
        {showAddParticipant && (
          <div className="mb-3 space-y-2 rounded-3xl border border-white/10 bg-white/[0.03] p-3">
            <input value={customParticipantName} onChange={(e) => setCustomParticipantName(e.target.value)} disabled={isRunning} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600" placeholder="成员名称，如：安全审查员" />
            <input value={customParticipantRole} onChange={(e) => setCustomParticipantRole(e.target.value)} disabled={isRunning} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600" placeholder="角色，如：安全审查" />
            <select value={customParticipantModel} onChange={(e) => setCustomParticipantModel(e.target.value)} disabled={isRunning} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none">
              {catalog.models.map((model) => <option key={model.fullId} value={model.fullId}>{model.fullId}</option>)}
            </select>
            <button onClick={addCustomParticipant} disabled={isRunning || !customParticipantName.trim()} className="w-full rounded-2xl bg-violet-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-violet-300 disabled:opacity-50">确认添加成员</button>
          </div>
        )}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {[...activeMeeting.participants].sort((a, b) => a.order - b.order).map((participant, index, ordered) => (
            <div key={participant.agentId} className={`rounded-2xl p-3 text-xs transition ${participant.enabled ? 'bg-violet-400/15 text-violet-100 ring-1 ring-violet-300/20' : 'bg-white/[0.035] text-slate-500'}`}>
              <button onClick={() => toggleParticipant(participant.agentId)} disabled={isRunning} className="w-full text-left">
                <div className="font-semibold">{participant.enabled ? '✓ ' : ''}{participant.name}</div>
                <div className="mt-1 text-slate-500">{participant.role} · {getModelLabel(catalog.models, participant.model)}</div>
              </button>
              <div className="mt-3 grid grid-cols-3 gap-1">
                <button onClick={() => moveParticipant(participant.agentId, 'up')} disabled={isRunning || index === 0} className="rounded-xl bg-white/[0.06] px-2 py-1 text-[11px] text-slate-300 disabled:opacity-30">上移</button>
                <button onClick={() => moveParticipant(participant.agentId, 'down')} disabled={isRunning || index === ordered.length - 1} className="rounded-xl bg-white/[0.06] px-2 py-1 text-[11px] text-slate-300 disabled:opacity-30">下移</button>
                <button onClick={() => removeParticipant(participant.agentId)} disabled={isRunning || activeMeeting.participants.length <= 1} className="rounded-xl bg-rose-400/10 px-2 py-1 text-[11px] text-rose-200 disabled:opacity-30">移除</button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-4">
          <button onClick={() => generateMeetingOutput('summary')} disabled={!transcript || isRunning} className="w-full rounded-2xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50">生成会议纪要</button>
          <button onClick={() => generateMeetingOutput('tasks')} disabled={!transcript || isRunning} className="w-full rounded-2xl bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-200 disabled:opacity-50">生成任务清单</button>
        </div>

        <div className="mt-4 space-y-2 rounded-3xl border border-white/10 bg-white/[0.03] p-3">
          <div className="text-xs font-semibold text-cyan-200">指定模型执行会议结论</div>
          <select value={activeExecutor?.agentId ?? ''} onChange={(e) => setExecutorId(e.target.value)} disabled={isRunning} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none">
            {participants.map((participant) => <option key={participant.agentId} value={participant.agentId}>{participant.name}</option>)}
          </select>
          <textarea value={executionGoal} onChange={(e) => setExecutionGoal(e.target.value)} disabled={isRunning} rows={3} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600" placeholder="指定它要执行什么..." />
          <button onClick={executeMeetingOutcome} disabled={!transcript || !activeExecutor || isRunning} className="w-full rounded-2xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50">让它继续执行</button>
        </div>

        {(activeMeeting.summary || activeMeeting.taskDraft) && (
          <div className="mt-3 max-h-48 min-h-0 space-y-3 overflow-y-auto rounded-3xl border border-white/10 bg-white/[0.03] p-3">
            {activeMeeting.summary && (
              <section>
                <div className="mb-2 text-xs font-semibold text-emerald-200">会议纪要</div>
                <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-slate-300">{activeMeeting.summary}</p>
              </section>
            )}
            {activeMeeting.taskDraft && (
              <section>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-amber-200">任务清单草案</div>
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-slate-400">{taskImportDrafts.filter((task) => task.selected).length}/{taskImportDrafts.length}</span>
                </div>
                <p className="max-h-28 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-slate-300">{activeMeeting.taskDraft}</p>
                <button onClick={() => setShowTaskImportReview((value) => !value)} disabled={isRunning || taskImportDrafts.length === 0} className="mt-3 w-full rounded-2xl bg-indigo-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-indigo-300 disabled:opacity-50">{showTaskImportReview ? '收起导入确认' : '选择任务并导入'}</button>
                {showTaskImportReview && (
                  <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-slate-950/50 p-2">
                    <div className="flex gap-2">
                      <button onClick={() => toggleAllTaskImportDrafts(true)} disabled={isRunning} className="flex-1 rounded-xl bg-white/[0.06] px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 disabled:opacity-50">全选</button>
                      <button onClick={() => toggleAllTaskImportDrafts(false)} disabled={isRunning} className="flex-1 rounded-xl bg-white/[0.06] px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 disabled:opacity-50">全不选</button>
                    </div>
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {taskImportDrafts.map((task) => (
                        <div key={task.draftId} className="rounded-2xl border border-white/10 bg-white/[0.03] p-2">
                          <label className="mb-2 flex items-center gap-2 text-xs text-slate-300">
                            <input type="checkbox" checked={task.selected} onChange={(e) => updateTaskImportDraft(task.draftId, { selected: e.target.checked })} disabled={isRunning} />
                            导入这条任务
                          </label>
                          <input value={task.title} onChange={(e) => updateTaskImportDraft(task.draftId, { title: e.target.value })} disabled={isRunning} className="mb-2 w-full rounded-xl border border-white/10 bg-slate-950/70 px-2 py-1.5 text-xs text-white outline-none" placeholder="任务标题" />
                          <div className="mb-2 grid grid-cols-2 gap-2">
                            <input value={task.assignee ?? ''} onChange={(e) => updateTaskImportDraft(task.draftId, { assignee: e.target.value })} disabled={isRunning} className="rounded-xl border border-white/10 bg-slate-950/70 px-2 py-1.5 text-xs text-white outline-none" placeholder="负责人" />
                            <select value={task.priority} onChange={(e) => updateTaskImportDraft(task.draftId, { priority: e.target.value as MeetingTaskDraftItem['priority'] })} disabled={isRunning} className="rounded-xl border border-white/10 bg-slate-950/70 px-2 py-1.5 text-xs text-white outline-none">
                              <option value="high">high</option>
                              <option value="medium">medium</option>
                              <option value="low">low</option>
                            </select>
                          </div>
                          <textarea value={task.acceptance_criteria} onChange={(e) => updateTaskImportDraft(task.draftId, { acceptance_criteria: e.target.value })} disabled={isRunning} rows={2} className="mb-2 w-full resize-none rounded-xl border border-white/10 bg-slate-950/70 px-2 py-1.5 text-xs text-white outline-none" placeholder="验收标准" />
                          <textarea value={task.description} onChange={(e) => updateTaskImportDraft(task.draftId, { description: e.target.value })} disabled={isRunning} rows={3} className="w-full resize-none rounded-xl border border-white/10 bg-slate-950/70 px-2 py-1.5 text-xs text-white outline-none" placeholder="任务上下文 / 下一步动作" />
                        </div>
                      ))}
                    </div>
                    <button onClick={importTasksToBoard} disabled={isRunning || taskImportDrafts.every((task) => !task.selected)} className="w-full rounded-2xl bg-amber-300 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-200 disabled:opacity-50">导入已勾选任务</button>
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
          <button onClick={() => navigator.clipboard.writeText([transcript, activeMeeting.summary ? `\n\n## 会议纪要\n${activeMeeting.summary}` : '', activeMeeting.taskDraft ? `\n\n## 任务清单\n${activeMeeting.taskDraft}` : ''].join(''))} disabled={!transcript} className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10 disabled:opacity-50">复制会议记录</button>
          <button onClick={() => transcript && onSendToMainSession?.(buildMeetingHandoff(activeMeeting))} disabled={!transcript || isRunning} className="w-full rounded-2xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50">交给主控会话</button>
        </div>
      </aside>
    </div>
  )
}

export default MeetingRoomView
