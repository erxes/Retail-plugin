export const afterDay = (day: Date | null) =>
  day && new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);

export const dayBefore = (end: Date | null) => end && new Date(end.getTime() - 1);
