import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  FileText,
  Home,
  Image as ImageIcon,
} from 'lucide-react';
import {
  BazarLeftoverAction,
  BazarListItem,
  BazarSavedTemplate,
  BazarTripBudget,
  BazarUnit,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  ErrandLeftoverAction,
  ErrandTripBudget,
  HisabData,
  TabId,
} from '../types';
import {
  formatTaka,
  getBazarExtraDebtSummary,
  getCurrentMonthKey,
  getMonthKeyFromDate,
  roundMoney,
} from '../utils/bengali';
import { BazarView } from './BazarView';
import { ErrandsSection } from './ErrandsSection';

interface FamilyExpenseViewProps {
  data: HisabData;
  onNavigateTab: (tab: TabId) => void;
  // Bazar props
  onAddBazarItem: (
    item: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>
  ) => void;
  onUpdateBazarItem: (
    id: string,
    updates: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>
  ) => void;
  onMoveBazarItemShop: (id: string, targetShopName?: string) => void;
  onDeleteBazarItem: (id: string) => void;
  onMarkBazarItemBought: (payload: {
    itemId: string;
    actualQty: number;
    actualUnit: BazarUnit;
    actualTotalPrice: number;
    pricePerUnit: number;
    shopName?: string;
  }) => void;
  onGroupPayBazarShop: (payload: {
    shopName?: string;
    totalPaid: number;
    account?: CashOrReserveAccountId;
    entries: {
      itemId: string;
      actualQty: number;
      actualUnit: BazarUnit;
      actualTotalPrice: number;
      pricePerUnit: number;
    }[];
  }) => void;
  onUnmarkBazarItemBought: (itemId: string) => void;
  onToggleBazarFavorite: (itemKey: string) => void;
  onSaveBazarBudget: (
    tripBudget: BazarTripBudget,
    monthKey: string,
    monthlyBudget: number
  ) => void;
  onSaveErrandBudget: (
    tripBudget: ErrandTripBudget,
    monthKey: string,
    monthlyBudget: number
  ) => void;
  onFinishBazarTrip: (params: {
    account: CashOrReserveAccountId;
    date: string;
    recordMode: 'single' | 'per_category';
    leftoverAction?: BazarLeftoverAction;
    leftoverReturnedAmount?: number;
    leftoverKeptAmount?: number;
    returnAccount?: CashOrReserveAccountId;
    extraPaidAccount?: CashOrReserveAccountId;
  }) => void;
  onDeleteFinishedBazarTrip: (tripId: string) => void;
  onSaveBazarTemplate: (name: string) => void;
  onLoadBazarTemplate: (tpl: BazarSavedTemplate) => void;
  onDeleteBazarTemplate: (id: string) => void;
  onSaveBazarCustomNode: (input: {
    level: 1 | 2 | 3;
    l1Id?: string;
    l2Id?: string;
    nameBn: string;
    nameEn: string;
    defaultUnit?: BazarUnit;
    isService?: boolean;
  }) => { id: string; l1Id?: string; l2Id?: string };
  onRenameBazarNode: (nodeId: string, nameBn: string, nameEn: string) => void;
  onToggleHideBazarNode: (nodeId: string) => void;
  // Errand props
  onCreateErrand: (payload: {
    title: string;
    categoryId: string;
    subCategoryId?: string;
    fromWhom: string;
    budgetReceived: number;
    date: string;
    note?: string;
    saveAsTemplate?: boolean;
  }) => void;
  onUpdateErrand: (
    errandId: string,
    payload: {
      title: string;
      categoryId: string;
      subCategoryId?: string;
      fromWhom: string;
      budgetReceived: number;
      date: string;
      note?: string;
    }
  ) => void;
  onDeleteErrand: (errandId: string) => void;
  onAddErrandExtraCash: (errandId: string, amount: number, date: string, note?: string) => void;
  onSaveErrandSpendingLine: (
    errandId: string,
    line: {
      title: string;
      amount: number;
      categoryId: string;
      subCategoryId?: string;
      date: string;
      paidFrom: 'home_budget' | 'own_money';
      ownAccount?: CashAccountId;
      receiptPhotoDataUrl?: string;
      note?: string;
    },
    editLineId?: string
  ) => void;
  onDeleteErrandSpendingLine: (errandId: string, lineId: string) => void;
  onFinishErrand: (
    errandId: string,
    params: {
      date: string;
      leftoverAction?: ErrandLeftoverAction;
      leftoverReturnedAmount?: number;
      leftoverKeptAmount?: number;
      returnAccount?: CashAccountId;
      extraResolution?: 'receivable' | 'writeoff';
      extraPaidAccount?: CashAccountId;
    }
  ) => void;
  onReopenErrand: (errandId: string) => void;
  onDeleteErrandTemplate: (templateId: string) => void;
  onCreateErrandCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  // Reports & toast
  onOpenReportImage?: () => void;
  onOpenReportPdf?: () => void;
  onNotify: (msg: string) => void;
}

