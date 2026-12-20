import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { BazarItemMeta, BazarUnit, Language } from '../types';
import { formatTaka, parseNumericInput } from '../utils/bengali';
import {
  BAZAR_UNITS,
  BazarSearchCandidate,
  getBazarNodeName,
  getBazarUnitLabel,
  ResolvedBazarCatalog,
  searchBazarCatalog,
} from '../utils/bazarCatalog';
import { BazarSmartLine, hasSmartIntent, parseBazarSmartInput } from '../utils/bazarSmartParser';
import { getBazarNodeEmoji } from '../utils/emoji';

export interface BazarSmartRow {
  /** The matched catalog item, or null to add the typed name as a new custom item. */
  candidate: BazarSearchCandidate | null;
  name: string;
  qty: number;
  unit: BazarUnit;
  price?: number;
}

interface BazarSmartAddCardProps {
  lang: Language;
  query: string;
  catalog: ResolvedBazarCatalog;
  bazarItemMeta: Record<string, BazarItemMeta>;
  onAddRows: (rows: BazarSmartRow[]) => void;
  /** Lets the search bar hide its "no match" shortcut while this card is showing. */
  onActiveChange?: (active: boolean) => void;
}

interface RowOverride {
  forName: string;
  candKey?: string; // catalog item id or 'custom'
  qty?: string;
  unit?: BazarUnit;
  price?: string;
}

const CUSTOM = 'custom';

