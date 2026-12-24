import { toast } from 'erxes-ui';
import type { PrintProblem } from '@/device/tillApp';

/** What each problem is and what to do about it, in the cashier's words. */
const WORDS: Record<PrintProblem, { title: string; toDo: string }> = {
  'no-printer': {
    title: 'Принтер олдсонгүй',
    toDo: 'Принтерээ асааж холбоод, «Тохиргоо › Төхөөрөмж» хэсгээс сонгоно уу.',
  },
  'no-permission': {
    title: 'Принтер ашиглах зөвшөөрөл алга',
    toDo: 'Дахин хэвлээд «Зөвшөөрөх» дарна уу. Асуухгүй бол төхөөрөмжийнхөө тохиргооноос erxes POS аппад зөвшөөрөл өгнө үү.',
  },
  unreachable: {
    title: 'Принтер хариу өгөхгүй байна',
    toDo: 'Асаалттай, ойрхон, сүлжээндээ холбогдсон эсэхийг шалгаад дахин хэвлэнэ үү.',
  },
  failed: {
    title: 'Хэвлэж чадсангүй',
    toDo: 'Цаас дууссан, эсвэл принтерийн таг онгорхой эсэхийг шалгаад дахин хэвлэнэ үү.',
  },
};

/** Tells the cashier what went wrong, and where the same paper can be printed again. */
export const tellProblem = (problem: PrintProblem, again?: string) => {
  const { title, toDo } = WORDS[problem];

  toast({ variant: 'destructive', title, description: [toDo, again].filter(Boolean).join(' ') });
};

/** Tells the cashier that closing the printers printed nothing, and where the paper can be had later. */
export const tellNotPrinted = (again?: string) => toast({ title: 'Хэвлээгүй', description: again });
