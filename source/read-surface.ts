/**
 * 从助手消息上读出一块 A2UI surface。
 * 目录校验在渲染时由 MessageProcessor 做；这里只确认字段齐全。
 */
import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';

export interface ChatA2uiSurface {
  surfaceId: string;
  messages: AgentToRendererMessage[];
  fallback: string;
}

/** 一条回复里按出现顺序排列的文字和界面。 */
export interface ChatReplyPart {
  kind: 'markdown' | 'a2ui';
  text: string;
  a2ui?: ChatA2uiSurface;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function readChatA2ui(value: unknown): ChatA2uiSurface | undefined {
  if (!isRecord(value)) return undefined;
  const surfaceId = value.surfaceId;
  const fallback = value.fallback;
  const rawMessages = value.messages;
  if (typeof surfaceId !== 'string' || !surfaceId.trim()) return undefined;
  if (typeof fallback !== 'string') return undefined;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) return undefined;
  const messages: AgentToRendererMessage[] = [];
  for (const item of rawMessages) {
    if (!isRecord(item)) return undefined;
    messages.push(item as AgentToRendererMessage);
  }
  return { surfaceId, fallback, messages };
}

export function readChatA2uiParts(value: unknown): ChatReplyPart[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const parts: ChatReplyPart[] = [];
  for (const item of value) {
    if (!isRecord(item)) return undefined;
    if (item.kind === 'markdown' && typeof item.text === 'string' && item.text.trim()) {
      parts.push({ kind: 'markdown', text: item.text });
      continue;
    }
    if (item.kind === 'a2ui') {
      const surface = readChatA2ui(item.a2ui);
      if (!surface) return undefined;
      parts.push({ kind: 'a2ui', text: surface.fallback, a2ui: surface });
      continue;
    }
    return undefined;
  }
  return parts.some((part) => part.kind === 'a2ui') ? parts : undefined;
}
