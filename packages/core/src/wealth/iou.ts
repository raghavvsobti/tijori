import { subtract, sum, type Money } from '../money/money';
import type { IsoDate } from '../ledger/types';

export interface Iou {
  money: Money;
  payments: Money[];
  dueOn?: IsoDate;
}

export const outstanding = (iou: Iou): Money => subtract(iou.money, sum(iou.payments, iou.money.currency));

export const isOverdue = (iou: Iou, today: IsoDate): boolean => !!iou.dueOn && iou.dueOn < today && outstanding(iou).minor > 0;
