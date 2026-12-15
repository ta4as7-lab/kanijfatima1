import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Friend, HisabData } from '../types';
import {
  formatBengaliDate,
  formatDigits,
  formatTaka,
  getAccountLabel,
  parseNumericInput,
} from '../utils/bengali';
import { getCreditExpensePendingInfo } from '../utils/creditRecords';
import {
  getIncomeSourceLabel,
  getParentCategoryDef,
  getSubCategoryDef,
  getTwoLevelCategoryDisplay,
  INCOME_SOURCES,
  isNoteSameAsCategoryName,
  resolveTwoLevelCategory,
} from '../utils/categories';
import {
  buildInitialErrandCategories,
  resolveErrandTwoLevelCategory,
} from '../utils/errandCategories';
import { getTwoLevelCategoryEmoji } from '../utils/emoji';
import { resolveDisplayNote } from '../utils/systemNotes';

type SearchRecordType = 'all' | 'expense' | 'income' | 'transfer' | 'savings' | 'debt' | 'loan' | 'bazar' | 'errand';

interface GlobalSearchModalProps {
  isOpen: boolean;
  data: HisabData;
  onClose: () => void;
}

interface SearchHit {
  id: string;
  type: Exclude<SearchRecordType, 'all'>;
  date: string;
  createdAt: number;
  title: string;
  subtitle: string;
  amount: number;
  searchTokens: string;
  badgeColor: string;
  typeLabel: string;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  data,
  onClose,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<SearchRecordType>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [minAmountStr, setMinAmountStr] = useState('');