export const BazarSmartAddCard: React.FC<BazarSmartAddCardProps> = ({
  lang,
  query,
  catalog,
  bazarItemMeta,
  onAddRows,
  onActiveChange,
}) => {
  const isEn = lang === 'en';
  const [overrides, setOverrides] = useState<Record<number, RowOverride>>({});
  const [removed, setRemoved] = useState<Record<number, true>>({});

  const lines: BazarSmartLine[] = useMemo(() => parseBazarSmartInput(query), [query]);
  const active = hasSmartIntent(lines);

  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange?.(false), [onActiveChange]);

  useEffect(() => {
    setRemoved({});
  }, [query]);

  // Up to 5 catalog matches for each typed name. Recently bought items come first; for equal
  // scores the catalog's own order wins (it lists the most common item first, e.g. chicken eggs).
  const options: BazarSearchCandidate[][] = useMemo(() => {
    const order = new Map(catalog.l3.map((n, i) => [n.id, i]));
    return lines.map((line) => {
      const found = searchBazarCatalog(line.nameText, catalog, bazarItemMeta);
      return [...found]
        .sort((a, b) => {
          const ar = bazarItemMeta[a.itemKey]?.lastBoughtAt ? 15 : 0;
          const br = bazarItemMeta[b.itemKey]?.lastBoughtAt ? 15 : 0;
          return (
            b.score + br - (a.score + ar) ||
            (order.get(a.itemKey) ?? 0) - (order.get(b.itemKey) ?? 0)
          );
        })
        .slice(0, 5);
    });
  }, [lines, catalog, bazarItemMeta]);

  if (!active) return null;

  const patch = (index: number, change: Partial<RowOverride>) => {
    const line = lines[index];
    if (!line) return;
    setOverrides((prev) => {
      const cur = prev[index];
      const keep = cur && cur.forName === line.nameText ? cur : { forName: line.nameText };
      return { ...prev, [index]: { ...keep, ...change } };
    });
  };

  const rows = lines.map((line, index) => {
    const o = overrides[index] && overrides[index].forName === line.nameText ? overrides[index] : undefined;
    const opts = options[index] || [];
    let candidate: BazarSearchCandidate | null = opts[0] || null;
    if (o?.candKey === CUSTOM) candidate = null;
    else if (o?.candKey) candidate = opts.find((c) => c.itemKey === o.candKey) || candidate;

    const meta = candidate ? bazarItemMeta[candidate.itemKey] : undefined;
    const unit: BazarUnit = o?.unit ?? line.unit ?? meta?.lastUnit ?? candidate?.l3.defaultUnit ?? 'pcs';
    const qtyText = o?.qty ?? String(line.qty ?? meta?.lastQty ?? 1);
    const parsedQty = parseNumericInput(qtyText);
    const qty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;
    const priceText = o?.price ?? (line.price !== null ? String(line.price) : '');
    const parsedPrice = priceText.trim() === '' ? NaN : parseNumericInput(priceText);
    const price = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : undefined;
    const name = candidate ? getBazarNodeName(candidate.l3, lang) : line.nameText;
    return { index, line, opts, candidate, unit, qtyText, qty, priceText, price, name };
  });

  const visibleRows = rows.filter((r) => !removed[r.index]);
  const blocking = visibleRows.filter((r) => r.qty <= 0);
  const canAdd = visibleRows.length > 0 && blocking.length === 0;

  const handleAdd = () => {
    if (!canAdd) return;
    onAddRows(
      visibleRows.map((r) => ({
        candidate: r.candidate,
        name: r.name,
        qty: r.qty,
        unit: r.unit,
        price: r.price,
      }))
    );
  };

  return (
    <div className="p-3 border-b border-[#ECECF1] dark:border-[#2A2536] bg-[#FDE7F1]/30 dark:bg-[#E2136E]/5 space-y-2">
      <div className="flex items-center gap-1.5">
        <Sparkles className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
        <span className="text-xs font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
          {isEn ? 'Smart add' : 'স্মার্ট যোগ'}
        </span>
        <span className="text-[11px] text-[#7A8190] dark:text-slate-400">
          {isEn ? '· check, then add' : '· দেখে নিয়ে যোগ করুন'}
        </span>
      </div>

      {visibleRows.map((r) => (
        <div
          key={r.index}
          className="rounded-[14px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-2.5 space-y-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base shrink-0" aria-hidden="true">
              {r.candidate ? getBazarNodeEmoji(r.candidate.l3.l1Id, r.candidate.l3.l2Id, r.candidate.l3.id) : '🛒'}
            </span>
            <select
              value={r.candidate ? r.candidate.itemKey : CUSTOM}
              onChange={(e) => patch(r.index, { candKey: e.target.value })}
              aria-label={isEn ? 'Matched item' : 'মিলে যাওয়া আইটেম'}
              className="flex-1 min-w-0 min-h-[38px] rounded-[10px] border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] px-2 text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate"
            >
              {r.opts.map((c) => (
                <option key={c.itemKey} value={c.itemKey}>
                  {getBazarNodeName(c.l3, lang)} — {isEn ? c.l2?.nameEn : c.l2?.nameBn}
                </option>
              ))}
              <option value={CUSTOM}>
                {isEn ? `New item: ${r.line.nameText}` : `নতুন আইটেম: ${r.line.nameText}`}
              </option>
            </select>
            <button
              type="button"
              onClick={() => setRemoved((prev) => ({ ...prev, [r.index]: true }))}
              aria-label={isEn ? 'Remove' : 'বাদ দিন'}
              className="min-h-[38px] min-w-[34px] flex items-center justify-center text-[#9AA1AF] hover:text-red-500"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              inputMode="decimal"
              value={r.qtyText}
              onChange={(e) => patch(r.index, { qty: e.target.value })}
              aria-label={isEn ? 'Quantity' : 'পরিমাণ'}
              className="w-16 min-h-[38px] px-2 rounded-[10px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-center font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
            />
            <select
              value={r.unit}
              onChange={(e) => patch(r.index, { unit: e.target.value as BazarUnit })}
              aria-label={isEn ? 'Unit' : 'একক'}
              className="min-h-[38px] rounded-[10px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-1.5 text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
            >
              {BAZAR_UNITS.map((u) => (
                <option key={u.id} value={u.id}>
                  {getBazarUnitLabel(u.id, lang)}
                </option>
              ))}
            </select>
            <div className="relative flex-1 min-w-0">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]">৳</span>
              <input
                type="text"
                inputMode="decimal"
                value={r.priceText}
                onChange={(e) => patch(r.index, { price: e.target.value })}
                placeholder={isEn ? 'Price (optional)' : 'দাম (ঐচ্ছিক)'}
                aria-label={isEn ? 'Estimated price' : 'আনুমানিক দাম'}
                className="w-full min-h-[38px] pl-6 pr-2 rounded-[10px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
              />
            </div>
          </div>

          <div className="text-[11px] font-semibold">
            {r.qty <= 0 ? (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                {isEn ? 'Enter the quantity' : 'পরিমাণ দিন'}
              </span>
            ) : r.candidate ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isEn ? 'Found in catalog' : 'ক্যাটালগে পাওয়া গেছে'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                {isEn ? 'Not in catalog — will be added as a new item' : 'ক্যাটালগে নেই — নতুন আইটেম হিসেবে যোগ হবে'}
              </span>
            )}
            {r.price ? <span className="ml-2 text-[#7A8190]">{formatTaka(r.price, { lang })}</span> : null}
          </div>
        </div>
      ))}

      {visibleRows.length > 0 && (
        <button
          type="button"
          onClick={handleAdd}
          disabled={!canAdd}
          className="w-full min-h-[46px] rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          {isEn
            ? `Add ${visibleRows.length} ${visibleRows.length === 1 ? 'item' : 'items'} to list`
            : `${visibleRows.length}টি আইটেম লিস্টে যোগ করুন`}
        </button>
      )}
    </div>
  );
};
