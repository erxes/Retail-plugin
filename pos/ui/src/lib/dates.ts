import { format } from 'date-fns';

export const formatDate = (date: Date | null | undefined) =>
  date ? format(date, 'yyyy.MM.dd HH:mm') : '-';
