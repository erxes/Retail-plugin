import { ScrollArea } from 'erxes-ui';
import type { ReactNode } from 'react';

export const DetailScroll = ({ children }: { children: ReactNode }) => (
  <ScrollArea className="min-h-0 flex-1" fitWidth>
    {children}
  </ScrollArea>
);
