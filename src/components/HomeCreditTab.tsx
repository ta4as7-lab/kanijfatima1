import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CalendarClock,
  Check,
  Plus,
  Search,
  Store,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  DebtPaymentSplitPart,
  DebtTransaction,
  Friend,
  HisabData,
  ReserveAccountId,
} from '../types';
import {
  computeOpenCreditBreakdown,
  formatBengaliDate,
  formatDigits,
  formatTaka,
  getTodayISO,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
} from '../utils/categories';
import { resolveDisplayNote } from '../utils/systemNotes';
import {
  getCreditDiscount,
  getCreditKind,
  getCreditPaid,
  getCreditRemaining,
  getCreditStatus,
  getCreditStatusLabel,
  getDueDateUrgency,
  isCreditRecord,
  roundMoney,
  SettlementReceiptSummary,
} from '../utils/creditRecords';
import { isInDialogCloseCooldown } from '../utils/dialogBackStack';
import { CategoryIcon } from './CategoryIcon';
import {
  LoanExpenseDetailModal,
  SettleLoanExpenseModal,
} from './LoanExpenseModals';
import { SmartSettleModal } from './SmartSettleModal';

type CreditTypeFilter = 'all' | 'store' | 'person' | 'overdue' | 'due_soon';

type HomeCreditDialogState =
  | { kind: 'none' }
  | { kind: 'detail'; txId: string }
  | { kind: 'settle'; txId: string }
  | { kind: 'smart'; partyId: string };

interface HomeCreditTabProps {
  data: HisabData;
  balances: Record<AccountId | ReserveAccountId, number>;
  onSettleLoanDebt: (
    debtTxId: string,
    params: {
      amount: number;
      discountAmount?: number;
      discountNote?: string;
      account: CashOrReserveAccountId;
      paymentParts?: DebtPaymentSplitPart[];
      date: string;
    }
  ) => SettlementReceiptSummary | null;
  onSmartSettleBatch: (params: {
    friendId: string;
    date: string;
    account: CashOrReserveAccountId;
    paymentParts?: DebtPaymentSplitPart[];
    discountNote?: string;
    allocations: {
      debtTxId: string;
      amount: number;
      discountAmount?: number;
      discountNote?: string;
    }[];
  }) => SettlementReceiptSummary | null;
  onUndoDebtSettlement?: (debtTxId: string, settlementId: string) => void;
  onUndoSettlementBatch?: (batchId: string) => void;
  onUpdateSingleSettlement?: (
    debtTxId: string,
    settlementId: string,
    updates: {
      amount: number;
      discountAmount?: number;
      discountNote?: string;
      account: CashOrReserveAccountId;
      date: string;
    }
  ) => void;
  onOpenAddCredit?: () => void;
  onNavigateDebts?: () => void;
}

interface PartyOpenGroup {
  friend: Friend;
  isStore: boolean;
  records: DebtTransaction[];
  totalRemaining: number;
  oldestDate: string;
  earliestDueDate?: string;
}

