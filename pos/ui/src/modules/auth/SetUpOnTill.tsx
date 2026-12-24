import { cn } from 'erxes-ui';

/** In place of what sets a till up, on a device that only opens it in a browser. */
export const SetUpOnTill = ({ className }: { className?: string }) => (
  <p className={cn('text-xs text-muted-foreground', className)}>
    Касс нэмэх, дахин холбохыг erxes POS апп суусан кассын төхөөрөмж дээр хийнэ.
  </p>
);
