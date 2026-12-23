import type { ReactNode } from 'react';

/**
 * A record's name at the head of its panel, and beside it its status or code. In a narrow panel
 * what stands beside it gives way (it wraps out of the one line shown), so the name stays whole.
 */
export const RecordTitle = ({ name, children }: { name: string; children?: ReactNode }) => (
  <span className="flex h-6 flex-wrap content-start items-center gap-x-2 overflow-hidden">
    <span className="max-w-full truncate leading-6">{name}</span>
    {children}
  </span>
);
