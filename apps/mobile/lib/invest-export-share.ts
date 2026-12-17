import type { IsoDate } from '@tijori/core';
import type { OtherAsset, Property } from './assets';
import { checkAll, todaysTechs } from './guidance';
import { exportFileName, holdingLines, investmentWorkbook, type ExportKind } from './invest-export';
import { depositProgress, type Deposit, type Sip, type Stock } from './investments';
import { shareBytes } from './report-files';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface ShareInput {
  stocks: readonly Stock[];
  sips: readonly Sip[];
  deposits: readonly Deposit[];
  properties: readonly Property[];
  assets: readonly OtherAsset[];
  kinds: readonly ExportKind[];
  today: IsoDate;
}

/** Makes the Excel file of the picked investments and opens the share sheet. Adds today's price trend when AI guidance ran today. */
export async function shareInvestments(x: ShareInput): Promise<void> {
  // Matured deposits that did not renew are gone from the bank, so they stay out of the file.
  const deposits = x.deposits.filter((d) => depositProgress(d, x.today).daysLeft >= 0 || d.autoRenew);
  const techs = todaysTechs(x.today);
  const checks = techs
    ? checkAll(
        holdingLines(x.stocks, x.sips).map((r) => ({ id: r.id, kind: r.kind, name: r.name, ...(r.kind === 'stock' ? { symbol: r.code } : {}), currency: r.currency, valueMinor: r.current, investedMinor: r.invested })),
        techs,
      )
    : null;
  await shareBytes(exportFileName(x.today), investmentWorkbook({ ...x, deposits, checks }), XLSX_MIME);
}
