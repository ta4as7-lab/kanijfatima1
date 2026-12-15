import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashOrReserveAccountId,
  DebtPaymentSplitPart,
  HisabData,
  IncomeEntry,
  ReserveAccountId,
} from '../types';
import {
  ACCOUNT_DOT_BG,
  computeSpendableTotal,
  formatBengaliDate,
  formatBengaliMonthYear,
  formatTaka,
  getAccountLabel,
  getCurrentMonthKey,
  getDebtTxExtraCash,
  getMonthKeyFromDate,
  getNextMonthKey,
  getPrevMonthKey,
  isCashOrReserveAccount,
  normalizeCategoryId,
  roundMoney,
} from '../utils/bengali';
import {
  getIncomeSourceLabel,
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
  normalizeIncomeSource,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { formatDebtSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import { getCreditKind, summarizePartsByAccount } from '../utils/creditRecords';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { computeMonthBalances } from '../utils/balanceCarryForward';
import { getIncomeSystemLinkInfo } from '../utils/estimatedLinks';

interface AccountHistoryModalProps {
  isOpen: boolean;
  initialAccount: AccountId | ReserveAccountId | 'all';
  initialMonth?: string;
  data: HisabData;
  balances: Record<AccountId | ReserveAccountId, number>;
  onClose: () => void;
  onDeleteTransfer: (id: string) => void;
  onEditIncome?: (entry: IncomeEntry) => void;
  onDeleteIncome?: (id: string) => void;
}

interface UnifiedAccountTx {
  id: string;
  date: string;
  createdAt: number;
  title: string;
  subtitle: string;
  amount: number;
  direction: 'in' | 'out';
  account: AccountId | ReserveAccountId;
  settlementCashAccount?: CashOrReserveAccountId;
  kind: 'income' | 'expense' | 'transfer' | 'debt' | 'loan' | 'savings';
  rawTransferId?: string;
  rawIncome?: IncomeEntry;
  isSystemLinkedIncome?: boolean;
  isDebtLinked?: boolean;
  isLoanLinked?: boolean;
  isLoanRepaidTag?: boolean;
  splitGroupKey?: string;
  splitHintParts?: DebtPaymentSplitPart[];
}

export const AccountHistoryModal: React.FC<AccountHistoryModalProps> = ({
  isOpen,
  initialAccount,
  initialMonth,
  data,
  balances,
  onClose,
  onDeleteTransfer,
  onEditIncome,
  onDeleteIncome,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const [filterAccount, setFilterAccount] = useState<AccountId | ReserveAccountId | 'all'>(initialAccount);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => initialMonth || getCurrentMonthKey());
  const [expandedSplitIds, setExpandedSplitIds] = useState<Record<string, boolean>>({});

  React.useEffect(() => {
    if (isOpen) {
      setFilterAccount(initialAccount);
      if (initialMonth) setSelectedMonth(initialMonth);
      setExpandedSplitIds({});
    }
  }, [isOpen, initialAccount, initialMonth]);


  useDialogBackAndCooldown(isOpen, onClose, true);

  const transactions = useMemo(() => {
    const friendMap = new Map(data.friends.map((f) => [f.id, f.name]));
    const friendObjMap = new Map(data.friends.map((f) => [f.id, f]));
    const loanMap = new Map((data.loans || []).map((l) => [l.id, l]));
    const debtTxMap = new Map(data.debtTransactions.map((t) => [t.id, t]));
    const expenseIds = new Set(data.expenses.map((e) => e.id));
    const incomeIds = new Set(data.incomes.map((i) => i.id));
    const goalMap = new Map((data.savingsGoals || []).map((g) => [g.id, g.name]));

    // Precompute split summaries by batchId / splitGroupId / bazar splitGroupId
    const batchPartsMap = new Map<string, DebtPaymentSplitPart[]>();
    const debtGroupPartsMap = new Map<string, DebtPaymentSplitPart[]>();
    const bazarGroupPartsMap = new Map<string, DebtPaymentSplitPart[]>();
    const batchRawParts = new Map<string, Array<{ account: CashOrReserveAccountId; amount: number }>>();
    const debtGroupRawParts = new Map<string, Array<{ account: CashOrReserveAccountId; amount: number }>>();

    for (const tx of data.debtTransactions) {
      if (tx.splitGroupId) {
        const arr = debtGroupRawParts.get(tx.splitGroupId) || [];
        arr.push({ account: tx.account || 'cash', amount: tx.amount });
        debtGroupRawParts.set(tx.splitGroupId, arr);
      }
      for (const st of tx.settlements || []) {
        if (st.batchId) {
          const arr = batchRawParts.get(st.batchId) || [];
          arr.push({ account: st.account, amount: st.amount });
          batchRawParts.set(st.batchId, arr);
        }
      }
      if (tx.bazarResolutions && tx.bazarResolutions.length > 0) {
        const bazarRaw = new Map<string, Array<{ account: CashOrReserveAccountId; amount: number }>>();
        for (const res of tx.bazarResolutions) {
          if (res.splitGroupId && res.kind === 'receive' && res.account) {
            const arr = bazarRaw.get(res.splitGroupId) || [];
            arr.push({ account: res.account, amount: res.amount });
            bazarRaw.set(res.splitGroupId, arr);
          }
        }
        for (const [gid, arr] of bazarRaw.entries()) {
          if (arr.length >= 2) {
            bazarGroupPartsMap.set(gid, summarizePartsByAccount(arr));
          }
        }
      }
    }
    for (const [bId, arr] of batchRawParts.entries()) {
      if (arr.length >= 2) {
        batchPartsMap.set(bId, summarizePartsByAccount(arr));
      }
    }
    for (const [gid, arr] of debtGroupRawParts.entries()) {
      if (arr.length >= 2) {
        debtGroupPartsMap.set(gid, summarizePartsByAccount(arr));
      }
    }

    const items: UnifiedAccountTx[] = [];

    // 1. Incomes (cash accounts only)
    for (const inc of data.incomes) {
      const acc = inc.account || 'cash';
      if (filterAccount !== 'all' && acc !== filterAccount) continue;
      const sourceLabel = getIncomeSourceLabel(inc.source, lang);
      const normSrc = normalizeIncomeSource(inc.source);
      const sysLink = getIncomeSystemLinkInfo(inc, data);
      const linkedDebt = inc.linkedDebtTxId ? debtTxMap.get(inc.linkedDebtTxId) : undefined;
      const debtParts = linkedDebt?.splitGroupId
        ? debtGroupPartsMap.get(linkedDebt.splitGroupId)
        : undefined;
      items.push({
        id: `inc-${inc.id}`,
        date: inc.date,
        createdAt: inc.createdAt,
        title: inc.note,
        subtitle: `${sourceLabel} · ${getAccountLabel(acc, lang)}`,
        amount: inc.amount,
        direction: 'in',
        account: acc,
        kind: 'income',
        rawIncome: inc,
        isSystemLinkedIncome: sysLink.linked,
        isDebtLinked: Boolean(inc.linkedDebtTxId || normSrc === 'debt_return'),
        splitGroupKey:
          linkedDebt?.splitGroupId && debtParts ? `debt:${linkedDebt.splitGroupId}` : undefined,
        splitHintParts: debtParts && debtParts.length >= 2 ? debtParts : undefined,
      });
    }

    // 2. Expenses (cash accounts or Loan; skip write-off expenses whose cash left earlier)
    for (const exp of data.expenses) {
      if (exp.isBazarWriteoff || exp.isErrandWriteoff) continue;
      const disp = getTwoLevelCategoryDisplay(
        exp.category,
        exp.subCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
      const rawNote = resolveDisplayNote(exp, lang, data.customCategories);
      const cleanNote =
        rawNote &&
        !isNoteSameAsCategoryName(
          rawNote,
          disp.categoryId,
          disp.subCategoryId,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        )
          ? rawNote
          : '';

      if (exp.paymentSplit && exp.paymentSplit.length > 0) {
        for (const part of exp.paymentSplit) {
          if (isCashOrReserveAccount(part.source)) {
            const acc = part.source;
            if (filterAccount !== 'all' && acc !== filterAccount) continue;
            if (filterAccount === 'all' && acc === 'reserve') continue;
            items.push({
              id: `exp-${exp.id}-${acc}`,
              date: exp.date,
              createdAt: exp.createdAt,
              title: disp.primaryLabel,
              subtitle: [
                !disp.isGeneral ? disp.categoryLabel : null,
                cleanNote || null,
                getAccountLabel(acc, lang),
              ]
                .filter(Boolean)
                .join(' · '),
              amount: part.amount,
              direction: 'out',
              account: acc,
              kind: 'expense',
            });
          }
        }
      } else {
        const acc = exp.account || 'cash';
        if (filterAccount === 'all' && acc === 'reserve') continue;
        if (filterAccount !== 'all' && acc !== filterAccount) continue;
        const normCat = normalizeCategoryId(exp.category);
        const resolved = resolveTwoLevelCategory(
          exp.category,
          exp.subCategory,
          data.customCategories,
          data.customParentCategories
        );
        const isLoanRepayExp = Boolean(
          exp.linkedDebtSettlementId ||
            exp.linkedLoanRepaymentId ||
            normCat === 'loan_repayment' ||
            resolved.subCategory === 'loan_repayment'
        );
        const isLoanFundedExp = acc === 'loan';
        const isDebtLinked = Boolean(
          (!exp.linkedDebtSettlementId && exp.linkedDebtTxId) ||
            normCat === 'debt_repayment' ||
            resolved.subCategory === 'debt_repayment'
        );

        const linkedDebt = exp.linkedDebtTxId ? debtTxMap.get(exp.linkedDebtTxId) : undefined;
        const batchParts = exp.linkedBatchId
          ? batchPartsMap.get(exp.linkedBatchId)
          : undefined;
        const debtParts =
          !exp.linkedDebtSettlementId && linkedDebt?.splitGroupId
            ? debtGroupPartsMap.get(linkedDebt.splitGroupId)
            : undefined;
        const splitGroupKey =
          exp.linkedBatchId && batchParts
            ? `batch:${exp.linkedBatchId}`
            : linkedDebt?.splitGroupId && debtParts
              ? `debt:${linkedDebt.splitGroupId}`
              : undefined;
        const splitHintParts =
          batchParts && batchParts.length >= 2
            ? batchParts
            : debtParts && debtParts.length >= 2
              ? debtParts
              : undefined;

        items.push({
          id: `exp-${exp.id}`,
          date: exp.date,
          createdAt: exp.createdAt,
          title: disp.primaryLabel,
          subtitle: [
            !disp.isGeneral ? disp.categoryLabel : null,
            cleanNote || null,
            getAccountLabel(acc, lang),
          ]
            .filter(Boolean)
            .join(' · '),
          amount: exp.amount,
          // On the 'loan' tab, a loan-funded expense increases loan liability (+)
          direction: filterAccount === 'loan' && isLoanFundedExp ? 'in' : 'out',
          account: acc,
          kind: 'expense',
          isDebtLinked,
          isLoanRepaidTag: isLoanRepayExp,
          isLoanLinked: !isLoanRepayExp && (isLoanFundedExp || Boolean(exp.linkedLoanId)),
          splitGroupKey,
          splitHintParts,
        });
      }
    }

    // 2b. Reserve movements (deposits & withdrawals)
    for (const stx of data.savingsTransactions || []) {
      if (filterAccount === 'loan') continue;
      const cashAcc = stx.account || 'cash';
      const isDeposit = stx.type === 'deposit';
      const purposeLabel = stx.goalId
        ? goalMap.get(stx.goalId) || (isEn ? 'Goal' : 'লক্ষ্য')
        : isEn
          ? 'General Reserve'
          : 'সাধারণ রিজার্ভ';

      if (filterAccount === 'reserve') {
        items.push({
          id: `sav-res-${stx.id}`,
          date: stx.date,
          createdAt: stx.createdAt,
          title: stx.note ? `${purposeLabel} (${stx.note})` : purposeLabel,
          subtitle: isDeposit
            ? isEn
              ? `Moved in from ${getAccountLabel(cashAcc, lang)}`
              : `${getAccountLabel(cashAcc, lang)} থেকে রিজার্ভে জমা`
            : isEn
              ? `Moved out to ${getAccountLabel(cashAcc, lang)}`
              : `রিজার্ভ থেকে ${getAccountLabel(cashAcc, lang)}-এ উত্তোলন`,
          amount: stx.amount,
          direction: isDeposit ? 'in' : 'out',
          account: 'reserve',
          kind: 'savings',
        });
      } else if (filterAccount === 'all' || filterAccount === cashAcc) {
        items.push({
          id: `sav-${stx.id}`,
          date: stx.date,
          createdAt: stx.createdAt,
          title: stx.note ? `${purposeLabel} (${stx.note})` : purposeLabel,
          subtitle: `${isEn ? 'Reserve' : 'রিজার্ভ'} · ${getAccountLabel(cashAcc, lang)}`,
          amount: stx.amount,
          direction: isDeposit ? 'out' : 'in',
          account: cashAcc,
          kind: 'savings',
        });
      }
    }

    // 3. Transfers (between cash accounts only)
    for (const tr of data.transfers || []) {
      if (filterAccount === 'loan' || filterAccount === 'reserve') continue;
      if (filterAccount === 'all') {
        items.push({
          id: `tr-${tr.id}`,
          date: tr.date,
          createdAt: tr.createdAt,
          title:
            tr.note ||
            `${getAccountLabel(tr.fromAccount, lang)} → ${getAccountLabel(tr.toAccount, lang)}`,
          subtitle: `${isEn ? 'Transfer' : 'ট্রান্সফার'} · ${getAccountLabel(tr.fromAccount, lang)} → ${getAccountLabel(tr.toAccount, lang)}`,
          amount: tr.amount,
          direction: 'out',
          account: tr.fromAccount,
          kind: 'transfer',
          rawTransferId: tr.id,
        });
      } else {
        if (tr.fromAccount === filterAccount) {
          items.push({
            id: `tr-out-${tr.id}`,
            date: tr.date,
            createdAt: tr.createdAt,
            title:
              tr.note ||
              (isEn
                ? `Transfer to ${getAccountLabel(tr.toAccount, lang)}`
                : `${getAccountLabel(tr.toAccount, lang)}-এ ট্রান্সফার`),
            subtitle: `${isEn ? 'Transfer Out' : 'ট্রান্সফার গেছে'} · ${getAccountLabel(tr.fromAccount, lang)} → ${getAccountLabel(tr.toAccount, lang)}`,
            amount: tr.amount,
            direction: 'out',
            account: tr.fromAccount,
            kind: 'transfer',
            rawTransferId: tr.id,
          });
        }
        if (tr.toAccount === filterAccount) {
          items.push({
            id: `tr-in-${tr.id}`,
            date: tr.date,
            createdAt: tr.createdAt,
            title:
              tr.note ||
              (isEn
                ? `Transfer from ${getAccountLabel(tr.fromAccount, lang)}`
                : `${getAccountLabel(tr.fromAccount, lang)} থেকে এসেছে`),
            subtitle: `${isEn ? 'Transfer In' : 'ট্রান্সফার এসেছে'} · ${getAccountLabel(tr.fromAccount, lang)} → ${getAccountLabel(tr.toAccount, lang)}`,
            amount: tr.amount,
            direction: 'in',
            account: tr.toAccount,
            kind: 'transfer',
            rawTransferId: tr.id,
          });
        }
      }
    }

    // 4. Loans received & loan liability entries
    for (const loan of data.loans || []) {
      if (loan.receivedAccount && (filterAccount === 'all' || filterAccount === loan.receivedAccount)) {
        items.push({
          id: `loan-rcv-${loan.id}`,
          date: loan.date,
          createdAt: loan.createdAt,
          title: loan.note ? `${loan.lenderName} (${loan.note})` : loan.lenderName,
          subtitle: `${isEn ? 'Loan Received (not income)' : 'ঋণ গ্রহণ (আয় নয়)'} · ${getAccountLabel(loan.receivedAccount, lang)}`,
          amount: loan.amount,
          direction: 'in',
          account: loan.receivedAccount,
          kind: 'loan',
          isLoanLinked: true,
        });
      }

      if (filterAccount === 'loan' && !loan.linkedExpenseId) {
        items.push({
          id: `loan-add-${loan.id}`,
          date: loan.date,
          createdAt: loan.createdAt,
          title: loan.note ? `${loan.lenderName} (${loan.note})` : loan.lenderName,
          subtitle: loan.receivedAccount
            ? `${isEn ? 'Loan Received into' : 'ঋণ গ্রহণ:'} ${getAccountLabel(loan.receivedAccount, lang)}`
            : isEn
              ? 'Loan Liability'
              : 'ঋণ যুক্ত হয়েছে',
          amount: loan.amount,
          direction: 'in',
          account: 'loan',
          kind: 'loan',
          isLoanLinked: true,
        });
      }
    }

    // 5. Loan Repayments (shown on 'loan' tab reducing debt; cash accounts already have linked 'ঋণ পরিশোধ' expense)
    for (const rep of data.loanRepayments || []) {
      const loan = loanMap.get(rep.loanId);
      const lender = loan?.lenderName || (isEn ? 'Loan' : 'ঋণ');
      if (filterAccount === 'loan') {
        items.push({
          id: `loan-rep-${rep.id}`,
          date: rep.date,
          createdAt: rep.createdAt,
          title: rep.note ? `${lender} (${rep.note})` : lender,
          subtitle: `${isEn ? 'Loan Repayment' : 'ঋণ পরিশোধ'} · ${getAccountLabel(rep.fromAccount, lang)}`,
          amount: rep.amount,
          direction: 'out',
          account: 'loan',
          kind: 'loan',
          isLoanLinked: true,
        });
      } else if (!rep.linkedExpenseId || !expenseIds.has(rep.linkedExpenseId)) {
        const allowAll = filterAccount === 'all' && rep.fromAccount !== 'reserve';
        if (allowAll || filterAccount === rep.fromAccount) {
          items.push({
            id: `loan-rep-cash-${rep.id}`,
            date: rep.date,
            createdAt: rep.createdAt,
            title: rep.note ? `${lender} (${rep.note})` : lender,
            subtitle: `${isEn ? 'Loan Repayment' : 'ঋণ পরিশোধ'} · ${getAccountLabel(rep.fromAccount, lang)}`,
            amount: rep.amount,
            direction: 'out',
            account: rep.fromAccount,
            kind: 'loan',
            isLoanLinked: true,
          });
        }
      }
    }

    // 6. Friends' debt transactions (skip linked repayments already covered by expenses/incomes, and handle loan-funded expense debts)
    for (const tx of data.debtTransactions) {
      const fname = friendMap.get(tx.friendId) || (isEn ? 'Friend' : 'বন্ধু');
      if (tx.isLoanExpense) {
        const disp = getTwoLevelCategoryDisplay(
          tx.expenseCategory || 'others',
          tx.expenseSubCategory,
          lang,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        );
        const catDisplay = disp.isGeneral
          ? disp.categoryLabel
          : `${disp.categoryLabel} · ${disp.subCategoryLabel}`;
        const rawTxNote = resolveDisplayNote(tx, lang, data.customCategories);
        const cleanTxNote =
          rawTxNote &&
          !isNoteSameAsCategoryName(
            rawTxNote,
            disp.categoryId,
            disp.subCategoryId,
            data.customCategories,
            data.customParentCategories,
            data.categoryOverrides
          )
            ? rawTxNote
            : '';
        const extraCash = getDebtTxExtraCash(tx);
        if (filterAccount === 'loan') {
          items.push({
            id: `loan-exp-debt-${tx.id}`,
            date: tx.date,
            createdAt: tx.createdAt,
            title: cleanTxNote ? `${cleanTxNote} (${fname})` : `${disp.primaryLabel} · ${fname}`,
            subtitle: `${isEn ? 'Borrowed for expense' : 'খরচের জন্য ধার'} · ${catDisplay}`,
            amount: tx.amount,
            direction: 'in',
            account: 'loan',
            kind: 'loan',
            isLoanLinked: true,
          });
          for (const st of tx.settlements || []) {
            const batchParts = st.batchId ? batchPartsMap.get(st.batchId) : undefined;
            const stDisc = Number(st.discountAmount) || 0;
            const discSuffix =
              stDisc > 0
                ? isEn
                  ? ` · Discount ${formatTaka(stDisc, { lang })}`
                  : ` · ছাড় ${formatTaka(stDisc, { lang })}`
                : '';
            items.push({
              id: `loan-exp-settle-${st.id}`,
              date: st.date,
              createdAt: st.createdAt,
              title: cleanTxNote ? `${cleanTxNote} (${fname})` : `${disp.primaryLabel} · ${fname}`,
              subtitle:
                st.amount > 0
                  ? `${isEn ? 'Settled via' : 'সেটেল:'} ${getAccountLabel(st.account, lang)}${discSuffix}`
                  : isEn
                    ? 'Store discount applied'
                    : 'দোকানের ছাড় সমন্বয়',
              amount: Math.round((st.amount + stDisc) * 100) / 100,
              direction: 'out',
              account: 'loan',
              settlementCashAccount: st.account,
              kind: 'loan',
              isLoanRepaidTag: true,
              splitGroupKey: st.batchId && batchParts ? `loanbatch:${st.batchId}` : undefined,
              splitHintParts: batchParts && batchParts.length >= 2 ? batchParts : undefined,
            });
          }
        } else {
          // Cash account or 'all': show extra cash received (if any) and extra cash returned on settlements
          if (extraCash > 0 && tx.extraCashAccount) {
            if (filterAccount === 'all' || filterAccount === tx.extraCashAccount) {
              items.push({
                id: `loan-extra-in-${tx.id}`,
                date: tx.date,
                createdAt: tx.createdAt,
                title: tx.note ? `${tx.note} (${fname})` : `${fname}`,
                subtitle: `${isEn ? 'Extra cash from loan (not income)' : 'ঋণ থেকে হাতে পাওয়া নগদ (আয় নয়)'} · ${getAccountLabel(tx.extraCashAccount, lang)}`,
                amount: extraCash,
                direction: 'in',
                account: tx.extraCashAccount,
                kind: 'loan',
                isLoanLinked: true,
              });
            }
          }
          for (const st of tx.settlements || []) {
            if (filterAccount === 'all' && st.account === 'reserve') continue;
            if (filterAccount !== 'all' && filterAccount !== st.account) continue;
            const linkedExp = st.linkedExpenseId
              ? data.expenses.find((e) => e.id === st.linkedExpenseId)
              : undefined;
            const expDeducted = linkedExp ? linkedExp.amount : 0;
            const extraOut = Math.max(0, Math.round((st.amount - expDeducted) * 100) / 100);
            if (extraOut > 0) {
              const isStoreCreditTx = getCreditKind(tx, friendObjMap) === 'store_credit';
              const settleLabel = tx.isSplitExpenseDebt
                ? isStoreCreditTx
                  ? isEn
                    ? 'Store credit settled'
                    : 'দোকানের বাকি পরিশোধ'
                  : isEn
                    ? 'Loan settled'
                    : 'খরচের ধার পরিশোধ'
                : isEn
                  ? 'Borrowed extra cash repaid'
                  : 'অতিরিক্ত ধার ফেরত';
              const batchParts = st.batchId ? batchPartsMap.get(st.batchId) : undefined;
              items.push({
                id: `loan-extra-out-${st.id}`,
                date: st.date,
                createdAt: st.createdAt,
                title: tx.note ? `${tx.note} (${fname})` : `${fname}`,
                subtitle: `${settleLabel} · ${getAccountLabel(st.account, lang)}`,
                amount: extraOut,
                direction: 'out',
                account: st.account,
                kind: 'loan',
                isLoanRepaidTag: true,
                splitGroupKey: st.batchId && batchParts ? `batch:${st.batchId}` : undefined,
                splitHintParts: batchParts && batchParts.length >= 2 ? batchParts : undefined,
              });
            }
          }
        }
        continue;
      }

      if (tx.isBazarExtra) {
        if (filterAccount !== 'loan') {
          const acc = tx.account || 'cash';
          const extraLabel = tx.isErrandExtra
            ? isEn
              ? 'Family Errand Extra'
              : 'ফ্যামিলি কাজের বাড়তি খরচ'
            : isEn
              ? 'Extra Bazar expense'
              : 'বাজারের বাড়তি খরচ';
          const recvLabel = tx.isErrandExtra
            ? isEn
              ? 'Errand extra received back'
              : 'ফ্যামিলি কাজের পাওনা ফেরত'
            : isEn
              ? 'Bazar extra received back'
              : 'বাজারের পাওনা ফেরত';
          if (filterAccount === 'all' || filterAccount === acc) {
            items.push({
              id: `bazar-extra-out-${tx.id}`,
              date: tx.date,
              createdAt: tx.createdAt,
              title: tx.note || `${fname} — ${extraLabel}`,
              subtitle: `${extraLabel} · ${getAccountLabel(acc, lang)}`,
              amount: tx.amount,
              direction: 'out',
              account: acc,
              kind: 'debt',
              isDebtLinked: true,
            });
          }
          for (const res of tx.bazarResolutions || []) {
            if (res.kind !== 'receive' || !res.account) continue;
            if (filterAccount !== 'all' && filterAccount !== res.account) continue;
            const bazarParts = res.splitGroupId
              ? bazarGroupPartsMap.get(res.splitGroupId)
              : undefined;
            items.push({
              id: `bazar-extra-rcv-${res.id}`,
              date: res.date,
              createdAt: res.createdAt,
              title: `${fname} — ${recvLabel}`,
              subtitle: `${isEn ? 'Received Back' : 'পাওনা আদায়'} · ${getAccountLabel(res.account, lang)}`,
              amount: res.amount,
              direction: 'in',
              account: res.account,
              kind: 'debt',
              isDebtLinked: true,
              splitGroupKey:
                res.splitGroupId && bazarParts ? `bazar:${res.splitGroupId}` : undefined,
              splitHintParts: bazarParts && bazarParts.length >= 2 ? bazarParts : undefined,
            });
          }
        }
        continue;
      }

      if (tx.type === 'repayment_paid' && tx.linkedExpenseId && expenseIds.has(tx.linkedExpenseId)) {
        continue;
      }
      if (tx.type === 'repayment_received' && tx.linkedIncomeId && incomeIds.has(tx.linkedIncomeId)) {
        continue;
      }
      const acc = tx.account || 'cash';
      if (filterAccount === 'all' && acc === 'reserve') continue;
      if (filterAccount !== 'all' && acc !== filterAccount) continue;
      const isOut = tx.type === 'gave' || tx.type === 'repayment_paid';
      const actionLabel =
        tx.type === 'gave'
          ? isEn
            ? `Gave to ${fname}`
            : `${fname}-কে দিয়েছি`
          : tx.type === 'took'
            ? isEn
              ? `Took from ${fname}`
              : `${fname} থেকে নিয়েছি`
            : tx.type === 'repayment_received'
              ? isEn
                ? `${fname} repaid`
                : `${fname} ফেরত দিয়েছে`
              : isEn
                ? `Repaid ${fname}`
                : `${fname}-কে পরিশোধ`;

      const debtParts = tx.splitGroupId ? debtGroupPartsMap.get(tx.splitGroupId) : undefined;
      items.push({
        id: `debt-${tx.id}`,
        date: tx.date,
        createdAt: tx.createdAt,
        title: tx.note || actionLabel,
        subtitle: `${actionLabel} · ${getAccountLabel(acc, lang)}`,
        amount: tx.amount,
        direction: isOut ? 'out' : 'in',
        account: acc,
        kind: 'debt',
        splitGroupKey: tx.splitGroupId && debtParts ? `debt:${tx.splitGroupId}` : undefined,
        splitHintParts: debtParts && debtParts.length >= 2 ? debtParts : undefined,
      });
    }

    return items.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [data, filterAccount, isEn, lang]);

  const monthBalances = useMemo(
    () => computeMonthBalances(data, selectedMonth),
    [data, selectedMonth]
  );

  const openBal =
    filterAccount === 'all'
      ? monthBalances.totalOpening
      : filterAccount === 'reserve'
        ? monthBalances.reserveOpening
        : monthBalances.opening[filterAccount] || 0;

  const closeBal =
    filterAccount === 'all'
      ? monthBalances.totalClosing
      : filterAccount === 'reserve'
        ? monthBalances.reserveClosing
        : monthBalances.closing[filterAccount] || 0;

  type DisplayHistoryRow =
    | {
        kind: 'single';
        item: UnifiedAccountTx & { runningBalance: number };
      }
    | {
        kind: 'split_group';
        id: string;
        date: string;
        title: string;
        amount: number;
        direction: 'in' | 'out';
        parts: DebtPaymentSplitPart[];
        runningBalance: number;
        isDebtLinked?: boolean;
        isLoanLinked?: boolean;
        isLoanRepaidTag?: boolean;
        items: Array<UnifiedAccountTx & { runningBalance: number }>;
      };

  const monthTransactions = useMemo<DisplayHistoryRow[]>(() => {
    const list = transactions.filter((t) => getMonthKeyFromDate(t.date) === selectedMonth);
    // Sort chronologically ascending to calculate running balance
    const asc = [...list].sort(
      (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt
    );
    let cur = openBal;
    const withRunning = asc.map((tx) => {
      if (tx.direction === 'in') cur += tx.amount;
      else cur -= tx.amount;
      return { ...tx, runningBalance: roundMoney(cur) };
    });
    const newestFirst = withRunning.reverse();

    if (filterAccount !== 'all' && filterAccount !== 'loan') {
      return newestFirst.map((item) => ({ kind: 'single', item }));
    }

    const byKey = new Map<string, Array<UnifiedAccountTx & { runningBalance: number }>>();
    for (const item of newestFirst) {
      if (item.splitGroupKey) {
        const k = `${item.splitGroupKey}:${item.direction}`;
        const arr = byKey.get(k) || [];
        arr.push(item);
        byKey.set(k, arr);
      }
    }

    const emitted = new Set<string>();
    const rows: DisplayHistoryRow[] = [];
    for (const item of newestFirst) {
      if (item.splitGroupKey) {
        const k = `${item.splitGroupKey}:${item.direction}`;
        const grp = byKey.get(k) || [];
        if (grp.length >= 2) {
          if (emitted.has(k)) continue;
          emitted.add(k);
          const totalAmount = roundMoney(grp.reduce((s, x) => s + x.amount, 0));
          const parts = summarizePartsByAccount(
            grp.map((x) => ({
              account:
                x.settlementCashAccount ||
                (x.account === 'loan' ? 'cash' : x.account),
              amount: x.amount,
            }))
          );
          rows.push({
            kind: 'split_group',
            id: `grp-${k}`,
            date: grp[0].date,
            title: grp[0].title,
            amount: totalAmount,
            direction: grp[0].direction,
            parts,
            runningBalance: grp[0].runningBalance,
            isDebtLinked: grp.some((x) => x.isDebtLinked),
            isLoanLinked: grp.some((x) => x.isLoanLinked),
            isLoanRepaidTag: grp.some((x) => x.isLoanRepaidTag),
            items: grp,
          });
          continue;
        }
      }
      rows.push({ kind: 'single', item });
    }
    return rows;
  }, [transactions, selectedMonth, openBal, filterAccount]);

  if (!isOpen) return null;

  const activeTotal =
    filterAccount === 'all'
      ? computeSpendableTotal(balances)
      : balances[filterAccount];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Account Transaction History' : 'অ্যাকাউন্ট লেনদেনের ইতিহাস'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-full flex flex-col rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden shrink-0" />

        <div className="flex items-center justify-between mb-3 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Account History' : 'অ্যাকাউন্ট লেনদেনের ইতিহাস'}
            </h2>
            <p className="text-xs text-[#7A8190] dark:text-slate-400 tabular-nums">
              {filterAccount === 'all'
                ? isEn
                  ? 'Live Available Balance: '
                  : 'বর্তমান মোট ব্যালেন্স: '
                : filterAccount === 'loan'
                  ? isEn
                    ? 'Loan Outstanding: '
                    : 'বকেয়া ঋণ: '
                  : `${getAccountLabel(filterAccount, lang)}: `}
              <strong
                className={
                  filterAccount === 'loan'
                    ? 'text-[#7C5CFC] dark:text-[#A78BFA]'
                    : 'text-[#1F2430] dark:text-[#F1EEF5]'
                }
              >
                {formatTaka(activeTotal, { lang })}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 shrink-0">
          {(['all', 'bkash', 'bank', 'cash', 'reserve', 'loan'] as const).map((acc) => {
            const active = filterAccount === acc;
            return (
              <button
                key={acc}
                type="button"
                onClick={() => setFilterAccount(acc)}
                className={`min-h-[36px] px-3 rounded-[12px] text-xs font-semibold border whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                  active
                    ? acc === 'loan'
                      ? 'bg-[#7C5CFC] text-white border-[#7C5CFC]'
                      : acc === 'reserve'
                        ? 'bg-[#0D9488] text-white border-[#0D9488]'
                        : 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                    : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536]'
                }`}
              >
                {acc !== 'all' && (
                  <span
                    className={`w-2 h-2 rounded-full ${active ? 'bg-white' : ACCOUNT_DOT_BG[acc]}`}
                  />
                )}
                <span>{acc === 'all' ? (isEn ? 'All' : 'সব') : getAccountLabel(acc, lang)}</span>
              </button>
            );
          })}
        </div>

        {/* Month Selector for running balance */}
        <div className="flex items-center justify-between bg-slate-50 dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] rounded-xl px-2.5 py-1.5 mb-2 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedMonth(getPrevMonthKey(selectedMonth))}
            className="p-1 rounded-lg text-[#7A8190] hover:text-[#E2136E]"
            aria-label={isEn ? 'Previous month' : 'পূর্ববর্তী মাস'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
            {formatBengaliMonthYear(selectedMonth, lang)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonth(getNextMonthKey(selectedMonth))}
            className="p-1 rounded-lg text-[#7A8190] hover:text-[#E2136E]"
            aria-label={isEn ? 'Next month' : 'পরবর্তী মাস'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable History List */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-0.5 space-y-2">
          {/* Top Banner: মাসের শুরুর ব্যালেন্স */}
          <div className="py-2 px-3 rounded-xl bg-slate-50 dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-between text-xs">
            <span className="font-semibold text-[#7A8190] dark:text-slate-400">
              {isEn ? 'Month Opening Balance' : 'মাসের শুরুর ব্যালেন্স'}
            </span>
            <span className="font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums text-sm">
              {formatTaka(openBal, { lang })}
            </span>
          </div>

          {monthTransactions.length === 0 ? (
            <div className="py-6 text-center space-y-1">
              <p className="text-sm font-medium text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'No transactions in this month' : 'এই মাসে কোনো লেনদেন নেই'}
              </p>
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Opening balance carries forward.' : 'শুরুর ব্যালেন্স অক্ষুণ্ণ রয়েছে।'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
              {monthTransactions.map((row) => {
                const isLoanTab = filterAccount === 'loan';

                if (row.kind === 'split_group') {
                  const isExp = Boolean(expandedSplitIds[row.id]);
                  const amountColorClass = isLoanTab
                    ? row.direction === 'in'
                      ? 'text-[#E8590C] dark:text-[#FB923C]'
                      : 'text-[#1FA971] dark:text-[#34D399]'
                    : row.direction === 'in'
                      ? 'text-[#1FA971] dark:text-[#34D399]'
                      : 'text-[#E8590C] dark:text-[#FB923C]';
                  const splitDesc =
                    row.parts.length >= 2
                      ? `${formatTaka(row.amount, { lang })} = ${formatDebtSplitSummary(row.parts, lang)}`
                      : formatDebtSplitSummary(row.parts, lang);

                  return (
                    <div key={row.id} className="py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSplitIds((prev) => ({
                              ...prev,
                              [row.id]: !prev[row.id],
                            }))
                          }
                          className="min-w-0 flex-1 text-left flex items-start gap-1.5"
                        >
                          {isExp ? (
                            <ChevronUp className="w-4 h-4 text-[#7A8190] shrink-0 mt-0.5" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#7A8190] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                {row.title}
                              </p>
                              {row.isDebtLinked && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-[#F5A524]/15 text-amber-800 dark:text-amber-300 text-[10px] font-semibold shrink-0">
                                  {isEn ? 'Debt' : 'দেনা'}
                                </span>
                              )}
                              {row.isLoanRepaidTag && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-[#1FA971]/15 text-[#1FA971] dark:text-[#34D399] text-[10px] font-semibold shrink-0">
                                  {isEn ? 'Loan Repaid' : 'ঋণ পরিশোধ'}
                                </span>
                              )}
                              {row.isLoanLinked && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-[#7C5CFC]/15 text-[#7C5CFC] dark:text-[#A78BFA] text-[10px] font-semibold shrink-0">
                                  {isEn ? 'Loan' : 'ঋণ'}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#7A8190] dark:text-slate-400 tabular-nums">
                              {splitDesc} · {formatBengaliDate(row.date, true, lang)}
                            </p>
                          </div>
                        </button>

                        <div className="flex flex-col items-end gap-0.5 shrink-0">
                          <span className={`text-sm font-bold tabular-nums ${amountColorClass}`}>
                            {row.direction === 'in' ? '+' : '-'}
                            {formatTaka(row.amount, { lang })}
                          </span>
                          <span className="text-[10px] text-[#7A8190] dark:text-slate-400 tabular-nums font-medium">
                            {isEn ? 'Bal: ' : 'ব্যালেন্স: '}
                            {formatTaka(row.runningBalance, { lang })}
                          </span>
                        </div>
                      </div>

                      {isExp && (
                        <div className="ml-5 pl-3 border-l-2 border-[#E2136E]/25 space-y-1">
                          {row.items.map((sub) => (
                            <div
                              key={sub.id}
                              className="flex items-center justify-between gap-2 text-[11px] text-[#7A8190] dark:text-slate-300 tabular-nums"
                            >
                              <span className="truncate">{sub.subtitle}</span>
                              <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] shrink-0">
                                {formatTaka(sub.amount, { lang })}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }

                const { item } = row;
                const amountColorClass = isLoanTab
                  ? item.direction === 'in'
                    ? 'text-[#E8590C] dark:text-[#FB923C]'
                    : 'text-[#1FA971] dark:text-[#34D399]'
                  : item.direction === 'in'
                    ? 'text-[#1FA971] dark:text-[#34D399]'
                    : 'text-[#E8590C] dark:text-[#FB923C]';

                return (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                          {item.title}
                        </p>
                        {item.isDebtLinked && (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-[#F5A524]/15 text-amber-800 dark:text-amber-300 text-[10px] font-semibold shrink-0">
                            {isEn ? 'Debt' : 'দেনা'}
                          </span>
                        )}
                        {item.isLoanRepaidTag && (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-[#1FA971]/15 text-[#1FA971] dark:text-[#34D399] text-[10px] font-semibold shrink-0">
                            {isEn ? 'Loan Repaid' : 'ঋণ পরিশোধ'}
                          </span>
                        )}
                        {item.isLoanLinked && (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-[#7C5CFC]/15 text-[#7C5CFC] dark:text-[#A78BFA] text-[10px] font-semibold shrink-0">
                            {isEn ? 'Loan' : 'ঋণ'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#7A8190] dark:text-slate-400">
                        {item.subtitle} · {formatBengaliDate(item.date, true, lang)}
                      </p>
                      {item.splitHintParts && item.splitHintParts.length >= 2 && (
                        <p className="text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums">
                          {isEn ? 'Split:' : 'ভাগ:'} {formatDebtSplitSummary(item.splitHintParts, lang)}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      <div className="flex items-center gap-1">
                        {item.kind === 'transfer' && filterAccount === 'all' ? (
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                            <ArrowLeftRight className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94]" />
                            {formatTaka(item.amount, { lang })}
                          </span>
                        ) : (
                          <span className={`text-sm font-bold tabular-nums ${amountColorClass}`}>
                            {item.direction === 'in' ? '+' : '-'}
                            {formatTaka(item.amount, { lang })}
                          </span>
                        )}

                        {item.kind === 'income' &&
                          item.rawIncome &&
                          !item.isSystemLinkedIncome &&
                          (onEditIncome || onDeleteIncome) && (
                            <>
                              {onEditIncome && (
                                <button
                                  type="button"
                                  onClick={() => onEditIncome(item.rawIncome!)}
                                  aria-label={isEn ? 'Edit income' : 'ইনকাম এডিট করুন'}
                                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94]"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {onDeleteIncome && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteIncome(item.rawIncome!.id)}
                                  aria-label={isEn ? 'Delete income' : 'আয় মুছুন'}
                                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E8590C]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}

                        {item.rawTransferId && (
                          <button
                            type="button"
                            onClick={() => onDeleteTransfer(item.rawTransferId!)}
                            aria-label={isEn ? 'Delete transfer' : 'ট্রান্সফার মুছুন'}
                            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E8590C]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <span className="text-[10px] text-[#7A8190] dark:text-slate-400 tabular-nums font-medium">
                        {isEn ? 'Bal: ' : 'ব্যালেন্স: '}
                        {formatTaka(item.runningBalance, { lang })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom Banner: মাসের শেষ ব্যালেন্স */}
          <div className="py-2 px-3 rounded-xl bg-[#FDE7F1]/60 dark:bg-[#E2136E]/15 border border-[#E2136E]/20 flex items-center justify-between text-xs mt-3">
            <span className="font-bold text-[#B80F5A] dark:text-[#FF8EC3]">
              {isEn ? 'Month Closing Balance' : 'মাসের শেষ ব্যালেন্স'}
            </span>
            <span className="font-extrabold text-[#E2136E] dark:text-[#FF4D94] tabular-nums text-sm">
              {formatTaka(closeBal, { lang })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
