import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Copy,
  Share2,
  Star,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  AccountId,
  BazarBudgetSourceType,
  BazarFinishedTrip,
  BazarItemMeta,
  BazarLeftoverAction,
  BazarListItem,
  BazarPurchaseRecord,
  BazarSavedTemplate,
  BazarTripBudget,
  BazarUnit,
  CashAccountId,
  CashOrReserveAccountId,
  Language,
  ReserveAccountId,
} from '../types';
import {
  formatBengaliDate,
  formatDigits,
  formatTaka,
  getTodayISO,
  parseNumericInput,
} from '../utils/bengali';
import {
  BAZAR_UNITS,
  formatAccumulatedQty,
  getBazarNodeName,
  getBazarUnitLabel,
  getNormalizedUnitPrice,
  makeBazarItemKey,
  ResolvedBazarCatalog,
} from '../utils/bazarCatalog';
import { AccountSelector } from './AccountSelector';

// =============================================================================
// 1. TICK-TO-BUY MODAL
// =============================================================================

interface BazarTickModalProps {
  item: BazarListItem | null;
  lang: Language;
  meta?: BazarItemMeta;
  lastPurchase?: BazarPurchaseRecord;
  rememberedShops?: string[];
  onClose: () => void;
  onConfirm: (payload: {
    itemId: string;
    actualQty: number;
    actualUnit: BazarUnit;
    actualTotalPrice: number;
    pricePerUnit: number;
    shopName?: string;
  }) => void;
}

