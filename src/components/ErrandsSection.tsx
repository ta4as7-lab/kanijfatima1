import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  CashAccountId,
  CategoryGroupId,
  ErrandCategory,
  ErrandLeftoverAction,
  ErrandSpendingLine,
  ErrandTripBudget,
  FamilyErrand,
  HisabData,
} from '../types';
import {
  computeAccountBalances,
  daysBetween,
  formatBengaliDate,
  formatDigits,
  formatPercent,
  formatTaka,
  getAccountLabel,
  getBazarExtraDebtSummary,
  getCurrentMonthKey,
  getMonthKeyFromDate,
  getTodayISO,
  roundMoney,
  isCashAccount,
} from '../utils/bengali';
import {
  getParentCategories,
  getTwoLevelCategoryDisplay,
} from '../utils/categories';
import { getTwoLevelCategoryEmoji } from '../utils/emoji';
import {
  buildInitialErrandCategories,
  hasErrandCategoryConflict,
  LEGACY_ERRAND_CATEGORY_MAP,
  resolveErrandTwoLevelCategory,
} from '../utils/errandCategories';
import { CategoryIcon } from './CategoryIcon';
import { ErrandBudgetModal } from './ErrandBudgetModal';
import {
  ErrandAddLineModal,
  ErrandCreateEditModal,
  ErrandExtraCashModal,
  ErrandFinishModal,
  ReceiptPhotoLightbox,
} from './ErrandModals';