export const HomeCreditTab: React.FC<HomeCreditTabProps> = ({
  data,
  balances,
  onSettleLoanDebt,
  onSmartSettleBatch,
  onUndoDebtSettlement,
  onUndoSettlementBatch,
  onUpdateSingleSettlement,
  onOpenAddCredit,
  onNavigateDebts,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();

  const [query, setQuery] = useState('');
  const [partyFilter, setPartyFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<CreditTypeFilter>('all');
  const [sortOrder, setSortOrder] = useState<'oldest' | 'newest'>('oldest');

  const [activeDialog, setActiveDialog] = useState<HomeCreditDialogState>({ kind: 'none' });
  const closeDialog = () => setActiveDialog({ kind: 'none' });

  const friendMap = useMemo(() => {
    const map = new Map<string, Friend>();
    for (const f of data.friends || []) map.set(f.id, f);
    return map;
  }, [data.friends]);

  const breakdown = useMemo(() => computeOpenCreditBreakdown(data), [data]);

  const allOpenCreditTxs = useMemo(() => {
    return (data.debtTransactions || []).filter(
      (tx) => isCreditRecord(tx) && getCreditRemaining(tx) > 0
    );
  }, [data.debtTransactions]);

  const partyOptions = useMemo(() => {
    const seen = new Map<string, Friend>();
    for (const tx of allOpenCreditTxs) {
      const f = friendMap.get(tx.friendId);
      if (f && !seen.has(f.id)) seen.set(f.id, f);
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [allOpenCreditTxs, friendMap]);

  const filteredOpenTxs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allOpenCreditTxs.filter((tx) => {
      if (partyFilter !== 'all' && tx.friendId !== partyFilter) return false;

      const kind = getCreditKind(tx, friendMap);
      const urgency = getDueDateUrgency(tx.dueDate, today);

      if (typeFilter === 'store' && kind !== 'store_credit') return false;
      if (typeFilter === 'person' && kind !== 'person_loan') return false;
      if (typeFilter === 'overdue' && urgency.state !== 'overdue') return false;
      if (
        typeFilter === 'due_soon' &&
        urgency.state !== 'due_soon' &&
        urgency.state !== 'overdue'
      ) {
        return false;
      }

      if (q) {
        const partyName = (friendMap.get(tx.friendId)?.name || '').toLowerCase();
        const disp = getTwoLevelCategoryDisplay(
          tx.expenseCategory || 'others',
          tx.expenseSubCategory,
          lang,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        );
        const noteText = resolveDisplayNote(tx, lang, data.customCategories).toLowerCase();
        if (
          !partyName.includes(q) &&
          !disp.primaryLabel.toLowerCase().includes(q) &&
          !disp.categoryLabel.toLowerCase().includes(q) &&
          !disp.subCategoryLabel.toLowerCase().includes(q) &&
          !noteText.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      const cmp =
        a.date.localeCompare(b.date) ||
        (a.createdAt || 0) - (b.createdAt || 0);
      return sortOrder === 'oldest' ? cmp : -cmp;
    });
    return list;
  }, [
    allOpenCreditTxs,
    partyFilter,
    typeFilter,
    query,
    sortOrder,
    friendMap,
    today,
    lang,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
  ]);

  const { storeGroups, personGroups } = useMemo(() => {
    const groupMap = new Map<string, PartyOpenGroup>();

    for (const tx of filteredOpenTxs) {
      const kind = getCreditKind(tx, friendMap);
      const isStore = kind === 'store_credit';
      const fallbackFriend: Friend = friendMap.get(tx.friendId) || {
        id: tx.friendId,
        name: isStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Person' : 'ব্যক্তি',
        partyType: isStore ? 'store' : 'person',
        createdAt: tx.createdAt,
      };
      const existing = groupMap.get(tx.friendId);
      const rem = getCreditRemaining(tx);

      if (!existing) {
        groupMap.set(tx.friendId, {
          friend: fallbackFriend,
          isStore,
          records: [tx],
          totalRemaining: rem,
          oldestDate: tx.date,
          earliestDueDate: tx.dueDate,
        });
      } else {
        existing.records.push(tx);
        existing.totalRemaining = roundMoney(existing.totalRemaining + rem);
        if (tx.date < existing.oldestDate) existing.oldestDate = tx.date;
        if (
          tx.dueDate &&
          (!existing.earliestDueDate || tx.dueDate < existing.earliestDueDate)
        ) {
          existing.earliestDueDate = tx.dueDate;
        }
      }
    }

    const stores: PartyOpenGroup[] = [];
    const persons: PartyOpenGroup[] = [];
    for (const grp of groupMap.values()) {
      if (grp.isStore) stores.push(grp);
      else persons.push(grp);
    }

    stores.sort((a, b) => b.totalRemaining - a.totalRemaining);
    persons.sort((a, b) => b.totalRemaining - a.totalRemaining);
    return { storeGroups: stores, personGroups: persons };
  }, [filteredOpenTxs, friendMap, isEn]);

  const detailTarget = useMemo(
    () =>
      activeDialog.kind === 'detail'
        ? (data.debtTransactions || []).find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );

  const settleTarget = useMemo(
    () =>
      activeDialog.kind === 'settle'
        ? (data.debtTransactions || []).find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );

  const smartSettleData = useMemo(() => {
    if (activeDialog.kind !== 'smart') return null;
    const openRecords = (data.debtTransactions || []).filter(
      (tx) =>
        tx.friendId === activeDialog.partyId &&
        isCreditRecord(tx) &&
        getCreditRemaining(tx) > 0
    );
    if (openRecords.length === 0) return null;
    const isStore = openRecords.some((tx) => getCreditKind(tx, friendMap) === 'store_credit');
    const party: Friend = friendMap.get(activeDialog.partyId) || {
      id: activeDialog.partyId,
      name: isStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Person' : 'ব্যক্তি',
      partyType: isStore ? 'store' : 'person',
      createdAt: openRecords[0].createdAt,
    };
    return { party, openRecords };
  }, [activeDialog, data.debtTransactions, friendMap, isEn]);

  const openPartySettle = (group: PartyOpenGroup) => {
    const fullPartyOpen = (data.debtTransactions || []).filter(
      (tx) =>
        tx.friendId === group.friend.id &&
        isCreditRecord(tx) &&
        getCreditRemaining(tx) > 0
    );
    if (fullPartyOpen.length >= 2) {
      setActiveDialog({ kind: 'smart', partyId: group.friend.id });
    } else if (fullPartyOpen.length === 1) {
      setActiveDialog({ kind: 'settle', txId: fullPartyOpen[0].id });
    }
  };

  const renderDueBadge = (dueDate: string | undefined) => {
    if (!dueDate) return null;
    const urgency = getDueDateUrgency(dueDate, today);
    if (urgency.state === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-600/12 text-red-700 dark:text-red-300 text-[10px] font-bold">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          {isEn
            ? `Overdue (${formatBengaliDate(dueDate, true, lang)})`
            : `সময় পার (${formatBengaliDate(dueDate, true, lang)})`}
        </span>
      );
    }
    if (urgency.state === 'due_soon') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C] text-[10px] font-bold">
          <CalendarClock className="w-3 h-3 shrink-0" />
          {urgency.daysDiff === 0
            ? isEn
              ? 'Due today'
              : 'আজ পরিশোধের তারিখ'
            : isEn
              ? `Due in ${formatDigits(urgency.daysDiff, lang)}d (${formatBengaliDate(dueDate, true, lang)})`
              : `${formatDigits(urgency.daysDiff, lang)} দিনের মধ্যে (${formatBengaliDate(dueDate, true, lang)})`}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-[#7A8190] dark:text-[#9CA3AF] text-[10px] font-semibold">
        <CalendarClock className="w-3 h-3 shrink-0" />
        {formatBengaliDate(dueDate, true, lang)}
      </span>
    );
  };

  const renderPartyGroupCard = (group: PartyOpenGroup) => {
    const earliestUrgency = getDueDateUrgency(group.earliestDueDate, today);
    return (
      <section
        key={group.friend.id}
        className="wallet-card overflow-hidden"
      >
        {/* Party Header */}
        <div className="p-3.5 sm:p-4 bg-[#FFF4F9]/60 dark:bg-[#2A1A29]/60 border-b border-[rgba(226,19,110,0.08)] dark:border-[rgba(255,77,148,0.12)] flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0 ${
                group.isStore
                  ? 'bg-[#FEF6E9] dark:bg-[#F5A524]/20 text-[#D97706] dark:text-[#FBBF24]'
                  : 'bg-[#F2EEFF] dark:bg-[#7C5CFC]/20 text-[#7C5CFC] dark:text-[#A78BFA]'
              }`}
            >
              {group.isStore ? (
                <Store className="w-5 h-5" />
              ) : (
                <User className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-sm font-extrabold text-[#1F2430] dark:text-[#F5EFF4] line-clamp-2">
                  {group.friend.name}
                </h3>
                <span className="px-1.5 py-0.5 rounded-md bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C] text-[10px] font-bold tabular-nums">
                  {isEn
                    ? `${formatDigits(group.records.length, lang)} open`
                    : `${formatDigits(group.records.length, lang)}টি বাকি`}
                </span>
              </div>
              <p className="text-xs font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums mt-0.5">
                {group.isStore
                  ? isEn
                    ? `Store due: ${formatTaka(group.totalRemaining, { lang })}`
                    : `দোকানে বাকি ${formatTaka(group.totalRemaining, { lang })}`
                  : isEn
                    ? `Total owed: ${formatTaka(group.totalRemaining, { lang })}`
                    : `মোট বাকি ${formatTaka(group.totalRemaining, { lang })}`}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-[#7A8190] dark:text-[#A496A4]">
                <span>
                  {isEn ? 'Oldest:' : 'সবচেয়ে পুরোনো:'}{' '}
                  {formatBengaliDate(group.oldestDate, true, lang)}
                </span>
                {group.earliestDueDate && (
                  <span
                    className={
                      earliestUrgency.state === 'overdue'
                        ? 'font-bold text-red-600 dark:text-red-400'
                        : earliestUrgency.state === 'due_soon'
                          ? 'font-bold text-[#E8590C] dark:text-[#FB923C]'
                          : ''
                    }
                  >
                    · {isEn ? 'Due:' : 'পরিশোধ:'}{' '}
                    {formatBengaliDate(group.earliestDueDate, true, lang)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isInDialogCloseCooldown()) return;
              openPartySettle(group);
            }}
            className="min-h-[38px] px-3.5 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105 text-xs font-bold text-white flex items-center gap-1 whitespace-nowrap shrink-0 shadow-xs"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isEn ? 'Settle' : 'সেটেল'}</span>
          </button>
        </div>

        {/* Individual Open Credit Records */}
        <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
          {group.records.map((tx) => {
            const rem = getCreditRemaining(tx);
            const paid = getCreditPaid(tx);
            const discount = getCreditDiscount(tx);
            const status = getCreditStatus(tx);
            const catId = tx.expenseCategory || 'others';
            const disp = getTwoLevelCategoryDisplay(
              catId,
              tx.expenseSubCategory,
              lang,
              data.customCategories,
              data.customParentCategories,
              data.categoryOverrides
            );
            const rawNote = resolveDisplayNote(tx, lang, data.customCategories);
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

            return (
              <div
                key={tx.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-[#F6F6F8]/60 dark:hover:bg-white/[0.02]"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (isInDialogCloseCooldown()) return;
                    setActiveDialog({ kind: 'detail', txId: tx.id });
                  }}
                  className="flex items-start gap-3 min-w-0 flex-1 text-left"
                >
                  <CategoryIcon
                    categoryId={disp.categoryId}
                    subCategoryId={disp.subCategoryId}
                    customCategories={data.customCategories}
                    customParentCategories={data.customParentCategories}
                    categoryOverrides={data.categoryOverrides}
                    tile
                    tileSize="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] line-clamp-2">
                        {disp.primaryLabel}
                      </span>
                      {status === 'partial' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#F5A524]/15 text-[#B45309] dark:text-[#FBBF24] text-[10px] font-bold">
                          {getCreditStatusLabel(status, lang)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] truncate mt-0.5 tabular-nums">
                      {[
                        !disp.isGeneral ? disp.categoryLabel : null,
                        formatBengaliDate(tx.date, true, lang),
                        paid > 0
                          ? isEn
                            ? `Paid ${formatTaka(paid, { lang })}/${formatTaka(tx.amount, { lang })}`
                            : `শোধ ${formatTaka(paid, { lang })}/${formatTaka(tx.amount, { lang })}`
                          : null,
                        discount > 0
                          ? isEn
                            ? `Discount ${formatTaka(discount, { lang })}`
                            : `ছাড় ${formatTaka(discount, { lang })}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {cleanNote && (
                      <p className="text-[11px] text-[#5B6270] dark:text-[#C5BAC4] truncate mt-0.5">
                        {cleanNote}
                      </p>
                    )}
                    {tx.dueDate && <div className="mt-1">{renderDueBadge(tx.dueDate)}</div>}
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-extrabold text-[#E8590C] dark:text-[#FB923C]">
                      {formatTaka(rem, { lang })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isInDialogCloseCooldown()) return;
                      setActiveDialog({ kind: 'settle', txId: tx.id });
                    }}
                    className="min-h-[36px] px-3 rounded-[12px] border border-[#E2136E]/30 bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] hover:brightness-95 whitespace-nowrap"
                  >
                    {isEn ? 'Settle' : 'সেটেল'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-4">
      {/* Total Open Credit Summary Card */}
      <section className="rounded-[24px] bg-gradient-to-br from-[#FDF1EA] via-white to-[#F2EEFF] dark:from-[#E8590C]/15 dark:via-[#211421] dark:to-[#7C5CFC]/15 border border-[#E8590C]/25 p-4 space-y-3 shadow-[0_6px_20px_rgba(226,19,110,0.06)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#E8590C] dark:text-[#FB923C] flex items-center gap-1.5">
              <Store className="w-4 h-4 shrink-0" />
              <span>{isEn ? 'Total Unpaid Credit' : 'মোট বাকি'}</span>
            </p>
            <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
              {formatTaka(breakdown.total, { lang })}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onOpenAddCredit && (
              <button
                type="button"
                onClick={onOpenAddCredit}
                className="min-h-[38px] px-3 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white flex items-center gap-1 whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isEn ? 'Buy on Credit' : 'বাকিতে যোগ'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="rounded-xl bg-white/85 dark:bg-[#121018]/80 border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2">
            <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF]">
              {isEn ? 'Store Credit' : 'দোকানের বাকি (বাকিতে ক্রয়)'}
            </p>
            <p className="font-extrabold text-[#E8590C] dark:text-[#FB923C] mt-0.5">
              {formatTaka(breakdown.storeCreditTotal, { lang })}{' '}
              <span className="text-[10px] font-semibold text-[#7A8190]">
                ({formatDigits(breakdown.storeCount, lang)}{' '}
                {isEn ? 'stores' : 'দোকান'})
              </span>
            </p>
          </div>
          <div className="rounded-xl bg-white/85 dark:bg-[#121018]/80 border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2">
            <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF]">
              {isEn ? 'Person Expense Loans' : 'ব্যক্তির কাছে ধার'}
            </p>
            <p className="font-extrabold text-[#7C5CFC] dark:text-[#A78BFA] mt-0.5">
              {formatTaka(breakdown.personLoanTotal, { lang })}{' '}
              <span className="text-[10px] font-semibold text-[#7A8190]">
                ({formatDigits(breakdown.personLoanCount, lang)}
                {isEn ? ' open' : 'টি'})
              </span>
            </p>
          </div>
        </div>
      </section>

      {allOpenCreditTxs.length === 0 ? (
        <section className="wallet-card p-6 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-full bg-[#E8F7F0] dark:bg-[#1FA971]/20 text-[#1FA971] dark:text-[#34D399] flex items-center justify-center mx-auto">
            <Wallet className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
            {isEn ? 'No unpaid store credits or expense loans!' : 'কোনো বাকি নেই!'}
          </p>
          <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF]">
            {isEn
              ? 'When you add an expense using "Buy on Credit" or "Loan", it will appear here until settled.'
              : 'খরচ যোগ করার সময় "বাকিতে ক্রয়" বা "ঋণ/ধার" ব্যবহার করলে পরিশোধ না হওয়া পর্যন্ত এখানে দেখাবে।'}
          </p>
        </section>
      ) : (
        <>
          {/* Search + Party + Filter Chips */}
          <section className="wallet-card p-3.5 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[#7A8190] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search store, person, or note...'
                      : 'দোকান, ব্যক্তি বা নোট খুঁজুন...'
                  }
                  className="w-full min-h-[40px] pl-9 pr-8 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7A8190]"
                    aria-label={isEn ? 'Clear search' : 'খোঁজা মুছুন'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={partyFilter}
                onChange={(e) => setPartyFilter(e.target.value)}
                className="min-h-[40px] px-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
              >
                <option value="all">
                  {isEn ? 'All stores & people' : 'সব দোকান ও ব্যক্তি'}
                </option>
                {partyOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) => (prev === 'oldest' ? 'newest' : 'oldest'))
                }
                className="min-h-[40px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>
                  {sortOrder === 'oldest'
                    ? isEn
                      ? 'Oldest first'
                      : 'আগেরটা আগে'
                    : isEn
                      ? 'Newest first'
                      : 'নতুন আগে'}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', bn: 'সব', en: 'All' },
                  { id: 'store', bn: 'দোকান (বাকিতে ক্রয়)', en: 'Stores' },
                  { id: 'person', bn: 'ব্যক্তি (ধার)', en: 'People' },
                  { id: 'overdue', bn: 'সময় পার হয়েছে', en: 'Overdue' },
                  { id: 'due_soon', bn: '৩ দিনের মধ্যে', en: 'Due ≤3d' },
                ] as const
              ).map((chip) => {
                const active = typeFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setTypeFilter(chip.id)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[#E2136E] text-white'
                        : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#7A8190] dark:text-[#9CA3AF] border border-[#ECECF1] dark:border-[#2A2536]'
                    }`}
                  >
                    {isEn ? chip.en : chip.bn}
                  </button>
                );
              })}
            </div>
          </section>

          {storeGroups.length === 0 && personGroups.length === 0 ? (
            <section className="wallet-card p-6 text-center text-xs text-[#7A8190] dark:text-[#9CA3AF]">
              {isEn
                ? 'No matching unpaid records found.'
                : 'আপনার ফিল্টার অনুযায়ী কোনো বাকি পাওয়া যায়নি।'}
            </section>
          ) : (
            <div className="space-y-4">
              {/* Group 1: Store Credits */}
              {storeGroups.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wide text-[#E8590C] dark:text-[#FB923C] flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5" />
                      <span>
                        {isEn
                          ? 'Stores (Buy on Credit)'
                          : 'দোকানের বাকি (বাকিতে ক্রয়)'}
                      </span>
                    </h2>
                    {onNavigateDebts && (
                      <button
                        type="button"
                        onClick={onNavigateDebts}
                        className="text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] hover:underline"
                      >
                        {isEn ? 'All in Debts →' : 'দেনা-পাওনায় দেখুন →'}
                      </button>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {storeGroups.map(renderPartyGroupCard)}
                  </div>
                </div>
              )}

              {/* Group 2: Person Expense Loans */}
              {personGroups.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wide text-[#7C5CFC] dark:text-[#A78BFA] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>
                        {isEn ? 'Borrowed from People' : 'ব্যক্তির কাছে ধার'}
                      </span>
                    </h2>
                    {onNavigateDebts && storeGroups.length === 0 && (
                      <button
                        type="button"
                        onClick={onNavigateDebts}
                        className="text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] hover:underline"
                      >
                        {isEn ? 'All in Debts →' : 'দেনা-পাওনায় দেখুন →'}
                      </button>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {personGroups.map(renderPartyGroupCard)}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Single Record Settle Modal */}
      <SettleLoanExpenseModal
        tx={settleTarget}
        friends={data.friends}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        balances={balances}
        defaultAccount={data.settings.lastUsedAccount || 'cash'}
        lang={lang}
        onClose={closeDialog}
        onConfirmSettle={(debtTxId, params) => onSettleLoanDebt(debtTxId, params)}
      />

      {/* Smart Settle Modal (>= 2 open records) */}
      <SmartSettleModal
        isOpen={Boolean(smartSettleData)}
        party={smartSettleData?.party || null}
        openRecords={smartSettleData?.openRecords || []}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        balances={balances}
        defaultAccount={data.settings.lastUsedAccount || 'cash'}
        lang={lang}
        onClose={closeDialog}
        onConfirmBatch={(params) =>
          smartSettleData
            ? onSmartSettleBatch({ ...params, friendId: smartSettleData.party.id })
            : null
        }
      />

      {/* Detail Modal */}
      <LoanExpenseDetailModal
        tx={detailTarget}
        friends={data.friends}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        lang={lang}
        onClose={closeDialog}
        onOpenSettle={(tx) => setActiveDialog({ kind: 'settle', txId: tx.id })}
        onUndoSettlement={
          onUndoDebtSettlement
            ? (txId, stId) => onUndoDebtSettlement(txId, stId)
            : undefined
        }
        onUndoSettlementBatch={onUndoSettlementBatch}
        onUpdateSingleSettlement={onUpdateSingleSettlement}
      />
    </div>
  );
};