export const BazarTickModal: React.FC<BazarTickModalProps> = ({
  item,
  lang,
  meta,
  lastPurchase,
  rememberedShops = [],
  onClose,
  onConfirm,
}) => {
  const isEn = lang === 'en';
  const isService = Boolean(item && (item.l1Id === 'services' || item.unit === 'service'));
  const initQty = item ? item.actualQty ?? item.plannedQty ?? 1 : 1;
  const initUnit: BazarUnit = item ? item.actualUnit || item.unit : 'pcs';
  const initTotal = item
    ? item.actualTotalPrice ?? item.estimatedPrice ?? (meta?.lastPricePerUnit ? Math.round(meta.lastPricePerUnit * initQty) : 0)
    : 0;
  const initPerUnit =
    initTotal > 0 && initQty > 0
      ? Math.round((initTotal / initQty) * 100) / 100
      : meta?.lastPricePerUnit || 0;

  const [qtyStr, setQtyStr] = useState(String(initQty));
  const [unit, setUnit] = useState<BazarUnit>(initUnit);
  const [totalStr, setTotalStr] = useState(initTotal > 0 ? String(initTotal) : '');
  const [perUnitStr, setPerUnitStr] = useState(initPerUnit > 0 ? String(initPerUnit) : '');
  const [shopName, setShopName] = useState(item?.shopName || meta?.lastShop || '');
  const [error, setError] = useState('');

  if (!item) return null;

  const parsedQty = parseNumericInput(qtyStr);
  const validQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;
  const parsedTotal = parseNumericInput(totalStr);
  const validTotal = Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : 0;

  const handleQtyChange = (val: string) => {
    setQtyStr(val);
    const q = parseNumericInput(val);
    const pu = parseNumericInput(perUnitStr);
    const tot = parseNumericInput(totalStr);
    if (Number.isFinite(q) && q > 0) {
      if (Number.isFinite(pu) && pu > 0) {
        setTotalStr(String(Math.round(q * pu * 100) / 100));
      } else if (Number.isFinite(tot) && tot > 0) {
        setPerUnitStr(String(Math.round((tot / q) * 100) / 100));
      }
    }
  };

  const handleTotalChange = (val: string) => {
    setTotalStr(val);
    const tot = parseNumericInput(val);
    if (Number.isFinite(tot) && tot >= 0 && validQty > 0) {
      setPerUnitStr(tot > 0 ? String(Math.round((tot / validQty) * 100) / 100) : '');
    } else if (!val.trim()) {
      setPerUnitStr('');
    }
  };

  const handlePerUnitChange = (val: string) => {
    setPerUnitStr(val);
    const pu = parseNumericInput(val);
    if (Number.isFinite(pu) && pu >= 0 && validQty > 0) {
      setTotalStr(pu > 0 ? String(Math.round(pu * validQty * 100) / 100) : '');
    } else if (!val.trim()) {
      setTotalStr('');
    }
  };

  // Price comparison vs last purchase (normalized unit)
  const priceDiffInfo = useMemo(() => {
    if (!lastPurchase || validQty <= 0 || validTotal <= 0) return null;
    const curNorm = getNormalizedUnitPrice(validTotal, validQty, unit);
    const prevNorm = getNormalizedUnitPrice(
      lastPurchase.totalPrice,
      lastPurchase.quantity,
      lastPurchase.unit
    );
    if (curNorm.normalizedUnit !== prevNorm.normalizedUnit || prevNorm.unitPrice <= 0) {
      return null;
    }
    const diff = Math.round((curNorm.unitPrice - prevNorm.unitPrice) * 100) / 100;
    return {
      prevUnitPrice: Math.round(prevNorm.unitPrice * 100) / 100,
      diff,
      normUnit: curNorm.normalizedUnit,
    };
  }, [lastPurchase, validQty, validTotal, unit]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validQty <= 0) {
      setError(isEn ? 'Enter valid quantity' : 'সঠিক পরিমাণ লিখুন');
      return;
    }
    if (!totalStr.trim() || !Number.isFinite(parsedTotal) || parsedTotal < 0) {
      setError(isEn ? 'Enter the paid price' : 'কত টাকা লেগেছে তা লিখুন');
      return;
    }
    const finalTotal = Math.round(parsedTotal * 100) / 100;
    const finalPerUnit = Math.round((finalTotal / validQty) * 100) / 100;
    onConfirm({
      itemId: item.id,
      actualQty: Math.round(validQty * 1000) / 1000,
      actualUnit: unit,
      actualTotalPrice: finalTotal,
      pricePerUnit: finalPerUnit,
      shopName: shopName.trim() || undefined,
    });
  };

  const displayName = isEn
    ? item.nameEn || item.name
    : item.nameBn || item.name;

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Mark Bought' : 'কেনা হয়েছে'}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {displayName}
              {item.varietyNote ? ` (${item.varietyNote})` : ''}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {isEn ? 'Planned:' : 'লিস্টে ছিল:'} {formatDigits(item.plannedQty, lang)}{' '}
              {getBazarUnitLabel(item.unit, lang)}
              {item.estimatedPrice ? ` · ~${formatTaka(item.estimatedPrice, { lang })}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {!isService && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isEn ? 'Actual Quantity' : 'আসল পরিমাণ'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={qtyStr}
                  onChange={(e) => handleQtyChange(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isEn ? 'Unit' : 'একক'}
                </label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as BazarUnit)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100"
                >
                  {BAZAR_UNITS.map((u) => (
                    <option key={u.id} value={u.id}>
                      {isEn ? u.en : u.bn}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className={`grid ${isService ? 'grid-cols-1' : 'grid-cols-2'} gap-2.5`}>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isService
                  ? isEn
                    ? 'Service Fee (৳)'
                    : 'সার্ভিস চার্জ / খরচ (৳)'
                  : isEn
                    ? 'Total Price (৳)'
                    : 'মোট দাম (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={totalStr}
                onChange={(e) => handleTotalChange(e.target.value)}
                placeholder="০"
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
            </div>

            {!isService && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isEn
                    ? `Price / ${getBazarUnitLabel(unit, lang)}`
                    : `দর / ${getBazarUnitLabel(unit, lang)} (৳)`}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={perUnitStr}
                  onChange={(e) => handlePerUnitChange(e.target.value)}
                  placeholder="০"
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-semibold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
            )}
          </div>

          {/* Price Change Comparison Indicator */}
          {priceDiffInfo && (
            <div
              className={`rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2 tabular-nums ${
                priceDiffInfo.diff > 0.5
                  ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                  : priceDiffInfo.diff < -0.5
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <span>
                {isEn ? 'Last:' : 'আগে ছিল:'}{' '}
                {formatTaka(priceDiffInfo.prevUnitPrice, { decimals: true, lang })}/
                {getBazarUnitLabel(priceDiffInfo.normUnit, lang)}
              </span>
              <span className="font-bold flex items-center gap-0.5">
                {priceDiffInfo.diff > 0.5 ? (
                  <>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    {formatTaka(priceDiffInfo.diff, { decimals: true, lang })}{' '}
                    {isEn ? 'higher' : 'বেড়েছে'}
                  </>
                ) : priceDiffInfo.diff < -0.5 ? (
                  <>
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    {formatTaka(Math.abs(priceDiffInfo.diff), { decimals: true, lang })}{' '}
                    {isEn ? 'lower' : 'কমেছে'}
                  </>
                ) : isEn ? (
                  'Same price'
                ) : (
                  'দাম সমান'
                )}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isEn ? 'Shop / Market (optional)' : 'দোকান / বাজার (ঐচ্ছিক)'}
            </label>
            <div className="relative">
              <Store className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder={isEn ? 'e.g. Rahim Store / Fish Market' : 'যেমন: রহিম স্টোর / সবজি বাজার'}
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            {rememberedShops.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {rememberedShops
                  .filter(
                    (s) =>
                      s.toLowerCase() !== shopName.trim().toLowerCase() &&
                      (!shopName.trim() ||
                        s.toLowerCase().includes(shopName.trim().toLowerCase()))
                  )
                  .slice(0, 6)
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setShopName(s)}
                      className="px-2 py-1 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] hover:bg-[#FDE7F1] dark:hover:bg-[#E2136E]/15 text-[11px] font-medium text-[#1F2430] dark:text-slate-200 border border-[#ECECF1] dark:border-[#2A2536]"
                    >
                      {s}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="wallet-btn-secondary flex-1 min-h-[50px] text-sm"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              className="wallet-btn-primary flex-1 min-h-[50px] text-sm flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{isEn ? 'Mark Bought' : 'কেনা হয়েছে'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =============================================================================
// 2. ITEM DETAIL + PRICE HISTORY CHART MODAL
// =============================================================================

interface BazarItemDetailModalProps {
  itemKey: string | null;
  itemTitle: string;
  lang: Language;
  currentMonth: string;
  records: BazarPurchaseRecord[];
  isFavorite: boolean;
  onToggleFavorite: (key: string) => void;
  onClose: () => void;
}

export const BazarItemDetailModal: React.FC<BazarItemDetailModalProps> = ({
  itemKey,
  itemTitle,
  lang,
  currentMonth,
  records,
  isFavorite,
  onToggleFavorite,
  onClose,
}) => {
  const isEn = lang === 'en';
  const sorted = useMemo(
    () =>
      [...records].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
      ),
    [records]
  );

  const stats = useMemo(() => {
    if (sorted.length === 0) return null;
    const chrono = [...sorted].reverse();
    const normPrices = chrono.map((r) => ({
      date: r.date,
      ...getNormalizedUnitPrice(r.totalPrice, r.quantity, r.unit),
    }));
    const vals = normPrices.map((p) => p.unitPrice).filter((v) => v > 0);
    const avg = vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
    const min = vals.length > 0 ? Math.min(...vals) : 0;
    const max = vals.length > 0 ? Math.max(...vals) : 0;
    const thisMonthRecs = sorted.filter((r) => r.date.startsWith(currentMonth));
    const thisMonthSpent = thisMonthRecs.reduce((s, r) => s + r.totalPrice, 0);
    const thisMonthQtyText = formatAccumulatedQty(thisMonthRecs, lang);
    const baseUnit = normPrices[0]?.normalizedUnit || sorted[0].unit;

    return {
      latest: sorted[0],
      normPrices,
      avg,
      min,
      max,
      baseUnit,
      thisMonthSpent,
      thisMonthQtyText,
    };
  }, [sorted, currentMonth, lang]);

  if (!itemKey) return null;

  // Build SVG polyline points if >= 2 points
  const chartPoints = (() => {
    if (!stats || stats.normPrices.length < 2) return '';
    const pts = stats.normPrices.slice(-12);
    const w = 280;
    const h = 76;
    const minP = Math.min(...pts.map((p) => p.unitPrice));
    const maxP = Math.max(...pts.map((p) => p.unitPrice));
    const span = maxP - minP || 1;
    return pts
      .map((p, idx) => {
        const x = 10 + (idx / Math.max(1, pts.length - 1)) * (w - 20);
        const y = h - 12 - ((p.unitPrice - minP) / span) * (h - 24);
        return `${x},${y}`;
      })
      .join(' ');
  })();

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={itemTitle}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(itemKey)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800"
              aria-label={isEn ? 'Toggle favorite' : 'ফেভারিট'}
            >
              <Star
                className={`w-4 h-4 ${
                  isFavorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                }`}
              />
            </button>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {itemTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!stats ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            {isEn
              ? 'No purchase history recorded for this item yet.'
              : 'এই আইটেম কেনার কোনো রেকর্ড এখনো নেই।'}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
                <p className="text-slate-500 dark:text-slate-400">
                  {isEn ? 'Last Bought' : 'সর্বশেষ কেনা'}
                </p>
                <p className="mt-1 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatDigits(stats.latest.quantity, lang)}{' '}
                  {getBazarUnitLabel(stats.latest.unit, lang)} ·{' '}
                  {formatTaka(stats.latest.totalPrice, { lang })}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatBengaliDate(stats.latest.date, false, lang)}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
                <p className="text-slate-500 dark:text-slate-400">
                  {isEn ? 'This Month' : 'এই মাসে মোট'}
                </p>
                <p className="mt-1 font-bold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                  {stats.thisMonthQtyText || '—'}
                </p>
                <p className="text-[11px] text-[#7A8190] dark:text-slate-400 mt-0.5 tabular-nums">
                  {formatTaka(stats.thisMonthSpent, { lang })}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div className="p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] text-center">
                <p className="text-[11px] text-[#7A8190]">{isEn ? 'Avg Price' : 'গড় দর'}</p>
                <p className="font-bold text-[#1F2430] dark:text-[#F1EEF5] mt-0.5">
                  {formatTaka(stats.avg, { decimals: true, lang })}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#1FA971]/10 text-center">
                <p className="text-[11px] text-[#1FA971] dark:text-[#34D399]">
                  {isEn ? 'Min' : 'সর্বনিম্ন'}
                </p>
                <p className="font-bold text-[#1FA971] dark:text-[#34D399] mt-0.5">
                  {formatTaka(stats.min, { decimals: true, lang })}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#E8590C]/10 text-center">
                <p className="text-[11px] text-[#E8590C] dark:text-[#FB923C]">
                  {isEn ? 'Max' : 'সর্বোচ্চ'}
                </p>
                <p className="font-bold text-[#E8590C] dark:text-[#FB923C] mt-0.5">
                  {formatTaka(stats.max, { decimals: true, lang })}
                </p>
              </div>
            </div>

            {chartPoints && (
              <div className="rounded-xl border border-[#ECECF1] dark:border-[#2A2536] p-3 bg-[#F6F6F8] dark:bg-[#121018]">
                <p className="text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 mb-1.5">
                  {isEn
                    ? `Price Trend (per ${getBazarUnitLabel(stats.baseUnit, lang)})`
                    : `দামের পরিবর্তন (প্রতি ${getBazarUnitLabel(stats.baseUnit, lang)})`}
                </p>
                <svg viewBox="0 0 280 76" className="w-full h-20 overflow-visible">
                  <polyline
                    fill="none"
                    stroke="#E2136E"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={chartPoints}
                  />
                </svg>
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {sorted.map((rec) => (
                <div
                  key={rec.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {formatBengaliDate(rec.date, true, lang)}
                      {rec.shopName ? ` · ${rec.shopName}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDigits(rec.quantity, lang)}{' '}
                      {getBazarUnitLabel(rec.unit, lang)} ×{' '}
                      {formatTaka(rec.pricePerUnit, { decimals: true, lang })}
                    </p>
                  </div>
                  <span className="font-bold text-slate-900 dark:text-slate-100 shrink-0">
                    {formatTaka(rec.totalPrice, { lang })}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// =============================================================================
// 3. BAZAR BUDGET SETTINGS MODAL (HOME BUDGET VS OWN MONEY)
// =============================================================================

interface BazarBudgetModalProps {
  isOpen: boolean;
  lang: Language;
  currentMonth: string;
  budget: BazarTripBudget;
  monthlyBudget: number;
  estimatedListTotal: number;
  lastTripSpent: number | null;
  avg3TripsSpent: number | null;
  balances: Record<AccountId | ReserveAccountId, number>;
  allowPayingFromReserve?: boolean;
  catalog: ResolvedBazarCatalog;
  onClose: () => void;
  onSave: (
    nextTripBudget: BazarTripBudget,
    nextMonthlyBudget: number
  ) => void;
}

export const BazarBudgetModal: React.FC<BazarBudgetModalProps> = ({
  isOpen,
  lang,
  budget,
  monthlyBudget,
  estimatedListTotal,
  lastTripSpent,
  avg3TripsSpent,
  balances,
  allowPayingFromReserve = false,
  catalog,
  onClose,
  onSave,
}) => {
  const isEn = lang === 'en';
  const [tripBudgetStr, setTripBudgetStr] = useState(
    budget.tripBudget > 0 ? String(budget.tripBudget) : ''
  );
  const [note, setNote] = useState(budget.note || '');
  const [sourceType, setSourceType] = useState<BazarBudgetSourceType>(
    budget.sourceType || 'home_budget'
  );
  const [fromWhom, setFromWhom] = useState(budget.fromWhom || 'বাড়ি');
  const [account, setAccount] = useState<CashOrReserveAccountId>(budget.account || 'cash');
  const [monthlyStr, setMonthlyStr] = useState(
    monthlyBudget > 0 ? String(monthlyBudget) : ''
  );
  const [catBudgetsStr, setCatBudgetsStr] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const c of catalog.l1) {
      const v = budget.categoryBudgets?.[c.id] || 0;
      out[c.id] = v > 0 ? String(v) : '';
    }
    return out;
  });
  const [showCatLimits, setShowCatLimits] = useState(false);

  if (!isOpen) return null;

  const quickSources = isEn
    ? ['Home', 'Mom', 'Dad', 'Family']
    : ['বাড়ি', 'আম্মু', 'আব্বু', 'বাসা থেকে'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTrip = tripBudgetStr.trim() ? parseNumericInput(tripBudgetStr) : 0;
    const parsedMonthly = monthlyStr.trim() ? parseNumericInput(monthlyStr) : 0;
    const nextCatBudgets: Record<string, number> = {};
    for (const c of catalog.l1) {
      const v = parseNumericInput(catBudgetsStr[c.id] || '');
      if (Number.isFinite(v) && v > 0) nextCatBudgets[c.id] = Math.round(v);
    }
    const cleanTrip =
      Number.isFinite(parsedTrip) && parsedTrip > 0 ? Math.round(parsedTrip) : 0;
    onSave(
      {
        tripBudget: cleanTrip,
        note: note.trim(),
        account,
        sourceType,
        fromWhom: fromWhom.trim() || 'বাড়ি',
        categoryBudgets: nextCatBudgets,
      },
      Number.isFinite(parsedMonthly) && parsedMonthly > 0 ? Math.round(parsedMonthly) : 0
    );
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Bazar Budget' : 'বাজারের বাজেট'}
    >
      <div className="w-full sm:max-w-lg max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Bazar Budget & Source' : 'বাজারের বাজেট ও টাকার উৎস'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Money Source Switch: Home Budget vs Own Money */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {isEn ? 'Money Source' : 'টাকা কোথা থেকে এসেছে?'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSourceType('home_budget')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  sourceType === 'home_budget'
                    ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94]'
                    : 'border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-300'
                }`}
              >
                {isEn ? 'Home Budget' : 'বাড়ির বাজেট'}
              </button>
              <button
                type="button"
                onClick={() => setSourceType('own_money')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  sourceType === 'own_money'
                    ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94]'
                    : 'border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-300'
                }`}
              >
                {isEn ? 'Own Money' : 'নিজের টাকায়'}
              </button>
            </div>
            {sourceType === 'home_budget' ? (
              <p className="text-[11px] text-[#1FA971] dark:text-[#34D399] mt-1.5 leading-relaxed">
                {isEn
                  ? 'Not connected to your bKash/Bank/Cash balances. Spending stays separate unless you keep leftover or pay extra.'
                  : 'এই বাজেট আপনার বিকাশ/ব্যাংক/হাতের টাকার সাথে যুক্ত নয়। বাজারের খরচ সরাসরি আপনার ব্যালেন্স থেকে কাটবে না।'}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                {isEn
                  ? 'Paid from your personal account when you finish the trip and recorded in Daily Expenses.'
                  : 'নিজের অ্যাকাউন্ট থেকে খরচ হবে এবং বাজার শেষে দৈনিক খরচে যুক্ত হবে।'}
              </p>
            )}
          </div>

          {sourceType === 'home_budget' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isEn ? 'Received From' : 'কার কাছ থেকে নিলাম'}
              </label>
              <input
                type="text"
                value={fromWhom}
                onChange={(e) => setFromWhom(e.target.value)}
                placeholder={isEn ? 'Home' : 'বাড়ি'}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm text-slate-900 dark:text-slate-100"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {quickSources.map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setFromWhom(src)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                      fromWhom === src
                        ? 'bg-[#E2136E] text-white border-[#E2136E]'
                        : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300 border-[#ECECF1] dark:border-[#2A2536]'
                    }`}
                  >
                    {src}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isEn ? 'Default Personal Account' : 'নিজের অ্যাকাউন্ট'}
              </label>
              <AccountSelector<CashOrReserveAccountId>
                value={account}
                onChange={(a) => {
                  if (a !== 'loan') setAccount(a);
                }}
                balances={balances}
                lang={lang}
                includeReserve={allowPayingFromReserve || account === 'reserve'}
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isEn ? 'Trip Budget / Money Taken (৳)' : 'এই বাজারের বাজেট / নিয়ে যাওয়া টাকা (৳)'}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={tripBudgetStr}
              onChange={(e) => setTripBudgetStr(e.target.value)}
              placeholder="০"
              className="w-full min-h-[46px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />

            {/* Smart Suggested Budget Buttons */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {estimatedListTotal > 0 && (
                <button
                  type="button"
                  onClick={() => setTripBudgetStr(String(Math.round(estimatedListTotal)))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] text-[11px] font-semibold tabular-nums"
                >
                  {isEn
                    ? `Use list estimate (${formatTaka(estimatedListTotal, { lang })})`
                    : `লিস্টের আনুমানিক খরচ (${formatTaka(estimatedListTotal, { lang })})`}
                </button>
              )}
              {lastTripSpent !== null && lastTripSpent > 0 && (
                <button
                  type="button"
                  onClick={() => setTripBudgetStr(String(Math.round(lastTripSpent)))}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium tabular-nums"
                >
                  {isEn
                    ? `Last trip: ${formatTaka(lastTripSpent, { lang })}`
                    : `গত বাজার: ${formatTaka(lastTripSpent, { lang })}`}
                </button>
              )}
              {avg3TripsSpent !== null && avg3TripsSpent > 0 && (
                <button
                  type="button"
                  onClick={() => setTripBudgetStr(String(Math.round(avg3TripsSpent)))}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium tabular-nums"
                >
                  {isEn
                    ? `3-trip avg: ${formatTaka(avg3TripsSpent, { lang })}`
                    : `৩ বাজারের গড়: ${formatTaka(avg3TripsSpent, { lang })}`}
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isEn ? 'Trip Label / Note (optional)' : 'নোট (ঐচ্ছিক, যেমন: বড় বাজার / সাপ্তাহিক)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isEn ? 'Weekly groceries...' : 'সাপ্তাহিক বাজার...'}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm"
            />
          </div>

          {/* Monthly Bazar Budget */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isEn ? 'Monthly Total Bazar Budget (optional)' : 'মাসিক মোট বাজার বাজেট (ঐচ্ছিক)'}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={monthlyStr}
              onChange={(e) => setMonthlyStr(e.target.value)}
              placeholder={isEn ? 'Optional monthly cap' : 'যেমন: ৮০০০'}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm tabular-nums"
            />
          </div>

          {/* Per-Category Bazar Budgets */}
          <div>
            <button
              type="button"
              onClick={() => setShowCatLimits((v) => !v)}
              className="text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:underline"
            >
              {showCatLimits
                ? isEn
                  ? 'Hide category budgets'
                  : 'ক্যাটাগরি বাজেট লুকান'
                : isEn
                  ? 'Set per-category budgets (optional)'
                  : 'ক্যাটাগরি অনুযায়ী বাজেট সেট করুন (ঐচ্ছিক)'}
            </button>
            {showCatLimits && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                {catalog.l1.map((c) => (
                  <div key={c.id}>
                    <label className="block text-[11px] text-[#7A8190] dark:text-slate-400 mb-0.5 truncate">
                      {getBazarNodeName(c, lang)}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={catBudgetsStr[c.id] || ''}
                      onChange={(e) =>
                        setCatBudgetsStr((prev) => ({
                          ...prev,
                          [c.id]: e.target.value,
                        }))
                      }
                      placeholder="০"
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs tabular-nums"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="wallet-btn-secondary flex-1 min-h-[50px] text-sm"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              className="wallet-btn-primary flex-1 min-h-[50px] text-sm"
            >
              {isEn ? 'Save Budget' : 'বাজেট সেভ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =============================================================================
// 3B. SHOP GROUP PAY MODAL ("গ্রুপ পে")
// =============================================================================

interface BazarGroupPayModalProps {
  isOpen: boolean;
  shopName: string;
  items: BazarListItem[];
  preselectedIds?: string[];
  budget: BazarTripBudget;
  balances: Record<AccountId | ReserveAccountId, number>;
  bazarItemMeta: Record<string, BazarItemMeta>;
  defaultAccount: CashOrReserveAccountId;
  allowPayingFromReserve?: boolean;
  rememberedShops?: string[];
  lang: Language;
  onClose: () => void;
  onConfirm: (payload: {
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
}

export const BazarGroupPayModal: React.FC<BazarGroupPayModalProps> = ({
  isOpen,
  shopName: initialShopName,
  items,
  preselectedIds,
  budget,
  balances,
  bazarItemMeta,
  defaultAccount,
  allowPayingFromReserve = false,
  rememberedShops = [],
  lang,
  onClose,
  onConfirm,
}) => {
  const isEn = lang === 'en';

  const getItemEstimate = (it: BazarListItem, qtyOverride?: number): number => {
    const qty = qtyOverride ?? it.plannedQty ?? 1;
    if (it.estimatedPrice && it.estimatedPrice > 0) return it.estimatedPrice;
    const key = makeBazarItemKey(it);
    const meta = bazarItemMeta[key];
    if (meta?.lastPricePerUnit && meta.lastPricePerUnit > 0) {
      return Math.round(meta.lastPricePerUnit * qty * 100) / 100;
    }
    if (meta?.lastPrice && meta.lastPrice > 0) {
      return Math.round(meta.lastPrice * 100) / 100;
    }
    return 0;
  };

  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    const usePre = preselectedIds && preselectedIds.length > 0;
    const preSet = new Set(preselectedIds || []);
    for (const it of items) {
      map[it.id] = usePre ? preSet.has(it.id) : true;
    }
    return map;
  });

  const [qtysStr, setQtysStr] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const it of items) out[it.id] = String(it.actualQty ?? it.plannedQty ?? 1);
    return out;
  });

  // Any item with pre-entered actualTotalPrice starts pinned; user edits also pin
  const [pinnedMap, setPinnedMap] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const it of items) {
      if (it.actualTotalPrice && it.actualTotalPrice > 0) {
        out[it.id] = String(it.actualTotalPrice);
      }
    }
    return out;
  });

  const defaultEstimatedTotal = useMemo(() => {
    let sum = 0;
    for (const it of items) {
      if (!selectedMap[it.id]) continue;
      if (pinnedMap[it.id] !== undefined) {
        const p = parseNumericInput(pinnedMap[it.id]);
        if (Number.isFinite(p) && p >= 0) sum += p;
      } else {
        sum += getItemEstimate(it);
      }
    }
    return Math.round(sum * 100) / 100;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [totalStr, setTotalStr] = useState(
    defaultEstimatedTotal > 0 ? String(defaultEstimatedTotal) : ''
  );
  const [editedShop, setEditedShop] = useState(initialShopName);
  const [account, setAccount] = useState<CashOrReserveAccountId>(
    budget.account || defaultAccount
  );
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const selectedItems = items.filter((it) => selectedMap[it.id]);
  const parsedTotal = parseNumericInput(totalStr);
  const validTotal =
    totalStr.trim() && Number.isFinite(parsedTotal) && parsedTotal >= 0
      ? Math.round(parsedTotal * 100) / 100
      : 0;

  // Compute known price sum & distributed price per selected item
  let knownEstimateSum = 0;
  let knownCount = 0;
  let pinnedSum = 0;
  const unpinnedItems: { item: BazarListItem; est: number }[] = [];

  for (const it of selectedItems) {
    const q = parseNumericInput(qtysStr[it.id] || '');
    const qty = Number.isFinite(q) && q > 0 ? q : it.plannedQty || 1;
    const est = getItemEstimate(it, qty);
    if (est > 0) {
      knownEstimateSum += est;
      knownCount++;
    }
    if (pinnedMap[it.id] !== undefined) {
      const pVal = parseNumericInput(pinnedMap[it.id]);
      pinnedSum += Number.isFinite(pVal) && pVal >= 0 ? pVal : 0;
    } else {
      unpinnedItems.push({ item: it, est });
    }
  }

  const remainingToDistribute = Math.max(0, Math.round((validTotal - pinnedSum) * 100) / 100);
  const unpinnedEstSum = unpinnedItems.reduce((s, u) => s + u.est, 0);

  const distributedPrices: Record<string, number> = {};
  for (const it of selectedItems) {
    if (pinnedMap[it.id] !== undefined) {
      const pVal = parseNumericInput(pinnedMap[it.id]);
      distributedPrices[it.id] =
        Number.isFinite(pVal) && pVal >= 0 ? Math.round(pVal * 100) / 100 : 0;
    }
  }

  if (unpinnedItems.length > 0) {
    let runningAllocated = 0;
    unpinnedItems.forEach((u, idx) => {
      let share = 0;
      if (idx === unpinnedItems.length - 1) {
        share = Math.max(0, Math.round((remainingToDistribute - runningAllocated) * 100) / 100);
      } else if (unpinnedEstSum > 0) {
        share = Math.round(((remainingToDistribute * u.est) / unpinnedEstSum) * 100) / 100;
        runningAllocated += share;
      } else {
        share = Math.round((remainingToDistribute / unpinnedItems.length) * 100) / 100;
        runningAllocated += share;
      }
      distributedPrices[u.item.id] = share;
    });
  }

  const allocatedGrandTotal = Math.round(
    selectedItems.reduce((s, it) => s + (distributedPrices[it.id] || 0), 0) * 100
  ) / 100;

  const adjustmentDiff =
    knownEstimateSum > 0 && validTotal > 0
      ? Math.round((validTotal - knownEstimateSum) * 100) / 100
      : 0;

  const isOwnMoney = budget.sourceType === 'own_money';
  const lowBalance = isOwnMoney && validTotal > balances[account];

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0) {
      setError(isEn ? 'Select at least one item' : 'কমপক্ষে একটি আইটেম নির্বাচন করুন');
      return;
    }
    if (!totalStr.trim() || !Number.isFinite(parsedTotal) || parsedTotal < 0) {
      setError(isEn ? 'Enter the total paid amount' : 'দোকানে মোট কত টাকা দিয়েছেন তা লিখুন');
      return;
    }

    const entries = selectedItems.map((it) => {
      const q = parseNumericInput(qtysStr[it.id] || '');
      const actualQty = Number.isFinite(q) && q > 0 ? Math.round(q * 1000) / 1000 : it.plannedQty || 1;
      const actualUnit = it.actualUnit || it.unit;
      const actualTotalPrice = distributedPrices[it.id] ?? 0;
      const pricePerUnit =
        actualQty > 0 ? Math.round((actualTotalPrice / actualQty) * 100) / 100 : 0;
      return {
        itemId: it.id,
        actualQty,
        actualUnit,
        actualTotalPrice,
        pricePerUnit,
      };
    });

    onConfirm({
      shopName: editedShop.trim() || undefined,
      totalPaid: allocatedGrandTotal > 0 ? allocatedGrandTotal : validTotal,
      account: isOwnMoney ? account : undefined,
      entries,
    });
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Group Pay' : 'গ্রুপ পে'}
    >
      <div className="w-full sm:max-w-lg max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1.5">
              <Store className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
              <span className="truncate">
                {initialShopName || (isEn ? 'Other Shops' : 'অন্যান্য দোকান')} ·{' '}
                {isEn ? 'Group Pay' : 'গ্রুপ পে'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {isEn
                ? `${selectedItems.length} of ${items.length} items selected`
                : `${formatDigits(items.length, lang)}টির মধ্যে ${formatDigits(selectedItems.length, lang)}টি আইটেম নির্বাচিত`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-3.5">
          {/* Shop Name (optional / editable) */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isEn ? 'Shop Name (optional)' : 'দোকানের নাম (ঐচ্ছিক)'}
            </label>
            <input
              type="text"
              value={editedShop}
              onChange={(e) => setEditedShop(e.target.value)}
              placeholder={isEn ? 'e.g. Rahim Store' : 'যেমন: রহিম স্টোর'}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm"
            />
            {rememberedShops.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {rememberedShops
                  .filter((s) => s.toLowerCase() !== editedShop.trim().toLowerCase())
                  .slice(0, 5)
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setEditedShop(s)}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300"
                    >
                      {s}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Total Paid Input */}
          <div className="rounded-xl bg-[#FDE7F1]/70 dark:bg-[#E2136E]/10 border border-[#E2136E]/25 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Total Amount Paid to Shop (৳)' : 'দোকানে মোট কত টাকা দিয়েছেন? (৳)'}
              </label>
              {Object.keys(pinnedMap).length > 0 && (
                <button
                  type="button"
                  onClick={() => setPinnedMap({})}
                  className="text-[11px] font-semibold text-[#E2136E] dark:text-[#FF4D94] hover:underline"
                >
                  {isEn ? 'Auto-split all' : 'সব অটো-ভাগ করুন'}
                </button>
              )}
            </div>
            <input
              type="text"
              inputMode="decimal"
              autoFocus
              value={totalStr}
              onChange={(e) => setTotalStr(e.target.value)}
              placeholder="০"
              className="w-full min-h-[48px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#E2136E]/40 text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              {knownCount > 0 && (
                <span className="text-slate-600 dark:text-slate-400">
                  {isEn ? 'Known estimates:' : 'আনুমানিক যোগফল:'}{' '}
                  {formatTaka(knownEstimateSum, { lang })}
                </span>
              )}
              {adjustmentDiff < -0.01 && (
                <span className="px-2 py-0.5 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 font-bold">
                  {isEn ? 'Discount' : 'ছাড়'} {formatTaka(Math.abs(adjustmentDiff), { lang })}
                </span>
              )}
              {adjustmentDiff > 0.01 && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold">
                  {isEn ? 'Extra' : 'অতিরিক্ত'} {formatTaka(adjustmentDiff, { lang })}
                </span>
              )}
            </div>
          </div>

          {isOwnMoney && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn ? 'Account (Own Money)' : 'কোন অ্যাকাউন্ট থেকে দিচ্ছেন?'}
              </label>
              <AccountSelector<CashOrReserveAccountId>
                value={account}
                onChange={(a) => {
                  if (a !== 'loan') setAccount(a);
                }}
                balances={balances}
                lang={lang}
                includeReserve={allowPayingFromReserve || account === 'reserve'}
              />
              {lowBalance && (
                <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {isEn
                      ? 'Warning: Chosen account balance is less than this amount.'
                      : 'সতর্কতা: নির্বাচিত অ্যাকাউন্টের ব্যালেন্সের চেয়ে টাকার পরিমাণ বেশি।'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Distributed Items Editable Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>{isEn ? 'Item-wise Distribution (Editable)' : 'আইটেম অনুযায়ী ভাগ (সংশোধনযোগ্য)'}</span>
              <span className="tabular-nums text-[#E2136E] dark:text-[#FF4D94]">
                {formatTaka(allocatedGrandTotal, { lang })}
              </span>
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#ECECF1] dark:divide-[#2A2536] rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018]">
              {items.map((it) => {
                const included = Boolean(selectedMap[it.id]);
                const nm = isEn ? it.nameEn || it.name : it.nameBn || it.name;
                const isPinned = pinnedMap[it.id] !== undefined;
                const priceVal = isPinned
                  ? pinnedMap[it.id]
                  : distributedPrices[it.id] !== undefined
                    ? String(distributedPrices[it.id])
                    : '';

                return (
                  <div
                    key={it.id}
                    className={`p-2.5 flex items-center justify-between gap-2 ${
                      !included ? 'opacity-50' : ''
                    }`}
                  >
                    <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={included}
                        onChange={(e) =>
                          setSelectedMap((p) => ({ ...p, [it.id]: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#E2136E] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {nm}
                        </p>
                        <div className="flex items-center gap-1 mt-0.5 text-[11px] text-slate-500">
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={!included}
                            value={qtysStr[it.id] || ''}
                            onChange={(e) =>
                              setQtysStr((p) => ({ ...p, [it.id]: e.target.value }))
                            }
                            aria-label={isEn ? 'Quantity' : 'পরিমাণ'}
                            className="w-12 min-h-[26px] px-1.5 rounded bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-[11px] text-center tabular-nums"
                          />
                          <span>{getBazarUnitLabel(it.unit, lang)}</span>
                          {getItemEstimate(it) > 0 && (
                            <span className="tabular-nums">
                              · ~{formatTaka(getItemEstimate(it), { lang })}
                            </span>
                          )}
                        </div>
                      </div>
                    </label>

                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!included}
                        value={included ? priceVal : '0'}
                        onChange={(e) => {
                          const v = e.target.value;
                          setPinnedMap((prev) => {
                            if (!v.trim()) {
                              const next = { ...prev };
                              delete next[it.id];
                              return next;
                            }
                            return { ...prev, [it.id]: v };
                          });
                        }}
                        aria-label={isEn ? 'Price' : 'দাম'}
                        className={`w-20 min-h-[34px] px-2 rounded-lg text-right text-xs font-bold tabular-nums border ${
                          isPinned
                            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-400 dark:border-amber-700 text-[#1F2430] dark:text-[#F1EEF5]'
                            : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                        }`}
                      />
                      {isPinned && (
                        <button
                          type="button"
                          onClick={() =>
                            setPinnedMap((prev) => {
                              const next = { ...prev };
                              delete next[it.id];
                              return next;
                            })
                          }
                          title={isEn ? 'Unlock for auto-split' : 'অটো-ভাগ করুন'}
                          className="text-[10px] px-1 text-slate-400 hover:text-[#E2136E]"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {pinnedSum > validTotal && validTotal > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                {isEn
                  ? `Fixed item prices (${formatTaka(pinnedSum, { lang })}) exceed entered total.`
                  : `নির্ধারিত আইটেমের যোগফল (${formatTaka(pinnedSum, { lang })}) মোট টাকার চেয়ে বেশি।`}
              </p>
            )}
          </div>

          {error && <p className="text-xs text-[#E8590C] dark:text-[#FB923C]">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 wallet-btn-secondary"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              className="flex-[1.4] wallet-btn-primary gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{isEn ? 'Confirm Group Pay' : 'গ্রুপ পে সেভ করুন'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =============================================================================
// 4. FINISH TRIP ("বাজার শেষ") MODAL
// =============================================================================

interface BazarFinishTripModalProps {
  isOpen: boolean;
  lang: Language;
  boughtItems: BazarListItem[];
  budget: BazarTripBudget;
  balances: Record<AccountId | ReserveAccountId, number>;
  defaultAccount: CashOrReserveAccountId;
  allowPayingFromReserve?: boolean;
  onClose: () => void;
  onConfirm: (params: {
    account: CashOrReserveAccountId;
    date: string;
    recordMode: 'single' | 'per_category';
    leftoverAction?: BazarLeftoverAction;
    leftoverReturnedAmount?: number;
    leftoverKeptAmount?: number;
    returnAccount?: CashOrReserveAccountId;
    extraPaidAccount?: CashOrReserveAccountId;
  }) => void;
}

export const BazarFinishTripModal: React.FC<BazarFinishTripModalProps> = ({
  isOpen,
  lang,
  boughtItems,
  budget,
  balances,
  defaultAccount,
  allowPayingFromReserve = false,
  onClose,
  onConfirm,
}) => {
  const isEn = lang === 'en';
  const today = getTodayISO();

  const totalSpent =
    Math.round(boughtItems.reduce((s, i) => s + (i.actualTotalPrice || 0), 0) * 100) / 100;
  const isHomeBudget =
    (budget.sourceType || 'home_budget') === 'home_budget' && budget.tripBudget > 0;
  const fromWhomLabel = (budget.fromWhom || 'বাড়ি').trim() || 'বাড়ি';
  const leftover = isHomeBudget
    ? Math.max(0, Math.round((budget.tripBudget - totalSpent) * 100) / 100)
    : 0;
  const extra = isHomeBudget
    ? Math.max(0, Math.round((totalSpent - budget.tripBudget) * 100) / 100)
    : 0;

  const [account, setAccount] = useState<CashOrReserveAccountId>(
    budget.account || defaultAccount
  );
  const [date, setDate] = useState(today);
  const [recordMode, setRecordMode] = useState<'single' | 'per_category'>('single');
  const [leftoverAction, setLeftoverAction] =
    useState<BazarLeftoverAction>('returned_home');
  const [returnAccount, setReturnAccount] = useState<CashOrReserveAccountId>(defaultAccount);
  const [splitReturnedStr, setSplitReturnedStr] = useState(() =>
    leftover > 0 ? String(Math.round(leftover / 2)) : '0'
  );
  const [splitKeptStr, setSplitKeptStr] = useState(() =>
    leftover > 0 ? String(Math.round((leftover - Math.round(leftover / 2)) * 100) / 100) : '0'
  );
  const [extraPaidAccount, setExtraPaidAccount] =
    useState<CashOrReserveAccountId>(defaultAccount);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const lowBalance = isHomeBudget
    ? extra > 0 && extra > balances[extraPaidAccount]
    : totalSpent > balances[account];

  const handleSplitReturnedChange = (val: string) => {
    setSplitReturnedStr(val);
    const r = parseNumericInput(val);
    if (Number.isFinite(r) && r >= 0 && r <= leftover) {
      setSplitKeptStr(String(Math.round((leftover - r) * 100) / 100));
    }
  };

  const handleSplitKeptChange = (val: string) => {
    setSplitKeptStr(val);
    const k = parseNumericInput(val);
    if (Number.isFinite(k) && k >= 0 && k <= leftover) {
      setSplitReturnedStr(String(Math.round((leftover - k) * 100) / 100));
    }
  };

  const handleSubmit = () => {
    setError('');
    if (isHomeBudget && leftover > 0 && leftoverAction === 'split') {
      const r = parseNumericInput(splitReturnedStr);
      const k = parseNumericInput(splitKeptStr);
      if (
        !Number.isFinite(r) ||
        !Number.isFinite(k) ||
        r < 0 ||
        k < 0 ||
        Math.abs(r + k - leftover) > 0.05
      ) {
        setError(
          isEn
            ? `Returned + kept amounts must equal ${formatTaka(leftover, { lang })}`
            : `ফেরত ও রাখা টাকার যোগফল অবশ্যই ${formatTaka(leftover, { lang })} হতে হবে`
        );
        return;
      }
      onConfirm({
        account: returnAccount,
        date: date || today,
        recordMode: 'single',
        leftoverAction: 'split',
        leftoverReturnedAmount: Math.round(r * 100) / 100,
        leftoverKeptAmount: Math.round(k * 100) / 100,
        returnAccount,
      });
      return;
    }

    onConfirm({
      account: isHomeBudget
        ? extra > 0
          ? extraPaidAccount
          : leftoverAction === 'added_to_balance'
            ? returnAccount
            : defaultAccount
        : account,
      date: date || today,
      recordMode,
      leftoverAction: isHomeBudget && leftover > 0 ? leftoverAction : undefined,
      leftoverReturnedAmount:
        isHomeBudget && leftover > 0 && leftoverAction === 'returned_home'
          ? leftover
          : 0,
      leftoverKeptAmount:
        isHomeBudget && leftover > 0 && leftoverAction === 'added_to_balance'
          ? leftover
          : 0,
      returnAccount:
        isHomeBudget && leftover > 0 && leftoverAction === 'added_to_balance'
          ? returnAccount
          : undefined,
      extraPaidAccount: isHomeBudget && extra > 0 ? extraPaidAccount : undefined,
    });
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Finish Bazar Trip' : 'বাজার শেষ'}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Finish Bazar Trip' : 'বাজার শেষ করুন'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Card */}
        <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-1.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-400">
              {isEn ? 'Bought Items' : 'কেনা আইটেম'}
            </span>
            <span className="font-bold tabular-nums">
              {formatDigits(boughtItems.length, lang)} {isEn ? 'items' : 'টি'}
            </span>
          </div>
          {budget.tripBudget > 0 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">
                {isHomeBudget
                  ? isEn
                    ? `Home Budget (${fromWhomLabel}):`
                    : `বাড়ির বাজেট (${fromWhomLabel}):`
                  : isEn
                    ? 'Budget:'
                    : 'বাজেট:'}
              </span>
              <span className="font-bold tabular-nums">
                {formatTaka(budget.tripBudget, { lang })}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-400">
              {isEn ? 'Total Spent' : 'মোট খরচ'}
            </span>
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatTaka(totalSpent, { lang })}
            </span>
          </div>
          {budget.tripBudget > 0 && (
            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200 dark:border-slate-800 tabular-nums">
              <span className="text-slate-500">
                {isEn ? 'Difference:' : 'পার্থক্য:'}
              </span>
              <span
                className={`font-bold ${
                  totalSpent > budget.tripBudget
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {totalSpent < budget.tripBudget
                  ? isEn
                    ? `${formatTaka(budget.tripBudget - totalSpent, { lang })} left`
                    : `${formatTaka(budget.tripBudget - totalSpent, { lang })} বেঁচেছে`
                  : totalSpent > budget.tripBudget
                    ? isEn
                      ? `${formatTaka(totalSpent - budget.tripBudget, { lang })} extra`
                      : `${formatTaka(totalSpent - budget.tripBudget, { lang })} বেশি গেছে`
                    : isEn
                      ? 'Exact match'
                      : 'হুবহু সমান'}
              </span>
            </div>
          )}
        </div>

        {isHomeBudget ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#FDE7F1]/70 dark:bg-[#E2136E]/10 border border-[#E2136E]/25 px-3 py-2 text-[11px] text-[#B80F5A] dark:text-[#FF4D94]">
              {isEn
                ? `Budget came from ${fromWhomLabel} — not counted in your personal balance or Daily Expenses.`
                : `এই বাজেট ${fromWhomLabel} থেকে এসেছে — আপনার ব্যক্তিগত ব্যালেন্স বা দৈনিক খরচে যুক্ত হবে না।`}
            </div>

            {leftover > 0 && (
              <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200 tabular-nums">
                  {isEn
                    ? `What to do with remaining ${formatTaka(leftover, { lang })}?`
                    : `বাকি ${formatTaka(leftover, { lang })} কী করবেন?`}
                </p>

                <div className="space-y-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setLeftoverAction('returned_home')}
                    className={`w-full p-2.5 rounded-xl border text-left transition-colors ${
                      leftoverAction === 'returned_home'
                        ? 'border-emerald-600 bg-emerald-600/12 font-semibold text-emerald-900 dark:text-emerald-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEn ? `Returned to ${fromWhomLabel}` : `${fromWhomLabel}-তে ফেরত দিলাম`}
                  </button>

                  <button
                    type="button"
                    onClick={() => setLeftoverAction('added_to_balance')}
                    className={`w-full p-2.5 rounded-xl border text-left transition-colors ${
                      leftoverAction === 'added_to_balance'
                        ? 'border-emerald-600 bg-emerald-600/12 font-semibold text-emerald-900 dark:text-emerald-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEn ? 'Add to my balance (Income)' : 'আমার ব্যালেন্সে যোগ করুন'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setLeftoverAction('split')}
                    className={`w-full p-2.5 rounded-xl border text-left transition-colors ${
                      leftoverAction === 'split'
                        ? 'border-emerald-600 bg-emerald-600/12 font-semibold text-emerald-900 dark:text-emerald-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEn ? 'Split (Return part & keep part)' : 'ভাগ করুন (কিছু ফেরত, কিছু রাখি)'}
                  </button>
                </div>

                {leftoverAction === 'split' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                        {isEn ? 'Returned' : 'ফেরত দিলাম'}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={splitReturnedStr}
                        onChange={(e) => handleSplitReturnedChange(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                        {isEn ? 'Kept by me' : 'নিজে রাখলাম'}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={splitKeptStr}
                        onChange={(e) => handleSplitKeptChange(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {(leftoverAction === 'added_to_balance' || leftoverAction === 'split') && (
                  <div className="pt-1">
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isEn ? 'Add kept money to account:' : 'কোন অ্যাকাউন্টে যোগ হবে?'}
                    </label>
                    <AccountSelector
                      value={returnAccount}
                      onChange={(a) => setReturnAccount(a as CashAccountId)}
                      balances={balances}
                      lang={lang}
                    />
                  </div>
                )}
              </div>
            )}

            {extra > 0 && (
              <div className="space-y-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3.5">
                <p className="text-xs font-bold text-red-700 dark:text-red-300 tabular-nums">
                  {isEn
                    ? `Extra ${formatTaka(extra, { lang })} spent — paid from which account?`
                    : `অতিরিক্ত ${formatTaka(extra, { lang })} নিজের কোন অ্যাকাউন্ট থেকে দিয়েছেন?`}
                </p>
                <AccountSelector<CashOrReserveAccountId>
                  value={extraPaidAccount}
                  onChange={(a) => {
                    if (a !== 'loan') setExtraPaidAccount(a);
                  }}
                  balances={balances}
                  lang={lang}
                  includeReserve={allowPayingFromReserve}
                />
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isEn
                    ? `This deducts ${formatTaka(extra, { lang })} from your account and adds it to "Receivable" under "${fromWhomLabel}" in Debts (not as personal expense yet).`
                    : `এই ${formatTaka(extra, { lang })} অ্যাকাউন্ট থেকে কমবে এবং দেনা-পাওনায় "${fromWhomLabel}"-এর কাছে পাওনা হিসেবে যুক্ত হবে।`}
                </p>
              </div>
            )}

            {leftover === 0 && extra === 0 && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                {isEn
                  ? 'Exact budget match! No leftover or extra spending.'
                  : 'বাজেট ও খরচ হুবহু সমান হয়েছে! কোনো বাকি বা বাড়তি খরচ নেই।'}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isEn ? 'Pay from Account' : 'কোন অ্যাকাউন্ট থেকে খরচ হয়েছে'}
              </label>
              <AccountSelector<CashOrReserveAccountId>
                value={account}
                onChange={(a) => {
                  if (a !== 'loan') setAccount(a);
                }}
                balances={balances}
                lang={lang}
                includeReserve={allowPayingFromReserve || account === 'reserve'}
              />
            </div>

            {/* Recording mode */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn ? 'How to record in Daily Expenses?' : 'দৈনিক খরচে কীভাবে সেভ করবেন?'}
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setRecordMode('single')}
                  className={`p-3 rounded-xl border text-left text-xs transition-colors ${
                    recordMode === 'single'
                      ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] font-semibold'
                      : 'border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-slate-300'
                  }`}
                >
                  {isEn
                    ? '1. Single total expense ("Groceries")'
                    : '১. একটি মোট খরচ হিসেবে ("খুচরা বাজার")'}
                </button>
                <button
                  type="button"
                  onClick={() => setRecordMode('per_category')}
                  className={`p-3 rounded-xl border text-left text-xs transition-colors ${
                    recordMode === 'per_category'
                      ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] font-semibold'
                      : 'border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-slate-300'
                  }`}
                >
                  {isEn
                    ? '2. Separate expense per category (tagged "Bazar")'
                    : '২. ক্যাটাগরি অনুযায়ী আলাদা খরচ (প্রতিটিতে "বাজার" ট্যাগ)'}
                </button>
              </div>
            </div>
          </div>
        )}

        {lowBalance && (
          <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {isEn
                ? 'Warning: Account balance is less than the amount to deduct.'
                : 'সতর্কতা: নির্বাচিত অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই।'}
            </span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            {isEn ? 'Date' : 'তারিখ'}
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm"
          />
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {isEn
            ? 'Unticked items stay in your active list for the next market trip.'
            : 'যে আইটেমগুলো কেনা হয়নি সেগুলো পরের বাজারের জন্য লিস্টে থেকে যাবে।'}
        </p>

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 wallet-btn-secondary"
          >
            {isEn ? 'Cancel' : 'বাতিল'}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-[1.4] wallet-btn-primary"
          >
            {isEn ? 'Finish & Save' : 'বাজার শেষ করুন'}
          </button>
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 5. SAVED TEMPLATES & SHARE LIST MODAL
// =============================================================================

interface BazarTemplatesModalProps {
  isOpen: boolean;
  lang: Language;
  bazarList: BazarListItem[];
  tripBudget: number;
  templates: BazarSavedTemplate[];
  catalog: ResolvedBazarCatalog;
  onClose: () => void;
  onSaveTemplate: (name: string) => void;
  onLoadTemplate: (tpl: BazarSavedTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  onNotify: (msg: string) => void;
}

export const BazarTemplatesModal: React.FC<BazarTemplatesModalProps> = ({
  isOpen,
  lang,
  bazarList,
  tripBudget,
  templates,
  catalog,
  onClose,
  onSaveTemplate,
  onLoadTemplate,
  onDeleteTemplate,
  onNotify,
}) => {
  const isEn = lang === 'en';
  const [tplName, setTplName] = useState('');

  if (!isOpen) return null;

  const formattedShareText = (() => {
    const unticked = bazarList.filter((i) => !i.bought);
    const listToShare = unticked.length > 0 ? unticked : bazarList;
    if (listToShare.length === 0) return '';
    const groups = new Map<string, BazarListItem[]>();
    for (const item of listToShare) {
      const arr = groups.get(item.l1Id) || [];
      arr.push(item);
      groups.set(item.l1Id, arr);
    }
    const lines: string[] = [isEn ? 'Bazar List:' : 'বাজারের লিস্ট:'];
    for (const [l1Id, items] of groups.entries()) {
      const l1Name = getBazarNodeName(catalog.l1Map.get(l1Id), lang, l1Id);
      lines.push(`\n• ${l1Name}:`);
      for (const it of items) {
        const nm = isEn ? it.nameEn || it.name : it.nameBn || it.name;
        const vNote = it.varietyNote ? ` (${it.varietyNote})` : '';
        const shopTag = it.shopName ? ` [${it.shopName}]` : '';
        lines.push(
          `  - ${nm}${vNote}${shopTag}: ${formatDigits(it.plannedQty, lang)} ${getBazarUnitLabel(it.unit, lang)}`
        );
      }
    }
    if (tripBudget > 0) {
      lines.push(`\n${isEn ? 'Budget' : 'বাজেট'}: ${formatTaka(tripBudget, { lang })}`);
    }
    return lines.join('\n');
  })();

  const handleCopyShare = async (useWebShare: boolean) => {
    if (!formattedShareText) return;
    try {
      if (useWebShare && typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: isEn ? 'Bazar List' : 'বাজারের লিস্ট',
          text: formattedShareText,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(formattedShareText);
        onNotify(isEn ? 'List copied to clipboard' : 'লিস্ট কপি করা হয়েছে');
      }
    } catch {
      // User cancelled share
    }
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Templates & Share' : 'টেমপ্লেট ও শেয়ার'}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Saved Lists & Share' : 'সেভ করা লিস্ট ও শেয়ার'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Share / Copy */}
        {bazarList.length > 0 && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleCopyShare(false)}
              className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{isEn ? 'Copy List' : 'টেক্সট কপি'}</span>
            </button>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={() => void handleCopyShare(true)}
                className="flex-1 min-h-[42px] px-3 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isEn ? 'Share' : 'শেয়ার করুন'}</span>
              </button>
            )}
          </div>
        )}

        {/* Save current list as template */}
        {bazarList.length > 0 && (
          <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isEn
                ? 'Save current list as template (includes budget)'
                : 'বর্তমান লিস্ট টেমপ্লেট হিসেবে সেভ করুন (বাজেটসহ)'}
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder={isEn ? 'e.g. Weekly Groceries' : 'যেমন: সাপ্তাহিক বাজার'}
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const nm = tplName.trim();
                  if (!nm) return;
                  onSaveTemplate(nm);
                  setTplName('');
                }}
                disabled={!tplName.trim()}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#E2136E] disabled:opacity-40 text-white text-xs font-semibold"
              >
                {isEn ? 'Save' : 'সেভ'}
              </button>
            </div>
          </div>
        )}

        {/* Saved Templates List */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
            {isEn ? 'Saved List Templates' : 'সংরক্ষিত লিস্ট টেমপ্লেট'}
          </p>
          {templates.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              {isEn ? 'No saved templates yet' : 'কোনো টেমপ্লেট সেভ করা হয়নি'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-3 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onLoadTemplate(tpl);
                      onClose();
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {tpl.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatDigits(tpl.items.length, lang)}{' '}
                      {isEn ? 'items' : 'টি আইটেম'}
                      {tpl.budget ? ` · ${isEn ? 'Budget' : 'বাজেট'} ${formatTaka(tpl.budget, { lang })}` : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadTemplate(tpl)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94] text-xs font-semibold shrink-0"
                  >
                    {isEn ? 'Load' : 'ব্যবহার'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTemplate(tpl.id)}
                    aria-label={isEn ? 'Delete template' : 'মুছুন'}
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 6. CONFIRM DELETE FINISHED TRIP MODAL
// =============================================================================

export const BazarDeleteTripConfirmModal: React.FC<{
  trip: BazarFinishedTrip | null;
  linkedCounts?: {
    purchaseLogs: number;
    expenses: number;
    incomes: number;
    debts: number;
    transfers: number;
  };
  lang: Language;
  onCancel: () => void;
  onConfirm: (tripId: string) => void;
}> = ({ trip, linkedCounts, lang, onCancel, onConfirm }) => {
  const isEn = lang === 'en';
  if (!trip) return null;

  const bnParts: string[] = ['১টি বাজারের হিসাব'];
  const enParts: string[] = ['1 bazar trip'];
  if (linkedCounts) {
    if (linkedCounts.purchaseLogs > 0) {
      bnParts.push(`${formatDigits(linkedCounts.purchaseLogs, lang)}টি ক্রয় লগ`);
      enParts.push(`${linkedCounts.purchaseLogs} purchase log${linkedCounts.purchaseLogs > 1 ? 's' : ''}`);
    }
    if (linkedCounts.expenses > 0) {
      bnParts.push(`${formatDigits(linkedCounts.expenses, lang)}টি খরচ`);
      enParts.push(`${linkedCounts.expenses} expense${linkedCounts.expenses > 1 ? 's' : ''}`);
    }
    if (linkedCounts.incomes > 0) {
      bnParts.push(`${formatDigits(linkedCounts.incomes, lang)}টি আয়`);
      enParts.push(`${linkedCounts.incomes} income${linkedCounts.incomes > 1 ? 's' : ''}`);
    }
    if (linkedCounts.debts > 0) {
      bnParts.push(`${formatDigits(linkedCounts.debts, lang)}টি দেনা-পাওনা`);
      enParts.push(`${linkedCounts.debts} debt${linkedCounts.debts > 1 ? 's' : ''}`);
    }
    if (linkedCounts.transfers > 0) {
      bnParts.push(`${formatDigits(linkedCounts.transfers, lang)}টি ট্রান্সফার`);
      enParts.push(`${linkedCounts.transfers} transfer${linkedCounts.transfers > 1 ? 's' : ''}`);
    }
  }
  const joinBn = (arr: string[]) =>
    arr.length <= 1 ? arr[0] : `${arr.slice(0, -1).join(', ')} ও ${arr[arr.length - 1]}`;
  const joinEn = (arr: string[]) =>
    arr.length <= 1 ? arr[0] : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`;

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm max-h-full overflow-y-auto rounded-2xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {isEn ? 'Move Bazar Trip to Trash?' : 'এই বাজারের হিসাব মুছে ফেলবেন?'}
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {isEn
            ? `Deleting this trip (${formatTaka(trip.totalSpent, { lang })}) will move ${joinEn(enParts)} to Trash and restore balances. Everything can be restored from Trash for 30 days.`
            : `এটি মুছলে (${formatTaka(trip.totalSpent, { lang })}) ${joinBn(bnParts)} ট্র্যাশে যাবে এবং ব্যালেন্স আগের অবস্থায় ফিরবে। সবকিছু ট্র্যাশ থেকে ৩০ দিন পর্যন্ত ফেরত আনা যাবে।`}
        </p>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            {isEn ? 'Cancel' : 'বাতিল'}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(trip.id)}
            className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
          >
            {isEn ? 'Move to Trash' : 'ট্র্যাশে নিন'}
          </button>
        </div>
      </div>
    </div>
  );
};
