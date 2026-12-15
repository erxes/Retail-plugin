import { IconClockCheck } from '@tabler/icons-react';
import { PageContainer } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { useNavigate } from 'react-router';
import { TillPageHeader } from '@/modules/header/TillPageHeader';
import { CoverRecordBody, NEW_COVER, useCoverTitle } from './CoverRecord';

export const CoverDetailPage = () => {
  const navigate = useNavigate();
  const [id] = useQueryState('id');
  const coverId = id || NEW_COVER;
  const { title, status } = useCoverTitle(coverId);

  return (
    <PageContainer>
      <TillPageHeader
        items={[
          { label: 'Хаалт', icon: IconClockCheck, to: '/cover' },
          { label: title, to: `/cover/detail?id=${coverId}` },
        ]}
      >
        {status}
      </TillPageHeader>
      <div className="flex min-h-0 flex-auto overflow-hidden bg-background">
        <CoverRecordBody key={coverId} id={coverId} isPage onDone={() => void navigate('/cover')} />
      </div>
    </PageContainer>
  );
};
