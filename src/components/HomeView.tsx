import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Home as HomeIcon,
  Landmark,
  Minus,
  Pencil,
  Plus,
  Share2,
  Shield,
  Smartphone,
  Sparkles,
  Store,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  DebtPaymentSplitPart,
  ExpenseCategory,
  ExpenseEntry,
  ExpenseTemplate,
  HisabData,
  IncomeEntry,
  LoanEntry,
  LoanRepayment,
  ReserveAccountId,
  SavingsGoal,
  SavingsTransaction,
  TabId,
  TransferEntry,
} from '../types';
import {
  addDaysISO,
  CASH_ACCOUNTS,
  CASH_AND_RESERVE_ACCOUNTS,
  computeAccountBalances,
  computeMonthBudgetProgress,
  computeSpendableTotal,
  computeTotalWithReserve,
  daysBetween,
  formatBengaliMonthYear,
  formatDigits,
  formatPercent,
  formatRelativeTime,
  formatTaka,
  getAccountLabel,
  getBazarExtraDebtSummary,
  getCurrentMonthKey,
  getDebtTxRemaining,
  getMonthKeyFromDate,
  getNextMonthKey,
  getPrevMonthKey,
  getTodayISO,
  isCashAccount,
  parseNumericInput,
  roundMoney,
  formatShortBengaliDate,
} from '../utils/bengali';
import {
  getIncomeSourceLabel,
  getTwoLevelCategoryDisplay,
  INCOME_SOURCES,
  normalizeIncomeSource,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { computeOpenCreditBreakdown, SettlementReceiptSummary } from '../utils/creditRecords';
import { computeDebtClearSummary } from '../utils/debtTotals';
import { isInDialogCloseCooldown, useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { getIncomeSystemLinkInfo } from '../utils/estimatedLinks';
import {
  APP_SESSION_GREETING_SEED,
  buildDebtClearReminderCopy,
  buildHomeGreeting,
} from '../utils/greeting';
import { getAccountEmoji, getIncomeSourceEmoji } from '../utils/emoji';
import { formatExpensePaymentSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import { AccountHistoryModal } from './AccountHistoryModal';
import { AccountSelector } from './AccountSelector';
import { CategoryIcon } from './CategoryIcon';
import { CategoryPicker } from './CategoryPicker';
import { HomeCreditTab } from './HomeCreditTab';
import { computeMonthBalances } from '../utils/balanceCarryForward';
import { ExpensesNavigationFilters } from './HomeDailyExpensesCard';
import { ReserveMovementModal } from './ReserveMovementModal';

interface HomeViewProps {
  data: HisabData;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  onOpenQuickAdd: () => void;
  onOpenAddCredit: () => void;
  onEditExpense: (entry: ExpenseEntry) => void;
  onDeleteExpenseWithUndo: (entry: ExpenseEntry) => void;
  onToggleDailyCardExpanded: () => void;
  onUseTemplate: (tpl: ExpenseTemplate) => void;
  onSaveTemplate: (
    tpl: Omit<ExpenseTemplate, 'id' | 'createdAt'>,
    editId?: string
  ) => void;
  onDeleteTemplate: (id: string) => void;
  onCreateCustomCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onNavigateTab: (tab: TabId) => void;
  onNavigateExpensesWithFilter: (filters: ExpensesNavigationFilters) => void;
  onUpdateMonthBudget: (
    monthKey: string,
    budget: number,
    categoryBudgets: Record<ExpenseCategory, number>,
    subCategoryBudgets?: Record<string, number>
  ) => void;
  onAddIncome: (entry: Omit<IncomeEntry, 'id' | 'createdAt'>) => void;
  onEditIncome?: (
    id: string,
    updates: {
      amount: number;
      account: CashOrReserveAccountId;
      date: string;
      source: string;
      note: string;
    }
  ) => boolean | void;
  onDeleteIncome: (id: string) => void;
  onSaveOpeningBalances: (balances: Record<CashAccountId, number>, openingReserve?: number) => void;
  onAddTransfer: (transfer: Omit<TransferEntry, 'id' | 'createdAt'>) => void;
  onDeleteTransfer: (id: string) => void;
  onSaveLoan: (loan: Omit<LoanEntry, 'id' | 'createdAt'>, editId?: string) => void;
  onDeleteLoan: (loanId: string) => void;
  onSaveLoanRepayment: (
    repayment: Omit<LoanRepayment, 'id' | 'createdAt' | 'linkedExpenseId'>,
    editId?: string
  ) => void;
  onDeleteLoanRepayment: (repaymentId: string) => void;
  onSaveSavingsGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt'>, editId?: string) => void;
  onDeleteSavingsGoal: (goalId: string) => void;
  onAddSavingsTransaction: (tx: Omit<SavingsTransaction, 'id' | 'createdAt'>) => void;
  onDeleteSavingsTransaction: (txId: string) => void;
  onSettleLoanDebt: (
    debtTxId: string,
    params: {
      amount: number;
      discountAmount?: number;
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
    allocations: { debtTxId: string; amount: number; discountAmount?: number }[];
  }) => SettlementReceiptSummary | null;
  onUndoDebtSettlement?: (debtTxId: string, settlementId: string) => void;
  onUndoSettlementBatch?: (batchId: string) => void;
  onUpdateSingleSettlement?: (
    debtTxId: string,
    settlementId: string,
    updates: { amount: number; discountAmount?: number; account: CashOrReserveAccountId; date: string }
  ) => void;
  onChooseSampleData: () => void;
  onDismissOnboarding: () => void;
  onCopyPreviousMonthBudget?: (targetMonthKey: string) => void;
  onUpdateUserName?: (name: string) => void;
  onDismissNamePrompt?: () => void;
  onToggleHideBalances?: (hidden: boolean) => void;
  onNavigateDebtsParty?: (friendId: string, openSmartSettle: boolean) => void;
  onSnoozeDebtClearReminder?: (payload: { untilIsoDate?: string; snoozeUntilIncomeAfter?: number }) => void;
  onDismissDebtClearReminderToday?: (todayIso: string) => void;
  onShareExternalBackup?: () => Promise<void> | void;
  onDismissExternalBackupReminder?: (todayIso: string) => void;
  onNotify: (msg: string) => void;
}

type HomeDialogState =
  | { kind: 'none' }
  | { kind: 'history'; account: AccountId | ReserveAccountId | 'all' }
  | { kind: 'transfer' }
  | { kind: 'opening' }
  | { kind: 'reserve_move'; mode: 'deposit' | 'withdraw' };

interface SpendableBalanceCardProps {
  lang: 'bn' | 'en';
  isEn: boolean;
  isCurrentMonth: boolean;
  isBalanceHidden: boolean;
  onToggleBalanceHidden: () => void;
  totalAccountBalance: number;
  totalWithReserve: number;
  balances: Record<AccountId | ReserveAccountId, number>;
  onOpenHistory: (account: AccountId | ReserveAccountId | 'all') => void;
  onOpenReserveMove: (mode: 'deposit' | 'withdraw') => void;
}

const getCashAccountTileTheme = (accId: CashAccountId) => {
  switch (accId) {
    case 'bkash':
      return {
        Icon: Smartphone,
        badgeClass: 'bg-[#FF4D94]/25 border-[#FF8EC0]/40 text-[#FFE4F0]',
      };
    case 'bank':
      return {
        Icon: Landmark,
        badgeClass: 'bg-[#38BDF8]/22 border-[#7DD3FC]/35 text-[#D8F1FF]',
      };
    case 'cash':
      return {
        Icon: Banknote,
        badgeClass: 'bg-[#34D399]/22 border-[#6EE7B7]/35 text-[#CCFBE5]',
      };
    default:
      return {
        Icon: Wallet,
        badgeClass: 'bg-white/20 border-white/30 text-white',
      };
  }
};

const SpendableBalanceCard: React.FC<SpendableBalanceCardProps> = ({
  lang,
  isEn,
  isCurrentMonth,
  isBalanceHidden,
  onToggleBalanceHidden,
  totalAccountBalance,
  totalWithReserve,
  balances,
  onOpenHistory,
  onOpenReserveMove,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [animatedSpendable, setAnimatedSpendable] = useState<number>(
    shouldReduceMotion ? totalAccountBalance : 0
  );
  const animatedValueRef = useRef<number>(
    shouldReduceMotion ? totalAccountBalance : 0
  );
  const isFirstRenderRef = useRef(true);

  useEffect(() => {
    if (shouldReduceMotion) {
      animatedValueRef.current = totalAccountBalance;
      setAnimatedSpendable(totalAccountBalance);
      isFirstRenderRef.current = false;
      return;
    }

    const from = isFirstRenderRef.current ? 0 : animatedValueRef.current;
    const to = totalAccountBalance;
    const duration = isFirstRenderRef.current ? 0.55 : 0.4;
    isFirstRenderRef.current = false;

    if (from === to) {
      animatedValueRef.current = to;
      setAnimatedSpendable(to);
      return;
    }

    const hasFractional = Math.abs(to % 1) > 0.001;
    const controls = animate(from, to, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        const nextVal = hasFractional ? roundMoney(latest) : Math.round(latest);
        animatedValueRef.current = nextVal;
        setAnimatedSpendable(nextVal);
      },
      onComplete: () => {
        animatedValueRef.current = to;
        setAnimatedSpendable(to);
      },
    });

    return () => controls.stop();
  }, [totalAccountBalance, shouldReduceMotion]);

  const targetFormatted = formatTaka(totalAccountBalance, { lang });
  const heroTextSizeClass =
    targetFormatted.length >= 15
      ? 'text-[24px] sm:text-[30px]'
      : targetFormatted.length >= 12
        ? 'text-[28px] sm:text-[34px]'
        : 'text-[32px] sm:text-[38px]';

  const reserveValue = Math.max(0, roundMoney(balances.reserve || 0));
  const reserveRatio =
    totalWithReserve > 0 && reserveValue > 0
      ? Math.min(1, Math.max(0, reserveValue / totalWithReserve))
      : 0;
  const reserveBarScale = isBalanceHidden
    ? 0
    : reserveRatio > 0
      ? Math.max(0.03, reserveRatio)
      : 0;
  const reserveShareLabel =
    reserveRatio <= 0
      ? formatPercent(0, lang)
      : reserveRatio * 100 < 1
        ? isEn
          ? '<1%'
          : '<১%'
        : formatPercent(Math.round(reserveRatio * 100), lang);

  const maskTransition = {
    duration: shouldReduceMotion ? 0 : 0.16,
    ease: [0.16, 1, 0.3, 1] as const,
  };

  return (
    <section
      aria-label={isEn ? 'Spendable Balance' : 'খরচযোগ্য ব্যালেন্স'}
      className="relative overflow-hidden rounded-[26px] border border-white/[0.16] bg-[linear-gradient(135deg,#4A0832_0%,#6E0B46_46%,#A81054_82%,#D11367_100%)] p-4 sm:p-5 text-white shadow-[0_18px_38px_-12px_rgba(90,10,60,0.48),0_6px_16px_-4px_rgba(226,19,110,0.24),inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(0,0,0,0.18)] space-y-4"
    >
      {/* Soft layered radial glow & edge sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-14 -right-12 w-44 h-44 rounded-full bg-[#FF6BA8]/22 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-10 w-44 h-44 rounded-full bg-[#2E041E]/45 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
      />

      {/* Header row + Hero amount (separated vertically so emblem never collides with large numbers) */}
      <div className="relative space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] sm:text-sm font-semibold text-white/90 tracking-tight whitespace-nowrap">
              {isEn ? 'Spendable Balance' : 'খরচযোগ্য ব্যালেন্স'}
            </span>
            <button
              type="button"
              onClick={onToggleBalanceHidden}
              aria-pressed={isBalanceHidden}
              aria-label={
                isBalanceHidden
                  ? isEn
                    ? 'Show balance'
                    : 'ব্যালেন্স দেখুন'
                  : isEn
                    ? 'Hide balance'
                    : 'ব্যালেন্স লুকান'
              }
              className="min-h-[44px] min-w-[44px] -my-2.5 -mx-1.5 flex items-center justify-center rounded-xl text-white/85 hover:text-white hover:bg-white/10 active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {isBalanceHidden ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
            {!isCurrentMonth && (
              <span className="text-[11px] font-medium text-[#FFD6E8] whitespace-nowrap">
                · {isEn ? "Today's Live Balance" : 'আজকের লাইভ ব্যালেন্স'}
              </span>
            )}
          </div>

          <div
            aria-hidden="true"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/[0.12] border border-white/25 backdrop-blur-md shadow-[0_0_22px_rgba(255,107,168,0.34),inset_0_1px_0_rgba(255,255,255,0.28)] flex items-center justify-center shrink-0"
          >
            <Wallet
              className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]"
              strokeWidth={1.9}
            />
          </div>
        </div>

        {/* Hero Spendable Amount */}
        <div className="min-h-[38px] sm:min-h-[44px] flex items-center">
          <AnimatePresence mode="wait" initial={false}>
            {isBalanceHidden ? (
              <motion.p
                key="hero-hidden"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                transition={maskTransition}
                className={`${heroTextSizeClass} font-extrabold tracking-wider tabular-nums leading-none text-white whitespace-nowrap`}
              >
                ৳ ••••••
              </motion.p>
            ) : (
              <motion.p
                key="hero-visible"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                transition={maskTransition}
                className={`${heroTextSizeClass} font-extrabold tracking-tight tabular-nums leading-none whitespace-nowrap ${
                  totalAccountBalance < 0 ? 'text-[#FECACA]' : 'text-white'
                }`}
              >
                {formatTaka(animatedSpendable, { lang })}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Secondary Reserve & Total + Share Progress Bar (tap opens Reserve history) */}
        <button
          type="button"
          onClick={() => onOpenHistory('reserve')}
          aria-label={
            isEn
              ? 'View Reserve account history'
              : 'রিজার্ভ অ্যাকাউন্টের বিস্তারিত দেখুন'
          }
          className="w-full text-left rounded-[14px] px-2.5 py-2 -mx-0.5 bg-black/12 hover:bg-black/18 border border-white/[0.08] transition-colors active:scale-[0.995] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
            <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="inline-flex items-center gap-1 text-white/85 whitespace-nowrap">
                <Shield className="w-3 h-3 text-[#7EFCE0] shrink-0" />
                <span>{isEn ? 'Reserve:' : 'রিজার্ভ:'}</span>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.strong
                    key={isBalanceHidden ? 'res-hidden' : 'res-visible'}
                    initial={shouldReduceMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0 }}
                    transition={maskTransition}
                    className={`font-bold ${
                      balances.reserve < 0 ? 'text-[#FECACA]' : 'text-[#7EFCE0]'
                    }`}
                  >
                    {isBalanceHidden ? '••••' : formatTaka(balances.reserve, { lang })}
                  </motion.strong>
                </AnimatePresence>
              </span>
              <span className="text-white/40" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-white/85 whitespace-nowrap">
                <span>{isEn ? 'Total:' : 'মোট:'}</span>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.strong
                    key={isBalanceHidden ? 'tot-hidden' : 'tot-visible'}
                    initial={shouldReduceMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0 }}
                    transition={maskTransition}
                    className="font-semibold text-white"
                  >
                    {isBalanceHidden ? '••••' : formatTaka(totalWithReserve, { lang })}
                  </motion.strong>
                </AnimatePresence>
              </span>
            </div>

            <span className="text-[11px] font-semibold text-[#99F6E4] whitespace-nowrap shrink-0 tabular-nums">
              {isBalanceHidden ? '••%' : reserveShareLabel}
            </span>
          </div>

          <div
            aria-hidden="true"
            className="mt-1.5 h-1.5 w-full rounded-full bg-white/15 overflow-hidden"
          >
            <motion.div
              className="h-full w-full rounded-full bg-gradient-to-r from-[#5EEAD4] via-[#7EFCE0] to-[#CCFBF1] origin-left"
              initial={false}
              animate={{ scaleX: reserveBarScale }}
              transition={{
                duration: shouldReduceMotion ? 0 : 0.45,
                ease: [0.16, 1, 0.3, 1],
              }}
            />
          </div>
        </button>
      </div>

      {/* Tertiary Account Tiles: Frosted Glassmorphism, Horizontal Scroll Ready */}
      <div
        role="list"
        aria-label={isEn ? 'Spendable Accounts' : 'খরচযোগ্য অ্যাকাউন্ট'}
        className="relative flex items-stretch gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory py-0.5"
      >
        {CASH_ACCOUNTS.map((accId) => {
          const { Icon, badgeClass } = getCashAccountTileTheme(accId);
          const accBalance = balances[accId] || 0;
          const accFormatted = formatTaka(accBalance, { lang });
          const tileAmtSize =
            accFormatted.length >= 10
              ? 'text-[11.5px] sm:text-[13px]'
              : 'text-[13px] sm:text-sm';

          return (
            <motion.button
              key={accId}
              role="listitem"
              type="button"
              onClick={() => onOpenHistory(accId)}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
              transition={{ duration: 0.12 }}
              className="flex-1 min-w-[92px] sm:min-w-[100px] shrink-0 snap-start min-h-[72px] rounded-[16px] bg-white/[0.11] hover:bg-white/[0.17] backdrop-blur-md border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] px-2 py-2.5 sm:px-3 text-left flex flex-col justify-between transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`w-4 h-4 sm:w-5 sm:h-5 rounded-[6px] border flex items-center justify-center shrink-0 ${badgeClass}`}
                >
                  <Icon className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                </span>
                <span className="text-[10.5px] sm:text-xs font-semibold text-white/90 whitespace-nowrap truncate">
                  {getAccountLabel(accId, lang)}
                </span>
              </div>

              <div className="mt-2 min-h-[18px] flex items-center">
                <AnimatePresence mode="wait" initial={false}>
                  {isBalanceHidden ? (
                    <motion.p
                      key={`${accId}-hidden`}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 2 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? undefined : { opacity: 0, y: -2 }}
                      transition={maskTransition}
                      className="text-[13px] sm:text-sm font-bold tracking-wider tabular-nums text-white/95 whitespace-nowrap"
                    >
                      ••••
                    </motion.p>
                  ) : (
                    <motion.p
                      key={`${accId}-visible`}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 2 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? undefined : { opacity: 0, y: -2 }}
                      transition={maskTransition}
                      className={`${tileAmtSize} font-bold tabular-nums whitespace-nowrap ${
                        accBalance < 0 ? 'text-[#FECACA]' : 'text-white'
                      }`}
                    >
                      {accFormatted}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Reserve Actions Row (min 44px tap targets + press animation) */}
      <div className="relative grid grid-cols-2 gap-2.5">
        <motion.button
          type="button"
          onClick={() => onOpenReserveMove('deposit')}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
          transition={{ duration: 0.12 }}
          className="min-h-[44px] px-3 rounded-[14px] bg-white/[0.13] hover:bg-white/[0.20] active:bg-white/[0.24] border border-white/[0.20] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ArrowDownLeft className="w-4 h-4 text-[#7EFCE0] shrink-0" />
          <span className="whitespace-nowrap truncate">
            {isEn ? 'Add Reserve' : 'রিজার্ভে রাখুন'}
          </span>
        </motion.button>

        <motion.button
          type="button"
          onClick={() => onOpenReserveMove('withdraw')}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
          transition={{ duration: 0.12 }}
          className="min-h-[44px] px-3 rounded-[14px] bg-white/[0.13] hover:bg-white/[0.20] active:bg-white/[0.24] border border-white/[0.20] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ArrowUpRight className="w-4 h-4 text-[#BAE6FD] shrink-0" />
          <span className="whitespace-nowrap truncate">
            {isEn ? 'Use Reserve' : 'রিজার্ভ থেকে নিন'}
          </span>
        </motion.button>
      </div>
    </section>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  data,
  selectedMonth,
  onChangeMonth,
  onOpenQuickAdd,
  onOpenAddCredit,
  onEditExpense,
  onNavigateTab,
  onAddIncome,
  onEditIncome,
  onDeleteIncome,
  onSaveOpeningBalances,
  onAddTransfer,
  onDeleteTransfer,
  onAddSavingsTransaction,
  onChooseSampleData,
  onDismissOnboarding,
  onSettleLoanDebt,
  onSmartSettleBatch,
  onUndoDebtSettlement,
  onUndoSettlementBatch,
  onUpdateSingleSettlement,
  onUseTemplate,
  onSaveTemplate,
  onDeleteTemplate,
  onCreateCustomCategory,
  onCopyPreviousMonthBudget,
  onUpdateUserName,
  onDismissNamePrompt,
  onToggleHideBalances,
  onNavigateDebtsParty,
  onSnoozeDebtClearReminder,
  onDismissDebtClearReminderToday,
  onShareExternalBackup,
  onDismissExternalBackupReminder,
  onNotify,
}) => {

  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();
  const currentMonth = getCurrentMonthKey();
  const nextMonth = getNextMonthKey(currentMonth);
  const isCurrentMonth = selectedMonth === currentMonth;

  const balances = useMemo(() => computeAccountBalances(data), [data]);
  // Spendable accounts only (bKash + Bank + Cash) — used for available-to-spend, reminders, etc.
  const totalAccountBalance = computeSpendableTotal(balances);
  const totalWithReserve = computeTotalWithReserve(balances);
  const debtClearSummary = useMemo(
    () => computeDebtClearSummary(data, today),
    [data, today]
  );

  const [homeSubTab, setHomeSubTab] = useState<'overview' | 'credit'>('overview');
  const [activeDialog, setActiveDialog] = useState<HomeDialogState>({ kind: 'none' });
  const [snoozeChooserOpen, setSnoozeChooserOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Greeting User Name edit modal + inline skippable prompt
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameInput, setNameInput] = useState(data.settings.userName || '');
  const [quickNameInput, setQuickNameInput] = useState('');
  const [greetingTick, setGreetingTick] = useState(0);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setGreetingTick((t) => t + 1);
    }, 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setGreetingTick((t) => t + 1);
      }
    };
    const onFocus = () => {
      setGreetingTick((t) => t + 1);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Opening balance dialog state
  const [openingInputs, setOpeningInputs] = useState<Record<CashAccountId, string>>({
    bkash: '',
    bank: '',
    cash: '',
  });
  const [openingReserveInput, setOpeningReserveInput] = useState('');
  const [openingError, setOpeningError] = useState('');

  // Add / Edit Income dialog state (supports opening on top of AccountHistoryModal)
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState<IncomeEntry | null>(null);
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeAccount, setIncomeAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount || 'cash'
  );
  const [incomeSource, setIncomeSource] = useState('pocket_money');
  const [customIncomeSource, setCustomIncomeSource] = useState('');
  const [incomeDate, setIncomeDate] = useState(today);
  const [incomeNote, setIncomeNote] = useState('');
  const [incomeError, setIncomeError] = useState('');

  // Transfer dialog state
  const [transferFrom, setTransferFrom] = useState<CashOrReserveAccountId>('bkash');
  const [transferTo, setTransferTo] = useState<CashOrReserveAccountId>('cash');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferDate, setTransferDate] = useState(today);
  const [transferNote, setTransferNote] = useState('');
  const [transferError, setTransferError] = useState('');

  const [localBalanceHidden, setLocalBalanceHidden] = useState<boolean>(() => {
    if (typeof data.settings.hideBalances === 'boolean') return data.settings.hideBalances;
    try {
      return localStorage.getItem('hisab_hide_balance') === 'true';
    } catch {
      return false;
    }
  });
  const isBalanceHidden =
    typeof data.settings.hideBalances === 'boolean' ? data.settings.hideBalances : localBalanceHidden;

  const toggleBalanceHidden = () => {
    const next = !isBalanceHidden;
    setLocalBalanceHidden(next);
    try {
      localStorage.setItem('hisab_hide_balance', String(next));
    } catch {
      // ignore
    }
    onToggleHideBalances?.(next);
  };

  // Quick Expense Template Modal State & touch long-press
  const tplLongPressRef = useRef<number | null>(null);
  const tplLongPressedRef = useRef(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ExpenseTemplate | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplAmount, setTplAmount] = useState('');
  const [tplCategory, setTplCategory] = useState<ExpenseCategory>('food');
  const [tplSubCategory, setTplSubCategory] = useState<string>('general');
  const [tplNote, setTplNote] = useState('');
  const [tplAccount, setTplAccount] = useState<CashOrReserveAccountId>(data.settings.lastUsedAccount || 'cash');
  const [tplError, setTplError] = useState('');

  const starterTemplates = [
    { name: isEn ? 'Bus' : 'বাস', amount: 20, category: 'transport', subCategory: 'bus', account: data.settings.lastUsedAccount || 'cash' },
    { name: isEn ? 'Tea' : 'চা', amount: 10, category: 'food', subCategory: 'tea_coffee', account: data.settings.lastUsedAccount || 'cash' },
    { name: isEn ? 'Rickshaw' : 'রিকশা', amount: 30, category: 'transport', subCategory: 'rickshaw', account: data.settings.lastUsedAccount || 'cash' },
    { name: isEn ? 'Snacks' : 'ডিম-রুটি/নাস্তা', amount: 50, category: 'food', subCategory: 'breakfast_snacks', account: data.settings.lastUsedAccount || 'cash' },
  ];

  const userTemplates = data.expenseTemplates || [];

  const closeDialog = () => {
    if (isSubmittingRef.current) return;
    setIsSubmitting(false);
    isSubmittingRef.current = false;
    setTransferError('');
    setOpeningError('');
    setActiveDialog({ kind: 'none' });
  };

  const closeIncomeModal = () => {
    if (isSubmittingRef.current) return;
    setIsSubmitting(false);
    isSubmittingRef.current = false;
    setIncomeError('');
    setIncomeModalOpen(false);
    setEditingIncome(null);
  };

  // AccountHistoryModal manages its own useDialogBackAndCooldown hook, so only hook local modals here
  const isLocalModalOpen =
    activeDialog.kind === 'transfer' ||
    activeDialog.kind === 'opening';
  useDialogBackAndCooldown(isLocalModalOpen, closeDialog, !isSubmittingRef.current);
  useDialogBackAndCooldown(incomeModalOpen, closeIncomeModal, !isSubmittingRef.current);

  const monthExpenses = useMemo(
    () =>
      data.expenses
        .filter((exp) => getMonthKeyFromDate(exp.date) === selectedMonth)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [data.expenses, selectedMonth]
  );

  const totalMonthSpent = useMemo(
    () => Math.round(monthExpenses.reduce((sum, e) => sum + e.amount, 0) * 100) / 100,
    [monthExpenses]
  );

  const budgetProgress = useMemo(
    () => computeMonthBudgetProgress(data, selectedMonth),
    [data, selectedMonth]
  );

  const monthBal = useMemo(
    () => computeMonthBalances(data, selectedMonth),
    [data, selectedMonth]
  );

  const openCreditBreakdown = useMemo(
    () => computeOpenCreditBreakdown(data.debtTransactions || [], data.friends || []),
    [data.debtTransactions, data.friends]
  );

  const receivablesTotal = useMemo(() => {
    const netByFriend: Record<string, number> = {};
    for (const f of data.friends) {
      netByFriend[f.id] = 0;
    }
    for (const tx of data.debtTransactions) {
      if (!(tx.friendId in netByFriend)) netByFriend[tx.friendId] = 0;
      if (tx.isLoanExpense) {
        netByFriend[tx.friendId] -= getDebtTxRemaining(tx);
      } else if (tx.isBazarExtra) {
        netByFriend[tx.friendId] += getBazarExtraDebtSummary(tx).remaining;
      } else if (tx.type === 'gave') {
        netByFriend[tx.friendId] += tx.amount;
      } else if (tx.type === 'repayment_paid') {
        netByFriend[tx.friendId] += tx.amount + (tx.discountAmount || 0);
      } else {
        netByFriend[tx.friendId] -= tx.amount;
      }
    }
    let willReceive = 0;
    for (const net of Object.values(netByFriend)) {
      if (net > 0) willReceive += net;
    }
    return Math.round(willReceive * 100) / 100;
  }, [data.friends, data.debtTransactions]);

  const hasAnyRecords =
    data.expenses.length > 0 ||
    data.incomes.length > 0 ||
    data.transfers.length > 0 ||
    data.debtTransactions.length > 0 ||
    data.upcoming.length > 0;

  const needsExternalBackupReminder = useMemo(() => {
    if (!hasAnyRecords) return false;
    if (data.settings.externalBackupReminderEnabled === false) return false;
    const dismissedAt = data.settings.externalBackupReminderDismissedDate;
    if (dismissedAt && daysBetween(dismissedAt, today) < 7) return false;
    const lastExternal = data.settings.lastExternalBackupDate;
    if (!lastExternal) return true;
    return daysBetween(lastExternal, today) >= 14;
  }, [
    hasAnyRecords,
    data.settings.externalBackupReminderEnabled,
    data.settings.externalBackupReminderDismissedDate,
    data.settings.lastExternalBackupDate,
    today,
  ]);

  const monthRecord = data.months[selectedMonth] || {
    budget: 0,
    categoryBudgets: {},
  };

  const isBrandEmpty =
    !data.settings.onboardingDismissed &&
    data.expenses.length === 0 &&
    data.incomes.length === 0 &&
    monthRecord.budget === 0 &&
    data.friends.length === 0 &&
    (data.loans?.length || 0) === 0 &&
    totalWithReserve === 0;

  const recentTransactions = useMemo(() => {
    type TxItem = {
      id: string;
      type: 'expense' | 'income' | 'transfer' | 'reserve';
      date: string;
      createdAt: number;
      amount: number;
      title: string;
      subtitle: string;
      relTime: string;
      category?: ExpenseCategory;
      subCategory?: string;
      incomeSource?: string;
      expenseRef?: ExpenseEntry;
      incomeRef?: IncomeEntry;
    };

    const list: TxItem[] = [];

    for (const exp of data.expenses) {
      const disp = getTwoLevelCategoryDisplay(
        exp.category,
        exp.subCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
      const displayNote = resolveDisplayNote(exp, lang, data.customCategories);
      list.push({
        id: exp.id,
        type: 'expense',
        date: exp.date,
        createdAt: exp.createdAt,
        amount: exp.amount,
        title: disp.primaryLabel,
        subtitle: [
          !disp.isGeneral ? disp.categoryLabel : null,
          displayNote || null,
          exp.paymentSplit && exp.paymentSplit.length > 0
            ? formatExpensePaymentSplitSummary(exp.paymentSplit, lang)
            : getAccountLabel(exp.account || 'cash', lang),
        ]
          .filter(Boolean)
          .join(' · '),
        relTime: formatRelativeTime(exp.createdAt, exp.date, lang),
        category: disp.categoryId,
        subCategory: disp.subCategoryId,
        expenseRef: exp,
      });
    }

    for (const inc of data.incomes) {
      const srcLabel = inc.source ? getIncomeSourceLabel(inc.source, lang) : isEn ? 'Income' : 'আয়';
      list.push({
        id: inc.id,
        type: 'income',
        date: inc.date,
        createdAt: inc.createdAt,
        amount: inc.amount,
        title: srcLabel,
        subtitle: [
          inc.note,
          getAccountLabel(inc.account || 'cash', lang),
        ]
          .filter(Boolean)
          .join(' · '),
        relTime: formatRelativeTime(inc.createdAt, inc.date, lang),
        incomeSource: inc.source,
        incomeRef: inc,
      });
    }

    for (const tr of data.transfers) {
      list.push({
        id: tr.id,
        type: 'transfer',
        date: tr.date,
        createdAt: tr.createdAt,
        amount: tr.amount,
        title: isEn ? 'Transfer' : 'ট্রান্সফার',
        subtitle: [
          `${getAccountLabel(tr.fromAccount, lang)} → ${getAccountLabel(tr.toAccount, lang)}`,
          tr.note,
        ]
          .filter(Boolean)
          .join(' · '),
        relTime: formatRelativeTime(tr.createdAt, tr.date, lang),
      });
    }

    const goalNameMap = new Map<string, string>(
      (data.savingsGoals || []).map((g) => [g.id, g.name])
    );
    for (const stx of data.savingsTransactions || []) {
      const goalLabel = stx.goalId ? goalNameMap.get(stx.goalId) : undefined;
      const route =
        stx.type === 'deposit'
          ? `${getAccountLabel(stx.account || 'cash', lang)} → ${getAccountLabel('reserve', lang)}`
          : `${getAccountLabel('reserve', lang)} → ${getAccountLabel(stx.account || 'cash', lang)}`;
      list.push({
        id: `sav-${stx.id}`,
        type: 'reserve',
        date: stx.date,
        createdAt: stx.createdAt,
        amount: stx.amount,
        title:
          stx.type === 'deposit'
            ? isEn
              ? 'Moved into Reserve'
              : 'রিজার্ভে জমা'
            : isEn
              ? 'Moved out of Reserve'
              : 'রিজার্ভ থেকে উত্তোলন',
        subtitle: [route, goalLabel, stx.note].filter(Boolean).join(' · '),
        relTime: formatRelativeTime(stx.createdAt, stx.date, lang),
      });
    }

    list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    return list.slice(0, 5);
  }, [data.expenses, data.incomes, data.transfers, data.savingsTransactions, data.savingsGoals, lang, data.customCategories, data.customParentCategories, data.categoryOverrides, isEn]);

  const homeReceivableTotal = useMemo(() => {
    return roundMoney(
      (data.debtTransactions || [])
        .filter((t) => t.isBazarExtra)
        .reduce((sum, t) => sum + getBazarExtraDebtSummary(t).remaining, 0)
    );
  }, [data.debtTransactions]);

  const staleErrandsCount = useMemo(() => {
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    return (data.errands || []).filter(
      (e) =>
        e.status === 'active' &&
        now - new Date(e.date + 'T00:00:00').getTime() >= threeDaysMs
    ).length;
  }, [data.errands]);

  const greetingInfo = useMemo(
    () =>
      buildHomeGreeting(
        data,
        lang,
        isBalanceHidden,
        new Date(),
        APP_SESSION_GREETING_SEED
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, lang, isBalanceHidden, greetingTick]
  );

  const debtClearBuffer = Math.max(0, Number(data.settings.debtClearReminderBuffer) || 0);
  const isDebtClearEnabled = data.settings.debtClearReminderEnabled !== false;
  const hasNewIncomeAfterSnooze =
    Boolean(data.settings.debtClearReminderSnoozeUntilIncomeAfter) &&
    data.incomes.some(
      (inc) => inc.createdAt > (data.settings.debtClearReminderSnoozeUntilIncomeAfter || 0)
    );
  const isDebtClearSnoozed =
    Boolean(
      data.settings.debtClearReminderSnoozedUntil &&
        today < data.settings.debtClearReminderSnoozedUntil
    ) ||
    Boolean(data.settings.debtClearReminderSnoozeUntilIncomeAfter && !hasNewIncomeAfterSnooze);
  const isDebtClearDismissedToday =
    data.settings.debtClearReminderDismissedDate === today;
  const showDebtClearReminder =
    isDebtClearEnabled &&
    !isDebtClearSnoozed &&
    !isDebtClearDismissedToday &&
    debtClearSummary.totalOwed > 0 &&
    totalAccountBalance >= roundMoney(debtClearSummary.totalOwed + debtClearBuffer);

  const debtClearMessage = showDebtClearReminder
    ? buildDebtClearReminderCopy({
        period: greetingInfo.period,
        name: data.settings.userName,
        totalOwed: debtClearSummary.totalOwed,
        availableBalance: totalAccountBalance,
        lang,
        hideBalances: isBalanceHidden,
        variantIndex: APP_SESSION_GREETING_SEED,
      })
    : '';

  const openHistoryModal = (account: AccountId | ReserveAccountId | 'all') => {
    if (isInDialogCloseCooldown()) return;
    setActiveDialog({ kind: 'history', account });
  };

  const openIncomeModal = (inc?: IncomeEntry) => {
    if (isInDialogCloseCooldown()) return;
    if (inc) {
      const linkInfo = getIncomeSystemLinkInfo(inc, data);
      if (linkInfo.linked) {
        onNotify(isEn ? linkInfo.reasonEn : linkInfo.reasonBn);
        return;
      }
      const selectableIds = new Set(
        INCOME_SOURCES.filter((s) => s.id !== 'debt_return').map((s) => s.id)
      );
      const normSrc = inc.source ? normalizeIncomeSource(inc.source) : '';
      const matchedId = selectableIds.has(inc.source || '')
        ? inc.source!
        : selectableIds.has(normSrc)
          ? normSrc
          : '';
      setEditingIncome(inc);
      setIncomeAmount(String(inc.amount));
      setIncomeAccount(inc.account || 'cash');
      if (matchedId) {
        setIncomeSource(matchedId);
        setCustomIncomeSource('');
      } else {
        setIncomeSource('__custom__');
        setCustomIncomeSource(inc.source || '');
      }
      setIncomeDate(inc.date);
      setIncomeNote(inc.note || '');
    } else {
      setEditingIncome(null);
      setIncomeAmount('');
      setIncomeAccount(data.settings.lastUsedAccount || 'cash');
      setIncomeSource('pocket_money');
      setCustomIncomeSource('');
      setIncomeDate(today);
      setIncomeNote('');
    }
    setIncomeError('');
    setIncomeModalOpen(true);
  };

  const parsedIncomeAmt = parseNumericInput(incomeAmount);
  const editIncomeBalanceAlert = useMemo(() => {
    if (!editingIncome) return null;
    const effectiveNewAmt =
      Number.isFinite(parsedIncomeAmt) && parsedIncomeAmt > 0 ? roundMoney(parsedIncomeAmt) : 0;
    const oldAcc = editingIncome.account || 'cash';
    const projected = roundMoney(
      balances[oldAcc] -
        editingIncome.amount +
        (incomeAccount === oldAcc ? effectiveNewAmt : 0)
    );
    if (projected < 0 && projected < balances[oldAcc]) {
      return isEn
        ? `${getAccountLabel(oldAcc, lang)} balance will drop to ${formatTaka(projected, { lang })}.`
        : `${getAccountLabel(oldAcc, lang)} ব্যালেন্স কমে ${formatTaka(projected, { lang })} হবে।`;
    }
    const minAcc = isCashAccount(oldAcc) ? (data.settings.lowBalanceByAccount?.[oldAcc] || 0) : 0;
    if (minAcc > 0 && projected < minAcc && balances[oldAcc] >= minAcc) {
      return isEn
        ? `${getAccountLabel(oldAcc, lang)} (${formatTaka(projected, { lang })}) will fall below your low-balance limit (${formatTaka(minAcc, { lang })}).`
        : `${getAccountLabel(oldAcc, lang)} (${formatTaka(projected, { lang })}) আপনার সতর্কতা সীমার (${formatTaka(minAcc, { lang })}) নিচে নেমে যাবে।`;
    }
    return null;
  }, [editingIncome, parsedIncomeAmt, incomeAccount, balances, data.settings.lowBalanceByAccount, isEn, lang]);

  const openTransferModal = () => {
    if (isInDialogCloseCooldown()) return;
    setTransferFrom('bkash');
    setTransferTo('cash');
    setTransferAmount('');
    setTransferDate(today);
    setTransferNote('');
    setTransferError('');
    setActiveDialog({ kind: 'transfer' });
  };

  const openOpeningModal = () => {
    if (isInDialogCloseCooldown()) return;
    setOpeningInputs({
      bkash: data.openingBalances.bkash > 0 ? String(data.openingBalances.bkash) : '',
      bank: data.openingBalances.bank > 0 ? String(data.openingBalances.bank) : '',
      cash: data.openingBalances.cash > 0 ? String(data.openingBalances.cash) : '',
    });
    setOpeningReserveInput((data.openingReserve || 0) > 0 ? String(data.openingReserve) : '');
    setOpeningError('');
    setActiveDialog({ kind: 'opening' });
  };

  const handleSaveIncome = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    const num = parseNumericInput(incomeAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setIncomeError(isEn ? 'Please enter a positive amount' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন');
      return;
    }
    if (!incomeDate) {
      setIncomeError(isEn ? 'Please select a date' : 'তারিখ দিন');
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const resolvedSource =
      incomeSource === '__custom__'
        ? customIncomeSource.trim() || 'others'
        : incomeSource;
    const resolvedAmount = roundMoney(num);
    const resolvedNote = incomeNote.trim() || getIncomeSourceLabel(resolvedSource, lang);

    if (editingIncome) {
      onEditIncome?.(editingIncome.id, {
        amount: resolvedAmount,
        account: incomeAccount,
        date: incomeDate,
        source: resolvedSource,
        note: resolvedNote,
      });
    } else {
      onAddIncome({
        amount: resolvedAmount,
        account: incomeAccount,
        date: incomeDate,
        source: resolvedSource,
        note: resolvedNote,
        monthKey: getMonthKeyFromDate(incomeDate),
      });
    }

    isSubmittingRef.current = false;
    setIsSubmitting(false);
    closeIncomeModal();
  };

  const parsedTransferAmount = parseNumericInput(transferAmount);
  const transferInvolvesReserve = transferFrom === 'reserve' || transferTo === 'reserve';
  const transferExceedsSource =
    Number.isFinite(parsedTransferAmount) &&
    parsedTransferAmount > 0 &&
    parsedTransferAmount > (balances[transferFrom] || 0);

  const handleSaveTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    if (transferFrom === transferTo) {
      setTransferError(
        isEn
          ? 'Source and destination accounts must be different'
          : 'উৎস ও গন্তব্য অ্যাকাউন্ট ভিন্ন হতে হবে'
      );
      return;
    }
    if (!Number.isFinite(parsedTransferAmount) || parsedTransferAmount <= 0) {
      setTransferError(isEn ? 'Enter a valid positive amount' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন');
      return;
    }
    if (!transferDate) {
      setTransferError(isEn ? 'Select a date' : 'তারিখ নির্বাচন করুন');
      return;
    }
    const cleanAmt = roundMoney(parsedTransferAmount);
    if (transferInvolvesReserve && cleanAmt > (balances[transferFrom] || 0)) {
      setTransferError(
        isEn
          ? `Insufficient balance in ${getAccountLabel(transferFrom, lang)} (available: ${formatTaka(balances[transferFrom] || 0, { lang })}).`
          : `${getAccountLabel(transferFrom, lang)} অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই (আছে: ${formatTaka(balances[transferFrom] || 0, { lang })})।`
      );
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    if (transferTo === 'reserve' && isCashAccount(transferFrom)) {
      onAddSavingsTransaction({
        goalId: undefined,
        type: 'deposit',
        amount: cleanAmt,
        account: transferFrom,
        date: transferDate,
        note:
          transferNote.trim() ||
          (isEn ? 'Moved into Reserve' : 'রিজার্ভে রাখা হয়েছে'),
      });
    } else if (transferFrom === 'reserve' && isCashAccount(transferTo)) {
      onAddSavingsTransaction({
        goalId: undefined,
        type: 'withdraw',
        amount: cleanAmt,
        account: transferTo,
        date: transferDate,
        note:
          transferNote.trim() ||
          (isEn ? 'Moved out of Reserve' : 'রিজার্ভ থেকে নেওয়া হয়েছে'),
      });
    } else if (isCashAccount(transferFrom) && isCashAccount(transferTo)) {
      onAddTransfer({
        fromAccount: transferFrom,
        toAccount: transferTo,
        amount: cleanAmt,
        date: transferDate,
        note: transferNote.trim(),
      });
    }

    isSubmittingRef.current = false;
    setIsSubmitting(false);
    closeDialog();
  };

  const handleSaveOpening = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    const next: Record<CashAccountId, number> = { bkash: 0, bank: 0, cash: 0 };
    for (const acc of CASH_ACCOUNTS) {
      const raw = openingInputs[acc].trim();
      if (raw === '') {
        next[acc] = 0;
      } else {
        const val = parseNumericInput(raw);
        if (!Number.isFinite(val) || val < 0) {
          setOpeningError(
            isEn
              ? `Invalid opening balance for ${getAccountLabel(acc, lang)}`
              : `${getAccountLabel(acc, lang)}-এর শুরুর ব্যালেন্স সঠিক নয়`
          );
          return;
        }
        next[acc] = roundMoney(val);
      }
    }
    let nextOpeningReserve = 0;
    const rawReserve = openingReserveInput.trim();
    if (rawReserve !== '') {
      const rVal = parseNumericInput(rawReserve);
      if (!Number.isFinite(rVal) || rVal < 0) {
        setOpeningError(
          isEn
            ? 'Invalid opening balance for Reserve'
            : 'রিজার্ভের শুরুর ব্যালেন্স সঠিক নয়'
        );
        return;
      }
      nextOpeningReserve = roundMoney(rVal);
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    onSaveOpeningBalances(next, nextOpeningReserve);
    isSubmittingRef.current = false;
    setIsSubmitting(false);
    closeDialog();
  };

  const hasAlerts =
    openCreditBreakdown.totalAmount > 0 ||
    receivablesTotal > 0 ||
    homeReceivableTotal > 0 ||
    staleErrandsCount > 0;

  const budgetPercentRaw =
    budgetProgress.budget > 0
      ? Math.round((budgetProgress.actualSpent / budgetProgress.budget) * 100)
      : 0;
  const budgetBarWidth = Math.min(100, Math.max(0, budgetPercentRaw));
  const isOverBudget = budgetProgress.budget > 0 && budgetProgress.actualSpent > budgetProgress.budget;

  const openTemplateEditModal = (tpl: ExpenseTemplate) => {
    setEditingTemplate(tpl);
    setTplName(tpl.name);
    setTplAmount(String(tpl.amount));
    const resolved = resolveTwoLevelCategory(
      tpl.category,
      tpl.subCategory,
      data.customCategories,
      data.customParentCategories
    );
    setTplCategory(resolved.category);
    setTplSubCategory(resolved.subCategory);
    setTplNote(tpl.note || '');
    setTplAccount(tpl.account);
    setTplError('');
    setTemplateModalOpen(true);
  };

  return (
    <div className="pt-1 pb-6 min-h-full space-y-3.5 sm:space-y-4">
      {/* 1. Compact Greeting Row directly under Header */}
      <button
        type="button"
        onClick={() => {
          setNameInput(data.settings.userName || '');
          setNameModalOpen(true);
        }}
        className="w-full text-left flex items-center justify-between gap-2 px-1 py-0.5 rounded-2xl hover:bg-white/60 dark:hover:bg-white/5 transition-colors group"
      >
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-[#1F2430] dark:text-[#F5EFF4] leading-snug flex items-center gap-1.5">
            <span className="truncate">{greetingInfo.line1}</span>
            <span className="select-none shrink-0">{greetingInfo.emoji}</span>
            <Edit3 className="w-3.5 h-3.5 text-[#7A8190] opacity-60 group-hover:opacity-100 shrink-0" />
          </p>
          <p
            className={`text-xs mt-0.5 truncate ${
              greetingInfo.tone === 'warning'
                ? 'text-[#E8590C] dark:text-[#FF8547] font-semibold'
                : greetingInfo.tone === 'info'
                  ? 'text-[#1FA971] dark:text-[#26C281] font-medium'
                  : 'text-[#7A8190] dark:text-[#A496A4]'
            }`}
          >
            {greetingInfo.line2}
          </p>
        </div>
      </button>

      {/* Warm Debt-Clearing Reminder Card directly under Greeting */}
      {showDebtClearReminder && (
        <section
          aria-label={isEn ? 'Debt clearing reminder' : 'ঋণ শোধের মনে করিয়ে দেওয়া'}
          className="rounded-[20px] bg-gradient-to-br from-[#FFF7FA] via-[#FFF9FC] to-[#FFFDF9] dark:from-[#261624] dark:via-[#221422] dark:to-[#1D131E] border border-[#E2136E]/15 dark:border-[#FF4D94]/20 p-3.5 sm:p-4 shadow-[0_6px_20px_rgba(226,19,110,0.07)] space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/20 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
            </div>
            <p className="flex-1 min-w-0 text-xs sm:text-[13px] font-medium text-[#1F2430] dark:text-[#F5EFF4] leading-relaxed">
              {debtClearMessage}
            </p>
            <button
              type="button"
              onClick={() => onDismissDebtClearReminderToday?.(today)}
              aria-label={isEn ? 'Dismiss for today' : 'আজকের জন্য বন্ধ করুন'}
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="w-full">
            {!snoozeChooserOpen ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = debtClearSummary.largestOwedParty;
                    if (target && onNavigateDebtsParty) {
                      onNavigateDebtsParty(target.friend.id, target.openCreditTxs.length >= 2);
                    } else if (!target && debtClearSummary.standaloneLoanOutstanding > 0) {
                      onNavigateTab('accounts');
                    } else {
                      onNavigateTab('debts');
                    }
                  }}
                  className="flex-1 min-w-[160px] min-h-[44px] px-3.5 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105 text-xs sm:text-[13px] font-bold text-white shadow-[0_4px_12px_rgba(226,19,110,0.22)] transition-all active:scale-[0.99]"
                >
                  {isEn ? 'Clear my debts' : 'ঋণগুলো মিটিয়ে ফেলি'}
                </button>
                <button
                  type="button"
                  onClick={() => setSnoozeChooserOpen(true)}
                  className="min-h-[44px] px-3.5 rounded-[14px] bg-white/90 dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] hover:bg-white dark:hover:bg-[#252030] text-xs font-semibold text-[#5B6270] dark:text-[#C5BAC5] transition-colors shrink-0"
                >
                  {isEn ? 'Remind me later' : 'পরে মনে করান'}
                </button>
              </div>
            ) : (
              <div className="w-full space-y-2.5 pt-2 border-t border-[#E2136E]/10 dark:border-[#FF4D94]/15">
                <div className="flex items-center justify-between text-xs font-semibold text-[#5B6270] dark:text-[#C5BAC5]">
                  <span>{isEn ? 'Remind me later:' : 'কখন মনে করিয়ে দেব:'}</span>
                  <button
                    type="button"
                    onClick={() => setSnoozeChooserOpen(false)}
                    className="text-xs text-[#7A8190] hover:text-[#1F2430] dark:hover:text-white"
                  >
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const d = addDaysISO(today, 1);
                      onSnoozeDebtClearReminder?.({ untilIsoDate: d });
                      setSnoozeChooserOpen(false);
                      onNotify(
                        isEn
                          ? `We'll remind you again on ${formatShortBengaliDate(d, 'en')}`
                          : `${formatShortBengaliDate(d, 'bn')} আবার মনে করিয়ে দেব`
                      );
                    }}
                    className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-white hover:border-[#E2136E]"
                  >
                    {isEn ? 'Tomorrow' : 'আগামীকাল'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = addDaysISO(today, 3);
                      onSnoozeDebtClearReminder?.({ untilIsoDate: d });
                      setSnoozeChooserOpen(false);
                      onNotify(
                        isEn
                          ? `We'll remind you again on ${formatShortBengaliDate(d, 'en')}`
                          : `${formatShortBengaliDate(d, 'bn')} আবার মনে করিয়ে দেব`
                      );
                    }}
                    className="min-h-[42px] px-3 rounded-xl bg-[#E2136E]/10 dark:bg-[#FF4D94]/15 border-2 border-[#E2136E] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] shadow-xs"
                  >
                    {isEn ? 'In 3 days' : '৩ দিন পর'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = addDaysISO(today, 7);
                      onSnoozeDebtClearReminder?.({ untilIsoDate: d });
                      setSnoozeChooserOpen(false);
                      onNotify(
                        isEn
                          ? `We'll remind you again on ${formatShortBengaliDate(d, 'en')}`
                          : `${formatShortBengaliDate(d, 'bn')} আবার মনে করিয়ে দেব`
                      );
                    }}
                    className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-white hover:border-[#E2136E]"
                  >
                    {isEn ? 'Next week' : 'পরের সপ্তাহে'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ts = Date.now();
                      onSnoozeDebtClearReminder?.({ snoozeUntilIncomeAfter: ts });
                      setSnoozeChooserOpen(false);
                      onNotify(
                        isEn
                          ? "We'll remind you after your next income"
                          : 'পরের ইনকামের পর আবার মনে করিয়ে দেব'
                      );
                    }}
                    className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-white hover:border-[#E2136E]"
                  >
                    {isEn ? 'After my next income' : 'পরের ইনকামের পর'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* One-time skippable Name Prompt card when no name is saved yet */}
      {!data.settings.userName?.trim() &&
        !data.settings.namePromptDismissed &&
        onUpdateUserName && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!quickNameInput.trim()) return;
              onUpdateUserName(quickNameInput.trim());
              setQuickNameInput('');
            }}
            className="rounded-[20px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] p-3.5 space-y-2.5 shadow-[0_6px_20px_rgba(226,19,110,0.06)]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? "What's your name?" : 'আপনার নাম কী?'}
              </p>
              {onDismissNamePrompt && (
                <button
                  type="button"
                  onClick={onDismissNamePrompt}
                  className="text-[11px] font-semibold text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white px-1.5 py-0.5"
                >
                  {isEn ? 'Skip' : 'বাদ দিন'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={quickNameInput}
                onChange={(e) => setQuickNameInput(e.target.value)}
                placeholder={isEn ? 'Enter your name for greetings' : 'যেমন: ইমন'}
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.14)] text-xs font-medium text-[#1F2430] dark:text-[#F5EFF4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
              <button
                type="submit"
                disabled={!quickNameInput.trim()}
                className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white disabled:opacity-50 shrink-0"
              >
                {isEn ? 'Save' : 'সেভ করুন'}
              </button>
            </div>
          </form>
        )}

      {/* 2. Segmented Switch + Full-Width Month Selector */}
      <div className="space-y-2.5">
        <div
          role="tablist"
          aria-label={isEn ? 'Home views' : 'হোম ভিউ'}
          className="segmented-track w-full"
        >
          <button
            type="button"
            role="tab"
            aria-selected={homeSubTab === 'overview'}
            onClick={() => setHomeSubTab('overview')}
            className={`segmented-btn ${
              homeSubTab === 'overview'
                ? 'segmented-btn-active-pink'
                : 'text-[#7A8190] dark:text-[#A496A4]'
            }`}
          >
            {isEn ? 'Overview' : 'সারসংক্ষেপ'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeSubTab === 'credit'}
            onClick={() => setHomeSubTab('credit')}
            className={`segmented-btn ${
              homeSubTab === 'credit'
                ? 'segmented-btn-active-pink'
                : 'text-[#7A8190] dark:text-[#A496A4]'
            }`}
          >
            <span>{isEn ? 'Buy on Credit' : 'বাকিতে ক্রয়'}</span>
            {openCreditBreakdown.openCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                  homeSubTab === 'credit'
                    ? 'bg-white/25 text-white'
                    : 'bg-[#E2136E]/12 text-[#E2136E] dark:text-[#FF4D94]'
                }`}
              >
                {formatDigits(openCreditBreakdown.openCount, lang)}
              </span>
            )}
          </button>
        </div>

        <div className="w-full h-[44px] flex items-center justify-between bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] rounded-[16px] px-2 shadow-[0_4px_14px_rgba(226,19,110,0.04)]">
          <button
            type="button"
            onClick={() => onChangeMonth(getPrevMonthKey(selectedMonth))}
            aria-label={isEn ? 'Previous month' : 'আগের মাস'}
            className="w-9 h-9 flex items-center justify-center rounded-xl text-[#7A8190] dark:text-[#A496A4] hover:text-[#E2136E] dark:hover:text-[#FF4D94] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] whitespace-nowrap">
            {formatBengaliMonthYear(selectedMonth, lang)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(getNextMonthKey(selectedMonth))}
            aria-label={isEn ? 'Next month' : 'পরের মাস'}
            disabled={selectedMonth >= nextMonth}
            className="w-9 h-9 flex items-center justify-center rounded-xl text-[#7A8190] dark:text-[#A496A4] hover:text-[#E2136E] dark:hover:text-[#FF4D94] transition-colors disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {homeSubTab === 'credit' ? (
        <HomeCreditTab
          data={data}
          balances={balances}
          onSettleLoanDebt={onSettleLoanDebt}
          onSmartSettleBatch={onSmartSettleBatch}
          onUndoDebtSettlement={onUndoDebtSettlement}
          onUndoSettlementBatch={onUndoSettlementBatch}
          onUpdateSingleSettlement={onUpdateSingleSettlement}
          onOpenAddCredit={onOpenAddCredit}
          onNavigateDebts={() => onNavigateTab('debts')}
        />
      ) : (
        <>
          {/* 3. Redesigned Fintech Spendable Balance Card */}
          <SpendableBalanceCard
            lang={lang}
            isEn={isEn}
            isCurrentMonth={isCurrentMonth}
            isBalanceHidden={isBalanceHidden}
            onToggleBalanceHidden={toggleBalanceHidden}
            totalAccountBalance={totalAccountBalance}
            totalWithReserve={totalWithReserve}
            balances={balances}
            onOpenHistory={openHistoryModal}
            onOpenReserveMove={(mode) => {
              if (!isInDialogCloseCooldown()) {
                setActiveDialog({ kind: 'reserve_move', mode });
              }
            }}
          />

          {/* 4. Three Compact Action Cards: Add Expense, Add Income, Transfer */}
          <section
            aria-label={isEn ? 'Quick Actions' : 'দ্রুত কাজ'}
            className="grid grid-cols-3 gap-2.5"
          >
            {/* Add Expense */}
            <button
              type="button"
              onClick={() => {
                if (!isInDialogCloseCooldown()) onOpenQuickAdd();
              }}
              className="min-h-[112px] rounded-[18px] bg-[#FCEEF5] dark:bg-[#2B1523] border border-[#E2136E]/20 p-3 flex flex-col items-start justify-between text-left shadow-[0_4px_12px_rgba(226,19,110,0.06)] transition-transform duration-150 active:scale-[0.98]"
            >
              <div className="w-9 h-9 rounded-full bg-white dark:bg-[#211421] flex items-center justify-center relative shadow-2xs">
                <Wallet className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#E2136E] text-white flex items-center justify-center">
                  <Minus className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
              </div>
              <div className="w-full flex items-end justify-between gap-1">
                <span className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] leading-tight">
                  {isEn ? 'Add\nExpense' : 'খরচ\nযোগ'}
                </span>
                <span className="w-6 h-6 rounded-full bg-white/90 dark:bg-white/10 text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center shrink-0">
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>

            {/* Add Income */}
            <button
              type="button"
              onClick={() => openIncomeModal()}
              className="min-h-[112px] rounded-[18px] bg-[#EAF9F1] dark:bg-[#132920] border border-[#1FA971]/20 p-3 flex flex-col items-start justify-between text-left shadow-[0_4px_12px_rgba(31,169,113,0.06)] transition-transform duration-150 active:scale-[0.98]"
            >
              <div className="w-9 h-9 rounded-full bg-white dark:bg-[#211421] flex items-center justify-center relative shadow-2xs">
                <Wallet className="w-4 h-4 text-[#1FA971] dark:text-[#26C281]" />
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#1FA971] text-white flex items-center justify-center">
                  <Plus className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
              </div>
              <div className="w-full flex items-end justify-between gap-1">
                <span className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] leading-tight">
                  {isEn ? 'Add\nIncome' : 'আয়\nযোগ'}
                </span>
                <span className="w-6 h-6 rounded-full bg-white/90 dark:bg-white/10 text-[#1FA971] dark:text-[#26C281] flex items-center justify-center shrink-0">
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>

            {/* Transfer */}
            <button
              type="button"
              onClick={openTransferModal}
              className="min-h-[112px] rounded-[18px] bg-[#EDF4FD] dark:bg-[#142236] border border-[#2B7BE4]/20 p-3 flex flex-col items-start justify-between text-left shadow-[0_4px_12px_rgba(43,123,228,0.06)] transition-transform duration-150 active:scale-[0.98]"
            >
              <div className="w-9 h-9 rounded-full bg-white dark:bg-[#211421] flex items-center justify-center shadow-2xs">
                <ArrowLeftRight className="w-4 h-4 text-[#2B7BE4] dark:text-[#4D96F2]" />
              </div>
              <div className="w-full flex items-end justify-between gap-1">
                <span className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] leading-tight">
                  {isEn ? 'Transfer' : 'ট্রান্সফার'}
                </span>
                <span className="w-6 h-6 rounded-full bg-white/90 dark:bg-white/10 text-[#2B7BE4] dark:text-[#4D96F2] flex items-center justify-center shrink-0">
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          </section>

          {/* Optional first-launch prompt only when brand empty */}
          {isBrandEmpty && (
            <section className="rounded-[24px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] p-4 space-y-3 shadow-[0_6px_20px_rgba(226,19,110,0.06)]">
              <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'Welcome to Amar Hisab' : 'আমার হিসাব-এ স্বাগতম'}
              </p>
              <p className="text-xs font-medium text-[#7A8190] dark:text-[#A496A4]">
                {isEn
                  ? 'Set your current account balances or explore with sample data.'
                  : 'শুরু করতে অ্যাকাউন্টের বর্তমান ব্যালেন্স লিখুন বা নমুনা ডাটা দেখুন।'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={openOpeningModal}
                  className="min-h-[44px] px-4 rounded-2xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white"
                >
                  {isEn ? 'Set Balances' : 'ব্যালেন্স সেট করুন'}
                </button>
                <button
                  type="button"
                  onClick={onChooseSampleData}
                  className="min-h-[44px] px-4 rounded-2xl border border-[rgba(226,19,110,0.14)] text-xs font-medium text-[#1F2430] dark:text-[#F5EFF4]"
                >
                  {isEn ? 'Sample Data' : 'নমুনা ডাটা'}
                </button>
                <button
                  type="button"
                  onClick={onDismissOnboarding}
                  className="min-h-[44px] px-3 rounded-2xl text-xs font-medium text-[#7A8190] dark:text-[#A496A4]"
                >
                  {isEn ? 'Dismiss' : 'বাদ দিন'}
                </button>
              </div>
            </section>
          )}

          {/* 5. QUICK EXPENSE Templates Row */}
          <section aria-label={isEn ? 'Quick Expense Templates' : 'দ্রুত খরচ'} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#F5A524] fill-[#F5A524] shrink-0" />
                <h3 className="text-xs font-extrabold text-[#1F2430] dark:text-[#F5EFF4] uppercase tracking-wide">
                  {isEn ? 'QUICK EXPENSE' : 'দ্রুত খরচ'}
                </h3>
              </div>
              <span className="text-[11px] text-[#7A8190] dark:text-[#A496A4] truncate">
                {isEn ? 'Tap to add • Long press to edit' : 'ট্যাপে যোগ • চেপে ধরে এডিট'}
              </span>
            </div>

            <div className="overflow-x-auto no-scrollbar fade-mask-right-24 flex items-center gap-2 py-1 pr-6">
              {userTemplates.length === 0 &&
                starterTemplates.map((st, idx) => (
                  <button
                    key={`starter-${idx}`}
                    type="button"
                    onClick={() => {
                      onSaveTemplate({
                        name: st.name,
                        amount: st.amount,
                        category: st.category,
                        subCategory: st.subCategory,
                        account: st.account,
                      });
                      onUseTemplate({
                        id: 'temp-' + idx,
                        name: st.name,
                        amount: st.amount,
                        category: st.category,
                        subCategory: st.subCategory,
                        account: st.account,
                        createdAt: Date.now(),
                      });
                    }}
                    className="min-h-[42px] px-3 rounded-[16px] bg-white dark:bg-[#211421] border border-dashed border-[#E2136E]/35 text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4] shrink-0 flex items-center gap-1.5 shadow-[0_2px_8px_rgba(226,19,110,0.04)] hover:border-[#E2136E] transition-colors"
                  >
                    <CategoryIcon
                      categoryId={st.category}
                      subCategoryId={st.subCategory}
                      customCategories={data.customCategories}
                      customParentCategories={data.customParentCategories}
                      categoryOverrides={data.categoryOverrides}
                      className="w-3.5 h-3.5"
                    />
                    <span>{st.name}</span>
                    <span className="text-[#E2136E] dark:text-[#FF4D94] font-bold tabular-nums">
                      {isBalanceHidden ? '••' : `৳${formatDigits(st.amount, lang)}`}
                    </span>
                  </button>
                ))}

              {userTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onPointerDown={() => {
                    tplLongPressedRef.current = false;
                    tplLongPressRef.current = window.setTimeout(() => {
                      tplLongPressedRef.current = true;
                      openTemplateEditModal(tpl);
                    }, 500);
                  }}
                  onPointerUp={() => {
                    if (tplLongPressRef.current) {
                      clearTimeout(tplLongPressRef.current);
                      tplLongPressRef.current = null;
                    }
                  }}
                  onPointerCancel={() => {
                    if (tplLongPressRef.current) {
                      clearTimeout(tplLongPressRef.current);
                      tplLongPressRef.current = null;
                    }
                  }}
                  onPointerMove={() => {
                    if (tplLongPressRef.current) {
                      clearTimeout(tplLongPressRef.current);
                      tplLongPressRef.current = null;
                    }
                  }}
                  onClick={() => {
                    if (tplLongPressedRef.current) {
                      tplLongPressedRef.current = false;
                      return;
                    }
                    onUseTemplate(tpl);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openTemplateEditModal(tpl);
                  }}
                  title={isEn ? 'Tap to add • Long press to edit' : 'ট্যাপে যোগ • চেপে ধরে এডিট'}
                  className="min-h-[42px] px-3 rounded-[16px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] shrink-0 flex items-center gap-1.5 shadow-[0_3px_10px_rgba(226,19,110,0.05)] hover:border-[#E2136E] transition-colors select-none"
                >
                  <CategoryIcon
                    categoryId={tpl.category}
                    subCategoryId={tpl.subCategory}
                    customCategories={data.customCategories}
                    customParentCategories={data.customParentCategories}
                    categoryOverrides={data.categoryOverrides}
                    className="w-3.5 h-3.5"
                  />
                  <span>{tpl.name}</span>
                  <span className="text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                    {isBalanceHidden ? '••' : `৳${formatDigits(tpl.amount, lang)}`}
                  </span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setEditingTemplate(null);
                  setTplName('');
                  setTplAmount('');
                  setTplCategory('food');
                  setTplSubCategory('general');
                  setTplNote('');
                  setTplAccount(data.settings.lastUsedAccount || 'cash');
                  setTplError('');
                  setTemplateModalOpen(true);
                }}
                className="min-h-[42px] px-3 rounded-[16px] border border-dashed border-[#E2136E] bg-[#FDE7F1]/45 dark:bg-[#E2136E]/12 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] shrink-0 flex items-center gap-1 transition-colors hover:bg-[#FDE7F1]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isEn ? 'Add New' : 'নতুন যোগ'}</span>
              </button>
            </div>
          </section>

          {/* 6. "This Month Spent" Card with Opening -> Closing and Gradient Progress Bar */}
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="w-full text-left rounded-[24px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] p-4 sm:p-5 shadow-[0_6px_20px_rgba(226,19,110,0.06)] space-y-2.5 transition-transform duration-150 active:scale-[0.99]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#7A8190] dark:text-[#A496A4]">
                  {isEn ? 'This Month Spent' : 'এই মাসের খরচ'} ·{' '}
                  {formatBengaliMonthYear(selectedMonth, lang)}
                </p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
                  {isBalanceHidden ? '৳ ••••••' : formatTaka(totalMonthSpent, { lang })}
                </p>
                <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] mt-0.5 tabular-nums">
                  {isEn ? 'Start: ' : 'শুরুতে '}
                  {isBalanceHidden ? '৳ •••' : formatTaka(monthBal.totalOpening, { lang })} →{' '}
                  {isEn ? 'End: ' : 'শেষে '}
                  {isBalanceHidden ? '৳ •••' : formatTaka(monthBal.totalClosing, { lang })}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]">
                  <span>{isEn ? 'Reports' : 'রিপোর্ট'}</span>
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </div>

            {budgetProgress.budget > 0 && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-medium text-[#7A8190] dark:text-[#A496A4]">
                    {isEn ? 'Budget: ' : 'বাজেট: '}
                    {isBalanceHidden ? '••••' : formatTaka(budgetProgress.budget, { lang })}
                  </span>
                  <span
                    className={`font-bold ${
                      isOverBudget
                        ? 'text-[#DC2626] dark:text-[#F87171]'
                        : 'text-[#1FA971] dark:text-[#26C281]'
                    }`}
                  >
                    {formatPercent(budgetPercentRaw, lang)}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[#F3EBF0] dark:bg-[#2E1F2D] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      isOverBudget
                        ? 'bg-[#DC2626]'
                        : 'bg-gradient-to-r from-[#E2136E] to-[#FF6B2B]'
                    }`}
                    style={{ width: `${budgetBarWidth}%` }}
                  />
                </div>
              </div>
            )}

            {budgetProgress.budget === 0 &&
              (() => {
                const prevM = getPrevMonthKey(selectedMonth);
                const prevRec = data.months[prevM];
                const prevBudget = prevRec?.budget || 0;
                if (prevBudget > 0 && onCopyPreviousMonthBudget) {
                  return (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyPreviousMonthBudget(selectedMonth);
                      }}
                      className="pt-1 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-[#7A8190] dark:text-[#A496A4]">
                        {isEn
                          ? `Last month: ${formatTaka(prevBudget, { lang })}`
                          : `গত মাসের বাজেট: ${formatTaka(prevBudget, { lang })}`}
                      </span>
                      <span className="px-2.5 py-1 rounded-xl bg-[#E2136E]/10 hover:bg-[#E2136E]/20 text-[#E2136E] dark:text-[#FF4D94] text-[11px] font-bold transition-colors">
                        {isEn ? "Copy Last Month's Budget" : 'গত মাসের বাজেট কপি করুন'}
                      </span>
                    </div>
                  );
                }
                return null;
              })()}
          </button>

          {/* 7. Recent Transactions with 44px emoji tiles and relative timestamps */}
          <section className="rounded-[24px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] p-4 sm:p-5 shadow-[0_6px_20px_rgba(226,19,110,0.06)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'Recent Transactions' : 'সাম্প্রতিক লেনদেন'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('expenses')}
                className="min-h-[36px] px-2 -mr-2 flex items-center gap-0.5 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]"
              >
                <span>{isEn ? 'See All' : 'সব দেখুন'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentTransactions.length === 0 ? (
              <p className="py-5 text-center text-xs font-medium text-[#7A8190] dark:text-[#A496A4]">
                {isEn ? 'No transactions recorded yet.' : 'এখনো কোনো লেনদেন লেখা হয়নি।'}
              </p>
            ) : (
              <div className="divide-y divide-[rgba(226,19,110,0.08)]">
                {recentTransactions.map((item) => {
                  const isExpense = item.type === 'expense';
                  const isIncome = item.type === 'income';
                  const isReserve = item.type === 'reserve';
                  const incomeLinkInfo = item.incomeRef
                    ? getIncomeSystemLinkInfo(item.incomeRef, data)
                    : null;
                  const canEditIncome = Boolean(item.incomeRef && incomeLinkInfo && !incomeLinkInfo.linked);

                  const content = (
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {isExpense && item.category ? (
                          <CategoryIcon
                            categoryId={item.category}
                            subCategoryId={item.subCategory}
                            customCategories={data.customCategories}
                            customParentCategories={data.customParentCategories}
                            categoryOverrides={data.categoryOverrides}
                            tile
                            tileSize="md"
                          />
                        ) : (
                          <div
                            className={`w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0 text-lg ${
                              isIncome
                                ? 'bg-[#E8F7F0] dark:bg-[#1FA971]/20 text-[#1FA971]'
                                : isReserve
                                  ? 'bg-[#0D9488]/15 dark:bg-[#14B8A6]/20 text-[#0D9488] dark:text-[#2DD4BF]'
                                  : 'bg-[#EAF2FD] dark:bg-[#2B7BE4]/20 text-[#2B7BE4]'
                            }`}
                          >
                            {isIncome ? (
                              <span>{getIncomeSourceEmoji(item.incomeSource)}</span>
                            ) : isReserve ? (
                              <Shield className="w-5 h-5" />
                            ) : (
                              <ArrowLeftRight className="w-5 h-5" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                            {item.title}
                          </p>
                          <p className="text-xs text-[#7A8190] dark:text-[#A496A4] truncate">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right">
                          <p
                            className={`text-sm font-bold tabular-nums ${
                              isIncome
                                ? 'text-[#1FA971] dark:text-[#26C281]'
                                : isExpense
                                  ? 'text-[#1F2430] dark:text-[#F5EFF4]'
                                  : isReserve
                                    ? 'text-[#0D9488] dark:text-[#2DD4BF]'
                                    : 'text-[#2B7BE4] dark:text-[#4D96F2]'
                            }`}
                          >
                            {isBalanceHidden
                              ? '••••'
                              : `${isIncome ? '+' : isExpense ? '-' : ''}${formatTaka(item.amount, { lang })}`}
                          </p>
                          <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4]">
                            {item.relTime}
                          </p>
                        </div>
                        {canEditIncome && (
                          <button
                            type="button"
                            onClick={() => openIncomeModal(item.incomeRef!)}
                            aria-label={isEn ? 'Edit income' : 'ইনকাম এডিট করুন'}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94] hover:bg-[#E2136E]/10"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );

                  if (item.expenseRef) {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (!isInDialogCloseCooldown()) onEditExpense(item.expenseRef!);
                        }}
                        className="w-full text-left"
                      >
                        {content}
                      </button>
                    );
                  }

                  return <div key={item.id}>{content}</div>;
                })}
              </div>
            )}
          </section>

          {/* 8. Conditional small alert chips ONLY when needed */}
          {hasAlerts && (
            <div className="flex flex-wrap gap-2">
              {openCreditBreakdown.totalAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setHomeSubTab('credit')}
                  className="min-h-[42px] px-3.5 rounded-[16px] bg-[#FCEEF5] dark:bg-[#E2136E]/16 border border-[#E2136E]/25 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center gap-1.5 tabular-nums"
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn ? 'Credit Dues' : 'বাকিতে ক্রয়'}{' '}
                    {isBalanceHidden ? '••••' : formatTaka(openCreditBreakdown.totalAmount, { lang })}
                  </span>
                </button>
              )}

              {receivablesTotal > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('debts')}
                  className="min-h-[42px] px-3.5 rounded-[16px] bg-[#E8F7F0] dark:bg-[#1FA971]/16 border border-[#1FA971]/25 text-xs font-bold text-[#1FA971] dark:text-[#26C281] flex items-center gap-1.5 tabular-nums"
                >
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn ? 'Receivable' : 'বাকি পাওনা'}{' '}
                    {isBalanceHidden ? '••••' : formatTaka(receivablesTotal, { lang })}
                  </span>
                </button>
              )}

              {homeReceivableTotal > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('debts')}
                  className="min-h-[42px] px-3.5 rounded-[16px] bg-[#FEF6E9] dark:bg-[#F5A524]/16 border border-[#F5A524]/30 text-xs font-bold text-[#D97706] dark:text-[#FFB340] flex items-center gap-1.5 tabular-nums"
                >
                  <HomeIcon className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn ? 'Home Owes Me' : 'বাড়ির কাছে পাওনা'}{' '}
                    {isBalanceHidden ? '••••' : formatTaka(homeReceivableTotal, { lang })}
                  </span>
                </button>
              )}

              {staleErrandsCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('bazar')}
                  className="min-h-[42px] px-3.5 rounded-[16px] bg-[#FDF1EA] dark:bg-[#E8590C]/16 border border-[#E8590C]/25 text-xs font-bold text-[#E8590C] dark:text-[#FF8547] flex items-center gap-1.5 tabular-nums"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn
                      ? `${staleErrandsCount} Errand${staleErrandsCount > 1 ? 's' : ''} (3d+)`
                      : `${formatDigits(staleErrandsCount, lang)}টি কাজ ৩+ দিন`}
                  </span>
                </button>
              )}
            </div>
          )}

          {needsExternalBackupReminder && (
            <div className="rounded-[20px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.16)] px-3.5 py-3 shadow-xs flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#FDF2F8] dark:bg-[#3A1429] flex items-center justify-center shrink-0 mt-0.5">
                  <Shield className="w-4 h-4 text-[#E2136E] dark:text-[#FF5FA4]" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                    {data.settings.lastExternalBackupDate
                      ? isEn
                        ? '14+ days since last external backup'
                        : '১৪+ দিন ধরে বাইরে ব্যাকআপ নেওয়া হয়নি'
                      : isEn
                        ? 'Keep a backup copy outside your phone'
                        : 'ফোনের বাইরে একটি ব্যাকআপ কপি রাখুন'}
                  </p>
                  <p className="text-[11px] text-[#7A8190] dark:text-[#A9A2B8] leading-snug mt-0.5">
                    {isEn
                      ? 'Share your backup to Drive or WhatsApp so uninstalling never loses your records.'
                      : 'অ্যাপ আনইনস্টল হলেও হিসাব নিরাপদ রাখতে Drive বা WhatsApp-এ শেয়ার করুন।'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (onShareExternalBackup) {
                      void onShareExternalBackup();
                    } else {
                      onNavigateTab('settings');
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-[#E2136E] text-white text-[11px] font-bold flex items-center gap-1 hover:bg-[#C81061]"
                >
                  <Share2 className="w-3 h-3 shrink-0" />
                  <span>{isEn ? 'Share' : 'শেয়ার'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissExternalBackupReminder?.(today)}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
                  aria-label={isEn ? 'Dismiss' : 'বাতিল'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* User Name Quick Edit Modal */}
      {nameModalOpen && (
        <div
          className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Your Name' : 'আপনার নাম'}
          onClick={() => setNameModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] p-5 shadow-2xl space-y-4 animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'Your Name (Optional)' : 'আপনার নাম (ঐচ্ছিক)'}
              </h3>
              <button
                type="button"
                onClick={() => setNameModalOpen(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateUserName?.(nameInput.trim());
                setNameModalOpen(false);
              }}
              className="space-y-3"
            >
              <input
                type="text"
                autoFocus
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={isEn ? 'e.g. Emon' : 'যেমন: ইমন'}
                className="w-full min-h-[46px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.14)] text-sm font-semibold text-[#1F2430] dark:text-[#F5EFF4]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNameModalOpen(false)}
                  className="flex-1 wallet-btn-secondary text-sm"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button type="submit" className="flex-1 wallet-btn-primary text-sm">
                  {isEn ? 'Save' : 'সংরক্ষণ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Account History Modal (tapping bKash, Bank, Cash, or Reserve tile) */}
      <AccountHistoryModal
        isOpen={activeDialog.kind === 'history'}
        initialAccount={activeDialog.kind === 'history' ? activeDialog.account : 'all'}
        data={data}
        balances={balances}
        onClose={() => setActiveDialog({ kind: 'none' })}
        onDeleteTransfer={onDeleteTransfer}
        onEditIncome={(inc) => openIncomeModal(inc)}
        onDeleteIncome={onDeleteIncome}
      />

      {/* Reserve Move In / Move Out Modal */}
      <ReserveMovementModal
        isOpen={activeDialog.kind === 'reserve_move'}
        initialMode={activeDialog.kind === 'reserve_move' ? activeDialog.mode : 'deposit'}
        data={data}
        balances={balances}
        onClose={() => setActiveDialog({ kind: 'none' })}
        onSubmit={onAddSavingsTransaction}
      />

      {/* Add / Edit Income Modal */}
      {incomeModalOpen && (
        <div
          className="fixed modal-above-nav z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={
            editingIncome
              ? isEn
                ? 'Edit Income'
                : 'ইনকাম এডিট'
              : isEn
                ? 'Add Income'
                : 'আয় যোগ করুন'
          }
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingRef.current) closeIncomeModal();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {editingIncome
                  ? isEn
                    ? 'Edit Income'
                    : 'ইনকাম এডিট'
                  : isEn
                    ? 'Add Income'
                    : 'আয় যোগ করুন'}
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeIncomeModal}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveIncome} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Amount (৳)' : 'টাকার পরিমাণ (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  placeholder={isEn ? 'e.g. 1000' : 'যেমন: ১০০০'}
                  value={incomeAmount}
                  onChange={(e) => {
                    setIncomeAmount(e.target.value);
                    setIncomeError('');
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#1FA971] tabular-nums"
                />
              </div>
              <AccountSelector
                value={incomeAccount}
                onChange={(acc) => {
                  if (acc !== 'loan') setIncomeAccount(acc);
                }}
                balances={balances}
                lang={lang}
                includeLoan={false}
                label={isEn ? 'Add To Account' : 'কোন অ্যাকাউন্টে যোগ হবে'}
              />
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1.5">
                  {isEn ? 'Income Source' : 'আয়ের উৎস'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {INCOME_SOURCES.filter((s) => s.id !== 'debt_return').map((src) => {
                    const selected = incomeSource === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => setIncomeSource(src.id)}
                        className={`min-h-[36px] px-3 rounded-[12px] text-xs font-medium border transition-colors ${
                          selected
                            ? 'bg-[#1FA971] text-white border-transparent'
                            : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536]'
                        }`}
                      >
                        {isEn ? src.nameEn : src.nameBn}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setIncomeSource('__custom__')}
                    className={`min-h-[36px] px-3 rounded-[12px] text-xs font-medium border transition-colors ${
                      incomeSource === '__custom__'
                        ? 'bg-[#1FA971] text-white border-transparent'
                        : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536]'
                    }`}
                  >
                    {isEn ? 'Custom' : 'নিজস্ব'}
                  </button>
                </div>
                {incomeSource === '__custom__' && (
                  <input
                    type="text"
                    placeholder={isEn ? 'Enter source name' : 'উৎসের নাম লিখুন'}
                    value={customIncomeSource}
                    onChange={(e) => setCustomIncomeSource(e.target.value)}
                    className="mt-2 w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#1FA971]"
                  />
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Date' : 'তারিখ'}
                  </label>
                  <input
                    type="date"
                    value={incomeDate}
                    onChange={(e) => setIncomeDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#1FA971]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Note' : 'নোট'}
                  </label>
                  <input
                    type="text"
                    placeholder={isEn ? 'e.g. Tuition' : 'যেমন: টিউশনি'}
                    value={incomeNote}
                    onChange={(e) => setIncomeNote(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#1FA971]"
                  />
                </div>
              </div>
              {editIncomeBalanceAlert && (
                <div className="rounded-[14px] bg-[#F5A524]/15 border border-[#F5A524]/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
                  <span>{editIncomeBalanceAlert}</span>
                </div>
              )}
              {incomeError && (
                <p className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">{incomeError}</p>
              )}
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeIncomeModal}
                  className="flex-1 min-h-[48px] wallet-btn-secondary text-sm"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-[2] min-h-[48px] rounded-[14px] bg-[#1FA971] text-sm font-bold text-white shadow-sm disabled:opacity-60"
                >
                  {isSubmitting
                    ? isEn
                      ? 'Saving...'
                      : 'সংরক্ষণ হচ্ছে...'
                    : editingIncome
                      ? isEn
                        ? 'Update'
                        : 'আপডেট'
                      : isEn
                        ? 'Save Income'
                        : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {activeDialog.kind === 'transfer' && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Transfer Between Accounts' : 'অ্যাকাউন্ট ট্রান্সফার'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingRef.current) closeDialog();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Transfer Between Accounts' : 'অ্যাকাউন্ট ট্রান্সফার'}
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTransfer} className="space-y-3.5">
              <AccountSelector
                value={transferFrom}
                onChange={(acc) => {
                  if (acc === 'loan') return;
                  setTransferFrom(acc);
                  if (acc === transferTo) {
                    const other = CASH_AND_RESERVE_ACCOUNTS.find((a) => a !== acc) || 'cash';
                    setTransferTo(other);
                  }
                  setTransferError('');
                }}
                balances={balances}
                lang={lang}
                includeLoan={false}
                includeReserve={true}
                label={isEn ? 'From Account' : 'কোন অ্যাকাউন্ট থেকে'}
              />
              <AccountSelector
                value={transferTo}
                onChange={(acc) => {
                  if (acc === 'loan') return;
                  setTransferTo(acc);
                  setTransferError('');
                }}
                balances={balances}
                lang={lang}
                includeLoan={false}
                includeReserve={true}
                label={isEn ? 'To Account' : 'কোন অ্যাকাউন্টে'}
              />
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Transfer Amount (৳)' : 'ট্রান্সফারের পরিমাণ (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  placeholder={isEn ? 'e.g. 2000' : 'যেমন: ২০০০'}
                  value={transferAmount}
                  onChange={(e) => {
                    setTransferAmount(e.target.value);
                    setTransferError('');
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2B7BE4]"
                />
              </div>
              {transferExceedsSource && (
                <div className="rounded-[14px] bg-[#E2136E]/10 border border-[#E2136E]/25 px-3 py-2 flex items-start gap-2 text-xs text-[#1F2430] dark:text-[#F1EEF5]">
                  <AlertTriangle className="w-4 h-4 text-[#E2136E] shrink-0 mt-0.5" />
                  <span>
                    {transferInvolvesReserve
                      ? isEn
                        ? `Insufficient balance: ${getAccountLabel(transferFrom, lang)} only has ${formatTaka(balances[transferFrom] || 0, { lang })}.`
                        : `অপর্যাপ্ত ব্যালেন্স: ${getAccountLabel(transferFrom, lang)} অ্যাকাউন্টে আছে ${formatTaka(balances[transferFrom] || 0, { lang })}।`
                      : isEn
                        ? `Warning: ${getAccountLabel(transferFrom, lang)} only has ${formatTaka(balances[transferFrom] || 0, { lang })}.`
                        : `সতর্কতা: ${getAccountLabel(transferFrom, lang)} অ্যাকাউন্টে আছে ${formatTaka(balances[transferFrom] || 0, { lang })}।`}
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Date' : 'তারিখ'}
                  </label>
                  <input
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#2B7BE4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="text"
                    placeholder={isEn ? 'e.g. Cash out' : 'যেমন: ক্যাশ আউট'}
                    value={transferNote}
                    onChange={(e) => setTransferNote(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#2B7BE4]"
                  />
                </div>
              </div>
              {transferError && (
                <p className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">{transferError}</p>
              )}
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeDialog}
                  className="flex-1 min-h-[48px] wallet-btn-secondary text-sm"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || (transferInvolvesReserve && transferExceedsSource)}
                  className="flex-[2] min-h-[48px] rounded-[14px] bg-[#2B7BE4] text-sm font-bold text-white shadow-sm disabled:opacity-50"
                >
                  {isSubmitting
                    ? isEn
                      ? 'Saving...'
                      : 'সংরক্ষণ হচ্ছে...'
                    : isEn
                      ? 'Transfer'
                      : 'ট্রান্সফার করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Opening Balances Modal (only from first-launch empty prompt) */}
      {activeDialog.kind === 'opening' && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Set Opening Balances' : 'শুরুর ব্যালেন্স সেট করুন'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingRef.current) closeDialog();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Account Balances' : 'অ্যাকাউন্টের বর্তমান ব্যালেন্স'}
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveOpening} className="space-y-3.5">
              {CASH_ACCOUNTS.map((acc) => (
                <div key={acc}>
                  <label className="block text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5] mb-1">
                    {getAccountLabel(acc, lang)} (৳)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={formatDigits('0', lang)}
                    value={openingInputs[acc]}
                    onChange={(e) => {
                      setOpeningInputs((prev) => ({ ...prev, [acc]: e.target.value }));
                      setOpeningError('');
                    }}
                    className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                  />
                </div>
              ))}
              <div>
                <label className="block text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5] mb-1">
                  {isEn ? 'Opening Reserve (৳)' : 'শুরুর রিজার্ভ (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={formatDigits('0', lang)}
                  value={openingReserveInput}
                  onChange={(e) => {
                    setOpeningReserveInput(e.target.value);
                    setOpeningError('');
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>
              {openingError && (
                <p className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">{openingError}</p>
              )}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeDialog}
                  className="flex-1 min-h-[48px] wallet-btn-secondary text-sm"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-[2] min-h-[48px] wallet-btn-primary text-sm"
                >
                  {isEn ? 'Save' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {templateModalOpen && (
        <div
          onClick={() => setTemplateModalOpen(false)}
          className="fixed modal-above-nav z-[65] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] p-5 shadow-2xl space-y-4 animate-wallet-in max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
                {editingTemplate
                  ? (isEn ? 'Edit Quick Template' : 'টেমপ্লেট সম্পাদনা করুন')
                  : (isEn ? 'Create Quick Template' : 'নতুন টেমপ্লেট তৈরি করুন')}
              </h3>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const num = parseNumericInput(tplAmount);
                if (!tplName.trim()) {
                  setTplError(isEn ? 'Enter template name' : 'টেমপ্লেটের নাম দিন');
                  return;
                }
                if (!Number.isFinite(num) || num <= 0) {
                  setTplError(isEn ? 'Enter valid amount' : 'সঠিক টাকার পরিমাণ দিন');
                  return;
                }
                const resolved = resolveTwoLevelCategory(
                  tplCategory,
                  tplSubCategory,
                  data.customCategories,
                  data.customParentCategories
                );
                onSaveTemplate(
                  {
                    name: tplName.trim(),
                    amount: Math.round(num * 100) / 100,
                    category: resolved.category,
                    subCategory: resolved.subCategory,
                    note: tplNote.trim() || undefined,
                    account: tplAccount,
                  },
                  editingTemplate?.id
                );
                setTemplateModalOpen(false);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                  {isEn ? 'Button Label (e.g. Tea)' : 'বাটনের নাম (যেমন: চা)'}
                </label>
                <input
                  type="text"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder={isEn ? 'e.g. Tea' : 'যেমন: চা'}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                  {isEn ? 'Amount (৳)' : 'টাকা (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={tplAmount}
                  onChange={(e) => setTplAmount(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                />
              </div>

              <div>
                <CategoryPicker
                  value={tplCategory}
                  subCategoryValue={tplSubCategory}
                  onChange={(cat) => setTplCategory(cat)}
                  onChangePair={(cat, sub) => {
                    setTplCategory(cat);
                    setTplSubCategory(sub);
                  }}
                  lang={lang}
                  customCategories={data.customCategories}
                  customParentCategories={data.customParentCategories}
                  categoryOverrides={data.categoryOverrides}
                  hiddenCategoryIds={data.hiddenCategoryIds}
                  categoryOrder={data.categoryOrder}
                  onCreateCustomCategory={onCreateCustomCategory}
                  label={isEn ? 'Category & Sub-category' : 'ক্যাটাগরি ও সাব-ক্যাটাগরি'}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                  {isEn ? 'Default Note (optional)' : 'নোট (ঐচ্ছিক)'}
                </label>
                <input
                  type="text"
                  value={tplNote}
                  onChange={(e) => setTplNote(e.target.value)}
                  placeholder={isEn ? 'Leave blank for no note' : 'খালি রাখলে নোট খালি থাকবে'}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                />
              </div>

              <AccountSelector
                value={tplAccount}
                onChange={(acc) => {
                  if (acc !== 'loan') setTplAccount(acc);
                }}
                balances={balances}
                lang={lang}
                includeLoan={false}
                label={isEn ? 'Default Account' : 'ডিফল্ট অ্যাকাউন্ট'}
              />

              {tplError && (
                <p className="text-xs font-medium text-red-600" role="alert">
                  {tplError}
                </p>
              )}

              <div className="flex gap-2 pt-2">
                {editingTemplate && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTemplate(editingTemplate.id);
                      setTemplateModalOpen(false);
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-red-600/10 border border-red-600/25 text-xs font-bold text-red-600"
                  >
                    {isEn ? 'Delete' : 'মুছুন'}
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 wallet-btn-primary text-sm min-h-[44px]"
                >
                  {isEn ? 'Save Template' : 'টেমপ্লেট সেভ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
