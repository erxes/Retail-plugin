import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Form, Input, Spinner, toast } from 'erxes-ui';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { orpc } from '@/lib/orpc';
import { AuthShell } from './components/AuthShell';

export const INIT_HINT =
  'erxes-ийн Retail › Агуулах, дэлгүүр хуудаснаас энэ дэлгүүрийн картыг нээгээд «Касс» хэсгээс токеныг нь авч энд оруулна уу.';

const FormSchema = z.object({
  token: z.string({ error: 'Токеноо оруулна уу.' }).min(8, 'Токен хэт богино байна.'),
});

export const TokenForm = ({
  onAdded,
}: {
  onAdded?: (pos: { id: string; name: string }) => void;
}) => {
  const queryClient = useQueryClient();
  const form = useForm<z.infer<typeof FormSchema>>({ resolver: zodResolver(FormSchema) });

  const configsFetch = useMutation(
    orpc.configs.fetch.mutationOptions({
      onError: (error) => toast({ description: error.message, variant: 'destructive' }),
      onSuccess: async (pos) => {
        await queryClient.invalidateQueries({ queryKey: orpc.configs.key() });
        onAdded?.(pos);
      },
    }),
  );

  return (
    <Form {...form}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => void form.handleSubmit((data) => configsFetch.mutate(data))(event)}
      >
        <Form.Field
          control={form.control}
          name="token"
          render={({ field }) => (
            <Form.Item>
              <Form.Label variant="plain">Токен</Form.Label>
              <Form.Control>
                <Input
                  placeholder="token"
                  autoComplete="off"
                  {...field}
                  value={field.value ?? ''}
                />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
        <Button type="submit" size="lg" disabled={configsFetch.isPending}>
          {configsFetch.isPending && <Spinner size="sm" />}
          Холбох
        </Button>
      </form>
    </Form>
  );
};

export const ConfigsFetch = () => (
  <AuthShell title="Кассаа холбох" description={INIT_HINT}>
    <TokenForm />
  </AuthShell>
);
