import { IconPrinter } from '@tabler/icons-react';
import { Button, cn } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { formatDate } from '@/lib/dates';
import { formatNum, toMajor } from '@/lib/money';
import type { ReportPart } from '@/lib/types';
import { paymentLabel } from '@/modules/payment/labels';
import { PrintPortal } from '@/modules/receipt/PrintPortal';
import { cashierName, categoryName, productLabel } from './reportTotals';

type Category = ReportPart['categories'][number];

type Product = Category['products'][number];

const useMoney = () => {
  const { currency } = useConfig();

  return (amount: number) => formatNum(toMajor(amount, currency));
};

const Row = ({
  label,
  value,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
}) => (
  <div className={cn('report-print__row', className)}>
    <span>{label}</span>
    <span className="report-print__value">{value}</span>
  </div>
);

const Divider = () => <div className="report-print__divider" />;

const Payments = ({ amounts }: { amounts: ReportPart['amounts'] }) => {
  const { config } = useConfig();
  const money = useMoney();

  return (
    <section className="report-print__section">
      <div className="report-print__section-title">Төлбөр</div>
      <Row label="Бэлнээр" value={money(amounts.cashAmount)} />
      <Row label="Цахимаар" value={money(amounts.mobileAmount)} />
      {amounts.byType.map(({ type, amount }) => (
        <Row key={type} label={paymentLabel(config, type)} value={money(amount)} />
      ))}
      <Row
        label="Нийт дүн"
        value={money(amounts.totalAmount)}
        className="report-print__row--total"
      />
      <Row label="Баримтын тоо" value={formatNum(amounts.count)} />
    </section>
  );
};

const ProductLine = ({ product }: { product: Product }) => {
  const money = useMoney();

  return (
    <div className="report-print__product">
      <Row label={productLabel(product)} value={money(product.totalAmount)} />
      <div className="report-print__muted">
        {money(product.unitPrice)} × {formatNum(product.count)}
      </div>
    </div>
  );
};

const CategorySection = ({ category }: { category: Category }) => {
  const money = useMoney();
  const count = category.products.reduce((sum, product) => sum + product.count, 0);
  const total = category.products.reduce((sum, product) => sum + product.totalAmount, 0);

  return (
    <section className="report-print__category">
      <Row
        label={categoryName(category.name) || 'Бусад'}
        value={`${formatNum(count)} ш`}
        className="report-print__category-head"
      />
      {category.products.map((product) => (
        <ProductLine key={product.productId} product={product} />
      ))}
      <Row label="Дүн" value={money(total)} className="report-print__category-total" />
    </section>
  );
};

const CashierPart = ({ part }: { part: ReportPart }) => {
  const { config } = useConfig();

  return (
    <div className="report-print__user">
      <Divider />
      <Row
        label="Ажилтан"
        value={cashierName(config, part.userId)}
        className="report-print__person"
      />
      <Payments amounts={part.amounts} />
      {part.categories.length > 0 && (
        <>
          <Divider />
          <div className="report-print__section-title">Борлуулсан бараа</div>
          {part.categories.map((category) => (
            <CategorySection key={category.categoryId} category={category} />
          ))}
        </>
      )}
    </div>
  );
};

const Signatures = () => (
  <footer className="report-print__signatures">
    {['Хүлээлгэн өгсөн', 'Хүлээн авсан'].map((role) => (
      <div key={role} className="report-print__sign">
        <span>{role}</span>
        <span className="report-print__sign-line" />
      </div>
    ))}
  </footer>
);

const ReportPaper = ({ report, from, to }: { report: ReportPart[]; from: Date; to: Date }) => {
  const { config } = useConfig();
  const brand = config.pos.name.trim();

  return (
    <div className="report-print">
      <header className="report-print__header">
        {Boolean(brand) && <div className="report-print__brand">{brand}</div>}
        <div className="report-print__title">Өдрийн тайлан</div>
      </header>
      <div className="report-print__meta">
        <Row label="Эхлэх" value={formatDate(from)} />
        <Row label="Дуусах" value={formatDate(to)} />
        <Row label="Хэвлэсэн" value={formatDate(new Date())} />
      </div>
      {report.map((part) => (
        <CashierPart key={part.userId} part={part} />
      ))}
      <Divider />
      <Signatures />
    </div>
  );
};

export const ReportReceipt = ({
  report,
  from,
  to,
}: {
  report: ReportPart[];
  from: Date;
  to: Date;
}) => {
  const [printing, setPrinting] = useState(false);

  return (
    <div className="flex w-(--thermal-preview-paper-width) flex-col gap-3">
      <div className="report-preview__paper border shadow-xs">
        <ReportPaper report={report} from={from} to={to} />
      </div>
      <Button size="lg" className="w-full" disabled={printing} onClick={() => setPrinting(true)}>
        <IconPrinter />
        Хэвлэх
      </Button>
      {printing && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <ReportPaper report={report} from={from} to={to} />
        </PrintPortal>
      )}
    </div>
  );
};
