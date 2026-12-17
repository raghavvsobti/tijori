import type { IsoDate } from '@tijori/core';
import { checkAll, todaysTechs } from './guidance';
import { exportFileName, holdingLines, investmentWorkbook } from './invest-export';
import { depositProgress, type Deposit, type Sip, type Stock } from './investments';
import { shareBytes } from './report-files';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Makes the Excel file of all investments and opens the share sheet. Adds today's price trend when AI guidance ran today. */
export async function shareInvestments(stocks: readonly Stock[], sips: readonly Sip[], deposits: readonly Deposit[], today: IsoDate): Promise<void> {
  // Matured deposits that did not renew are gone from the bank, so they stay out of the file.
  const running = deposits.filter((d) => depositProgress(d, today).daysLeft >= 0 || d.autoRenew);
  const techs = todaysTechs(today);
  const checks = techs
    ? checkAll(
        holdingLines(stocks, sips).map((r) => ({ id: r.id, kind: r.kind, name: r.name, ...(r.kind === 'stock' ? { symbol: r.code } : {}), currency: r.currency, valueMinor: r.current, investedMinor: r.invested })),
        techs,
      )
    : null;
  await shareBytes(exportFileName(today), investmentWorkbook({ stocks, sips, deposits: running, checks, today }), XLSX_MIME);
}
