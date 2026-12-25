/**
 * 把模型交来的组件组合收成 A2UI 消息。
 * 模型只从对话目录里挑组件、决定怎么嵌套；这里不补默认仪表盘。
 */
import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';

import { CHAT_A2UI_CATALOG_ID } from './catalog';
import type { ChatA2uiSurface, ChatReplyPart } from './read-surface';

const COMPONENTS = new Set([
  'Column',
  'Row',
  'Grid',
  'Card',
  'List',
  'Tabs',
  'Divider',
  'Heading',
  'Text',
  'Stat',
  'Badge',
  'Progress',
  'Chart',
  'DataTable',
  'Callout',
  'Caption',
  'Section',
  'Accordion',
  'Quote',
  'CodeBlock',
  'Alert',
  'StatGroup',
  'KeyValueList',
  'TagList',
  'Timeline',
  'ComparisonTable',
  'RadialProgress',
  'Rating',
  'Sparkline',
  'Gauge',
  'PieChart',
  'LineChart',
  'AreaChart',
  'Image',
  'ImageGrid',
  'AllocationBar',
  'Scale',
  'Button',
  'Choice',
]);
const IMAGE_SIZES = new Set(['default', 'small', 'avatar']);
const MAX_IMAGE_GRID = 12;
const LAYOUT_ROOTS = new Set(['Column', 'Row', 'Grid', 'Card', 'List', 'Tabs', 'Section']);
const TONES = new Set(['positive', 'negative', 'accent', 'neutral']);
const ALIGNMENTS = new Set(['start', 'center', 'end', 'stretch']);
const DISTRIBUTIONS = new Set(['start', 'center', 'end', 'spaceBetween']);
const MAX_NODES = 48;
const MAX_DEPTH = 6;
const MAX_TEXT = 800;

interface CompiledTree {
  components: Record<string, unknown>[];
  data: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_TEXT) return undefined;
  return trimmed;
}

function gap(value: unknown): 1 | 2 | 3 | 4 {
  if (value === 1 || value === 2 || value === 3 || value === 4) return value;
  return 4;
}

function columnsOf(value: unknown): 1 | 2 | 3 | 4 | undefined {
  const parsed = typeof value === 'string' ? Number(value) : value;
  if (parsed === 1 || parsed === 2 || parsed === 3 || parsed === 4) return parsed;
  return undefined;
}

function path(pointer: string): { '@path': string } {
  return { '@path': pointer };
}

function componentName(node: Record<string, unknown>): string | undefined {
  if (typeof node.component === 'string' && COMPONENTS.has(node.component)) return node.component;
  if (typeof node.type === 'string' && COMPONENTS.has(node.type)) return node.type;
  if (Array.isArray(node.categories) && Array.isArray(node.series)) return 'Chart';
  if (Array.isArray(node.columns) && node.columns.length > 0 && Array.isArray(node.rows)) return 'DataTable';
  return undefined;
}

export function extractA2uiFence(source: string): { json: string; prose: string } | undefined {
  const parts = splitChatReply(source);
  const surface = parts.find((part) => part.kind === 'a2ui');
  if (!surface?.a2ui) return undefined;
  const prose = parts
    .filter((part) => part.kind === 'markdown')
    .map((part) => part.text)
    .join('\n\n')
    .trim();
  const json = source.match(/```[^\n]*\n([\s\S]*?)```/)?.[1]?.trim() ?? source.trim();
  return { json, prose };
}

function repairCompositionJson(source: string): string {
  return source.trim().replace(/,\s*([}\]])/g, '$1');
}

function parseCompositionJson(source: string): Record<string, unknown> | undefined {
  const trimmed = source.trim();
  if (!trimmed.startsWith('{')) return undefined;
  for (const candidate of [trimmed, repairCompositionJson(trimmed)]) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isRecord(parsed) && (Array.isArray(parsed.nodes) || componentName(parsed) !== undefined)) return parsed;
    } catch {
      // 尾逗号修完再试一次。
    }
  }
  return undefined;
}

function intendedComposition(source: string): boolean {
  return source.includes('"component"') && (source.includes('"nodes"') || source.includes('"children"'));
}

