const fs = require('fs')
const path = require('path')
const assert = require('assert')

const root = path.resolve(__dirname, '..')
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8')

function mustInclude(file, needle, message = `${file} should include ${needle}`) {
  const content = read(...file.split('/'))
  assert(content.includes(needle), message)
}

function mustNotInclude(file, needle, message = `${file} should not include ${needle}`) {
  const content = read(...file.split('/'))
  assert(!content.includes(needle), message)
}

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, acc)
    else if (/\.tsx?$/.test(entry.name)) acc.push(full)
  }
  return acc
}

const checks = [
  () => mustInclude('postcss.config.js', 'tailwindcss', 'Tailwind PostCSS config must exist'),
  () => mustInclude('src/main/index.ts', "ipcMain.handle('fs:listMemory'", 'memory file IPC must be registered'),
  () => mustInclude('src/main/index.ts', "ipcMain.handle('settings:save'", 'settings save IPC must be registered'),
  () => mustInclude('src/main/index.ts', "ipcMain.handle('agents:list'", 'agents list IPC must be registered'),
  () => mustInclude('src/main/index.ts', "sessionList: 'office-cache'", 'Session list capability must be office-cache'),
  () => mustInclude('src/main/index.ts', "modelOverride: 'gateway-supported'", 'Model override capability must use Gateway sessions.patch'),
  () => mustInclude('src/main/index.ts', "gatewayRequest('sessions.patch'", 'selected model must be applied through sessions.patch before chat.send'),
  () => mustNotInclude('src/main/index.ts', "model: payload.model", 'chat.send must NOT pass model directly (Gateway rejects it)'),
  () => mustInclude('src/main/index.ts', 'path escapes workspace', 'workspace path guard must exist'),
  () => mustInclude('src/preload/index.ts', 'listMemory', 'preload must expose memory file API'),
  () => mustInclude('src/preload/index.ts', 'diagnostics:', 'preload must expose diagnostics API'),
  () => mustInclude('src/preload/index.ts', 'agents:', 'preload must expose agents API'),
  () => mustInclude('src/renderer/src/components/DiagnosticsView.tsx', '系统诊断', 'Diagnostics page must exist'),
  () => mustInclude('src/renderer/src/App.tsx', "currentView === 'diagnostics'", 'App must render diagnostics page'),
  () => mustInclude('src/renderer/src/components/Sidebar.tsx', '系统诊断', 'Sidebar must expose diagnostics navigation'),
  () => mustInclude('src/renderer/src/components/TestChecklistView.tsx', '手测清单', 'Manual QA checklist page must exist'),
  () => mustInclude('src/renderer/src/App.tsx', "currentView === 'checklist'", 'App must render checklist page'),
  () => mustInclude('src/renderer/src/components/Sidebar.tsx', '手测清单', 'Sidebar must expose checklist navigation'),
  () => mustInclude('src/renderer/src/components/DiagnosticsView.tsx', '能力边界', 'Diagnostics page must expose capability boundaries'),
  () => mustInclude('src/renderer/src/env.d.ts', 'listMemory', 'renderer types must include fs API'),
  () => mustInclude('FINAL_TEST_CHECKLIST.md', '最终测试清单', 'Final test checklist must exist'),
  () => mustInclude('FINAL_TEST_CHECKLIST.md', '已知边界确认', 'Final test checklist must include known boundaries'),
  () => mustInclude('src/renderer/src/env.d.ts', 'toolPolicy', 'Diagnostics type must include tool policy boundary'),
  () => mustInclude('src/renderer/src/contexts/ToastContext.tsx', 'ToastProvider', 'Toast provider must exist'),
  () => mustInclude('src/renderer/src/App.tsx', '<ToastProvider>', 'App must mount ToastProvider'),
  () => mustInclude('src/renderer/src/components/AgentManager.tsx', 'Agent 注册表已保存', 'Agent manager must notify save success'),
  () => mustInclude('src/renderer/src/components/MemoryBrowser.tsx', '记忆文件已保存', 'Memory browser must notify save success'),
  () => mustInclude('src/renderer/src/components/HistoryExporter.tsx', 'listRuntimeSessions', 'History exporter must use runtime sessions'),
  () => mustInclude('src/renderer/src/components/ChatTab.tsx', 'upsertRuntimeSession', 'ChatTab must persist session snapshots'),
  () => mustInclude('src/renderer/src/App.tsx', "currentView === 'history'", 'App must render history page'),
  () => mustInclude('src/renderer/src/components/Sidebar.tsx', '历史导出', 'Sidebar must expose history navigation'),
  () => mustInclude('src/renderer/src/index.css', '::-webkit-scrollbar-thumb', 'Global scrollbar styling must exist'),
  () => mustInclude('src/renderer/src/components/Sidebar.tsx', '◈', 'Sidebar brand icon should use command-core glyph'),
  () => mustNotInclude('src/renderer/src/components/Sidebar.tsx', '🦷', 'Sidebar brand icon should not regress to tooth icon'),
  () => mustInclude('src/renderer/src/index.css', 'scrollbar-color', 'Firefox scrollbar styling must exist'),
  () => mustNotInclude('src/renderer/src/components/ChatTab.tsx', 'bg-gray-700', 'Chat bubble should not regress to old gray style')
]

for (const check of checks) check()

const tsxFiles = walk(path.join(root, 'src', 'renderer', 'src'))
const oldStyleHits = []
for (const file of tsxFiles) {
  const rel = path.relative(root, file)
  const content = fs.readFileSync(file, 'utf8')
  for (const token of ['bg-gray-', 'text-gray-', 'border-gray-', 'bg-blue-', 'text-blue-', 'border-blue-']) {
    if (content.includes(token)) oldStyleHits.push(`${rel}: ${token}`)
  }
}
assert.deepStrictEqual(oldStyleHits, [], `old demo style residue found:\n${oldStyleHits.join('\n')}`)

console.log(`smoke ok: ${checks.length} structural checks + ${tsxFiles.length} renderer TSX files scanned`)
