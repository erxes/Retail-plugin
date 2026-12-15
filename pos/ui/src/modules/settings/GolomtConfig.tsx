import { IconDeviceFloppy } from '@tabler/icons-react';
import { Button, Form, Input, toast } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useForm } from 'react-hook-form';
import { golomtIdAtom, golomtPortNoAtom } from '@/store/ui.store';

interface GolomtValues {
  terminalId: string;
  portNo: string;
}

export const GolomtConfig = () => {
  const [terminalId, saveId] = useAtom(golomtIdAtom);
  const [portNo, savePort] = useAtom(golomtPortNoAtom);
  const form = useForm<GolomtValues>({ values: { terminalId, portNo } });

  const save = (values: GolomtValues) => {
    const saved = { terminalId: values.terminalId.trim(), portNo: values.portNo.trim() };

    saveId(saved.terminalId);
    savePort(saved.portNo);
    form.reset(saved);
    toast({ variant: 'success', title: 'Амжилттай хадгаллаа' });
  };

  return (
    <Form {...form}>
      <form onSubmit={(event) => void form.handleSubmit(save)(event)}>
        <Form.Section title="Голомт банк" description="Картын терминалын ID болон холболтын порт">
          <div className="grid gap-4 sm:grid-cols-2">
            <Form.Field
              control={form.control}
              name="terminalId"
              rules={{ validate: (value) => value.trim() !== '' || 'Терминалын ID оруулна уу' }}
              render={({ field }) => (
                <Form.Item>
                  <Form.Label required>Терминалын ID</Form.Label>
                  <Form.Control>
                    <Input {...field} placeholder="Терминалын ID" />
                  </Form.Control>
                  <Form.Message />
                </Form.Item>
              )}
            />
            <Form.Field
              control={form.control}
              name="portNo"
              render={({ field }) => (
                <Form.Item>
                  <Form.Label>Порт</Form.Label>
                  <Form.Control>
                    <Input {...field} placeholder="Терминалын dev-PORT" />
                  </Form.Control>
                  <Form.Message />
                </Form.Item>
              )}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={!form.formState.isDirty}>
              <IconDeviceFloppy aria-hidden />
              Хадгалах
            </Button>
          </div>
        </Form.Section>
      </form>
    </Form>
  );
};
