const HOUR = 60;
const DAY = 24 * HOUR;

const lengthOf = (minutes: number) => {
  if (minutes < 2 * HOUR) return `${minutes} минут`;

  return minutes < 2 * DAY
    ? `${Math.round(minutes / HOUR)} цаг`
    : `${Math.round(minutes / DAY)} өдөр`;
};

/** How a clock so many minutes ahead of the right time stands, or behind it when negative. */
export const clockWords = (minutes: number) =>
  `${lengthOf(Math.abs(minutes))} ${minutes > 0 ? 'түрүүлсэн' : 'хоцорсон'}`;
