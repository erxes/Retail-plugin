import { useFormat } from 'erxes-ui';

const WIDTH = 112;

const HEIGHT = 32;

const GAP = 2;

const DAY_MS = 86_400_000;

export const Sparkline = ({
  series,
  asOf,
  label,
  format,
}: {
  series: number[];
  asOf: number;
  label: string;
  format: (value: number) => string;
}) => {
  const { date } = useFormat();
  const top = Math.max(...series, 1);
  const width = (WIDTH - GAP * (series.length - 1)) / series.length;
  const today = new Date(asOf).setHours(0, 0, 0, 0);

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-8 w-28 shrink-0">
      <title>{label}</title>
      {series.map((value, index) => {
        const height = value > 0 ? Math.max(2, (value / top) * HEIGHT) : 1;
        const day = today - (series.length - 1 - index) * DAY_MS;

        return (
          <rect
            key={day}
            x={index * (width + GAP)}
            y={HEIGHT - height}
            width={width}
            height={height}
            rx={1}
            className={index === series.length - 1 ? 'fill-primary' : 'fill-muted-foreground/30'}
          >
            <title>{`${date(day, 'MMM d')}: ${format(value)}`}</title>
          </rect>
        );
      })}
    </svg>
  );
};