function fallbackSentence(source: string): string | undefined {
  const match = source.match(/"fallback"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (!match) return undefined;
  try {
    const value: unknown = JSON.parse(`"${match[1]}"`);
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

function takeJsonObject(source: string, from: number): { json: string; end: number } | undefined {
  if (source[from] !== '{') return undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = from; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return { json: source.slice(from, index + 1), end: index + 1 };
    }
  }
  return undefined;
}

function splitFenceBody(body: string): { payload: string; rest: string } {
  const start = body.indexOf('{');
  if (start < 0) return { payload: body.trim(), rest: '' };
  const taken = takeJsonObject(body, start);
  if (!taken) return { payload: body.trim(), rest: '' };
  const rest = body.slice(taken.end).replace(/^```/, '').trim();
  return { payload: taken.json, rest };
}

function hideComposition(raw: string): { parts: ChatReplyPart[]; hide: boolean } {
  const surface = compileA2uiComposition(raw, '');
  if (surface) return { parts: [{ kind: 'a2ui', text: surface.fallback, a2ui: surface }], hide: true };
  if (!intendedComposition(raw)) return { parts: [], hide: false };
  const sentence = fallbackSentence(raw);
  return { parts: sentence ? [{ kind: 'markdown', text: sentence }] : [], hide: true };
}

/** 按原文顺序拆开文字和界面。界面 JSON 不留在文字里。 */
export function splitChatReply(source: string): ChatReplyPart[] {
  const parts: ChatReplyPart[] = [];
  let cursor = 0;
  for (const match of source.matchAll(/```[^\n]*\n/g)) {
    if (match.index === undefined || match.index < cursor) continue;
    const bodyStart = match.index + match[0].length;
    const close = source.indexOf('```', bodyStart);
    const body = close === -1 ? source.slice(bodyStart) : source.slice(bodyStart, close);
    const { payload, rest } = splitFenceBody(body);
    const hidden = hideComposition(payload);
    const before = source.slice(cursor, match.index).trim();
    if (close === -1) {
      const a2uiFence = /```(?:a2ui|json)\b/i.test(match[0]) || intendedComposition(payload) || payload.trim().startsWith('{');
      if (!hidden.hide && !a2uiFence) continue;
      if (before) parts.push({ kind: 'markdown', text: before });
      if (hidden.hide) parts.push(...hidden.parts);
      cursor = source.length;
      break;
    }
    if (!hidden.hide) continue;
    if (before) parts.push({ kind: 'markdown', text: before });
    parts.push(...hidden.parts);
    if (rest) parts.push({ kind: 'markdown', text: rest });
    cursor = close + 3;
  }
  const after = source.slice(cursor).trim();
  if (!parts.length) {
    const bare = hideComposition(after || source.trim());
    if (bare.hide && bare.parts.some((part) => part.kind === 'a2ui')) return bare.parts;
  }
  if (after) parts.push({ kind: 'markdown', text: after });
  return parts;
}

export function composeChatA2ui(
  text: string,
  stored: ChatA2uiSurface | undefined,
  storedParts?: ChatReplyPart[],
): { body: string; a2ui?: ChatA2uiSurface; parts?: ChatReplyPart[] } {
  const split = splitChatReply(text);
  const cleaned = split
    .filter((part) => part.kind === 'markdown')
    .map((part) => part.text)
    .join('\n\n')
    .trim();
  const hidFence = cleaned !== text.trim() && /```(?:a2ui|json)\b/.test(text);
  const body = hidFence ? cleaned : text;
  if (storedParts && storedParts.some((part) => part.kind === 'a2ui')) {
    const first = storedParts.find((part) => part.a2ui);
    const storedBody =
      storedParts
        .filter((part) => part.kind === 'markdown')
        .map((part) => part.text)
        .join('\n\n')
        .trim() || body;
    return { body: storedBody, a2ui: first?.a2ui, parts: storedParts };
  }
  if (stored) {
    const surface = { ...stored, messages: normalizeA2uiMessages(stored.messages) };
    const parts: ChatReplyPart[] = [];
    if (body.trim()) parts.push({ kind: 'markdown', text: body.trim() });
    parts.push({ kind: 'a2ui', text: surface.fallback, a2ui: surface });
    return { body, a2ui: surface, parts };
  }
  const surfaces = split.filter((part) => part.kind === 'a2ui' && part.a2ui);
  if (surfaces.length > 0) {
    return { body: cleaned, a2ui: surfaces[0]?.a2ui, parts: split };
  }
  if (cleaned !== text.trim() && /```(?:a2ui|json)\b/.test(text)) {
    return {
      body: cleaned,
      parts: split.length > 0 ? split : cleaned ? [{ kind: 'markdown', text: cleaned }] : [],
    };
  }
  if (cleaned && cleaned !== text.trim()) return { body: cleaned, parts: split };
  return { body: text };
}

/**
 * 服务端旧编译结果把入口编成 `column-1`，子组件 id 带连字符。
 * 协议只挂载 id 为 root 的组件，连字符 id 会被整份 updateComponents 拒绝。
 * 这里只改 id 和它对应的数据路径，组件种类和嵌套保持原样。
 */
export function normalizeA2uiMessages(messages: readonly AgentToRendererMessage[]): AgentToRendererMessage[] {
  const cloned = JSON.parse(JSON.stringify(messages)) as AgentToRendererMessage[];
  const components = componentRecords(cloned);
  if (!components) return cloned;
  const referenced = new Set<string>();
  for (const component of components) {
    if (!Array.isArray(component.children)) continue;
    for (const child of component.children) {
      if (typeof child === 'string') referenced.add(child);
      else if (isRecord(child) && typeof child.id === 'string') referenced.add(child.id);
    }
  }
  const originals = components.flatMap((component) => (typeof component.id === 'string' ? [component.id] : []));
  const orphans = originals.filter((id) => !referenced.has(id));
  const used = new Set<string>();
  const idMap = new Map<string, string>();
  if (!originals.includes('root') && orphans.length === 1) {
    idMap.set(orphans[0], 'root');
    used.add('root');
  }
  for (const id of originals) {
    if (!idMap.has(id)) idMap.set(id, uniqueSafeId(id, used));
  }
  return rewriteIds(cloned, idMap) as AgentToRendererMessage[];
}

function uniqueSafeId(id: string, used: Set<string>): string {
  const stripped = id.replace(/-/g, '_');
  const base = /^[A-Za-z_][A-Za-z0-9_]*$/.test(stripped) ? stripped : 'node';
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function componentRecords(messages: readonly AgentToRendererMessage[]): Record<string, unknown>[] | undefined {
  for (const message of messages) {
    if (!('updateComponents' in message)) continue;
    const update = message.updateComponents;
    if (!isRecord(update)) continue;
    const components = update.components;
    if (!Array.isArray(components)) continue;
    return components.filter(isRecord);
  }
  return undefined;
}

function rewriteIds(value: unknown, idMap: Map<string, string>): unknown {
  if (typeof value === 'string') {
    const renamed = idMap.get(value);
    if (renamed) return renamed;
    if (!value.startsWith('/')) return value;
    const rest = value.slice(1);
    const slash = rest.indexOf('/');
    const head = slash === -1 ? rest : rest.slice(0, slash);
    const mapped = idMap.get(head);
    if (!mapped) return value;
    return `/${mapped}${slash === -1 ? '' : rest.slice(slash)}`;
  }
  if (Array.isArray(value)) return value.map((item) => rewriteIds(item, idMap));
  if (!isRecord(value)) return value;
  const rewritten: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    rewritten[idMap.get(key) ?? key] = rewriteIds(item, idMap);
  }
  return rewritten;
}

export function compileA2uiComposition(json: string, prose = ''): ChatA2uiSurface | undefined {
  const parsed = parseCompositionJson(json);
  if (!parsed) return undefined;
  const nodes = Array.isArray(parsed.nodes) ? parsed.nodes : componentName(parsed) ? [parsed] : undefined;
  if (!nodes || nodes.length === 0) return undefined;
  const first = nodes.length === 1 && isRecord(nodes[0]) ? nodes[0] : undefined;
  const rootName = first ? componentName(first) : undefined;
  const root =
    first && rootName && LAYOUT_ROOTS.has(rootName) ? first : { component: 'Column', gap: 4, children: nodes };
  const built: CompiledTree = { components: [], data: {} };
  const state = { count: 0 };
  // 协议只认 id 为 root 的组件当入口。入口下面的组件和嵌套仍是模型这次交来的组合。
  const rootId = compileNode(root, 0, built, state, 'root');
  if (!rootId || state.count === 0 || state.count > MAX_NODES) return undefined;
  const fallback = text(parsed.fallback) || prose || '这块界面没有可单独阅读的文字说明。';
  const surfaceId = 'chat-a2ui';
  const messages = [
    { version: '1.0', createSurface: { surfaceId, catalogId: CHAT_A2UI_CATALOG_ID } },
    { version: '1.0', updateDataModel: { surfaceId, path: '/', value: built.data } },
    { version: '1.0', updateComponents: { surfaceId, components: built.components } },
  ] as AgentToRendererMessage[];
  return { surfaceId, messages, fallback };
}

function compileNode(
  node: unknown,
  depth: number,
  built: CompiledTree,
  state: { count: number },
  idOverride?: string,
  parent?: string,
): string | undefined {
  if (!isRecord(node) || depth > MAX_DEPTH) return undefined;
  const name = componentName(node);
  if (!name) return undefined;
  state.count += 1;
  if (state.count > MAX_NODES) return undefined;
  const id = idOverride ?? `${name.toLowerCase()}_${state.count}`;
  if (name === 'Column' || name === 'Grid' || name === 'Row')
    return compileContainer(name, id, node, depth, built, state);
  if (name === 'Card') return compileCard(id, node, depth, built, state, parent);
  if (name === 'List') return compileList(id, node, depth, built, state);
  if (name === 'Tabs') return compileTabs(id, node, depth, built, state);
  if (name === 'Divider') {
    built.components.push({ id, component: 'Divider' });
    return id;
  }
  if (name === 'Text') return compileText(id, node, built);
  if (name === 'Badge') return compileBadge(id, node, built);
  if (name === 'Progress') return compileProgress(id, node, built);
  if (name === 'Heading') return compileHeading(id, node, built);
  if (name === 'Stat') return compileStat(id, node, built);
  if (name === 'Chart') return compileChart(id, node, built);
  if (name === 'DataTable') return compileTable(id, node, built);
  if (name === 'Callout') return compileCallout(id, node, built);
  if (name === 'Caption') return compileCaption(id, node, built);
  if (name === 'PieChart' || name === 'LineChart' || name === 'AreaChart')
    return compileNamedChart(name, id, node, built);
  if (name === 'Section') return compileSection(id, node, depth, built, state);
  return compileLeaf(name, id, node, built);
}

function compileContainer(
  name: 'Column' | 'Grid' | 'Row',
  id: string,
  node: Record<string, unknown>,
  depth: number,
  built: CompiledTree,
  state: { count: number },
): string | undefined {
  if (!Array.isArray(node.children) || node.children.length === 0) return undefined;
  const children: string[] = [];
  for (const child of node.children) {
    const childId = compileNode(child, depth + 1, built, state, undefined, name);
    if (childId) children.push(childId);
  }
  if (children.length === 0) return undefined;
  if (name === 'Grid') {
    const columns = columnsOf(node.columns);
    if (!columns) return undefined;
    built.components.push({ id, component: 'Grid', columns, gap: gap(node.gap), children });
    return id;
  }
  built.components.push({ id, component: name, ...layoutProps(node), children });
  return id;
}

function layoutProps(node: Record<string, unknown>): Record<string, unknown> {
  const props: Record<string, unknown> = { gap: gap(node.gap) };
  if (typeof node.alignment === 'string' && ALIGNMENTS.has(node.alignment)) props.alignment = node.alignment;
  if (typeof node.distribution === 'string' && DISTRIBUTIONS.has(node.distribution))
    props.distribution = node.distribution;
  return props;
}

function compileCard(
  id: string,
  node: Record<string, unknown>,
  depth: number,
  built: CompiledTree,
  state: { count: number },
  parent?: string,
): string | undefined {
  const source = Array.isArray(node.children) ? node.children : node.child ? [node.child] : undefined;
  if (!source) return undefined;
  if (parent !== 'Row' && parent !== 'Grid') {
    const title = text(node.title);
    if (title) return compileSection(id, { title, children: source }, depth, built, state);
    return compileContainer('Column', id, { children: source, gap: 3 }, depth, built, state);
  }
  const children: string[] = [];
  for (const child of source) {
    const childId = compileNode(child, depth + 1, built, state, undefined, 'Card');
    if (childId) children.push(childId);
  }
  if (children.length === 0) return undefined;
  const component: Record<string, unknown> = { id, component: 'Card', children };
  const title = text(node.title);
  if (title) {
    built.data[id] = { title };
    component.title = path(`/${id}/title`);
  }
  built.components.push(component);
  return id;
}

function compileList(
  id: string,
  node: Record<string, unknown>,
  depth: number,
  built: CompiledTree,
  state: { count: number },
): string | undefined {
  const nested = Array.isArray(node.children) && node.children.some((child) => isRecord(child) && componentName(child));
  if (nested && Array.isArray(node.children)) {
    const children: string[] = [];
    for (const child of node.children) {
      const childId = compileNode(child, depth + 1, built, state, undefined, 'List');
      if (childId) children.push(childId);
    }
    if (children.length === 0) return undefined;
    built.components.push({ id, component: 'List', children });
    return id;
  }
  if (!Array.isArray(node.items) || node.items.length === 0 || node.items.length > 12) return undefined;
  const items: Record<string, string>[] = [];
  for (const item of node.items) {
    if (!isRecord(item)) return undefined;
    const title = text(item.title);
    if (!title) return undefined;
    const row: Record<string, string> = { title };
    const detail = text(item.detail);
    const badge = text(item.badge);
    if (detail) row.detail = detail;
    if (badge) row.badge = badge;
    if (typeof item.tone === 'string' && TONES.has(item.tone)) row.tone = item.tone;
    items.push(row);
  }
  built.data[id] = { items };
  built.components.push({ id, component: 'List', items: path(`/${id}/items`) });
  return id;
}

function compileTabs(
  id: string,
  node: Record<string, unknown>,
  depth: number,
  built: CompiledTree,
  state: { count: number },
): string | undefined {
  if (!Array.isArray(node.tabs) || node.tabs.length === 0 || node.tabs.length > 4) return undefined;
  const tabs: { label: string; children: string[] }[] = [];
  for (const tab of node.tabs) {
    if (!isRecord(tab)) return undefined;
    const label = text(tab.label) ?? text(tab.title);
    const source = Array.isArray(tab.children) ? tab.children : tab.child ? [tab.child] : undefined;
    if (!label || !source) return undefined;
    const children: string[] = [];
    for (const child of source) {
      const childId = compileNode(child, depth + 1, built, state, undefined, 'Tabs');
      if (childId) children.push(childId);
    }
    if (children.length === 0) return undefined;
    tabs.push({ label, children });
  }
  built.components.push({ id, component: 'Tabs', tabs });
  return id;
}

function compileText(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const body = text(node.text);
  if (!body) return undefined;
  const component: Record<string, unknown> = { id, component: 'Text', text: path(`/${id}/text`) };
  if (node.variant === 'body' || node.variant === 'caption') component.variant = node.variant;
  built.data[id] = { text: body };
  built.components.push(component);
  return id;
}

function compileBadge(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const label = text(node.text);
  if (!label) return undefined;
  const component: Record<string, unknown> = { id, component: 'Badge', text: path(`/${id}/text`) };
  if (typeof node.tone === 'string' && TONES.has(node.tone)) component.tone = node.tone;
  built.data[id] = { text: label };
  built.components.push(component);
  return id;
}

function compileProgress(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const label = text(node.label);
  const value =
    typeof node.value === 'number' && Number.isFinite(node.value)
      ? node.value
      : typeof node.value === 'string' && node.value.trim() && Number.isFinite(Number(node.value))
        ? Number(node.value)
        : undefined;
  if (!label || value === undefined) return undefined;
  const data: Record<string, unknown> = { label, value };
  const component: Record<string, unknown> = {
    id,
    component: 'Progress',
    label: path(`/${id}/label`),
    value: path(`/${id}/value`),
  };
  const max = typeof node.max === 'number' && node.max > 0 ? node.max : undefined;
  const caption = text(node.caption);
  if (max) {
    data.max = max;
    component.max = path(`/${id}/max`);
  }
  if (caption) {
    data.caption = caption;
    component.caption = path(`/${id}/caption`);
  }
  if (typeof node.tone === 'string' && TONES.has(node.tone)) component.tone = node.tone;
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileHeading(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const heading = text(node.text);
  if (!heading) return undefined;
  const data: Record<string, string> = { text: heading };
  const component: Record<string, unknown> = { id, component: 'Heading', text: path(`/${id}/text`) };
  const eyebrow = text(node.eyebrow);
  const subtitle = text(node.subtitle);
  if (eyebrow) {
    data.eyebrow = eyebrow;
    component.eyebrow = path(`/${id}/eyebrow`);
  }
  if (subtitle) {
    data.subtitle = subtitle;
    component.subtitle = path(`/${id}/subtitle`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileStat(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const label = text(node.label);
  const value = text(node.value);
  if (!label || !value) return undefined;
  const data: Record<string, string> = { label, value };
  const component: Record<string, unknown> = {
    id,
    component: 'Stat',
    label: path(`/${id}/label`),
    value: path(`/${id}/value`),
  };
  const delta = text(node.delta);
  const caption = text(node.caption);
  if (delta) {
    data.delta = delta;
    component.delta = path(`/${id}/delta`);
  }
  if (caption) {
    data.caption = caption;
    component.caption = path(`/${id}/caption`);
  }
  if (typeof node.tone === 'string' && TONES.has(node.tone)) component.tone = node.tone;
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function chartKind(node: Record<string, unknown>): 'bar' | 'line' | 'area' | 'pie' {
  const kind = node.chartType ?? node.variant ?? node.type;
  if (kind === 'line' || kind === 'area' || kind === 'pie') return kind;
  return 'bar';
}

function compileChart(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const kind = chartKind(node);
  if (!Array.isArray(node.categories) || !Array.isArray(node.series)) return undefined;
  const categories = node.categories.map((item) => text(item));
  if (categories.length === 0 || categories.length > 12 || categories.some((item) => !item)) return undefined;
  const series: { name: string; values: number[] }[] = [];
  for (const item of node.series) {
    if (!isRecord(item) || !Array.isArray(item.values)) return undefined;
    const name = text(item.name);
    if (!name || item.values.length !== categories.length) return undefined;
    const values: number[] = [];
    for (const point of item.values) {
      const value = finite(point);
      if (value === undefined) return undefined;
      values.push(value);
    }
    series.push({ name, values });
  }
  if (series.length === 0 || series.length > 4) return undefined;
  const data: Record<string, unknown> = { categories, series };
  const component: Record<string, unknown> = {
    id,
    component: 'Chart',
    type: kind,
    categories: path(`/${id}/categories`),
    series: path(`/${id}/series`),
  };
  if (kind === 'pie' && node.donut === true) component.donut = true;
  const title = text(node.title);
  const subtitle = text(node.subtitle);
  const unit = text(node.unit);
  if (title) {
    data.title = title;
    component.title = path(`/${id}/title`);
  }
  if (subtitle) {
    data.subtitle = subtitle;
    component.subtitle = path(`/${id}/subtitle`);
  }
  if (unit) {
    data.unit = unit;
    component.unit = path(`/${id}/unit`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileTable(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  if (!Array.isArray(node.columns) || !Array.isArray(node.rows) || node.rows.length > 20) return undefined;
  const columns: { key: string; label: string }[] = [];
  for (const item of node.columns) {
    if (!isRecord(item)) return undefined;
    const key = text(item.key);
    const label = text(item.label);
    if (!key || !label || !/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key)) return undefined;
    columns.push({ key, label });
  }
  if (columns.length === 0 || columns.length > 8) return undefined;
  const rows: Record<string, string>[] = [];
  for (const item of node.rows) {
    if (!isRecord(item)) return undefined;
    const row: Record<string, string> = {};
    for (const column of columns) {
      const cell = text(item[column.key]);
      if (!cell) return undefined;
      row[column.key] = cell;
    }
    rows.push(row);
  }
  const data: Record<string, unknown> = { columns, rows };
  const component: Record<string, unknown> = {
    id,
    component: 'DataTable',
    columns: path(`/${id}/columns`),
    rows: path(`/${id}/rows`),
  };
  const title = text(node.title);
  if (title) {
    data.title = title;
    component.title = path(`/${id}/title`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileCallout(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const title = text(node.title);
  const body = text(node.body) ?? text(node.text) ?? text(node.content);
  if (!title || !body) return undefined;
  built.data[id] = { title, body };
  built.components.push({
    id,
    component: 'Callout',
    title: path(`/${id}/title`),
    body: path(`/${id}/body`),
  });
  return id;
}

function compileCaption(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const caption = text(node.text);
  if (!caption) return undefined;
  built.data[id] = { text: caption };
  built.components.push({ id, component: 'Caption', text: path(`/${id}/text`) });
  return id;
}

function finite(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .trim()
    .replace(/℃|°C|°|%|％/g, '')
    .replace(/,/g, '');
  if (!cleaned || !Number.isFinite(Number(cleaned))) return undefined;
  return Number(cleaned);
}

function compileNamedChart(
  name: 'PieChart' | 'LineChart' | 'AreaChart',
  id: string,
  node: Record<string, unknown>,
  built: CompiledTree,
): string | undefined {
  if (name === 'PieChart' && Array.isArray(node.slices)) {
    const categories: string[] = [];
    const values: number[] = [];
    for (const item of node.slices) {
      if (!isRecord(item)) return undefined;
      const label = text(item.label) ?? text(item.name);
      const value = finite(item.value);
      if (!label || value === undefined) return undefined;
      categories.push(label);
      values.push(value);
    }
    if (categories.length === 0 || categories.length > 8) return undefined;
    const data: Record<string, unknown> = {
      categories,
      series: [{ name: text(node.title) ?? '占比', values }],
    };
    const component: Record<string, unknown> = {
      id,
      component: 'Chart',
      type: 'pie',
      categories: path(`/${id}/categories`),
      series: path(`/${id}/series`),
    };
    if (node.donut === true) component.donut = true;
    const title = text(node.title);
    const unit = text(node.unit);
    if (title) {
      data.title = title;
      component.title = path(`/${id}/title`);
    }
    if (unit) {
      data.unit = unit;
      component.unit = path(`/${id}/unit`);
    }
    built.data[id] = data;
    built.components.push(component);
    return id;
  }
  const compiled = compileChart(
    id,
    { ...node, type: name === 'PieChart' ? 'pie' : name === 'AreaChart' ? 'area' : 'line' },
    built,
  );
  return compiled;
}

function compileSection(
  id: string,
  node: Record<string, unknown>,
  depth: number,
  built: CompiledTree,
  state: { count: number },
): string | undefined {
  const title = text(node.title);
  if (!title || !Array.isArray(node.children) || node.children.length === 0) return undefined;
  const children: string[] = [];
  for (const child of node.children) {
    const childId = compileNode(child, depth + 1, built, state, undefined, 'Section');
    if (childId) children.push(childId);
  }
  if (children.length === 0) return undefined;
  const data: Record<string, string> = { title };
  const component: Record<string, unknown> = {
    id,
    component: 'Section',
    title: path(`/${id}/title`),
    children,
  };
  const eyebrow = text(node.eyebrow);
  const description = text(node.description);
  if (eyebrow) {
    data.eyebrow = eyebrow;
    component.eyebrow = path(`/${id}/eyebrow`);
  }
  if (description) {
    data.description = description;
    component.description = path(`/${id}/description`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileLeaf(name: string, id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  if (name === 'Quote') return bindText(id, 'Quote', node, 'text', ['attribution'], built);
  if (name === 'CodeBlock') return bindText(id, 'CodeBlock', node, 'code', ['language'], built);
  if (name === 'Alert') {
    const title = text(node.title);
    const body = text(node.text);
    if (!title || !body) return undefined;
    const component: Record<string, unknown> = {
      id,
      component: 'Alert',
      title: path(`/${id}/title`),
      text: path(`/${id}/text`),
    };
    if (typeof node.tone === 'string' && TONES.has(node.tone)) component.tone = node.tone;
    built.data[id] = { title, text: body };
    built.components.push(component);
    return id;
  }
  if (name === 'RadialProgress' || name === 'Gauge') return compileMeter(name, id, node, built);
  if (name === 'Rating') return compileRating(id, node, built);
  if (name === 'Sparkline') return compileSparkline(id, node, built);
  if (name === 'Image') return compileImage(id, node, built);
  if (name === 'ImageGrid') return compileImageGrid(id, node, built);
  if (name === 'AllocationBar') return compileAllocationBar(id, node, built);
  if (name === 'Scale') return compileScale(id, node, built);
  if (name === 'Button') return compileButton(id, node, built);
  if (name === 'Choice') return compileChoice(id, node, built);
  if (name === 'TagList') return compileTags(id, node, built);
  if (name === 'ComparisonTable') return compileComparison(id, node, built);
  if (name === 'Accordion' || name === 'StatGroup' || name === 'KeyValueList' || name === 'Timeline') {
    return compileItems(name, id, node, built);
  }
  return undefined;
}

function bindText(
  id: string,
  componentName: string,
  node: Record<string, unknown>,
  required: string,
  optional: string[],
  built: CompiledTree,
): string | undefined {
  const value = text(node[required]);
  if (!value) return undefined;
  const data: Record<string, string> = { [required]: value };
  const component: Record<string, unknown> = { id, component: componentName, [required]: path(`/${id}/${required}`) };
  for (const key of optional) {
    const extra = text(node[key]);
    if (!extra) continue;
    data[key] = extra;
    component[key] = path(`/${id}/${key}`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileMeter(
  name: 'RadialProgress' | 'Gauge',
  id: string,
  node: Record<string, unknown>,
  built: CompiledTree,
): string | undefined {
  const label = text(node.label);
  const value = finite(node.value);
  if (!label || value === undefined) return undefined;
  const data: Record<string, unknown> = { label, value };
  const component: Record<string, unknown> = {
    id,
    component: name,
    label: path(`/${id}/label`),
    value: path(`/${id}/value`),
  };
  const caption = text(node.caption);
  if (caption) {
    data.caption = caption;
    component.caption = path(`/${id}/caption`);
  }
  if (name === 'Gauge') {
    const min = finite(node.min);
    const max = finite(node.max);
    if (min !== undefined) {
      data.min = min;
      component.min = path(`/${id}/min`);
    }
    if (max !== undefined) {
      data.max = max;
      component.max = path(`/${id}/max`);
    }
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileRating(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const label = text(node.label);
  const value = finite(node.value);
  if (!label || value === undefined || value < 0 || value > 5) return undefined;
  const data: Record<string, unknown> = { label, value };
  const component: Record<string, unknown> = {
    id,
    component: 'Rating',
    label: path(`/${id}/label`),
    value: path(`/${id}/value`),
  };
  const count = finite(node.count);
  if (count !== undefined && count >= 0) {
    data.count = count;
    component.count = path(`/${id}/count`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileSparkline(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const label = text(node.label);
  if (!label || !Array.isArray(node.values) || node.values.length < 2 || node.values.length > 24) return undefined;
  const values: number[] = [];
  for (const point of node.values) {
    const value = finite(point);
    if (value === undefined) return undefined;
    values.push(value);
  }
  const data: Record<string, unknown> = { label, values };
  const component: Record<string, unknown> = {
    id,
    component: 'Sparkline',
    label: path(`/${id}/label`),
    values: path(`/${id}/values`),
  };
  const latest = text(node.value);
  if (latest) {
    data.value = latest;
    component.value = path(`/${id}/value`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function imageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed : undefined;
  } catch {
    return undefined;
  }
}

function compileImage(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const url = imageUrl(node.url);
  if (!url) return undefined;
  const data: Record<string, string> = { url };
  const component: Record<string, unknown> = { id, component: 'Image', url: path(`/${id}/url`) };
  const alt = text(node.alt);
  const caption = text(node.caption);
  if (alt) {
    data.alt = alt;
    component.alt = path(`/${id}/alt`);
  }
  if (caption) {
    data.caption = caption;
    component.caption = path(`/${id}/caption`);
  }
  if (typeof node.size === 'string' && IMAGE_SIZES.has(node.size) && node.size !== 'default') {
    component.size = node.size;
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileImageGrid(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  if (!Array.isArray(node.items) || node.items.length === 0 || node.items.length > MAX_IMAGE_GRID) return undefined;
  const items: { url: string; alt?: string; caption?: string }[] = [];
  for (const item of node.items) {
    if (!isRecord(item)) return undefined;
    const url = imageUrl(item.url);
    if (!url) return undefined;
    const row: { url: string; alt?: string; caption?: string } = { url };
    const alt = text(item.alt);
    const caption = text(item.caption);
    if (alt) row.alt = alt;
    if (caption) row.caption = caption;
    items.push(row);
  }
  const component: Record<string, unknown> = { id, component: 'ImageGrid', items: path(`/${id}/items`) };
  if (node.columns === 2 || node.columns === 3 || node.columns === 4) component.columns = node.columns;
  built.data[id] = { items };
  built.components.push(component);
  return id;
}

function compileAllocationBar(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  if (!Array.isArray(node.items) || node.items.length === 0 || node.items.length > 8) return undefined;
  const items: { label: string; value: number }[] = [];
  for (const item of node.items) {
    if (!isRecord(item)) return undefined;
    const label = text(item.label);
    const value = finite(item.value);
    if (!label || value === undefined || value <= 0) return undefined;
    items.push({ label, value });
  }
  const data: Record<string, unknown> = { items };
  const component: Record<string, unknown> = { id, component: 'AllocationBar', items: path(`/${id}/items`) };
  const title = text(node.title);
  if (title) {
    data.title = title;
    component.title = path(`/${id}/title`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileScale(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const data: Record<string, unknown> = {};
  const component: Record<string, unknown> = { id, component: 'Scale' };
  const title = text(node.title);
  if (title) {
    data.title = title;
    component.title = path(`/${id}/title`);
  }
  const steps = finite(node.steps);
  if (steps !== undefined) {
    const rounded = Math.round(steps);
    if (rounded < 3 || rounded > 7) return undefined;
    data.steps = rounded;
    component.steps = path(`/${id}/steps`);
  }
  for (const key of ['startLabel', 'endLabel', 'startCaption', 'endCaption'] as const) {
    const value = text(node[key]);
    if (!value) continue;
    data[key] = value;
    component[key] = path(`/${id}/${key}`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function sendText(node: Record<string, unknown>, fallback: string): string {
  return text(node.send) ?? fallback;
}

function compileButton(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  const label = text(node.label);
  if (!label) return undefined;
  built.data[id] = { label, send: sendText(node, label) };
  built.components.push({
    id,
    component: 'Button',
    label: path(`/${id}/label`),
    send: path(`/${id}/send`),
  });
  return id;
}

function compileChoice(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  if (!Array.isArray(node.options) || node.options.length === 0 || node.options.length > 8) return undefined;
  const options: { label: string; send: string }[] = [];
  for (const item of node.options) {
    if (typeof item === 'string') {
      const label = text(item);
      if (!label) return undefined;
      options.push({ label, send: label });
      continue;
    }
    if (!isRecord(item)) return undefined;
    const label = text(item.label);
    if (!label) return undefined;
    options.push({ label, send: sendText(item, label) });
  }
  const data: Record<string, unknown> = { options };
  const component: Record<string, unknown> = { id, component: 'Choice', options: path(`/${id}/options`) };
  const title = text(node.title);
  if (title) {
    data.title = title;
    component.title = path(`/${id}/title`);
  }
  built.data[id] = data;
  built.components.push(component);
  return id;
}

function compileTags(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  if (!Array.isArray(node.tags) || node.tags.length === 0 || node.tags.length > 16) return undefined;
  const tags: string[] = [];
  for (const item of node.tags) {
    const tag = text(item);
    if (!tag) return undefined;
    tags.push(tag);
  }
  built.data[id] = { tags };
  built.components.push({ id, component: 'TagList', tags: path(`/${id}/tags`) });
  return id;
}

function compileComparison(id: string, node: Record<string, unknown>, built: CompiledTree): string | undefined {
  if (!Array.isArray(node.options) || node.options.length < 2 || node.options.length > 4) return undefined;
  if (!Array.isArray(node.rows) || node.rows.length === 0 || node.rows.length > 8) return undefined;
  const options: string[] = [];
  for (const item of node.options) {
    const option = text(item);
    if (!option) return undefined;
    options.push(option);
  }
  const rows: { feature: string; values: string[] }[] = [];
  for (const item of node.rows) {
    if (!isRecord(item) || !Array.isArray(item.values) || item.values.length !== options.length) return undefined;
    const feature = text(item.feature);
    if (!feature) return undefined;
    const values: string[] = [];
    for (const cell of item.values) {
      const value = text(cell);
      if (!value) return undefined;
      values.push(value);
    }
    rows.push({ feature, values });
  }
  const component: Record<string, unknown> = {
    id,
    component: 'ComparisonTable',
    options: path(`/${id}/options`),
    rows: path(`/${id}/rows`),
  };
  const highlight = finite(node.highlight);
  if (highlight !== undefined && highlight >= 0 && highlight < options.length) component.highlight = highlight;
  built.data[id] = { options, rows };
  built.components.push(component);
  return id;
}

function compileItems(
  name: string,
  id: string,
  node: Record<string, unknown>,
  built: CompiledTree,
): string | undefined {
  if (!Array.isArray(node.items) || node.items.length === 0) return undefined;
  const limit = name === 'StatGroup' ? 4 : name === 'Timeline' || name === 'Accordion' ? 8 : 12;
  if (node.items.length > limit) return undefined;
  const items: Record<string, string>[] = [];
  for (const item of node.items) {
    if (!isRecord(item)) return undefined;
    if (name === 'Accordion') {
      const title = text(item.title);
      const body = text(item.text);
      if (!title || !body) return undefined;
      items.push({ title, text: body });
      continue;
    }
    if (name === 'StatGroup') {
      const label = text(item.label);
      const value = text(item.value);
      if (!label || !value) return undefined;
      const row: Record<string, string> = { label, value };
      const delta = text(item.delta);
      if (delta) row.delta = delta;
      items.push(row);
      continue;
    }
    if (name === 'Timeline') {
      const title = text(item.title);
      if (!title) return undefined;
      const row: Record<string, string> = { title };
      const time = text(item.time);
      const detail = text(item.detail);
      if (time) row.time = time;
      if (detail) row.detail = detail;
      items.push(row);
      continue;
    }
    const label = text(item.label);
    const value = text(item.value);
    if (!label || !value) return undefined;
    items.push({ label, value });
  }
  built.data[id] = { items };
  built.components.push({ id, component: name, items: path(`/${id}/items`) });
  return id;
}
