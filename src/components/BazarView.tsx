import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileText,
  FolderOpen,
  GripVertical,
  History,
  Image as ImageIcon,
  Plus,
  ShoppingBasket,
  SlidersHorizontal,
  Star,
  Store,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  BazarFinishedTrip,
  BazarLeftoverAction,
  BazarListItem,
  BazarPurchaseRecord,
  BazarSavedTemplate,
  BazarTripBudget,
  BazarUnit,
  CashAccountId,
  CashOrReserveAccountId,
  HisabData,
} from '../types';
import {
  computeAccountBalances,
  formatBengaliDate,
  formatBengaliMonthYear,
  formatDigits,
  formatPercent,
  formatTaka,
  getAccountLabel,
  getBazarExtraDebtSummary,
  getCurrentMonthKey,
  getMonthKeyFromDate,
  getPrevMonthKey,
} from '../utils/bengali';
import {
  BazarSearchCandidate,
  convertBazarQty,
  formatAccumulatedQty,
  getBazarNodeName,
  getBazarUnitLabel,
  makeBazarItemKey,
  matchesBazarQuery,
  resolveBazarCatalog,
} from '../utils/bazarCatalog';
import { getBazarNodeEmoji } from '../utils/emoji';
import {
  BazarAddEditModal,
  BazarSearchBar,
  HighlightedText,
} from './BazarSearchAndAdd';
import { BazarSmartRow } from './BazarSmartAddCard';
import {
  BazarBudgetModal,
  BazarDeleteTripConfirmModal,
  BazarFinishTripModal,
  BazarGroupPayModal,
  BazarItemDetailModal,
  BazarTemplatesModal,
  BazarTickModal,
} from './BazarTrackingModals';

