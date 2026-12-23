import { useEffect, useRef } from 'react';

/**
 * Why a form was refused, brought into view: the button pressed is at the panel's foot, and the
 * form may be scrolled away from where this stands.
 */
export const FormError = ({ error }: { error: Error | string | null | undefined }) => {
  const line = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) line.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  if (!error) return null;

  return (
    <p ref={line} role="alert" className="scroll-mb-4 text-xs text-destructive">
      {typeof error === 'string' ? error : error.message}
    </p>
  );
};
