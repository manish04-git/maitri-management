import { arrears } from '../shared/finance.js';

export const rdPlan = (a) => ({
  totalPaise: a.installmentPaise * a.installments, installmentPaise: a.installmentPaise, installments: a.installments,
  frequency: a.frequency, startDate: a.openedOn, paidPaise: a.collectedPaise,
});
export const rdArrears = (account, asOf) => arrears(rdPlan(account), asOf);
