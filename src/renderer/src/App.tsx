import { useState, useEffect } from 'react'
import Sidebar from './components/Sidebar'
import FileDropZone, { type DroppedFile } from './components/FileDropZone'
import TabPanel from './components/TabPanel'
import ModelSwitcher from './components/ModelSwitcher'
import QuickCommandBar from './components/QuickCommandBar'
import TaskBoard from './components/TaskBoard'
import AgentWorkspace from './components/AgentWorkspace'
import GatewayStatusBadge from './components/GatewayStatusBadge'
import MemoryBrowser from './components/MemoryBrowser'
import SettingsView from './components/SettingsView'
import HistoryExporter from './components/HistoryExporter'
import DiagnosticsView from './components/DiagnosticsView'
import TestChecklistView from './components/TestChecklistView'
import MultiModelCompare from './components/MultiModelCompare'
import MeetingRoomView from './components/MeetingRoomView'
import ModelHealthView from './components/ModelHealthView'
import { connectGateway, sendGatewayMessage } from './lib/gateway'
import { appendCollaborationEvent, type CollaborationEvent } from './lib/collaboration'
import { DEFAULT_AGENTS, listRuntimeAgents, type AgentProfile } from './lib/agents'
import { ModelCatalogProvider } from './contexts/ModelCatalogContext'
import { ToastProvider } from './contexts/ToastContext'

type View = 'workspace' | 'meeting' | 'models' | 'chat' | 'tasks' | 'memory' | 'history' | 'diagnostics' | 'checklist' | 'settings'

interface TaskSourceContext {
  assignee?: string
  taskTitle?: string
}

