import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Split,
  Store,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  BazarDebtResolution,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  DebtPaymentSplitPart,
  DebtSettlement,
  DebtTransaction,
  DebtTransactionType,
  ExpenseCategory,
  Friend,
  HisabData,
} from '../types';
import {
  computeAccountBalances,
  formatBengaliDate,
  formatDigits,
  formatShortBengaliDate,
  formatTaka,
  getAccountLabel,
  getBazarExtraDebtSummary,
  getDebtTxExpensePortion,
  getDebtTxExtraCash,
  getDebtTxRemaining,
  getDebtTxSettledAmount,
  getTodayISO,
  parseNumericInput,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
} from '../utils/categories';
import { formatDebtSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import {
  getCreditDiscount,
  getCreditKind,
  getDueDateUrgency,
  groupPlainDebtTxsForDisplay,
  roundMoney,
  SettlementReceiptSummary,
  summarizePartsByAccount,
} from '../utils/creditRecords';
import {
  computeDebtDirectionTotals,
  computePartySummaries,
} from '../utils/debtTotals';
import {
  isInDialogCloseCooldown,
  useDialogBackAndCooldown,
} from '../utils/dialogBackStack';
import { AccountSelector } from './AccountSelector';
import { CategoryPicker } from './CategoryPicker';
import {
  computeDebtSplitValidation,
  createDebtSplitRowId,
  createInitialDebtSplitParts,
  DebtSplitPartDraft,
  DebtSplitPaymentInput,
  draftsFromDebtSplitParts,
  SplitPaymentToggle,
} from './DebtSplitPaymentInput';
import {
  ConfirmSettledLoanActionModal,
  EditLoanExpenseModal,
  LoanExpenseDetailModal,
  PendingSettledLoanConfirm,
  SettleLoanExpenseModal,
} from './LoanExpenseModals';
import { SmartSettleModal } from './SmartSettleModal';
import { SmartTextBox } from './SmartTextBox';
import { DebtSmartParseResult, smartParseDebt } from '../utils/smartEntry';

type DebtsDialogState =
  | { kind: 'none' }
  | { kind: 'detail_loan'; txId: string }
  | { kind: 'settle'; txId: string }
  | { kind: 'smart'; partyId: string }
  | { kind: 'edit_loan'; txId: string }
  | { kind: 'confirm_settled'; confirm: PendingSettledLoanConfirm }
  | {
      kind: 'batch_undo';
      batch: { batchId: string; totalAmount: number; recordCount: number; date: string };
    }
  | { kind: 'add_friend' }
  | { kind: 'tx' }
  | { kind: 'split' }
  | { kind: 'receive_bazar'; txId: string }
  | { kind: 'writeoff_bazar'; txId: string }
  | { kind: 'delete_friend'; friendId: string };

interface DebtsViewProps {
  data: HisabData;
  onAddFriend: (name: string) => Friend;
  onDeleteFriend: (friendId: string) => void;
  onSaveDebtTransaction: (
    tx: Omit<DebtTransaction, 'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'>,
    editId?: string,
    options?: { paymentParts?: DebtPaymentSplitPart[]; editSplitGroupId?: string }
  ) => void;
  onDeleteDebtTransaction: (txId: string) => void;
  onSettleLoanDebt: (
    debtTxId: string,
    params: {
      amount: number;
      discountAmount?: number;
      discountNote?: string;
      account: CashOrReserveAccountId;
      date: string;
      paymentParts?: DebtPaymentSplitPart[];
    }
  ) => SettlementReceiptSummary | null | void;
  onSmartSettleBatch: (params: {
    allocations: { debtTxId: string; amount: number; discountAmount?: number; discountNote?: string }[];
    account: CashOrReserveAccountId;
    date: string;
    paymentParts?: DebtPaymentSplitPart[];
    discountNote?: string;
  }) => SettlementReceiptSummary | null;
  onUndoDebtSettlement: (debtTxId: string, settlementId: string) => void;
  onUndoSettlementBatch: (batchId: string) => void;
  onUpdateSingleSettlement: (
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
  onReceiveBazarExtraDebt: (
    debtTxId: string,
    params: {
      amount: number;
      account: CashOrReserveAccountId;
      date: string;
      note?: string;
      paymentParts?: DebtPaymentSplitPart[];
    }
  ) => boolean | void;
  onWriteOffBazarExtraDebt: (
    debtTxId: string,
    params: { amount: number; date: string; note?: string }
  ) => boolean | void;
  onUndoBazarDebtResolution: (debtTxId: string, resolutionId: string) => void;
  onSplitExpense: (params: {
    totalAmount: number;
    totalPeople: number;
    friendIds: string[];
    account: CashOrReserveAccountId;
    date: string;
    note: string;
    alsoAddMyExpense: boolean;
    category: ExpenseCategory;
    subCategory?: string;
  }) => void;
  onCreateCustomCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  initialNavigation?: {
    friendId: string;
    openSmartSettle?: boolean;
    nonce: number;
  } | null;
  onConsumeInitialNavigation?: () => void;
  onNotify: (msg: string) => void;
}

export const DebtsView: React.FC<DebtsViewProps> = ({
  data,
  onAddFriend,
  onDeleteFriend,
  onSaveDebtTransaction,
  onDeleteDebtTransaction,
  onSettleLoanDebt,
  onSmartSettleBatch,
  onUndoDebtSettlement,
  onUndoSettlementBatch,
  onUpdateSingleSettlement,
  onReceiveBazarExtraDebt,
  onWriteOffBazarExtraDebt,
  onUndoBazarDebtResolution,
  onSplitExpense,
  onCreateCustomCategory,
  initialNavigation,
  onConsumeInitialNavigation,
  onNotify,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const allowPayingFromReserve = Boolean(data.settings.allowPayingFromReserve);
  const today = getTodayISO();
  const balances = useMemo(() => computeAccountBalances(data), [data]);

  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [settledExpanded, setSettledExpanded] = useState(false);
  const [activeDialog, setActiveDialog] = useState<DebtsDialogState>({ kind: 'none' });
  const lastHandledNavNonceRef = useRef<number | null>(null);

  // Android Back deselects the open friend/party panel before anything else
  useDialogBackAndCooldown(selectedFriendId !== null, () => setSelectedFriendId(null));

  const [friendName, setFriendName] = useState('');
  const [friendError, setFriendError] = useState('');

  // Regular transaction modal form state
  const [editingTx, setEditingTx] = useState<DebtTransaction | null>(null);
  const [editingSplitGroup, setEditingSplitGroup] = useState<{
    splitGroupId: string;
    txs: DebtTransaction[];
  } | null>(null);
  const [txFriendId, setTxFriendId] = useState('');
  const [txType, setTxType] = useState<DebtTransactionType>('gave');
  const [txAmount, setTxAmount] = useState('');
  const [txDiscount, setTxDiscount] = useState('');
  const [txDiscountNote, setTxDiscountNote] = useState('');
  const [txAccount, setTxAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount
  );
  const [txDate, setTxDate] = useState(today);
  const [txNote, setTxNote] = useState('');
  const [txError, setTxError] = useState('');
  const [txSplitEnabled, setTxSplitEnabled] = useState(false);
  const [txSplitParts, setTxSplitParts] = useState<DebtSplitPartDraft[]>(() =>
    createInitialDebtSplitParts(data.settings.lastUsedAccount || 'cash')
  );
  const [txSmartSnapshot, setTxSmartSnapshot] = useState<{
    txFriendId: string;
    txType: DebtTransactionType;
    txAmount: string;
    txAccount: CashOrReserveAccountId;
    txDate: string;
    txNote: string;
  } | null>(null);
  const [txSmartHint, setTxSmartHint] = useState<string>('');
  const [txSmartUnmatchedName, setTxSmartUnmatchedName] = useState<string>('');

  const [expandedSettledPartyIds, setExpandedSettledPartyIds] = useState<Record<string, boolean>>({});
  const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});
  const [expandedPlainSplitIds, setExpandedPlainSplitIds] = useState<Record<string, boolean>>({});
  const [expandedLoanSettlementBatchIds, setExpandedLoanSettlementBatchIds] = useState<
    Record<string, boolean>
  >({});
  const [expandedBazarSplitIds, setExpandedBazarSplitIds] = useState<Record<string, boolean>>({});

  // Split modal form state
  const [splitTotal, setSplitTotal] = useState('');
  const [splitPeopleStr, setSplitPeopleStr] = useState('2');
  const [splitFriendIds, setSplitFriendIds] = useState<string[]>([]);
  const [splitNewFriendName, setSplitNewFriendName] = useState('');
  const [splitAccount, setSplitAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount
  );
  const [splitDate, setSplitDate] = useState(today);
  const [splitNote, setSplitNote] = useState('');
  const [splitLogMyShare, setSplitLogMyShare] = useState(true);
  const [splitCategory, setSplitCategory] = useState<ExpenseCategory>('food');
  const [splitSubCategory, setSplitSubCategory] = useState<string>('general');
  const [splitError, setSplitError] = useState('');

  const [copiedFriendId, setCopiedFriendId] = useState<string | null>(null);

  // Bazar Extra receivable resolution modals ("পেলাম" & "ছেড়ে দিলাম")
  const [receiveAmtStr, setReceiveAmtStr] = useState('');
  const [receiveAcc, setReceiveAcc] = useState<CashOrReserveAccountId>(data.settings.lastUsedAccount || 'cash');
  const [receiveDate, setReceiveDate] = useState(today);
  const [receiveErr, setReceiveErr] = useState('');
  const [receiveSplitEnabled, setReceiveSplitEnabled] = useState(false);
  const [receiveSplitParts, setReceiveSplitParts] = useState<DebtSplitPartDraft[]>(() =>
    createInitialDebtSplitParts(data.settings.lastUsedAccount || 'cash')
  );

  const [writeOffAmtStr, setWriteOffAmtStr] = useState('');
  const [writeOffDate, setWriteOffDate] = useState(today);
  const [writeOffErr, setWriteOffErr] = useState('');

  const [isModalSubmitting, setIsModalSubmitting] = useState(false);
  const isModalSubmittingRef = useRef(false);

  const closeDialog = () => {
    isModalSubmittingRef.current = false;
    setIsModalSubmitting(false);
    setActiveDialog({ kind: 'none' });
    setEditingTx(null);
    setEditingSplitGroup(null);
    setTxSplitEnabled(false);
    setTxSplitParts(createInitialDebtSplitParts(data.settings.lastUsedAccount || 'cash'));
    setFriendError('');
    setTxDiscount('');
    setTxDiscountNote('');
    setTxError('');
    setSplitError('');
    setReceiveAmtStr('');
    setReceiveErr('');
    setReceiveSplitEnabled(false);
    setReceiveSplitParts(createInitialDebtSplitParts(data.settings.lastUsedAccount || 'cash'));
    setWriteOffAmtStr('');
    setWriteOffErr('');
    setTxSmartSnapshot(null);
    setTxSmartHint('');
    setTxSmartUnmatchedName('');
  };

  const hasLocalInlineDialog =
    activeDialog.kind === 'batch_undo' ||
    activeDialog.kind === 'add_friend' ||
    activeDialog.kind === 'tx' ||
    activeDialog.kind === 'split' ||
    activeDialog.kind === 'receive_bazar' ||
    activeDialog.kind === 'writeoff_bazar' ||
    activeDialog.kind === 'delete_friend';

  useDialogBackAndCooldown(
    hasLocalInlineDialog,
    () => {
      if (!isModalSubmittingRef.current) closeDialog();
    },
    !isModalSubmitting
  );

  const friendMap = useMemo(
    () => new Map<string, Friend>(data.friends.map((f) => [f.id, f])),
    [data.friends]
  );

  const friendSummaries = useMemo(
    () => computePartySummaries(data, today),
    [data, today]
  );

  useEffect(() => {
    if (!initialNavigation) return;
    if (lastHandledNavNonceRef.current === initialNavigation.nonce) return;
    lastHandledNavNonceRef.current = initialNavigation.nonce;
    const matched = friendSummaries.find(
      (s) => s.friend.id === initialNavigation.friendId
    );
    if (matched) {
      setSelectedFriendId(matched.friend.id);
      if (initialNavigation.openSmartSettle && matched.openCreditTxs.length >= 2) {
        setActiveDialog({ kind: 'smart', partyId: matched.friend.id });
      }
    }
    onConsumeInitialNavigation?.();
  }, [initialNavigation, friendSummaries, onConsumeInitialNavigation]);

  const unsettledLoanDebtsAll = useMemo(() => {
    const fMap = new Map(data.friends.map((f) => [f.id, f.name]));
    return data.debtTransactions
      .filter((tx) => tx.isLoanExpense && getDebtTxRemaining(tx) > 0)
      .map((tx) => ({
        tx,
        friendName: fMap.get(tx.friendId) || (isEn ? 'Friend' : 'বন্ধু'),
        remaining: getDebtTxRemaining(tx),
      }))
      .sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.createdAt - a.tx.createdAt);
  }, [data.debtTransactions, data.friends, isEn]);

  const unsettledBazarDebtsAll = useMemo(() => {
    const fMap = new Map(data.friends.map((f) => [f.id, f.name]));
    return data.debtTransactions
      .filter((tx) => tx.isBazarExtra && getBazarExtraDebtSummary(tx).remaining > 0)
      .map((tx) => ({
        tx,
        friendName: fMap.get(tx.friendId) || (isEn ? 'Home' : 'বাড়ি'),
        summary: getBazarExtraDebtSummary(tx),
      }))
      .sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.createdAt - a.tx.createdAt);
  }, [data.debtTransactions, data.friends, isEn]);

  const totals = useMemo(
    () => computeDebtDirectionTotals(friendSummaries),
    [friendSummaries]
  );

  const activeSummary = useMemo(
    () => friendSummaries.find((s) => s.friend.id === selectedFriendId) || null,
    [friendSummaries, selectedFriendId]
  );

  const { pendingSummaries, settledSummaries } = useMemo(() => {
    const pending: typeof friendSummaries = [];
    const settled: typeof friendSummaries = [];
    for (const s of friendSummaries) {
      const isPending =
        s.net !== 0 || s.openCreditTxs.length > 0 || s.unsettledLoanTotal > 0;
      if (isPending) pending.push(s);
      else settled.push(s);
    }

    pending.sort((a, b) => {
      const amtA = Math.max(Math.abs(a.net), a.unsettledLoanTotal);
      const amtB = Math.max(Math.abs(b.net), b.unsettledLoanTotal);
      if (amtB !== amtA) return amtB - amtA;
      if (b.pendingDays !== a.pendingDays) return b.pendingDays - a.pendingDays;
      return a.friend.name.localeCompare(b.friend.name, isEn ? 'en' : 'bn');
    });

    settled.sort((a, b) =>
      a.friend.name.localeCompare(b.friend.name, isEn ? 'en' : 'bn')
    );

    return { pendingSummaries: pending, settledSummaries: settled };
  }, [friendSummaries, isEn]);

  const isSettledSelected = useMemo(
    () =>
      Boolean(
        selectedFriendId &&
          settledSummaries.some((s) => s.friend.id === selectedFriendId)
      ),
    [selectedFriendId, settledSummaries]
  );

  useEffect(() => {
    if (isSettledSelected) {
      setSettledExpanded(true);
    }
  }, [isSettledSelected]);

  const showSettledList = settledExpanded || isSettledSelected;

  const handleCreateFriend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) {
      setFriendError(isEn ? "Enter friend's name" : 'বন্ধুর নাম লিখুন');
      return;
    }
    const created = onAddFriend(friendName.trim());
    setFriendName('');
    closeDialog();
    setSelectedFriendId(created.id);
  };

  const detailLoanTx = useMemo(
    () =>
      activeDialog.kind === 'detail_loan'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );
  const settlingTx = useMemo(
    () =>
      activeDialog.kind === 'settle'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );
  const editingLoanTx = useMemo(
    () =>
      activeDialog.kind === 'edit_loan'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );
  const pendingConfirm =
    activeDialog.kind === 'confirm_settled' ? activeDialog.confirm : null;
  const pendingBatchUndo =
    activeDialog.kind === 'batch_undo' ? activeDialog.batch : null;
  const showAddFriend = activeDialog.kind === 'add_friend';
  const showTxModal = activeDialog.kind === 'tx';
  const showSplitModal = activeDialog.kind === 'split';

  const openTxModal = (friendId: string, presetType: DebtTransactionType, presetAmount?: number) => {
    const defAcc = data.settings.lastUsedAccount || 'cash';
    setEditingTx(null);
    setEditingSplitGroup(null);
    setTxFriendId(friendId);
    setTxType(presetType);
    setTxAmount(presetAmount ? String(presetAmount) : '');
    setTxDiscount('');
    setTxDiscountNote('');
    setTxAccount(defAcc);
    setTxDate(today);
    setTxNote('');
    setTxError('');
    setTxSplitEnabled(false);
    setTxSplitParts(createInitialDebtSplitParts(defAcc));
    setTxSmartSnapshot(null);
    setTxSmartHint('');
    setTxSmartUnmatchedName('');
    setActiveDialog({ kind: 'tx' });
  };

  const openEditTxModal = (tx: DebtTransaction) => {
    if (tx.isLoanExpense) {
      setActiveDialog({ kind: 'edit_loan', txId: tx.id });
      return;
    }
    if (tx.splitGroupId) {
      const siblings = data.debtTransactions.filter((t) => t.splitGroupId === tx.splitGroupId);
      if (siblings.length >= 2) {
        openEditSplitGroup(siblings);
        return;
      }
    }
    const defAcc = tx.account || data.settings.lastUsedAccount || 'cash';
    setEditingTx(tx);
    setEditingSplitGroup(null);
    setTxFriendId(tx.friendId);
    setTxType(tx.type);
    setTxAmount(String(tx.amount));
    setTxDiscount(tx.type === 'repayment_paid' && tx.discountAmount ? String(tx.discountAmount) : '');
    setTxDiscountNote(tx.type === 'repayment_paid' && tx.discountNote ? tx.discountNote : '');
    setTxAccount(defAcc);
    setTxDate(tx.date);
    setTxNote(tx.note || '');
    setTxError('');
    setTxSplitEnabled(false);
    setTxSplitParts(createInitialDebtSplitParts(defAcc));
    setActiveDialog({ kind: 'tx' });
  };

  const openEditSplitGroup = (groupTxs: DebtTransaction[]) => {
    if (groupTxs.length === 0) return;
    const ordered = [...groupTxs].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const first = ordered[0];
    const totalAmt = roundMoney(ordered.reduce((s, m) => s + (Number(m.amount) || 0), 0));
    const totalDisc = roundMoney(
      ordered.reduce((s, m) => s + (Number(m.discountAmount) || 0), 0)
    );
    const firstDiscNote = ordered.find((m) => m.discountNote?.trim())?.discountNote?.trim() || '';
    const summarizedParts = summarizePartsByAccount(
      ordered.map((m) => ({ account: m.account || 'cash', amount: m.amount }))
    );
    setEditingTx(first);
    setEditingSplitGroup({
      splitGroupId: first.splitGroupId || '',
      txs: ordered,
    });
    setTxFriendId(first.friendId);
    setTxType(first.type);
    setTxAmount(String(totalAmt));
    setTxDiscount(first.type === 'repayment_paid' && totalDisc > 0 ? String(totalDisc) : '');
    setTxDiscountNote(first.type === 'repayment_paid' ? firstDiscNote : '');
    setTxAccount(first.account || data.settings.lastUsedAccount || 'cash');
    setTxDate(first.date);
    setTxNote(first.note || '');
    setTxError('');
    setTxSplitEnabled(true);
    setTxSplitParts(draftsFromDebtSplitParts(summarizedParts));
    setActiveDialog({ kind: 'tx' });
  };

  const smartSettleSummary = useMemo(
    () =>
      activeDialog.kind === 'smart'
        ? friendSummaries.find((s) => s.friend.id === activeDialog.partyId) || null
        : null,
    [friendSummaries, activeDialog]
  );

  const handleOpenPartySettle = (summary: (typeof friendSummaries)[number]) => {
    if (summary.openCreditTxs.length >= 2) {
      setActiveDialog({ kind: 'smart', partyId: summary.friend.id });
    } else if (summary.openCreditTxs.length === 1) {
      setActiveDialog({ kind: 'settle', txId: summary.openCreditTxs[0].id });
    }
  };

  const openSettleModal = (tx: DebtTransaction) => {
    const rem = getDebtTxRemaining(tx);
    if (rem <= 0) return;
    setActiveDialog({ kind: 'settle', txId: tx.id });
  };

  const handleRequestDeleteTx = (tx: DebtTransaction) => {
    if (tx.isLoanExpense && (tx.settlements?.length || 0) > 0) {
      setActiveDialog({ kind: 'confirm_settled', confirm: { kind: 'delete', tx } });
    } else {
      closeDialog();
      onDeleteDebtTransaction(tx.id);
    }
  };

  const parsedTxAmount = parseNumericInput(txAmount);
  const parsedTxDiscount = parseNumericInput(txDiscount);
  const txCashAmt =
    txAmount.trim() === ''
      ? 0
      : Number.isFinite(parsedTxAmount) && parsedTxAmount >= 0
        ? roundMoney(parsedTxAmount)
        : 0;
  const txDiscAmt =
    txType === 'repayment_paid'
      ? txDiscount.trim() === ''
        ? 0
        : Number.isFinite(parsedTxDiscount) && parsedTxDiscount >= 0
          ? roundMoney(parsedTxDiscount)
          : 0
      : 0;
  const txClearedTotal = roundMoney(txCashAmt + txDiscAmt);
  const selectedTxFriendSummary = useMemo(
    () => friendSummaries.find((s) => s.friend.id === txFriendId) || null,
    [friendSummaries, txFriendId]
  );
  const txFriendOwedDue = useMemo(() => {
    if (!selectedTxFriendSummary) return 0;
    let baseNet = selectedTxFriendSummary.net;
    const prevTxs = editingSplitGroup ? editingSplitGroup.txs : editingTx ? [editingTx] : [];
    for (const old of prevTxs) {
      if (old.friendId !== txFriendId || old.isLoanExpense || old.isBazarExtra) continue;
      if (old.type === 'gave') baseNet = roundMoney(baseNet - old.amount);
      else if (old.type === 'repayment_paid')
        baseNet = roundMoney(baseNet - old.amount - (old.discountAmount || 0));
      else baseNet = roundMoney(baseNet + old.amount);
    }
    return baseNet < 0 ? roundMoney(Math.abs(baseNet)) : 0;
  }, [selectedTxFriendSummary, editingSplitGroup, editingTx, txFriendId]);

  const canSplitTx =
    (txType === 'repayment_paid' && txCashAmt > 0) ||
    txType === 'repayment_received' ||
    (Boolean(editingSplitGroup) && (txType !== 'repayment_paid' || txCashAmt > 0));
  const isTxSplitActive = canSplitTx && txSplitEnabled;
  const txSplitValidation = computeDebtSplitValidation(
    txSplitParts,
    txType === 'repayment_paid' ? txCashAmt : parsedTxAmount
  );

  const txExtraAvailableByAccount = useMemo<Partial<Record<CashOrReserveAccountId, number>>>(() => {
    const map: Partial<Record<CashOrReserveAccountId, number>> = {};
    const sourceTxs = editingSplitGroup ? editingSplitGroup.txs : editingTx ? [editingTx] : [];
    for (const old of sourceTxs) {
      if (old.type === 'gave' || old.type === 'repayment_paid') {
        const acc = old.account || 'cash';
        map[acc] = roundMoney((map[acc] || 0) + old.amount);
      }
    }
    return map;
  }, [editingSplitGroup, editingTx]);

  const availableTxBalance = roundMoney(
    balances[txAccount] + (txExtraAvailableByAccount[txAccount] || 0)
  );
  const txDeductionExceeds =
    !isTxSplitActive &&
    (txType === 'gave' || (txType === 'repayment_paid' && txCashAmt > 0)) &&
    txCashAmt > 0 &&
    txCashAmt > availableTxBalance;

  const handleToggleTxSplit = (next: boolean) => {
    setTxSplitEnabled(next);
    setTxError('');
    if (next) {
      const effectiveAmt = txType === 'repayment_paid' ? txCashAmt : parsedTxAmount;
      const amtStr =
        Number.isFinite(effectiveAmt) && effectiveAmt > 0
          ? String(roundMoney(effectiveAmt))
          : '';
      setTxSplitParts([
        {
          id: createDebtSplitRowId(),
          account: txAccount || 'cash',
          amountStr: amtStr,
        },
      ]);
    }
  };

  const handleSaveTx = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txFriendId) {
      setTxError(isEn ? 'Select a friend' : 'বন্ধু নির্বাচন করুন');
      return;
    }
    if (txType === 'repayment_paid') {
      if (txAmount.trim() !== '' && (!Number.isFinite(parsedTxAmount) || parsedTxAmount < 0)) {
        setTxError(
          isEn
            ? 'Enter a valid paid amount (0 or more)'
            : 'সঠিক পরিশোধের পরিমাণ লিখুন (০ বা বেশি)'
        );
        return;
      }
      if (txDiscount.trim() !== '' && (!Number.isFinite(parsedTxDiscount) || parsedTxDiscount < 0)) {
        setTxError(
          isEn
            ? 'Discount cannot be negative'
            : 'ছাড়ের পরিমাণ ঋণাত্মক হতে পারবে না'
        );
        return;
      }
      if (txCashAmt <= 0 && txDiscAmt <= 0) {
        setTxError(
          isEn
            ? 'Enter a paid amount or discount'
            : 'পরিশোধের পরিমাণ অথবা ছাড় লিখুন'
        );
        return;
      }
      if (txFriendOwedDue > 0 && txClearedTotal > txFriendOwedDue + 0.001) {
        setTxError(
          isEn
            ? `Paid + Discount (${formatTaka(txClearedTotal, { lang })}) cannot exceed due ${formatTaka(txFriendOwedDue, { lang })}`
            : `পরিশোধ + ছাড় (${formatTaka(txClearedTotal, { lang })}) মোট দেনা ${formatTaka(txFriendOwedDue, { lang })}-এর বেশি হতে পারবে না`
        );
        return;
      }
    } else if (!Number.isFinite(parsedTxAmount) || parsedTxAmount <= 0) {
      setTxError(isEn ? 'Enter a valid positive amount' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন');
      return;
    }
    if (!txDate) {
      setTxError(isEn ? 'Select a date' : 'তারিখ নির্বাচন করুন');
      return;
    }
    if (isTxSplitActive && (!txSplitValidation.isExactMatch || txSplitValidation.parsedParts.length === 0)) {
      setTxError(
        isEn
          ? 'Split payment amounts must equal the total amount'
          : 'ভাগ করা অংশগুলোর যোগফল মোট টাকার সমান হতে হবে'
      );
      return;
    }

    const cleanDiscNote =
      txType === 'repayment_paid' && txDiscAmt > 0 && txDiscountNote.trim()
        ? txDiscountNote.trim()
        : undefined;
    const payload: Omit<DebtTransaction, 'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'> = {
      friendId: txFriendId,
      type: txType,
      amount: txType === 'repayment_paid' ? txCashAmt : Math.round(parsedTxAmount * 100) / 100,
      account: isTxSplitActive ? txSplitValidation.parsedParts[0].account : txAccount,
      date: txDate,
      note: txNote.trim(),
      ...(txType === 'repayment_paid' && txDiscAmt > 0
        ? {
            discountAmount: txDiscAmt,
            ...(cleanDiscNote ? { discountNote: cleanDiscNote } : {}),
          }
        : {}),
    };

    onSaveDebtTransaction(
      payload,
      editingTx?.id,
      isTxSplitActive || editingSplitGroup
        ? {
            paymentParts: isTxSplitActive ? txSplitValidation.parsedParts : undefined,
            editSplitGroupId: editingSplitGroup?.splitGroupId,
          }
        : undefined
    );
    closeDialog();
  };

  const handleCopyReminder = async (friend: Friend, net: number) => {
    const msg = isEn
      ? `Hey ${friend.name}, ${formatTaka(net, { lang })} is pending.`
      : `ভাই ${friend.name}, ${formatTaka(net, { lang })} বাকি আছে।`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedFriendId(friend.id);
      onNotify(isEn ? 'Reminder message copied' : 'তাগাদা মেসেজ কপি হয়েছে');
      setTimeout(() => setCopiedFriendId(null), 2000);
    } catch {
      onNotify(msg);
    }
  };

  const parsedSplitTotal = parseNumericInput(splitTotal);
  const parsedSplitPeople = Math.floor(parseNumericInput(splitPeopleStr));
  const perPersonShare =
    Number.isFinite(parsedSplitTotal) &&
    parsedSplitTotal > 0 &&
    Number.isFinite(parsedSplitPeople) &&
    parsedSplitPeople >= 2
      ? Math.round((parsedSplitTotal / parsedSplitPeople) * 100) / 100
      : 0;

  const openSplit = () => {
    setSplitTotal('');
    setSplitPeopleStr('2');
    setSplitFriendIds(data.friends.slice(0, 1).map((f) => f.id));
    setSplitNewFriendName('');
    setSplitAccount(data.settings.lastUsedAccount || 'cash');
    setSplitDate(today);
    setSplitNote('');
    setSplitLogMyShare(true);
    setSplitCategory('food');
    setSplitError('');
    setActiveDialog({ kind: 'split' });
  };

  const handleAddInlineFriendForSplit = () => {
    if (!splitNewFriendName.trim()) return;
    const created = onAddFriend(splitNewFriendName.trim());
    setSplitFriendIds((prev) => [...prev, created.id]);
    setSplitNewFriendName('');
  };

  const handleSubmitSplit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedSplitTotal) || parsedSplitTotal <= 0) {
      setSplitError(isEn ? 'Enter a valid total bill' : 'সঠিক মোট খরচ লিখুন');
      return;
    }
    if (!Number.isFinite(parsedSplitPeople) || parsedSplitPeople < 2) {
      setSplitError(isEn ? 'Must be at least 2 people' : 'কমপক্ষে ২ জন থাকতে হবে');
      return;
    }
    if (splitFriendIds.length === 0) {
      setSplitError(isEn ? 'Select at least one friend' : 'অন্তত একজন বন্ধু নির্বাচন করুন');
      return;
    }
    if (splitFriendIds.length >= parsedSplitPeople) {
      setSplitError(
        isEn
          ? 'Selected friends must be fewer than total people (including you)'
          : 'আপনি সহ মোট মানুষ সংখ্যার চেয়ে বন্ধুর সংখ্যা কম হতে হবে (যেমন: ৪ জনে ভাগ করলে ৩ জন বন্ধু)'
      );
      return;
    }

    onSplitExpense({
      totalAmount: parsedSplitTotal,
      totalPeople: parsedSplitPeople,
      friendIds: splitFriendIds,
      account: splitAccount,
      date: splitDate,
      note: splitNote.trim(),
      alsoAddMyExpense: splitLogMyShare,
      category: splitCategory,
      subCategory: splitSubCategory,
    });
    closeDialog();
    onNotify(isEn ? 'Shared expense split added to debts' : 'সবার অংশ দেনা-পাওনায় যোগ হয়েছে');
  };

  const txTypeLabel = (t: DebtTransactionType) => {
    switch (t) {
      case 'gave':
        return isEn ? 'I gave' : 'আমি দিয়েছি';
      case 'took':
        return isEn ? 'I took' : 'আমি নিয়েছি';
      case 'repayment_received':
        return isEn ? 'Friend repaid' : 'বন্ধু ফেরত দিয়েছে';
      case 'repayment_paid':
        return isEn ? 'I repaid' : 'আমি পরিশোধ করেছি';
    }
  };

  const renderLoanExpenseTxRow = (tx: DebtTransaction, friendNameOverride?: string) => {
    const remaining = getDebtTxRemaining(tx);
    const settledSum = getDebtTxSettledAmount(tx);
    const expPortion = getDebtTxExpensePortion(tx);
    const extraCash = getDebtTxExtraCash(tx);
    const totalDiscount = getCreditDiscount(tx);
    const isSettled = remaining === 0;
    const isPartial = (settledSum > 0 || totalDiscount > 0) && remaining > 0;
    const isStoreCredit = getCreditKind(tx, friendMap) === 'store_credit';
    const urgency = getDueDateUrgency(tx.dueDate, today);
    const disp = getTwoLevelCategoryDisplay(
      tx.expenseCategory || 'others',
      tx.expenseSubCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const rawNote = resolveDisplayNote(tx, lang, data.customCategories);
    const cleanNote = isNoteSameAsCategoryName(
      rawNote,
      disp.categoryId,
      disp.subCategoryId,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    )
      ? ''
      : rawNote;
    const catLabel = disp.isGeneral
      ? disp.categoryLabel
      : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;
    const settlements = [...(tx.settlements || [])].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
    );

    return (
      <div key={tx.id} className="py-3 space-y-2">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            {/* Settle Checkbox / Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isInDialogCloseCooldown()) return;
                if (!isSettled) openSettleModal(tx);
              }}
              disabled={isSettled}
              aria-label={
                isSettled
                  ? isEn
                    ? 'Settled'
                    : 'সেটেল হয়েছে'
                  : isEn
                    ? 'Settle this expense loan'
                    : 'এই ধারটি সেটেল করুন'
              }
              title={isSettled ? (isEn ? 'Settled' : 'সেটেল হয়েছে') : isEn ? 'Settle' : 'সেটেল করুন'}
              className={`mt-0.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors ${
                isSettled
                  ? 'bg-[#1FA971]/12 border-[#1FA971]/25 text-[#1FA971] dark:text-[#34D399] cursor-default'
                  : 'bg-[#E8590C]/8 border-[#E8590C]/30 text-[#E8590C] dark:text-[#FB923C] hover:bg-[#E8590C] hover:text-white hover:border-[#E8590C]'
              }`}
            >
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                  isSettled
                    ? 'bg-[#1FA971] border-[#1FA971] text-white'
                    : 'border-current bg-white dark:bg-[#121018]'
                }`}
              >
                {isSettled && <Check className="w-3 h-3" />}
              </span>
              <span className="whitespace-nowrap">
                {isSettled
                  ? isEn
                    ? 'Settled'
                    : 'সেটেল হয়েছে'
                  : isEn
                    ? 'Settle'
                    : 'সেটেল'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isInDialogCloseCooldown()) return;
                setActiveDialog({ kind: 'detail_loan', txId: tx.id });
              }}
              className="min-w-0 text-left flex-1"
            >
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <p
                  className={`text-sm font-semibold truncate ${
                    isSettled
                      ? 'text-slate-600 dark:text-slate-300 line-through'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {cleanNote || disp.primaryLabel}
                </p>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    isStoreCredit
                      ? 'text-[#E8590C] dark:text-[#FB923C]'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  · {isStoreCredit ? (isEn ? 'Buy on Credit' : 'বাকিতে ক্রয়') : isEn ? 'Borrowed for expense' : 'খরচের জন্য ধার'}
                </span>
                {isPartial && (
                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                    · {isEn ? 'Partly Settled' : 'আংশিক সেটেল'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {friendNameOverride ? `${friendNameOverride} · ` : ''}
                {catLabel} · {formatBengaliDate(tx.date, true, lang)}
              </p>
              {tx.dueDate && !isSettled && (
                <p
                  className={`text-[11px] font-semibold mt-0.5 ${
                    urgency.state === 'overdue'
                      ? 'text-red-600 dark:text-red-400'
                      : urgency.state === 'due_soon'
                        ? 'text-orange-600 dark:text-orange-400'
                        : 'text-[#7A8190] dark:text-slate-400'
                  }`}
                >
                  {isEn ? 'Due date:' : 'পরিশোধের তারিখ:'}{' '}
                  {formatShortBengaliDate(tx.dueDate, lang)}
                  {urgency.state === 'overdue'
                    ? isEn
                      ? ' (Overdue)'
                      : ' (মেয়াদ পার)'
                    : urgency.state === 'due_soon'
                      ? isEn
                        ? urgency.daysDiff === 0
                          ? ' (Today)'
                          : ' (Due soon)'
                        : urgency.daysDiff === 0
                          ? ' (আজ)'
                          : ' (শিগগির)'
                      : ''}
                </p>
              )}
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                {isEn ? 'Amount' : isStoreCredit ? 'বাকির পরিমাণ' : 'খরচ'}:{' '}
                {formatTaka(expPortion, { lang })}
                {extraCash > 0 && (
                  <>
                    {' '}
                    · {isEn ? 'Extra cash' : 'অতিরিক্ত নগদ'}: {formatTaka(extraCash, { lang })} →{' '}
                    {getAccountLabel(tx.extraCashAccount || 'cash', lang)}
                  </>
                )}
              </p>
              {isSettled && tx.settledDate ? (
                <p className="text-[11px] font-medium text-[#1FA971] dark:text-[#34D399] mt-0.5 tabular-nums">
                  {isEn
                    ? `Settled on ${formatBengaliDate(tx.settledDate, false, lang)}`
                    : `সেটেল হয়েছে: ${formatBengaliDate(tx.settledDate, false, lang)}`}
                  {totalDiscount > 0 && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {' '}
                      ·{' '}
                      {isEn
                        ? `Discount ${formatTaka(totalDiscount, { lang })}`
                        : `ছাড় ${formatTaka(totalDiscount, { lang })}`}
                    </span>
                  )}
                </p>
              ) : (
                (settledSum > 0 || totalDiscount > 0) && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                    {isEn
                      ? `Paid ${formatTaka(settledSum, { lang })} of ${formatTaka(tx.amount, { lang })}`
                      : `মোট ${formatTaka(tx.amount, { lang })} থেকে পরিশোধ ${formatTaka(settledSum, { lang })}`}
                    {totalDiscount > 0 && (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {' '}
                        ·{' '}
                        {isEn
                          ? `Discount ${formatTaka(totalDiscount, { lang })}`
                          : `ছাড় ${formatTaka(totalDiscount, { lang })}`}
                      </span>
                    )}
                  </p>
                )
              )}
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="text-right mr-1">
              <span
                className={`text-sm font-bold tabular-nums ${
                  isSettled
                    ? 'text-[#7A8190] dark:text-slate-400'
                    : 'text-[#E8590C] dark:text-[#FB923C]'
                }`}
              >
                {formatTaka(isSettled ? tx.amount : remaining, { lang })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => openEditTxModal(tx)}
              aria-label={isEn ? 'Edit transaction' : 'লেনদেন সম্পাদনা'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E2136E] dark:hover:text-[#FF4D94] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536]"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleRequestDeleteTx(tx)}
              aria-label={isEn ? 'Delete transaction' : 'লেনদেন মুছুন'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E8590C]"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Settle History & Undo per entry (group multi-part settlements sharing batchId) */}
        {settlements.length > 0 && (() => {
          const batchGroups = new Map<string, DebtSettlement[]>();
          for (const st of settlements) {
            if (st.batchId) {
              const list = batchGroups.get(st.batchId) || [];
              list.push(st);
              batchGroups.set(st.batchId, list);
            }
          }
          const emittedBatches = new Set<string>();
          const displayRows: Array<
            | { kind: 'split'; batchId: string; items: DebtSettlement[] }
            | { kind: 'single'; st: DebtSettlement }
          > = [];
          for (const st of settlements) {
            if (st.batchId) {
              const group = batchGroups.get(st.batchId) || [];
              if (group.length >= 2) {
                if (emittedBatches.has(st.batchId)) continue;
                emittedBatches.add(st.batchId);
                displayRows.push({ kind: 'split', batchId: st.batchId, items: group });
                continue;
              }
            }
            displayRows.push({ kind: 'single', st });
          }

          return (
            <div className="ml-2 pl-3 border-l border-[#ECECF1] dark:border-[#2A2536] space-y-1.5">
              {displayRows.map((entry) => {
                if (entry.kind === 'split') {
                  const rowKey = `${tx.id}:${entry.batchId}`;
                  const isExp = Boolean(expandedLoanSettlementBatchIds[rowKey]);
                  const totalAmt = roundMoney(
                    entry.items.reduce((s, item) => s + (Number(item.amount) || 0), 0)
                  );
                  const totalDisc = roundMoney(
                    entry.items.reduce((s, item) => s + (Number(item.discountAmount) || 0), 0)
                  );
                  const parts = summarizePartsByAccount(
                    entry.items.map((item) => ({ account: item.account, amount: item.amount }))
                  );
                  return (
                    <div
                      key={rowKey}
                      className="rounded-lg bg-[#F6F6F8] dark:bg-[#121018] px-2.5 py-1.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLoanSettlementBatchIds((prev) => ({
                              ...prev,
                              [rowKey]: !prev[rowKey],
                            }))
                          }
                          className="flex items-center gap-1 min-w-0 text-left truncate tabular-nums"
                        >
                          {isExp ? (
                            <ChevronUp className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                          )}
                          <span className="truncate">
                            {formatBengaliDate(entry.items[0].date, false, lang)} ·{' '}
                            {totalAmt > 0 ? (
                              <>
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {formatTaka(totalAmt, { lang })}
                                </strong>{' '}
                                = {formatDebtSplitSummary(parts, lang)}
                              </>
                            ) : (
                              <strong className="text-emerald-700 dark:text-emerald-400">
                                {isEn
                                  ? `Discount ${formatTaka(totalDisc, { lang })}`
                                  : `ছাড় ${formatTaka(totalDisc, { lang })}`}
                              </strong>
                            )}
                            {totalAmt > 0 && totalDisc > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                {' '}
                                ·{' '}
                                {isEn
                                  ? `Discount ${formatTaka(totalDisc, { lang })}`
                                  : `ছাড় ${formatTaka(totalDisc, { lang })}`}
                              </span>
                            )}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUndoSettlementBatch(entry.batchId)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-2 rounded-lg text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{isEn ? 'Undo' : 'পূর্বাবস্থায় ফেরান'}</span>
                        </button>
                      </div>
                      {isExp && (
                        <div className="pl-4 border-l-2 border-[#E2136E]/25 space-y-1">
                          {entry.items.map((st) => (
                            <div
                              key={st.id}
                              className="flex items-center justify-between text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums"
                            >
                              <span>
                                {getAccountLabel(st.account, lang)}
                                {st.discountAmount && st.discountAmount > 0
                                  ? isEn
                                    ? ` · Discount ${formatTaka(st.discountAmount, { lang })}`
                                    : ` · ছাড় ${formatTaka(st.discountAmount, { lang })}`
                                  : ''}
                              </span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {formatTaka(st.amount, { lang })}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }

                const { st } = entry;
                const expPaid =
                  typeof st.expensePortionPaid === 'number'
                    ? st.expensePortionPaid
                    : st.linkedExpenseId
                      ? st.amount
                      : 0;
                const stDisc = Number(st.discountAmount) || 0;
                return (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 bg-[#F6F6F8] dark:bg-[#121018] rounded-lg px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                        {st.amount > 0 ? (
                          <>
                            <span>
                              {formatBengaliDate(st.date, false, lang)} · {getAccountLabel(st.account, lang)} ·{' '}
                              <strong className="text-slate-900 dark:text-slate-100">
                                {isEn
                                  ? `Paid ${formatTaka(st.amount, { lang })}`
                                  : `শোধ ${formatTaka(st.amount, { lang })}`}
                              </strong>
                            </span>
                            {!tx.isSplitExpenseDebt && expPaid !== st.amount && (
                              <span>
                                {isEn
                                  ? `(Exp ${formatTaka(expPaid, { lang })})`
                                  : `(খরচ ${formatTaka(expPaid, { lang })})`}
                              </span>
                            )}
                            {stDisc > 0 && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                {isEn
                                  ? `Discount ${formatTaka(stDisc, { lang })}`
                                  : `ছাড় ${formatTaka(stDisc, { lang })}`}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span>{formatBengaliDate(st.date, false, lang)} ·</span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              {isEn
                                ? `Discount ${formatTaka(stDisc, { lang })}`
                                : `ছাড় ${formatTaka(stDisc, { lang })}`}
                            </span>
                            <span>{isEn ? '(৳0 cash)' : '(৳০ নগদ)'}</span>
                          </>
                        )}
                      </div>
                      {stDisc > 0 && st.discountNote && (
                        <p className="text-[10.5px] text-emerald-700 dark:text-emerald-400 truncate mt-0.5">
                          {st.discountNote}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUndoDebtSettlement(tx.id, st.id)}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2 rounded-lg text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isEn ? 'Undo' : 'পূর্বাবস্থায় ফেরান'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    );
  };

  const openReceiveBazarModal = (tx: DebtTransaction) => {
    const rem = getBazarExtraDebtSummary(tx).remaining;
    if (rem <= 0) return;
    const defAcc = data.settings.lastUsedAccount || 'cash';
    isModalSubmittingRef.current = false;
    setIsModalSubmitting(false);
    setReceiveAmtStr(String(rem));
    setReceiveAcc(defAcc);
    setReceiveDate(today);
    setReceiveErr('');
    setReceiveSplitEnabled(false);
    setReceiveSplitParts(createInitialDebtSplitParts(defAcc));
    setActiveDialog({ kind: 'receive_bazar', txId: tx.id });
  };

  const openWriteOffBazarModal = (tx: DebtTransaction) => {
    const rem = getBazarExtraDebtSummary(tx).remaining;
    if (rem <= 0) return;
    isModalSubmittingRef.current = false;
    setIsModalSubmitting(false);
    setWriteOffAmtStr(String(rem));
    setWriteOffDate(today);
    setWriteOffErr('');
    setActiveDialog({ kind: 'writeoff_bazar', txId: tx.id });
  };

  const receiveModalTx = useMemo(
    () =>
      activeDialog.kind === 'receive_bazar'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );

  const writeOffModalTx = useMemo(
    () =>
      activeDialog.kind === 'writeoff_bazar'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );

  const renderBazarExtraTxRow = (tx: DebtTransaction, friendNameOverride?: string) => {
    const summary = getBazarExtraDebtSummary(tx);
    const isSettled = summary.remaining === 0;
    const resolutions = tx.bazarResolutions || [];
    const friendLabel =
      friendNameOverride ||
      data.friends.find((f) => f.id === tx.friendId)?.name ||
      (isEn ? 'Home' : 'বাড়ি');

    const statusBadge =
      summary.status === 'received'
        ? isEn
          ? 'Received'
          : 'পেয়েছি'
        : summary.status === 'written_off'
          ? isEn
            ? 'Written Off'
            : 'ছেড়ে দিয়েছি'
          : summary.status === 'settled_mixed'
            ? isEn
              ? 'Received & Written Off'
              : 'আংশিক আদায় ও ছেড়ে দেওয়া'
            : summary.status === 'partial'
              ? isEn
                ? 'Partially Received'
                : 'আংশিক পেয়েছি'
              : isEn
                ? 'Pending'
                : 'বাকি';

    const statusCls =
      summary.status === 'received' || summary.status === 'settled_mixed'
        ? 'bg-[#1FA971]/15 text-[#1FA971] dark:text-[#34D399]'
        : summary.status === 'written_off'
          ? 'bg-[#F5A524]/15 text-[#B45309] dark:text-[#F5A524]'
          : summary.status === 'partial'
            ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94]'
            : 'bg-[#F5A524]/15 text-[#B45309] dark:text-[#F5A524]';

    return (
      <div key={tx.id} className="py-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#1FA971]/15 text-[#1FA971] dark:text-[#34D399]">
                {tx.isErrandExtra
                  ? isEn
                    ? 'Family Errand Extra'
                    : 'ফ্যামিলি কাজের বাড়তি খরচ'
                  : isEn
                    ? 'Extra Bazar Expense'
                    : 'বাজারের বাড়তি খরচ'}
              </span>
              {friendNameOverride && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300">
                  {friendNameOverride}
                </span>
              )}
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${statusCls}`}>
                {statusBadge}
              </span>
            </div>

            <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] break-words">
              {tx.note ||
                (tx.isErrandExtra
                  ? isEn
                    ? `Errand extra (${friendLabel})`
                    : `${friendLabel} — কাজের বাড়তি খরচ`
                  : isEn
                    ? `Bazar extra (${friendLabel})`
                    : `${friendLabel} — বাজারের বাড়তি খরচ`)}
            </p>
            <p className="text-xs text-[#7A8190] dark:text-slate-400">
              {formatBengaliDate(tx.date, true, lang)} ·{' '}
              {isEn ? 'Paid from' : 'দিয়েছি:'} {getAccountLabel(tx.account || 'cash', lang)}
            </p>

            {(summary.received > 0 || summary.writtenOff > 0) && (
              <p className="text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums">
                {isEn
                  ? `Total ${formatTaka(tx.amount, { lang })} · Received ${formatTaka(summary.received, { lang })} · Written off ${formatTaka(summary.writtenOff, { lang })}`
                  : `মোট ${formatTaka(tx.amount, { lang })} · আদায় ${formatTaka(summary.received, { lang })} · ছেড়ে দেওয়া ${formatTaka(summary.writtenOff, { lang })}`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span
              className={`text-sm font-bold tabular-nums mr-1 ${
                isSettled
                  ? 'text-[#7A8190] dark:text-slate-400 line-through'
                  : 'text-[#1FA971] dark:text-[#34D399]'
              }`}
            >
              {formatTaka(isSettled ? tx.amount : summary.remaining, { lang })}
            </span>
            <button
              type="button"
              onClick={() => onDeleteDebtTransaction(tx.id)}
              aria-label={isEn ? 'Delete transaction' : 'লেনদেন মুছুন'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E8590C]"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!isSettled && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isInDialogCloseCooldown()) return;
                openReceiveBazarModal(tx);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-semibold text-white"
            >
              {isEn ? 'Received Back' : 'পেলাম'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isInDialogCloseCooldown()) return;
                openWriteOffBazarModal(tx);
              }}
              className="min-h-[38px] px-3 rounded-xl border border-[#F5A524]/40 bg-[#F5A524]/10 text-xs font-semibold text-[#B45309] dark:text-[#F5A524]"
            >
              {isEn ? 'Write Off (My Expense)' : 'ছেড়ে দিলাম'}
            </button>
          </div>
        )}

        {resolutions.length > 0 && (() => {
          const byGroup = new Map<string, BazarDebtResolution[]>();
          for (const res of resolutions) {
            if (res.splitGroupId) {
              const list = byGroup.get(res.splitGroupId) || [];
              list.push(res);
              byGroup.set(res.splitGroupId, list);
            }
          }
          const emittedGroups = new Set<string>();
          const displayRows: Array<
            | { kind: 'split'; splitGroupId: string; items: BazarDebtResolution[] }
            | { kind: 'single'; res: BazarDebtResolution }
          > = [];
          for (const res of resolutions) {
            if (res.splitGroupId) {
              const grp = byGroup.get(res.splitGroupId) || [];
              if (grp.length >= 2) {
                if (emittedGroups.has(res.splitGroupId)) continue;
                emittedGroups.add(res.splitGroupId);
                displayRows.push({ kind: 'split', splitGroupId: res.splitGroupId, items: grp });
                continue;
              }
            }
            displayRows.push({ kind: 'single', res });
          }

          return (
            <div className="ml-2 pl-3 border-l border-[#ECECF1] dark:border-[#2A2536] space-y-1.5">
              {displayRows.map((entry) => {
                if (entry.kind === 'split') {
                  const rowKey = `${tx.id}:${entry.splitGroupId}`;
                  const isExp = Boolean(expandedBazarSplitIds[rowKey]);
                  const first = entry.items[0];
                  const totalAmt = roundMoney(
                    entry.items.reduce((s, item) => s + (Number(item.amount) || 0), 0)
                  );
                  const parts = summarizePartsByAccount(
                    entry.items.map((item) => ({
                      account: item.account || 'cash',
                      amount: item.amount,
                    }))
                  );
                  return (
                    <div
                      key={rowKey}
                      className="rounded-lg bg-[#F6F6F8] dark:bg-[#121018] px-2.5 py-1.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedBazarSplitIds((prev) => ({
                              ...prev,
                              [rowKey]: !prev[rowKey],
                            }))
                          }
                          className="flex items-center gap-1 min-w-0 text-left truncate tabular-nums"
                        >
                          {isExp ? (
                            <ChevronUp className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                          )}
                          <span className="truncate">
                            {formatBengaliDate(first.date, false, lang)} ·{' '}
                            {isEn ? 'Received' : 'পেয়েছি'} ·{' '}
                            <strong className="text-slate-900 dark:text-slate-100">
                              {formatTaka(totalAmt, { lang })}
                            </strong>{' '}
                            = {formatDebtSplitSummary(parts, lang)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUndoBazarDebtResolution(tx.id, first.id)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-2 rounded-lg text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{isEn ? 'Undo' : 'পূর্বাবস্থায় ফেরান'}</span>
                        </button>
                      </div>
                      {isExp && (
                        <div className="pl-4 border-l-2 border-[#E2136E]/25 space-y-1">
                          {entry.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums"
                            >
                              <span>{getAccountLabel(item.account || 'cash', lang)}</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {formatTaka(item.amount, { lang })}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }

                const { res } = entry;
                return (
                  <div
                    key={res.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 bg-[#F6F6F8] dark:bg-[#121018] rounded-lg px-2.5 py-1.5"
                  >
                    <span className="truncate tabular-nums">
                      {formatBengaliDate(res.date, false, lang)} ·{' '}
                      {res.kind === 'receive'
                        ? `${isEn ? 'Received' : 'পেয়েছি'} (${getAccountLabel(res.account || 'cash', lang)})`
                        : tx.isErrandExtra
                          ? isEn
                            ? 'Written off (Errand expense)'
                            : 'ছেড়ে দেওয়া (কাজের খরচ)'
                          : isEn
                            ? 'Written off (Bazar expense)'
                            : 'ছেড়ে দেওয়া (বাজার খরচ)'}{' '}
                      ·{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatTaka(res.amount, { lang })}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onUndoBazarDebtResolution(tx.id, res.id)}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2 rounded-lg text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isEn ? 'Undo' : 'পূর্বাবস্থায় ফেরান'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Totals Header */}
      <section className="grid grid-cols-2 gap-3">
        <div className="wallet-card p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#7A8190] dark:text-slate-400">
            <div className="w-6 h-6 rounded-full bg-[#1FA971]/12 text-[#1FA971] dark:text-[#34D399] flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-3.5 h-3.5" />
            </div>
            <span>{isEn ? 'Total I Will Receive' : 'মোট আমি পাব'}</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
            {formatTaka(totals.willReceive, { lang })}
          </p>
        </div>
        <div className="wallet-card p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#7A8190] dark:text-slate-400">
            <div className="w-6 h-6 rounded-full bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C] flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
            <span>{isEn ? 'Total I Will Pay' : 'মোট আমি দেব'}</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
            {formatTaka(totals.willPay, { lang })}
          </p>
        </div>
      </section>

      {/* Action Toolbar */}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => {
            if (isInDialogCloseCooldown()) return;
            setFriendName('');
            setFriendError('');
            setActiveDialog({ kind: 'add_friend' });
          }}
          className="min-h-[44px] px-4 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shadow-[0_4px_14px_rgba(226,19,110,0.22)] active:scale-[0.98] transition-transform"
        >
          <UserPlus className="w-4 h-4" />
          <span>{isEn ? 'Add Friend' : 'বন্ধু যোগ করুন'}</span>
        </button>

        {data.friends.length > 0 && (
          <button
            type="button"
            onClick={() => openTxModal(selectedFriendId || data.friends[0].id, 'gave')}
            className="min-h-[44px] px-4 rounded-[14px] border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs sm:text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
            <span>{isEn ? 'Add Transaction' : 'লেনদেন লিখুন'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={openSplit}
          className="min-h-[44px] px-4 rounded-[14px] border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs sm:text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1.5 whitespace-nowrap"
        >
          <Split className="w-4 h-4 text-[#7C5CFC] dark:text-[#A78BFA]" />
          <span>{isEn ? 'Split Expense' : 'খরচ ভাগ করুন'}</span>
        </button>
      </div>

      {/* Friends List + Detail */}
      {data.friends.length === 0 ? (
        <div className="wallet-card p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
            {isEn ? 'No friends added yet' : 'এখনো কোনো বন্ধু যোগ করা হয়নি'}
          </p>
          <p className="text-xs text-[#7A8190] dark:text-slate-400">
            {isEn
              ? 'Tap "Add Friend" to track who owes whom and split shared bills.'
              : 'বন্ধুদের সাথে লেনদেন ও বিল ভাগাভাগির হিসাব রাখতে “বন্ধু যোগ করুন” বোতামে ট্যাপ করুন।'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <section className="wallet-card p-4 space-y-3">
            <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Friends List' : 'বন্ধুদের তালিকা'}
            </h2>

            {(() => {
              const renderFriendRow = (summary: (typeof friendSummaries)[number]) => {
                const {
                  friend,
                  isStore,
                  net,
                  pendingDays,
                  openCreditTxs,
                  unsettledLoanTotal,
                } = summary;
                const isSelected = selectedFriendId === friend.id;
                return (
                  <div
                    key={friend.id}
                    className={`py-3 px-2 rounded-xl transition-colors ${
                      isSelected ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/12' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (isInDialogCloseCooldown()) return;
                          setSelectedFriendId(isSelected ? null : friend.id);
                        }}
                        className="flex-1 min-w-0 text-left min-h-[44px] flex flex-col justify-center"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isStore && (
                            <Store className="w-3.5 h-3.5 text-[#E8590C] dark:text-[#FB923C] shrink-0" />
                          )}
                          <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                            {friend.name}
                          </span>
                          {isStore && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C] shrink-0">
                              {isEn ? 'Store' : 'বাকিতে ক্রয়'}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-[#7A8190] dark:text-slate-400">
                          {net === 0
                            ? isEn
                              ? 'All settled'
                              : 'কোনো বাকি নেই'
                            : pendingDays === 0
                              ? isEn
                                ? 'Since today'
                                : 'আজকের হিসাব'
                              : isEn
                                ? `Pending ${pendingDays} day${pendingDays === 1 ? '' : 's'}`
                                : `${formatDigits(pendingDays, lang)} দিন ধরে বাকি`}
                          {unsettledLoanTotal > 0 &&
                            (isEn
                              ? ` · ${openCreditTxs.length} open (${formatTaka(unsettledLoanTotal, { lang })})`
                              : ` · ${formatDigits(openCreditTxs.length, lang)}টি বাকি (${formatTaka(unsettledLoanTotal, { lang })})`)}
                        </span>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <p
                            className={`text-sm font-bold tabular-nums ${
                              net > 0
                                ? 'text-[#1FA971] dark:text-[#34D399]'
                                : net < 0
                                  ? 'text-[#E8590C] dark:text-[#FB923C]'
                                  : 'text-[#7A8190] dark:text-slate-400'
                            }`}
                          >
                            {net === 0
                              ? isEn
                                ? 'Settled'
                                : 'শোধ'
                              : formatTaka(Math.abs(net), { lang })}
                          </p>
                          {net !== 0 && (
                            <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
                              {net > 0
                                ? isEn
                                  ? 'Owes me'
                                  : 'আমি পাব'
                                : isEn
                                  ? 'I owe'
                                  : 'আমি দেব'}
                            </p>
                          )}
                        </div>

                        {openCreditTxs.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isInDialogCloseCooldown()) return;
                              handleOpenPartySettle(summary);
                            }}
                            className="min-h-[38px] px-2.5 rounded-xl bg-[#E8590C] hover:bg-[#D14B05] text-xs font-bold text-white whitespace-nowrap shrink-0"
                          >
                            {isEn ? 'Settle' : 'সেটেল'}
                          </button>
                        )}

                        {net > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleCopyReminder(friend, net)}
                            aria-label={isEn ? `Copy reminder for ${friend.name}` : `${friend.name}-কে তাগাদা কপি করুন`}
                            title={isEn ? 'Copy reminder' : 'তাগাদা কপি করুন'}
                            className="min-h-[40px] px-2.5 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1 hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536]"
                          >
                            {copiedFriendId === friend.id ? (
                              <Check className="w-3.5 h-3.5 text-[#1FA971]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span className="hidden sm:inline">{isEn ? 'Remind' : 'তাগাদা'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-2.5 pt-2.5 border-t border-[#ECECF1] dark:border-[#2A2536] flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openTxModal(friend.id, 'gave')}
                          className="min-h-[38px] px-3 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-semibold text-white"
                        >
                          {isEn ? '+ I gave' : '+ আমি দিয়েছি'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openTxModal(friend.id, 'took')}
                          className="min-h-[38px] px-3 rounded-xl bg-[#E8590C] text-xs font-semibold text-white"
                        >
                          {isEn ? '+ I took' : '+ আমি নিয়েছি'}
                        </button>
                        {openCreditTxs.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isInDialogCloseCooldown()) return;
                              handleOpenPartySettle(summary);
                            }}
                            className="min-h-[38px] px-3 rounded-xl bg-[#E8590C]/12 border border-[#E8590C]/30 text-xs font-bold text-[#E8590C] dark:text-[#FB923C]"
                          >
                            {openCreditTxs.length >= 2
                              ? isEn
                                ? 'Smart Settle'
                                : 'স্মার্ট সেটেল'
                              : isEn
                                ? 'Settle Credit'
                                : 'বাকি সেটেল'}
                          </button>
                        )}
                        {net !== 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              openTxModal(
                                friend.id,
                                net > 0 ? 'repayment_received' : 'repayment_paid',
                                Math.abs(net)
                              )
                            }
                            className="min-h-[38px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                          >
                            {isEn ? 'Record Repayment' : 'পরিশোধ লিখুন'}
                          </button>
                        )}
                        {net > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleCopyReminder(friend, net)}
                            className="min-h-[38px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Copy Reminder' : 'তাগাদা কপি'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              };

              return (
                <div className="space-y-3">
                  {/* Pending Group */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
                      <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                        {isEn
                          ? `Pending (${pendingSummaries.length})`
                          : `বাকি আছে (${formatDigits(pendingSummaries.length, lang)})`}
                      </span>
                    </div>

                    {pendingSummaries.length === 0 ? (
                      <div className="rounded-xl bg-[#E8F8F1]/80 dark:bg-[#1FA971]/12 border border-[#1FA971]/25 px-3.5 py-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#1FA971] dark:text-[#34D399]">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{isEn ? 'All settled' : 'সব বাকি মিটে গেছে'}</span>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                        {pendingSummaries.map(renderFriendRow)}
                      </div>
                    )}
                  </div>

                  {/* Settled Group (collapsed by default, hidden if empty) */}
                  {settledSummaries.length > 0 && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setSettledExpanded((prev) => !prev)}
                        aria-expanded={showSettledList}
                        className="w-full min-h-[38px] flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold text-[#7A8190] dark:text-[#9CA3AF] hover:border-[#E2136E]/35 transition-colors"
                      >
                        <span>
                          {isEn
                            ? `Settled (${settledSummaries.length})`
                            : `সেটেল হয়েছে (${formatDigits(settledSummaries.length, lang)})`}
                        </span>
                        {showSettledList ? (
                          <ChevronUp className="w-4 h-4 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0" />
                        )}
                      </button>

                      {showSettledList && (
                        <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                          {settledSummaries.map(renderFriendRow)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </section>

          <section className="wallet-card p-4 space-y-4">
            {!activeSummary ? (
              unsettledLoanDebtsAll.length > 0 || unsettledBazarDebtsAll.length > 0 ? (
                <div className="space-y-4">
                  {unsettledBazarDebtsAll.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {unsettledBazarDebtsAll.every(({ tx }) => tx.isErrandExtra)
                            ? isEn
                              ? 'Family Errand Extra Receivables'
                              : 'ফ্যামিলি কাজের বাড়তি খরচ (পাওনা বাকি)'
                            : unsettledBazarDebtsAll.some(({ tx }) => tx.isErrandExtra)
                              ? isEn
                                ? 'Family & Bazar Extra Receivables'
                                : 'ফ্যামিলি ও বাজারের বাড়তি পাওনা'
                              : isEn
                                ? 'Bazar Extra Receivables'
                                : 'বাজারের বাড়তি খরচ (পাওনা বাকি)'}
                        </h3>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {unsettledBazarDebtsAll.map(({ tx, friendName: fname }) =>
                          renderBazarExtraTxRow(tx, fname)
                        )}
                      </div>
                    </div>
                  )}

                  {unsettledLoanDebtsAll.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {isEn ? 'Unsettled Borrowed Expenses' : 'অপরিশোধিত খরচের ধার (সেটেল বাকি)'}
                        </h3>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {isEn ? 'Tap Settle to pay' : 'সেটেলে ট্যাপ করে পরিশোধ করুন'}
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {unsettledLoanDebtsAll.map(({ tx, friendName: fname }) =>
                          renderLoanExpenseTxRow(tx, fname)
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-8 text-center space-y-1">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {isEn ? 'Tap a friend to view history' : 'বিস্তারিত দেখতে বন্ধুর নামে ট্যাপ করুন'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'View all transactions, settle borrowed expenses, or copy a reminder.'
                      : 'সব লেনদেন, খরচের ধার সেটেল ও তাগাদা মেসেজ এখানে পাবেন।'}
                  </p>
                </div>
              )
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeSummary.isStore && (
                        <Store className="w-4 h-4 text-[#E8590C] dark:text-[#FB923C] shrink-0" />
                      )}
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {activeSummary.friend.name} — {isEn ? 'Ledger' : 'লেনদেন খাতা'}
                      </h3>
                      {activeSummary.isStore && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C]">
                          {isEn ? 'Store Credit' : 'বাকিতে ক্রয়'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isEn ? 'Net balance: ' : 'নিট হিসাব: '}
                      {activeSummary.net === 0
                        ? isEn
                          ? 'Settled'
                          : 'শোধ হয়েছে'
                        : activeSummary.net > 0
                          ? isEn
                            ? `I will receive ${formatTaka(activeSummary.net, { lang })}`
                            : `আমি পাব ${formatTaka(activeSummary.net, { lang })}`
                          : isEn
                            ? `I will pay ${formatTaka(Math.abs(activeSummary.net), { lang })}`
                            : `আমি দেব ${formatTaka(Math.abs(activeSummary.net), { lang })}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeSummary.openCreditTxs.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isInDialogCloseCooldown()) return;
                          handleOpenPartySettle(activeSummary);
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-[#E8590C] hover:bg-[#D14B05] text-xs font-bold text-white"
                      >
                        {isEn ? 'Settle' : 'সেটেল'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (isInDialogCloseCooldown()) return;
                        setActiveDialog({
                          kind: 'delete_friend',
                          friendId: activeSummary.friend.id,
                        });
                      }}
                      aria-label={isEn ? 'Delete friend' : 'বন্ধু মুছুন'}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {activeSummary.isStore && activeSummary.openCreditTxs.length > 0 && (
                  <div className="rounded-xl bg-[#FDF1EA] dark:bg-[#E8590C]/12 border border-[#E8590C]/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#E8590C] dark:text-[#FB923C]">
                        {isEn ? 'Total due to store:' : 'দোকানের কাছে মোট বাকি:'}{' '}
                        <span className="tabular-nums">
                          {formatTaka(activeSummary.unsettledLoanTotal, { lang })}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#7A8190] dark:text-slate-300 tabular-nums">
                        {isEn
                          ? `${activeSummary.openCreditTxs.length} open item(s)`
                          : `বাকি ${formatDigits(activeSummary.openCreditTxs.length, lang)}টি`}
                        {activeSummary.oldestOpenCreditDate &&
                          (isEn
                            ? ` · Oldest: ${formatShortBengaliDate(activeSummary.oldestOpenCreditDate, lang)}`
                            : ` · প্রথম বাকি: ${formatShortBengaliDate(activeSummary.oldestOpenCreditDate, lang)}`)}
                      </p>
                    </div>
                  </div>
                )}

                {activeSummary.activeTxs.length === 0 &&
                activeSummary.settledLoanTxs.length === 0 &&
                activeSummary.partyHistoryRows.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                    {isEn
                      ? 'No transactions with this party yet.'
                      : 'এখনো কোনো লেনদেন লেখা হয়নি।'}
                  </p>
                ) : (
                  <>
                    {activeSummary.activeTxs.length > 0 && (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {groupPlainDebtTxsForDisplay(activeSummary.activeTxs).map((row) => {
                          if (row.kind === 'split_group') {
                            const isExp = Boolean(expandedPlainSplitIds[row.splitGroupId]);
                            const isPositive = row.type === 'gave' || row.type === 'repayment_paid';
                            return (
                              <div key={row.splitGroupId} className="py-2.5 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedPlainSplitIds((prev) => ({
                                        ...prev,
                                        [row.splitGroupId]: !prev[row.splitGroupId],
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
                                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                        {row.note || txTypeLabel(row.type)}
                                      </p>
                                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                        {txTypeLabel(row.type)} ·{' '}
                                        {isEn
                                          ? `Paid ${formatTaka(row.totalAmount, { lang })}`
                                          : `শোধ ${formatTaka(row.totalAmount, { lang })}`}{' '}
                                        = {formatDebtSplitSummary(row.parts, lang)} ·{' '}
                                        {formatBengaliDate(row.date, true, lang)}
                                      </p>
                                      {(row.totalDiscount || 0) > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                            {isEn
                                              ? `Discount ${formatTaka(row.totalDiscount || 0, { lang })}`
                                              : `ছাড় ${formatTaka(row.totalDiscount || 0, { lang })}`}
                                          </span>
                                          {row.discountNote && (
                                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                                              {row.discountNote}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </button>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span
                                      className={`text-sm font-bold tabular-nums mr-1 ${
                                        isPositive
                                          ? 'text-[#1FA971] dark:text-[#34D399]'
                                          : 'text-[#E8590C] dark:text-[#FB923C]'
                                      }`}
                                    >
                                      {formatTaka(row.totalAmount, { lang })}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openEditSplitGroup(row.txs)}
                                      aria-label={isEn ? 'Edit transaction' : 'লেনদেন সম্পাদনা'}
                                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E2136E] dark:hover:text-[#FF4D94] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536]"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRequestDeleteTx(row.txs[0])}
                                      aria-label={isEn ? 'Delete transaction' : 'লেনদেন মুছুন'}
                                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E8590C]"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                                {isExp && (
                                  <div className="ml-5 pl-3 border-l-2 border-[#E2136E]/25 space-y-1">
                                    {row.txs.map((member) => (
                                      <div
                                        key={member.id}
                                        className="flex items-center justify-between text-[11px] text-[#7A8190] dark:text-slate-300 tabular-nums"
                                      >
                                        <span>{getAccountLabel(member.account || 'cash', lang)}</span>
                                        <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                                          {formatTaka(member.amount, { lang })}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          const { tx } = row;
                          if (tx.isLoanExpense) {
                            return renderLoanExpenseTxRow(tx);
                          }
                          if (tx.isBazarExtra) {
                            return renderBazarExtraTxRow(tx);
                          }
                          const isPositive = tx.type === 'gave' || tx.type === 'repayment_paid';
                          const txDisc = tx.type === 'repayment_paid' ? Number(tx.discountAmount) || 0 : 0;
                          return (
                            <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {tx.note || txTypeLabel(tx.type)}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  {txTypeLabel(tx.type)} ·{' '}
                                  {tx.type === 'repayment_paid' && tx.amount === 0 && txDisc > 0
                                    ? isEn
                                      ? 'Pure waiver (৳0 cash)'
                                      : 'সম্পূর্ণ ছাড় (৳০ নগদ)'
                                    : `${getAccountLabel(tx.account || 'cash', lang)} · ${
                                        txDisc > 0
                                          ? isEn
                                            ? `Paid ${formatTaka(tx.amount, { lang })}`
                                            : `শোধ ${formatTaka(tx.amount, { lang })}`
                                          : ''
                                      }`}{' '}
                                  {tx.type === 'repayment_paid' && tx.amount === 0 && txDisc > 0
                                    ? ''
                                    : txDisc > 0
                                      ? '· '
                                      : ''}
                                  {formatBengaliDate(tx.date, true, lang)}
                                </p>
                                {txDisc > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                      {isEn
                                        ? `Discount ${formatTaka(txDisc, { lang })}`
                                        : `ছাড় ${formatTaka(txDisc, { lang })}`}
                                    </span>
                                    {tx.discountNote && (
                                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                                        {tx.discountNote}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span
                                  className={`text-sm font-bold tabular-nums mr-1 ${
                                    isPositive
                                      ? 'text-[#1FA971] dark:text-[#34D399]'
                                      : 'text-[#E8590C] dark:text-[#FB923C]'
                                  }`}
                                >
                                  {formatTaka(tx.amount > 0 ? tx.amount : txDisc, { lang })}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openEditTxModal(tx)}
                                  aria-label={isEn ? 'Edit transaction' : 'লেনদেন সম্পাদনা'}
                                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E2136E] dark:hover:text-[#FF4D94] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536]"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRequestDeleteTx(tx)}
                                  aria-label={isEn ? 'Delete transaction' : 'লেনদেন মুছুন'}
                                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E8590C]"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Grouped Party Settlement History (Batch rows collapsible + Batch Undo) */}
                    {activeSummary.partyHistoryRows.length > 0 && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                        <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isEn ? 'Payment History' : 'পরিশোধের ইতিহাস'}
                        </h4>
                        <div className="space-y-1.5">
                          {activeSummary.partyHistoryRows.map((row) => {
                            if (row.kind === 'batch') {
                              const isExpanded = Boolean(expandedBatchIds[row.batchId]);
                              const hasSplitAccounts = row.accountBreakdown.length >= 2;
                              const discNote =
                                (row.totalDiscount || 0) > 0
                                  ? isEn
                                    ? ` · Discount ${formatTaka(row.totalDiscount || 0, { lang })}`
                                    : ` · ছাড় ${formatTaka(row.totalDiscount || 0, { lang })}`
                                  : '';
                              const summaryLine =
                                row.totalAmount === 0 && (row.totalDiscount || 0) > 0
                                  ? isEn
                                    ? `${formatShortBengaliDate(row.date, lang)}: Discount ${formatTaka(row.totalDiscount || 0, { lang })} (${row.uniqueRecordCount} records)`
                                    : `${formatShortBengaliDate(row.date, lang)}: ছাড় ${formatTaka(row.totalDiscount || 0, { lang })} (${formatDigits(row.uniqueRecordCount, lang)}টি রেকর্ডে)`
                                  : (hasSplitAccounts
                                      ? row.uniqueRecordCount >= 2
                                        ? isEn
                                          ? `${formatShortBengaliDate(row.date, lang)}: ${formatTaka(row.totalAmount, { lang })} = ${formatDebtSplitSummary(row.accountBreakdown, lang)} (${row.uniqueRecordCount} records)`
                                          : `${formatShortBengaliDate(row.date, lang)}: ${formatTaka(row.totalAmount, { lang })} = ${formatDebtSplitSummary(row.accountBreakdown, lang)} (${formatDigits(row.uniqueRecordCount, lang)}টি রেকর্ডে)`
                                        : `${formatShortBengaliDate(row.date, lang)}: ${formatTaka(row.totalAmount, { lang })} = ${formatDebtSplitSummary(row.accountBreakdown, lang)}`
                                      : isEn
                                        ? `${formatShortBengaliDate(row.date, lang)}: ${formatTaka(row.totalAmount, { lang })} split across ${row.recordCount} records, ${getAccountLabel(row.account, lang)}`
                                        : `${formatShortBengaliDate(row.date, lang)}: ${formatTaka(row.totalAmount, { lang })} থেকে ${formatDigits(row.recordCount, lang)}টি রেকর্ডে ভাগ হয়েছে, ${getAccountLabel(row.account, lang)}`) +
                                    discNote;

                              return (
                                <div
                                  key={row.batchId}
                                  className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-2.5 space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedBatchIds((prev) => ({
                                          ...prev,
                                          [row.batchId]: !prev[row.batchId],
                                        }))
                                      }
                                      className="flex items-center gap-1.5 text-left min-w-0 flex-1 text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                                    >
                                      {isExpanded ? (
                                        <ChevronUp className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                                      ) : (
                                        <ChevronDown className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                                      )}
                                      <span className="truncate tabular-nums">{summaryLine}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (isInDialogCloseCooldown()) return;
                                        setActiveDialog({
                                          kind: 'batch_undo',
                                          batch: {
                                            batchId: row.batchId,
                                            totalAmount: row.totalAmount,
                                            recordCount: row.recordCount,
                                            date: row.date,
                                          },
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>{isEn ? 'Undo Batch' : 'পূর্বাবস্থায় ফেরান'}</span>
                                    </button>
                                  </div>

                                  {isExpanded && (
                                    <div className="pl-4 border-l-2 border-[#E2136E]/25 space-y-1">
                                      {row.items.map((item) => {
                                        const itemDisp = getTwoLevelCategoryDisplay(
                                          item.tx.expenseCategory || 'others',
                                          item.tx.expenseSubCategory,
                                          lang,
                                          data.customCategories,
                                          data.customParentCategories,
                                          data.categoryOverrides
                                        );
                                        const itemRawNote = resolveDisplayNote(
                                          item.tx,
                                          lang,
                                          data.customCategories
                                        );
                                        const itemCleanNote = isNoteSameAsCategoryName(
                                          itemRawNote,
                                          itemDisp.categoryId,
                                          itemDisp.subCategoryId,
                                          data.customCategories,
                                          data.customParentCategories,
                                          data.categoryOverrides
                                        )
                                          ? ''
                                          : itemRawNote;
                                        return (
                                          <div
                                            key={item.settlement.id}
                                            className="flex items-center justify-between gap-2 text-[11px] text-[#7A8190] dark:text-slate-300"
                                          >
                                            <button
                                              type="button"
                                              onClick={() => {
                                                if (isInDialogCloseCooldown()) return;
                                                setActiveDialog({
                                                  kind: 'detail_loan',
                                                  txId: item.tx.id,
                                                });
                                              }}
                                              className="truncate text-left hover:underline"
                                            >
                                              {formatShortBengaliDate(item.tx.date, lang)} ·{' '}
                                              {itemCleanNote || itemDisp.primaryLabel} ·{' '}
                                              {getAccountLabel(item.settlement.account, lang)}
                                              {item.settlement.discountAmount && item.settlement.discountAmount > 0
                                                ? isEn
                                                  ? ` · Discount ${formatTaka(item.settlement.discountAmount, { lang })}`
                                                  : ` · ছাড় ${formatTaka(item.settlement.discountAmount, { lang })}`
                                                : ''}
                                            </button>
                                            <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                                              {formatTaka(item.settlement.amount, { lang })}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            const rowDisp = getTwoLevelCategoryDisplay(
                              row.tx.expenseCategory || 'others',
                              row.tx.expenseSubCategory,
                              lang,
                              data.customCategories,
                              data.customParentCategories,
                              data.categoryOverrides
                            );
                            const rowRawNote = resolveDisplayNote(
                              row.tx,
                              lang,
                              data.customCategories
                            );
                            const rowCleanNote = isNoteSameAsCategoryName(
                              rowRawNote,
                              rowDisp.categoryId,
                              rowDisp.subCategoryId,
                              data.customCategories,
                              data.customParentCategories,
                              data.categoryOverrides
                            )
                              ? ''
                              : rowRawNote;
                            return (
                              <div
                                key={row.settlement.id}
                                className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-2.5 py-2 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isInDialogCloseCooldown()) return;
                                    setActiveDialog({ kind: 'detail_loan', txId: row.tx.id });
                                  }}
                                  className="min-w-0 text-left flex-1 truncate tabular-nums text-[#1F2430] dark:text-slate-200 hover:underline"
                                >
                                  {row.totalAmount > 0 ? (
                                    <>
                                      {formatShortBengaliDate(row.date, lang)} ·{' '}
                                      {rowCleanNote || rowDisp.primaryLabel} · {getAccountLabel(row.account, lang)} ·{' '}
                                      <strong>{formatTaka(row.totalAmount, { lang })}</strong>
                                      {(row.totalDiscount || 0) > 0 && (
                                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                          {' '}
                                          ·{' '}
                                          {isEn
                                            ? `Discount ${formatTaka(row.totalDiscount || 0, { lang })}`
                                            : `ছাড় ${formatTaka(row.totalDiscount || 0, { lang })}`}
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      {formatShortBengaliDate(row.date, lang)} ·{' '}
                                      {rowCleanNote || rowDisp.primaryLabel} ·{' '}
                                      <strong className="text-emerald-700 dark:text-emerald-400">
                                        {isEn
                                          ? `Discount ${formatTaka(row.totalDiscount || 0, { lang })}`
                                          : `ছাড় ${formatTaka(row.totalDiscount || 0, { lang })}`}
                                      </strong>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUndoDebtSettlement(row.tx.id, row.settlement.id)
                                  }
                                  className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{isEn ? 'Undo' : 'ফেরান'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Collapsed-by-default Settled History ("সেটেল হয়েছে (ইতিহাস)") */}
                    {activeSummary.settledLoanTxs.length > 0 && (() => {
                      const isSettledOpen = Boolean(
                        expandedSettledPartyIds[activeSummary.friend.id]
                      );
                      return (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSettledPartyIds((prev) => ({
                                ...prev,
                                [activeSummary.friend.id]: !prev[activeSummary.friend.id],
                              }))
                            }
                            aria-expanded={isSettledOpen}
                            className="w-full flex items-center justify-between gap-2 py-1 text-left text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-[#E2136E] dark:hover:text-[#FF4D94]"
                          >
                            <span>
                              {isEn
                                ? `Settled (History) (${activeSummary.settledLoanTxs.length})`
                                : `সেটেল হয়েছে (ইতিহাস) (${formatDigits(activeSummary.settledLoanTxs.length, lang)})`}
                            </span>
                            {isSettledOpen ? (
                              <ChevronUp className="w-4 h-4 shrink-0" />
                            ) : (
                              <ChevronDown className="w-4 h-4 shrink-0" />
                            )}
                          </button>
                          {isSettledOpen && (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {activeSummary.settledLoanTxs.map((tx) =>
                                tx.isBazarExtra
                                  ? renderBazarExtraTxRow(tx)
                                  : renderLoanExpenseTxRow(tx)
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Shared Loan-Funded Expense Modals */}
      <LoanExpenseDetailModal
        tx={detailLoanTx}
        friends={data.friends}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        allowPayingFromReserve={allowPayingFromReserve}
        lang={lang}
        onClose={closeDialog}
        onOpenSettle={(tx) => setActiveDialog({ kind: 'settle', txId: tx.id })}
        onOpenEdit={(tx) => setActiveDialog({ kind: 'edit_loan', txId: tx.id })}
        onRequestDelete={handleRequestDeleteTx}
        onUndoSettlement={onUndoDebtSettlement}
        onUndoSettlementBatch={onUndoSettlementBatch}
        onUpdateSingleSettlement={onUpdateSingleSettlement}
      />

      <SettleLoanExpenseModal
        tx={settlingTx}
        friends={data.friends}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        balances={balances}
        defaultAccount={data.settings.lastUsedAccount || 'cash'}
        allowPayingFromReserve={allowPayingFromReserve}
        lang={lang}
        onClose={closeDialog}
        onConfirmSettle={onSettleLoanDebt}
      />

      <SmartSettleModal
        isOpen={Boolean(smartSettleSummary)}
        party={smartSettleSummary?.friend || null}
        openRecords={smartSettleSummary?.openCreditTxs || []}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        balances={balances}
        defaultAccount={data.settings.lastUsedAccount || 'cash'}
        allowPayingFromReserve={allowPayingFromReserve}
        lang={lang}
        onClose={closeDialog}
        onConfirmBatch={onSmartSettleBatch}
      />

      <EditLoanExpenseModal
        tx={editingLoanTx}
        friends={data.friends}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        hiddenCategoryIds={data.hiddenCategoryIds}
        categoryOrder={data.categoryOrder}
        onCreateCustomCategory={onCreateCustomCategory}
        balances={balances}
        lang={lang}
        onClose={closeDialog}
        onSave={(payload, editId, hasSettlements) => {
          if (hasSettlements) {
            setActiveDialog({
              kind: 'confirm_settled',
              confirm: { kind: 'edit', txId: editId, payload },
            });
          } else {
            onSaveDebtTransaction(payload, editId);
            closeDialog();
          }
        }}
      />

      <ConfirmSettledLoanActionModal
        pendingConfirm={pendingConfirm}
        lang={lang}
        onCancel={closeDialog}
        onConfirm={() => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === 'delete') {
            onDeleteDebtTransaction(pendingConfirm.tx.id);
          } else {
            onSaveDebtTransaction(pendingConfirm.payload, pendingConfirm.txId);
          }
          closeDialog();
        }}
      />

      {/* Confirm Batch Settlement Undo Modal */}
      {pendingBatchUndo && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              closeDialog();
            }
          }}
          className="fixed modal-above-nav z-[70] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Confirm Batch Undo' : 'ব্যাচ পরিশোধ ফেরানোর নিশ্চিতকরণ'}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[20px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-3 animate-wallet-in"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#E8590C] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Undo grouped settlement?' : 'গ্রুপ পরিশোধ পূর্বাবস্থায় ফেরাবেন?'}
                </h4>
                <p className="text-xs text-[#7A8190] dark:text-slate-300">
                  {isEn
                    ? `This will reverse all ${pendingBatchUndo.recordCount} split payments (${formatTaka(pendingBatchUndo.totalAmount, { lang })}) from ${formatShortBengaliDate(pendingBatchUndo.date, lang)} and restore account balances.`
                    : `${formatShortBengaliDate(pendingBatchUndo.date, lang)}-এর ${formatDigits(pendingBatchUndo.recordCount, lang)}টি রেকর্ডে ভাগ করা মোট ${formatTaka(pendingBatchUndo.totalAmount, { lang })} পরিশোধ বাতিল হয়ে অ্যাকাউন্ট ব্যালেন্স ফিরে আসবে।`}
                </p>
              </div>
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={closeDialog}
                className="flex-1 wallet-btn-secondary text-xs"
              >
                {isEn ? 'Cancel' : 'না, থাক'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUndoSettlementBatch(pendingBatchUndo.batchId);
                  closeDialog();
                }}
                className="flex-1 min-h-[44px] rounded-[14px] bg-red-600 hover:bg-red-700 text-xs font-bold text-white"
              >
                {isEn ? 'Yes, Undo All' : 'হ্যাঁ, সব ফেরান'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Friend Modal */}
      {showAddFriend && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              closeDialog();
            }
          }}
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Add Friend' : 'নতুন বন্ধু যোগ করুন'}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Add Friend' : 'নতুন বন্ধু যোগ করুন'}
              </h3>
              <button
                type="button"
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateFriend} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? "Friend's Name" : 'বন্ধুর নাম'}
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder={isEn ? 'e.g. Rafi' : 'যেমন: রাফি'}
                  value={friendName}
                  onChange={(e) => {
                    setFriendName(e.target.value);
                    setFriendError('');
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
              {friendError && <p className="text-xs text-[#E8590C] dark:text-[#FB923C]">{friendError}</p>}
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="flex-1 wallet-btn-secondary"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  className="flex-[1.5] wallet-btn-primary"
                >
                  {isEn ? 'Add' : 'যোগ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Debt Transaction Modal */}
      {showTxModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              closeDialog();
            }
          }}
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Debt Transaction' : 'লেনদেন লিখুন'}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingTx
                  ? isEn
                    ? 'Edit Transaction'
                    : 'লেনদেন সম্পাদনা'
                  : isEn
                    ? 'Record Transaction'
                    : 'দেনা-পাওনার লেনদেন'}
              </h3>
              <button
                type="button"
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="space-y-3.5">
              {!editingTx && !editingSplitGroup && (
                <div className="space-y-1.5">
                  <SmartTextBox<DebtSmartParseResult>
                    lang={lang}
                    placeholder={
                      isEn
                        ? 'e.g. Karim ke 500 dhar dilam bkash'
                        : 'যেমন: করিম কে ৫০০ ধার দিলাম বিকাশ'
                    }
                    onParse={async (raw) => {
                      const known = data.friends.map((f) => f.name);
                      const res = await smartParseDebt(raw, known);
                      return { values: res, usedAi: res.usedAi, aiError: res.aiError };
                    }}
                    onResult={(vals) => {
                      if (!txSmartSnapshot) {
                        setTxSmartSnapshot({
                          txFriendId,
                          txType,
                          txAmount,
                          txAccount,
                          txDate,
                          txNote,
                        });
                      }
                      const parts: string[] = [];
                      if (vals.direction && vals.direction !== 'store_credit') {
                        setTxType(vals.direction);
                        parts.push(txTypeLabel(vals.direction));
                      } else if (vals.direction === 'store_credit') {
                        setTxType('took');
                        parts.push(isEn ? 'Store credit (took)' : 'বাকি (আমি নিয়েছি)');
                      }
                      if (vals.personName) {
                        const match = data.friends.find(
                          (f) => f.name.toLowerCase() === vals.personName!.toLowerCase()
                        );
                        if (match) {
                          setTxFriendId(match.id);
                          setTxSmartUnmatchedName('');
                          parts.push(match.name);
                        } else {
                          setTxSmartUnmatchedName(vals.personName);
                          parts.push(vals.personName);
                        }
                      } else {
                        setTxSmartUnmatchedName('');
                      }
                      if (vals.amount && vals.amount > 0) {
                        setTxAmount(String(vals.amount));
                        parts.push(formatTaka(vals.amount, { lang }));
                      }
                      if (vals.date) {
                        setTxDate(vals.date);
                      }
                      if (vals.account) {
                        setTxAccount(vals.account);
                      }
                      if (vals.note) {
                        setTxNote(vals.note);
                      }
                      setTxError('');
                      setTxSmartHint(parts.join(' · '));
                    }}
                    canUndo={Boolean(txSmartSnapshot)}
                    onUndo={() => {
                      if (!txSmartSnapshot) return;
                      setTxFriendId(txSmartSnapshot.txFriendId);
                      setTxType(txSmartSnapshot.txType);
                      setTxAmount(txSmartSnapshot.txAmount);
                      setTxAccount(txSmartSnapshot.txAccount);
                      setTxDate(txSmartSnapshot.txDate);
                      setTxNote(txSmartSnapshot.txNote);
                      setTxSmartSnapshot(null);
                      setTxSmartHint('');
                      setTxSmartUnmatchedName('');
                    }}
                    statusLabel={txSmartHint}
                  />
                  {txSmartUnmatchedName && (
                    <button
                      type="button"
                      onClick={() => {
                        const created = onAddFriend(txSmartUnmatchedName);
                        setTxFriendId(created.id);
                        setTxSmartUnmatchedName('');
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/25 border border-amber-300 dark:border-amber-700 text-[11px] font-bold text-amber-800 dark:text-amber-200"
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isEn
                          ? `Add friend: ${txSmartUnmatchedName}`
                          : `নতুন বন্ধু যোগ করুন: ${txSmartUnmatchedName}`}
                      </span>
                    </button>
                  )}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {isEn ? 'Friend' : 'বন্ধু'}
                </label>
                <select
                  value={txFriendId}
                  onChange={(e) => setTxFriendId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                >
                  {data.friends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1.5">
                  {isEn ? 'Transaction Type' : 'লেনদেনের ধরন'}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'gave', label: isEn ? 'I gave (Owes me)' : 'আমি দিয়েছি (পাব)' },
                      { id: 'took', label: isEn ? 'I took (I owe)' : 'আমি নিয়েছি (দেব)' },
                      { id: 'repayment_received', label: isEn ? 'Friend repaid' : 'বন্ধু ফেরত দিয়েছে' },
                      { id: 'repayment_paid', label: isEn ? 'I repaid' : 'আমি শোধ করেছি' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTxType(opt.id);
                        if (opt.id === 'took' || opt.id === 'repayment_received') {
                          const fallbackAcc = data.settings.lastUsedAccount || 'cash';
                          if (txAccount === 'reserve') {
                            setTxAccount(fallbackAcc);
                          }
                          setTxSplitParts((prev) =>
                            prev.map((p) =>
                              p.account === 'reserve' ? { ...p, account: fallbackAcc } : p
                            )
                          );
                        }
                        if (
                          !editingSplitGroup &&
                          opt.id !== 'repayment_paid' &&
                          opt.id !== 'repayment_received'
                        ) {
                          setTxSplitEnabled(false);
                        }
                      }}
                      className={`min-h-[42px] px-2.5 rounded-xl text-xs font-semibold border ${
                        txType === opt.id
                          ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-[#E2136E]'
                          : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300 border-[#ECECF1] dark:border-[#2A2536]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {(txType === 'repayment_paid' || txType === 'repayment_received') && (
                <p className="text-xs rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2 text-[#7A8190] dark:text-slate-300">
                  {txType === 'repayment_paid'
                    ? txCashAmt === 0 && txDiscAmt > 0
                      ? isEn
                        ? 'Pure waiver/discount — clears what you owe with ৳0 cash movement and no expense recorded.'
                        : 'শুধুমাত্র ছাড় — কোনো নগদ টাকা বা খরচ ছাড়াই আপনার দেনা কমে যাবে।'
                      : isEn
                        ? 'Automatically saved as a “Debt Repayment” expense in your daily expenses and reports.'
                        : 'স্বয়ংক্রিয়ভাবে “দেনা পরিশোধ” ক্যাটাগরিতে খরচ হিসেবে দৈনিক খরচ ও রিপোর্টে যুক্ত হবে।'
                    : isEn
                      ? 'Automatically added as “Debt Return” income to the selected account.'
                      : 'স্বয়ংক্রিয়ভাবে “দেনা ফেরত” আয় হিসেবে নির্বাচিত অ্যাকাউন্টে যুক্ত হবে।'}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {txType === 'repayment_paid'
                      ? isEn
                        ? 'Paid Amount (৳)'
                        : 'পরিশোধের পরিমাণ (৳)'
                      : isEn
                        ? 'Amount (৳)'
                        : 'পরিমাণ (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    placeholder={txType === 'repayment_paid' ? '0' : isEn ? 'e.g. 500' : 'যেমন: ৫০০'}
                    value={txAmount}
                    onChange={(e) => {
                      setTxAmount(e.target.value);
                      setTxError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Date' : 'তারিখ'}
                  </label>
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
              </div>

              {txType === 'repayment_paid' && (
                <div className="rounded-[14px] bg-emerald-500/8 border border-emerald-500/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      {isEn ? 'Discount / ছাড় (Optional)' : 'ছাড় / Discount (ঐচ্ছিক)'}
                    </span>
                    {txFriendOwedDue > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const disc = Math.min(txFriendOwedDue, Math.max(0, txDiscAmt));
                          const payFull = Math.max(0, roundMoney(txFriendOwedDue - disc));
                          setTxAmount(String(payFull));
                          setTxError('');
                        }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25 transition-colors"
                      >
                        {isEn ? 'Full settle with discount' : 'ছাড় সহ ফুল সেটেল'}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                        {isEn ? 'Discount (৳)' : 'ছাড় (৳)'}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0"
                        value={txDiscount}
                        onChange={(e) => {
                          setTxDiscount(e.target.value);
                          setTxError('');
                        }}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-emerald-500/30 text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                        {isEn ? 'Discount note' : 'ছাড়ের কারণ'}
                      </label>
                      <input
                        type="text"
                        placeholder={isEn ? 'e.g. Waived' : 'যেমন: মাফ করেছে'}
                        value={txDiscountNote}
                        onChange={(e) => setTxDiscountNote(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                      />
                    </div>
                  </div>
                  {(txClearedTotal > 0 || txFriendOwedDue > 0) && (
                    <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
                      {txFriendOwedDue > 0
                        ? isEn
                          ? `Due ${formatTaka(txFriendOwedDue, { lang })} → Paying ${formatTaka(txCashAmt, { lang })} + Discount ${formatTaka(txDiscAmt, { lang })} = Cleared ${formatTaka(txClearedTotal, { lang })} · Remaining ${formatTaka(Math.max(0, roundMoney(txFriendOwedDue - txClearedTotal)), { lang })}`
                          : `বাকি ${formatTaka(txFriendOwedDue, { lang })} → পরিশোধ ${formatTaka(txCashAmt, { lang })} + ছাড় ${formatTaka(txDiscAmt, { lang })} = সমন্বয় ${formatTaka(txClearedTotal, { lang })} · অবশিষ্ট ${formatTaka(Math.max(0, roundMoney(txFriendOwedDue - txClearedTotal)), { lang })}`
                        : isEn
                          ? `Paying ${formatTaka(txCashAmt, { lang })} + Discount ${formatTaka(txDiscAmt, { lang })} = Cleared ${formatTaka(txClearedTotal, { lang })}`
                          : `পরিশোধ ${formatTaka(txCashAmt, { lang })} + ছাড় ${formatTaka(txDiscAmt, { lang })} = সমন্বয় ${formatTaka(txClearedTotal, { lang })}`}
                    </p>
                  )}
                  {txFriendOwedDue > 0 && txClearedTotal > txFriendOwedDue + 0.001 && (
                    <p className="text-[11px] font-semibold text-[#E8590C] dark:text-[#FB923C]">
                      {isEn
                        ? `Paid + Discount exceeds due ${formatTaka(txFriendOwedDue, { lang })}.`
                        : `পরিশোধ + ছাড় মোট দেনা ${formatTaka(txFriendOwedDue, { lang })}-এর বেশি হয়ে গেছে।`}
                    </p>
                  )}
                </div>
              )}

              {canSplitTx && (
                <SplitPaymentToggle
                  checked={txSplitEnabled}
                  onChange={handleToggleTxSplit}
                  lang={lang}
                />
              )}

              {txType === 'repayment_paid' && txCashAmt === 0 ? (
                <p className="text-xs rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-emerald-800 dark:text-emerald-300">
                  {isEn
                    ? '৳0 paid — no account balance will change.'
                    : '৳০ পরিশোধ — কোনো অ্যাকাউন্টের ব্যালেন্স পরিবর্তন হবে না।'}
                </p>
              ) : isTxSplitActive ? (
                <DebtSplitPaymentInput
                  parts={txSplitParts}
                  onChangeParts={(next) => {
                    setTxSplitParts(next);
                    setTxError('');
                  }}
                  totalAmount={txType === 'repayment_paid' ? txCashAmt : Number.isFinite(parsedTxAmount) ? parsedTxAmount : 0}
                  balances={balances}
                  extraAvailableByAccount={txExtraAvailableByAccount}
                  checkBalance={txType === 'repayment_paid' || txType === 'gave'}
                  includeReserve={allowPayingFromReserve && txType === 'repayment_paid'}
                  lang={lang}
                  label={
                    txType === 'repayment_paid'
                      ? isEn
                        ? 'Which accounts did you pay from?'
                        : 'কোন কোন অ্যাকাউন্ট থেকে পরিশোধ করলেন?'
                      : txType === 'repayment_received'
                        ? isEn
                          ? 'Which accounts received the payment?'
                          : 'কোন কোন অ্যাকাউন্টে টাকা পেলেন?'
                        : isEn
                          ? 'Payment Sources'
                          : 'অ্যাকাউন্টসমূহ'
                  }
                />
              ) : (
                <>
                  <AccountSelector<CashOrReserveAccountId>
                    value={txAccount}
                    onChange={(acc) => {
                      if (acc !== 'loan') setTxAccount(acc);
                    }}
                    balances={balances}
                    lang={lang}
                    includeReserve={
                      (allowPayingFromReserve &&
                        (txType === 'gave' || txType === 'repayment_paid')) ||
                      ((txType === 'gave' || txType === 'repayment_paid') &&
                        txAccount === 'reserve')
                    }
                    label={
                      txType === 'repayment_paid'
                        ? isEn
                          ? 'Which account did you pay from?'
                          : 'কোন অ্যাকাউন্ট থেকে পরিশোধ করলেন?'
                        : txType === 'repayment_received'
                          ? isEn
                            ? 'Which account received the payment?'
                            : 'কোন অ্যাকাউন্টে টাকা পেলেন?'
                          : isEn
                            ? 'Account Used'
                            : 'ব্যবহৃত অ্যাকাউন্ট'
                    }
                  />

                  {txDeductionExceeds && (
                    <div className="rounded-xl bg-[#F5A524]/12 border border-[#F5A524]/30 px-3 py-2 flex items-start gap-2 text-xs text-[#B45309] dark:text-[#F5A524]">
                      <AlertTriangle className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? `Warning: ${getAccountLabel(txAccount, lang)} only has ${formatTaka(availableTxBalance, { lang })}.`
                          : `সতর্কতা: ${getAccountLabel(txAccount, lang)} অ্যাকাউন্টে আছে ${formatTaka(availableTxBalance, { lang })}।`}
                      </span>
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
                </label>
                <input
                  type="text"
                  placeholder={isEn ? 'e.g. Snacks bill' : 'যেমন: নাস্তার বিল'}
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                />
              </div>

              {txError && <p className="text-xs text-[#E8590C] dark:text-[#FB923C]">{txError}</p>}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="flex-1 wallet-btn-secondary"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={isTxSplitActive && !txSplitValidation.isExactMatch}
                  className="flex-[1.5] wallet-btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {editingTx ? (isEn ? 'Update' : 'আপডেট করুন') : isEn ? 'Save' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Split Expense Modal */}
      {showSplitModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              closeDialog();
            }
          }}
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Split Shared Expense' : 'যৌথ খরচ ভাগ করুন'}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isEn ? 'Split Expense Equally' : 'যৌথ খরচ সমানভাবে ভাগ করুন'}
              </h3>
              <button
                type="button"
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSplit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isEn ? 'Total Bill (৳)' : 'মোট বিল (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    placeholder={isEn ? 'e.g. 1200' : 'যেমন: ১২০০'}
                    value={splitTotal}
                    onChange={(e) => {
                      setSplitTotal(e.target.value);
                      setSplitError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Total People (incl. you)' : 'আপনি সহ মোট জনসংখ্যা'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder={isEn ? 'e.g. 4' : 'যেমন: ৪'}
                    value={splitPeopleStr}
                    onChange={(e) => {
                      setSplitPeopleStr(e.target.value);
                      setSplitError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                  />
                </div>
              </div>

              {perPersonShare > 0 && (
                <div className="rounded-xl bg-[#FDE7F1] dark:bg-[#E2136E]/15 border border-[#E2136E]/25 px-3.5 py-2.5 text-sm font-semibold text-[#B80F5A] dark:text-[#FF4D94] tabular-nums">
                  {isEn
                    ? `${formatTaka(parsedSplitTotal, { lang })} ÷ ${parsedSplitPeople} people = ${formatTaka(perPersonShare, { decimals: !Number.isInteger(perPersonShare), lang })} each`
                    : `${formatTaka(parsedSplitTotal, { lang })} ÷ ${formatDigits(parsedSplitPeople, lang)} জন = প্রত্যেকে ${formatTaka(perPersonShare, { decimals: !Number.isInteger(perPersonShare), lang })}`}
                </div>
              )}

              <AccountSelector<CashOrReserveAccountId>
                value={splitAccount}
                onChange={(acc) => {
                  if (acc !== 'loan') setSplitAccount(acc);
                }}
                balances={balances}
                lang={lang}
                includeReserve={allowPayingFromReserve}
                label={isEn ? 'Paid From Account' : 'কোন অ্যাকাউন্ট থেকে দিয়েছেন'}
              />

              <div>
                <span className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1.5">
                  {isEn ? 'Select friends to add their share:' : 'কোন কোন বন্ধুর নামে বাকি লিখবেন?'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {data.friends.map((f) => {
                    const checked = splitFriendIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setSplitFriendIds((prev) =>
                            checked ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                          );
                          setSplitError('');
                        }}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border ${
                          checked
                            ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-[#E2136E]'
                            : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300 border-[#ECECF1] dark:border-[#2A2536]'
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    placeholder={isEn ? 'New friend name...' : 'নতুন বন্ধুর নাম...'}
                    value={splitNewFriendName}
                    onChange={(e) => setSplitNewFriendName(e.target.value)}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                  <button
                    type="button"
                    onClick={handleAddInlineFriendForSplit}
                    className="min-h-[40px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-slate-200"
                  >
                    {isEn ? '+ Add' : '+ যোগ'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Date' : 'তারিখ'}
                  </label>
                  <input
                    type="date"
                    value={splitDate}
                    onChange={(e) => setSplitDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Note' : 'নোট'}
                  </label>
                  <input
                    type="text"
                    placeholder={isEn ? 'e.g. Dinner' : 'যেমন: রাতের খাবার'}
                    value={splitNote}
                    onChange={(e) => setSplitNote(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] cursor-pointer">
                <input
                  type="checkbox"
                  checked={splitLogMyShare}
                  onChange={(e) => setSplitLogMyShare(e.target.checked)}
                  className="w-4 h-4 accent-[#E2136E]"
                />
                <span className="text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Also record my share as an expense' : 'আমার অংশটুকু আজকের খরচেও যোগ করুন'}
                </span>
              </label>

              {splitLogMyShare && (
                <CategoryPicker
                  value={splitCategory}
                  subCategoryValue={splitSubCategory}
                  onChange={setSplitCategory}
                  onChangePair={(c, sc) => {
                    setSplitCategory(c);
                    setSplitSubCategory(sc);
                  }}
                  customCategories={data.customCategories}
                  customParentCategories={data.customParentCategories}
                  categoryOverrides={data.categoryOverrides}
                  hiddenCategoryIds={data.hiddenCategoryIds}
                  categoryOrder={data.categoryOrder}
                  onCreateCustomCategory={onCreateCustomCategory}
                  lang={lang}
                  label={isEn ? 'My Share Category' : 'আমার অংশের ক্যাটাগরি'}
                />
              )}

              {splitError && <p className="text-xs text-[#E8590C] dark:text-[#FB923C]">{splitError}</p>}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="flex-1 wallet-btn-secondary"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  className="flex-[1.5] wallet-btn-primary"
                >
                  {isEn ? 'Split & Save' : 'ভাগ করে সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bazar Extra Receive Back Modal ("পেলাম") */}
      {receiveModalTx && (() => {
        const rem = getBazarExtraDebtSummary(receiveModalTx).remaining;
        const parsedAmt = parseNumericInput(receiveAmtStr);
        const exceedsRem = Number.isFinite(parsedAmt) && parsedAmt > rem;
        const fname =
          data.friends.find((f) => f.id === receiveModalTx.friendId)?.name ||
          (isEn ? 'Home' : 'বাড়ি');
        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
                if (!isModalSubmittingRef.current) closeDialog();
              }
            }}
            className="fixed modal-above-nav z-[65] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={
              receiveModalTx.isErrandExtra
                ? isEn
                  ? 'Receive Family Errand Extra Back'
                  : 'ফ্যামিলি কাজের পাওনা গ্রহণ'
                : isEn
                  ? 'Receive Bazar Extra Back'
                  : 'বাজারের পাওনা গ্রহণ'
            }
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-3.5 animate-wallet-in"
            >
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-1 sm:hidden" />
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isEn ? 'Received Back' : 'পাওনা টাকা পেলাম'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {fname} · {isEn ? 'Remaining:' : 'বাকি:'}{' '}
                    <strong className="tabular-nums">{formatTaka(rem, { lang })}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isModalSubmitting}
                  onClick={closeDialog}
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {(() => {
                const receiveSplitValidation = computeDebtSplitValidation(
                  receiveSplitParts,
                  parsedAmt
                );
                return (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (isModalSubmittingRef.current) return;
                      if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
                        setReceiveErr(isEn ? 'Enter valid amount' : 'সঠিক টাকার পরিমাণ লিখুন');
                        return;
                      }
                      if (parsedAmt > rem) {
                        setReceiveErr(
                          isEn
                            ? `Cannot exceed remaining ${formatTaka(rem, { lang })}`
                            : `বাকি ${formatTaka(rem, { lang })}-এর বেশি হতে পারবে না`
                        );
                        return;
                      }
                      if (
                        receiveSplitEnabled &&
                        (!receiveSplitValidation.isExactMatch ||
                          receiveSplitValidation.parsedParts.length === 0)
                      ) {
                        setReceiveErr(
                          isEn
                            ? 'Split amounts must equal the total received'
                            : 'ভাগ করা অংশগুলোর যোগফল মোট টাকার সমান হতে হবে'
                        );
                        return;
                      }
                      isModalSubmittingRef.current = true;
                      setIsModalSubmitting(true);
                      setReceiveErr('');
                      try {
                        const ok = onReceiveBazarExtraDebt(receiveModalTx.id, {
                          amount: parsedAmt,
                          account: receiveSplitEnabled
                            ? receiveSplitValidation.parsedParts[0].account
                            : receiveAcc,
                          date: receiveDate || today,
                          paymentParts: receiveSplitEnabled
                            ? receiveSplitValidation.parsedParts
                            : undefined,
                        });
                        if (ok === false) {
                          isModalSubmittingRef.current = false;
                          setIsModalSubmitting(false);
                          setReceiveErr(isEn ? 'Unable to save. Try again.' : 'সংরক্ষণ করা যায়নি।');
                          return;
                        }
                        closeDialog();
                      } catch {
                        isModalSubmittingRef.current = false;
                        setIsModalSubmitting(false);
                        setReceiveErr(isEn ? 'Unable to save. Try again.' : 'সংরক্ষণ করা যায়নি।');
                      }
                    }}
                    className="space-y-3"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          {isEn ? 'Amount (৳)' : 'পরিমাণ (৳)'}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          autoFocus
                          value={receiveAmtStr}
                          onChange={(e) => {
                            setReceiveAmtStr(e.target.value);
                            setReceiveErr('');
                          }}
                          className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                          {isEn ? 'Date' : 'তারিখ'}
                        </label>
                        <input
                          type="date"
                          value={receiveDate}
                          onChange={(e) => setReceiveDate(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                        />
                      </div>
                    </div>

                    {exceedsRem && (
                      <p className="text-xs text-[#E8590C] dark:text-[#FB923C] font-medium">
                        {isEn
                          ? `Warning: Amount exceeds remaining ${formatTaka(rem, { lang })}.`
                          : `সতর্কতা: পরিমাণ বাকি ${formatTaka(rem, { lang })}-এর চেয়ে বেশি।`}
                      </p>
                    )}

                    <SplitPaymentToggle
                      checked={receiveSplitEnabled}
                      onChange={(next) => {
                        setReceiveSplitEnabled(next);
                        setReceiveErr('');
                        if (next) {
                          const amtStr =
                            Number.isFinite(parsedAmt) && parsedAmt > 0
                              ? String(roundMoney(parsedAmt))
                              : '';
                          setReceiveSplitParts([
                            {
                              id: createDebtSplitRowId(),
                              account: receiveAcc || 'cash',
                              amountStr: amtStr,
                            },
                          ]);
                        }
                      }}
                      lang={lang}
                      disabled={isModalSubmitting}
                    />

                    {receiveSplitEnabled ? (
                      <DebtSplitPaymentInput
                        parts={receiveSplitParts}
                        onChangeParts={(next) => {
                          setReceiveSplitParts(next);
                          setReceiveErr('');
                        }}
                        totalAmount={Number.isFinite(parsedAmt) ? parsedAmt : 0}
                        balances={balances}
                        checkBalance={false}
                        lang={lang}
                        disabled={isModalSubmitting}
                        label={
                          isEn
                            ? 'Add Back to Accounts'
                            : 'কোন কোন অ্যাকাউন্টে যোগ হবে?'
                        }
                      />
                    ) : (
                      <AccountSelector
                        value={receiveAcc}
                        onChange={(acc) => {
                          if (acc !== 'loan') setReceiveAcc(acc);
                        }}
                        balances={balances}
                        lang={lang}
                        includeLoan={false}
                        label={isEn ? 'Add Back to Account' : 'কোন অ্যাকাউন্টে যোগ হবে?'}
                      />
                    )}

                    <p className="text-[11px] text-[#7A8190] dark:text-slate-400 bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] rounded-xl px-3 py-2">
                      {isEn
                        ? 'Your own money returns to your account without being counted as new income.'
                        : 'আপনার নিজের টাকা অ্যাকাউন্টে ফেরত আসবে — এটি নতুন আয় হিসেবে ধরা হবে না।'}
                    </p>

                    {receiveErr && (
                      <p className="text-xs text-[#E8590C] dark:text-[#FB923C]">{receiveErr}</p>
                    )}

                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={isModalSubmitting}
                        onClick={closeDialog}
                        className="flex-1 wallet-btn-secondary disabled:opacity-50"
                      >
                        {isEn ? 'Cancel' : 'বাতিল'}
                      </button>
                      <button
                        type="submit"
                        disabled={
                          isModalSubmitting ||
                          (receiveSplitEnabled && !receiveSplitValidation.isExactMatch)
                        }
                        className="flex-[1.5] wallet-btn-primary disabled:opacity-60"
                      >
                        {isModalSubmitting
                          ? isEn
                            ? 'Saving...'
                            : 'সংরক্ষণ হচ্ছে...'
                          : isEn
                            ? 'Confirm Received'
                            : 'নিশ্চিত করুন'}
                      </button>
                    </div>
                  </form>
                );
              })()}
            </div>
          </div>
        );
      })()}

      {/* Bazar Extra Write Off Modal ("ছেড়ে দিলাম") */}
      {writeOffModalTx && (() => {
        const rem = getBazarExtraDebtSummary(writeOffModalTx).remaining;
        const parsedAmt = parseNumericInput(writeOffAmtStr);
        const exceedsRem = Number.isFinite(parsedAmt) && parsedAmt > rem;
        const fname =
          data.friends.find((f) => f.id === writeOffModalTx.friendId)?.name ||
          (isEn ? 'Home' : 'বাড়ি');
        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
                if (!isModalSubmittingRef.current) closeDialog();
              }
            }}
            className="fixed modal-above-nav z-[65] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={
              writeOffModalTx.isErrandExtra
                ? isEn
                  ? 'Write Off Family Errand Extra'
                  : 'কাজের পাওনা ছেড়ে দিন'
                : isEn
                  ? 'Write Off Bazar Extra'
                  : 'বাজারের পাওনা ছেড়ে দিন'
            }
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-3.5 animate-wallet-in"
            >
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-1 sm:hidden" />
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Write Off as My Expense' : 'ছেড়ে দিলাম (নিজের খরচ)'}
                  </h3>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {fname} · {isEn ? 'Remaining:' : 'বাকি:'}{' '}
                    <strong className="tabular-nums">{formatTaka(rem, { lang })}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isModalSubmitting}
                  onClick={closeDialog}
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isModalSubmittingRef.current) return;
                  if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
                    setWriteOffErr(isEn ? 'Enter valid amount' : 'সঠিক টাকার পরিমাণ লিখুন');
                    return;
                  }
                  if (parsedAmt > rem) {
                    setWriteOffErr(
                      isEn
                        ? `Cannot exceed remaining ${formatTaka(rem, { lang })}`
                        : `বাকি ${formatTaka(rem, { lang })}-এর বেশি হতে পারবে না`
                    );
                    return;
                  }
                  isModalSubmittingRef.current = true;
                  setIsModalSubmitting(true);
                  setWriteOffErr('');
                  try {
                    const ok = onWriteOffBazarExtraDebt(writeOffModalTx.id, {
                      amount: parsedAmt,
                      date: writeOffDate || today,
                    });
                    if (ok === false) {
                      isModalSubmittingRef.current = false;
                      setIsModalSubmitting(false);
                      setWriteOffErr(isEn ? 'Unable to save. Try again.' : 'সংরক্ষণ করা যায়নি।');
                      return;
                    }
                    closeDialog();
                  } catch {
                    isModalSubmittingRef.current = false;
                    setIsModalSubmitting(false);
                    setWriteOffErr(isEn ? 'Unable to save. Try again.' : 'সংরক্ষণ করা যায়নি।');
                  }
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                      {isEn ? 'Amount (৳)' : 'পরিমাণ (৳)'}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={writeOffAmtStr}
                      onChange={(e) => {
                        setWriteOffAmtStr(e.target.value);
                        setWriteOffErr('');
                      }}
                      className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                      {isEn ? 'Expense Date' : 'খরচের তারিখ'}
                    </label>
                    <input
                      type="date"
                      value={writeOffDate}
                      onChange={(e) => setWriteOffDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                    />
                  </div>
                </div>

                {exceedsRem && (
                  <p className="text-xs text-[#E8590C] dark:text-[#FB923C] font-medium">
                    {isEn
                      ? `Warning: Amount exceeds remaining ${formatTaka(rem, { lang })}.`
                      : `সতর্কতা: পরিমাণ বাকি ${formatTaka(rem, { lang })}-এর চেয়ে বেশি।`}
                  </p>
                )}

                <div className="rounded-xl bg-[#F5A524]/10 border border-[#F5A524]/30 px-3 py-2.5 text-xs text-[#B45309] dark:text-[#F5A524]">
                  {writeOffModalTx.isErrandExtra
                    ? isEn
                      ? 'Creates an expense record on this date so reports reflect it. Account balance does not change because cash was already spent.'
                      : 'এই তারিখে আপনার খরচ হিসেবে যুক্ত হবে। অ্যাকাউন্ট ব্যালেন্স আর কমবে না (টাকা আগেই কাটা হয়েছে)।'
                    : isEn
                      ? 'Creates a Groceries / Bazar expense on this date so reports reflect it. Account balance does not change because cash was already spent.'
                      : 'এই তারিখে “বাজার” ক্যাটাগরিতে আপনার খরচ হিসেবে যুক্ত হবে। অ্যাকাউন্ট ব্যালেন্স আর কমবে না (টাকা আগেই কাটা হয়েছে)।'}
                </div>

                {writeOffErr && (
                  <p className="text-xs text-[#E8590C] dark:text-[#FB923C]">{writeOffErr}</p>
                )}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isModalSubmitting}
                    onClick={closeDialog}
                    className="flex-1 wallet-btn-secondary disabled:opacity-50"
                  >
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </button>
                  <button
                    type="submit"
                    disabled={isModalSubmitting}
                    className="flex-[1.5] min-h-[52px] rounded-[14px] bg-[#F5A524] hover:bg-[#D97706] text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {isModalSubmitting
                      ? isEn
                        ? 'Saving...'
                        : 'সংরক্ষণ হচ্ছে...'
                      : isEn
                        ? 'Write Off as Expense'
                        : 'খরচ হিসেবে যুক্ত করুন'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Delete Friend / Store Confirmation Modal */}
      {activeDialog.kind === 'delete_friend' && (() => {
        const targetFriend = data.friends.find((f) => f.id === activeDialog.friendId);
        if (!targetFriend) return null;
        const friendTxs = data.debtTransactions.filter((t) => t.friendId === targetFriend.id);
        const txIds = new Set(friendTxs.map((t) => t.id));
        const linkedExpIds = new Set<string>();
        const linkedIncIds = new Set<string>();
        for (const t of friendTxs) {
          if (t.linkedExpenseId) linkedExpIds.add(t.linkedExpenseId);
          if (t.linkedIncomeId) linkedIncIds.add(t.linkedIncomeId);
          for (const st of t.settlements || []) {
            if (st.linkedExpenseId) linkedExpIds.add(st.linkedExpenseId);
          }
          for (const res of t.bazarResolutions || []) {
            if (res.linkedExpenseId) linkedExpIds.add(res.linkedExpenseId);
          }
        }
        const expCount = data.expenses.filter(
          (e) => linkedExpIds.has(e.id) || (e.linkedDebtTxId && txIds.has(e.linkedDebtTxId))
        ).length;
        const incCount = data.incomes.filter(
          (i) => linkedIncIds.has(i.id) || (i.linkedDebtTxId && txIds.has(i.linkedDebtTxId))
        ).length;
        const txCount = friendTxs.length;

        const bnItems: string[] = [];
        const enItems: string[] = [];
        if (txCount > 0) {
          bnItems.push(`${formatDigits(txCount, lang)}টি লেনদেন`);
          enItems.push(`${txCount} transaction${txCount > 1 ? 's' : ''}`);
        }
        if (expCount > 0) {
          bnItems.push(`${formatDigits(expCount, lang)}টি খরচ`);
          enItems.push(`${expCount} expense${expCount > 1 ? 's' : ''}`);
        }
        if (incCount > 0) {
          bnItems.push(`${formatDigits(incCount, lang)}টি আয়`);
          enItems.push(`${incCount} income${incCount > 1 ? 's' : ''}`);
        }
        const joinBn = (arr: string[]) =>
          arr.length <= 1 ? arr[0] || '' : `${arr.slice(0, -1).join(', ')} ও ${arr[arr.length - 1]}`;
        const joinEn = (arr: string[]) =>
          arr.length <= 1 ? arr[0] || '' : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`;

        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
                closeDialog();
              }
            }}
            className="fixed modal-above-nav z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Move to Trash?' : 'ট্র্যাশে নেবেন?'}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-4 animate-wallet-in"
            >
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn
                      ? `Delete ${targetFriend.name}?`
                      : `${targetFriend.name}-কে মুছে ফেলবেন?`}
                  </h3>
                  <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF] leading-relaxed">
                    {bnItems.length > 0
                      ? isEn
                        ? `Deleting ${targetFriend.name} will move ${joinEn(enItems)} to Trash. Everything can be restored from Trash for 30 days.`
                        : `${targetFriend.name}-কে মুছলে ${joinBn(bnItems)} ট্র্যাশে যাবে। সবকিছু ট্র্যাশ থেকে ৩০ দিন পর্যন্ত ফেরত আনা যাবে।`
                      : isEn
                        ? `${targetFriend.name} will be moved to Trash and can be restored for 30 days.`
                        : `${targetFriend.name}-কে ট্র্যাশে নেওয়া হবে এবং ৩০ দিন পর্যন্ত ফেরত আনা যাবে।`}
                  </p>
                </div>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="flex-1 wallet-btn-secondary text-sm"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteFriend(targetFriend.id);
                    setSelectedFriendId(null);
                    closeDialog();
                  }}
                  className="flex-1 min-h-[48px] rounded-[14px] bg-red-600 hover:bg-red-700 text-sm font-bold text-white"
                >
                  {isEn ? 'Move to Trash' : 'ট্র্যাশে নিন'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
