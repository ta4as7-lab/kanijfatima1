import { DebtTransaction, Friend, HisabData } from '../types';
import {
  computeLoanTotals,
  daysBetween,
  getBazarExtraDebtSummary,
  getDebtTxRemaining,
  getTodayISO,
} from './bengali';
import {
  getCreditKind,
  getCreditRemaining,
  groupPartySettlementHistory,
  roundMoney,
} from './creditRecords';

export interface PartyDebtSummary {
  friend: Friend;
  isStore: boolean;
  net: number;
  pendingDays: number;
  activeTxs: DebtTransaction[];
  settledLoanTxs: DebtTransaction[];
  openCreditTxs: DebtTransaction[];
  oldestOpenCreditDate: string | null;
  partyHistoryRows: ReturnType<typeof groupPartySettlementHistory>;
  unsettledLoanTotal: number;
}

export interface OwedPartyBreakdown {
  friend: Friend;
  isStore: boolean;
  owedAmount: number;
  openCreditTxs: DebtTransaction[];
  unsettledLoanTotal: number;
  pendingDays: number;
}

export interface DebtClearSummary {
  totalOwed: number;
  partyOwedTotal: number;
  standaloneLoanOutstanding: number;
  owedParties: OwedPartyBreakdown[];
  largestOwedParty: OwedPartyBreakdown | null;
}

export function computePartySummaries(
  data: HisabData,
  today = getTodayISO()
): PartyDebtSummary[] {
  const friends = data.friends || [];
  const allTxs = data.debtTransactions || [];

  const friendMap = new Map<string, Friend>();
  const txsByFriend = new Map<string, DebtTransaction[]>();

  for (const f of friends) {
    friendMap.set(f.id, f);
    txsByFriend.set(f.id, []);
  }

  for (const tx of allTxs) {
    const list = txsByFriend.get(tx.friendId);
    if (list) {
      list.push(tx);
    }
  }

  return friends.map((friend) => {
    const txs = (txsByFriend.get(friend.id) || []).sort(
      (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt
    );

    let net = 0;
    for (const tx of txs) {
      if (tx.isLoanExpense) {
        net -= getDebtTxRemaining(tx);
      } else if (tx.isBazarExtra) {
        net += getBazarExtraDebtSummary(tx).remaining;
      } else if (tx.type === 'gave') {
        net += tx.amount;
      } else if (tx.type === 'repayment_paid') {
        net += tx.amount + (tx.discountAmount || 0);
      } else {
        net -= tx.amount;
      }
    }
    net = roundMoney(net);

    let pendingDays = 0;
    if (net !== 0 && txs.length > 0) {
      let running = 0;
      let oldestRelevantDate = txs[txs.length - 1].date;
      for (let i = txs.length - 1; i >= 0; i--) {
        const tx = txs[i];
        const delta = tx.isLoanExpense
          ? -getDebtTxRemaining(tx)
          : tx.isBazarExtra
            ? getBazarExtraDebtSummary(tx).remaining
            : tx.type === 'gave'
              ? tx.amount
              : tx.type === 'repayment_paid'
                ? tx.amount + (tx.discountAmount || 0)
                : -tx.amount;
        if (delta === 0) continue;
        running += delta;
        oldestRelevantDate = tx.date;
        if (Math.sign(running) === Math.sign(net) && Math.abs(running) >= Math.abs(net)) {
          break;
        }
      }
      pendingDays = daysBetween(oldestRelevantDate, today);
    }

    const activeTxs = [...txs]
      .filter((tx) => {
        if (tx.isLoanExpense) return getDebtTxRemaining(tx) > 0;
        if (tx.isBazarExtra) return getBazarExtraDebtSummary(tx).remaining > 0;
        return true;
      })
      .reverse();

    const settledLoanTxs = [...txs]
      .filter(
        (tx) =>
          (Boolean(tx.isLoanExpense) && getDebtTxRemaining(tx) === 0) ||
          (Boolean(tx.isBazarExtra) && getBazarExtraDebtSummary(tx).remaining === 0)
      )
      .reverse();

    const openCreditTxs = txs.filter(
      (tx) => tx.isLoanExpense && getCreditRemaining(tx) > 0
    );

    const isStore =
      friend.partyType === 'store' ||
      txs.some((tx) => tx.isLoanExpense && getCreditKind(tx, friendMap) === 'store_credit');

    const oldestOpenCreditDate =
      openCreditTxs.length > 0
        ? openCreditTxs.map((t) => t.date).sort()[0]
        : null;

    const partyHistoryRows = groupPartySettlementHistory(txs);

    const unsettledLoanTotal = roundMoney(
      openCreditTxs.reduce((sum, tx) => sum + getCreditRemaining(tx), 0)
    );

    return {
      friend,
      isStore,
      net,
      pendingDays,
      activeTxs,
      settledLoanTxs,
      openCreditTxs,
      oldestOpenCreditDate,
      partyHistoryRows,
      unsettledLoanTotal,
    };
  });
}

export function computeDebtDirectionTotals(summaries: PartyDebtSummary[]): {
  willReceive: number;
  willPay: number;
} {
  let willReceive = 0;
  let willPay = 0;
  for (const s of summaries) {
    if (s.net > 0) willReceive += s.net;
    else if (s.net < 0) willPay += Math.abs(s.net);
  }
  return {
    willReceive: roundMoney(willReceive),
    willPay: roundMoney(willPay),
  };
}

export function computeOwedByParty(
  data: HisabData,
  today = getTodayISO()
): OwedPartyBreakdown[] {
  const summaries = computePartySummaries(data, today);
  return summaries
    .filter((s) => s.net < 0)
    .map((s) => ({
      friend: s.friend,
      isStore: s.isStore,
      owedAmount: roundMoney(Math.abs(s.net)),
      openCreditTxs: s.openCreditTxs,
      unsettledLoanTotal: s.unsettledLoanTotal,
      pendingDays: s.pendingDays,
    }))
    .sort((a, b) => {
      if (b.owedAmount !== a.owedAmount) return b.owedAmount - a.owedAmount;
      if (b.openCreditTxs.length !== a.openCreditTxs.length) {
        return b.openCreditTxs.length - a.openCreditTxs.length;
      }
      if (b.pendingDays !== a.pendingDays) return b.pendingDays - a.pendingDays;
      return a.friend.name.localeCompare(b.friend.name);
    });
}

export function computeDebtClearSummary(
  data: HisabData,
  today = getTodayISO()
): DebtClearSummary {
  const owedParties = computeOwedByParty(data, today);
  const partyOwedTotal = roundMoney(
    owedParties.reduce((sum, item) => sum + item.owedAmount, 0)
  );
  const standaloneLoanOutstanding = computeLoanTotals(data).totalOutstanding;
  const totalOwed = roundMoney(partyOwedTotal + standaloneLoanOutstanding);

  return {
    totalOwed,
    partyOwedTotal,
    standaloneLoanOutstanding,
    owedParties,
    largestOwedParty: owedParties[0] || null,
  };
}

export function computeTotalOwed(
  data: HisabData,
  today = getTodayISO()
): number {
  return computeDebtClearSummary(data, today).totalOwed;
}
