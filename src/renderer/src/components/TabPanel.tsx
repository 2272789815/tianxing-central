import { useEffect, useState } from 'react'
import { useModelCatalog } from '../contexts/ModelCatalogContext'
import type { AgentProfile } from '../lib/agents'
import ChatTab from './ChatTab'

export interface Tab {
  id: string
  title: string
  model: string
  agentName?: string
  agentRole?: string
  sourceTaskTitle?: string
}

interface TabPanelProps {
  activeAgent?: AgentProfile | null
  taskSourceContext?: {
    assignee?: string
    taskTitle?: string
  } | null
  systemNotice?: string | null
  onSystemNoticeConsumed?: () => void
}

function TabPanel({ activeAgent, taskSourceContext, systemNotice, onSystemNoticeConsumed }: TabPanelProps): JSX.Element {
  const { catalog } = useModelCatalog()
  const defaultModel = catalog.primary || catalog.models[0]?.fullId || 'Test/gpt-5.5'
  const [tabs, setTabs] = useState<Tab[]>([
    {
      id: '1',
      title: '对话 1',
      model: defaultModel
    }
  ])
  const [activeTabId, setActiveTabId] = useState('1')

  useEffect(() => {
    if (!activeAgent) return
    setTabs([
      {
        id: activeAgent.sessionId,
        title: `${activeAgent.name} 会话`,
        model: activeAgent.model || defaultModel,
        agentName: activeAgent.name,
        agentRole: activeAgent.role,
        sourceTaskTitle: taskSourceContext?.taskTitle
      }
    ])
    setActiveTabId(activeAgent.sessionId)
  }, [activeAgent, taskSourceContext, defaultModel])

  const addTab = () => {
    const newId = String(Date.now())
    const activeTab = tabs.find((tab) => tab.id === activeTabId)
    const newTab: Tab = {
      id: newId,
      title: `对话 ${tabs.length + 1}`,
      model: activeTab?.model || defaultModel,
      agentName: activeTab?.agentName,
      agentRole: activeTab?.agentRole
    }
    setTabs([...tabs, newTab])
    setActiveTabId(newId)
  }

  const closeTab = (id: string) => {
    if (tabs.length === 1) return
    const newTabs = tabs.filter((t) => t.id !== id)
    setTabs(newTabs)
    if (activeTabId === id) {
      setActiveTabId(newTabs[newTabs.length - 1].id)
    }
  }

  const switchTabModel = (id: string, model: string) => {
    setTabs(tabs.map((t) => (t.id === id ? { ...t, model } : t)))
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 overflow-x-auto border-b border-white/10 bg-slate-950/40 px-3 py-2 backdrop-blur">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={`flex min-w-[160px] cursor-pointer items-center gap-2 rounded-xl px-3 py-2 transition ${
              activeTabId === tab.id ? 'bg-cyan-400/15 text-cyan-100 ring-1 ring-cyan-300/20' : 'text-slate-400 hover:bg-white/10 hover:text-slate-100'
            }`}
            onClick={() => setActiveTabId(tab.id)}
          >
            <span className="text-sm truncate flex-1">{tab.title}</span>
            <button
              onClick={(e) => {
                e.stopPropagation()
                closeTab(tab.id)
              }}
              className="ml-1 text-slate-500 hover:text-rose-300"
            >
              ×
            </button>
          </div>
        ))}
        <button onClick={addTab} className="rounded-xl px-3 py-2 text-sm text-slate-400 transition hover:bg-white/10 hover:text-white">
          ＋ 新建
        </button>
      </div>

      <div className="flex-1 overflow-hidden">
        {tabs.map((tab) => (
          <div key={tab.id} className={`h-full ${activeTabId === tab.id ? 'block' : 'hidden'}`}>
            <ChatTab
              tab={tab}
              onModelChange={(model) => switchTabModel(tab.id, model)}
              systemNotice={activeTabId === tab.id ? systemNotice : null}
              onSystemNoticeConsumed={activeTabId === tab.id ? onSystemNoticeConsumed : undefined}
            />
          </div>
        ))}
      </div>
    </div>
  )
}

export default TabPanel
