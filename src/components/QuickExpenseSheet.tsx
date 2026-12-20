import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Store,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ExpenseCategory,
  ExpenseEntry,
  ExpensePaymentSource,
  ExpensePaymentSplitItem,
  Friend,
  Language,
  ReserveAccountId,
} from '../types';
import {
  CASH_ACCOUNTS,
  CASH_AND_RESERVE_ACCOUNTS,
  formatDigits,
  formatTaka,
  getAccountLabel,
  getTodayISO,
  isCashOrReserveAccount,
  parseNumericInput,
  roundMoney,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { markDialogClosed } from '../utils/dialogBackStack';
import { AccountSelector } from './AccountSelector';
import { CategoryPicker } from './CategoryPicker';
import { SmartEntryPanel } from './SmartEntryPanel';
import { CategoryIcon } from './CategoryIcon';

type SplitPartSource = 'bkash' | 'bank' | 'cash' | 'reserve' | 'loan' | 'credit';

interface SplitPartDraft {
  id: string;
  source: SplitPartSource;
  amountStr: string;
  debtTxId?: string;
  partyId?: string;
  partyName?: string;
  dueDate?: string;
}

const ALL_SPLIT_SOURCES: SplitPartSource[] = ['bkash', 'bank', 'cash', 'reserve', 'loan', 'credit'];

interface QuickExpenseSheetProps {
  isOpen: boolean;
  lang: Language;
  defaultAccount: CashOrReserveAccountId;
  balances: Record<AccountId | ReserveAccountId, number>;
  allowPayingFromReserve?: boolean;
  friends?: Friend[];
  bazarShopNames?: string[];
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  hiddenCategoryIds?: string[];
  categoryOrder?: Record<string, string[]>;
  recentExpenses?: ExpenseEntry[];
  onCreateCustomCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onClose: () => void;
  onSave: (
    entry: Omit<ExpenseEntry, 'id' | 'createdAt' | 'account'> & {
      account: ExpensePaymentSource;
      paymentSplit?: ExpensePaymentSplitItem[];
    },
    editId?: string,
    options?: {
      loanFriendId?: string;
      loanFriendName?: string;
      loanAmount?: number;
      extraCashAccount?: CashOrReserveAccountId;
      saveAsTemplate?: boolean;
      storeId?: string;
      storeName?: string;
      dueDate?: string;
      creditPaymentAccount?: CashOrReserveAccountId;
      creditImmediatePaidAmount?: number;
    }
  ) => void | Promise<void>;
  initialEntry?: ExpenseEntry | null;
  quickMode?: boolean;
  initialPaymentSource?: ExpensePaymentSource;
}

export const QuickExpenseSheet: React.FC<QuickExpenseSheetProps> = ({
  isOpen,
  lang,
  defaultAccount,
  balances,
  allowPayingFromReserve = false,
  friends = [],
  bazarShopNames = [],
  customCategories = [],
  customParentCategories = [],
  categoryOverrides = {},
  hiddenCategoryIds = [],
  categoryOrder = {},
  recentExpenses = [],
  onCreateCustomCategory,
  onClose,
  onSave,
  initialEntry,
  quickMode = false,
  initialPaymentSource,
}) => {
  const isEn = lang === 'en';
  const [amountStr, setAmountStr] = useState('');
  const [loanAmountStr, setLoanAmountStr] = useState('');
  const [loanAmountEdited, setLoanAmountEdited] = useState(false);
  const [extraCashAccount, setExtraCashAccount] = useState<CashOrReserveAccountId>(defaultAccount || 'cash');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [subCategory, setSubCategory] = useState<string>('general');
  const [account, setAccount] = useState<ExpensePaymentSource>(defaultAccount);
  const [isSplitPayment, setIsSplitPayment] = useState(false);
  const [splitParts, setSplitParts] = useState<SplitPartDraft[]>([]);
  const [loanFriendId, setLoanFriendId] = useState<string>('');
  const [loanFriendName, setLoanFriendName] = useState<string>('');
  const [storeName, setStoreName] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>('');
  const [creditPaymentSource, setCreditPaymentSource] = useState<'none' | CashOrReserveAccountId>('none');
  const [creditImmediatePaidStr, setCreditImmediatePaidStr] = useState<string>('');
  const [date, setDate] = useState(getTodayISO());
  // True while the Smart entry panel shows drafts; the manual form is hidden meanwhile.
  const [smartActive, setSmartActive] = useState(false);
  const [note, setNote] = useState('');
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [showDetails, setShowDetails] = useState(!quickMode);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const wasOpenRef = useRef(false);
  const prevInitialIdRef = useRef<string | undefined>(undefined);
  const [savedSummary, setSavedSummary] = useState<{
    amount: number;
    category: ExpenseCategory;
    subCategory?: string;
    account: ExpensePaymentSource;
    date: string;
    note: string;
    partyName?: string;
    creditPaymentAccount?: CashOrReserveAccountId;
    creditImmediatePaid?: number;
    creditRemaining?: number;
    paymentSplit?: ExpensePaymentSplitItem[];
  } | null>(null);

  const { recentCategoryIds, lastSubByParent } = useMemo(() => {
    const recents: string[] = [];
    const seen = new Set<string>();
    const lastSub: Record<string, string> = {};
    const sorted = [...recentExpenses].sort(
      (a, b) => b.createdAt - a.createdAt || b.date.localeCompare(a.date)
    );
    for (const exp of sorted.slice(0, 60)) {
      const r = resolveTwoLevelCategory(
        exp.category,
        exp.subCategory,
        customCategories,
        customParentCategories
      );
      if (r.category === 'system') continue;
      if (!seen.has(r.category)) {
        seen.add(r.category);
        recents.push(r.category);
      }
      if (!lastSub[r.category]) {
        lastSub[r.category] = r.subCategory;
      }
    }
    return { recentCategoryIds: recents.slice(0, 4), lastSubByParent: lastSub };
  }, [recentExpenses, customCategories, customParentCategories]);

  const personFriends = useMemo(
    () => friends.filter((f) => f.partyType !== 'store'),
    [friends]
  );

  const storeSuggestions = useMemo(() => {
    const map = new Map<string, { name: string; id?: string }>();
    for (const f of friends) {
      if (f.partyType === 'store') {
        const clean = f.name.trim();
        if (clean) map.set(clean.toLowerCase(), { name: clean, id: f.id });
      }
    }
    for (const shop of bazarShopNames) {
      const clean = shop.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), { name: clean });
      }
    }
    return Array.from(map.values());
  }, [friends, bazarShopNames]);

  const filteredStoreSuggestions = useMemo(() => {
    const q = storeName.trim().toLowerCase();
    if (!q) return storeSuggestions.slice(0, 8);
    return storeSuggestions
      .filter((s) => s.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [storeSuggestions, storeName]);

  const resetFormToEmpty = () => {
    const effectiveSource: ExpensePaymentSource = initialPaymentSource || defaultAccount;
    setSavedSummary(null);
    setAmountStr('');
    setLoanAmountStr('');
    setLoanAmountEdited(false);
    setExtraCashAccount(defaultAccount || 'cash');
    setCategory('food');
    setSubCategory('general');
    setAccount(effectiveSource);
    setIsSplitPayment(false);
    setSplitParts([
      {
        id: Math.random().toString(36).substring(2, 9),
        source:
          isCashOrReserveAccount(effectiveSource) &&
          (effectiveSource !== 'reserve' || allowPayingFromReserve)
            ? effectiveSource
            : defaultAccount || 'cash',
        amountStr: '',
      },
    ]);
    setLoanFriendId(personFriends.length > 0 ? personFriends[0].id : '__new__');
    setLoanFriendName('');
    setStoreName('');
    setDueDate('');
    setCreditPaymentSource('none');
    setCreditImmediatePaidStr('');
    setDate(getTodayISO());
    setNote('');
    setSaveAsTemplate(false);
    setShowDetails(!quickMode || effectiveSource === 'credit' || effectiveSource === 'loan');
    setError('');
  };

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      prevInitialIdRef.current = undefined;
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    const initialId = initialEntry?.id;
    const justOpened = !wasOpenRef.current;
    const initialChanged = initialId !== prevInitialIdRef.current;
    if (!justOpened && !initialChanged) return;

    wasOpenRef.current = true;
    prevInitialIdRef.current = initialId;
    isSubmittingRef.current = false;
    setIsSubmitting(false);
    setSavedSummary(null);

    if (initialEntry) {
      setAmountStr(String(initialEntry.amount));
      setLoanAmountStr(String(initialEntry.amount));
      setLoanAmountEdited(false);
      setExtraCashAccount(
        initialEntry.account !== 'loan' && initialEntry.account !== 'reserve'
          ? initialEntry.account
          : defaultAccount || 'cash'
      );
      const resolvedInit = resolveTwoLevelCategory(
        initialEntry.category,
        initialEntry.subCategory,
        customCategories,
        customParentCategories
      );
      setCategory(resolvedInit.category);
      setSubCategory(resolvedInit.subCategory);
      setAccount(initialEntry.account || defaultAccount);
      if (initialEntry.paymentSplit && initialEntry.paymentSplit.length > 0) {
        setIsSplitPayment(true);
        setSplitParts(
          initialEntry.paymentSplit.map((p) => ({
            id: Math.random().toString(36).substring(2, 9),
            source: p.source,
            amountStr: String(p.amount),
            debtTxId: p.debtTxId,
            partyId:
              p.source === 'loan'
                ? p.partyId && personFriends.some((f) => f.id === p.partyId)
                  ? p.partyId
                  : '__new__'
                : p.partyId,
            partyName:
              p.partyName ||
              (p.partyId ? friends.find((f) => f.id === p.partyId)?.name : undefined),
            dueDate: p.dueDate,
          }))
        );
      } else {
        setIsSplitPayment(false);
        setSplitParts([
          {
            id: Math.random().toString(36).substring(2, 9),
            source: isCashOrReserveAccount(initialEntry.account)
              ? initialEntry.account
              : defaultAccount || 'cash',
            amountStr: String(initialEntry.amount),
          },
        ]);
      }
      setLoanFriendId(personFriends[0]?.id || '__new__');
      setLoanFriendName('');
      setStoreName('');
      setDueDate('');
      setCreditPaymentSource('none');
      setCreditImmediatePaidStr('');
      setDate(initialEntry.date);
      setNote(initialEntry.note || '');
      setSaveAsTemplate(false);
      setShowDetails(true);
      setError('');
    } else {
      resetFormToEmpty();
    }
  }, [
    isOpen,
    initialEntry,
    quickMode,
    defaultAccount,
    initialPaymentSource,
    personFriends,
    friends,
    customCategories,
    customParentCategories,
  ]);

  useEffect(() => {
    if (!isOpen) {
      markDialogClosed();
    }
  }, [isOpen]);

  const parsedAmount = parseNumericInput(amountStr);
  const roundedTotalAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? roundMoney(parsedAmount) : 0;

  const splitSum = useMemo(() => {
    if (!isSplitPayment) return 0;
    return roundMoney(
      splitParts.reduce((s, p) => {
        const val = parseNumericInput(p.amountStr);
        return s + (Number.isFinite(val) && val > 0 ? roundMoney(val) : 0);
      }, 0)
    );
  }, [isSplitPayment, splitParts]);

  const splitRemaining = useMemo(() => {
    if (!isSplitPayment) return 0;
    return roundMoney(roundedTotalAmount - splitSum);
  }, [isSplitPayment, roundedTotalAmount, splitSum]);

  const isSplitValid = useMemo(() => {
    if (!isSplitPayment) return true;
    if (roundedTotalAmount <= 0 || splitParts.length === 0) return false;
    if (Math.abs(splitRemaining) > 0.001) return false;
    const seenSources = new Set<SplitPartSource>();
    for (const p of splitParts) {
      if (seenSources.has(p.source)) return false;
      seenSources.add(p.source);
      const amt = parseNumericInput(p.amountStr);
      if (!Number.isFinite(amt) || roundMoney(amt) <= 0) return false;
      if (p.source === 'loan') {
        const creatingNew = personFriends.length === 0 || !p.partyId || p.partyId === '__new__';
        if (creatingNew) {
          if (!p.partyName?.trim()) return false;
        } else if (!friends.some((f) => f.id === p.partyId)) {
          return false;
        }
      }
      if (p.source === 'credit' && !p.partyName?.trim()) return false;
    }
    return true;
  }, [isSplitPayment, roundedTotalAmount, splitParts, splitRemaining, personFriends.length, friends]);

  if (!isOpen) return null;

  const parsedLoanAmount = loanAmountStr.trim() === '' ? parsedAmount : parseNumericInput(loanAmountStr);
  const extraCashAmount =
    account === 'loan' &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    Number.isFinite(parsedLoanAmount) &&
    parsedLoanAmount > parsedAmount
      ? roundMoney(parsedLoanAmount - parsedAmount)
      : 0;

  const isSpecialCreditOrLoan = !isSplitPayment && (account === 'loan' || account === 'credit');

  const getEffectiveAccountBalance = (acc: CashOrReserveAccountId): number => {
    if (!initialEntry) return balances[acc];
    if (initialEntry.paymentSplit && initialEntry.paymentSplit.length > 0) {
      const prevPart = initialEntry.paymentSplit.find((p) => p.source === acc);
      return balances[acc] + (prevPart ? prevPart.amount : 0);
    }
    if (initialEntry.account === acc) {
      return balances[acc] + initialEntry.amount;
    }
    return balances[acc];
  };

  const effectiveBalance =
    !isSplitPayment && !isSpecialCreditOrLoan
      ? getEffectiveAccountBalance(account as CashOrReserveAccountId)
      : 0;

  const exceedsAccountBalance =
    !isSplitPayment &&
    !isSpecialCreditOrLoan &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount > effectiveBalance;

  const parsedCreditImmediate =
    !isSplitPayment && account === 'credit' && creditPaymentSource !== 'none'
      ? parseNumericInput(creditImmediatePaidStr)
      : 0;
  const validCreditImmediate =
    !isSplitPayment &&
    account === 'credit' &&
    creditPaymentSource !== 'none' &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    Number.isFinite(parsedCreditImmediate) &&
    parsedCreditImmediate > 0
      ? Math.min(roundMoney(parsedAmount), roundMoney(parsedCreditImmediate))
      : 0;
  const creditRemainingPreview =
    !isSplitPayment && account === 'credit' && Number.isFinite(parsedAmount) && parsedAmount > 0
      ? Math.max(0, roundMoney(roundMoney(parsedAmount) - validCreditImmediate))
      : 0;
  const creditExceedsBalance =
    !isSplitPayment &&
    account === 'credit' &&
    creditPaymentSource !== 'none' &&
    validCreditImmediate > 0 &&
    validCreditImmediate > balances[creditPaymentSource];

  const isCreatingNewFriend =
    !isSplitPayment &&
    account === 'loan' &&
    (personFriends.length === 0 || loanFriendId === '__new__');

  const getSplitSourceLabel = (src: SplitPartSource): string => {
    if (isCashOrReserveAccount(src)) {
      return getAccountLabel(src, lang);
    }
    if (src === 'loan') return isEn ? 'Loan' : 'ঋণ';
    return isEn ? 'Store credit' : 'দোকানের বাকি';
  };

  const formatSplitSummaryText = (items: ExpensePaymentSplitItem[], total: number): string => {
    const partsStr = items
      .map((item) => `${getSplitSourceLabel(item.source)} ${formatTaka(item.amount, { lang })}`)
      .join(' + ');
    return isEn
      ? `Total ${formatTaka(total, { lang })} = ${partsStr}`
      : `মোট ${formatTaka(total, { lang })} = ${partsStr}`;
  };

  const availableSplitSources: SplitPartSource[] = allowPayingFromReserve
    ? ALL_SPLIT_SOURCES
    : ALL_SPLIT_SOURCES.filter((s) => s !== 'reserve');

  const handleToggleSplitPayment = (checked: boolean) => {
    setIsSplitPayment(checked);
    setError('');
    if (checked) {
      setShowDetails(true);
      if (splitParts.length === 0) {
        const initSource: SplitPartSource =
          isCashOrReserveAccount(account) && (account !== 'reserve' || allowPayingFromReserve)
            ? account
            : defaultAccount || 'cash';
        setSplitParts([
          {
            id: Math.random().toString(36).substring(2, 9),
            source: initSource,
            amountStr: '',
          },
        ]);
      }
    }
  };

  const handleAddSplitRow = () => {
    const used = new Set(splitParts.map((p) => p.source));
    const nextSource = availableSplitSources.find((s) => !used.has(s));
    if (!nextSource) return;
    const autoAmount = splitRemaining > 0 ? String(splitRemaining) : '';
    const defaultPartyId =
      nextSource === 'loan' ? personFriends[0]?.id || '__new__' : undefined;
    const defaultPartyName =
      nextSource === 'loan' && defaultPartyId && defaultPartyId !== '__new__'
        ? personFriends.find((f) => f.id === defaultPartyId)?.name
        : '';

    setSplitParts((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(2, 9),
        source: nextSource,
        amountStr: autoAmount,
        partyId: defaultPartyId,
        partyName: defaultPartyName,
      },
    ]);
    if (error) setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError(
        isEn
          ? 'Please enter a valid positive amount'
          : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন (শূন্যের বেশি)'
      );
      return;
    }
    if (!date) {
      setError(isEn ? 'Please select a date' : 'তারিখ নির্বাচন করুন');
      return;
    }

    if (isSplitPayment) {
      const seenSources = new Set<SplitPartSource>();
      for (const p of splitParts) {
        if (seenSources.has(p.source)) {
          setError(
            isEn
              ? 'Each payment source can only be used once'
              : 'একই উৎস একাধিকবার যোগ করা যাবে না'
          );
          return;
        }
        seenSources.add(p.source);
        const amt = parseNumericInput(p.amountStr);
        if (!Number.isFinite(amt) || roundMoney(amt) <= 0) {
          setError(
            isEn
              ? 'Every payment part must have a positive amount'
              : 'প্রতিটি ভাগে শূন্যের বেশি টাকার পরিমাণ লিখুন'
          );
          return;
        }
        if (p.source === 'loan') {
          const creatingNew = personFriends.length === 0 || !p.partyId || p.partyId === '__new__';
          if (creatingNew && !p.partyName?.trim()) {
            setError(
              isEn
                ? 'Please enter who you borrowed from'
                : 'কার কাছ থেকে ধার নিলেন তা লিখুন'
            );
            return;
          }
        }
        if (p.source === 'credit' && !p.partyName?.trim()) {
          setError(isEn ? 'Please enter the store name' : 'দোকানের নাম লিখুন');
          return;
        }
      }

      if (Math.abs(splitRemaining) > 0.001) {
        setError(
          isEn
            ? 'Split payment parts must add up to the total amount'
            : 'ভাগ করা অংশগুলোর যোগফল মোট খরচের সমান হতে হবে'
        );
        return;
      }

      const roundedExpense = roundMoney(parsedAmount);
      const resolvedCat = resolveTwoLevelCategory(
        category,
        subCategory,
        customCategories,
        customParentCategories
      );

      const paymentSplitItems: ExpensePaymentSplitItem[] = splitParts.map((p) => {
        const partAmt = roundMoney(parseNumericInput(p.amountStr));
        if (p.source === 'loan') {
          const creatingNew = personFriends.length === 0 || !p.partyId || p.partyId === '__new__';
          const resolvedFriend = !creatingNew
            ? friends.find((f) => f.id === p.partyId)
            : undefined;
          return {
            source: p.source,
            amount: partAmt,
            ...(p.debtTxId ? { debtTxId: p.debtTxId } : {}),
            ...(resolvedFriend ? { partyId: resolvedFriend.id, partyName: resolvedFriend.name } : { partyName: p.partyName?.trim() }),
            ...(p.dueDate?.trim() ? { dueDate: p.dueDate.trim() } : {}),
          };
        }
        if (p.source === 'credit') {
          const storeTrimmed = (p.partyName || '').trim();
          const matchedStore = friends.find(
            (f) => f.name.trim().toLowerCase() === storeTrimmed.toLowerCase()
          );
          return {
            source: p.source,
            amount: partAmt,
            ...(p.debtTxId ? { debtTxId: p.debtTxId } : {}),
            ...(matchedStore ? { partyId: matchedStore.id } : {}),
            partyName: storeTrimmed,
            ...(p.dueDate?.trim() ? { dueDate: p.dueDate.trim() } : {}),
          };
        }
        return {
          source: p.source,
          amount: partAmt,
        };
      });

      const primaryCashAcc =
        (paymentSplitItems.find((p) => isCashOrReserveAccount(p.source))
          ?.source as ExpensePaymentSource) || 'cash';

      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setError('');

      try {
        await Promise.resolve(
          onSave(
            {
              amount: roundedExpense,
              category: resolvedCat.category,
              subCategory: resolvedCat.subCategory,
              account: primaryCashAcc,
              date,
              note: note.trim(),
              paymentSplit: paymentSplitItems,
            },
            initialEntry?.id
          )
        );
        resetFormToEmpty();
        onClose();
      } catch (err) {
        setError(
          err instanceof Error && err.message
            ? err.message
            : isEn
              ? 'Failed to save split expense. Please try again.'
              : 'ভাগ করা পেমেন্ট সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।'
        );
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
      return;
    }

    if (account === 'credit') {
      if (!storeName.trim()) {
        setError(
          isEn
            ? 'Please enter the store name'
            : 'দোকানের নাম লিখুন'
        );
        return;
      }
      if (creditPaymentSource !== 'none') {
        if (!Number.isFinite(parsedCreditImmediate) || parsedCreditImmediate <= 0) {
          setError(
            isEn
              ? 'Enter the immediate payment amount, or select "No Immediate Payment"'
              : 'এখন প্রদেয় টাকার পরিমাণ লিখুন, অথবা "এখন পেমেন্ট নেই" বেছে নিন'
          );
          return;
        }
        if (parsedCreditImmediate > parsedAmount + 0.001) {
          setError(
            isEn
              ? 'Immediate payment cannot exceed purchase amount'
              : 'নগদ পেমেন্ট মোট ক্রয়ের চেয়ে বেশি হতে পারবে না'
          );
          return;
        }
      }
    }
    if (account === 'loan') {
      if (isCreatingNewFriend) {
        if (!loanFriendName.trim()) {
          setError(
            isEn
              ? 'Please enter who you borrowed from'
              : 'কার কাছ থেকে নিলেন তা লিখুন'
          );
          return;
        }
      } else if (!loanFriendId || !friends.some((f) => f.id === loanFriendId)) {
        setError(
          isEn
            ? 'Please select who you borrowed from'
            : 'কার কাছ থেকে নিলেন তা নির্বাচন করুন'
        );
        return;
      }

      if (!Number.isFinite(parsedLoanAmount) || parsedLoanAmount <= 0) {
        setError(isEn ? 'Enter a valid loan amount' : 'ধার নেওয়ার সঠিক পরিমাণ লিখুন');
        return;
      }
      if (parsedLoanAmount < parsedAmount) {
        setError(
          isEn
            ? 'Loan amount cannot be less than expense amount'
            : 'ধার নেওয়ার পরিমাণ খরচের চেয়ে কম হতে পারবে না'
        );
        return;
      }
    }

    const roundedExpense = roundMoney(parsedAmount);
    const roundedLoan =
      account === 'loan'
        ? Math.max(roundedExpense, roundMoney(parsedLoanAmount))
        : roundedExpense;
    const roundedImmediatePaid =
      account === 'credit' && creditPaymentSource !== 'none'
        ? Math.min(roundedExpense, roundMoney(parsedCreditImmediate))
        : 0;
    const creditPayAcc =
      account === 'credit' && creditPaymentSource !== 'none' && roundedImmediatePaid > 0
        ? creditPaymentSource
        : undefined;

    const resolvedCat = resolveTwoLevelCategory(
      category,
      subCategory,
      customCategories,
      customParentCategories
    );
    const matchedStore =
      account === 'credit'
        ? friends.find(
            (f) => f.name.trim().toLowerCase() === storeName.trim().toLowerCase()
          )
        : undefined;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      await Promise.resolve(
        onSave(
          {
            amount: roundedExpense,
            category: resolvedCat.category,
            subCategory: resolvedCat.subCategory,
            account,
            date,
            note: note.trim(),
          },
          initialEntry?.id,
          account === 'credit'
            ? {
                storeId: matchedStore?.id,
                storeName: storeName.trim(),
                dueDate: dueDate.trim() || undefined,
                ...(creditPayAcc
                  ? {
                      creditPaymentAccount: creditPayAcc,
                      creditImmediatePaidAmount: roundedImmediatePaid,
                    }
                  : {}),
              }
            : account === 'loan'
              ? {
                  ...(isCreatingNewFriend
                    ? { loanFriendName: loanFriendName.trim() }
                    : { loanFriendId }),
                  loanAmount: roundedLoan,
                  extraCashAccount: roundedLoan > roundedExpense ? extraCashAccount : undefined,
                  dueDate: dueDate.trim() || undefined,
                }
              : !initialEntry && saveAsTemplate
                ? { saveAsTemplate: true }
                : undefined
        )
      );

      if (initialEntry) {
        onClose();
      } else {
        const partyName =
          account === 'credit'
            ? storeName.trim()
            : account === 'loan'
              ? isCreatingNewFriend
                ? loanFriendName.trim()
                : friends.find((f) => f.id === loanFriendId)?.name
              : undefined;
        setSavedSummary({
          amount: roundedExpense,
          category: resolvedCat.category,
          subCategory: resolvedCat.subCategory,
          account,
          date,
          note: note.trim(),
          partyName,
          creditPaymentAccount: creditPayAcc,
          creditImmediatePaid: creditPayAcc ? roundedImmediatePaid : undefined,
          creditRemaining:
            account === 'credit'
              ? Math.max(0, roundMoney(roundedExpense - roundedImmediatePaid))
              : undefined,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : isEn
            ? 'Failed to save expense. Please try again.'
            : 'খরচ সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const title = initialEntry
    ? isEn
      ? 'Edit Expense'
      : 'খরচ সম্পাদনা করুন'
    : quickMode
      ? isEn
        ? 'Quick Add Expense'
        : 'দ্রুত খরচ যোগ'
      : isEn
        ? 'Add Expense'
        : 'নতুন খরচ লিখুন';

  const resolvedInitCat = initialEntry
    ? resolveTwoLevelCategory(
        initialEntry.category,
        initialEntry.subCategory,
        customCategories,
        customParentCategories
      )
    : null;
  const isLockedSpecialCategory = Boolean(
    initialEntry &&
      resolvedInitCat &&
      (resolvedInitCat.subCategory === 'debt_repayment' ||
        resolvedInitCat.subCategory === 'loan_repayment' ||
        resolvedInitCat.category === 'system' ||
        initialEntry.linkedDebtTxId ||
        initialEntry.linkedLoanRepaymentId)
  );

  const canChooseLoanOrCredit =
    !initialEntry?.linkedDebtTxId &&
    !initialEntry?.linkedDebtSettlementId &&
    !initialEntry?.linkedLoanRepaymentId;

  const shouldShowDetails = showDetails || isSpecialCreditOrLoan || isSplitPayment;
  const usedSplitSources = new Set(splitParts.map((p) => p.source));
  const canAddMoreSplitSource = availableSplitSources.some((s) => !usedSplitSources.has(s));

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          if (!isSubmittingRef.current) onClose();
        }
      }}
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 pb-7 sm:pb-5 shadow-2xl animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />

        {savedSummary ? (
          <div className="py-3 space-y-5 text-center animate-wallet-success">
            <div className="mx-auto w-16 h-16 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/20 flex items-center justify-center text-[#E2136E] dark:text-[#FF4D94]">
              <CheckCircle2 className="w-9 h-9 stroke-[2.2]" />
            </div>

            <div>
              <h2 className="text-xl font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Success!' : 'সফল হয়েছে'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF] mt-1">
                {savedSummary.paymentSplit && savedSummary.paymentSplit.length > 0
                  ? formatSplitSummaryText(savedSummary.paymentSplit, savedSummary.amount)
                  : savedSummary.account === 'credit'
                    ? savedSummary.creditPaymentAccount && (savedSummary.creditImmediatePaid || 0) > 0
                      ? (savedSummary.creditRemaining || 0) > 0
                        ? isEn
                          ? `${formatTaka(savedSummary.creditImmediatePaid || 0, { lang })} paid from ${getAccountLabel(savedSummary.creditPaymentAccount, lang)}; ${formatTaka(savedSummary.creditRemaining || 0, { lang })} saved as Store Credit.`
                          : `${getAccountLabel(savedSummary.creditPaymentAccount, lang)} থেকে ${formatTaka(savedSummary.creditImmediatePaid || 0, { lang })} পরিশোধ ও বাকি ${formatTaka(savedSummary.creditRemaining || 0, { lang })} বকেয়া সংরক্ষিত হয়েছে।`
                        : isEn
                          ? `Full ${formatTaka(savedSummary.creditImmediatePaid || 0, { lang })} paid from ${getAccountLabel(savedSummary.creditPaymentAccount, lang)} & recorded.`
                          : `${getAccountLabel(savedSummary.creditPaymentAccount, lang)} থেকে সম্পূর্ণ ${formatTaka(savedSummary.creditImmediatePaid || 0, { lang })} পরিশোধিত হয়েছে।`
                      : isEn
                        ? 'Store credit saved under Debts (counted in expenses when paid).'
                        : 'দোকানের বাকি দেনা-পাওনায় সংরক্ষিত হয়েছে (পরিশোধ করলে খরচে যোগ হবে)।'
                    : savedSummary.account === 'loan'
                      ? isEn
                        ? 'Borrowed expense saved under Debts & Loan Expenses.'
                        : 'ঋণে করা খরচ দেনা-পাওনায় সংরক্ষিত হয়েছে।'
                      : isEn
                        ? 'Your expense has been recorded.'
                        : 'আপনার খরচ সফলভাবে হিসাব হয়েছে।'}
              </p>
            </div>

            <div className="wallet-receipt-card p-4 text-left space-y-2.5 bg-[#F6F6F8] dark:bg-[#121018]">
              <div className="flex items-center justify-between gap-2">
                {(() => {
                  const sumDisp = getTwoLevelCategoryDisplay(
                    savedSummary.category,
                    savedSummary.subCategory,
                    lang,
                    customCategories,
                    customParentCategories,
                    categoryOverrides
                  );
                  return (
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CategoryIcon
                        categoryId={sumDisp.categoryId}
                        subCategoryId={sumDisp.subCategoryId}
                        customCategories={customCategories}
                        customParentCategories={customParentCategories}
                        categoryOverrides={categoryOverrides}
                        tile
                        tileSize="sm"
                      />
                      <div className="min-w-0">
                        <span className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate block">
                          {sumDisp.primaryLabel}
                        </span>
                        {!sumDisp.isGeneral && (
                          <span className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] truncate block">
                            {sumDisp.categoryLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
                <span className="text-xl font-extrabold text-[#E8590C] dark:text-[#FB923C] tabular-nums shrink-0">
                  -{formatTaka(savedSummary.amount, { lang })}
                </span>
              </div>

              <div className="wallet-receipt-divider" />

              {savedSummary.paymentSplit && savedSummary.paymentSplit.length > 0 ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#7A8190] dark:text-[#9CA3AF]">
                      {isEn ? 'Split Breakdown' : 'পরিশোধের বিবরণ'}
                    </span>
                    <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                      {savedSummary.date}
                    </span>
                  </div>
                  <div className="space-y-1 pt-1">
                    {savedSummary.paymentSplit.map((part, idx) => (
                      <div
                        key={`${part.source}-${idx}`}
                        className="flex items-center justify-between text-xs tabular-nums"
                      >
                        <span className="font-medium text-[#4B5563] dark:text-[#D1C7D0]">
                          {getSplitSourceLabel(part.source)}
                          {part.partyName ? ` (${part.partyName})` : ''}
                        </span>
                        <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                          {formatTaka(part.amount, { lang })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-[#7A8190] dark:text-[#9CA3AF]">
                      {savedSummary.account === 'credit'
                        ? isEn
                          ? 'Store'
                          : 'দোকান'
                        : isEn
                          ? 'Account'
                          : 'অ্যাকাউন্ট'}
                    </p>
                    <p className="font-bold text-[#1F2430] dark:text-[#F1EEF5] mt-0.5">
                      {savedSummary.account === 'credit'
                        ? savedSummary.partyName || (isEn ? 'Buy on Credit' : 'বাকিতে ক্রয়')
                        : savedSummary.partyName
                          ? `${getAccountLabel(savedSummary.account, lang)} (${savedSummary.partyName})`
                          : getAccountLabel(savedSummary.account, lang)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[#7A8190] dark:text-[#9CA3AF]">{isEn ? 'Date' : 'তারিখ'}</p>
                    <p className="font-bold text-[#1F2430] dark:text-[#F1EEF5] mt-0.5">
                      {savedSummary.date}
                    </p>
                  </div>
                </div>
              )}

              {savedSummary.account === 'credit' &&
                !savedSummary.paymentSplit &&
                savedSummary.creditPaymentAccount &&
                (savedSummary.creditImmediatePaid || 0) > 0 && (
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1.5 border-t border-[#ECECF1] dark:border-[#2A2536] tabular-nums">
                    <div>
                      <p className="text-[#7A8190] dark:text-[#9CA3AF]">
                        {isEn ? 'Paid Now' : 'নগদ পরিশোধ'}
                      </p>
                      <p className="font-bold text-[#1FA971] dark:text-[#34D399] mt-0.5">
                        {formatTaka(savedSummary.creditImmediatePaid || 0, { lang })} (
                        {getAccountLabel(savedSummary.creditPaymentAccount, lang)})
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#7A8190] dark:text-[#9CA3AF]">
                        {isEn ? 'Remaining Credit' : 'বাকি আছে'}
                      </p>
                      <p className="font-bold text-[#E8590C] dark:text-[#FB923C] mt-0.5">
                        {formatTaka(savedSummary.creditRemaining || 0, { lang })}
                      </p>
                    </div>
                  </div>
                )}

              {savedSummary.note && (
                <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF] pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                  {savedSummary.note}
                </p>
              )}
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={resetFormToEmpty}
                className="flex-1 wallet-btn-secondary text-sm"
              >
                {isEn ? 'Add More' : 'আরও যোগ করুন'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 wallet-btn-primary text-sm"
              >
                {isEn ? 'Done' : 'ঠিক আছে'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">{title}</h2>
              <button
                type="button"
                onClick={() => {
                  if (!isSubmittingRef.current) onClose();
                }}
                disabled={isSubmitting}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!initialEntry && (
              <SmartEntryPanel
                lang={lang}
                defaultAccount={defaultAccount}
                balances={balances}
                expenses={recentExpenses}
                customCategories={customCategories}
                customParentCategories={customParentCategories}
                categoryOverrides={categoryOverrides}
                hiddenCategoryIds={hiddenCategoryIds}
                categoryOrder={categoryOrder}
                recentCategoryIds={recentCategoryIds}
                lastSubByParent={lastSubByParent}
                onCreateCustomCategory={onCreateCustomCategory}
                onSaveOne={(entry) => onSave(entry)}
                onSaved={() => onClose()}
                onActiveChange={setSmartActive}
              />
            )}

            <form onSubmit={handleSubmit} className={`space-y-4 ${smartActive ? 'hidden' : ''}`}>
              <div className="rounded-[18px] bg-[#FDE7F1]/55 dark:bg-[#E2136E]/12 border border-[#E2136E]/25 p-4 text-center">
                <label
                  htmlFor="expense-amount"
                  className="block text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] mb-1"
                >
                  {isSplitPayment
                    ? isEn
                      ? 'Total Expense Amount (৳)'
                      : 'মোট খরচের পরিমাণ (৳)'
                    : account === 'loan'
                      ? isEn
                        ? 'Expense Amount (৳)'
                        : 'খরচ (৳)'
                      : account === 'credit'
                        ? isEn
                          ? 'Credit Purchase Amount (৳)'
                          : 'বাকিতে ক্রয়ের পরিমাণ (৳)'
                        : isEn
                          ? 'Amount (৳)'
                          : 'টাকার পরিমাণ (৳)'}
                </label>
                <div className="flex items-center justify-center gap-1.5">
                  <span className="text-3xl font-extrabold text-[#E2136E] dark:text-[#FF4D94]">
                    ৳
                  </span>
                  <input
                    id="expense-amount"
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    placeholder={formatDigits('0', lang)}
                    value={amountStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAmountStr(val);
                      if (!loanAmountEdited) {
                        setLoanAmountStr(val);
                      }
                      if (error) setError('');
                    }}
                    className="w-44 min-h-[54px] text-center bg-transparent text-4xl font-extrabold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none tabular-nums placeholder:text-[#7A8190]/40"
                  />
                </div>
              </div>

              <AccountSelector<ExpensePaymentSource>
                value={account}
                onChange={(acc) => {
                  if (isSplitPayment) {
                    handleToggleSplitPayment(false);
                  }
                  setAccount(acc);
                  if (acc === 'loan' && !loanAmountEdited) {
                    setLoanAmountStr(amountStr);
                  }
                  if (error) setError('');
                }}
                balances={balances}
                lang={lang}
                includeReserve={allowPayingFromReserve || initialEntry?.account === 'reserve'}
                includeLoan={canChooseLoanOrCredit}
                includeCredit={canChooseLoanOrCredit}
                includeSplit={canChooseLoanOrCredit}
                splitSelected={isSplitPayment}
                onSelectSplit={() => handleToggleSplitPayment(true)}
                label={isEn ? 'Payment Source' : 'কোন অ্যাকাউন্ট / মাধ্যমে খরচ'}
              />

              {isSplitPayment && (
                <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                      {isEn ? 'Payment Parts' : 'পরিশোধের অংশসমূহ'}
                    </span>
                    <span
                      className={`text-xs font-extrabold tabular-nums ${
                        roundedTotalAmount > 0 && Math.abs(splitRemaining) <= 0.001
                          ? 'text-[#1FA971] dark:text-[#34D399]'
                          : 'text-[#E8590C] dark:text-[#FB923C]'
                      }`}
                    >
                      {isEn ? 'Remaining: ' : 'বাকি: '}
                      {splitRemaining < 0 ? '-' : ''}
                      {formatTaka(Math.abs(splitRemaining), { lang })}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {splitParts.map((part) => {
                      const isOwnAccount = isCashOrReserveAccount(part.source);
                      const rawPartAmt = parseNumericInput(part.amountStr);
                      const partAmt = Number.isFinite(rawPartAmt) && rawPartAmt > 0 ? rawPartAmt : 0;
                      const effBal = isOwnAccount
                        ? getEffectiveAccountBalance(part.source as CashOrReserveAccountId)
                        : 0;
                      const exceedsBal = isOwnAccount && partAmt > 0 && partAmt > effBal;
                      const otherUsedSources = new Set(
                        splitParts.filter((other) => other.id !== part.id).map((other) => other.source)
                      );
                      const isLoanNewPerson =
                        part.source === 'loan' &&
                        (personFriends.length === 0 || !part.partyId || part.partyId === '__new__');

                      const partStoreQuery = (part.partyName || '').trim().toLowerCase();
                      const partStoreSuggestions = partStoreQuery
                        ? storeSuggestions
                            .filter((s) => s.name.toLowerCase().includes(partStoreQuery))
                            .slice(0, 6)
                        : storeSuggestions.slice(0, 6);

                      return (
                        <div
                          key={part.id}
                          className="p-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <select
                              aria-label={isEn ? 'Payment part source' : 'পরিশোধের উৎস'}
                              value={part.source}
                              onChange={(e) => {
                                const newSource = e.target.value as SplitPartSource;
                                setSplitParts((prev) =>
                                  prev.map((p) => {
                                    if (p.id !== part.id) return p;
                                    if (newSource === 'loan') {
                                      const defId = personFriends[0]?.id || '__new__';
                                      return {
                                        ...p,
                                        source: newSource,
                                        debtTxId: undefined,
                                        partyId: defId,
                                        partyName:
                                          defId !== '__new__'
                                            ? personFriends.find((f) => f.id === defId)?.name
                                            : '',
                                        dueDate: p.dueDate || '',
                                      };
                                    }
                                    if (newSource === 'credit') {
                                      return {
                                        ...p,
                                        source: newSource,
                                        debtTxId: undefined,
                                        partyId: undefined,
                                        partyName: '',
                                        dueDate: p.dueDate || '',
                                      };
                                    }
                                    return {
                                      ...p,
                                      source: newSource,
                                      debtTxId: undefined,
                                      partyId: undefined,
                                      partyName: undefined,
                                      dueDate: undefined,
                                    };
                                  })
                                );
                                if (error) setError('');
                              }}
                              className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                            >
                              <option value="cash" disabled={otherUsedSources.has('cash')}>
                                {getAccountLabel('cash', lang)} ({formatTaka(balances.cash, { lang })})
                              </option>
                              <option value="bkash" disabled={otherUsedSources.has('bkash')}>
                                {getAccountLabel('bkash', lang)} ({formatTaka(balances.bkash, { lang })})
                              </option>
                              <option value="bank" disabled={otherUsedSources.has('bank')}>
                                {getAccountLabel('bank', lang)} ({formatTaka(balances.bank, { lang })})
                              </option>
                              {(allowPayingFromReserve || part.source === 'reserve') && (
                                <option value="reserve" disabled={otherUsedSources.has('reserve')}>
                                  {getAccountLabel('reserve', lang)} ({formatTaka(balances.reserve, { lang })})
                                </option>
                              )}
                              <option value="loan" disabled={otherUsedSources.has('loan')}>
                                {isEn ? 'Loan' : 'ঋণ'}
                              </option>
                              <option value="credit" disabled={otherUsedSources.has('credit')}>
                                {isEn ? 'Store Credit' : 'দোকানের বাকি'}
                              </option>
                            </select>

                            <div className="relative w-28 sm:w-32 shrink-0">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                ৳
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={isEn ? 'Part amount' : 'অংশের পরিমাণ'}
                                placeholder={formatDigits('0', lang)}
                                value={part.amountStr}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSplitParts((prev) =>
                                    prev.map((p) => (p.id === part.id ? { ...p, amountStr: val } : p))
                                  );
                                  if (error) setError('');
                                }}
                                className="w-full min-h-[44px] pl-6 pr-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                              />
                            </div>

                            {splitParts.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSplitParts((prev) => prev.filter((p) => p.id !== part.id));
                                  if (error) setError('');
                                }}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E8590C] hover:bg-[#F6F6F8] dark:hover:bg-[#121018] shrink-0"
                                aria-label={isEn ? 'Remove part' : 'অংশ মুছুন'}
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {exceedsBal && (
                            <div
                              role="alert"
                              className="rounded-xl bg-amber-500/12 border border-amber-600/30 px-2.5 py-2 flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-200"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              <span>
                                {isEn
                                  ? `Warning: ${getAccountLabel(part.source as CashOrReserveAccountId, lang)} balance is ${formatTaka(effBal, { lang })}.`
                                  : `সতর্কতা: ${getAccountLabel(part.source as CashOrReserveAccountId, lang)} অ্যাকাউন্টে আছে ${formatTaka(effBal, { lang })}।`}
                              </span>
                            </div>
                          )}

                          {part.source === 'loan' && (
                            <div className="space-y-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                              <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-200">
                                {isEn ? 'Who did you borrow from? *' : 'কার কাছ থেকে নিলেন? *'}
                              </label>
                              {personFriends.length > 0 && (
                                <select
                                  value={part.partyId || '__new__'}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const picked = personFriends.find((f) => f.id === val);
                                    setSplitParts((prev) =>
                                      prev.map((p) =>
                                        p.id === part.id
                                          ? {
                                              ...p,
                                              partyId: val,
                                              partyName: val === '__new__' ? '' : picked?.name || '',
                                            }
                                          : p
                                      )
                                    );
                                    if (error) setError('');
                                  }}
                                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5]"
                                >
                                  {personFriends.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.name}
                                    </option>
                                  ))}
                                  <option value="__new__">
                                    {isEn ? '+ Add new person name' : '+ নতুন নাম লিখুন'}
                                  </option>
                                </select>
                              )}
                              {isLoanNewPerson && (
                                <input
                                  type="text"
                                  placeholder={
                                    isEn
                                      ? 'Enter person name (e.g. Rahim)'
                                      : 'ব্যক্তির নাম লিখুন (যেমন: রহিম)'
                                  }
                                  value={part.partyName || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSplitParts((prev) =>
                                      prev.map((p) =>
                                        p.id === part.id ? { ...p, partyName: val } : p
                                      )
                                    );
                                    if (error) setError('');
                                  }}
                                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                                />
                              )}
                              <div>
                                <label className="block text-[11px] font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                                  {isEn ? 'Due Date (optional)' : 'পরিশোধের তারিখ (ঐচ্ছিক)'}
                                </label>
                                <input
                                  type="date"
                                  value={part.dueDate || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSplitParts((prev) =>
                                      prev.map((p) =>
                                        p.id === part.id ? { ...p, dueDate: val } : p
                                      )
                                    );
                                  }}
                                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                                />
                              </div>
                            </div>
                          )}

                          {part.source === 'credit' && (
                            <div className="space-y-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#B45309] dark:text-[#FDBA74]">
                                <Store className="w-3.5 h-3.5" />
                                <span>{isEn ? 'Store Name *' : 'দোকানের নাম *'}</span>
                              </label>
                              <input
                                type="text"
                                placeholder={
                                  isEn
                                    ? 'e.g. Karim Store / Pharmacy'
                                    : 'যেমন: করিম স্টোর / ফার্মেসি'
                                }
                                value={part.partyName || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSplitParts((prev) =>
                                    prev.map((p) =>
                                      p.id === part.id
                                        ? { ...p, partyName: val, partyId: undefined }
                                        : p
                                    )
                                  );
                                  if (error) setError('');
                                }}
                                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                              />
                              {partStoreSuggestions.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {partStoreSuggestions.map((s) => (
                                    <button
                                      key={s.name}
                                      type="button"
                                      onClick={() => {
                                        setSplitParts((prev) =>
                                          prev.map((p) =>
                                            p.id === part.id
                                              ? { ...p, partyName: s.name, partyId: s.id }
                                              : p
                                          )
                                        );
                                        if (error) setError('');
                                      }}
                                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                        (part.partyName || '').trim().toLowerCase() ===
                                        s.name.toLowerCase()
                                          ? 'bg-[#E8590C] text-white border-[#E8590C]'
                                          : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536] hover:border-[#E8590C]/50'
                                      }`}
                                    >
                                      {s.name}
                                    </button>
                                  ))}
                                </div>
                              )}
                              <div>
                                <label className="block text-[11px] font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                                  {isEn ? 'Due Date (optional)' : 'পরিশোধের তারিখ (ঐচ্ছিক)'}
                                </label>
                                <input
                                  type="date"
                                  value={part.dueDate || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSplitParts((prev) =>
                                      prev.map((p) =>
                                        p.id === part.id ? { ...p, dueDate: val } : p
                                      )
                                    );
                                  }}
                                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {canAddMoreSplitSource && (
                    <button
                      type="button"
                      onClick={handleAddSplitRow}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center gap-1.5 hover:bg-[#FDE7F1]/40 dark:hover:bg-[#E2136E]/10"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isEn ? 'Add another source' : 'আরেকটি উৎস যোগ করুন'}</span>
                    </button>
                  )}
                </div>
              )}

              {!isSplitPayment && account === 'credit' && (
                <div className="rounded-xl bg-[#FDF1EA] dark:bg-[#E8590C]/15 border border-[#E8590C]/30 p-3.5 space-y-3">
                  <div>
                    <label
                      htmlFor="credit-store-name"
                      className="flex items-center gap-1.5 text-xs font-bold text-[#B45309] dark:text-[#FDBA74] mb-1.5"
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Store Name *' : 'দোকানের নাম *'}</span>
                    </label>
                    <input
                      id="credit-store-name"
                      type="text"
                      placeholder={isEn ? 'e.g. Karim Store / Pharmacy' : 'যেমন: করিম স্টোর / ফার্মেসি'}
                      value={storeName}
                      onChange={(e) => {
                        setStoreName(e.target.value);
                        if (error) setError('');
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                    />
                    {filteredStoreSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {filteredStoreSuggestions.map((s) => (
                          <button
                            key={s.name}
                            type="button"
                            onClick={() => {
                              setStoreName(s.name);
                              if (error) setError('');
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                              storeName.trim().toLowerCase() === s.name.toLowerCase()
                                ? 'bg-[#E8590C] text-white border-[#E8590C]'
                                : 'bg-white dark:bg-[#121018] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536] hover:border-[#E8590C]/50'
                            }`}
                          >
                            {s.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-1 border-t border-[#E8590C]/20">
                    <label className="block text-xs font-bold text-[#9A3412] dark:text-[#FDBA74]">
                      {isEn
                        ? 'Payment Source (Immediate / Partial Payment)'
                        : 'পেমেন্ট মাধ্যম (এখন কোনো টাকা পরিশোধ করলে)'}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCreditPaymentSource('none');
                          setCreditImmediatePaidStr('');
                          if (error) setError('');
                        }}
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-left transition-colors ${
                          creditPaymentSource === 'none'
                            ? 'bg-white dark:bg-[#1C1923] border-[#E8590C] ring-1 ring-[#E8590C] text-[#1F2430] dark:text-[#F1EEF5]'
                            : 'bg-white/70 dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-[#9CA3AF]'
                        }`}
                      >
                        <p className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                          {isEn ? 'No Immediate Payment' : 'এখন পেমেন্ট নেই'}
                        </p>
                        <p className="text-[10px] text-[#7A8190] dark:text-[#9CA3AF] truncate">
                          {isEn ? 'Full on credit' : 'পুরোটাই বাকি'}
                        </p>
                      </button>

                      {(allowPayingFromReserve ? CASH_AND_RESERVE_ACCOUNTS : CASH_ACCOUNTS).map((acc) => {
                        const selected = creditPaymentSource === acc;
                        return (
                          <button
                            key={acc}
                            type="button"
                            onClick={() => {
                              setCreditPaymentSource(acc);
                              if (error) setError('');
                            }}
                            className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-left transition-colors ${
                              selected
                                ? 'bg-white dark:bg-[#1C1923] border-[#E8590C] ring-1 ring-[#E8590C]'
                                : 'bg-white/70 dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536] hover:border-[#E8590C]/40'
                            }`}
                          >
                            <p className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                              {getAccountLabel(acc, lang)}
                            </p>
                            <p className="text-[10px] font-semibold text-[#7A8190] dark:text-[#9CA3AF] tabular-nums truncate">
                              {formatTaka(balances[acc], { lang })}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {creditPaymentSource !== 'none' && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="credit-immediate-paid"
                            className="text-xs font-semibold text-[#9A3412] dark:text-[#FDBA74]"
                          >
                            {isEn
                              ? `Paid now from ${getAccountLabel(creditPaymentSource, lang)} (৳)`
                              : `${getAccountLabel(creditPaymentSource, lang)} থেকে এখন দিচ্ছেন (৳)`}
                          </label>
                          {Number.isFinite(parsedAmount) && parsedAmount > 0 && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const half = roundMoney(parsedAmount / 2);
                                  setCreditImmediatePaidStr(String(half));
                                  if (error) setError('');
                                }}
                                className="px-2 py-1 rounded-md bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-[10px] font-bold text-[#1F2430] dark:text-[#F1EEF5]"
                              >
                                50%
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCreditImmediatePaidStr(String(roundMoney(parsedAmount)));
                                  if (error) setError('');
                                }}
                                className="px-2 py-1 rounded-md bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-[10px] font-bold text-[#E8590C]"
                              >
                                {isEn ? 'Full' : 'পুরো'}
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-bold text-slate-500 dark:text-slate-400">
                            ৳
                          </span>
                          <input
                            id="credit-immediate-paid"
                            type="text"
                            inputMode="decimal"
                            placeholder={formatDigits('0', lang)}
                            value={creditImmediatePaidStr}
                            onChange={(e) => {
                              setCreditImmediatePaidStr(e.target.value);
                              if (error) setError('');
                            }}
                            className="w-full min-h-[44px] pl-8 pr-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                          />
                        </div>

                        {Number.isFinite(parsedAmount) && parsedAmount > 0 && validCreditImmediate > 0 && (
                          <div className="rounded-xl bg-white/85 dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2 flex items-center justify-between text-[11px] tabular-nums">
                            <span className="text-[#1FA971] dark:text-[#34D399] font-bold">
                              {isEn ? 'Paid now:' : 'নগদ পরিশোধ:'}{' '}
                              {formatTaka(validCreditImmediate, { lang })}
                            </span>
                            <span className="text-[#E8590C] dark:text-[#FB923C] font-bold">
                              {isEn ? 'Remaining credit:' : 'বাকি থাকবে:'}{' '}
                              {formatTaka(creditRemainingPreview, { lang })}
                            </span>
                          </div>
                        )}

                        {creditExceedsBalance && (
                          <div className="rounded-xl bg-amber-500/12 border border-amber-600/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              {isEn
                                ? `Warning: ${getAccountLabel(creditPaymentSource, lang)} only has ${formatTaka(balances[creditPaymentSource], { lang })}.`
                                : `সতর্কতা: ${getAccountLabel(creditPaymentSource, lang)} অ্যাকাউন্টে আছে ${formatTaka(balances[creditPaymentSource], { lang })}।`}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="credit-due-date"
                      className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1"
                    >
                      {isEn ? 'Due Date (optional)' : 'পরিশোধের তারিখ (ঐচ্ছিক)'}
                    </label>
                    <input
                      id="credit-due-date"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                    />
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#9A3412] dark:text-[#FED7AA] tabular-nums">
                    {creditPaymentSource !== 'none' && validCreditImmediate > 0
                      ? creditRemainingPreview > 0
                        ? isEn
                          ? `${formatTaka(validCreditImmediate, { lang })} will be deducted from ${getAccountLabel(creditPaymentSource, lang)} & logged as an expense; ${formatTaka(creditRemainingPreview, { lang })} remains in Store Credit.`
                          : `${getAccountLabel(creditPaymentSource, lang)} থেকে ${formatTaka(validCreditImmediate, { lang })} কাটা ও খরচে যুক্ত হবে; বাকি ${formatTaka(creditRemainingPreview, { lang })} দোকানের বাকি হিসেবে থাকবে।`
                        : isEn
                          ? `Full ${formatTaka(validCreditImmediate, { lang })} paid from ${getAccountLabel(creditPaymentSource, lang)} & logged as expense (saved in store history).`
                          : `সম্পূর্ণ ${formatTaka(validCreditImmediate, { lang })} ${getAccountLabel(creditPaymentSource, lang)} থেকে পরিশোধিত হয়ে খরচে যুক্ত হবে।`
                      : isEn
                        ? 'Saved under Debts as “Buy on Credit”. Cash balance & daily expenses stay unchanged until you pay.'
                        : 'দেনা-পাওনায় “বাকিতে ক্রয়” হিসেবে সংরক্ষিত থাকবে। পরিশোধ না করা পর্যন্ত নগদ ব্যালেন্স বা দৈনিক খরচে যোগ হবে না।'}
                  </p>
                </div>
              )}

              {!isSplitPayment && account === 'loan' && (
                <div className="rounded-xl bg-amber-500/8 dark:bg-amber-950/25 border border-amber-500/30 p-3.5 space-y-3">
                  <div>
                    <label
                      htmlFor="loan-borrow-from"
                      className="block text-xs font-semibold text-amber-900 dark:text-amber-200 mb-1.5"
                    >
                      {isEn ? 'Who did you borrow from? *' : 'কার কাছ থেকে নিলেন? *'}
                    </label>

                    {personFriends.length > 0 && (
                      <select
                        id="loan-borrow-from"
                        value={loanFriendId}
                        onChange={(e) => {
                          setLoanFriendId(e.target.value);
                          if (error) setError('');
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                      >
                        {personFriends.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                        <option value="__new__">
                          {isEn ? '+ Add new person name' : '+ নতুন নাম লিখুন'}
                        </option>
                      </select>
                    )}

                    {isCreatingNewFriend && (
                      <input
                        type="text"
                        placeholder={isEn ? 'Enter person name (e.g. Rahim)' : 'ব্যক্তির নাম লিখুন (যেমন: রহিম)'}
                        value={loanFriendName}
                        onChange={(e) => {
                          setLoanFriendName(e.target.value);
                          if (error) setError('');
                        }}
                        className={`w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] ${
                          personFriends.length > 0 ? 'mt-2' : ''
                        }`}
                      />
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="loan-borrowed-amount"
                      className="block text-xs font-semibold text-amber-900 dark:text-amber-200 mb-1"
                    >
                      {isEn ? 'Loan Amount Borrowed (৳)' : 'ধার নিয়েছি (৳)'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-bold text-slate-500 dark:text-slate-400">
                        ৳
                      </span>
                      <input
                        id="loan-borrowed-amount"
                        type="text"
                        inputMode="decimal"
                        placeholder={amountStr || formatDigits('0', lang)}
                        value={loanAmountStr}
                        onChange={(e) => {
                          setLoanAmountEdited(true);
                          setLoanAmountStr(e.target.value);
                          if (error) setError('');
                        }}
                        className="w-full min-h-[44px] pl-8 pr-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                      {isEn
                        ? 'Defaults to expense amount. If you borrowed more, the extra cash goes to an account.'
                        : 'খরচের সমান বা তার বেশি হতে হবে। বেশি ধার নিলে বাড়তি টাকা অ্যাকাউন্টে যোগ হবে।'}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="loan-due-date"
                      className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1"
                    >
                      {isEn ? 'Due Date (optional)' : 'পরিশোধের তারিখ (ঐচ্ছিক)'}
                    </label>
                    <input
                      id="loan-due-date"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                    />
                  </div>

                  {extraCashAmount > 0 && (
                    <div className="pt-1 space-y-2 border-t border-amber-500/20">
                      <AccountSelector
                        value={extraCashAccount}
                        onChange={(acc) => {
                          if (acc !== 'loan') setExtraCashAccount(acc);
                        }}
                        balances={balances}
                        lang={lang}
                        includeLoan={false}
                        label={
                          isEn
                            ? `Which account did you put the extra ${formatTaka(extraCashAmount, { lang })} in?`
                            : `বাকি ${formatTaka(extraCashAmount, { lang })} কোন অ্যাকাউন্টে রাখলেন?`
                        }
                      />
                      <p className="text-[11px] font-semibold text-[#1FA971] dark:text-[#34D399]">
                        {isEn
                          ? `${formatTaka(extraCashAmount, { lang })} will be added to ${getAccountLabel(extraCashAccount, lang)} immediately (not counted as income).`
                          : `অতিরিক্ত ${formatTaka(extraCashAmount, { lang })} এখনই ${getAccountLabel(extraCashAccount, lang)} ব্যালেন্সে যোগ হবে (আয় নয়)।`}
                      </p>
                    </div>
                  )}

                  <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                    {isEn
                      ? 'Saved under “Loan Expenses” & Debts as “Borrowed for expense”. Only the expense portion counts toward daily expenses when settled.'
                      : 'এটি “ঋণে করা খরচ” ও দেনা-পাওনায় সংরক্ষিত থাকবে। সেটেল করার দিন শুধু খরচের অংশ দৈনিক খরচে যুক্ত হবে।'}
                  </p>
                </div>
              )}

              {exceedsAccountBalance && (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-500/12 border border-amber-600/30 px-3 py-2.5 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {isEn
                      ? `Warning: ${getAccountLabel(account as CashOrReserveAccountId, lang)} balance is ${formatTaka(effectiveBalance, { lang })} — this expense is higher than the account balance.`
                      : `সতর্কতা: ${getAccountLabel(account as CashOrReserveAccountId, lang)} অ্যাকাউন্টে আছে ${formatTaka(effectiveBalance, { lang })} — এই খরচ অ্যাকাউন্ট ব্যালেন্সের চেয়ে বেশি।`}
                  </span>
                </div>
              )}

              <CategoryPicker
                value={category}
                subCategoryValue={subCategory}
                onChange={(c) => setCategory(c)}
                onChangePair={(c, s) => {
                  setCategory(c);
                  setSubCategory(s);
                }}
                customCategories={customCategories}
                customParentCategories={customParentCategories}
                categoryOverrides={categoryOverrides}
                hiddenCategoryIds={hiddenCategoryIds}
                categoryOrder={categoryOrder}
                recentCategoryIds={recentCategoryIds}
                lastSubByParent={lastSubByParent}
                onCreateCustomCategory={onCreateCustomCategory}
                lang={lang}
                disabled={isLockedSpecialCategory}
                label={isEn ? 'Select Category & Sub-category' : 'ক্যাটাগরি ও সাব-ক্যাটাগরি নির্বাচন করুন'}
              />

              {quickMode && !initialEntry && !isSpecialCreditOrLoan && !isSplitPayment && (
                <button
                  type="button"
                  onClick={() => setShowDetails((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:underline"
                >
                  {showDetails ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      <span>{isEn ? 'Hide date & note' : 'তারিখ ও নোট লুকান'}</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" />
                      <span>{isEn ? 'Add date & note (optional)' : 'তারিখ ও নোট যোগ করুন (ঐচ্ছিক)'}</span>
                    </>
                  )}
                </button>
              )}

              {shouldShowDetails && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label
                      htmlFor="expense-date"
                      className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1"
                    >
                      {isEn ? 'Date' : 'তারিখ'}
                    </label>
                    <input
                      id="expense-date"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="expense-note"
                      className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1"
                    >
                      {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
                    </label>
                    <input
                      id="expense-note"
                      type="text"
                      placeholder={
                        !isSplitPayment && account === 'credit'
                          ? isEn
                            ? 'e.g. Rice, oil, biscuits'
                            : 'যেমন: চাল, তেল, বিস্কুট'
                          : isEn
                            ? 'e.g. Lunch'
                            : 'যেমন: দুপুরের খাবার'
                      }
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                    />
                  </div>
                </div>
              )}

              {!initialEntry && !isSpecialCreditOrLoan && !isSplitPayment && (
                <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={saveAsTemplate}
                    onChange={(e) => setSaveAsTemplate(e.target.checked)}
                    className="w-4 h-4 accent-[#E2136E] rounded"
                  />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isEn
                      ? 'Save as quick one-tap button on Home'
                      : 'হোমে দ্রুত বাটন (টেমপ্লেট) হিসেবে সেভ করুন'}
                  </span>
                </label>
              )}

              {error && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                  {error}
                </p>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!isSubmittingRef.current) onClose();
                  }}
                  disabled={isSubmitting}
                  className="flex-1 wallet-btn-secondary text-sm disabled:opacity-50"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || (isSplitPayment && !isSplitValid)}
                  className={`flex-[2] min-h-[52px] rounded-[14px] text-sm font-bold text-white transition-all shadow-md disabled:opacity-45 disabled:pointer-events-none ${
                    !isSplitPayment && account === 'loan'
                      ? 'bg-[#7C5CFC] hover:bg-[#6846EB]'
                      : !isSplitPayment && account === 'credit'
                        ? 'bg-[#E8590C] hover:bg-[#D94E06]'
                        : 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105'
                  }`}
                >
                  {isSubmitting
                    ? isEn
                      ? 'Saving...'
                      : 'সংরক্ষণ হচ্ছে...'
                    : isSplitPayment
                      ? initialEntry
                        ? isEn
                          ? 'Update Split Expense'
                          : 'খরচ আপডেট করুন'
                        : isEn
                          ? 'Save Split Expense'
                          : 'খরচ সংরক্ষণ করুন'
                      : account === 'credit'
                        ? isEn
                          ? 'Save Buy on Credit'
                          : 'বাকিতে ক্রয় সংরক্ষণ করুন'
                        : account === 'loan'
                          ? isEn
                            ? 'Save in Debts'
                            : 'ধার হিসেবে সংরক্ষণ করুন'
                          : initialEntry
                            ? isEn
                              ? 'Update'
                              : 'আপডেট করুন'
                            : isEn
                              ? 'Save Expense'
                              : 'খরচ সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};