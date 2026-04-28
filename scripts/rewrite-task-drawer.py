from pathlib import Path

p = Path('src/renderer/src/components/TaskBoard.tsx')
s = p.read_text(encoding='utf-8')
start = s.index('      <aside className=')
end = s.index('      </aside>', start) + len('      </aside>')
new = '''      {selectedTask && (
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
      )}'''
s = s[:start] + new + s[end:]
p.write_text(s, encoding='utf-8')
