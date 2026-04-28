
## 2026-04-27 21:20
- User requested replacing cramped right sidebar with drawer/fullscreen detail mode.
- Implemented overlay large drawer in `TaskBoard.tsx`:
  - Removed always-visible right detail sidebar from normal layout.
  - Board now keeps full horizontal space until a task is selected.
  - Selecting a task opens a fixed overlay with dark backdrop and a large right-side panel: `w-[min(1120px,calc(100vw-2rem))]`.
  - Overlay closes by clicking backdrop or the close button.
  - Kept tab layout inside drawer: 基础信息 / 执行闭环 / 上下文 / 日志产物.
  - Rewrote drawer Chinese text directly to fix mojibake/question-mark labels seen in previous read output.
  - Larger textareas and two-column content layout inside drawer for breathing room.
- Added temporary script `scripts/rewrite-task-drawer.py` to perform the large JSX replacement.
- Validation passed:
  - `npm run build`
  - `npm run smoke`
  - `npm run lint`