interface ErrandsSectionProps {
  data: HisabData;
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
  onAddExtraCash: (errandId: string, amount: number, date: string, note?: string) => void;
  onSaveSpendingLine: (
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
  onDeleteSpendingLine: (errandId: string, lineId: string) => void;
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
  onSaveErrandBudget: (
    tripBudget: ErrandTripBudget,
    monthKey: string,
    monthlyBudget: number
  ) => void;
}

export const ErrandsSection: React.FC<ErrandsSectionProps> = ({
  data,
  onCreateErrand,
  onUpdateErrand,
  onDeleteErrand,
  onAddExtraCash,
  onSaveSpendingLine,
  onDeleteSpendingLine,
  onFinishErrand,
  onReopenErrand,
  onDeleteErrandTemplate,
  onCreateErrandCategory,
  onSaveErrandBudget,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();
  const currentMonth = getCurrentMonthKey();

  const [statusTab, setStatusTab] = useState<'active' | 'completed'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');

  const [createModalState, setCreateModalState] = useState<{
    open: boolean;
    editErrand: FamilyErrand | null;
  }>({ open: false, editErrand: null });
  const [lineModalState, setLineModalState] = useState<{
    errand: FamilyErrand;
    editLine: ErrandSpendingLine | null;
  } | null>(null);
  const [extraCashTarget, setExtraCashTarget] = useState<FamilyErrand | null>(null);
  const [finishTarget, setFinishTarget] = useState<FamilyErrand | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
  } | null>(null);

  const balances = useMemo(() => computeAccountBalances(data), [data]);

  const errandCategories: ErrandCategory[] = useMemo(() => {
    const raw =
      data.errandCategories && data.errandCategories.length > 0
        ? data.errandCategories
        : buildInitialErrandCategories(data.customCategories);
    const unique: ErrandCategory[] = [];
    for (const c of raw) {
      if (!hasErrandCategoryConflict(unique, c)) {
        unique.push(c);
      }
    }
    return unique;
  }, [data.errandCategories, data.customCategories]);

  const categoryMap = useMemo(
    () => new Map(errandCategories.map((c) => [c.id, c])),
    [errandCategories]
  );

  const parentFilterCategories = useMemo(
    () =>
      getParentCategories(
        data.customParentCategories,
        data.categoryOverrides,
        data.hiddenCategoryIds,
        data.categoryOrder,
        false,
        false
      ),
    [
      data.customParentCategories,
      data.categoryOverrides,
      data.hiddenCategoryIds,
      data.categoryOrder,
    ]
  );

  const parentFilterIds = useMemo(
    () => new Set(parentFilterCategories.map((p) => p.id)),
    [parentFilterCategories]
  );

  useEffect(() => {
    if (catFilter === 'all') return;
    if (parentFilterIds.has(catFilter) || categoryMap.has(catFilter)) return;
    const legacyTarget = LEGACY_ERRAND_CATEGORY_MAP[catFilter];
    if (legacyTarget && categoryMap.has(legacyTarget)) {
      setCatFilter(legacyTarget);
    } else {
      setCatFilter('all');
    }
  }, [catFilter, categoryMap, parentFilterIds]);

  const rememberedSenders = useMemo(() => {
    const list: string[] = [];
    for (const err of data.errands || []) {
      if (err.fromWhom?.trim()) list.push(err.fromWhom.trim());
    }
    if (data.bazarBudget?.fromWhom) list.push(data.bazarBudget.fromWhom);
    return list;
  }, [data.errands, data.bazarBudget?.fromWhom]);

  const allErrands = data.errands || [];
  const activeCount = useMemo(
    () => allErrands.filter((e) => e.status === 'active').length,
    [allErrands]
  );
  const completedCount = useMemo(
    () => allErrands.filter((e) => e.status === 'completed').length,
    [allErrands]
  );

  const filteredErrands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allErrands
      .filter((e) => e.status === statusTab)
      .filter((e) => {
        if (catFilter !== 'all') {
          const ePair = resolveErrandTwoLevelCategory(
            e.categoryId,
            e.subCategoryId,
            errandCategories,
            data.customCategories,
            data.customParentCategories
          );
          if (parentFilterIds.has(catFilter)) {
            if (ePair.category !== catFilter) return false;
          } else {
            const filterPair = resolveErrandTwoLevelCategory(
              catFilter,
              undefined,
              errandCategories,
              data.customCategories,
              data.customParentCategories
            );
            const matchesErrand =
              e.categoryId === catFilter ||
              e.subCategoryId === catFilter ||
              (ePair.category === filterPair.category &&
                (filterPair.subCategory === 'general' ||
                  ePair.subCategory === filterPair.subCategory));
            if (!matchesErrand) return false;
          }
        }
        if (!q) return true;
        const ePair = resolveErrandTwoLevelCategory(
          e.categoryId,
          e.subCategoryId,
          errandCategories,
          data.customCategories,
          data.customParentCategories
        );
        const disp = getTwoLevelCategoryDisplay(
          ePair.category,
          ePair.subCategory,
          lang,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides,
          errandCategories
        );
        const cat = categoryMap.get(e.categoryId);
        const hay = [
          e.title,
          e.fromWhom,
          e.note || '',
          disp.categoryLabel,
          disp.primaryLabel,
          disp.subCategoryLabel,
          cat?.nameBn || '',
          cat?.nameEn || '',
          ...e.lines.map((l) => `${l.title} ${l.note || ''}`),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [
    allErrands,
    statusTab,
    catFilter,
    searchQuery,
    categoryMap,
    parentFilterIds,
    errandCategories,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    lang,
  ]);

  // Monthly Category & Sender breakdown for Completed/Current Month stats
  const monthlyStats = useMemo(() => {
    const byCat = new Map<string, { category: string; subCategory: string; amt: number }>();
    const bySender = new Map<string, { received: number; spent: number }>();
    let totalSpent = 0;

    for (const err of allErrands) {
      const sender = err.fromWhom || (isEn ? 'Home' : 'বাড়ি');
      const curSender = bySender.get(sender) || { received: 0, spent: 0 };
      if (getMonthKeyFromDate(err.date) === currentMonth) {
        const rec =
          (err.budgetReceived || 0) +
          (err.extraCashHistory || []).reduce((s, c) => s + c.amount, 0);
        curSender.received += rec;
      }
      for (const line of err.lines) {
        if (getMonthKeyFromDate(line.date) !== currentMonth) continue;
        totalSpent += line.amount;
        const pair = resolveErrandTwoLevelCategory(
          line.categoryId,
          line.subCategoryId,
          errandCategories,
          data.customCategories,
          data.customParentCategories
        );
        const key = `${pair.category}::${pair.subCategory}`;
        const existing = byCat.get(key) || {
          category: pair.category,
          subCategory: pair.subCategory,
          amt: 0,
        };
        existing.amt += line.amount;
        byCat.set(key, existing);
        curSender.spent += line.amount;
      }
      if (curSender.received > 0 || curSender.spent > 0) {
        bySender.set(sender, curSender);
      }
    }

    return {
      totalSpent: roundMoney(totalSpent),
      catBreakdown: Array.from(byCat.entries())
        .map(([id, val]) => ({
          id,
          category: val.category,
          subCategory: val.subCategory,
          amt: roundMoney(val.amt),
        }))
        .sort((a, b) => b.amt - a.amt),
      senderBreakdown: Array.from(bySender.entries()).map(([name, val]) => ({
        name,
        received: roundMoney(val.received),
        spent: roundMoney(val.spent),
      })),
    };
  }, [
    allErrands,
    currentMonth,
    isEn,
    errandCategories,
    data.customCategories,
    data.customParentCategories,
  ]);

  const getCategoryName = (catId: string, subCatId?: string) => {
    const pair = resolveErrandTwoLevelCategory(
      catId,
      subCatId,
      errandCategories,
      data.customCategories,
      data.customParentCategories
    );
    const disp = getTwoLevelCategoryDisplay(
      pair.category,
      pair.subCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides,
      errandCategories
    );
    return disp.isGeneral
      ? disp.categoryLabel
      : `${disp.categoryLabel} · ${disp.subCategoryLabel}`;
  };

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);

  const isAnyErrandModalOpen =
    createModalState.open ||
    Boolean(lineModalState) ||
    Boolean(extraCashTarget) ||
    Boolean(finishTarget) ||
    Boolean(lightboxPhoto) ||
    budgetModalOpen;

  const closeTopErrandModal = useCallback(() => {
    if (lightboxPhoto) {
      setLightboxPhoto(null);
      return;
    }
    if (lineModalState) {
      setLineModalState(null);
      return;
    }
    if (extraCashTarget) {
      setExtraCashTarget(null);
      return;
    }
    if (finishTarget) {
      setFinishTarget(null);
      return;
    }
    if (createModalState.open) {
      setCreateModalState({ open: false, editErrand: null });
      return;
    }
    if (budgetModalOpen) {
      setBudgetModalOpen(false);
      return;
    }
  }, [
    lightboxPhoto,
    lineModalState,
    extraCashTarget,
    finishTarget,
    createModalState.open,
    budgetModalOpen,
  ]);

  useDialogBackAndCooldown(isAnyErrandModalOpen, closeTopErrandModal);
  const currentMonthlyErrandBudget = data.errandMonthlyBudgets?.[currentMonth] || 0;
  const currentMonthlyErrandRemaining = roundMoney(
    currentMonthlyErrandBudget - monthlyStats.totalSpent
  );
  const currentMonthlyErrandPct =
    currentMonthlyErrandBudget > 0
      ? (monthlyStats.totalSpent / currentMonthlyErrandBudget) * 100
      : 0;
  const errandCategoryBudgets = useMemo(
    () => data.errandBudget?.categoryBudgets || {},
    [data.errandBudget?.categoryBudgets]
  );

  const doesLineMatchLimitId = (
    lineCategoryId: string,
    lineSubCategoryId: string | undefined,
    limitId: string
  ): boolean => {
    if (lineCategoryId === limitId || lineSubCategoryId === limitId) return true;
    const linePair = resolveErrandTwoLevelCategory(
      lineCategoryId,
      lineSubCategoryId,
      errandCategories,
      data.customCategories,
      data.customParentCategories
    );
    const limitPair = resolveErrandTwoLevelCategory(
      limitId,
      undefined,
      errandCategories,
      data.customCategories,
      data.customParentCategories
    );
    if (limitPair.subCategory === 'general') {
      return linePair.category === limitPair.category;
    }
    return (
      linePair.category === limitPair.category &&
      linePair.subCategory === limitPair.subCategory
    );
  };

  const getErrandLimitSpent = (
    limitId: string,
    monthKey: string,
    excludeLineId?: string
  ): number => {
    let sum = 0;
    for (const err of allErrands) {
      for (const line of err.lines) {
        if (excludeLineId && line.id === excludeLineId) continue;
        if (getMonthKeyFromDate(line.date) !== monthKey) continue;
        if (doesLineMatchLimitId(line.categoryId, line.subCategoryId, limitId)) {
          sum += line.amount;
        }
      }
    }
    return roundMoney(sum);
  };

  const findApplicableCategoryLimit = (
    catId: string,
    subCatId?: string
  ): { limitId: string; limit: number; isParentLimit: boolean } | null => {
    const linePair = resolveErrandTwoLevelCategory(
      catId,
      subCatId,
      errandCategories,
      data.customCategories,
      data.customParentCategories
    );
    let parentMatch: { limitId: string; limit: number; isParentLimit: boolean } | null = null;

    for (const [limitId, rawLimit] of Object.entries(errandCategoryBudgets)) {
      const limit = Number(rawLimit) || 0;
      if (limit <= 0) continue;
      const limitPair = resolveErrandTwoLevelCategory(
        limitId,
        undefined,
        errandCategories,
        data.customCategories,
        data.customParentCategories
      );
      if (limitPair.subCategory === 'general') {
        if (limitPair.category === linePair.category) {
          parentMatch = { limitId, limit, isParentLimit: true };
        }
      } else if (
        limitId === catId ||
        limitId === subCatId ||
        (limitPair.category === linePair.category &&
          limitPair.subCategory === linePair.subCategory)
      ) {
        return { limitId, limit, isParentLimit: false };
      }
    }
    return parentMatch;
  };

  const exceededErrandCategoryAlerts = useMemo(() => {
    const list: { id: string; name: string; spent: number; limit: number; diff: number }[] = [];
    for (const [limitId, rawLimit] of Object.entries(errandCategoryBudgets)) {
      const limit = Number(rawLimit) || 0;
      if (limit <= 0) continue;
      const spent = getErrandLimitSpent(limitId, currentMonth);
      if (spent > limit) {
        const catObj = categoryMap.get(limitId);
        const name = catObj
          ? isEn
            ? catObj.nameEn || catObj.nameBn
            : catObj.nameBn || catObj.nameEn
          : getCategoryName(limitId);
        list.push({
          id: limitId,
          name,
          spent,
          limit,
          diff: roundMoney(spent - limit),
        });
      }
    }
    return list;
  }, [
    errandCategoryBudgets,
    allErrands,
    currentMonth,
    categoryMap,
    isEn,
    lang,
    errandCategories,
    data.customCategories,
    data.customParentCategories,
  ]);

  return (
    <div className="space-y-4">
      {/* Errand Monthly Budget & Limits Card */}
      <div className="wallet-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Wallet className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
              <h3 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Errand Budget' : 'কাজের বাজেট'}
              </h3>
              {currentMonthlyErrandBudget > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums ${
                    currentMonthlyErrandPct >= 100
                      ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                      : currentMonthlyErrandPct >= 80
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {formatPercent(currentMonthlyErrandPct, lang)}
                </span>
              )}
            </div>
            {currentMonthlyErrandBudget === 0 && (
              <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] mt-0.5">
                {isEn
                  ? 'No monthly budget set yet'
                  : 'এখনো মাসিক বাজেট সেট করা হয়নি'}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="min-h-[36px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536] flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              {currentMonthlyErrandBudget > 0
                ? isEn
                  ? 'Budget'
                  : 'বাজেট'
                : isEn
                  ? 'Set budget'
                  : 'বাজেট সেট করুন'}
            </span>
          </button>
        </div>

        {currentMonthlyErrandBudget === 0 ? (
          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="w-full rounded-xl border border-dashed border-[rgba(226,19,110,0.28)] bg-[#FFF4F9]/50 dark:bg-[#150B14] px-3 py-2 text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-between hover:bg-[#FDE7F1]/50"
          >
            <span>
              {isEn
                ? 'Set budget for monthly errands & limits'
                : 'মাসের কাজের খরচ নিয়ন্ত্রণে বাজেট সেট করুন'}
            </span>
            <span className="font-bold">→</span>
          </button>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {isEn ? 'Budget' : 'বাজেট'}
                </p>
                <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatTaka(currentMonthlyErrandBudget, { lang })}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {isEn ? 'Spent' : 'খরচ হয়েছে'}
                </p>
                <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatTaka(monthlyStats.totalSpent, { lang })}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {currentMonthlyErrandRemaining < 0
                    ? isEn
                      ? 'Over'
                      : 'বেশি গেছে'
                    : isEn
                      ? 'Remaining'
                      : 'বাকি আছে'}
                </p>
                <p
                  className={`font-bold mt-0.5 ${
                    currentMonthlyErrandRemaining < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {formatTaka(Math.abs(currentMonthlyErrandRemaining), { lang })}
                </p>
              </div>
            </div>

            {/* Progress Bar: <80% Green, 80-99% Amber, >=100% Red */}
            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  currentMonthlyErrandPct >= 100
                    ? 'bg-red-600 dark:bg-red-500'
                    : currentMonthlyErrandPct >= 80
                      ? 'bg-amber-500'
                      : 'bg-emerald-600 dark:bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, currentMonthlyErrandPct))}%` }}
              />
            </div>

            {monthlyStats.totalSpent > currentMonthlyErrandBudget && (
              <p className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5 tabular-nums">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isEn
                    ? `Over budget by ${formatTaka(roundMoney(monthlyStats.totalSpent - currentMonthlyErrandBudget), { lang })}`
                    : `বাজেট ছাড়িয়ে গেছে ${formatTaka(roundMoney(monthlyStats.totalSpent - currentMonthlyErrandBudget), { lang })} বেশি`}
                </span>
              </p>
            )}
          </div>
        )}

        {/* Exceeded Category Alerts */}
        {exceededErrandCategoryAlerts.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {exceededErrandCategoryAlerts.map((alert) => (
              <span
                key={alert.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-500/10 text-red-700 dark:text-red-300 text-[11px] font-semibold tabular-nums"
              >
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>
                  {alert.name}: {formatTaka(alert.spent, { lang })} / {formatTaka(alert.limit, { lang })}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Status Switch: Ongoing | Completed */}
      <div className="segmented-track" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'active'}
          onClick={() => setStatusTab('active')}
          className={`segmented-btn ${
            statusTab === 'active' ? 'segmented-btn-active-pink' : ''
          }`}
        >
          {isEn
            ? `Ongoing (${activeCount})`
            : `চলমান (${formatDigits(activeCount, lang)})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'completed'}
          onClick={() => setStatusTab('completed')}
          className={`segmented-btn ${
            statusTab === 'completed' ? 'segmented-btn-active-pink' : ''
          }`}
        >
          {isEn
            ? `Completed (${completedCount})`
            : `সম্পন্ন (${formatDigits(completedCount, lang)})`}
        </button>
      </div>

      {/* Primary Add Errand Button + Search/Category Filter */}
      <button
        type="button"
        onClick={() => setCreateModalState({ open: true, editErrand: null })}
        className="w-full wallet-btn-primary flex items-center justify-center gap-2"
      >
        <Plus className="w-4 h-4" />
        <span>{isEn ? 'New Family Errand' : 'নতুন কাজ শুরু করুন'}</span>
      </button>

      {allErrands.length > 0 && (
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7A8190] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isEn ? 'Search errands or person...' : 'কাজ বা ব্যক্তির নাম খুঁজুন...'}
              className="w-full min-h-[42px] pl-9 pr-8 rounded-2xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] text-xs text-[#1F2430] dark:text-[#F5EFF4]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7A8190]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="min-h-[42px] max-w-[140px] px-2.5 rounded-2xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4]"
          >
            <option value="all">{isEn ? 'All' : 'সব ক্যাটাগরি'}</option>
            {parentFilterCategories.map((p) => (
              <option key={p.id} value={p.id}>
                {p.emoji} {isEn ? p.nameEn : p.nameBn}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Empty State */}
      {filteredErrands.length === 0 ? (
        <div className="wallet-card p-8 text-center space-y-3">
          <svg
            width="56"
            height="56"
            viewBox="0 0 56 56"
            fill="none"
            aria-hidden="true"
            className="mx-auto text-[#E2136E]/35 dark:text-[#FF4D94]/35"
          >
            <rect
              x="12"
              y="10"
              width="32"
              height="36"
              rx="6"
              stroke="currentColor"
              strokeWidth="2.2"
            />
            <path
              d="M20 20h16M20 28h16M20 36h10"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
              {statusTab === 'active'
                ? isEn
                  ? 'No ongoing errands'
                  : 'কোনো চলমান কাজ নেই'
                : isEn
                  ? 'No completed errands yet'
                  : 'এখনো কোনো কাজ শেষ হয়নি'}
            </p>
            <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
              {statusTab === 'active'
                ? isEn
                  ? 'Track medicine runs, gas cylinders, bills or family tasks separately.'
                  : 'ওষুধ আনা, গ্যাস, বিল বা বাড়ির যেকোনো কাজের খরচ আলাদাভাবে রাখুন।'
                : isEn
                  ? 'Finished errands with leftover or extra settlements appear here.'
                  : 'কোনো কাজ শেষ করে হিসাব মেলালে এখানে সংরক্ষিত হবে।'}
            </p>
          </div>
          {statusTab === 'active' && (
            <button
              type="button"
              onClick={() => setCreateModalState({ open: true, editErrand: null })}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-[#E2136E]/35 text-[#E2136E] dark:text-[#FF4D94] text-xs font-bold hover:bg-[#FDE7F1]/50 dark:hover:bg-[#E2136E]/10"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEn ? 'Start First Errand' : 'প্রথম কাজ শুরু করুন'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredErrands.map((errand) => {
            const totalReceived = roundMoney(
              (errand.budgetReceived || 0) +
                (errand.extraCashHistory || []).reduce((s, c) => s + c.amount, 0)
            );
            const homeSpent = roundMoney(
              errand.lines
                .filter((l) => l.paidFrom === 'home_budget')
                .reduce((s, l) => s + l.amount, 0)
            );
            const ownSpent = roundMoney(
              errand.lines
                .filter((l) => l.paidFrom === 'own_money')
                .reduce((s, l) => s + l.amount, 0)
            );
            const diff = roundMoney(totalReceived - homeSpent);
            const pct = totalReceived > 0 ? (homeSpent / totalReceived) * 100 : 0;
            const ageDays =
              errand.status === 'active' && errand.date <= today
                ? daysBetween(errand.date, today)
                : 0;
            const isStale = errand.status === 'active' && ageDays >= 3;
            const linkedDebt = errand.linkedDebtTxId
              ? data.debtTransactions.find((d) => d.id === errand.linkedDebtTxId)
              : undefined;
            const debtSummary = linkedDebt ? getBazarExtraDebtSummary(linkedDebt) : null;

            return (
              <section key={errand.id} className="wallet-card p-4 space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <CategoryIcon
                      categoryId={errand.categoryId}
                      subCategoryId={errand.subCategoryId}
                      customCategories={data.customCategories}
                      customParentCategories={data.customParentCategories}
                      categoryOverrides={data.categoryOverrides}
                      errandCategories={errandCategories}
                      tile
                      tileSize="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-extrabold text-[#1F2430] dark:text-[#F5EFF4] line-clamp-2">
                          {errand.title}
                        </h3>
                        {isStale && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FEF6E9] dark:bg-[#F5A524]/20 text-[#D97706] text-[10px] font-bold shrink-0">
                            <Clock className="w-3 h-3" />
                            {isEn ? `${ageDays}d+ open` : `${formatDigits(ageDays, lang)} দিন চলমান`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#7A8190] dark:text-[#A496A4] mt-0.5">
                        {getCategoryName(errand.categoryId, errand.subCategoryId)} ·{' '}
                        <span className="font-semibold text-[#B80F5A] dark:text-[#FF8EC3]">
                          {errand.fromWhom}
                        </span>{' '}
                        · {formatBengaliDate(errand.date, true, lang)}
                      </p>
                      {errand.note && (
                        <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] mt-0.5 truncate">
                          {errand.note}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {errand.status === 'active' && (
                      <button
                        type="button"
                        onClick={() =>
                          setCreateModalState({ open: true, editErrand: errand })
                        }
                        aria-label={isEn ? 'Edit errand' : 'কাজ এডিট'}
                        className="min-h-[34px] min-w-[34px] rounded-xl text-[#7A8190] hover:text-[#E2136E] flex items-center justify-center"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteErrand(errand.id)}
                      aria-label={isEn ? 'Move to Trash' : 'ট্র্যাশে নিন'}
                      className="min-h-[34px] min-w-[34px] rounded-xl text-[#7A8190] hover:text-red-500 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress & Numbers */}
                <div className="rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.08)] p-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                    <div>
                      <p className="text-[#7A8190] dark:text-[#A496A4]">
                        {isEn ? 'Received' : 'পেয়েছি'}
                      </p>
                      <p className="font-bold text-[#1F2430] dark:text-[#F5EFF4] mt-0.5">
                        {formatTaka(totalReceived, { lang })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#7A8190] dark:text-[#A496A4]">
                        {isEn ? 'Home Spent' : 'বাড়ি থেকে খরচ'}
                      </p>
                      <p className="font-bold text-[#1F2430] dark:text-[#F5EFF4] mt-0.5">
                        {formatTaka(homeSpent, { lang })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#7A8190] dark:text-[#A496A4]">
                        {diff < 0
                          ? isEn
                            ? 'Extra Spent'
                            : 'বেশি গেছে'
                          : isEn
                            ? 'Left'
                            : 'বাকি'}
                      </p>
                      <p
                        className={`font-bold mt-0.5 ${
                          diff < 0
                            ? 'text-[#E8590C]'
                            : diff > 0
                              ? 'text-[#1FA971]'
                              : 'text-[#1F2430] dark:text-[#F5EFF4]'
                        }`}
                      >
                        {formatTaka(Math.abs(diff), { lang })}
                      </p>
                    </div>
                  </div>

                  {(totalReceived > 0 || homeSpent > 0) && (
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          diff < 0 || pct >= 100
                            ? 'bg-red-600 dark:bg-red-500'
                            : pct >= 80
                              ? 'bg-amber-500'
                              : 'bg-emerald-600 dark:bg-emerald-500'
                        }`}
                        style={{
                          width: `${
                            totalReceived > 0
                              ? Math.min(100, Math.max(0, pct))
                              : 100
                          }%`,
                        }}
                      />
                    </div>
                  )}

                  {errand.status === 'active' && diff < 0 && (
                    <p className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5 tabular-nums">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isEn
                          ? `Over budget by ${formatTaka(Math.abs(diff), { lang })}`
                          : `বাজেট ছাড়িয়ে গেছে ${formatTaka(Math.abs(diff), { lang })} বেশি`}
                      </span>
                    </p>
                  )}

                  {ownSpent > 0 && (
                    <p className="text-[11px] font-medium text-[#2B7BE4] tabular-nums">
                      {isEn
                        ? `+ ${formatTaka(ownSpent, { lang })} spent from your own balance`
                        : `+ নিজের টাকা থেকে আলাদা খরচ ${formatTaka(ownSpent, { lang })}`}
                    </p>
                  )}
                </div>

                {/* Extra cash logs if any */}
                {errand.extraCashHistory && errand.extraCashHistory.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {errand.extraCashHistory.map((ex) => (
                      <span
                        key={ex.id}
                        className="px-2 py-0.5 rounded-lg bg-[#E8F7F0] dark:bg-[#1FA971]/15 text-[#1FA971] font-semibold tabular-nums"
                      >
                        +{formatTaka(ex.amount, { lang })} ({formatBengaliDate(ex.date, true, lang)})
                      </span>
                    ))}
                  </div>
                )}

                {/* Spending Lines */}
                {errand.lines.length > 0 && (
                  <div className="divide-y divide-[rgba(226,19,110,0.08)] border-t border-[rgba(226,19,110,0.08)] pt-1">
                    {errand.lines.map((line) => (
                      <div
                        key={line.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <CategoryIcon
                            categoryId={line.categoryId}
                            subCategoryId={line.subCategoryId}
                            customCategories={data.customCategories}
                            customParentCategories={data.customParentCategories}
                            categoryOverrides={data.categoryOverrides}
                            errandCategories={errandCategories}
                            tile
                            tileSize="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                                {line.title}
                              </span>
                              {line.paidFrom === 'own_money' && (
                                <span className="px-1.5 py-0.5 rounded bg-[#EAF2FD] dark:bg-[#2B7BE4]/20 text-[#2B7BE4] text-[10px] font-bold">
                                  {isEn
                                    ? `Own (${getAccountLabel(line.ownAccount || 'cash', lang)})`
                                    : `নিজের (${getAccountLabel(line.ownAccount || 'cash', lang)})`}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] truncate">
                              {getCategoryName(line.categoryId, line.subCategoryId)} ·{' '}
                              {formatBengaliDate(line.date, true, lang)}
                              {line.note ? ` · ${line.note}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {line.receiptPhotoDataUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxPhoto({
                                  url: line.receiptPhotoDataUrl!,
                                  title: line.title,
                                })
                              }
                              aria-label={isEn ? 'View receipt' : 'রশিদ দেখুন'}
                              className="w-7 h-7 rounded-lg overflow-hidden border border-[rgba(226,19,110,0.2)] flex items-center justify-center bg-[#FFF4F9]"
                            >
                              <img
                                src={line.receiptPhotoDataUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            </button>
                          )}
                          <span className="font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
                            {formatTaka(line.amount, { lang })}
                          </span>
                          {errand.status === 'active' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setLineModalState({ errand, editLine: line })
                                }
                                aria-label={isEn ? 'Edit line' : 'এডিট'}
                                className="p-1 text-[#7A8190] hover:text-[#E2136E]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSpendingLine(errand.id, line.id)}
                                aria-label={isEn ? 'Delete line' : 'মুছুন'}
                                className="p-1 text-[#7A8190] hover:text-red-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Active Actions OR Completed Settlement Badges */}
                {errand.status === 'active' ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setExtraCashTarget(errand)}
                      className="min-h-[38px] px-3 rounded-xl border border-[rgba(226,19,110,0.16)] bg-[#FFF4F9]/60 dark:bg-[#150B14] text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] flex items-center gap-1"
                    >
                      <Wallet className="w-3.5 h-3.5 text-[#1FA971]" />
                      <span>{isEn ? '+ Cash Received' : '+ টাকা পেলাম'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLineModalState({ errand, editLine: null })}
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#FDE7F1] dark:bg-[#E2136E]/20 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Add Spending' : 'খরচ লিখুন'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFinishTarget(errand)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-xs font-bold flex items-center gap-1 shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Finish' : 'শেষ করুন'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[rgba(226,19,110,0.08)]">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                      {errand.leftoverAction === 'returned_home' && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#FFF4F9] dark:bg-[#150B14] text-[#1F2430] dark:text-[#F5EFF4]">
                          {isEn
                            ? `Returned ${formatTaka(errand.leftoverReturnedAmount || 0, { lang })}`
                            : `ফেরত ${formatTaka(errand.leftoverReturnedAmount || 0, { lang })}`}
                        </span>
                      )}
                      {errand.leftoverAction === 'kept_own_balance' && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#E8F7F0] text-[#1FA971]">
                          {isEn
                            ? `Kept in bal ${formatTaka(errand.leftoverKeptAmount || 0, { lang })}`
                            : `ব্যালেন্সে যোগ ${formatTaka(errand.leftoverKeptAmount || 0, { lang })}`}
                        </span>
                      )}
                      {errand.leftoverAction === 'split' && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#E8F7F0] text-[#1FA971]">
                          {isEn
                            ? `Ret ${formatTaka(errand.leftoverReturnedAmount || 0, { lang })} · Kept ${formatTaka(errand.leftoverKeptAmount || 0, { lang })}`
                            : `ফেরত ${formatTaka(errand.leftoverReturnedAmount || 0, { lang })} · রাখলাম ${formatTaka(errand.leftoverKeptAmount || 0, { lang })}`}
                        </span>
                      )}
                      {errand.extraPaidByOwn && errand.extraPaidByOwn > 0 ? (
                        <span className="px-2 py-0.5 rounded-lg bg-[#FFF0EB] text-[#E8590C]">
                          {errand.extraResolution === 'writeoff'
                            ? isEn
                              ? `Written off ${formatTaka(errand.extraPaidByOwn, { lang })}`
                              : `নিজের খরচ ${formatTaka(errand.extraPaidByOwn, { lang })}`
                            : isEn
                              ? `Receivable ${formatTaka(errand.extraPaidByOwn, { lang })}`
                              : `পাওনা ${formatTaka(errand.extraPaidByOwn, { lang })}`}
                        </span>
                      ) : null}
                      {debtSummary && (
                        <span
                          className={`px-2 py-0.5 rounded-lg ${
                            debtSummary.status === 'pending'
                              ? 'bg-[#FEF6E9] text-[#D97706]'
                              : debtSummary.status === 'partial'
                                ? 'bg-[#FDE7F1] text-[#E2136E]'
                                : 'bg-[#E8F7F0] text-[#1FA971]'
                          }`}
                        >
                          {debtSummary.status === 'pending'
                            ? isEn
                              ? `Due ${formatTaka(debtSummary.remaining, { lang })}`
                              : `বাকি ${formatTaka(debtSummary.remaining, { lang })}`
                            : debtSummary.status === 'partial'
                              ? isEn
                                ? `Partial (${formatTaka(debtSummary.remaining, { lang })})`
                                : `আংশিক (${formatTaka(debtSummary.remaining, { lang })})`
                              : isEn
                                ? 'Settled'
                                : 'আদায় হয়েছে'}
                        </span>
                      )}
                      {errand.completedDate && (
                        <span className="text-[#7A8190]">
                          · {formatBengaliDate(errand.completedDate, true, lang)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onReopenErrand(errand.id)}
                      className="min-h-[34px] px-2.5 rounded-xl border border-[rgba(226,19,110,0.18)] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center gap-1 hover:bg-[#FDE7F1]/50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isEn ? 'Reopen' : 'আবার চালু করুন'}</span>
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Monthly Errand Category & Sender Breakdown */}
      {monthlyStats.totalSpent > 0 && (
        <section className="wallet-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
              {isEn ? 'This Month Errands Summary' : 'এই মাসের কাজের সারসংক্ষেপ'}
            </h3>
            <span className="text-xs font-extrabold text-[#E2136E] tabular-nums">
              {formatTaka(monthlyStats.totalSpent, { lang })}
            </span>
          </div>

          {monthlyStats.catBreakdown.length > 0 && (
            <div className="space-y-2">
              {monthlyStats.catBreakdown.map((item) => {
                const match = findApplicableCategoryLimit(
                  item.category,
                  item.subCategory
                );
                const limit = match?.limit || 0;
                const limitSpent = match
                  ? getErrandLimitSpent(match.limitId, currentMonth)
                  : item.amt;
                const displayRatioPct =
                  limit > 0
                    ? ((match?.isParentLimit ? limitSpent : item.amt) / limit) * 100
                    : monthlyStats.totalSpent > 0
                      ? (item.amt / monthlyStats.totalSpent) * 100
                      : 0;
                const isOverLimit = limit > 0 && (match?.isParentLimit ? limitSpent > limit : item.amt > limit);
                const isNearLimit = limit > 0 && !isOverLimit && displayRatioPct >= 80;

                return (
                  <div
                    key={item.id}
                    className={`space-y-1 ${
                      isOverLimit
                        ? 'rounded-xl bg-red-500/5 border border-red-500/20 p-2 -mx-1'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                      <span className="flex items-center gap-1.5 font-medium text-[#1F2430] dark:text-[#F5EFF4] min-w-0">
                        <span>
                          {getTwoLevelCategoryEmoji(
                            item.category,
                            item.subCategory,
                            data.customCategories,
                            data.customParentCategories,
                            data.categoryOverrides,
                            errandCategories
                          )}
                        </span>
                        <span className="truncate">
                          {getCategoryName(item.category, item.subCategory)}
                        </span>
                      </span>
                      <span
                        className={`font-bold shrink-0 ${
                          isOverLimit
                            ? 'text-red-600 dark:text-red-400'
                            : isNearLimit
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#1F2430] dark:text-[#F5EFF4]'
                        }`}
                      >
                        {limit > 0 ? (
                          <>
                            {formatTaka(item.amt, { lang })} /{' '}
                            <span className="text-[#7A8190] dark:text-[#A496A4] font-semibold">
                              {formatTaka(limit, { lang })}
                            </span>
                          </>
                        ) : (
                          formatTaka(item.amt, { lang })
                        )}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          limit > 0
                            ? isOverLimit
                              ? 'bg-red-600 dark:bg-red-500'
                              : isNearLimit
                                ? 'bg-amber-500'
                                : 'bg-emerald-600 dark:bg-emerald-500'
                            : 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94]'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, displayRatioPct))}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              {exceededErrandCategoryAlerts.length > 0 && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-2.5 space-y-1 text-xs">
                  <p className="font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isEn ? 'Exceeded Categories' : 'সীমা ছাড়ানো খাত'}
                    </span>
                  </p>
                  {exceededErrandCategoryAlerts.map((alert) => (
                    <p
                      key={alert.id}
                      className="text-red-700 dark:text-red-300 tabular-nums pl-5"
                    >
                      • {alert.name}: {formatTaka(alert.spent, { lang })} /{' '}
                      {formatTaka(alert.limit, { lang })} (
                      {isEn
                        ? `+${formatTaka(alert.diff, { lang })}`
                        : `+${formatTaka(alert.diff, { lang })} বেশি`})
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {monthlyStats.senderBreakdown.length > 0 && (
            <div className="pt-2 border-t border-[rgba(226,19,110,0.08)] space-y-1">
              <p className="text-[11px] font-bold text-[#7A8190] dark:text-[#A496A4]">
                {isEn ? 'By Person / Sender' : 'কার কাছ থেকে নেওয়া'}
              </p>
              {monthlyStats.senderBreakdown.map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between text-xs tabular-nums"
                >
                  <span className="font-medium text-[#1F2430] dark:text-[#F5EFF4]">
                    {s.name}
                  </span>
                  <span className="text-[#7A8190] dark:text-[#A496A4]">
                    {isEn
                      ? `Rec ${formatTaka(s.received, { lang })} · Spent ${formatTaka(s.spent, { lang })}`
                      : `পেয়েছি ${formatTaka(s.received, { lang })} · খরচ ${formatTaka(s.spent, { lang })}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modals */}
      {createModalState.open && (
        <ErrandCreateEditModal
          isOpen={createModalState.open}
          lang={lang}
          initialErrand={createModalState.editErrand}
          errandCategories={errandCategories}
          customCategories={data.customCategories}
          customParentCategories={data.customParentCategories}
          categoryOverrides={data.categoryOverrides}
          hiddenCategoryIds={data.hiddenCategoryIds}
          categoryOrder={data.categoryOrder}
          errandTemplates={data.errandTemplates || []}
          rememberedSenders={rememberedSenders}
          errandBudget={data.errandBudget}
          onClose={() => setCreateModalState({ open: false, editErrand: null })}
          onSave={(payload, editId) => {
            if (editId) onUpdateErrand(editId, payload);
            else onCreateErrand(payload);
          }}
          onDeleteTemplate={onDeleteErrandTemplate}
          onCreateErrandCategory={onCreateErrandCategory}
        />
      )}

      {lineModalState && (
        <ErrandAddLineModal
          isOpen={Boolean(lineModalState)}
          lang={lang}
          errand={lineModalState.errand}
          initialLine={lineModalState.editLine}
          errandCategories={errandCategories}
          customCategories={data.customCategories}
          customParentCategories={data.customParentCategories}
          categoryOverrides={data.categoryOverrides}
          hiddenCategoryIds={data.hiddenCategoryIds}
          categoryOrder={data.categoryOrder}
          balances={balances}
          defaultAccount={isCashAccount(data.settings.lastUsedAccount) ? data.settings.lastUsedAccount : 'cash'}
          errandBudget={data.errandBudget}
          getBudgetCheckInfo={({ date: lineDate, categoryId: cid, subCategoryId: scid, editLineId }) => {
            const monthKey = getMonthKeyFromDate(lineDate || getTodayISO());
            const monthBudget = data.errandMonthlyBudgets?.[monthKey] || 0;
            let monthSpent = 0;
            for (const err of allErrands) {
              for (const l of err.lines) {
                if (editLineId && l.id === editLineId) continue;
                if (getMonthKeyFromDate(l.date) === monthKey) {
                  monthSpent += l.amount;
                }
              }
            }
            const match = findApplicableCategoryLimit(cid, scid);
            const catLimit = match?.limit || 0;
            const curCatSpent = match
              ? getErrandLimitSpent(match.limitId, monthKey, editLineId)
              : 0;
            return {
              catLimit,
              curCatSpent,
              monthBudget,
              monthSpent: roundMoney(monthSpent),
            };
          }}
          onClose={() => setLineModalState(null)}
          onSave={onSaveSpendingLine}
          onCreateErrandCategory={onCreateErrandCategory}
        />
      )}

      {extraCashTarget && (
        <ErrandExtraCashModal
          isOpen={Boolean(extraCashTarget)}
          lang={lang}
          errand={extraCashTarget}
          onClose={() => setExtraCashTarget(null)}
          onConfirm={onAddExtraCash}
        />
      )}

      {finishTarget && (
        <ErrandFinishModal
          isOpen={Boolean(finishTarget)}
          lang={lang}
          errand={finishTarget}
          balances={balances}
          defaultAccount={isCashAccount(data.settings.lastUsedAccount) ? data.settings.lastUsedAccount : 'cash'}
          onClose={() => setFinishTarget(null)}
          onConfirm={onFinishErrand}
        />
      )}

      <ReceiptPhotoLightbox
        photoUrl={lightboxPhoto?.url || null}
        title={lightboxPhoto?.title}
        lang={lang}
        onClose={() => setLightboxPhoto(null)}
      />

      {budgetModalOpen && (
        <ErrandBudgetModal
          isOpen={budgetModalOpen}
          lang={lang}
          currentMonth={currentMonth}
          budget={
            data.errandBudget || {
              tripBudget: 0,
              note: '',
              account: 'cash',
              sourceType: 'home_budget',
              fromWhom: isEn ? 'Home' : 'বাড়ি',
              categoryBudgets: {},
            }
          }
          monthlyBudget={currentMonthlyErrandBudget}
          balances={balances}
          errandCategories={errandCategories}
          onClose={() => setBudgetModalOpen(false)}
          onSave={(nextBudget, nextMonthly) =>
            onSaveErrandBudget(nextBudget, currentMonth, nextMonthly)
          }
        />
      )}
    </div>
  );
};

export { ImageIcon };
