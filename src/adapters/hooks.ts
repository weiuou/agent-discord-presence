import {emit, request} from '../client.js';
import type {Agent, PresenceEvent, State} from '../protocol.js';
import {boundedResponse} from '../completion.js';
import {dimagentActivity} from '../dimagent-live.js';
import {hookEvents as managedHooks, validateEvents} from '../integration-events.js';
// DimAgent hooks are installed manually, outside the managed setup wizard.
export const hookEvents = {
  ...managedHooks,
  // Checked against the command-hook contract shipped in DimAgent 0.5.21.
  dimagent: ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'PreCompact', 'PostCompact', 'SubagentStart', 'SubagentStop', 'Stop'],
} as const;
export type HookAgent = keyof typeof hookEvents;
export function hookEvent(agent: HookAgent, payload: Record<string, unknown>, now = Date.now()): PresenceEvent | undefined {
  if (typeof payload.session_id !== 'string' || !payload.session_id) return;
  const name = payload.hook_event_name;
  if (agent === 'dimagent' && !hookEvents.dimagent.includes(name as typeof hookEvents.dimagent[number])) return;
  // DimAgent sends child lifecycle events with the parent's session_id.
  if (agent === 'dimagent' && (name === 'SubagentStart' || name === 'SubagentStop')) {
    if (typeof payload.agent_id !== 'string' || !payload.agent_id || payload.agent_id === payload.session_id) return;
    return {version: 1, agent, sessionId: payload.agent_id, state: name === 'SubagentStop' ? 'closed' : 'working', updatedAt: now};
  }
  let state: State | undefined;
  if (name === 'SessionStart') {
    // Compaction is a continuation; it must not reset a busy session to idle.
    state = payload.source === 'compact' ? 'working' : 'idle';
  }
  if (['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure'].includes(name as string)) state = 'working';
  if (agent === 'dimagent' && (name === 'PreCompact' || name === 'PostCompact')) state = 'working';
  if (name === 'PermissionRequest') state = 'waiting';
  if (name === 'Notification' && ['permission_prompt', 'idle_prompt', 'elicitation_dialog'].includes(payload.notification_type as string)) state = 'waiting';
  if (name === 'Stop' || name === 'Interrupt') state = 'idle';
  if (name === 'StopFailure') state = 'error';
  if (name === 'SessionEnd') state = 'closed';
  if (!state) return;
  return {version: 1, agent: agent as Agent, sessionId: payload.session_id, state, updatedAt: now,
    ...(agent !== 'dimagent' && ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification'].includes(name as string) ? {continuation: true} : {}),
    ...(agent !== 'dimagent' && name === 'PreToolUse' && typeof payload.tool_name === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(payload.tool_name) ? {tool: payload.tool_name} : {}),
    ...(typeof payload.model === 'string' ? {model: payload.model} : {}),
    // DimAgent sends a separate run-id hint; the daemon reads a bounded export.
    ...(name === 'Stop' && agent !== 'dimagent' ? {response: boundedResponse(payload.last_assistant_message)} : {})};
}
export async function runHook(agent: HookAgent): Promise<void> {
  if (process.env.ADP_SUMMARY_WORKER === '1') return;
  // Stamp before reading stdin; transport arrival order need not match hook order.
  const now = Date.now();
  const timer = setTimeout(() => process.stdin.destroy(), 750); timer.unref();
  try {
    let data = '';
    for await (const chunk of process.stdin) {
      data += chunk.toString();
      if (Buffer.byteLength(data) > 1024 * 1024) return;
    }
    const payload = JSON.parse(data);
    const event = hookEvent(agent, payload, now);
    if (event && agent === 'dimagent') {
      const runId = payload.hook_event_name === 'Stop' ? payload.run_id : undefined;
      await request({type: 'event', event, dimagentActivity: dimagentActivity(payload),
        ...(typeof runId === 'string' && runId.length <= 256 ? {dimagentRunId: runId} : {})});
    } else if (event) await emit(event);
  } catch { /* Hooks are advisory and must emit no model context. */ }
  finally { clearTimeout(timer); process.stdin.destroy(); }
}
export function hookConfig(agent: HookAgent, command = 'agent-discord-presence', events: readonly string[] = hookEvents[agent]): {hooks: Record<string, {hooks: {type: string; command: string; timeout: number; statusMessage?: string}[]}[]>} {
  const selected = agent === 'dimagent' ? hookEvents.dimagent : validateEvents(agent, [...events]);
  return {hooks: Object.fromEntries(selected.map(name => [name, [{hooks: [{
    type: 'command', command: `${command} hook ${agent}`, timeout: 2,
    ...(agent === 'codex' ? {statusMessage: 'Agent Discord Presence'} : {}),
  }]}]]))};
}
