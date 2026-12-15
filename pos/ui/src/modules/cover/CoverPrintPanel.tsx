import { IconPrinter } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { orpc } from '@/lib/orpc';
import { PrintPortal } from '@/modules/receipt/PrintPortal';
import { SidePanelHeader } from '@/modules/records/SidePanel';
import { CoverReceipt } from './CoverReceipt';

export const CoverPrintPanel = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const [printing, setPrinting] = useState(false);
  const { data: cover, error } = useQuery(orpc.covers.detail.queryOptions({ input: { id } }));

  return (
    <>
      <SidePanelHeader icon={IconPrinter} title="Хаалтын баримт" onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto bg-sidebar px-4 py-6">
        {error && (
          <p role="alert" className="text-center text-sm text-destructive-text">
            {error.message}
          </p>
        )}
        {!error && (
          <div className="report-preview__paper mx-auto w-fit p-2 shadow-sm">
            {cover ? (
              <CoverReceipt cover={cover} />
            ) : (
              <Skeleton className="h-96 w-(--thermal-paper-width)" />
            )}
          </div>
        )}
      </div>
      <div className="flex h-14 flex-none items-center justify-end gap-2 border-t bg-background px-5">
        <Button variant="outline" onClick={onClose}>
          Болих
        </Button>
        <Button disabled={!cover} onClick={() => setPrinting(true)}>
          <IconPrinter />
          Хэвлэх
        </Button>
      </div>
      {printing && cover && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <CoverReceipt cover={cover} />
        </PrintPortal>
      )}
    </>
  );
};
