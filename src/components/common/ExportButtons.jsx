import { FileSpreadsheet, FileText } from 'lucide-react';
import { exportExcel, exportPdf } from '../../utils/exporters';
import { attempt } from '../../utils/notify';
import { Button } from './ui';

export default function ExportButtons({ build, disabled }) {
  return (
    <>
      <Button variant="ghost" disabled={disabled} onClick={() => attempt(() => exportPdf(build()), 'PDF created')}><FileText className="h-4 w-4" />PDF</Button>
      <Button variant="ghost" disabled={disabled} onClick={() => attempt(() => exportExcel(build()), 'Excel created')}><FileSpreadsheet className="h-4 w-4" />Excel</Button>
    </>
  );
}
