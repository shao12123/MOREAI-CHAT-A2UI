/**
 * 把校验后的 A2UI 消息画成一块 surface。
 * 消息处理器只认已注册目录。校验失败或没有 surface 时，退回调用方给出的纯文本。
 */
import { Component, useEffect, useMemo, type ErrorInfo, type ReactNode } from 'react';

import { A2uiSurface } from '@a2ui/react';
import { MessageProcessor, type AgentToRendererMessage } from '@a2ui/web_core/v1_0';

import { Card, CardContent } from '@/components/card';

import { A2uiActionContext, type A2uiAction } from './action-context';
import { chatCatalog } from './catalog';
import { normalizeA2uiMessages } from './compile-composition';
import './a2ui-host.css';

interface Props {
  messages: readonly AgentToRendererMessage[];
  surfaceId: string;
  fallback: string;
  action?: A2uiAction;
}

interface BoundaryProps {
  fallback: string;
  children: ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

class SurfaceBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('a2ui surface render failed', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.failed) return <Fallback text={this.props.fallback} />;
    return this.props.children;
  }
}

const A2UI_SURFACE_CARD =
  'a2ui-host a2ui-card max-w-full min-w-0 gap-0 rounded-[16px] border-[var(--component-border)] bg-[var(--bg-color-container)] py-4 shadow-[var(--a2ui-shadow-card)]';

function Fallback({ text, detail }: { text: string; detail?: string }) {
  return (
    <Card className={A2UI_SURFACE_CARD}>
      <CardContent className="px-4">
        <p className="text-bodyMedium whitespace-pre-wrap">{text}</p>
        {detail ? <p className="text-bodySmall text-muted-foreground mt-2">{detail}</p> : null}
      </CardContent>
    </Card>
  );
}

export function A2uiSurfaceView({ messages, surfaceId, fallback, action }: Props) {
  const loaded = useMemo(() => {
    const processor = new MessageProcessor([chatCatalog]);
    const errors = processor.processMessagesWithErrors(normalizeA2uiMessages(messages));
    return {
      processor,
      surface: processor.getSurface(surfaceId),
      detail: errors[0]?.error.message,
    };
  }, [messages, surfaceId]);

  useEffect(() => () => loaded.processor.dispose(), [loaded]);

  const failedDetail = loaded.detail;
  const hasRoot = Boolean(loaded.surface?.componentsModel.get('root'));
  if (!loaded.surface || !hasRoot || failedDetail) {
    if (failedDetail) console.error('a2ui surface rejected', failedDetail);
    return <Fallback text={fallback} />;
  }

  return (
    <Card className={A2UI_SURFACE_CARD}>
      <CardContent className="px-4">
        <A2uiActionContext.Provider value={action ?? {}}>
          <SurfaceBoundary fallback={fallback}>
            <A2uiSurface surface={loaded.surface} />
          </SurfaceBoundary>
        </A2uiActionContext.Provider>
      </CardContent>
    </Card>
  );
}
