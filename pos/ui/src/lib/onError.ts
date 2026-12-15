import { toast } from 'erxes-ui';

export const onError = (message: string) => toast({ variant: 'destructive', description: message });
