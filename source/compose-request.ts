/**
 * 目录由对话服务下发。客户端只剥掉旧附录，避免历史气泡和标题露出这段。
 */
const COMPOSE_BLOCK = /\n*\[a2ui-compose\][\s\S]*?\[\/a2ui-compose\]\s*/g;

export function stripA2uiComposeRequest(text: string): string {
  return text.replace(COMPOSE_BLOCK, '').trim();
}