interface BazarViewProps {
  data: HisabData;
  onAddItem: (
    item: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>
  ) => void;
  onUpdateItem: (
    id: string,
    updates: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>
  ) => void;
  onMoveItemShop: (id: string, targetShopName?: string) => void;
  onDeleteItem: (id: string) => void;
  onMarkItemBought: (payload: {
    itemId: string;
    actualQty: number;
    actualUnit: BazarUnit;
    actualTotalPrice: number;
    pricePerUnit: number;
    shopName?: string;
  }) => void;
  onGroupPayShop: (payload: {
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
  onUnmarkItemBought: (itemId: string) => void;
  onToggleFavorite: (itemKey: string) => void;
  onSaveBudget: (
    tripBudget: BazarTripBudget,
    monthKey: string,
    monthlyBudget: number
  ) => void;
  onFinishTrip: (params: {
    account: CashOrReserveAccountId;
    date: string;
    recordMode: 'single' | 'per_category';
    leftoverAction?: BazarLeftoverAction;
    leftoverReturnedAmount?: number;
    leftoverKeptAmount?: number;
    returnAccount?: CashOrReserveAccountId;
    extraPaidAccount?: CashOrReserveAccountId;
  }) => void;
  onDeleteFinishedTrip: (tripId: string) => void;
  onSaveTemplate: (name: string) => void;
  onLoadTemplate: (tpl: BazarSavedTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  onSaveCustomNode: (input: {
    level: 1 | 2 | 3;
    l1Id?: string;
    l2Id?: string;
    nameBn: string;
    nameEn: string;
    defaultUnit?: BazarUnit;
    isService?: boolean;
  }) => { id: string; l1Id?: string; l2Id?: string };
  onRenameNode: (nodeId: string, nameBn: string, nameEn: string) => void;
  onToggleHideNode: (nodeId: string) => void;
  onOpenReportImage?: () => void;
  onOpenReportPdf?: () => void;
  onNotify: (msg: string) => void;
  embeddedMode?: boolean;
}

export const BazarView: React.FC<BazarViewProps> = ({
  data,
  onAddItem,
  onUpdateItem,
  onMoveItemShop,
  onDeleteItem,
  onMarkItemBought,
  onGroupPayShop,
  onUnmarkItemBought,
  onToggleFavorite,
  onSaveBudget,
  onFinishTrip,
  onDeleteFinishedTrip,
  onSaveTemplate,
  onLoadTemplate,
  onDeleteTemplate,
  onSaveCustomNode,
  onRenameNode,
  onToggleHideNode,
  onOpenReportImage,
  onOpenReportPdf,
  onNotify,
  embeddedMode = false,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const allowPayingFromReserve = Boolean(data.settings.allowPayingFromReserve);
  const currentMonth = getCurrentMonthKey();

  const [subTab, setSubTab] = useState<'list' | 'analytics' | 'history'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [analyticsMonth, setAnalyticsMonth] = useState(currentMonth);
  const [analyticsL1Filter, setAnalyticsL1Filter] = useState<string>('all');
  const [expandedAnalyticsL1, setExpandedAnalyticsL1] = useState<string | null>(null);
  const [historyMonthFilter, setHistoryMonthFilter] = useState<string>('all');

  const [collapsedShops, setCollapsedShops] = useState<Record<string, boolean>>({});
  const [expandedTrips, setExpandedTrips] = useState<Record<string, boolean>>({});
  const [selectedByShop, setSelectedByShop] = useState<Record<string, string[]>>({});
  const [draggingItem, setDraggingItem] = useState<{
    id: string;
    fromShopKey: string;
  } | null>(null);
  const [dropTargetShopKey, setDropTargetShopKey] = useState<string | null>(null);
  const [quickMoveTarget, setQuickMoveTarget] = useState<BazarListItem | null>(null);

  // Modals
  const [addModalState, setAddModalState] = useState<{
    open: boolean;
    editItem: BazarListItem | null;
    prefillName?: string;
  }>({ open: false, editItem: null });
  const [tickTarget, setTickTarget] = useState<BazarListItem | null>(null);
  const [groupPayTarget, setGroupPayTarget] = useState<{
    shopKey: string;
    shopName: string;
    items: BazarListItem[];
    preselectedIds?: string[];
  } | null>(null);
  const [detailTarget, setDetailTarget] = useState<{
    key: string;
    title: string;
  } | null>(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [deleteTripTarget, setDeleteTripTarget] =
    useState<BazarFinishedTrip | null>(null);

  const isAnyBazarModalOpen =
    addModalState.open ||
    Boolean(tickTarget) ||
    Boolean(groupPayTarget) ||
    Boolean(detailTarget) ||
    budgetModalOpen ||
    finishModalOpen ||
    templatesModalOpen ||
    Boolean(deleteTripTarget);

  const closeTopBazarModal = useCallback(() => {
    if (deleteTripTarget) {
      setDeleteTripTarget(null);
      return;
    }
    if (tickTarget) {
      setTickTarget(null);
      return;
    }
    if (groupPayTarget) {
      setGroupPayTarget(null);
      return;
    }
    if (detailTarget) {
      setDetailTarget(null);
      return;
    }
    if (addModalState.open) {
      setAddModalState({ open: false, editItem: null });
      return;
    }
    if (finishModalOpen) {
      setFinishModalOpen(false);
      return;
    }
    if (templatesModalOpen) {
      setTemplatesModalOpen(false);
      return;
    }
    if (budgetModalOpen) {
      setBudgetModalOpen(false);
      return;
    }
  }, [
    deleteTripTarget,
    tickTarget,
    groupPayTarget,
    detailTarget,
    addModalState.open,
    finishModalOpen,
    templatesModalOpen,
    budgetModalOpen,
  ]);

  useDialogBackAndCooldown(isAnyBazarModalOpen, closeTopBazarModal);

  // Swipe-left delete state
  const touchStartXRef = useRef<{ id: string; x: number } | null>(null);
  const [swipedId, setSwipedId] = useState<string | null>(null);

  const catalog = useMemo(
    () => resolveBazarCatalog(data.bazarCustomNodes, false),
    [data.bazarCustomNodes]
  );
  const fullCatalog = useMemo(
    () => resolveBazarCatalog(data.bazarCustomNodes, true),
    [data.bazarCustomNodes]
  );

  const balances = useMemo(() => computeAccountBalances(data), [data]);

  const orderedList = useMemo(
    () =>
      [...(data.bazarList || [])].sort(
        (a, b) => a.order - b.order || a.createdAt - b.createdAt
      ),
    [data.bazarList]
  );

  // Remembered shop names from active list, item metadata, purchase log & trip history
  const rememberedShops = useMemo(() => {
    const counts = new Map<string, number>();
    const bump = (s?: string) => {
      const clean = s?.trim();
      if (!clean) return;
      counts.set(clean, (counts.get(clean) || 0) + 1);
    };
    for (const it of data.bazarList || []) bump(it.shopName);
    for (const m of Object.values(data.bazarItemMeta || {})) bump(m.lastShop);
    for (const r of data.bazarPurchaseLog || []) bump(r.shopName);
    for (const t of data.bazarHistory || []) {
      for (const it of t.items) bump(it.shopName);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  }, [data.bazarList, data.bazarItemMeta, data.bazarPurchaseLog, data.bazarHistory]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return orderedList;
    return orderedList.filter((item) => {
      const l1 = catalog.l1Map.get(item.l1Id);
      const l2 = catalog.l2Map.get(item.l2Id);
      const l3 = item.catalogId ? catalog.l3Map.get(item.catalogId) : undefined;
      return matchesBazarQuery(
        [
          item.name,
          item.nameBn,
          item.nameEn,
          item.varietyNote,
          item.shopName,
          item.note,
          l1?.nameBn,
          l1?.nameEn,
          l2?.nameBn,
          l2?.nameEn,
          ...(l3?.aliases || []),
        ],
        q
      );
    });
  }, [orderedList, searchQuery, catalog]);

  const allUnticked = useMemo(
    () => orderedList.filter((i) => !i.bought),
    [orderedList]
  );
  const allBought = useMemo(
    () => orderedList.filter((i) => i.bought),
    [orderedList]
  );

  const OTHER_SHOP_KEY = '__other__';

  // Group all filtered items by Shop ("দোকান অনুযায়ী"), keeping "অন্যান্য দোকান" at bottom
  const shopGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        shopKey: string;
        shopName: string;
        displayName: string;
        unpaidItems: BazarListItem[];
        boughtItems: BazarListItem[];
        totalCount: number;
        plannedTotal: number;
        paidTotal: number;
      }
    >();

    for (const item of filteredList) {
      const cleanShop = item.shopName?.trim() || '';
      const shopKey = cleanShop || OTHER_SHOP_KEY;
      let grp = map.get(shopKey);
      if (!grp) {
        grp = {
          shopKey,
          shopName: cleanShop,
          displayName: cleanShop || (isEn ? 'Other Shops' : 'অন্যান্য দোকান'),
          unpaidItems: [],
          boughtItems: [],
          totalCount: 0,
          plannedTotal: 0,
          paidTotal: 0,
        };
        map.set(shopKey, grp);
      }
      grp.totalCount++;
      if (item.bought) {
        grp.boughtItems.push(item);
        grp.paidTotal += item.actualTotalPrice || 0;
      } else {
        grp.unpaidItems.push(item);
        if (item.estimatedPrice && item.estimatedPrice > 0) {
          grp.plannedTotal += item.estimatedPrice;
        } else {
          const key = makeBazarItemKey(item);
          const meta = data.bazarItemMeta?.[key];
          if (meta?.lastPricePerUnit) {
            grp.plannedTotal += meta.lastPricePerUnit * item.plannedQty;
          }
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.shopKey === OTHER_SHOP_KEY) return 1;
      if (b.shopKey === OTHER_SHOP_KEY) return -1;
      if (a.unpaidItems.length > 0 && b.unpaidItems.length === 0) return -1;
      if (a.unpaidItems.length === 0 && b.unpaidItems.length > 0) return 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [filteredList, data.bazarItemMeta, isEn]);

  // Subtotals & Budget Math
  const boughtTotal = useMemo(
    () =>
      Math.round(
        allBought.reduce((s, i) => s + (i.actualTotalPrice || 0), 0) * 100
      ) / 100,
    [allBought]
  );

  const untickedEstimate = useMemo(() => {
    let sum = 0;
    for (const item of allUnticked) {
      if (item.estimatedPrice && item.estimatedPrice > 0) {
        sum += item.estimatedPrice;
      } else {
        const key = makeBazarItemKey(item);
        const meta = data.bazarItemMeta?.[key];
        if (meta?.lastPricePerUnit) {
          sum += meta.lastPricePerUnit * item.plannedQty;
        }
      }
    }
    return Math.round(sum * 100) / 100;
  }, [allUnticked, data.bazarItemMeta]);

  const totalEstimatedAll = Math.round((boughtTotal + untickedEstimate) * 100) / 100;

  const tripBudget = data.bazarBudget?.tripBudget || 0;
  const budgetRemaining = tripBudget - boughtTotal;
  const budgetPct = tripBudget > 0 ? (boughtTotal / tripBudget) * 100 : 0;
  const budgetSourceType = data.bazarBudget?.sourceType || 'home_budget';
  const budgetFromWhom = (data.bazarBudget?.fromWhom || 'বাড়ি').trim() || 'বাড়ি';

  // Exceeded per-category budget alerts
  const exceededCategoryAlerts = useMemo(() => {
    const caps = data.bazarBudget?.categoryBudgets || {};
    const spentByL1: Record<string, number> = {};
    for (const it of orderedList) {
      if (it.bought) {
        spentByL1[it.l1Id] = (spentByL1[it.l1Id] || 0) + (it.actualTotalPrice || 0);
      }
    }
    const alerts: { l1Id: string; name: string; spent: number; cap: number }[] = [];
    for (const [l1Id, cap] of Object.entries(caps)) {
      if (cap > 0 && (spentByL1[l1Id] || 0) > cap) {
        alerts.push({
          l1Id,
          name: getBazarNodeName(catalog.l1Map.get(l1Id), lang, l1Id),
          spent: Math.round((spentByL1[l1Id] || 0) * 100) / 100,
          cap,
        });
      }
    }
    return alerts;
  }, [orderedList, data.bazarBudget?.categoryBudgets, catalog.l1Map, lang]);

  // Historical suggestions
  const lastTripSpent = useMemo(() => {
    const sorted = [...(data.bazarHistory || [])].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
    );
    return sorted[0]?.totalSpent ?? null;
  }, [data.bazarHistory]);

  const avg3TripsSpent = useMemo(() => {
    const sorted = [...(data.bazarHistory || [])]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
      .slice(0, 3);
    if (sorted.length === 0) return null;
    return (
      Math.round(
        (sorted.reduce((s, t) => s + t.totalSpent, 0) / sorted.length) * 100
      ) / 100
    );
  }, [data.bazarHistory]);

  // Current month finished trips + active bought
  const thisMonthTrips = useMemo(
    () =>
      (data.bazarHistory || []).filter(
        (t) => getMonthKeyFromDate(t.date) === currentMonth
      ),
    [data.bazarHistory, currentMonth]
  );
  const thisMonthHistorySpent = useMemo(
    () => thisMonthTrips.reduce((s, t) => s + t.totalSpent, 0),
    [thisMonthTrips]
  );
  const thisMonthCombinedSpent = Math.round((thisMonthHistorySpent + boughtTotal) * 100) / 100;
  const currentMonthlyBudget = data.bazarMonthlyBudgets?.[currentMonth] || 0;
  const currentMonthlyPct =
    currentMonthlyBudget > 0
      ? (thisMonthCombinedSpent / currentMonthlyBudget) * 100
      : 0;

  // Analytics & Purchase Log for selected analyticsMonth
  const analyticsData = useMemo(() => {
    const prevM = getPrevMonthKey(analyticsMonth);
    const logs = data.bazarPurchaseLog || [];

    const monthLogsAll = logs.filter((r) => getMonthKeyFromDate(r.date) === analyticsMonth);
    const prevLogsAll = logs.filter((r) => getMonthKeyFromDate(r.date) === prevM);

    const monthLogs = monthLogsAll.filter((r) => {
      if (analyticsL1Filter !== 'all' && r.l1Id !== analyticsL1Filter) return false;
      if (searchQuery.trim()) {
        const l1 = catalog.l1Map.get(r.l1Id);
        const l2 = catalog.l2Map.get(r.l2Id);
        return matchesBazarQuery(
          [r.name, r.nameBn, r.nameEn, r.varietyNote, r.shopName, l1?.nameBn, l1?.nameEn, l2?.nameBn, l2?.nameEn],
          searchQuery
        );
      }
      return true;
    });

    const totalSpent = monthLogsAll.reduce((s, r) => s + r.totalPrice, 0);
    const prevTotalSpent = prevLogsAll.reduce((s, r) => s + r.totalPrice, 0);
    const tripsCount = (data.bazarHistory || []).filter(
      (t) => getMonthKeyFromDate(t.date) === analyticsMonth
    ).length;

    // L1 & L2 breakdown
    const byL1 = new Map<
      string,
      { l1Id: string; spent: number; byL2: Map<string, number> }
    >();
    for (const r of monthLogsAll) {
      let cur = byL1.get(r.l1Id);
      if (!cur) {
        cur = { l1Id: r.l1Id, spent: 0, byL2: new Map() };
        byL1.set(r.l1Id, cur);
      }
      cur.spent += r.totalPrice;
      cur.byL2.set(r.l2Id, (cur.byL2.get(r.l2Id) || 0) + r.totalPrice);
    }
    const categoryBreakdown = Array.from(byL1.values()).sort(
      (a, b) => b.spent - a.spent
    );

    // Per-item rollup
    const byItem = new Map<
      string,
      {
        itemKey: string;
        title: string;
        totalSpent: number;
        count: number;
        records: { quantity: number; unit: BazarUnit }[];
      }
    >();
    for (const r of monthLogsAll) {
      const title = isEn ? r.nameEn || r.name : r.nameBn || r.name;
      const existing = byItem.get(r.itemKey) || {
        itemKey: r.itemKey,
        title,
        totalSpent: 0,
        count: 0,
        records: [],
      };
      existing.totalSpent += r.totalPrice;
      existing.count += 1;
      existing.records.push({ quantity: r.quantity, unit: r.unit });
      byItem.set(r.itemKey, existing);
    }
    const itemStats = Array.from(byItem.values());
    const topExpensive = [...itemStats]
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 5);
    const mostFrequent = [...itemStats]
      .sort((a, b) => b.count - a.count || b.totalSpent - a.totalSpent)
      .slice(0, 5);

    // Shop-wise breakdown for analyticsMonth
    const byShop = new Map<
      string,
      { shopName: string; spent: number; count: number; dates: Set<string> }
    >();
    for (const r of monthLogsAll) {
      const sName = r.shopName?.trim() || (isEn ? 'Other Shops' : 'অন্যান্য দোকান');
      const cur = byShop.get(sName) || {
        shopName: sName,
        spent: 0,
        count: 0,
        dates: new Set<string>(),
      };
      cur.spent += r.totalPrice;
      cur.count += 1;
      cur.dates.add(r.date);
      byShop.set(sName, cur);
    }
    const shopBreakdown = Array.from(byShop.values())
      .map((s) => ({
        shopName: s.shopName,
        spent: Math.round(s.spent * 100) / 100,
        itemCount: s.count,
        visitCount: s.dates.size,
      }))
      .sort((a, b) => b.spent - a.spent);
    const mostUsedShops = [...shopBreakdown]
      .sort((a, b) => b.visitCount - a.visitCount || b.itemCount - a.itemCount || b.spent - a.spent)
      .slice(0, 5);

    const sortedLogs = [...monthLogs].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
    );

    return {
      totalSpent: Math.round(totalSpent * 100) / 100,
      prevTotalSpent: Math.round(prevTotalSpent * 100) / 100,
      tripsCount,
      categoryBreakdown,
      topExpensive,
      mostFrequent,
      shopBreakdown,
      mostUsedShops,
      itemStats: [...itemStats].sort((a, b) => b.totalSpent - a.totalSpent),
      sortedLogs,
    };
  }, [
    data.bazarPurchaseLog,
    data.bazarHistory,
    analyticsMonth,
    analyticsL1Filter,
    searchQuery,
    catalog,
    isEn,
  ]);

  // Filtered Trip History & Monthly History Summary
  const historyMonths = useMemo(() => {
    const set = new Set<string>();
    for (const t of data.bazarHistory || []) {
      set.add(getMonthKeyFromDate(t.date));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data.bazarHistory]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim();
    const sorted = [...(data.bazarHistory || [])].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
    );
    return sorted.filter((trip) => {
      if (
        historyMonthFilter !== 'all' &&
        getMonthKeyFromDate(trip.date) !== historyMonthFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        matchesBazarQuery([trip.fromWhom, trip.note], q) ||
        trip.items.some((it) => {
          const l1 = catalog.l1Map.get(it.l1Id);
          const l2 = catalog.l2Map.get(it.l2Id);
          return matchesBazarQuery(
            [
              it.name,
              it.nameBn,
              it.nameEn,
              it.varietyNote,
              it.shopName,
              l1?.nameBn,
              l1?.nameEn,
              l2?.nameBn,
              l2?.nameEn,
            ],
            q
          );
        })
      );
    });
  }, [data.bazarHistory, historyMonthFilter, searchQuery, catalog]);

  const historySummary = useMemo(() => {
    let totalSpent = 0;
    let returned = 0;
    let kept = 0;
    let extraPaid = 0;
    let receivedBack = 0;
    let writtenOff = 0;
    for (const trip of filteredHistory) {
      totalSpent += trip.totalSpent;
      returned += trip.leftoverReturnedAmount || 0;
      kept += trip.leftoverKeptAmount || 0;
      extraPaid += trip.extraAmount || 0;
      if (trip.linkedDebtTxId) {
        const tx = data.debtTransactions.find((d) => d.id === trip.linkedDebtTxId);
        if (tx) {
          const sum = getBazarExtraDebtSummary(tx);
          receivedBack += sum.received;
          writtenOff += sum.writtenOff;
        }
      }
    }
    return {
      tripsCount: filteredHistory.length,
      totalSpent: Math.round(totalSpent * 100) / 100,
      returned: Math.round(returned * 100) / 100,
      kept: Math.round(kept * 100) / 100,
      extraPaid: Math.round(extraPaid * 100) / 100,
      receivedBack: Math.round(receivedBack * 100) / 100,
      writtenOff: Math.round(writtenOff * 100) / 100,
    };
  }, [filteredHistory, data.debtTransactions]);

  const handleQuickAddCandidate = (cand: BazarSearchCandidate, qty: number) => {
    const meta = data.bazarItemMeta?.[cand.itemKey];
    const unit = meta?.lastUnit || cand.l3.defaultUnit;
    const estPrice =
      meta?.lastPricePerUnit && meta.lastPricePerUnit > 0
        ? Math.round(meta.lastPricePerUnit * qty)
        : meta?.lastPrice && meta.lastQty
          ? Math.round((meta.lastPrice / meta.lastQty) * qty)
          : undefined;
    onAddItem({
      catalogId: cand.l3.id,
      l1Id: cand.l3.l1Id,
      l2Id: cand.l3.l2Id,
      name: getBazarNodeName(cand.l3, lang),
      nameBn: cand.l3.nameBn,
      nameEn: cand.l3.nameEn,
      plannedQty: Math.round(qty * 1000) / 1000,
      unit,
      estimatedPrice: estPrice,
      shopName: meta?.lastShop || undefined,
    });
  };

  // Smart add: rows come from text like "kacha morich 250 gm" after the user has checked the preview.
  const handleSmartAddRows = (rows: BazarSmartRow[]) => {
    const customL2 =
      catalog.l2.find((n) => n.l1Id === 'others')?.id ?? 'other_general';
    for (const row of rows) {
      const qty = Math.round(row.qty * 1000) / 1000;
      if (row.candidate) {
        const cand = row.candidate;
        const meta = data.bazarItemMeta?.[cand.itemKey];
        let estPrice = row.price;
        if (estPrice === undefined && meta?.lastPricePerUnit && meta.lastPricePerUnit > 0 && meta.lastUnit) {
          const inMetaUnit = convertBazarQty(qty, row.unit, meta.lastUnit);
          if (inMetaUnit !== null) estPrice = Math.round(meta.lastPricePerUnit * inMetaUnit);
        }
        onAddItem({
          catalogId: cand.l3.id,
          l1Id: cand.l3.l1Id,
          l2Id: cand.l3.l2Id,
          name: getBazarNodeName(cand.l3, lang),
          nameBn: cand.l3.nameBn,
          nameEn: cand.l3.nameEn,
          plannedQty: qty,
          unit: row.unit,
          estimatedPrice: estPrice,
          shopName: meta?.lastShop || undefined,
        });
      } else {
        onAddItem({
          l1Id: 'others',
          l2Id: customL2,
          name: row.name,
          plannedQty: qty,
          unit: row.unit,
          estimatedPrice: row.price,
        });
      }
    }
  };

  const getLastPurchaseForItem = (item: BazarListItem): BazarPurchaseRecord | undefined => {
    const key = makeBazarItemKey(item);
    return [...(data.bazarPurchaseLog || [])]
      .filter((r) => r.itemKey === key && r.listItemId !== item.id)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)[0];
  };

