import { useQuery } from '@tanstack/react-query';
import { isTablet, type TillApp } from '@/device/tillApp';

/** The printers the device knows now; on Android asking for them asks for Bluetooth too. */
export const usePrinters = (app: TillApp) =>
  useQuery({ queryKey: ['printers'], queryFn: app.printers, retry: false });

export const NETWORK_PRINTER = 'Сүлжээний принтер (IP хаягаар)';

const TABLETS = {
  // Android gives the app only the printers it may see.
  android: {
    ownWay: 'Android-ийн хэвлэх цонх',
    hint: 'Bluetooth принтер алга бол төхөөрөмжийнхөө тохиргооноос холбоод, erxes POS аппад «Ойролцоох төхөөрөмж» зөвшөөрөл өгнө үү.',
    finds: true,
  },
  ios: {
    ownWay: 'iPad-ийн хэвлэх цонх (AirPrint)',
    hint: 'iPad нь Bluetooth, USB принтер дээр хэвлэхгүй. Wi-Fi эсвэл сүлжээний кабельтай баримтын принтер хэрэгтэй.',
    finds: false,
  },
};

const COMPUTER = {
  ownWay: 'Компьютерын үндсэн принтер',
  hint: 'Компьютерт суулгасан принтерүүд',
  finds: true,
};

/**
 * How the till's device prints: what its own way is called, which printers it can use, and whether
 * it finds them itself.
 */
export const printingOn = ({ platform }: TillApp) =>
  isTablet(platform) ? TABLETS[platform] : COMPUTER;
