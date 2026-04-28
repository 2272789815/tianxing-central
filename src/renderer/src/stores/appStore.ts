import { create } from 'zustand'

export interface AppState {
  gatewayStatus: 'connected' | 'disconnected'
  activeModel: string
  tabs: Array<{ id: string; title: string; model: string }>
  activeTabId: string
  setGatewayStatus: (status: 'connected' | 'disconnected') => void
  setActiveModel: (model: string) => void
  addTab: () => void
  removeTab: (id: string) => void
  setActiveTab: (id: string) => void
  switchTabModel: (tabId: string, model: string) => void
}

export const useAppStore = create<AppState>((set) => ({
  gatewayStatus: 'disconnected',
  activeModel: 'minimax/MiniMax-M2.7',
  tabs: [{ id: '1', title: '对话 1', model: 'minimax/MiniMax-M2.7' }],
  activeTabId: '1',

  setGatewayStatus: (status) => set({ gatewayStatus: status }),

  setActiveModel: (model) => set({ activeModel: model }),

  addTab: () =>
    set((state) => {
      const newId = String(Date.now())
      const newTab = {
        id: newId,
        title: `对话 ${state.tabs.length + 1}`,
        model: state.activeModel
      }
      return { tabs: [...state.tabs, newTab], activeTabId: newId }
    }),

  removeTab: (id) =>
    set((state) => {
      if (state.tabs.length === 1) return state
      const newTabs = state.tabs.filter((t) => t.id !== id)
      const newActiveId =
        state.activeTabId === id ? newTabs[newTabs.length - 1].id : state.activeTabId
      return { tabs: newTabs, activeTabId: newActiveId }
    }),

  setActiveTab: (id) => set({ activeTabId: id }),

  switchTabModel: (tabId, model) =>
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, model } : t))
    }))
}))