function App(): JSX.Element {
  const [currentView, setCurrentView] = useState<View>('workspace')
  const [gatewayStatus, setGatewayStatus] = useState<'connected' | 'disconnected'>('disconnected')
  const [showQuickCommand, setShowQuickCommand] = useState(false)
  const [activeAgent, setActiveAgent] = useState<AgentProfile | null>(null)
  const [taskSourceContext, setTaskSourceContext] = useState<TaskSourceContext | null>(null)
  const [resolvedTaskTitles, setResolvedTaskTitles] = useState<string[]>([])
  const [systemNotice, setSystemNotice] = useState<string | null>(null)
  const [showMultiModelCompare, setShowMultiModelCompare] = useState(false)
  const [mainChatNonce, setMainChatNonce] = useState(0)
  const [meetingMounted, setMeetingMounted] = useState(false)
  const [agents, setAgents] = useState<AgentProfile[]>(DEFAULT_AGENTS)

  useEffect(() => {
    const updateFromResult = (result: { reachable?: boolean }) => {
      setGatewayStatus(result.reachable ? 'connected' : 'disconnected')
    }
    const handleStatusEvent = (data: unknown) => {
      const payload = (data as { payload?: { reachable?: boolean }; reachable?: boolean }).payload ?? data as { reachable?: boolean }
      updateFromResult(payload)
    }
    const handleErrorEvent = () => setGatewayStatus('disconnected')
    connectGateway()
      .then(updateFromResult)
      .catch(() => {
        setGatewayStatus('disconnected')
      })
    window.electronAPI?.gateway?.onEvent?.('gateway.status', handleStatusEvent)
    window.electronAPI?.gateway?.onEvent?.('gateway.closed', handleStatusEvent)
    window.electronAPI?.gateway?.onEvent?.('gateway.error', handleErrorEvent)
    return () => {
      window.electronAPI?.gateway?.offEvent?.('gateway.status', handleStatusEvent)
      window.electronAPI?.gateway?.offEvent?.('gateway.closed', handleStatusEvent)
      window.electronAPI?.gateway?.offEvent?.('gateway.error', handleErrorEvent)
    }
  }, [])

  useEffect(() => {
    listRuntimeAgents().then(setAgents).catch(() => setAgents(DEFAULT_AGENTS))
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'O') {
        setShowQuickCommand(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleEnterAgentSession = (agent: AgentProfile) => {
    setTaskSourceContext(null)
    setActiveAgent(agent)
    setCurrentView('chat')
  }

  const handleOpenTaskAgentSession = (assignee?: string, taskTitle?: string) => {
    if (!assignee) return
    const matchedAgent = agents.find((agent) => agent.name === assignee)
    if (!matchedAgent) return
    setTaskSourceContext({ assignee, taskTitle })
    appendCollaborationEvent({
      type: 'session-open',
      title: `打开会话：${matchedAgent.name}`,
      detail: taskTitle ? `由任务「${taskTitle}」跳转进入会话。` : `进入 ${matchedAgent.name} 会话。`
    })
    handleEnterAgentSession(matchedAgent)
  }

  const handleMarkResolvedApp = (title: string) => {
    setResolvedTaskTitles((prev) => [...new Set([...prev, title])])
  }

  const handleSummarizeToSessionApp = (event: CollaborationEvent) => {
    const transcript = event.transcript?.map((turn) => `【${turn.agentName}】\n${turn.response}`).join('\n\n')
    setSystemNotice(`📋 会议室会诊汇总：「${event.title}」\n\n议题：${event.detail}\n\n${event.summary || transcript || '暂无可汇总内容。'}`)
    setCurrentView('chat')
  }

  const handleMeetingSummaryToSessionApp = (summary: string) => {
    const handoffText = `🏛️ 多智能体会议室记录\n\n${summary}`
    setActiveAgent(null)
    setTaskSourceContext(null)
    setMainChatNonce((prev) => prev + 1)
    setSystemNotice(handoffText)
    setCurrentView('chat')
    void sendGatewayMessage({
      text: `请保存以下会议室结果作为当前主控会话上下文。用户接下来如果询问会议结果、下一步、任务安排，请基于这份内容回答。暂时只需简短确认已接收，不要重新长篇总结。\n\n${handoffText}`,
      sessionId: '1'
    })
  }

  useEffect(() => {
    if (currentView === 'meeting') setMeetingMounted(true)
  }, [currentView])

  return (
    <ModelCatalogProvider>
      <ToastProvider>
      <div className="flex h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,#1e3a8a_0,#020617_38%,#020617_100%)] text-slate-100">
      <Sidebar currentView={currentView} onViewChange={setCurrentView} gatewayStatus={gatewayStatus} />

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-16 border-b border-white/10 bg-slate-950/55 backdrop-blur-xl flex items-center px-5 justify-between shadow-[0_12px_40px_rgba(0,0,0,0.25)]">
          <div className="flex items-center gap-3">
            {currentView === 'chat' && (
              <button
                onClick={() => setCurrentView('workspace')}
                className="rounded-full border border-white/10 bg-white/8 px-3 py-1.5 text-sm text-slate-200 transition hover:bg-white/15"
              >
                ← 返回工作台
              </button>
            )}
            <span className="text-sm text-slate-400">
              天行中枢系统{activeAgent ? ` / 当前会话：${activeAgent.name}` : ''}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <GatewayStatusBadge />
            <button
              onClick={() => setShowMultiModelCompare(true)}
              className="rounded-full bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 ring-1 ring-cyan-400/30 transition hover:bg-cyan-500/25"
              title="多模型对比"
            >
              ⚖️ 对比
            </button>
            <ModelSwitcher />
          </div>
        </div>

        <div className="flex-1 overflow-hidden">
          {currentView === 'workspace' && (
            <AgentWorkspace
              agents={agents}
              onEnterSession={handleEnterAgentSession}
              onMarkResolved={handleMarkResolvedApp}
              onSummarizeToSession={handleSummarizeToSessionApp}
            />
          )}
          {meetingMounted && (
            <div className={`h-full ${currentView === 'meeting' ? 'block' : 'hidden'}`}>
              <MeetingRoomView
                agents={agents}
                onSendToMainSession={handleMeetingSummaryToSessionApp}
              />
            </div>
          )}
          {currentView === 'chat' && (
            <FileDropZone
              onFilesDropped={(files: DroppedFile[]) => {
                window.dispatchEvent(new CustomEvent('files-dropped', { detail: files }))
              }}
            >
              <TabPanel
                key={mainChatNonce}
                activeAgent={activeAgent}
                taskSourceContext={taskSourceContext}
                systemNotice={systemNotice}
                onSystemNoticeConsumed={() => setSystemNotice(null)}
              />
            </FileDropZone>
          )}
          {currentView === 'tasks' && (
            <TaskBoard
              onOpenAgentSession={handleOpenTaskAgentSession}
              resolvedTaskTitles={resolvedTaskTitles}
            />
          )}
          {currentView === 'models' && <ModelHealthView />}
          {currentView === 'memory' && <MemoryBrowser activeAgent={activeAgent} />}
          {currentView === 'history' && <HistoryExporter agents={agents} />}
          {currentView === 'diagnostics' && <DiagnosticsView />}
          {currentView === 'checklist' && <TestChecklistView />}
          {currentView === 'settings' && <SettingsView activeAgent={activeAgent?.name} agents={agents} onAgentsChanged={setAgents} />}
        </div>
      </div>

      {showQuickCommand && <QuickCommandBar onClose={() => setShowQuickCommand(false)} />}
      {showMultiModelCompare && (
        <MultiModelCompare
          onClose={() => setShowMultiModelCompare(false)}
          agents={agents}
          onGatewaySend={sendGatewayMessage}
        />
      )}
      </div>
      </ToastProvider>
    </ModelCatalogProvider>
  )
}

export default App
