import { zodResolver } from '@hookform/resolvers/zod';
import { IconAlertCircle, IconEye, IconEyeOff } from '@tabler/icons-react';
import { Alert, Button, Form, Input, InputGroup, Spinner } from 'erxes-ui';
import { type ComponentProps, useEffect, useState } from 'react';
import { type ControllerRenderProps, useForm } from 'react-hook-form';
import { z } from 'zod';

const PASSWORD_REVEAL_TIMEOUT = 10_000;

const FormSchema = z.object({
  email: z.string().trim().min(1, 'Имэйлээ оруулна уу.').pipe(z.email('Зөв имэйл оруулна уу.')),
  password: z
    .string()
    .min(1, 'Кассын нууц үгээ оруулна уу.')
    .min(8, 'Кассын нууц үг 8-аас доошгүй тэмдэгт.'),
});

export type LoginValues = z.infer<typeof FormSchema>;

const PasswordInput = ({
  field,
  ...controlProps
}: { field: ControllerRenderProps<LoginValues, 'password'> } & Pick<
  ComponentProps<'input'>,
  'id' | 'aria-describedby' | 'aria-invalid'
>) => {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!shown) return undefined;

    const timer = setTimeout(() => setShown(false), PASSWORD_REVEAL_TIMEOUT);

    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <InputGroup>
      <InputGroup.Input
        {...controlProps}
        {...field}
        type={shown ? 'text' : 'password'}
        autoComplete="current-password"
        required
      />
      <InputGroup.Addon align="end">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          tone="muted"
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? 'Нууц үгийг нуух' : 'Нууц үгийг харуулах'}
          className="size-6"
        >
          {shown ? <IconEyeOff /> : <IconEye />}
        </Button>
      </InputGroup.Addon>
    </InputGroup>
  );
};

/** The cashier's email and till password. On another device it is there before the POS's config is. */
export const LoginForm = ({
  loading = false,
  error,
  login,
}: {
  loading?: boolean;
  error?: string;
  login: (values: LoginValues) => void;
}) => {
  const form = useForm<LoginValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = (values: LoginValues) => {
    if (!loading) login(values);
  };

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
        className="grid gap-6"
      >
        <Form.Field
          control={form.control}
          name="email"
          render={({ field }) => (
            <Form.Item>
              <Form.Label variant="plain">Имэйл</Form.Label>
              <Form.Control>
                <Input
                  {...field}
                  type="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
        <Form.Field
          control={form.control}
          name="password"
          render={({ field }) => (
            <Form.Item>
              <Form.Label variant="plain">Кассын нууц үг</Form.Label>
              <Form.Control>
                <PasswordInput field={field} />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
        {error && (
          <Alert variant="destructive">
            <IconAlertCircle aria-hidden />
            <Alert.Description>{error}</Alert.Description>
          </Alert>
        )}
        <Button type="submit" size="lg" disabled={loading}>
          {loading && <Spinner size="sm" />}
          {loading ? 'Нэвтэрч байна…' : 'Нэвтрэх'}
        </Button>
      </form>
    </Form>
  );
};
