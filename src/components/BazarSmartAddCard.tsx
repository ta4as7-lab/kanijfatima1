import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { BazarItemMeta, BazarListItem, BazarUnit, Language } from '../types';
import { formatTaka, parseNumericInput } from '../utils/bengali';
import {
  BAZAR_UNITS,
  BazarSearchCandidate,
  getBazarNodeName,
  getBazarUnitLabel,
  ResolvedBazarCatalog,
} from '../utils/bazarCatalog';
import { getBazarNodeEmoji } from '../utils/emoji';
import {
  isSharedBazarBaseWord,
  learnBazarAlias,
  learnBazarItem,
} from '../utils/bazarLearn';
import {
  BazarOfflineItem,
  BazarSuggestion,
  detectBazarItems,
} from '../utils/bazarOffline';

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
  activeList?: BazarListItem[];
  onAddRows: (rows: BazarSmartRow[]) => void;
  /** Lets the search bar hide its "no match" shortcut while this card is showing. */
  onActiveChange?: (active: boolean) => void;
  /** Opens the full catalog search modal so the user can pick any item. */
  onOpenMoreSearch?: (prefillName: string) => void;
}

interface RowOverride {
  forRaw: string;
  selectedKey?: string; // catalogId | customKey | 'custom'
  customSuggestion?: BazarSuggestion;
  userChanged?: boolean;
  qty?: string;
  unit?: BazarUnit;
  price?: string;
}

const CUSTOM = 'custom';

function suggestionKey(s: BazarSuggestion): string {
  return s.catalogId || `custom::${s.l1Id}::${s.l2Id}::${s.nameBn.toLowerCase()}`;
}

