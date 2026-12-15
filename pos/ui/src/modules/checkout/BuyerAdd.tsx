import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Form, Input, Spinner, toast } from 'erxes-ui';
import { type Control, useForm } from 'react-hook-form';
import { z } from 'zod';
import { orpc } from '@/lib/orpc';
import type { Buyer } from '@/store/order.store';

const PHONE = /^\+?[0-9\s-]{6,20}$/;

const FormSchema = z
  .object({
    lastName: z.string().trim(),
    firstName: z.string().trim().min(1, 'Нэрээ оруулна уу'),
    primaryPhone: z
      .string()
      .trim()
      .refine((phone) => !phone || PHONE.test(phone), 'Утасны дугаар буруу байна'),
    primaryEmail: z
      .string()
      .trim()
      .refine((email) => !email || z.email().safeParse(email).success, 'Имэйл буруу байна'),
  })
  .refine((values) => Boolean(values.primaryPhone || values.primaryEmail), {
    message: 'Утас эсвэл имэйлээ оруулна уу',
    path: ['primaryPhone'],
  });

type Values = z.infer<typeof FormSchema>;

const prefill = (search: string): Values => {
  const value = search.trim();
  const empty = { lastName: '', firstName: '', primaryPhone: '', primaryEmail: '' };

  if (value.includes('@')) return { ...empty, primaryEmail: value };

  if (PHONE.test(value)) return { ...empty, primaryPhone: value };

  return { ...empty, firstName: value };
};

const Field = ({
  control,
  name,
  label,
  type,
}: {
  control: Control<Values>;
  name: keyof Values;
  label: string;
  type?: string;
}) => (
  <Form.Field
    control={control}
    name={name}
    render={({ field }) => (
      <Form.Item>
        <Form.Label>{label}</Form.Label>
        <Form.Control>
          <Input variant="bordered" type={type} {...field} />
        </Form.Control>
        <Form.Message />
      </Form.Item>
    )}
  />
);

const BuyerAddForm = ({
  search,
  onAdded,
  onClose,
}: {
  search: string;
  onAdded: (buyer: Buyer) => void;
  onClose: () => void;
}) => {
  const form = useForm<Values>({
    resolver: zodResolver(FormSchema),
    defaultValues: prefill(search),
  });

  const create = useMutation(
    orpc.buyers.create.mutationOptions({
      onSuccess: (buyer) => {
        toast({ variant: 'success', description: 'Хэрэглэгч бүртгэгдлээ' });
        onAdded(buyer);
      },
      onError: ({ message }) => toast({ variant: 'destructive', description: message }),
    }),
  );

  const submit = ({ firstName, lastName, primaryPhone, primaryEmail }: Values) =>
    create.mutate({
      firstName,
      lastName: lastName || undefined,
      primaryPhone: primaryPhone || undefined,
      primaryEmail: primaryEmail || undefined,
    });

  return (
    <Form {...form}>
      <form
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        className="flex flex-col gap-3"
        noValidate
      >
        <div className="grid grid-cols-2 gap-3">
          <Field control={form.control} name="lastName" label="Овог" />
          <Field control={form.control} name="firstName" label="Нэр" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field control={form.control} name="primaryPhone" label="Утас" type="tel" />
          <Field control={form.control} name="primaryEmail" label="Имэйл" type="email" />
        </div>
        <Dialog.Footer>
          <Button type="button" variant="ghost" onClick={onClose}>
            Болих
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending && <Spinner size="sm" />}
            Бүртгэх
          </Button>
        </Dialog.Footer>
      </form>
    </Form>
  );
};

export const BuyerAdd = ({
  search,
  onAdded,
  onClose,
}: {
  search: string | null;
  onAdded: (buyer: Buyer) => void;
  onClose: () => void;
}) => (
  <Dialog open={search !== null} onOpenChange={(open) => !open && onClose()}>
    <Dialog.Content className="max-w-2xl" finalFocus={false}>
      <Dialog.Header>
        <Dialog.Title>Хэрэглэгч нэмэх</Dialog.Title>
      </Dialog.Header>
      {search !== null && <BuyerAddForm search={search} onAdded={onAdded} onClose={onClose} />}
    </Dialog.Content>
  </Dialog>
);
