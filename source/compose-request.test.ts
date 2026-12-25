import { describe, expect, it } from 'vitest';
import type { Message } from '@/types/conversation';

import { parseMessagesToView } from '../message-view-model';
import { stripA2uiComposeRequest } from './compose-request';

describe('a2ui compose request', () => {
  it('hides a leftover catalog appendix in the user bubble', () => {
    const prompt = '帮我看一下三个项目的进度\n\n[a2ui-compose]\nDataTable\nCallout\n[/a2ui-compose]';
    const messages: Message[] = [
      {
        id: 1,
        type: 'user',
        stage: 'user_content',
        timestamp: '16:30',
        message: prompt,
      },
    ];
    const view = parseMessagesToView(messages);
    const user = view.find((item) => item.messageType === 'common' && item.type === 'user');
    expect(user?.messageType).toBe('common');
    if (user?.messageType !== 'common') return;
    expect(user.content).toBe('帮我看一下三个项目的进度');
    expect(stripA2uiComposeRequest(prompt)).toBe('帮我看一下三个项目的进度');
  });
});
