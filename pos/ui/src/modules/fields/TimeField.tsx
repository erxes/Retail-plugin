import { parseTime } from '@internationalized/date';
import { cn } from 'erxes-ui';
import {
  composeRenderProps,
  type DateInputProps as DateInputPropsRac,
  DateInput as DateInputRac,
  type DateSegmentProps,
  DateSegment as DateSegmentRac,
  TimeField as TimeFieldRac,
} from 'react-aria-components';

const DateSegment = ({ className, ...props }: DateSegmentProps) => (
  <DateSegmentRac
    className={composeRenderProps(className, (segmentClass) =>
      cn(
        'text-foreground data-[focused=true]:bg-primary data-[invalid=true]:data-[focused=true]:bg-destructive data-[focused=true]:data-[placeholder=true]:text-primary-foreground data-[focused=true]:text-primary-foreground data-[invalid=true]:data-[placeholder=true]:text-destructive data-[invalid=true]:text-destructive data-[placeholder=true]:text-accent-foreground data-[type=literal]:text-accent-foreground inline rounded p-0.5 caret-transparent outline-hidden data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50 data-[invalid=true]:data-[focused=true]:text-primary-foreground data-[type=literal]:px-0 data-[focused=true]:outline-hidden',
        segmentClass,
      ),
    )}
    {...props}
  />
);

const DateInput = ({ className, ...props }: Omit<DateInputPropsRac, 'children'>) => (
  <DateInputRac
    className={composeRenderProps(className, (inputClass) =>
      cn(
        'relative inline-flex h-8 w-full items-center overflow-hidden whitespace-nowrap rounded bg-background px-2 py-2 text-sm shadow-xs transition-[color,box-shadow] outline-hidden data-[focus-within=true]:shadow-focus data-[focus-within=true]:has-aria-invalid:shadow-destructive',
        inputClass,
      ),
    )}
    {...props}
  >
    {(segment) => <DateSegment segment={segment} />}
  </DateInputRac>
);

const timeOf = (value: string | undefined) => {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;

  return parseTime(value);
};

export const TimeField = ({
  value,
  onValueChange,
  disabled,
  id,
  'aria-label': ariaLabel,
  className,
}: {
  value: string | undefined;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
}) => (
  <TimeFieldRac
    id={id}
    aria-label={ariaLabel}
    hourCycle={24}
    isDisabled={disabled}
    value={timeOf(value)}
    className={className}
    onChange={(next) => {
      const text = next ? next.toString().slice(0, 5) : '';

      if (text !== value) onValueChange(text);
    }}
  >
    <DateInput />
  </TimeFieldRac>
);