  const openDetailForItem = (itemKey: string, title: string) => {
    setDetailTarget({ key: itemKey, title });
  };

  const selectedDetailRecords = useMemo(() => {
    if (!detailTarget) return [];
    return (data.bazarPurchaseLog || []).filter(
      (r) => r.itemKey === detailTarget.key
    );
  }, [data.bazarPurchaseLog, detailTarget]);

  const nextAnalyticsMonth = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-4">
      {/* Header & Sub-navigation */}
      {!embeddedMode && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center shrink-0">
              <ShoppingBasket className="w-4 h-4" />
            </div>
            <h1 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Bazar' : 'বাজার'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenReportImage && (
              <button
                type="button"
                onClick={onOpenReportImage}
                className="min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-[#211421] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536] inline-flex items-center gap-1 shrink-0"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                <span>{isEn ? 'Report' : 'রিপোর্ট'}</span>
              </button>
            )}
            {onOpenReportPdf && (
              <button
                type="button"
                onClick={onOpenReportPdf}
                aria-label={isEn ? 'Create PDF' : 'PDF তৈরি করুন'}
                className="min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-[#211421] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536] inline-flex items-center gap-1 shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                <span>PDF</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="segmented-track" role="tablist">
        {(
          [
            { id: 'list', labelBn: 'লিস্ট', labelEn: 'List' },
            { id: 'analytics', labelBn: 'হিসাব ও মূল্য', labelEn: 'Log & Stats' },
            { id: 'history', labelBn: 'ইতিহাস', labelEn: 'History' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            onClick={() => setSubTab(t.id)}
            className={`segmented-btn ${
              subTab === t.id ? 'segmented-btn-active-pink' : ''
            }`}
          >
            {isEn ? t.labelEn : t.labelBn}
          </button>
        ))}
      </div>

      {/* Always-Visible Fast Search Bar */}
      <BazarSearchBar
        query={searchQuery}
        onQueryChange={setSearchQuery}
        lang={lang}
        catalog={catalog}
        bazarList={orderedList}
        bazarItemMeta={data.bazarItemMeta || {}}
        onQuickAddCandidate={handleQuickAddCandidate}
        onOpenCustomAdd={(prefill) =>
          setAddModalState({ open: true, editItem: null, prefillName: prefill })
        }
        onToggleFavorite={onToggleFavorite}
        onSmartAdd={handleSmartAddRows}
      />

      {/* ===================================================================== */}
      {/* SUB-TAB 1: ACTIVE SHOPPING LIST & BUDGET */}
      {/* ===================================================================== */}
      {subTab === 'list' && (
        <div className="space-y-4">
          {/* Bazar Budget Card ("বাজারের বাজেট / নিয়ে যাওয়া টাকা") */}
          <section className="wallet-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                  <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Bazar Budget' : 'বাজারের বাজেট'}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                      budgetSourceType === 'home_budget'
                        ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94]'
                        : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300'
                    }`}
                  >
                    {budgetSourceType === 'home_budget'
                      ? isEn
                        ? `Home: ${budgetFromWhom}`
                        : `বাড়ির বাজেট: ${budgetFromWhom}`
                      : isEn
                        ? `Own: ${getAccountLabel(data.bazarBudget?.account || 'cash', lang)}`
                        : `নিজের: ${getAccountLabel(data.bazarBudget?.account || 'cash', lang)}`}
                  </span>
                  {data.bazarBudget?.note && (
                    <span className="text-xs text-[#7A8190] dark:text-slate-400 truncate">
                      · {data.bazarBudget.note}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#7A8190] dark:text-slate-400 mt-0.5">
                  {budgetSourceType === 'home_budget'
                    ? isEn
                      ? 'Separate from your personal balance & daily expenses'
                      : 'মূল ব্যালেন্স বা দৈনিক খরচের সাথে যুক্ত নয়'
                    : isEn
                      ? 'Deducts from your chosen account when finishing trip'
                      : 'বাজার শেষে নিজের অ্যাকাউন্ট থেকে খরচ হবে'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setBudgetModalOpen(true)}
                className="min-h-[36px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536] flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  {tripBudget > 0
                    ? isEn
                      ? 'Edit'
                      : 'পরিবর্তন'
                    : isEn
                      ? 'Set Budget'
                      : 'বাজেট দিন'}
                </span>
              </button>
            </div>

            {tripBudget === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span className="tabular-nums">
                  {isEn
                    ? `Bought: ${formatTaka(boughtTotal, { lang })} · Est. total: ${formatTaka(totalEstimatedAll, { lang })}`
                    : `কেনা হয়েছে: ${formatTaka(boughtTotal, { lang })} · আনুমানিক মোট: ${formatTaka(totalEstimatedAll, { lang })}`}
                </span>
                {lastTripSpent !== null && lastTripSpent > 0 && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {isEn
                      ? `Last trip: ${formatTaka(lastTripSpent, { lang })}`
                      : `গত বাজার: ${formatTaka(lastTripSpent, { lang })}`}
                  </span>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">
                      {isEn ? 'Budget' : 'নিয়ে যাওয়া'}
                    </p>
                    <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatTaka(tripBudget, { lang })}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">
                      {isEn ? 'Spent' : 'খরচ হয়েছে'}
                    </p>
                    <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatTaka(boughtTotal, { lang })}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">
                      {budgetRemaining < 0
                        ? isEn
                          ? 'Exceeded'
                          : 'বেশি গেছে'
                        : isEn
                          ? 'Remaining'
                          : 'বাকি আছে'}
                    </p>
                    <p
                      className={`font-bold mt-0.5 ${
                        budgetRemaining < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatTaka(Math.abs(budgetRemaining), { lang })}
                    </p>
                  </div>
                </div>

                {/* Progress Bar: <80% Green, 80-99% Orange, >=100% Red */}
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      budgetPct >= 100
                        ? 'bg-red-600 dark:bg-red-500'
                        : budgetPct >= 80
                          ? 'bg-amber-500'
                          : 'bg-emerald-600 dark:bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, budgetPct))}%` }}
                  />
                </div>

                {budgetPct >= 100 && (
                  <p className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5 tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isEn
                        ? `Budget exceeded by ${formatTaka(boughtTotal - tripBudget, { lang })}`
                        : `বাজেট ছাড়িয়ে গেছে ${formatTaka(boughtTotal - tripBudget, { lang })} বেশি`}
                    </span>
                  </p>
                )}

                {untickedEstimate > 0 && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {isEn
                      ? `Remaining list est. ${formatTaka(untickedEstimate, { lang })}, cash left ${formatTaka(budgetRemaining, { lang })}`
                      : `বাকি লিস্টের আনুমানিক খরচ ${formatTaka(untickedEstimate, { lang })}, হাতে আছে ${formatTaka(budgetRemaining, { lang })}`}
                  </p>
                )}

                {exceededCategoryAlerts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {exceededCategoryAlerts.map((al) => (
                      <span
                        key={al.l1Id}
                        className="px-2 py-0.5 rounded-lg bg-red-500/10 text-red-700 dark:text-red-300 text-[11px] font-semibold tabular-nums"
                      >
                        {al.name}: {formatTaka(al.spent, { lang })} / {formatTaka(al.cap, { lang })}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Optional Monthly Bazar Budget Tracker */}
            {currentMonthlyBudget > 0 && (
              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {isEn
                      ? `Monthly Bazar (${formatDigits(thisMonthTrips.length, lang)} trips):`
                      : `এই মাসে বাজার (${formatDigits(thisMonthTrips.length, lang)}টি):`}
                  </span>
                  <span
                    className={`font-bold ${
                      currentMonthlyPct >= 100
                        ? 'text-red-600 dark:text-red-400'
                        : currentMonthlyPct >= 80
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {formatTaka(thisMonthCombinedSpent, { lang })} /{' '}
                    {formatTaka(currentMonthlyBudget, { lang })} (
                    {formatPercent(currentMonthlyPct, lang)})
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      currentMonthlyPct >= 100
                        ? 'bg-[#E8590C]'
                        : currentMonthlyPct >= 80
                          ? 'bg-[#F5A524]'
                          : 'bg-[#E2136E]'
                    }`}
                    style={{ width: `${Math.min(100, currentMonthlyPct)}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Action Buttons Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAddModalState({ open: true, editItem: null })}
              className="min-h-[44px] px-4 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-sm font-semibold flex items-center gap-1.5 shadow-[0_4px_14px_rgba(226,19,110,0.25)] active:scale-[0.98] transition-transform"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'Add Item' : 'আইটেম যোগ করুন'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTemplatesModalOpen(true)}
              className="min-h-[44px] px-3.5 rounded-[14px] border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536] flex items-center gap-1.5"
            >
              <FolderOpen className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
              <span>{isEn ? 'Templates & Share' : 'টেমপ্লেট ও শেয়ার'}</span>
            </button>
          </div>

          {/* Empty State */}
          {orderedList.length === 0 ? (
            <div className="wallet-card p-8 text-center space-y-3">
              <svg
                width="56"
                height="56"
                viewBox="0 0 56 56"
                fill="none"
                aria-hidden="true"
                className="mx-auto text-[#E2136E]/35 dark:text-[#FF4D94]/35"
              >
                <path
                  d="M12 22h32l-3.5 21a3 3 0 0 1-3 2.5H18.5a3 3 0 0 1-3-2.5L12 22Z"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 22h38M20 22l5-10M36 22l-5-10M23 30v8M28 30v8M33 30v8"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Your Bazar list is empty' : 'বাজারের লিস্ট এখনো খালি'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isEn
                    ? 'Search above to add items in one tap, or load a saved template.'
                    : 'উপরে সার্চ করে এক ট্যাপে যোগ করুন বা টেমপ্লেট নিন।'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplatesModalOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-[#E2136E]/35 text-[#E2136E] dark:text-[#FF4D94] text-xs font-bold hover:bg-[#FDE7F1]/50 dark:hover:bg-[#E2136E]/10"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{isEn ? 'Load Template' : 'টেমপ্লেট লোড করুন'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Active List Grouped by Shop ("দোকান অনুযায়ী") */}
              {shopGroups.length === 0 && searchQuery.trim() ? (
                <div className="wallet-card p-6 text-center text-sm text-[#7A8190]">
                  {isEn ? 'No matching items in list' : 'লিস্টে মিল আছে এমন কোনো আইটেম নেই'}
                </div>
              ) : (
                <div className="space-y-3">
                  {shopGroups.map((group) => {
                    const isCollapsed = Boolean(collapsedShops[group.shopKey]);
                    const unpaidIds = group.unpaidItems.map((it) => it.id);
                    const selectedSet = new Set(selectedByShop[group.shopKey] || []);
                    const selectedUnpaidCount = unpaidIds.filter((id) =>
                      selectedSet.has(id)
                    ).length;
                    const allSelected =
                      unpaidIds.length > 0 && selectedUnpaidCount === unpaidIds.length;
                    const isDropHere =
                      draggingItem !== null &&
                      draggingItem.fromShopKey !== group.shopKey &&
                      dropTargetShopKey === group.shopKey;

                    const toggleGroupCheckbox = () => {
                      if (unpaidIds.length === 0) return;
                      setSelectedByShop((prev) => ({
                        ...prev,
                        [group.shopKey]: allSelected ? [] : unpaidIds,
                      }));
                    };

                    const toggleItemSelect = (itemId: string) => {
                      setSelectedByShop((prev) => {
                        const cur = new Set(prev[group.shopKey] || []);
                        if (cur.has(itemId)) cur.delete(itemId);
                        else cur.add(itemId);
                        return { ...prev, [group.shopKey]: Array.from(cur) };
                      });
                    };

                    return (
                      <section
                        key={group.shopKey}
                        data-shop-group-key={group.shopKey}
                        onDragOver={(e) => {
                          if (!draggingItem || draggingItem.fromShopKey === group.shopKey) return;
                          e.preventDefault();
                          setDropTargetShopKey(group.shopKey);
                        }}
                        onDragLeave={() => {
                          if (dropTargetShopKey === group.shopKey) {
                            setDropTargetShopKey(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const itemId = e.dataTransfer.getData('text/plain') || draggingItem?.id;
                          if (itemId && draggingItem?.fromShopKey !== group.shopKey) {
                            onMoveItemShop(
                              itemId,
                              group.shopKey === OTHER_SHOP_KEY ? undefined : group.shopName
                            );
                          }
                          setDraggingItem(null);
                          setDropTargetShopKey(null);
                        }}
                        className={`rounded-[18px] bg-white dark:bg-[#1C1923] border overflow-hidden transition-colors shadow-[0_4px_16px_rgba(226,19,110,0.06)] ${
                          isDropHere
                            ? 'border-[#E2136E] ring-2 ring-[#E2136E]/30'
                            : 'border-[#ECECF1] dark:border-[#2A2536]'
                        }`}
                      >
                        {/* Shop Group Header */}
                        <div className="px-3 py-3 bg-[#F6F6F8] dark:bg-[#121018]/80 border-b border-[#ECECF1] dark:border-[#2A2536] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {unpaidIds.length > 0 && (
                              <input
                                type="checkbox"
                                checked={allSelected}
                                onChange={toggleGroupCheckbox}
                                aria-label={
                                  isEn
                                    ? `Select all items in ${group.displayName}`
                                    : `${group.displayName}-এর সব আইটেম নির্বাচন`
                                }
                                className="w-5 h-5 accent-[#E2136E] shrink-0 rounded cursor-pointer"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedShops((p) => ({
                                  ...p,
                                  [group.shopKey]: !p[group.shopKey],
                                }))
                              }
                              className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                            >
                              <ChevronDown
                                className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                                  isCollapsed ? '-rotate-90' : ''
                                }`}
                              />
                              <Store className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                  {group.displayName}
                                </p>
                                <p className="text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums truncate">
                                  {formatDigits(group.totalCount, lang)}{' '}
                                  {isEn ? 'items' : 'টি'}
                                  {group.plannedTotal > 0
                                    ? ` · ${isEn ? 'Plan' : 'আনু.'} ${formatTaka(group.plannedTotal, { lang })}`
                                    : ''}
                                  {group.paidTotal > 0
                                    ? ` · ${isEn ? 'Paid' : 'পরিশোধিত'} ${formatTaka(group.paidTotal, { lang })}`
                                    : ''}
                                </p>
                              </div>
                            </button>
                          </div>

                          {unpaidIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setGroupPayTarget({
                                  shopKey: group.shopKey,
                                  shopName: group.shopName,
                                  items: group.unpaidItems,
                                  preselectedIds:
                                    selectedUnpaidCount > 0
                                      ? unpaidIds.filter((id) => selectedSet.has(id))
                                      : undefined,
                                })
                              }
                              className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums"
                            >
                              {selectedUnpaidCount > 0
                                ? isEn
                                  ? `Group Pay (${selectedUnpaidCount})`
                                  : `গ্রুপ পে (${formatDigits(selectedUnpaidCount, lang)})`
                                : isEn
                                  ? 'Group Pay'
                                  : 'গ্রুপ পে'}
                            </button>
                          )}
                        </div>

                        {!isCollapsed && (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {/* Unpaid items in this shop */}
                            {group.unpaidItems.map((item) => {
                              const itemKey = makeBazarItemKey(item);
                              const meta = data.bazarItemMeta?.[itemKey];
                              const displayName = isEn
                                ? item.nameEn || item.name
                                : item.nameBn || item.name;
                              const l1Name = getBazarNodeName(
                                catalog.l1Map.get(item.l1Id),
                                lang,
                                item.l1Id
                              );
                              const isSwiped = swipedId === item.id;
                              const isSelected = selectedSet.has(item.id);
                              const isDraggingThis = draggingItem?.id === item.id;

                              return (
                                <div
                                  key={item.id}
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', item.id);
                                    setDraggingItem({ id: item.id, fromShopKey: group.shopKey });
                                  }}
                                  onDragEnd={() => {
                                    setDraggingItem(null);
                                    setDropTargetShopKey(null);
                                  }}
                                  onTouchStart={(e) => {
                                    touchStartXRef.current = {
                                      id: item.id,
                                      x: e.touches[0].clientX,
                                    };
                                  }}
                                  onTouchMove={(e) => {
                                    if (
                                      draggingItem ||
                                      !touchStartXRef.current ||
                                      touchStartXRef.current.id !== item.id
                                    ) {
                                      return;
                                    }
                                    const dx =
                                      touchStartXRef.current.x -
                                      e.touches[0].clientX;
                                    if (dx > 45) setSwipedId(item.id);
                                    else if (dx < -25) setSwipedId(null);
                                  }}
                                  onTouchEnd={() => {
                                    touchStartXRef.current = null;
                                  }}
                                  className={`px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                                    isDraggingThis
                                      ? 'opacity-50 bg-[#FDE7F1]/70 dark:bg-[#E2136E]/12'
                                      : isSelected
                                        ? 'bg-[#FDE7F1]/50 dark:bg-[#E2136E]/10'
                                        : isSwiped
                                          ? 'bg-[#E8590C]/10'
                                          : 'hover:bg-[#F6F6F8]/70 dark:hover:bg-[#2A2536]/30'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    {/* Touch + pointer drag handle to drag between shop groups */}
                                    <button
                                      type="button"
                                      aria-label={
                                        isEn ? 'Drag to another shop' : 'অন্য দোকানে সরান'
                                      }
                                      onPointerDown={(e) => {
                                        e.stopPropagation();
                                        const startY = e.clientY;
                                        let moved = false;
                                        setDraggingItem({
                                          id: item.id,
                                          fromShopKey: group.shopKey,
                                        });
                                        const handleMove = (ev: PointerEvent) => {
                                          if (Math.abs(ev.clientY - startY) > 6) moved = true;
                                          const el = document.elementFromPoint(ev.clientX, ev.clientY);
                                          const target = el?.closest('[data-shop-group-key]');
                                          const targetKey = target?.getAttribute('data-shop-group-key') || null;
                                          setDropTargetShopKey(targetKey);
                                        };
                                        const handleUp = (ev: PointerEvent) => {
                                          window.removeEventListener('pointermove', handleMove);
                                          window.removeEventListener('pointerup', handleUp);
                                          window.removeEventListener('pointercancel', handleUp);
                                          const el = document.elementFromPoint(ev.clientX, ev.clientY);
                                          const target = el?.closest('[data-shop-group-key]');
                                          const targetKey = target?.getAttribute('data-shop-group-key');
                                          if (moved && targetKey && targetKey !== group.shopKey) {
                                            onMoveItemShop(
                                              item.id,
                                              targetKey === OTHER_SHOP_KEY ? undefined : targetKey
                                            );
                                          }
                                          setDraggingItem(null);
                                          setDropTargetShopKey(null);
                                        };
                                        window.addEventListener('pointermove', handleMove);
                                        window.addEventListener('pointerup', handleUp);
                                        window.addEventListener('pointercancel', handleUp);
                                      }}
                                      onClick={() => setQuickMoveTarget(item)}
                                      style={{ touchAction: 'none' }}
                                      className="min-h-[38px] min-w-[26px] flex items-center justify-center text-slate-400 hover:text-[#E2136E] cursor-grab active:cursor-grabbing shrink-0"
                                    >
                                      <GripVertical className="w-4 h-4" />
                                    </button>

                                    {/* Individual Tick-to-Buy button */}
                                    <button
                                      type="button"
                                      onClick={() => setTickTarget(item)}
                                      aria-label={
                                        isEn
                                          ? `Mark ${displayName} bought`
                                          : `${displayName} কেনা হয়েছে`
                                      }
                                      className="min-h-[42px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E2136E] dark:hover:text-[#FF4D94] shrink-0"
                                    >
                                      <span className="w-6 h-6 rounded-lg border-2 border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-center" />
                                    </button>

                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                        <span className="text-sm leading-none shrink-0" aria-hidden="true">
                                          {getBazarNodeEmoji(item.l1Id, item.l2Id, item.catalogId)}
                                        </span>
                                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                          <HighlightedText
                                            text={displayName}
                                            query={searchQuery}
                                          />
                                        </p>
                                        {item.varietyNote && (
                                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                            (
                                            <HighlightedText
                                              text={item.varietyNote}
                                              query={searchQuery}
                                            />
                                            )
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                                        <span className="font-medium text-slate-700 dark:text-slate-300">
                                          {formatDigits(item.plannedQty, lang)}{' '}
                                          {getBazarUnitLabel(item.unit, lang)}
                                        </span>
                                        {item.estimatedPrice ? (
                                          <span>
                                            · ~{formatTaka(item.estimatedPrice, { lang })}
                                          </span>
                                        ) : null}
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px]">
                                          {l1Name}
                                        </span>
                                        {item.note && (
                                          <span className="truncate">· {item.note}</span>
                                        )}
                                        {meta?.lastBoughtAt && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                openDetailForItem(itemKey, displayName)
                                              }
                                              className="text-[#E2136E] dark:text-[#FF4D94] hover:underline font-medium"
                                            >
                                              · {isEn ? 'Price history' : 'আগের দাম'}
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                  <div className="flex items-center gap-0.5 shrink-0">
                                    {isSwiped ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSwipedId(null);
                                          onDeleteItem(item.id);
                                        }}
                                        className="min-h-[38px] px-3 rounded-xl bg-[#E8590C] text-white text-xs font-semibold"
                                      >
                                        {isEn ? 'Delete' : 'মুছুন'}
                                      </button>
                                    ) : (
                                      <>
                                        {selectedUnpaidCount > 0 && (
                                          <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleItemSelect(item.id)}
                                            aria-label={isEn ? 'Select for group pay' : 'গ্রুপ পে-র জন্য নির্বাচন'}
                                            className="w-4 h-4 accent-[#E2136E] mr-1 cursor-pointer"
                                          />
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => onToggleFavorite(itemKey)}
                                          aria-label={isEn ? 'Favorite' : 'ফেভারিট'}
                                          className="min-h-[36px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-500"
                                        >
                                          <Star
                                            className={`w-3.5 h-3.5 ${
                                              meta?.favorite
                                                ? 'fill-amber-400 text-amber-500'
                                                : ''
                                            }`}
                                          />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setAddModalState({
                                              open: true,
                                              editItem: item,
                                            })
                                          }
                                          aria-label={isEn ? 'Edit' : 'এডিট'}
                                          className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-[#E2136E] dark:hover:text-[#FF4D94]"
                                        >
                                          <Edit3 className="w-4 h-4" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onDeleteItem(item.id)}
                                          aria-label={isEn ? 'Delete' : 'মুছুন'}
                                          className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}

                            {/* Bought items in this shop (struck-through) */}
                            {group.boughtItems.map((item) => {
                              const displayName = isEn
                                ? item.nameEn || item.name
                                : item.nameBn || item.name;
                              const qty = item.actualQty ?? item.plannedQty;
                              const u = item.actualUnit || item.unit;
                              const ppu = item.pricePerUnit || 0;
                              const tot = item.actualTotalPrice || 0;
                              const isService = item.l1Id === 'services' || u === 'service';

                              return (
                                <div
                                  key={item.id}
                                  className="px-3 py-2.5 flex items-center justify-between gap-2 bg-emerald-500/[0.04]"
                                >
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <button
                                      type="button"
                                      onClick={() => onUnmarkItemBought(item.id)}
                                      aria-label={isEn ? 'Uncheck' : 'অপরিশোধিত অবস্থায় ফেরান'}
                                      className="min-h-[40px] min-w-[40px] -ml-1 flex items-center justify-center rounded-xl shrink-0"
                                    >
                                      <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                                        <Check className="w-4 h-4" />
                                      </span>
                                    </button>

                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-sm leading-none shrink-0 opacity-75" aria-hidden="true">
                                          {getBazarNodeEmoji(item.l1Id, item.l2Id, item.catalogId)}
                                        </span>
                                        <p className="text-sm font-medium line-through text-slate-500 dark:text-slate-400 truncate">
                                          <HighlightedText
                                            text={displayName}
                                            query={searchQuery}
                                          />
                                          {item.varietyNote ? ` (${item.varietyNote})` : ''}
                                        </p>
                                        {item.isGroupPayment && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] text-[10px] font-semibold">
                                            {isEn ? 'Group Pay' : 'গ্রুপ পেমেন্ট'}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                                        {isService
                                          ? formatTaka(tot, { lang })
                                          : `${formatDigits(qty, lang)} ${getBazarUnitLabel(u, lang)} × ${formatTaka(ppu, { decimals: true, lang })} = ${formatTaka(tot, { lang })}`}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setTickTarget(item)}
                                      className="min-h-[34px] px-2 rounded-lg text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/60"
                                    >
                                      {isEn ? 'Edit' : 'এডিট'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteItem(item.id)}
                                      aria-label={isEn ? 'Delete' : 'মুছুন'}
                                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* Quick Move Shop Mini Modal (tap GripVertical on an item) */}
          {quickMoveTarget && (
            <div
              className="fixed modal-above-nav z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="w-full max-w-sm rounded-[20px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-4 space-y-3 shadow-2xl animate-wallet-in">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Move to Shop' : 'দোকান পরিবর্তন করুন'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setQuickMoveTarget(null)}
                    className="text-xs text-[#7A8190] px-2 py-1"
                  >
                    {isEn ? 'Close' : 'বন্ধ'}
                  </button>
                </div>
                <p className="text-xs text-[#7A8190]">
                  {isEn ? quickMoveTarget.nameEn || quickMoveTarget.name : quickMoveTarget.nameBn || quickMoveTarget.name}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onMoveItemShop(quickMoveTarget.id, undefined);
                      setQuickMoveTarget(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] text-xs font-semibold"
                  >
                    {isEn ? 'Other Shops' : 'অন্যান্য দোকান'}
                  </button>
                  {rememberedShops.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        onMoveItemShop(quickMoveTarget.id, s);
                        setQuickMoveTarget(null);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] text-xs font-semibold"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Finish Trip Bar ("বাজার শেষ") */}
          {allBought.length > 0 && (
            <div
              style={{
                bottom:
                  'calc(var(--bottom-nav-offset, calc(4rem + env(safe-area-inset-bottom, 0px))) + 0.5rem)',
              }}
              className="sticky z-20 rounded-[18px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] p-3.5 shadow-[0_8px_24px_rgba(226,19,110,0.3)] flex items-center justify-between gap-3 text-white"
            >
              <div className="min-w-0">
                <p className="text-xs text-white/85">
                  {isEn
                    ? `${allBought.length} bought · ${allUnticked.length} remaining`
                    : `${formatDigits(allBought.length, lang)}টি কেনা · ${formatDigits(allUnticked.length, lang)}টি বাকি`}
                </p>
                <p className="text-base font-bold tabular-nums">
                  {isEn ? 'Total: ' : 'মোট: '}
                  {formatTaka(boughtTotal, { lang })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFinishModalOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-white text-[#B80F5A] hover:bg-white/90 font-bold text-sm whitespace-nowrap shrink-0 shadow-xs"
              >
                {isEn ? 'Finish Bazar' : 'বাজার শেষ'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: ANALYTICS & PURCHASE LOG */}
      {/* ===================================================================== */}
      {subTab === 'analytics' && (
        <div className="space-y-4">
          {/* Month & Category Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] rounded-[14px] p-1">
              <button
                type="button"
                onClick={() => setAnalyticsMonth(getPrevMonthKey(analyticsMonth))}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-bold whitespace-nowrap">
                {formatBengaliMonthYear(analyticsMonth, lang)}
              </span>
              <button
                type="button"
                onClick={() => setAnalyticsMonth(nextAnalyticsMonth(analyticsMonth))}
                disabled={analyticsMonth >= currentMonth}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536] disabled:opacity-35"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <select
              value={analyticsL1Filter}
              onChange={(e) => setAnalyticsL1Filter(e.target.value)}
              className="min-h-[40px] px-3 rounded-[14px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold"
            >
              <option value="all">{isEn ? 'All Categories' : 'সব ক্যাটাগরি'}</option>
              {catalog.l1.map((c) => (
                <option key={c.id} value={c.id}>
                  {getBazarNodeEmoji(c.id)} {getBazarNodeName(c, lang)}
                </option>
              ))}
            </select>
          </div>

          {/* Monthly Summary Card */}
          <section className="wallet-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEn ? 'Monthly Bazar Total' : 'মাসের মোট বাজার খরচ'}
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {formatTaka(analyticsData.totalSpent, { lang })}
                </p>
              </div>
              <div className="text-right text-xs tabular-nums">
                <p className="text-slate-500">
                  {formatDigits(analyticsData.tripsCount, lang)}{' '}
                  {isEn ? 'trips' : 'বার বাজার'}
                </p>
                {analyticsData.prevTotalSpent > 0 && (
                  <p
                    className={`font-semibold flex items-center justify-end gap-0.5 mt-0.5 ${
                      analyticsData.totalSpent > analyticsData.prevTotalSpent
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {analyticsData.totalSpent > analyticsData.prevTotalSpent ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    {formatTaka(
                      Math.abs(
                        analyticsData.totalSpent - analyticsData.prevTotalSpent
                      ),
                      { lang }
                    )}{' '}
                    {analyticsData.totalSpent > analyticsData.prevTotalSpent
                      ? isEn
                        ? 'more vs prev'
                        : 'বেশি (আগের মাস)'
                      : isEn
                        ? 'less vs prev'
                        : 'কম (আগের মাস)'}
                  </p>
                )}
              </div>
            </div>

            {/* Category Rollup Breakdown */}
            {analyticsData.categoryBreakdown.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isEn ? 'Spent by Category (Tap for sub-categories)' : 'ক্যাটাগরি অনুযায়ী খরচ (বিস্তারিত দেখতে ট্যাপ করুন)'}
                </p>
                {analyticsData.categoryBreakdown.map((cat) => {
                  const pct =
                    analyticsData.totalSpent > 0
                      ? (cat.spent / analyticsData.totalSpent) * 100
                      : 0;
                  const l1Name = getBazarNodeName(
                    catalog.l1Map.get(cat.l1Id),
                    lang,
                    cat.l1Id
                  );
                  const isOpen = expandedAnalyticsL1 === cat.l1Id;
                  return (
                    <div key={cat.l1Id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAnalyticsL1(isOpen ? null : cat.l1Id)
                        }
                        className="w-full text-left"
                      >
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {l1Name}
                          </span>
                          <span className="font-bold">
                            {formatTaka(cat.spent, { lang })} (
                            {formatPercent(pct, lang)})
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden mt-1">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#E2136E] to-[#FF4D94]"
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </button>
                      {isOpen && (
                        <div className="pl-3 pt-1 space-y-1 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                          {Array.from(cat.byL2.entries())
                            .sort((a, b) => b[1] - a[1])
                            .map(([l2Id, amt]) => (
                              <div
                                key={l2Id}
                                className="flex items-center justify-between"
                              >
                                <span>
                                  {getBazarNodeName(
                                    catalog.l2Map.get(l2Id),
                                    lang,
                                    l2Id
                                  )}
                                </span>
                                <span className="font-semibold">
                                  {formatTaka(amt, { lang })}
                                </span>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Top 5 Expensive & Most Frequent Items */}
          {analyticsData.itemStats.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <section className="wallet-card p-4 space-y-2">
                <h3 className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Top 5 Expensive Items' : 'সবচেয়ে বেশি খরচের ৫টি আইটেম'}
                </h3>
                <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                  {analyticsData.topExpensive.map((it) => (
                    <button
                      key={it.itemKey}
                      type="button"
                      onClick={() => openDetailForItem(it.itemKey, it.title)}
                      className="w-full py-2 flex items-center justify-between gap-2 text-left text-xs tabular-nums hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]/40"
                    >
                      <span className="font-medium truncate">
                        {it.title}{' '}
                        <span className="text-[#7A8190]">
                          ({formatAccumulatedQty(it.records, lang)})
                        </span>
                      </span>
                      <span className="font-bold shrink-0">
                        {formatTaka(it.totalSpent, { lang })}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="wallet-card p-4 space-y-2">
                <h3 className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Most Frequently Bought' : 'সবচেয়ে বেশি বার কেনা আইটেম'}
                </h3>
                <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                  {analyticsData.mostFrequent.map((it) => (
                    <button
                      key={it.itemKey}
                      type="button"
                      onClick={() => openDetailForItem(it.itemKey, it.title)}
                      className="w-full py-2 flex items-center justify-between gap-2 text-left text-xs tabular-nums hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]/40"
                    >
                      <span className="font-medium truncate">
                        {it.title}{' '}
                        <span className="text-[#7A8190]">
                          · {formatAccumulatedQty(it.records, lang)}
                        </span>
                      </span>
                      <span className="font-bold text-[#E2136E] dark:text-[#FF4D94] shrink-0">
                        {formatDigits(it.count, lang)} {isEn ? 'times' : 'বার'}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* Shop-wise Spending & Most Used Shops */}
          {analyticsData.shopBreakdown.length > 0 && (
            <section className="wallet-card p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
                  <span>{isEn ? 'Spent by Shop & Most Visited' : 'দোকান অনুযায়ী খরচ ও ব্যবহার'}</span>
                </h3>
                <span className="text-[11px] text-[#7A8190] tabular-nums">
                  {formatDigits(analyticsData.shopBreakdown.length, lang)}{' '}
                  {isEn ? 'shops' : 'টি দোকান'}
                </span>
              </div>
              <div className="space-y-2">
                {analyticsData.shopBreakdown.map((shop) => {
                  const pct =
                    analyticsData.totalSpent > 0
                      ? (shop.spent / analyticsData.totalSpent) * 100
                      : 0;
                  return (
                    <div key={shop.shopName} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                          {shop.shopName}{' '}
                          <span className="text-[11px] font-normal text-[#7A8190]">
                            ({formatDigits(shop.visitCount, lang)} {isEn ? 'visits' : 'বার'} ·{' '}
                            {formatDigits(shop.itemCount, lang)} {isEn ? 'items' : 'টি'})
                          </span>
                        </span>
                        <span className="font-bold shrink-0">
                          {formatTaka(shop.spent, { lang })}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1FA971]"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Purchase Log List */}
          <section className="wallet-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>{isEn ? 'Purchase Log (Tap item for price history)' : 'ক্রয় লগ (দামের ইতিহাস দেখতে ট্যাপ করুন)'}</span>
              </h3>
              <span className="text-xs text-[#7A8190] tabular-nums">
                {formatDigits(analyticsData.sortedLogs.length, lang)}
              </span>
            </div>

            {analyticsData.sortedLogs.length === 0 ? (
              <p className="text-xs text-[#7A8190] py-6 text-center">
                {isEn
                  ? 'No purchases recorded for this selection.'
                  : 'এই মাসে কোনো বাজারের ক্রয় রেকর্ড নেই।'}
              </p>
            ) : (
              <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                {analyticsData.sortedLogs.map((rec) => {
                  const title = isEn ? rec.nameEn || rec.name : rec.nameBn || rec.name;
                  const l1Name = getBazarNodeName(
                    catalog.l1Map.get(rec.l1Id),
                    lang,
                    rec.l1Id
                  );
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => openDetailForItem(rec.itemKey, title)}
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#F6F6F8]/70 dark:hover:bg-[#2A2536]/30"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm leading-none shrink-0" aria-hidden="true">
                            {getBazarNodeEmoji(rec.l1Id, rec.l2Id, rec.catalogId)}
                          </span>
                          <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                            <HighlightedText text={title} query={searchQuery} />
                            {rec.varietyNote ? ` (${rec.varietyNote})` : ''}
                          </p>
                          {rec.isGroupPayment && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] text-[10px] font-semibold">
                              {isEn ? 'Group Pay' : 'গ্রুপ পেমেন্ট'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {l1Name} · {formatDigits(rec.quantity, lang)}{' '}
                          {getBazarUnitLabel(rec.unit, lang)} ×{' '}
                          {formatTaka(rec.pricePerUnit, { decimals: true, lang })} ·{' '}
                          {formatBengaliDate(rec.date, true, lang)}
                          {rec.shopName ? ` · ${rec.shopName}` : ''}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        {formatTaka(rec.totalPrice, { lang })}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: FINISHED BAZAR TRIPS HISTORY */}
      {/* ===================================================================== */}
      {subTab === 'history' && (
        <div className="space-y-3">
          {/* Month filter & Monthly Summary Card */}
          {(data.bazarHistory || []).length > 0 && (
            <section className="wallet-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Bazar Trips Summary' : 'বাজারের সারসংক্ষেপ'}
                </h3>
                <select
                  value={historyMonthFilter}
                  onChange={(e) => setHistoryMonthFilter(e.target.value)}
                  className="min-h-[34px] px-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold"
                >
                  <option value="all">{isEn ? 'All Months' : 'সব মাস'}</option>
                  {historyMonths.map((mk) => (
                    <option key={mk} value={mk}>
                      {formatBengaliMonthYear(mk, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs tabular-nums">
                <div className="p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018]">
                  <p className="text-[11px] text-[#7A8190]">
                    {isEn ? 'Spent' : 'মোট বাজার খরচ'} ({formatDigits(historySummary.tripsCount, lang)})
                  </p>
                  <p className="font-bold text-[#1F2430] dark:text-[#F1EEF5] mt-0.5">
                    {formatTaka(historySummary.totalSpent, { lang })}
                  </p>
                </div>
                {historySummary.returned > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018]">
                    <p className="text-[11px] text-[#7A8190]">
                      {isEn ? 'Returned Home' : 'বাড়িতে ফেরত'}
                    </p>
                    <p className="font-bold text-[#1FA971] dark:text-[#34D399] mt-0.5">
                      {formatTaka(historySummary.returned, { lang })}
                    </p>
                  </div>
                )}
                {historySummary.kept > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#1FA971]/10">
                    <p className="text-[11px] text-[#1FA971] dark:text-[#34D399]">
                      {isEn ? 'Added to Balance' : 'ব্যালেন্সে যোগ'}
                    </p>
                    <p className="font-bold text-[#1FA971] dark:text-[#34D399] mt-0.5">
                      {formatTaka(historySummary.kept, { lang })}
                    </p>
                  </div>
                )}
                {historySummary.extraPaid > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#E8590C]/10">
                    <p className="text-[11px] text-[#E8590C] dark:text-[#FB923C]">
                      {isEn ? 'Extra Paid' : 'নিজের থেকে বেশি'}
                    </p>
                    <p className="font-bold text-[#E8590C] dark:text-[#FB923C] mt-0.5">
                      {formatTaka(historySummary.extraPaid, { lang })}
                    </p>
                  </div>
                )}
                {historySummary.receivedBack > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#FDE7F1] dark:bg-[#E2136E]/15">
                    <p className="text-[11px] text-[#B80F5A] dark:text-[#FF4D94]">
                      {isEn ? 'Received Back' : 'পাওনা আদায়'}
                    </p>
                    <p className="font-bold text-[#B80F5A] dark:text-[#FF4D94] mt-0.5">
                      {formatTaka(historySummary.receivedBack, { lang })}
                    </p>
                  </div>
                )}
                {historySummary.writtenOff > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#F5A524]/12">
                    <p className="text-[11px] text-[#B45309] dark:text-[#F5A524]">
                      {isEn ? 'Written Off' : 'ছেড়ে দেওয়া'}
                    </p>
                    <p className="font-bold text-[#B45309] dark:text-[#F5A524] mt-0.5">
                      {formatTaka(historySummary.writtenOff, { lang })}
                    </p>
                  </div>
                )}
              </div>
            </section>
          )}
          {filteredHistory.length === 0 ? (
            <div className="wallet-card p-8 text-center space-y-2">
              <History className="w-9 h-9 text-[#E2136E]/30 dark:text-[#FF4D94]/30 mx-auto" />
              <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'No finished Bazar trips yet' : 'এখনো কোনো বাজারের ইতিহাস নেই'}
              </p>
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? 'Tick bought items in the List tab and tap "Finish Bazar" to archive a trip.'
                  : 'লিস্ট ট্যাবে কেনা আইটেম টিক দিয়ে "বাজার শেষ" চাপলে এখানে সংরক্ষিত হবে।'}
              </p>
            </div>
          ) : (
            filteredHistory.map((trip) => {
              const isExpanded = Boolean(expandedTrips[trip.id]);
              const diff = trip.budget > 0 ? trip.budget - trip.totalSpent : 0;
              const isHomeSource =
                (trip.sourceType || (trip.linkedExpenseIds.length === 0 ? 'home_budget' : 'own_money')) ===
                'home_budget';
              const tripFromWhom = trip.fromWhom || 'বাড়ি';
              const uniqueShops = Array.from(
                new Set(trip.items.map((it) => it.shopName?.trim()).filter(Boolean))
              ) as string[];
              const linkedDebt = trip.linkedDebtTxId
                ? data.debtTransactions.find((d) => d.id === trip.linkedDebtTxId)
                : undefined;
              const debtSummary = linkedDebt ? getBazarExtraDebtSummary(linkedDebt) : null;

              return (
                <section
                  key={trip.id}
                  className="wallet-card overflow-hidden"
                >
                  <div className="p-4 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTrips((p) => ({
                          ...p,
                          [trip.id]: !p[trip.id],
                        }))
                      }
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                            isExpanded ? '' : '-rotate-90'
                          }`}
                        />
                        <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                          {formatBengaliDate(trip.date, true, lang)}
                        </p>
                        <span className="text-xs text-[#7A8190] dark:text-slate-400">
                          ·{' '}
                          {isHomeSource
                            ? isEn
                              ? `From ${tripFromWhom}`
                              : `${tripFromWhom}-এর বাজেট`
                            : getAccountLabel(trip.account, lang)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#7A8190] dark:text-slate-400 mt-1 pl-5 tabular-nums">
                        <span>
                          {formatDigits(trip.items.length, lang)}{' '}
                          {isEn ? 'items' : 'টি আইটেম'}
                        </span>
                        {trip.budget > 0 && (
                          <span>
                            · {isEn ? 'Budget' : 'বাজেট'} {formatTaka(trip.budget, { lang })}
                          </span>
                        )}
                        {uniqueShops.length > 0 && (
                          <span className="truncate">
                            · {uniqueShops.join(', ')}
                          </span>
                        )}
                      </div>

                      {/* Settlement result & Debt Status badges */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5 pl-5 tabular-nums">
                        {trip.leftoverAction === 'returned_home' && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300 text-[11px] font-semibold">
                            {isEn
                              ? `Saved ${formatTaka(diff, { lang })} → Returned`
                              : `বেঁচেছে ${formatTaka(diff, { lang })} → ফেরত`}
                          </span>
                        )}
                        {trip.leftoverAction === 'added_to_balance' && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#1FA971]/12 text-[#1FA971] dark:text-[#34D399] text-[11px] font-semibold">
                            {isEn
                              ? `Saved ${formatTaka(trip.leftoverKeptAmount || diff, { lang })} → Added to balance`
                              : `বেঁচেছে ${formatTaka(trip.leftoverKeptAmount || diff, { lang })} → ব্যালেন্সে যোগ`}
                          </span>
                        )}
                        {trip.leftoverAction === 'split' && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#1FA971]/12 text-[#1FA971] dark:text-[#34D399] text-[11px] font-semibold">
                            {isEn
                              ? `Split: Returned ${formatTaka(trip.leftoverReturnedAmount || 0, { lang })}, Kept ${formatTaka(trip.leftoverKeptAmount || 0, { lang })}`
                              : `ভাগ: ফেরত ${formatTaka(trip.leftoverReturnedAmount || 0, { lang })}, রাখলাম ${formatTaka(trip.leftoverKeptAmount || 0, { lang })}`}
                          </span>
                        )}
                        {trip.extraAmount && trip.extraAmount > 0 ? (
                          <span className="px-2 py-0.5 rounded-lg bg-[#E8590C]/10 text-[#E8590C] dark:text-[#FB923C] text-[11px] font-semibold">
                            {isEn
                              ? `Extra ${formatTaka(trip.extraAmount, { lang })} → Receivable (${tripFromWhom})`
                              : `বেশি গেছে ${formatTaka(trip.extraAmount, { lang })} → ${tripFromWhom} থেকে পাওনা`}
                          </span>
                        ) : null}
                        {debtSummary && (
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold ${
                              debtSummary.status === 'pending'
                                ? 'bg-[#F5A524]/15 text-[#B45309] dark:text-[#F5A524]'
                                : debtSummary.status === 'partial'
                                  ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94]'
                                  : 'bg-[#1FA971]/12 text-[#1FA971] dark:text-[#34D399]'
                            }`}
                          >
                            {debtSummary.status === 'pending'
                              ? isEn
                                ? `Due ${formatTaka(debtSummary.remaining, { lang })}`
                                : `বাকি ${formatTaka(debtSummary.remaining, { lang })}`
                              : debtSummary.status === 'partial'
                                ? isEn
                                  ? `Partial (${formatTaka(debtSummary.remaining, { lang })} left)`
                                  : `আংশিক (${formatTaka(debtSummary.remaining, { lang })} বাকি)`
                                : debtSummary.status === 'received'
                                  ? isEn
                                    ? 'Received'
                                    : 'পেয়েছি'
                                  : debtSummary.status === 'written_off'
                                    ? isEn
                                      ? 'Written off'
                                      : 'ছেড়ে দিয়েছি'
                                    : isEn
                                      ? 'Settled'
                                      : 'মিটেছে'}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                        {formatTaka(trip.totalSpent, { lang })}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleteTripTarget(trip)}
                        aria-label={isEn ? 'Delete trip' : 'বাজারের হিসাব মুছুন'}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E8590C] hover:bg-[#E8590C]/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-[#ECECF1] dark:border-[#2A2536] divide-y divide-[#ECECF1] dark:divide-[#2A2536] bg-[#F6F6F8]/60 dark:bg-[#121018]/60 px-4">
                      {trip.items.map((it) => {
                        const nm = isEn
                          ? it.nameEn || it.name
                          : it.nameBn || it.name;
                        const q = it.actualQty ?? it.plannedQty;
                        const u = it.actualUnit || it.unit;
                        const tot = it.actualTotalPrice || 0;
                        return (
                          <div
                            key={it.id}
                            className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                          >
                            <div className="min-w-0">
                              <span className="mr-1.5" aria-hidden="true">
                                {getBazarNodeEmoji(it.l1Id, it.l2Id, it.catalogId)}
                              </span>
                              <span className="font-medium text-[#1F2430] dark:text-[#F1EEF5]">
                                <HighlightedText text={nm} query={searchQuery} />
                              </span>
                              <span className="text-[#7A8190] ml-1.5">
                                ({formatDigits(q, lang)}{' '}
                                {getBazarUnitLabel(u, lang)})
                                {it.shopName ? ` · ${it.shopName}` : ''}
                              </span>
                              {it.isGroupPayment && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] text-[10px] font-semibold">
                                  {isEn ? 'Group Pay' : 'গ্রুপ পেমেন্ট'}
                                </span>
                              )}
                            </div>
                            <span className="font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                              {formatTaka(tot, { lang })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* Modals */}
      {addModalState.open && (
        <BazarAddEditModal
          isOpen={addModalState.open}
          lang={lang}
          catalog={catalog}
          fullCatalogIncludingHidden={fullCatalog}
          bazarItemMeta={data.bazarItemMeta || {}}
          activeList={data.bazarList}
          rememberedShops={rememberedShops}
          initialItem={addModalState.editItem}
          initialPrefillName={addModalState.prefillName}
          onClose={() => setAddModalState({ open: false, editItem: null })}
          onSaveItem={(item, editId) => {
            if (editId) onUpdateItem(editId, item);
            else onAddItem(item);
          }}
          onSaveCustomNode={onSaveCustomNode}
          onRenameNode={onRenameNode}
          onToggleHideNode={onToggleHideNode}
        />
      )}

      {tickTarget && (
        <BazarTickModal
          item={tickTarget}
          lang={lang}
          meta={data.bazarItemMeta?.[makeBazarItemKey(tickTarget)]}
          lastPurchase={getLastPurchaseForItem(tickTarget)}
          rememberedShops={rememberedShops}
          onClose={() => setTickTarget(null)}
          onConfirm={(payload) => {
            onMarkItemBought(payload);
            setTickTarget(null);
          }}
        />
      )}

      {groupPayTarget && (
        <BazarGroupPayModal
          isOpen={Boolean(groupPayTarget)}
          shopName={groupPayTarget.shopName}
          items={groupPayTarget.items}
          preselectedIds={groupPayTarget.preselectedIds}
          budget={data.bazarBudget}
          balances={balances}
          bazarItemMeta={data.bazarItemMeta || {}}
          defaultAccount={data.settings.lastUsedAccount || 'cash'}
          allowPayingFromReserve={allowPayingFromReserve}
          rememberedShops={rememberedShops}
          lang={lang}
          onClose={() => setGroupPayTarget(null)}
          onConfirm={(payload) => {
            onGroupPayShop(payload);
            setSelectedByShop((prev) => ({
              ...prev,
              [groupPayTarget.shopKey]: [],
            }));
            setGroupPayTarget(null);
          }}
        />
      )}

      {detailTarget && (
        <BazarItemDetailModal
          itemKey={detailTarget.key}
          itemTitle={detailTarget.title}
          lang={lang}
          currentMonth={currentMonth}
          records={selectedDetailRecords}
          isFavorite={Boolean(data.bazarItemMeta?.[detailTarget.key]?.favorite)}
          onToggleFavorite={onToggleFavorite}
          onClose={() => setDetailTarget(null)}
        />
      )}

      {budgetModalOpen && (
        <BazarBudgetModal
          isOpen={budgetModalOpen}
          lang={lang}
          currentMonth={currentMonth}
          budget={data.bazarBudget}
          monthlyBudget={currentMonthlyBudget}
          estimatedListTotal={totalEstimatedAll}
          lastTripSpent={lastTripSpent}
          avg3TripsSpent={avg3TripsSpent}
          balances={balances}
          allowPayingFromReserve={allowPayingFromReserve}
          catalog={catalog}
          onClose={() => setBudgetModalOpen(false)}
          onSave={(nextBudget, nextMonthly) =>
            onSaveBudget(nextBudget, currentMonth, nextMonthly)
          }
        />
      )}

      {finishModalOpen && (
        <BazarFinishTripModal
          isOpen={finishModalOpen}
          lang={lang}
          boughtItems={allBought}
          budget={data.bazarBudget}
          balances={balances}
          defaultAccount={data.settings.lastUsedAccount || 'cash'}
          allowPayingFromReserve={allowPayingFromReserve}
          onClose={() => setFinishModalOpen(false)}
          onConfirm={(params) => {
            onFinishTrip(params);
            setFinishModalOpen(false);
          }}
        />
      )}

      {templatesModalOpen && (
        <BazarTemplatesModal
          isOpen={templatesModalOpen}
          lang={lang}
          bazarList={orderedList}
          tripBudget={tripBudget}
          templates={data.bazarTemplates || []}
          catalog={catalog}
          onClose={() => setTemplatesModalOpen(false)}
          onSaveTemplate={onSaveTemplate}
          onLoadTemplate={onLoadTemplate}
          onDeleteTemplate={onDeleteTemplate}
          onNotify={onNotify}
        />
      )}

      {deleteTripTarget && (() => {
        const linkedExpSet = new Set(deleteTripTarget.linkedExpenseIds || []);
        const linkedDebt = deleteTripTarget.linkedDebtTxId
          ? data.debtTransactions.find((d) => d.id === deleteTripTarget.linkedDebtTxId)
          : undefined;
        for (const res of linkedDebt?.bazarResolutions || []) {
          if (res.linkedExpenseId) linkedExpSet.add(res.linkedExpenseId);
        }
        const expensesCount = data.expenses.filter(
          (e) =>
            e.linkedBazarTripId === deleteTripTarget.id ||
            linkedExpSet.has(e.id) ||
            (deleteTripTarget.linkedDebtTxId &&
              e.linkedDebtTxId === deleteTripTarget.linkedDebtTxId)
        ).length;
        const incomesCount = data.incomes.filter(
          (i) =>
            i.id === deleteTripTarget.linkedIncomeId ||
            i.linkedBazarTripId === deleteTripTarget.id
        ).length;
        const debtsCount = data.debtTransactions.filter(
          (d) =>
            d.id === deleteTripTarget.linkedDebtTxId ||
            d.linkedBazarTripId === deleteTripTarget.id
        ).length;
        const transfersCount = deleteTripTarget.linkedTransferId
          ? data.transfers.filter((tr) => tr.id === deleteTripTarget.linkedTransferId).length
          : 0;
        const purchaseLogsCount = (data.bazarPurchaseLog || []).filter(
          (r) => r.tripId === deleteTripTarget.id
        ).length;
        return (
          <BazarDeleteTripConfirmModal
            trip={deleteTripTarget}
            linkedCounts={{
              purchaseLogs: purchaseLogsCount,
              expenses: expensesCount,
              incomes: incomesCount,
              debts: debtsCount,
              transfers: transfersCount,
            }}
            lang={lang}
            onCancel={() => setDeleteTripTarget(null)}
            onConfirm={(id) => {
              onDeleteFinishedTrip(id);
              setDeleteTripTarget(null);
            }}
          />
        );
      })()}
    </div>
  );
};
