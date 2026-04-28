# Findings

## Key Findings
- Multi-model compare UI is implemented in `src/renderer/src/components/MultiModelCompare.tsx`.
- It calls `onGatewaySend` once per selected agent/model and expects an immediate `{ ok, reply }`.
- Gateway sends can return `{ ok: true, runId, status: 'started', reply: '' }` before the final assistant reply arrives. `ChatTab.tsx` handles this by listening to `gateway:event`, but `MultiModelCompare.tsx` does not.
- This explains the user symptom: each comparison is marked done because the immediate send was ok, but response is empty because final run events are ignored.

## Technical Decisions
- Fix compare module either by waiting for Gateway run completion events or by adding a main-process request helper that waits for final reply. Frontend event waiting is less invasive and matches `ChatTab.tsx` behavior.
