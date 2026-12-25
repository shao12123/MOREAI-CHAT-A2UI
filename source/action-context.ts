import { createContext } from 'react';

export interface A2uiAction {
  disabled?: boolean;
  onSend?: (text: string) => void;
}

export const A2uiActionContext = createContext<A2uiAction>({});