export const BazarSmartAddCard: React.FC<BazarSmartAddCardProps> = ({
  lang,
  query,
  catalog,
  bazarItemMeta,
  activeList = [],
  onAddRows,
  onActiveChange,
  onOpenMoreSearch,
}) => {
  const isEn = lang === 'en';
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [overrides, setOverrides] = useState<Record<number, RowOverride>>({});
  const [removed, setRemoved] = useState<Record<number, true>>({});

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setDebouncedQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query]);

  const detected: BazarOfflineItem[] = useMemo(() => {
    const q = debouncedQuery.trim();
    if (q.length < 2) return [];
    return detectBazarItems(q, {
      catalog,
      bazarItemMeta,
      activeList,
      lang,
    });
  }, [debouncedQuery, catalog, bazarItemMeta, activeList, lang]);

  const active = detected.length > 0;

  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange?.(false), [onActiveChange]);

  useEffect(() => {
    setRemoved({});
  }, [debouncedQuery]);

  const makeCandidate = (s: BazarSuggestion): BazarSearchCandidate | null => {
    if (!s.catalogId) return null;
    const l3 = catalog.l3Map.get(s.catalogId);
    if (!l3) return null;
    const l2 = catalog.l2Map.get(l3.l2Id);
    const l1 = catalog.l1Map.get(l3.l1Id);
    return {
      l3,
      l2,
      l1,
      itemKey: l3.id,
      pathBn: `${l1?.nameBn || ''} › ${l2?.nameBn || ''} › ${l3.nameBn}`,
      pathEn: `${l1?.nameEn || ''} › ${l2?.nameEn || ''} › ${l3.nameEn}`,
      score: Math.round(s.score * 100),
    };
  };

  if (!active) return null;

  const patch = (index: number, change: Partial<RowOverride>) => {
    const item = detected[index];
    if (!item) return;
    const key = item.originalText || item.raw || item.name;
    setOverrides((prev) => {
      const cur = prev[index];
      const keep = cur && cur.forRaw === key ? cur : { forRaw: key };
      return { ...prev, [index]: { ...keep, ...change } };
    });
  };

  const rows = detected.map((item, index) => {
    const rawKey = item.originalText || item.raw || item.name;
    const o = overrides[index] && overrides[index].forRaw === rawKey ? overrides[index] : undefined;
    const suggestions = item.suggestions || [];

    // Resolve default selected suggestion:
    // For ambiguous rows with needsChoice=true, preselect NOTHING until user picks a chip.
    let defaultSug: BazarSuggestion | null = null;
    if (!item.isNew && !item.needsChoice) {
      defaultSug =
        (item.catalogId ? suggestions.find((s) => s.catalogId === item.catalogId) : undefined) ||
        suggestions[0] || {
          catalogId: item.catalogId,
          l1Id: item.l1Id || 'others',
          l2Id: item.l2Id || 'other_general',
          nameBn: item.nameBn || item.name,
          nameEn: item.nameEn || item.name,
          defaultUnit: item.unit || 'pcs',
          score: item.confidence || 0,
        };
    }

    let selectedSug: BazarSuggestion | null = defaultSug;
    if (o?.selectedKey === CUSTOM) {
      selectedSug = null;
    } else if (o?.customSuggestion) {
      selectedSug = o.customSuggestion;
    } else if (o?.selectedKey) {
      selectedSug = suggestions.find((s) => suggestionKey(s) === o.selectedKey) || selectedSug;
    }

    const candidate = selectedSug ? makeCandidate(selectedSug) : null;
    const metaKey = selectedSug?.catalogId;
    const meta = metaKey ? bazarItemMeta[metaKey] : undefined;

    const rawLower = (item.raw || '').toLowerCase();
    const typedUnitPresent =
      /\b(kg|kgs|kilo|g|gm|gms|gram|l|ltr|liter|litre|ml|pcs|pc|piece|hali|dozen|doz|packet|pkt|bundle|bdl)\b/i.test(
        rawLower
      ) || /(কেজি|কিলো|গ্রাম|লিটার|মিলি|পিস|টি|টা|হালি|ডজন|প্যাকেট|পাকেট|আঁটি|আটি|বান্ডিল)/.test(rawLower);

    const unit: BazarUnit =
      o?.unit ??
      (typedUnitPresent && item.unit
        ? item.unit
        : selectedSug
          ? meta?.lastUnit ?? selectedSug.defaultUnit ?? item.unit ?? 'pcs'
          : item.unit ?? 'pcs');

    const qtyText = o?.qty ?? String(item.qty ?? meta?.lastQty ?? 1);
    const parsedQty = parseNumericInput(qtyText);
    const qty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;

    const priceText =
      o?.price ?? (item.price !== null && item.price !== undefined ? String(item.price) : '');
    const parsedPrice = priceText.trim() === '' ? NaN : parseNumericInput(priceText);
    const price = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : undefined;

    const nameBn = selectedSug ? selectedSug.nameBn : item.nameBn || item.name;
    const nameEn = selectedSug ? selectedSug.nameEn : item.nameEn || item.name;
    const name = selectedSug
      ? isEn
        ? nameEn || nameBn
        : nameBn || nameEn
      : item.name;

    const l1Id = selectedSug?.l1Id || item.l1Id || 'others';
    const l2Id = selectedSug?.l2Id || item.l2Id || 'other_general';
    const catalogId = selectedSug?.catalogId;
    const needsChoice = Boolean(item.needsChoice && !o?.selectedKey);
    const selectedKey = needsChoice ? '' : selectedSug ? suggestionKey(selectedSug) : CUSTOM;
    const isUserChanged = Boolean(o?.userChanged);
    const isNew = !needsChoice && !selectedSug;
    const originalText = item.originalText || item.nameText || item.name;
    const showCorrected = Boolean(
      selectedSug &&
        (isUserChanged
          ? originalText.trim().toLowerCase() !== name.trim().toLowerCase()
          : item.corrected)
    );
    const chipLimit = item.ambiguous ? 4 : 3;

    return {
      index,
      item,
      originalText,
      suggestions,
      selectedSug,
      selectedKey,
      candidate,
      typedUnitPresent,
      l1Id,
      l2Id,
      catalogId,
      name,
      nameBn,
      nameEn,
      unit,
      qtyText,
      qty,
      priceText,
      price,
      isNew,
      isUserChanged,
      showCorrected,
      needsChoice,
      chipLimit,
    };
  });

  const visibleRows = rows.filter((r) => !removed[r.index]);
  const blocking = visibleRows.filter((r) => r.qty <= 0 || r.needsChoice);
  const canAdd = visibleRows.length > 0 && blocking.length === 0;

  const handleSelectChip = (rowIndex: number, sug: BazarSuggestion, typedUnitPresent: boolean) => {
    const key = suggestionKey(sug);
    const meta = sug.catalogId ? bazarItemMeta[sug.catalogId] : undefined;
    patch(rowIndex, {
      selectedKey: key,
      customSuggestion: sug,
      userChanged: true,
      ...(typedUnitPresent ? {} : { unit: meta?.lastUnit ?? sug.defaultUnit }),
    });
  };

  const handleAdd = () => {
    if (!canAdd) return;
    // Learn from every confirmed Smart Add row (weight 3 when user changed/picked a variant).
    for (const r of visibleRows) {
      const weight = r.isUserChanged ? 3 : 1;
      const learnPayload = {
        catalogId: r.catalogId,
        l1Id: r.l1Id,
        l2Id: r.l2Id,
        name: r.name,
        nameBn: r.nameBn,
        nameEn: r.nameEn,
        unit: r.unit,
      };
      const isExplicitPick = r.isUserChanged;
      learnBazarItem(r.originalText, learnPayload, weight, {
        explicitPhrase: isExplicitPick,
        baseQualifierKey: r.item.baseQualifierKey,
      });
      if (r.originalText && r.selectedSug) {
        const canonical = isEn ? r.nameEn || r.nameBn : r.nameBn || r.nameEn;
        if (
          r.originalText.trim().toLowerCase() !== canonical.trim().toLowerCase() &&
          (isExplicitPick || !isSharedBazarBaseWord(r.originalText))
        ) {
          learnBazarAlias(r.originalText, r.nameEn || r.nameBn, {
            explicitPhrase: isExplicitPick,
          });
        }
      }
    }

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
          className={`rounded-[14px] bg-white dark:bg-[#1C1923] border p-2.5 space-y-2 ${
            r.needsChoice
              ? 'border-amber-400 dark:border-amber-600'
              : 'border-[#ECECF1] dark:border-[#2A2536]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base shrink-0" aria-hidden="true">
              {r.needsChoice ? '🛒' : getBazarNodeEmoji(r.l1Id, r.l2Id, r.catalogId)}
            </span>
            <select
              value={r.selectedKey}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                if (val === CUSTOM) {
                  patch(r.index, {
                    selectedKey: CUSTOM,
                    customSuggestion: undefined,
                    userChanged: true,
                  });
                } else {
                  const found = r.suggestions.find((s) => suggestionKey(s) === val);
                  if (found) handleSelectChip(r.index, found, r.typedUnitPresent);
                }
              }}
              aria-label={isEn ? 'Matched item' : 'মিলে যাওয়া আইটেম'}
              className="flex-1 min-w-0 min-h-[38px] rounded-[10px] border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] px-2 text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate"
            >
              {r.needsChoice && (
                <option value="">
                  {isEn ? 'Several match, please choose' : 'একাধিক আছে, বাছুন'}
                </option>
              )}
              {r.suggestions.map((s) => {
                const k = suggestionKey(s);
                const l2 = catalog.l2Map.get(s.l2Id);
                return (
                  <option key={k} value={k}>
                    {isEn ? s.nameEn : s.nameBn}
                    {l2 ? ` — ${getBazarNodeName(l2, lang)}` : ''}
                  </option>
                );
              })}
              <option value={CUSTOM}>
                {isEn ? `New item: ${r.originalText}` : `নতুন আইটেম: ${r.originalText}`}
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

          {/* Ambiguity / Corrected / New / Shop badges */}
          {(r.needsChoice || r.showCorrected || r.isNew || r.item.shopName) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              {r.needsChoice && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold">
                  {isEn ? 'Several match, please choose' : 'একাধিক আছে, বাছুন'}
                </span>
              )}
              {r.showCorrected && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                  {isEn ? 'Corrected' : 'ঠিক করা হয়েছে'}
                </span>
              )}
              {r.showCorrected && (
                <span className="text-[#7A8190] dark:text-slate-400">
                  ({r.originalText})
                </span>
              )}
              {r.isNew && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold">
                  {isEn ? 'New' : 'নতুন'}
                </span>
              )}
              {r.item.shopName && (
                <span className="text-[#7A8190] dark:text-slate-400">
                  · {r.item.shopName}
                </span>
              )}
            </div>
          )}

          {/* Variant / suggestion chips (up to 4 when ambiguous, else 3) + More chip */}
          {(r.suggestions.length > 0 || onOpenMoreSearch) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {r.suggestions.slice(0, r.chipLimit).map((s) => {
                const k = suggestionKey(s);
                const selected = !r.needsChoice && r.selectedKey === k;
                const chipLabel = isEn ? s.nameEn : s.nameBn;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleSelectChip(r.index, s, r.typedUnitPresent)}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors ${
                      selected
                        ? 'bg-[#E2136E] text-white border-[#E2136E]'
                        : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-200 border-[#ECECF1] dark:border-[#2A2536] hover:border-[#E2136E]/40'
                    }`}
                  >
                    <span className="text-xs leading-none" aria-hidden="true">
                      {getBazarNodeEmoji(s.l1Id, s.l2Id, s.catalogId)}
                    </span>
                    <span>{chipLabel}</span>
                    <span className={selected ? 'text-white/80' : 'text-[#7A8190] dark:text-slate-400'}>
                      · {getBazarUnitLabel(s.defaultUnit, lang)}
                    </span>
                  </button>
                );
              })}
              {onOpenMoreSearch && (
                <button
                  type="button"
                  onClick={() => onOpenMoreSearch(r.originalText)}
                  className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold bg-white dark:bg-[#1C1923] text-[#E2136E] dark:text-[#FF4D94] border border-dashed border-[#E2136E]/40 hover:bg-[#FDE7F1]/50 dark:hover:bg-[#E2136E]/15"
                >
                  {isEn ? 'More' : 'আরও'}
                </button>
              )}
            </div>
          )}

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
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]">
                ৳
              </span>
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
            ) : r.needsChoice ? (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                {isEn ? 'Several match, please choose' : 'একাধিক আছে, বাছুন'}
              </span>
            ) : !r.isNew ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isEn ? 'Found in catalog' : 'ক্যাটালগে পাওয়া গেছে'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                {isEn
                  ? 'Not in catalog — will be added as a new item'
                  : 'ক্যাটালগে নেই — নতুন আইটেম হিসেবে যোগ হবে'}
              </span>
            )}
            {r.price ? (
              <span className="ml-2 text-[#7A8190]">{formatTaka(r.price, { lang })}</span>
            ) : null}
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
