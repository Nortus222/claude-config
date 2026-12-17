import type { ResolvedFile } from '@nortuscc/profile-engine';
import { isMcpRoutingFileId, validMcpRouting, type MachineState, type McpRoutingReceipt } from '../state.ts';

export const routingFile = (file: ResolvedFile): boolean => isMcpRoutingFileId(file.id)
  && file.mode === 'copy' && file.home === file.target && !file.preserveProjects
  && (file.id === 'claude:CLAUDE.md'
    ? file.home === 'claude' && file.dest === 'CLAUDE.md' && file.src === 'claude/CLAUDE.md'
    : file.home === 'codex' && file.dest === 'AGENTS.md' && file.src === 'codex/AGENTS.md');

export type RoutingSplit = {
  readonly body: string | undefined;
  readonly status: 'absent' | 'owned' | 'conflict';
  readonly receipt?: McpRoutingReceipt;
  readonly note?: string;
};
const marked = (text: string | undefined) => text?.includes('nortuscc:mcp-routing:') ?? false;

// Only the exact recorded span establishes ownership. A marker alone never does.
export const splitMcpRouting = (text: string | undefined, fileId: string, ownership: unknown): RoutingSplit => {
  if (!isMcpRoutingFileId(fileId)) return { body: text, status: 'absent' };
  if (ownership !== undefined && !validMcpRouting(ownership)) {
    return { body: text, status: 'conflict', note: 'MCP routing ownership metadata is invalid; repair it before changing instructions' };
  }
  const receipt = ownership?.files[fileId];
  const at = receipt && text !== undefined ? text.indexOf(receipt.bytes) : -1;
  if (at !== -1 && receipt && text !== undefined) {
    const body = text.slice(0, at) + text.slice(at + receipt.bytes.length);
    if (!marked(body)) return { body, status: 'owned', receipt };
  } else if (!marked(text)) return { body: text, status: 'absent', ...(receipt ? { receipt } : {}) };
  return { body: text, status: 'conflict', ...(receipt ? { receipt } : {}), note: 'MCP routing block is edited, duplicated, or foreign; repair it before changing instructions' };
};

export const releasedRouting = (state: MachineState, fileId: string): MachineState => {
  if (!isMcpRoutingFileId(fileId) || !validMcpRouting(state.mcpRouting)) return state;
  const receipt = state.mcpRouting.files[fileId];
  if (!receipt) return state;
  return { ...state, mcpRouting: { ...state.mcpRouting, files: { ...state.mcpRouting.files, [fileId]: { ...receipt, state: 'released' } } } };
};