export const FamilyExpenseView: React.FC<FamilyExpenseViewProps> = ({
  data,
  onNavigateTab,
  onAddBazarItem,
  onUpdateBazarItem,
  onMoveBazarItemShop,
  onDeleteBazarItem,
  onMarkBazarItemBought,
  onGroupPayBazarShop,
  onUnmarkBazarItemBought,
  onToggleBazarFavorite,
  onSaveBazarBudget,
  onSaveErrandBudget,
  onFinishBazarTrip,
  onDeleteFinishedBazarTrip,
  onSaveBazarTemplate,
  onLoadBazarTemplate,
  onDeleteBazarTemplate,
  onSaveBazarCustomNode,
  onRenameBazarNode,
  onToggleHideBazarNode,
  onCreateErrand,
  onUpdateErrand,
  onDeleteErrand,
  onAddErrandExtraCash,
  onSaveErrandSpendingLine,
  onDeleteErrandSpendingLine,
  onFinishErrand,
  onReopenErrand,
  onDeleteErrandTemplate,
  onCreateErrandCategory,
  onOpenReportImage,
  onOpenReportPdf,
  onNotify,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const currentMonth = getCurrentMonthKey();

  const [sectionTab, setSectionTab] = useState<'bazar' | 'errands'>('bazar');

  const householdName =
    data.settings.userName?.trim() ||
    data.bazarBudget?.fromWhom?.trim() ||
    (isEn ? 'Family' : 'পরিবার');

  // Combined monthly Home Budget money received, spent, remaining, and open receivable
  const familySummary = useMemo(() => {
    let homeReceived = 0;
    let homeSpent = 0;

    // 1. Finished Bazar trips this month with home_budget
    for (const trip of data.bazarHistory || []) {
      if (getMonthKeyFromDate(trip.date) !== currentMonth) continue;
      if ((trip.sourceType || 'home_budget') === 'home_budget') {
        homeReceived += trip.budget || 0;
        homeSpent += trip.totalSpent || 0;
      }
    }

    // 2. Active Bazar budget/bought if home_budget
    if ((data.bazarBudget?.sourceType || 'home_budget') === 'home_budget') {
      homeReceived += data.bazarBudget?.tripBudget || 0;
      const activeBought = (data.bazarList || [])
        .filter((i) => i.bought)
        .reduce((s, i) => s + (i.actualTotalPrice || 0), 0);
      homeSpent += activeBought;
    }

    // 3. Family Errands in current month
    for (const err of data.errands || []) {
      if (getMonthKeyFromDate(err.date) === currentMonth) {
        homeReceived += err.budgetReceived || 0;
      }
      for (const extra of err.extraCashHistory || []) {
        if (getMonthKeyFromDate(extra.date) === currentMonth) {
          homeReceived += extra.amount;
        }
      }
      for (const line of err.lines || []) {
        if (
          line.paidFrom === 'home_budget' &&
          getMonthKeyFromDate(line.date) === currentMonth
        ) {
          homeSpent += line.amount;
        }
      }
    }

    // 4. Open Home Receivables across Bazar + Errands
    let openReceivable = 0;
    for (const tx of data.debtTransactions || []) {
      if (!tx.isBazarExtra) continue;
      const sum = getBazarExtraDebtSummary(tx);
      openReceivable += sum.remaining;
    }

    // 5. Monthly Bazar & Errand budget status
    let bazarMonthSpent = 0;
    for (const trip of data.bazarHistory || []) {
      if (getMonthKeyFromDate(trip.date) === currentMonth) bazarMonthSpent += trip.totalSpent || 0;
    }
    bazarMonthSpent += (data.bazarList || [])
      .filter((i) => i.bought)
      .reduce((s, i) => s + (i.actualTotalPrice || 0), 0);

    let errandMonthSpent = 0;
    for (const err of data.errands || []) {
      for (const line of err.lines || []) {
        if (getMonthKeyFromDate(line.date) === currentMonth) {
          errandMonthSpent += line.amount;
        }
      }
    }

    return {
      homeReceived: roundMoney(homeReceived),
      homeSpent: roundMoney(homeSpent),
      homeRemaining: roundMoney(Math.max(0, homeReceived - homeSpent)),
      openReceivable: roundMoney(openReceivable),
      bazarMonthBudget: data.bazarMonthlyBudgets?.[currentMonth] || 0,
      bazarMonthSpent: roundMoney(bazarMonthSpent),
      errandMonthBudget: data.errandMonthlyBudgets?.[currentMonth] || 0,
      errandMonthSpent: roundMoney(errandMonthSpent),
    };
  }, [
    data.bazarHistory,
    data.bazarBudget,
    data.bazarList,
    data.bazarMonthlyBudgets,
    data.errands,
    data.errandMonthlyBudgets,
    data.debtTransactions,
    currentMonth,
  ]);

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center shrink-0">
            <Home className="w-4 h-4" />
          </div>
          <h1 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F5EFF4] truncate">
            {isEn ? 'Family Expense' : 'ফ্যামিলি এক্সপেন্স'}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenReportImage && (
            <button
              type="button"
              onClick={onOpenReportImage}
              className="min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A1A29] inline-flex items-center gap-1 shrink-0"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94]" />
              <span>{isEn ? 'Report' : 'রিপোর্ট'}</span>
            </button>
          )}
          {onOpenReportPdf && (
            <button
              type="button"
              onClick={onOpenReportPdf}
              aria-label={isEn ? 'Create PDF' : 'PDF তৈরি করুন'}
              className="min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A1A29] inline-flex items-center gap-1 shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94]" />
              <span>PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Combined Monthly Family Summary Card */}
      <section className="wallet-card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#7A8190] dark:text-[#A496A4]">
            {isEn ? `Household: ${householdName}` : `পরিবার: ${householdName}`}
          </span>
          {familySummary.openReceivable > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('debts')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FFF0EB] dark:bg-[#E8590C]/20 text-[#E8590C] text-[11px] font-bold tabular-nums hover:brightness-95"
            >
              <span>
                {isEn
                  ? `Receivable ${formatTaka(familySummary.openReceivable, { lang })}`
                  : `বাড়ির কাছে পাওনা ${formatTaka(familySummary.openReceivable, { lang })}`}
              </span>
              <ChevronRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <p className="text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums leading-relaxed">
          {isEn ? (
            <>
              Home money this month: Received{' '}
              <span className="font-extrabold">{formatTaka(familySummary.homeReceived, { lang })}</span>
              {' • '}Spent{' '}
              <span className="font-extrabold text-[#E2136E]">{formatTaka(familySummary.homeSpent, { lang })}</span>
              {' • '}Left{' '}
              <span className="font-extrabold text-[#1FA971]">{formatTaka(familySummary.homeRemaining, { lang })}</span>
            </>
          ) : (
            <>
              বাড়ির টাকা এই মাসে: পেয়েছি{' '}
              <span className="font-extrabold">{formatTaka(familySummary.homeReceived, { lang })}</span>
              {' • '}খরচ{' '}
              <span className="font-extrabold text-[#E2136E]">{formatTaka(familySummary.homeSpent, { lang })}</span>
              {' • '}বাকি{' '}
              <span className="font-extrabold text-[#1FA971]">{formatTaka(familySummary.homeRemaining, { lang })}</span>
            </>
          )}
        </p>

        {(familySummary.bazarMonthBudget > 0 || familySummary.errandMonthBudget > 0) && (
          <div className="flex flex-wrap gap-2 pt-1 border-t border-[rgba(226,19,110,0.08)] text-[11px] tabular-nums">
            {familySummary.bazarMonthBudget > 0 && (() => {
              const pct = Math.round((familySummary.bazarMonthSpent / familySummary.bazarMonthBudget) * 100);
              return (
                <span
                  className={`px-2 py-0.5 rounded-lg font-semibold ${
                    pct >= 100
                      ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                      : pct >= 80
                        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                        : 'bg-[#FFF4F9] dark:bg-[#150B14] text-[#7A8190] dark:text-[#A496A4]'
                  }`}
                >
                  {isEn ? 'Bazar budget:' : 'বাজার বাজেট:'}{' '}
                  {formatTaka(familySummary.bazarMonthSpent, { lang })} /{' '}
                  {formatTaka(familySummary.bazarMonthBudget, { lang })} ({pct}%)
                </span>
              );
            })()}
            {familySummary.errandMonthBudget > 0 && (() => {
              const pct = Math.round((familySummary.errandMonthSpent / familySummary.errandMonthBudget) * 100);
              return (
                <span
                  className={`px-2 py-0.5 rounded-lg font-semibold ${
                    pct >= 100
                      ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                      : pct >= 80
                        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                        : 'bg-[#FFF4F9] dark:bg-[#150B14] text-[#7A8190] dark:text-[#A496A4]'
                  }`}
                >
                  {isEn ? 'Errands budget:' : 'কাজের বাজেট:'}{' '}
                  {formatTaka(familySummary.errandMonthSpent, { lang })} /{' '}
                  {formatTaka(familySummary.errandMonthBudget, { lang })} ({pct}%)
                </span>
              );
            })()}
          </div>
        )}
      </section>

      {/* Main Segmented Control: Bazar | Errands */}
      <div className="segmented-track" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'bazar'}
          onClick={() => setSectionTab('bazar')}
          className={`segmented-btn ${
            sectionTab === 'bazar' ? 'segmented-btn-active-pink' : ''
          }`}
        >
          {isEn ? 'Bazar' : 'বাজার'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'errands'}
          onClick={() => setSectionTab('errands')}
          className={`segmented-btn ${
            sectionTab === 'errands' ? 'segmented-btn-active-pink' : ''
          }`}
        >
          {isEn ? 'Errands' : 'কাজ'}
        </button>
      </div>

      {sectionTab === 'bazar' ? (
        <BazarView
          data={data}
          embeddedMode
          onAddItem={onAddBazarItem}
          onUpdateItem={onUpdateBazarItem}
          onMoveItemShop={onMoveBazarItemShop}
          onDeleteItem={onDeleteBazarItem}
          onMarkItemBought={onMarkBazarItemBought}
          onGroupPayShop={onGroupPayBazarShop}
          onUnmarkItemBought={onUnmarkBazarItemBought}
          onToggleFavorite={onToggleBazarFavorite}
          onSaveBudget={onSaveBazarBudget}
          onFinishTrip={onFinishBazarTrip}
          onDeleteFinishedTrip={onDeleteFinishedBazarTrip}
          onSaveTemplate={onSaveBazarTemplate}
          onLoadTemplate={onLoadBazarTemplate}
          onDeleteTemplate={onDeleteBazarTemplate}
          onSaveCustomNode={onSaveBazarCustomNode}
          onRenameNode={onRenameBazarNode}
          onToggleHideNode={onToggleHideBazarNode}
          onOpenReportImage={onOpenReportImage}
          onOpenReportPdf={onOpenReportPdf}
          onNotify={onNotify}
        />
      ) : (
        <ErrandsSection
          data={data}
          onCreateErrand={onCreateErrand}
          onUpdateErrand={onUpdateErrand}
          onDeleteErrand={onDeleteErrand}
          onAddExtraCash={onAddErrandExtraCash}
          onSaveSpendingLine={onSaveErrandSpendingLine}
          onDeleteSpendingLine={onDeleteErrandSpendingLine}
          onFinishErrand={onFinishErrand}
          onReopenErrand={onReopenErrand}
          onDeleteErrandTemplate={onDeleteErrandTemplate}
          onCreateErrandCategory={onCreateErrandCategory}
          onSaveErrandBudget={onSaveErrandBudget}
        />
      )}
    </div>
  );
};
