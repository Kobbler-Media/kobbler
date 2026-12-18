// Chat Identities · Chat memory — Tier 3 profile facts and session summaries. Every one of these · Chat · Chat turn logs (admin viewer for the chatbot loop)
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type { ChatFactKind, ChatForgetResult, ChatIdentitiesResponse, ChatMemoryResponse, ChatMemoryUser, ChatProfileFact } from './types.js';

export async function getChatIdentities(): Promise<ChatIdentitiesResponse> {
  return request('/api/v1/admin/chat/identities');
}

export async function createChatIdentity(data: {
  transport: string;
  user_id: string;
  address?: string;
  external_id?: string;
  max_role?: string;
  enabled?: boolean;
}): Promise<string> {
  return request('/api/v1/admin/chat/identities', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function updateChatIdentity(
  identityId: string,
  data: {
    address?: string | null;
    external_id?: string | null;
    user_id?: string;
    max_role?: string;
    enabled?: boolean;
  }
): Promise<void> {
  return request(`/api/v1/admin/chat/identities/${identityId}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function deleteChatIdentity(identityId: string): Promise<void> {
  return request(`/api/v1/admin/chat/identities/${identityId}`, {
    method: 'DELETE'
  });
}

export async function approveChatPairing(
  pairingId: string,
  data: { identity_id?: string; user_id?: string; max_role?: string }
): Promise<void> {
  return request(`/api/v1/admin/chat/pairings/${pairingId}/approve`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function rejectChatPairing(pairingId: string): Promise<void> {
  return request(`/api/v1/admin/chat/pairings/${pairingId}`, {
    method: 'DELETE'
  });
}

// Chat memory — Tier 3 profile facts and session summaries. Every one of these
// is scoped to the caller server-side; there is no "read someone else's" call.

export async function getChatMemory(): Promise<ChatMemoryResponse> {
  return request('/api/v1/admin/chat/memory');
}

export async function listChatMemoryUsers(): Promise<ChatMemoryUser[]> {
  return request('/api/v1/admin/chat/memory/users');
}

export async function createChatFact(data: {
  kind: ChatFactKind;
  value: string;
}): Promise<ChatProfileFact> {
  return request('/api/v1/admin/chat/memory/facts', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function updateChatFact(
  factId: string,
  data: { kind: ChatFactKind; value: string }
): Promise<ChatProfileFact> {
  return request(`/api/v1/admin/chat/memory/facts/${factId}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function deleteChatFact(factId: string): Promise<void> {
  return request(`/api/v1/admin/chat/memory/facts/${factId}`, {
    method: 'DELETE'
  });
}

export async function forgetChatMemory(): Promise<ChatForgetResult> {
  return request('/api/v1/admin/chat/memory', { method: 'DELETE' });
}

// Users

export interface ChatStatus {
  enabled: boolean;
  configured: boolean;
  provider: string | null;
  model: string | null;
}

export async function getChatStatus(): Promise<ChatStatus> {
  return request('/api/v1/admin/chat/status');
}

// Wanted + Kobload

export interface ChatTurnLogContent {
  user_message: string | null;
  assistant_text: string | null;
  extract_output: unknown | null;
  resolve_query: string | null;
  resolved_ref: string | null;
  resolve_candidates: unknown | null;
  action_args: unknown | null;
  action_result: unknown | null;
  tool_calls: ChatToolCall[];
}

export interface ChatToolCall {
  name: string;
  arguments: unknown | null;
  result: unknown | null;
  error: string | null;
  duration_ms: number;
}

export interface ChatTurnLogEntry {
  id: string;
  session_id: string | null;
  user_id: string | null;
  transport: string;
  succeeded: boolean;
  failed_stage: 'extract' | 'resolve' | 'action' | null;
  turn_error: string | null;
  extract_ms: number | null;
  extract_error: string | null;
  /** Slot names to JSON type, or null where the slot came back empty. Never values. */
  extract_shape: Record<string, string | null> | null;
  resolve_ms: number | null;
  resolve_candidate_count: number | null;
  resolve_error: string | null;
  action_ms: number | null;
  action_name: string | null;
  action_error: string | null;
  llm_provider: string | null;
  llm_model: string | null;
  llm_ms: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  rounds: number;
  tool_call_count: number;
  tool_names: string[];
  total_ms: number | null;
  created_at: string;
  /** Present only for the turn's own user. Admins who did not have the conversation see metadata only. */
  content?: ChatTurnLogContent;
}

export interface ChatLogsResponse {
  logs: ChatTurnLogEntry[];
  total: number;
}

export interface ChatLogsQuery {
  limit?: number;
  offset?: number;
  transport?: string;
  status?: 'ok' | 'failed';
  stage?: 'extract' | 'resolve' | 'action';
  user_id?: string;
  session_id?: string;
  since?: string;
  until?: string;
  q?: string;
}

export async function getChatLogs(query: ChatLogsQuery = {}): Promise<ChatLogsResponse> {
  return request(
    `/api/v1/admin/chat/logs${buildQueryString({
      limit: query.limit,
      offset: query.offset,
      transport: query.transport,
      status: query.status,
      stage: query.stage,
      user_id: query.user_id,
      session_id: query.session_id,
      since: query.since,
      until: query.until,
      q: query.q
    })}`
  );
}

// Full-cast audiobooks