  const allHits = useMemo(() => {
    const hits: SearchHit[] = [];
    const friendMap = new Map(data.friends.map((f) => [f.id, f.name]));
    const friendObjMap = new Map<string, Friend>(data.friends.map((f) => [f.id, f]));
    const debtTxMap = new Map(data.debtTransactions.map((t) => [t.id, t]));
    const goalMap = new Map((data.savingsGoals || []).map((g) => [g.id, g.name]));
    const loanMap = new Map((data.loans || []).map((l) => [l.id, l.lenderName]));
    const errandCatList =
      data.errandCategories && data.errandCategories.length > 0
        ? data.errandCategories
        : buildInitialErrandCategories(data.customCategories);
    const errandCatMap = new Map(errandCatList.map((c) => [c.id, c]));

    for (const exp of data.expenses) {
      const resolved = resolveTwoLevelCategory(
        exp.category,
        exp.subCategory,
        data.customCategories,
        data.customParentCategories
      );
      const parentDef = getParentCategoryDef(
        resolved.category,
        data.customParentCategories,
        data.categoryOverrides
      );
      const subDef = getSubCategoryDef(
        resolved.category,
        resolved.subCategory,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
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
      const accBn = getAccountLabel(exp.account || 'cash', 'bn');
      const accEn = getAccountLabel(exp.account || 'cash', 'en');
      const linkedDebt = exp.linkedDebtTxId ? debtTxMap.get(exp.linkedDebtTxId) : undefined;
      const linkedParty = linkedDebt ? friendMap.get(linkedDebt.friendId) || '' : '';
      const tagText = exp.linkedEstimatedId
        ? isEn
          ? ' · From Estimated'
          : ' · সম্ভাব্য খরচ থেকে'
        : exp.linkedUpcomingId
          ? isEn
            ? ' · From Upcoming'
            : ' · আপকামিং থেকে'
          : linkedDebt && linkedDebt.isLoanExpense
            ? exp.isStoreCreditPayment
              ? isEn
                ? ` · Store credit repayment${linkedParty ? ` (${linkedParty})` : ''}`
                : ` · দোকানের বাকি শোধ${linkedParty ? ` (${linkedParty})` : ''}`
              : isEn
                ? ` · Repaid${linkedParty ? ` (${linkedParty})` : ''}`
                : ` · শোধ${linkedParty ? ` (${linkedParty})` : ''}`
            : '';
      hits.push({
        id: `exp-${exp.id}`,
        type: 'expense',
        date: exp.date,
        createdAt: exp.createdAt,
        title: `${disp.emoji} ${disp.primaryLabel}`,
        subtitle: `${[
          !disp.isGeneral ? disp.categoryLabel : null,
          cleanNote || null,
          getAccountLabel(exp.account || 'cash', lang),
        ]
          .filter(Boolean)
          .join(' · ')}${tagText}`,
        amount: exp.amount,
        typeLabel: isEn ? 'Expense' : 'খরচ',
        badgeColor: 'text-[#E8590C] dark:text-[#FB923C]',
        searchTokens: `${cleanNote} ${parentDef.nameBn} ${parentDef.nameEn} ${subDef.nameBn} ${subDef.nameEn} ${(subDef.aliases || []).join(' ')} ${accBn} ${accEn} ${linkedParty} ${exp.linkedEstimatedId ? 'সম্ভাব্য খরচ থেকে estimated' : ''} ${exp.linkedDebtTxId ? 'repaid store credit শোধ বাকি' : ''} ${exp.amount}`.toLowerCase(),
      });
    }

    for (const inc of data.incomes) {
      const srcDef = INCOME_SOURCES.find((s) => s.id === inc.source);
      const srcLabel = getIncomeSourceLabel(inc.source, lang);
      const accBn = getAccountLabel(inc.account || 'cash', 'bn');
      const accEn = getAccountLabel(inc.account || 'cash', 'en');
      hits.push({
        id: `inc-${inc.id}`,
        type: 'income',
        date: inc.date,
        createdAt: inc.createdAt,
        title: inc.note,
        subtitle: `${srcLabel} · ${getAccountLabel(inc.account || 'cash', lang)}`,
        amount: inc.amount,
        typeLabel: isEn ? 'Income' : 'আয়',
        badgeColor: 'text-[#1FA971] dark:text-[#34D399]',
        searchTokens: `${inc.note} ${inc.source || ''} ${srcDef?.nameBn || ''} ${srcDef?.nameEn || ''} ${accBn} ${accEn} ${inc.amount}`.toLowerCase(),
      });
    }

    for (const tr of data.transfers || []) {
      const fromLabel = getAccountLabel(tr.fromAccount, lang);
      const toLabel = getAccountLabel(tr.toAccount, lang);
      hits.push({
        id: `tr-${tr.id}`,
        type: 'transfer',
        date: tr.date,
        createdAt: tr.createdAt,
        title: tr.note || `${fromLabel} → ${toLabel}`,
        subtitle: `${fromLabel} → ${toLabel}`,
        amount: tr.amount,
        typeLabel: isEn ? 'Transfer' : 'ট্রান্সফার',
        badgeColor: 'text-[#E2136E] dark:text-[#FF4D94]',
        searchTokens: `${tr.note} ${getAccountLabel(tr.fromAccount, 'bn')} ${getAccountLabel(tr.fromAccount, 'en')} ${getAccountLabel(tr.toAccount, 'bn')} ${getAccountLabel(tr.toAccount, 'en')} ${tr.amount}`.toLowerCase(),
      });
    }

    for (const stx of data.savingsTransactions || []) {
      const goalName = stx.goalId
        ? goalMap.get(stx.goalId) || (isEn ? 'Reserve Goal' : 'রিজার্ভ লক্ষ্য')
        : isEn
          ? 'General Reserve'
          : 'সাধারণ রিজার্ভ';
      hits.push({
        id: `sav-${stx.id}`,
        type: 'savings',
        date: stx.date,
        createdAt: stx.createdAt,
        title: `${goalName}${stx.note ? ` · ${stx.note}` : ''}`,
        subtitle: `${stx.type === 'deposit' ? (isEn ? 'Move into Reserve' : 'রিজার্ভে জমা') : isEn ? 'Move out of Reserve' : 'রিজার্ভ থেকে উত্তোলন'} · ${getAccountLabel(stx.account, lang)}`,
        amount: stx.amount,
        typeLabel: isEn ? 'Reserve' : 'রিজার্ভ',
        badgeColor: 'text-[#0D9488] dark:text-[#2DD4BF]',
        searchTokens: `${goalName} ${stx.note} reserve savings রিজার্ভ সঞ্চয় ${getAccountLabel(stx.account, 'bn')} ${getAccountLabel(stx.account, 'en')} ${stx.amount}`.toLowerCase(),
      });
    }

    for (const tx of data.debtTransactions) {
      const fname = friendMap.get(tx.friendId) || '';
      const disp = tx.expenseCategory
        ? getTwoLevelCategoryDisplay(
            tx.expenseCategory,
            tx.expenseSubCategory,
            lang,
            data.customCategories,
            data.customParentCategories,
            data.categoryOverrides
          )
        : null;
      const resolved = tx.expenseCategory
        ? resolveTwoLevelCategory(
            tx.expenseCategory,
            tx.expenseSubCategory,
            data.customCategories,
            data.customParentCategories
          )
        : null;
      const pDef = resolved
        ? getParentCategoryDef(resolved.category, data.customParentCategories, data.categoryOverrides)
        : null;
      const sDef = resolved
        ? getSubCategoryDef(
            resolved.category,
            resolved.subCategory,
            data.customCategories,
            data.customParentCategories,
            data.categoryOverrides
          )
        : null;
      const rawDebtNote = resolveDisplayNote(tx, lang, data.customCategories);
      const cleanDebtNote =
        rawDebtNote &&
        (!disp ||
          !isNoteSameAsCategoryName(
            rawDebtNote,
            disp.categoryId,
            disp.subCategoryId,
            data.customCategories,
            data.customParentCategories,
            data.categoryOverrides
          ))
          ? rawDebtNote
          : '';
      const creditInfo = tx.isLoanExpense
        ? getCreditExpensePendingInfo(tx, friendObjMap)
        : null;
      const creditStatusLabel = creditInfo
        ? creditInfo.remainingExpensePortion > 0
          ? creditInfo.creditKind === 'store_credit'
            ? isEn
              ? `On credit · Remaining ${formatTaka(creditInfo.remainingExpensePortion, { lang })}`
              : `বাকিতে · বাকি ${formatTaka(creditInfo.remainingExpensePortion, { lang })}`
            : isEn
              ? `On loan · Remaining ${formatTaka(creditInfo.remainingExpensePortion, { lang })}`
              : `ঋণে · বাকি ${formatTaka(creditInfo.remainingExpensePortion, { lang })}`
          : creditInfo.status === 'cancelled'
            ? isEn
              ? 'Cancelled'
              : 'বাতিল'
            : isEn
              ? 'Fully repaid'
              : 'পুরোটা শোধ হয়েছে'
        : null;
      hits.push({
        id: `debt-${tx.id}`,
        type: 'debt',
        date: tx.date,
        createdAt: tx.createdAt,
        title: disp ? `${disp.emoji} ${disp.primaryLabel}` : cleanDebtNote || fname,
        subtitle: [
          fname,
          disp && !disp.isGeneral ? disp.categoryLabel : null,
          cleanDebtNote || null,
          creditStatusLabel,
        ]
          .filter(Boolean)
          .join(' · '),
        amount:
          creditInfo && creditInfo.remainingExpensePortion > 0
            ? creditInfo.remainingExpensePortion
            : tx.amount,
        typeLabel:
          creditInfo && creditInfo.remainingExpensePortion > 0
            ? creditInfo.creditKind === 'store_credit'
              ? isEn
                ? 'On credit'
                : 'বাকিতে'
              : isEn
                ? 'On loan'
                : 'ঋণে'
            : isEn
              ? 'Debt'
              : 'দেনা-পাওনা',
        badgeColor: 'text-[#F5A524] dark:text-amber-400',
        searchTokens: `${fname} ${cleanDebtNote} ${pDef?.nameBn || ''} ${pDef?.nameEn || ''} ${sDef?.nameBn || ''} ${sDef?.nameEn || ''} ${(sDef?.aliases || []).join(' ')} ${creditInfo ? (creditInfo.creditKind === 'store_credit' ? 'on credit store credit বাকিতে বাকি দোকান' : 'on loan ঋণে ধার') : ''} ${tx.amount} ${creditInfo?.remainingExpensePortion ?? ''}`.toLowerCase(),
      });
    }

    for (const loan of data.loans || []) {
      hits.push({
        id: `loan-${loan.id}`,
        type: 'loan',
        date: loan.date,
        createdAt: loan.createdAt,
        title: loan.lenderName,
        subtitle: loan.note || (isEn ? 'Loan' : 'ঋণ'),
        amount: loan.amount,
        typeLabel: isEn ? 'Loan' : 'ঋণ',
        badgeColor: 'text-[#7C5CFC] dark:text-[#A78BFA]',
        searchTokens: `${loan.lenderName} ${loan.note} loan ঋণ ${loan.amount}`.toLowerCase(),
      });
    }

    for (const rep of data.loanRepayments || []) {
      const lender = loanMap.get(rep.loanId) || '';
      hits.push({
        id: `rep-${rep.id}`,
        type: 'loan',
        date: rep.date,
        createdAt: rep.createdAt,
        title: lender ? `${lender}${rep.note ? ` (${rep.note})` : ''}` : rep.note,
        subtitle: `${isEn ? 'Repayment' : 'ঋণ পরিশোধ'} · ${getAccountLabel(rep.fromAccount, lang)}`,
        amount: rep.amount,
        typeLabel: isEn ? 'Repayment' : 'পরিশোধ',
        badgeColor: 'text-[#7C5CFC] dark:text-[#A78BFA]',
        searchTokens: `${lender} ${rep.note} repayment পরিশোধ ${rep.amount}`.toLowerCase(),
      });
    }

    for (const rec of data.bazarPurchaseLog || []) {
      const title = isEn ? rec.nameEn || rec.name : rec.nameBn || rec.name;
      hits.push({
        id: `bazar-${rec.id}`,
        type: 'bazar',
        date: rec.date,
        createdAt: rec.createdAt,
        title: rec.varietyNote ? `${title} (${rec.varietyNote})` : title,
        subtitle: `${rec.quantity} ${rec.unit}${rec.shopName ? ` · ${rec.shopName}` : ''}`,
        amount: rec.totalPrice,
        typeLabel: isEn ? 'Bazar' : 'বাজার',
        badgeColor: 'text-[#E2136E] dark:text-[#FF4D94]',
        searchTokens: `${rec.name} ${rec.nameBn || ''} ${rec.nameEn || ''} ${rec.varietyNote || ''} ${rec.shopName || ''} bazar বাজার ${rec.totalPrice}`.toLowerCase(),
      });
    }

    for (const err of data.errands || []) {
      const errCat = errandCatMap.get(err.categoryId);
      const errPair = resolveErrandTwoLevelCategory(
        err.categoryId,
        err.subCategoryId,
        errandCatList,
        data.customCategories,
        data.customParentCategories
      );
      const errDisp = getTwoLevelCategoryDisplay(
        errPair.category,
        errPair.subCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides,
        errandCatList
      );
      const errCatLabel = errDisp.isGeneral
        ? errDisp.categoryLabel
        : `${errDisp.categoryLabel} · ${errDisp.subCategoryLabel}`;
      const errEmoji = getTwoLevelCategoryEmoji(
        errPair.category,
        errPair.subCategory,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides,
        errandCatList
      );
      const totalSpent = (err.lines || []).reduce((s, l) => s + l.amount, 0);
      const lineTokens = (err.lines || [])
        .map((l) => `${l.title} ${l.note || ''}`)
        .join(' ');
      hits.push({
        id: `errand-${err.id}`,
        type: 'errand',
        date: err.date,
        createdAt: err.createdAt,
        title: `${errEmoji} ${err.title}`,
        subtitle: `${errCatLabel} · ${err.fromWhom} · ${
          err.status === 'completed'
            ? isEn
              ? 'Completed'
              : 'সম্পন্ন'
            : isEn
              ? 'Active'
              : 'চলমান'
        }`,
        amount: totalSpent > 0 ? totalSpent : err.budgetReceived,
        typeLabel: isEn ? 'Errand' : 'কাজ',
        badgeColor: 'text-[#2B7BE4] dark:text-[#60A5FA]',
        searchTokens: `${err.title} ${err.fromWhom} ${err.note || ''} ${errCatLabel} ${errCat?.nameBn || ''} ${errCat?.nameEn || ''} ${lineTokens} errand family কাজ ফ্যামিলি ${totalSpent} ${err.budgetReceived}`.toLowerCase(),
      });

      for (const line of err.lines || []) {
        const lPair = resolveErrandTwoLevelCategory(
          line.categoryId,
          line.subCategoryId,
          errandCatList,
          data.customCategories,
          data.customParentCategories
        );
        const lDisp = getTwoLevelCategoryDisplay(
          lPair.category,
          lPair.subCategory,
          lang,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides,
          errandCatList
        );
        const lEmoji = getTwoLevelCategoryEmoji(
          lPair.category,
          lPair.subCategory,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides,
          errandCatList
        );
        const lCat = errandCatMap.get(line.categoryId);
        const lCatLabel = lDisp.isGeneral
          ? lDisp.categoryLabel
          : `${lDisp.categoryLabel} · ${lDisp.subCategoryLabel}`;
        hits.push({
          id: `errline-${err.id}-${line.id}`,
          type: 'errand',
          date: line.date,
          createdAt: line.createdAt,
          title: `${lEmoji} ${line.title}`,
          subtitle: `${err.title} · ${lCatLabel} · ${
            line.paidFrom === 'own_money'
              ? isEn
                ? `Own (${getAccountLabel(line.ownAccount || 'cash', lang)})`
                : `নিজের (${getAccountLabel(line.ownAccount || 'cash', lang)})`
              : isEn
                ? 'Home Budget'
                : 'বাড়ির টাকা'
          }`,
          amount: line.amount,
          typeLabel: isEn ? 'Errand' : 'কাজ',
          badgeColor: 'text-[#2B7BE4] dark:text-[#60A5FA]',
          searchTokens: `${line.title} ${line.note || ''} ${err.title} ${err.fromWhom} ${lCatLabel} ${lCat?.nameBn || ''} ${lCat?.nameEn || ''} ${line.amount}`.toLowerCase(),
        });
      }
    }

    return hits.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [data, lang, isEn]);

  const filteredHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const minAmt = minAmountStr.trim() ? parseNumericInput(minAmountStr) : NaN;
    return allHits.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (fromDate && item.date < fromDate) return false;
      if (toDate && item.date > toDate) return false;
      if (Number.isFinite(minAmt) && item.amount < minAmt) return false;
      if (q && !item.searchTokens.includes(q)) return false;
      return true;
    });
  }, [allHits, query, typeFilter, fromDate, toDate, minAmountStr]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Global Search' : 'সব হিসাব খুঁজুন'}
    >
      <div className="w-full sm:max-w-lg max-h-full flex flex-col rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] shadow-2xl overflow-hidden animate-wallet-in">
        <div className="p-4 pb-3 border-b border-[#ECECF1] dark:border-[#2A2536] space-y-3">
          <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto sm:hidden" />

          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Search All Records' : 'সব লেনদেন খুঁজুন'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
              aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#7A8190] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isEn
                  ? 'Note, category (bn/en), friend, or amount...'
                  : 'নোট, ক্যাটাগরি (বাংলা/ইংরেজি), বন্ধু বা টাকা...'
              }
              className="w-full min-h-[44px] pl-9 pr-9 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#7A8190]"
                aria-label={isEn ? 'Clear' : 'মুছুন'}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as SearchRecordType)}
              className="min-h-[38px] px-2.5 rounded-[12px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="all">{isEn ? 'All Types' : 'সব ধরন'}</option>
              <option value="expense">{isEn ? 'Expenses' : 'খরচ'}</option>
              <option value="income">{isEn ? 'Income' : 'আয়'}</option>
              <option value="transfer">{isEn ? 'Transfers' : 'ট্রান্সফার'}</option>
              <option value="savings">{isEn ? 'Reserve' : 'রিজার্ভ'}</option>
              <option value="debt">{isEn ? 'Debts' : 'দেনা-পাওনা'}</option>
              <option value="loan">{isEn ? 'Loans' : 'ঋণ'}</option>
              <option value="bazar">{isEn ? 'Bazar' : 'বাজার'}</option>
              <option value="errand">{isEn ? 'Family Errands' : 'ফ্যামিলি কাজ'}</option>
            </select>

            <input
              type="text"
              inputMode="decimal"
              value={minAmountStr}
              onChange={(e) => setMinAmountStr(e.target.value)}
              placeholder={isEn ? 'Min ৳' : 'কমপক্ষে ৳'}
              className="min-h-[38px] px-2.5 rounded-[12px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />

            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label={isEn ? 'From date' : 'শুরুর তারিখ'}
              className="min-h-[38px] px-2 rounded-[12px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />

            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label={isEn ? 'To date' : 'শেষ তারিখ'}
              className="min-h-[38px] px-2 rounded-[12px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <p className="text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 mb-2 tabular-nums">
            {isEn
              ? `${filteredHits.length} results`
              : `${formatDigits(filteredHits.length, lang)}টি ফলাফল`}
          </p>

          {filteredHits.length === 0 ? (
            <p className="text-sm text-center text-[#7A8190] dark:text-slate-400 py-10">
              {isEn ? 'No matching transactions found' : 'কোনো লেনদেন পাওয়া যায়নি'}
            </p>
          ) : (
            <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
              {filteredHits.slice(0, 80).map((hit) => (
                <div key={hit.id} className="py-2.5 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`text-[11px] font-bold shrink-0 ${hit.badgeColor}`}>
                        [{hit.typeLabel}]
                      </span>
                      <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                        {hit.title}
                      </p>
                    </div>
                    <p className="text-xs text-[#7A8190] dark:text-slate-400 truncate">
                      {hit.subtitle} · {formatBengaliDate(hit.date, true, lang)}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                    {formatTaka(hit.amount, { lang })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
