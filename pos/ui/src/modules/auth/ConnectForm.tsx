import { zodResolver } from '@hookform/resolvers/zod';
import { ORPCError } from '@orpc/client';
import { IconAlertCircle, IconBuildingStore } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Form, Input, Spinner } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { type Control, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { orpc } from '@/lib/orpc';
import { connectAskAtom, erxesAddressAtom, setupAtom } from '@/store/connect.store';
import { readSetup, type Setup, setupProblem, typedAddress } from './setupLink';

/** A POS this device was connected to. */
export interface ConnectedPos {
  id: string;
  name: string;
}

const useConnect = (onConnected?: (pos: ConnectedPos) => void) => {
  const queryClient = useQueryClient();
  const setSetup = useSetAtom(setupAtom);
  const setAsk = useSetAtom(connectAskAtom);
  const setAddress = useSetAtom(erxesAddressAtom);

  return useMutation(
    orpc.configs.connect.mutationOptions({
      onSuccess: async (pos, { url }) => {
        setAddress(url);
        setAsk(null);
        onConnected?.(pos);
        await Promise.all(
          [orpc.configs.key(), orpc.sync.key()].map((queryKey) =>
            queryClient.invalidateQueries({ queryKey }),
          ),
        );
        setSetup(null);
      },
    }),
  );
};

type Connect = ReturnType<typeof useConnect>;

/** An address as a person reads it: without the https:// every one has. */
const shownAddress = (url: string) => url.replace('https://', '');

/** Whether no erxes answered the hub: nothing did, or not as erxes does. */
const isNotThere = (error: Error) =>
  error instanceof ORPCError &&
  (error.code === 'SERVICE_UNAVAILABLE' || error.code === 'BAD_GATEWAY');

/**
 * Why it didn't connect, or what it is doing: a store's whole catalog takes a while to come. An
 * address typed by hand is most likely what is wrong, so that comes before what the hub says.
 */
const Progress = ({ connect, typedUrl }: { connect: Connect; typedUrl?: string }) => {
  const { error } = connect;

  if (connect.isPending)
    return (
      <p role="status" className="text-center text-sm text-muted-foreground">
        Барааны жагсаалтыг татаж байна, түр хүлээнэ үү…
      </p>
    );

  if (!error) return null;

  return (
    <Alert variant="destructive">
      <IconAlertCircle aria-hidden />
      <Alert.Description>
        {typedUrl && isNotThere(error) && (
          <p className="wrap-anywhere">
            «{shownAddress(typedUrl)}» гэсэн хаягаа эхлээд шалгана уу: erxes дээр кодын яг доор
            байгаа хаягтай адил байх ёстой.
          </p>
        )}
        <p>{error.message}</p>
      </Alert.Description>
    </Alert>
  );
};

const ConnectLabel = ({ connect }: { connect: Connect }) => (
  <>
    {connect.isPending && <Spinner size="sm" />}
    {connect.isPending ? 'Холбож байна…' : 'Холбох'}
  </>
);

/** What a link was opened for: where it leads, and the button. It never connects by itself. */
const LinkConnect = ({ setup, connect }: { setup: Setup; connect: Connect }) => {
  const setSetup = useSetAtom(setupAtom);
  const setAsk = useSetAtom(connectAskAtom);

  const typeInstead = () => {
    setAsk('add');
    setSetup(null);
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3 rounded-lg border bg-muted px-4 py-3">
        <IconBuildingStore className="size-5 flex-none text-muted-foreground" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-semibold break-all">{shownAddress(setup.url)}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            Код: {setup.code.slice(0, 5)}-{setup.code.slice(5)}
          </p>
        </div>
      </div>
      <Progress connect={connect} />
      <Button
        size="lg"
        className="h-11"
        disabled={connect.isPending}
        onClick={() => connect.mutate(setup)}
      >
        <ConnectLabel connect={connect} />
      </Button>
      <Button variant="ghost" tone="muted" disabled={connect.isPending} onClick={typeInstead}>
        Өөр холбоос, код оруулах
      </Button>
    </div>
  );
};

const FormSchema = z
  .object({
    setup: z.string().superRefine((text, context) => {
      if (!readSetup(text)) context.addIssue({ code: 'custom', message: setupProblem(text) });
    }),
    address: z.string(),
  })
  .refine(
    ({ setup, address }) => readSetup(setup)?.url !== null || typedAddress(address) !== null,
    { path: ['address'], message: 'Хаягаа бүтнээр нь оруулна уу, жишээ нь retail.example.mn' },
  );

type Typed = z.infer<typeof FormSchema>;

/** What was typed, once it is a whole link, or a code with its address. */
const setupOf = ({ setup, address }: Typed): Setup | null => {
  const read = readSetup(setup);
  const url = read && (read.url ?? typedAddress(address));

  return read && url ? { url, code: read.code } : null;
};

const TypedField = ({
  control,
  name,
  label,
  placeholder,
  hint,
}: {
  control: Control<Typed>;
  name: keyof Typed;
  label: string;
  placeholder: string;
  hint?: string;
}) => (
  <Form.Field
    control={control}
    name={name}
    render={({ field }) => (
      <Form.Item>
        <Form.Label variant="plain">{label}</Form.Label>
        <Form.Control>
          <Input
            {...field}
            placeholder={placeholder}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-10"
          />
        </Form.Control>
        {hint && <Form.Description>{hint}</Form.Description>}
        <Form.Message />
      </Form.Item>
    )}
  />
);

/** One field for the whole link or the code; a bare code asks where the shop's erxes is too. */
const TypedConnect = ({ connect, hint }: { connect: Connect; hint?: string }) => {
  const address = useAtomValue(erxesAddressAtom);

  const form = useForm<Typed>({
    resolver: zodResolver(FormSchema),
    defaultValues: { setup: '', address },
  });

  const bareCode = readSetup(useWatch({ control: form.control, name: 'setup' }))?.url === null;

  const submit = (typed: Typed) => {
    const setup = setupOf(typed);

    if (setup) connect.mutate(setup);
  };

  return (
    <Form {...form}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
      >
        <TypedField
          control={form.control}
          name="setup"
          label="Холбоос эсвэл код"
          placeholder="K7QF3-MWX9P"
          hint={hint}
        />
        {bareCode && (
          <TypedField
            control={form.control}
            name="address"
            label="Хаяг"
            placeholder="retail.example.mn"
            hint="erxes дээр кодын яг доор байгаа"
          />
        )}
        <Progress connect={connect} typedUrl={bareCode ? connect.variables?.url : undefined} />
        <Button type="submit" size="lg" className="h-11" disabled={connect.isPending}>
          <ConnectLabel connect={connect} />
        </Button>
      </form>
    </Form>
  );
};

interface ConnectProps {
  /** What the field says under it, where nothing above it does. */
  hint?: string;
  onConnected?: (pos: ConnectedPos) => void;
}

const Connecting = ({
  setup,
  hint,
  onConnected,
}: ConnectProps & {
  setup: Setup | null;
}) => {
  const connect = useConnect(onConnected);

  return setup ? (
    <LinkConnect setup={setup} connect={connect} />
  ) : (
    <TypedConnect connect={connect} hint={hint} />
  );
};

/** Sets this device up as a till: with the link it was opened with, else with what is typed. */
export const ConnectForm = (props: ConnectProps) => {
  const setup = useAtomValue(setupAtom);

  // Another link starts over: why the last one was refused goes with it.
  return <Connecting key={setup?.code} setup={setup} {...props} />;
};
