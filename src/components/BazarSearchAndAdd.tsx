import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  EyeOff,
  Mic,
  Plus,
  Search,
  Sparkles,
  Star,
  Store,
  Undo2,
  X,
} from 'lucide-react';
import {
  BazarCatalogLevel1,
  BazarCatalogLevel2,
  BazarCatalogLevel3,
  BazarItemMeta,
  BazarListItem,
  BazarUnit,
  Language,
} from '../types';
import {
  formatDigits,
  formatTaka,
  parseNumericInput,
} from '../utils/bengali';
import {
  BAZAR_UNITS,
  BazarSearchCandidate,
  getBazarNodeName,
  getBazarUnitLabel,
  makeBazarItemKey,
  matchesBazarQuery,
  ResolvedBazarCatalog,
  searchBazarCatalog,
} from '../utils/bazarCatalog';
import { getBazarNodeEmoji } from '../utils/emoji';
import { BazarSmartAddCard, BazarSmartRow } from './BazarSmartAddCard';
import {
  BazarSmartItem,
  toBazarPayload,
} from '../utils/bazarSmartAdd';
import { detectBazarItems } from '../utils/bazarOffline';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  return typeof ctor === 'function'
    ? (ctor as new () => SpeechRecognitionInstance)
    : null;
}

export const HighlightedText: React.FC<{ text: string; query: string }> = ({
  text,
  query,
}) => {
  const q = query.trim();
  if (!q || !text) return <>{text}</>;
  const tokens = q
    .split(/\s+/)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean);
  if (tokens.length === 0) return <>{text}</>;

  const regex = new RegExp(`(${tokens.join('|')})`, 'ig');
  const parts = text.split(regex);
  if (parts.length <= 1) return <>{text}</>;

  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark
            key={idx}
            className="bg-amber-200/80 dark:bg-amber-500/30 text-slate-900 dark:text-amber-100 rounded-xs px-0.5"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
};

interface BazarSearchBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  lang: Language;
  catalog: ResolvedBazarCatalog;
  bazarList: BazarListItem[];
  bazarItemMeta: Record<string, BazarItemMeta>;
  onQuickAddCandidate: (candidate: BazarSearchCandidate, qty: number) => void;
  onOpenCustomAdd: (prefillName?: string) => void;
  onToggleFavorite: (itemKey: string) => void;
  /** When given, typing "kacha morich 250 gm" shows a Smart add preview that adds these rows. */
  onSmartAdd?: (rows: BazarSmartRow[]) => void;
}

export const BazarSearchBar: React.FC<BazarSearchBarProps> = ({
  query,
  onQueryChange,
  lang,
  catalog,
  bazarList,
  bazarItemMeta,
  onQuickAddCandidate,
  onOpenCustomAdd,
  onToggleFavorite,
  onSmartAdd,
}) => {
  const isEn = lang === 'en';
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [smartActive, setSmartActive] = useState(false);
  const [quickQtys, setQuickQtys] = useState<Record<string, string>>({});
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const SpeechCtor = useMemo(() => getSpeechRecognitionCtor(), []);

  const inListKeys = useMemo(
    () =>
      new Set(
        bazarList.map((i) =>
          makeBazarItemKey({
            catalogId: i.catalogId,
            l1Id: i.l1Id,
            l2Id: i.l2Id,
            name: i.name,
          })
        )
      ),
    [bazarList]
  );

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    const base = searchBazarCatalog(q, catalog, bazarItemMeta);
    // Prioritize: recent & frequent first, already-in-list flagged, then rest
    return [...base]
      .sort((a, b) => {
        const aRecent = bazarItemMeta[a.itemKey]?.lastBoughtAt ? 1 : 0;
        const bRecent = bazarItemMeta[b.itemKey]?.lastBoughtAt ? 1 : 0;
        const aIn = inListKeys.has(a.itemKey) ? 1 : 0;
        const bIn = inListKeys.has(b.itemKey) ? 1 : 0;
        return b.score + bRecent * 15 + bIn * 5 - (a.score + aRecent * 15 + aIn * 5);
      })
      .slice(0, 14);
  }, [query, catalog, bazarItemMeta, inListKeys]);

  const candidateById = useMemo(() => {
    const map = new Map<string, BazarSearchCandidate>();
    for (const l3 of catalog.l3) {
      const l2 = catalog.l2Map.get(l3.l2Id);
      const l1 = catalog.l1Map.get(l3.l1Id);
      map.set(l3.id, {
        l3,
        l2,
        l1,
        itemKey: l3.id,
        pathBn: `${l1?.nameBn || ''} › ${l2?.nameBn || ''} › ${l3.nameBn}`,
        pathEn: `${l1?.nameEn || ''} › ${l2?.nameEn || ''} › ${l3.nameEn}`,
        score: 0,
      });
    }
    return map;
  }, [catalog]);

  const recentItems = useMemo(() => {
    return Object.entries(bazarItemMeta)
      .filter(([, m]) => Boolean(m.lastBoughtAt))
      .sort((a, b) => (b[1].lastBoughtAt || 0) - (a[1].lastBoughtAt || 0))
      .map(([k]) => candidateById.get(k))
      .filter((c): c is BazarSearchCandidate => Boolean(c))
      .slice(0, 10);
  }, [bazarItemMeta, candidateById]);

  const frequentItems = useMemo(() => {
    return Object.entries(bazarItemMeta)
      .filter(([, m]) => (m.buyCount || 0) > 0)
      .sort((a, b) => (b[1].buyCount || 0) - (a[1].buyCount || 0))
      .map(([k]) => candidateById.get(k))
      .filter((c): c is BazarSearchCandidate => Boolean(c))
      .slice(0, 10);
  }, [bazarItemMeta, candidateById]);

  const favoriteItems = useMemo(() => {
    return Object.entries(bazarItemMeta)
      .filter(([, m]) => Boolean(m.favorite))
      .map(([k]) => candidateById.get(k))
      .filter((c): c is BazarSearchCandidate => Boolean(c));
  }, [bazarItemMeta, candidateById]);

  const [quickTab, setQuickTab] = useState<'recent' | 'frequent' | 'favorite'>('favorite');

  const handleVoiceSearch = () => {
    if (!SpeechCtor) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new SpeechCtor();
      rec.lang = isEn ? 'en-US' : 'bn-BD';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          onQueryChange(transcript);
          setDropdownOpen(true);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const quickChipList =
    quickTab === 'recent'
      ? recentItems
      : quickTab === 'frequent'
        ? frequentItems
        : favoriteItems;

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setDropdownOpen(true)}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setDropdownOpen(true);
          }}
          placeholder={
            isEn
              ? 'Search bazar items (e.g. mosur, onion, আলু, fish)...'
              : 'বাজারের জিনিস খুঁজুন (যেমন: আলু, mosur, মুরগি, ডাল)...'
          }
          className="w-full min-h-[46px] pl-10 pr-20 rounded-[18px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] placeholder:text-[#7A8190] focus:outline-none focus:ring-2 focus:ring-[#E2136E] shadow-[0_4px_16px_rgba(226,19,110,0.06)] dark:shadow-none"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {query && (
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                setDropdownOpen(false);
              }}
              aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          {SpeechCtor && (
            <button
              type="button"
              onClick={handleVoiceSearch}
              aria-label={isEn ? 'Voice search' : 'ভয়েস সার্চ'}
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors ${
                listening
                  ? 'bg-red-600 text-white animate-pulse'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Mic className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Instant Search Results Dropdown */}
        {dropdownOpen && query.trim().length > 0 && (
          <div className="mt-1.5 rounded-[18px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] shadow-xl overflow-hidden z-20">
            {onSmartAdd && (
              <BazarSmartAddCard
                lang={lang}
                query={query}
                catalog={catalog}
                bazarItemMeta={bazarItemMeta}
                activeList={bazarList}
                onActiveChange={setSmartActive}
                onOpenMoreSearch={(prefill) => {
                  setDropdownOpen(false);
                  onOpenCustomAdd(prefill);
                }}
                onAddRows={(rows) => {
                  onSmartAdd(rows);
                  onQueryChange('');
                  setDropdownOpen(false);
                }}
              />
            )}
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-[#ECECF1] dark:border-[#2A2536]">
              <span className="text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 tabular-nums">
                {searchResults.length > 0
                  ? isEn
                    ? `${searchResults.length} matching catalog items`
                    : `${formatDigits(searchResults.length, lang)}টি আইটেম পাওয়া গেছে`
                  : isEn
                    ? 'No catalog match'
                    : 'তালিকায় পাওয়া যায়নি'}
              </span>
              <button
                type="button"
                onClick={() => setDropdownOpen(false)}
                className="text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] px-2 py-1"
              >
                {isEn ? 'Hide' : 'লুকান'}
              </button>
            </div>

            {searchResults.length === 0 ? (
              smartActive ? null : (
              <div className="p-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenCustomAdd(query.trim());
                  }}
                  className="w-full min-h-[44px] px-4 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_4px_12px_rgba(226,19,110,0.2)]"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {isEn
                      ? `+ Add new: "${query.trim()}"`
                      : `+ নতুন যোগ করুন: "${query.trim()}"`}
                  </span>
                </button>
              </div>
              )
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                {searchResults.map((cand) => {
                  const meta = bazarItemMeta[cand.itemKey];
                  const isInList = inListKeys.has(cand.itemKey);
                  const isFav = Boolean(meta?.favorite);
                  const defaultQty = meta?.lastQty || 1;
                  const qtyStr =
                    quickQtys[cand.itemKey] !== undefined
                      ? quickQtys[cand.itemKey]
                      : String(defaultQty);
                  const parsedQty = parseNumericInput(qtyStr);
                  const addQty =
                    Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : defaultQty;
                  const unit = meta?.lastUnit || cand.l3.defaultUnit;

                  return (
                    <div
                      key={cand.itemKey}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[#FDE7F1]/30 dark:hover:bg-white/5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(cand.itemKey)}
                            aria-label={isEn ? 'Toggle favorite' : 'ফেভারিট'}
                            className="p-1 -ml-1 text-slate-400 hover:text-amber-500 shrink-0"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                isFav ? 'fill-amber-400 text-amber-500' : ''
                              }`}
                            />
                          </button>
                          <span className="text-sm shrink-0" aria-hidden="true">
                            {getBazarNodeEmoji(cand.l3.l1Id, cand.l3.l2Id, cand.l3.id)}
                          </span>
                          <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                            <HighlightedText
                              text={getBazarNodeName(cand.l3, lang)}
                              query={query}
                            />
                          </p>
                          {isInList && (
                            <span className="text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] shrink-0">
                              · {isEn ? 'In list' : 'লিস্টে আছে'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate mt-0.5 tabular-nums">
                          <HighlightedText
                            text={isEn ? cand.pathEn : cand.pathBn}
                            query={query}
                          />
                          {meta?.lastPrice ? (
                            <>
                              {' · '}
                              {isEn ? 'Last:' : 'শেষবার:'}{' '}
                              {formatDigits(meta.lastQty || 1, lang)}{' '}
                              {getBazarUnitLabel(unit, lang)} ·{' '}
                              {formatTaka(meta.lastPrice, { lang })}
                            </>
                          ) : null}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={qtyStr}
                          onChange={(e) =>
                            setQuickQtys((prev) => ({
                              ...prev,
                              [cand.itemKey]: e.target.value,
                            }))
                          }
                          aria-label={isEn ? 'Quantity' : 'পরিমাণ'}
                          className="w-12 min-h-[38px] px-1.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-center text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                        />
                        <span className="text-[11px] text-[#7A8190] dark:text-slate-400 w-9 truncate">
                          {getBazarUnitLabel(unit, lang)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onQuickAddCandidate(cand, addQty)}
                          aria-label={isEn ? 'Add to list' : 'লিস্টে যোগ করুন'}
                          className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-xs font-bold flex items-center justify-center gap-1"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenCustomAdd(query.trim());
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/40 dark:hover:bg-[#E2136E]/10 flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {isEn
                      ? `Or add "${query.trim()}" as custom item`
                      : `অথবা "${query.trim()}" কাস্টম আইটেম হিসেবে যোগ করুন`}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick Pick Row: Favorites / Recent / Frequent */}
      {(favoriteItems.length > 0 || recentItems.length > 0 || frequentItems.length > 0) && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['favorite', 'recent', 'frequent'] as const).map((t) => {
                const count =
                  t === 'favorite'
                    ? favoriteItems.length
                    : t === 'recent'
                      ? recentItems.length
                      : frequentItems.length;
                if (count === 0) return null;
                const active =
                  quickTab === t ||
                  (quickTab === 'favorite' && favoriteItems.length === 0 && t === 'recent');
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setQuickTab(t)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#E2136E] text-white'
                        : 'bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-300'
                    }`}
                  >
                    {t === 'favorite'
                      ? isEn
                        ? 'Favorites'
                        : 'ফেভারিট'
                      : t === 'recent'
                        ? isEn
                          ? 'Recent'
                          : 'সাম্প্রতিক'
                        : isEn
                          ? 'Frequent'
                          : 'প্রায়ই কেনা'}
                  </button>
                );
              })}
            </div>
          </div>

          {quickChipList.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {quickChipList.map((cand) => {
                const isIn = inListKeys.has(cand.itemKey);
                const meta = bazarItemMeta[cand.itemKey];
                return (
                  <button
                    key={cand.itemKey}
                    type="button"
                    onClick={() => onQuickAddCandidate(cand, meta?.lastQty || 1)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-medium whitespace-nowrap flex items-center gap-1.5 shrink-0 border transition-colors ${
                      isIn
                        ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/15 border-[#E2136E]/30 text-[#E2136E] dark:text-[#FF4D94]'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-slate-200 hover:border-[#E2136E]/45'
                    }`}
                  >
                    {isIn ? (
                      <Check className="w-3 h-3 text-[#E2136E] dark:text-[#FF4D94]" />
                    ) : (
                      <Plus className="w-3 h-3 text-[#E2136E] dark:text-[#FF4D94]" />
                    )}
                    <span className="text-sm leading-none shrink-0" aria-hidden="true">
                      {getBazarNodeEmoji(cand.l3.l1Id, cand.l3.l2Id, cand.l3.id)}
                    </span>
                    <span>{getBazarNodeName(cand.l3, lang)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// =============================================================================
// ADD / EDIT BAZAR ITEM MODAL (SEARCH + 3-LEVEL CASCADING + CUSTOM/RENAME/HIDE)
// =============================================================================

interface BazarAddEditModalProps {
  isOpen: boolean;
  lang: Language;
  catalog: ResolvedBazarCatalog;
  fullCatalogIncludingHidden: ResolvedBazarCatalog;
  bazarItemMeta: Record<string, BazarItemMeta>;
  activeList?: BazarListItem[];
  rememberedShops?: string[];
  initialItem?: BazarListItem | null;
  initialPrefillName?: string;
  onClose: () => void;
  onSaveItem: (
    item: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>,
    editId?: string
  ) => void;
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
}

export const BazarAddEditModal: React.FC<BazarAddEditModalProps> = ({
  isOpen,
  lang,
  catalog,
  fullCatalogIncludingHidden,
  bazarItemMeta,
  activeList = [],
  rememberedShops = [],
  initialItem,
  initialPrefillName,
  onClose,
  onSaveItem,
  onSaveCustomNode,
  onRenameNode,
  onToggleHideNode,
}) => {
  const isEn = lang === 'en';
  const defaultL1 = initialItem?.l1Id || catalog.l1[0]?.id || 'grocery';
  const firstL2 =
    catalog.l2.find((x) => x.l1Id === (initialItem?.l1Id || defaultL1))?.id || '';

  const [directQuery, setDirectQuery] = useState(initialPrefillName || '');
  const [l1Id, setL1Id] = useState(initialItem?.l1Id || defaultL1);
  const [l2Id, setL2Id] = useState(initialItem?.l2Id || firstL2);
  const [l3Id, setL3Id] = useState(initialItem?.catalogId || '');
  const [customName, setCustomName] = useState(
    initialItem && !initialItem.catalogId ? initialItem.name : initialPrefillName || ''
  );
  const [varietyNote, setVarietyNote] = useState(initialItem?.varietyNote || '');
  const [qtyStr, setQtyStr] = useState(
    initialItem ? String(initialItem.plannedQty) : '1'
  );
  const [unit, setUnit] = useState<BazarUnit>(initialItem?.unit || 'kg');
  const [estPriceStr, setEstPriceStr] = useState(
    initialItem?.estimatedPrice ? String(initialItem.estimatedPrice) : ''
  );
  const [shopName, setShopName] = useState(initialItem?.shopName || '');
  const [note, setNote] = useState(initialItem?.note || '');
  const [error, setError] = useState('');

  // Smart offline detection state (only used when adding a new item)
  const [smartQuery, setSmartQuery] = useState('');
  const [smartStatus, setSmartStatus] = useState<{
    isNew: boolean;
    label: string;
    isDuplicate: boolean;
    corrected?: boolean;
    originalText?: string;
  } | null>(null);
  const [smartExtraItems, setSmartExtraItems] = useState<BazarSmartItem[]>([]);
  const [smartExtraAdded, setSmartExtraAdded] = useState(0);
  const [smartSnapshot, setSmartSnapshot] = useState<{
    directQuery: string;
    l1Id: string;
    l2Id: string;
    l3Id: string;
    customName: string;
    qtyStr: string;
    unit: BazarUnit;
    estPriceStr: string;
    shopName: string;
  } | null>(null);

  // Per-level search & custom add/rename state
  const [l1Filter, setL1Filter] = useState('');
  const [l2Filter, setL2Filter] = useState('');
  const [l3Filter, setL3Filter] = useState('');
  const [manageLevel, setManageLevel] = useState<{
    mode: 'add' | 'rename' | 'hidden';
    level: 1 | 2 | 3;
    targetId?: string;
    nameBn: string;
    nameEn: string;
    unit: BazarUnit;
  } | null>(null);

  const l1List = useMemo(
    () =>
      catalog.l1.filter(
        (x) => !l1Filter.trim() || matchesBazarQuery([x.nameBn, x.nameEn], l1Filter)
      ),
    [catalog.l1, l1Filter]
  );

  const l2List = useMemo(
    () =>
      catalog.l2.filter(
        (x) =>
          x.l1Id === l1Id &&
          (!l2Filter.trim() || matchesBazarQuery([x.nameBn, x.nameEn], l2Filter))
      ),
    [catalog.l2, l1Id, l2Filter]
  );

  const l3List = useMemo(
    () =>
      catalog.l3.filter(
        (x) =>
          x.l2Id === l2Id &&
          (!l3Filter.trim() ||
            matchesBazarQuery([x.nameBn, x.nameEn, ...(x.aliases || [])], l3Filter))
      ),
    [catalog.l3, l2Id, l3Filter]
  );

  const directHits = useMemo(() => {
    if (!directQuery.trim()) return [];
    return searchBazarCatalog(directQuery, catalog, bazarItemMeta).slice(0, 8);
  }, [directQuery, catalog, bazarItemMeta]);

  const hiddenNodes = useMemo(() => {
    const visibleIds = new Set([
      ...catalog.l1.map((x) => x.id),
      ...catalog.l2.map((x) => x.id),
      ...catalog.l3.map((x) => x.id),
    ]);
    const hidden: { id: string; level: 1 | 2 | 3; label: string }[] = [];
    for (const n of fullCatalogIncludingHidden.l1) {
      if (!visibleIds.has(n.id)) hidden.push({ id: n.id, level: 1, label: getBazarNodeName(n, lang) });
    }
    for (const n of fullCatalogIncludingHidden.l2) {
      if (!visibleIds.has(n.id)) hidden.push({ id: n.id, level: 2, label: getBazarNodeName(n, lang) });
    }
    for (const n of fullCatalogIncludingHidden.l3) {
      if (!visibleIds.has(n.id)) hidden.push({ id: n.id, level: 3, label: getBazarNodeName(n, lang) });
    }
    return hidden;
  }, [catalog, fullCatalogIncludingHidden, lang]);

  if (!isOpen) return null;

  const selectedL1 = catalog.l1Map.get(l1Id);
  const selectedL2 = catalog.l2Map.get(l2Id);
  const selectedL3 = l3Id ? catalog.l3Map.get(l3Id) : undefined;

  const handleSelectL1 = (nextL1: string) => {
    setL1Id(nextL1);
    const firstSub = catalog.l2.find((x) => x.l1Id === nextL1)?.id || '';
    setL2Id(firstSub);
    setL3Id('');
  };

  const handleSelectL2 = (nextL2: string) => {
    setL2Id(nextL2);
    setL3Id('');
  };

  const applyL3Selection = (item: BazarCatalogLevel3) => {
    setL1Id(item.l1Id);
    setL2Id(item.l2Id);
    setL3Id(item.id);
    setCustomName('');
    setDirectQuery('');
    const meta = bazarItemMeta[item.id];
    const nextUnit = meta?.lastUnit || item.defaultUnit;
    setUnit(nextUnit);
    if (!initialItem) {
      const nextQty = meta?.lastQty || 1;
      setQtyStr(String(nextQty));
      if (meta?.lastPrice) {
        setEstPriceStr(String(Math.round(meta.lastPrice)));
      } else if (meta?.lastPricePerUnit) {
        setEstPriceStr(String(Math.round(meta.lastPricePerUnit * nextQty)));
      }
      if (!shopName.trim() && meta?.lastShop) {
        setShopName(meta.lastShop);
      }
    }
  };

  const applySmartDetection = (rawQuery: string, showEmptyError = false) => {
    const q = rawQuery.trim();
    if (!q || initialItem) return;
    setError('');
    setSmartExtraAdded(0);
    setSmartSnapshot((prev) =>
      prev || {
        directQuery,
        l1Id,
        l2Id,
        l3Id,
        customName,
        qtyStr,
        unit,
        estPriceStr,
        shopName,
      }
    );

    const items = detectBazarItems(q, {
      catalog,
      bazarItemMeta,
      activeList,
      lang,
    });
    if (!items.length) {
      setSmartStatus(null);
      setSmartExtraItems([]);
      if (showEmptyError) {
        setError(
          isEn
            ? 'Could not detect an item. Try: tomato 2 kg 120 from Karim'
            : 'আইটেম বোঝা যায়নি। উদাহরণ: টমেটো ২ কেজি ১২০ করিম থেকে'
        );
      }
      return;
    }
    const [first, ...rest] = items;
    const meta = first.catalogId ? bazarItemMeta[first.catalogId] : undefined;
    const matchedNode = first.catalogId ? catalog.l3Map.get(first.catalogId) : undefined;
    const groupNode = catalog.l2Map.get(first.l2Id || '') || catalog.l1Map.get(first.l1Id || '');

    if (matchedNode) {
      setL1Id(matchedNode.l1Id);
      setL2Id(matchedNode.l2Id);
      setL3Id(matchedNode.id);
      setCustomName('');
      setDirectQuery('');
    } else {
      setL1Id(first.l1Id || 'others');
      setL2Id(first.l2Id || 'other_general');
      setL3Id('');
      setCustomName(first.name);
      setDirectQuery('');
    }

    const nextQty = first.qty ?? meta?.lastQty ?? 1;
    setQtyStr(String(nextQty));
    setUnit(first.unit ?? meta?.lastUnit ?? matchedNode?.defaultUnit ?? 'kg');

    if (first.price && first.price > 0) {
      setEstPriceStr(String(Math.round(first.price)));
    } else if (meta?.lastPrice && meta.lastPrice > 0) {
      setEstPriceStr(String(Math.round(meta.lastPrice)));
    } else if (meta?.lastPricePerUnit && meta.lastPricePerUnit > 0) {
      setEstPriceStr(String(Math.round(meta.lastPricePerUnit * nextQty)));
    }

    if (first.shopName) {
      setShopName(first.shopName);
    } else if (meta?.lastShop && !shopName.trim()) {
      setShopName(meta.lastShop);
    }

    const groupLabel = groupNode ? getBazarNodeName(groupNode, lang) : '';
    const itemLabel = matchedNode ? getBazarNodeName(matchedNode, lang) : first.name;
    setSmartStatus({
      isNew: Boolean(first.isNew || !matchedNode),
      label: groupLabel ? `${groupLabel} › ${itemLabel}` : itemLabel,
      isDuplicate: Boolean(first.isDuplicate),
      corrected: Boolean(first.corrected),
      originalText: first.originalText,
    });
    setSmartExtraItems(rest);
  };

  useEffect(() => {
    if (initialItem || !isOpen) return;
    const q = smartQuery.trim();
    if (q.length < 2) return;
    const timer = window.setTimeout(() => {
      applySmartDetection(q, false);
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smartQuery, isOpen, initialItem]);

  const handleSmartDetect = () => {
    applySmartDetection(smartQuery, true);
  };

  const handleUndoSmartDetect = () => {
    if (!smartSnapshot) return;
    setDirectQuery(smartSnapshot.directQuery);
    setL1Id(smartSnapshot.l1Id);
    setL2Id(smartSnapshot.l2Id);
    setL3Id(smartSnapshot.l3Id);
    setCustomName(smartSnapshot.customName);
    setQtyStr(smartSnapshot.qtyStr);
    setUnit(smartSnapshot.unit);
    setEstPriceStr(smartSnapshot.estPriceStr);
    setShopName(smartSnapshot.shopName);
    setSmartStatus(null);
    setSmartExtraItems([]);
    setSmartExtraAdded(0);
    setSmartSnapshot(null);
  };

  const handleAddExtraSmartItems = () => {
    if (!smartExtraItems.length) return;
    for (const extra of smartExtraItems) {
      onSaveItem(toBazarPayload(extra, lang));
    }
    setSmartExtraAdded(smartExtraItems.length);
    setSmartExtraItems([]);
  };

  const handleManageSubmit = () => {
    if (!manageLevel) return;
    const bn = manageLevel.nameBn.trim();
    const en = manageLevel.nameEn.trim() || bn;
    if (!bn && !manageLevel.nameEn.trim()) return;

    if (manageLevel.mode === 'add') {
      const res = onSaveCustomNode({
        level: manageLevel.level,
        l1Id: manageLevel.level >= 2 ? l1Id : undefined,
        l2Id: manageLevel.level === 3 ? l2Id : undefined,
        nameBn: bn || en,
        nameEn: en,
        defaultUnit: manageLevel.unit,
        isService: l1Id === 'services',
      });
      if (manageLevel.level === 1) {
        setL1Id(res.id);
        setL2Id('');
        setL3Id('');
      } else if (manageLevel.level === 2) {
        setL2Id(res.id);
        setL3Id('');
      } else {
        setL3Id(res.id);
        setUnit(manageLevel.unit);
      }
    } else if (manageLevel.mode === 'rename' && manageLevel.targetId) {
      onRenameNode(manageLevel.targetId, bn || en, en);
    }
    setManageLevel(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedNameBn = selectedL3?.nameBn || customName.trim();
    const resolvedNameEn = selectedL3?.nameEn || customName.trim();
    const resolvedName = isEn ? resolvedNameEn : resolvedNameBn;
    if (!resolvedName) {
      setError(isEn ? 'Select or enter an item name' : 'আইটেম নির্বাচন করুন বা নাম লিখুন');
      return;
    }
    const qty = parseNumericInput(qtyStr);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError(isEn ? 'Enter a valid quantity' : 'সঠিক পরিমাণ লিখুন');
      return;
    }
    const parsedEst = estPriceStr.trim() ? parseNumericInput(estPriceStr) : 0;
    if (estPriceStr.trim() && (!Number.isFinite(parsedEst) || parsedEst < 0)) {
      setError(isEn ? 'Invalid estimated price' : 'আনুমানিক দাম সঠিক নয়');
      return;
    }

    onSaveItem(
      {
        catalogId: selectedL3?.id,
        l1Id: l1Id || 'others',
        l2Id: l2Id || 'other_general',
        name: resolvedName,
        nameBn: resolvedNameBn,
        nameEn: resolvedNameEn,
        varietyNote: varietyNote.trim() || undefined,
        plannedQty: Math.round(qty * 1000) / 1000,
        unit,
        estimatedPrice: parsedEst > 0 ? Math.round(parsedEst * 100) / 100 : undefined,
        shopName: shopName.trim() || undefined,
        note: note.trim() || undefined,
      },
      initialItem?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={
        initialItem
          ? isEn
            ? 'Edit Bazar Item'
            : 'বাজারের আইটেম এডিট'
          : isEn
            ? 'Add Bazar Item'
            : 'বাজারের আইটেম যোগ করুন'
      }
    >
      <div className="w-full sm:max-w-lg max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
            {initialItem
              ? isEn
                ? 'Edit Bazar Item'
                : 'আইটেম পরিবর্তন করুন'
              : isEn
                ? 'Add to Bazar List'
                : 'বাজারের লিস্টে যোগ করুন'}
          </h3>
          <div className="flex items-center gap-1">
            {hiddenNodes.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setManageLevel({
                    mode: 'hidden',
                    level: 3,
                    nameBn: '',
                    nameEn: '',
                    unit: 'pcs',
                  })
                }
                className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[#7A8190] dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                {isEn
                  ? `Hidden (${hiddenNodes.length})`
                  : `লুকানো (${formatDigits(hiddenNodes.length, lang)})`}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Smart AI/offline detection bar (new items only) */}
        {!initialItem && (
          <div className="rounded-xl bg-[#FDE7F1]/40 dark:bg-[#E2136E]/10 border border-[#E2136E]/20 p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Sparkles className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={smartQuery}
                  onChange={(e) => setSmartQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSmartDetect();
                    }
                  }}
                  placeholder={
                    isEn
                      ? 'Type like: tomato 2 kg 120 from Karim'
                      : 'লিখুন: টমেটো ২ কেজি ১২০ করিম থেকে'
                  }
                  className="w-full min-h-[44px] pl-8 pr-2.5 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs sm:text-sm text-[#1F2430] dark:text-[#F1EEF5] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
              <button
                type="button"
                onClick={handleSmartDetect}
                disabled={!smartQuery.trim()}
                className="min-h-[44px] px-3 rounded-xl bg-[#E2136E] text-white text-xs font-bold shrink-0 inline-flex items-center justify-center gap-1 disabled:opacity-45 hover:bg-[#C61060]"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isEn ? 'Detect' : 'শনাক্ত'}</span>
              </button>
            </div>

            {smartStatus && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold ${
                    smartStatus.isNew
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/35 dark:text-amber-200'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/35 dark:text-emerald-200'
                  }`}
                >
                  {smartStatus.isNew ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="break-words">
                    {smartStatus.isNew
                      ? isEn
                        ? 'New item'
                        : 'নতুন আইটেম'
                      : isEn
                        ? `Detected: ${smartStatus.label}`
                        : `শনাক্ত: ${smartStatus.label}`}
                  </span>
                </span>

                {smartStatus.isDuplicate && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/25 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 font-bold">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    {isEn ? 'Already in list' : 'লিস্টে আগে থেকেই আছে'}
                  </span>
                )}

                {smartSnapshot && (
                  <button
                    type="button"
                    onClick={handleUndoSmartDetect}
                    className="min-h-[44px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[#E2136E] dark:text-[#FF4D94] font-bold underline underline-offset-2 hover:bg-white/60 dark:hover:bg-white/10"
                  >
                    <Undo2 className="w-3 h-3" />
                    {isEn ? 'Undo' : 'আগের অবস্থায় ফিরুন'}
                  </button>
                )}
              </div>
            )}

            {smartStatus?.corrected && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                {isEn ? 'Corrected' : 'ঠিক করা হয়েছে'}{' '}
                {smartStatus.originalText ? (
                  <span className="font-normal text-[#7A8190] dark:text-slate-400">
                    ({smartStatus.originalText})
                  </span>
                ) : null}
              </p>
            )}

            {smartExtraItems.length > 0 && (
              <button
                type="button"
                onClick={handleAddExtraSmartItems}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#1C1923] border border-[#E2136E]/35 text-[#E2136E] dark:text-[#FF4D94] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#FDE7F1]/60 dark:hover:bg-[#E2136E]/15"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isEn
                    ? `+${smartExtraItems.length} more detected. Add all to list`
                    : `+আরও ${formatDigits(smartExtraItems.length, lang)}টি শনাক্ত হয়েছে। সব লিস্টে যোগ করুন`}
                </span>
              </button>
            )}

            {smartExtraAdded > 0 && (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {isEn
                  ? `${smartExtraAdded} extra item(s) added to list`
                  : `আরও ${formatDigits(smartExtraAdded, lang)}টি আইটেম লিস্টে যোগ হয়েছে`}
              </p>
            )}
          </div>
        )}

        {/* Direct search inside Add Item modal */}
        <div className="space-y-1.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={directQuery}
              onChange={(e) => {
                setDirectQuery(e.target.value);
                if (!selectedL3) setCustomName(e.target.value);
              }}
              placeholder={
                isEn
                  ? 'Fast find (mosur, আলু, chicken, মাছ কাটানো)...'
                  : 'সরাসরি খুঁজুন (যেমন: আলু, mosur, মুরগি, মাছ কাটানো)...'
              }
              className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
            {directQuery && (
              <button
                type="button"
                onClick={() => setDirectQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {directHits.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-xl border border-[#ECECF1] dark:border-[#2A2536] divide-y divide-[#ECECF1] dark:divide-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018]">
              {directHits.map((hit) => (
                <button
                  key={hit.itemKey}
                  type="button"
                  onClick={() => applyL3Selection(hit.l3)}
                  className="w-full px-3 py-2 text-left hover:bg-[#FDE7F1]/50 dark:hover:bg-[#E2136E]/10 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-base leading-none shrink-0" aria-hidden="true">
                      {getBazarNodeEmoji(hit.l3.l1Id, hit.l3.l2Id, hit.l3.id)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                        <HighlightedText
                          text={getBazarNodeName(hit.l3, lang)}
                          query={directQuery}
                        />
                      </p>
                      <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate">
                        {isEn ? hit.pathEn : hit.pathBn}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] shrink-0">
                    {isEn ? 'Select' : 'বেছে নিন'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Clickable Path Breadcrumb Chips */}
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setL3Id('');
            }}
            className="px-2 py-1 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-200 font-medium hover:bg-slate-200 dark:hover:bg-white/10"
          >
            {getBazarNodeName(selectedL1, lang, isEn ? 'Category' : 'ক্যাটাগরি')}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => setL3Id('')}
            className="px-2 py-1 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-200 font-medium hover:bg-slate-200 dark:hover:bg-white/10"
          >
            {getBazarNodeName(selectedL2, lang, isEn ? 'Sub-category' : 'সাব-ক্যাটাগরি')}
          </button>
          {selectedL3 && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="px-2 py-1 rounded-lg bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#E2136E] dark:text-[#FF4D94] font-bold">
                {getBazarNodeName(selectedL3, lang)}
              </span>
            </>
          )}
        </div>

        {/* Inline Add/Rename/Restore Node Mini Panel */}
        {manageLevel && (
          <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3 space-y-2.5">
            {manageLevel.mode === 'hidden' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#1F2430] dark:text-slate-200">
                    {isEn ? 'Hidden Items (Tap to Restore)' : 'লুকানো আইটেম (ট্যাপ করে ফিরিয়ে আনুন)'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setManageLevel(null)}
                    className="text-xs text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {hiddenNodes.map((hn) => (
                    <button
                      key={hn.id}
                      type="button"
                      onClick={() => onToggleHideNode(hn.id)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-slate-200"
                    >
                      + {hn.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#1F2430] dark:text-slate-200">
                    {manageLevel.mode === 'rename'
                      ? isEn
                        ? 'Rename Entry'
                        : 'নাম পরিবর্তন করুন'
                      : isEn
                        ? `Add Level ${manageLevel.level} Entry`
                        : `নতুন লেভেল ${formatDigits(manageLevel.level, lang)} যোগ করুন`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setManageLevel(null)}
                    className="text-xs text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={manageLevel.nameBn}
                    onChange={(e) =>
                      setManageLevel((p) => (p ? { ...p, nameBn: e.target.value } : p))
                    }
                    placeholder={isEn ? 'Bengali name' : 'বাংলা নাম'}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                  />
                  <input
                    type="text"
                    value={manageLevel.nameEn}
                    onChange={(e) =>
                      setManageLevel((p) => (p ? { ...p, nameEn: e.target.value } : p))
                    }
                    placeholder={isEn ? 'English name (opt)' : 'ইংরেজি নাম (ঐচ্ছিক)'}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                  />
                </div>
                {manageLevel.mode === 'add' && manageLevel.level === 3 && (
                  <select
                    value={manageLevel.unit}
                    onChange={(e) =>
                      setManageLevel((p) =>
                        p ? { ...p, unit: e.target.value as BazarUnit } : p
                      )
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                  >
                    {BAZAR_UNITS.map((u) => (
                      <option key={u.id} value={u.id}>
                        {isEn ? u.en : u.bn}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={handleManageSubmit}
                  className="w-full min-h-[38px] rounded-lg bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white text-xs font-bold"
                >
                  {isEn ? 'Save' : 'সেভ করুন'}
                </button>
              </>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* 3-Level Cascading Selectors with Inline Search & Manage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Level 1 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span>{isEn ? '1. Category' : '১. ক্যাটাগরি'}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setManageLevel({
                        mode: 'add',
                        level: 1,
                        nameBn: '',
                        nameEn: '',
                        unit: 'pcs',
                      })
                    }
                    className="text-[#E2136E] dark:text-[#FF4D94] hover:underline font-bold"
                  >
                    + {isEn ? 'New' : 'নতুন'}
                  </button>
                  {selectedL1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setManageLevel({
                          mode: 'rename',
                          level: 1,
                          targetId: selectedL1.id,
                          nameBn: selectedL1.nameBn,
                          nameEn: selectedL1.nameEn,
                          unit: 'pcs',
                        })
                      }
                      aria-label={isEn ? 'Rename' : 'রিনেম'}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={l1Filter}
                onChange={(e) => setL1Filter(e.target.value)}
                placeholder={isEn ? 'Filter...' : 'ফিল্টার...'}
                className="w-full min-h-[34px] px-2.5 rounded-t-xl bg-[#F6F6F8] dark:bg-[#121018] border border-b-0 border-[#ECECF1] dark:border-[#2A2536] text-xs"
              />
              <select
                value={l1Id}
                onChange={(e) => handleSelectL1(e.target.value)}
                className="w-full min-h-[42px] px-2.5 rounded-b-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100"
              >
                {l1List.map((c: BazarCatalogLevel1) => (
                  <option key={c.id} value={c.id}>
                    {getBazarNodeEmoji(c.id)} {getBazarNodeName(c, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Level 2 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span>{isEn ? '2. Sub-category' : '২. সাব-ক্যাটাগরি'}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setManageLevel({
                        mode: 'add',
                        level: 2,
                        nameBn: '',
                        nameEn: '',
                        unit: 'pcs',
                      })
                    }
                    className="text-[#E2136E] dark:text-[#FF4D94] hover:underline font-bold"
                  >
                    + {isEn ? 'New' : 'নতুন'}
                  </button>
                  {selectedL2 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setManageLevel({
                            mode: 'rename',
                            level: 2,
                            targetId: selectedL2.id,
                            nameBn: selectedL2.nameBn,
                            nameEn: selectedL2.nameEn,
                            unit: 'pcs',
                          })
                        }
                        aria-label={isEn ? 'Rename' : 'রিনেম'}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleHideNode(selectedL2.id)}
                        aria-label={isEn ? 'Hide' : 'লুকান'}
                        className="text-slate-400 hover:text-red-500"
                      >
                        <EyeOff className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={l2Filter}
                onChange={(e) => setL2Filter(e.target.value)}
                placeholder={isEn ? 'Filter...' : 'ফিল্টার...'}
                className="w-full min-h-[34px] px-2.5 rounded-t-xl bg-[#F6F6F8] dark:bg-[#121018] border border-b-0 border-[#ECECF1] dark:border-[#2A2536] text-xs"
              />
              <select
                value={l2Id}
                onChange={(e) => handleSelectL2(e.target.value)}
                className="w-full min-h-[42px] px-2.5 rounded-b-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100"
              >
                {l2List.length === 0 && (
                  <option value="">{isEn ? 'No sub-category' : 'সাব-ক্যাটাগরি নেই'}</option>
                )}
                {l2List.map((c: BazarCatalogLevel2) => (
                  <option key={c.id} value={c.id}>
                    {getBazarNodeEmoji(c.l1Id, c.id)} {getBazarNodeName(c, lang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Level 3 */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              <span>{isEn ? '3. Item / Type' : '৩. আইটেম / ধরন'}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setManageLevel({
                      mode: 'add',
                      level: 3,
                      nameBn: '',
                      nameEn: '',
                      unit: l1Id === 'services' ? 'service' : 'kg',
                    })
                  }
                  className="text-[#E2136E] dark:text-[#FF4D94] hover:underline font-bold"
                >
                  + {isEn ? 'Add to catalog' : 'নতুন আইটেম'}
                </button>
                {selectedL3 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setManageLevel({
                          mode: 'rename',
                          level: 3,
                          targetId: selectedL3.id,
                          nameBn: selectedL3.nameBn,
                          nameEn: selectedL3.nameEn,
                          unit: selectedL3.defaultUnit,
                        })
                      }
                      aria-label={isEn ? 'Rename' : 'রিনেম'}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleHideNode(selectedL3.id);
                        setL3Id('');
                      }}
                      aria-label={isEn ? 'Hide' : 'লুকান'}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <EyeOff className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <input
              type="text"
              value={l3Filter}
              onChange={(e) => setL3Filter(e.target.value)}
              placeholder={isEn ? 'Filter items in sub-category...' : 'এই সাব-ক্যাটাগরির ভেতর খুঁজুন...'}
              className="w-full min-h-[34px] px-2.5 rounded-t-xl bg-[#F6F6F8] dark:bg-[#121018] border border-b-0 border-[#ECECF1] dark:border-[#2A2536] text-xs"
            />
            <select
              value={l3Id}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  setL3Id('');
                  return;
                }
                const found = catalog.l3Map.get(val);
                if (found) applyL3Selection(found);
              }}
              className="w-full min-h-[42px] px-2.5 rounded-b-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">
                {isEn ? '— Custom item name below —' : '— অথবা নিচে কাস্টম নাম লিখুন —'}
              </option>
              {l3List.map((item) => (
                <option key={item.id} value={item.id}>
                  {getBazarNodeEmoji(item.l1Id, item.l2Id, item.id)} {getBazarNodeName(item, lang)}
                </option>
              ))}
            </select>

            {!l3Id && (
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={isEn ? 'Enter custom item name' : 'কাস্টম আইটেমের নাম লিখুন'}
                className="w-full min-h-[42px] px-3 mt-1.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100"
              />
            )}
          </div>

          {/* Optional Variety / Sub-note */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isEn ? 'Variety / Size Note (optional)' : 'ধরন / নোট (ঐচ্ছিক, যেমন: পুরান চাল, বড় সাইজ)'}
            </label>
            <input
              type="text"
              value={varietyNote}
              onChange={(e) => setVarietyNote(e.target.value)}
              placeholder={isEn ? 'e.g. Old rice, large size' : 'যেমন: মিনিকেট – পুরান চাল / বড় সাইজ'}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Quantity, Unit, Estimated Price */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isEn ? 'Quantity' : 'পরিমাণ'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100 tabular-nums"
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

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isEn ? 'Est. ৳ (opt)' : 'আনুমানিক ৳'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={estPriceStr}
                onChange={(e) => setEstPriceStr(e.target.value)}
                placeholder="০"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isEn ? 'Shop (optional)' : 'দোকান (ঐচ্ছিক)'}
            </label>
            <div className="relative">
              <Store className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder={isEn ? 'e.g. Rahim Store, Fish Market...' : 'যেমন: রহিম স্টোর, সবজি বাজার, মাছের দোকান...'}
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
                  .slice(0, 8)
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setShopName(s)}
                      className="px-2.5 py-1 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] hover:bg-[#FDE7F1] dark:hover:bg-[#E2136E]/15 text-[11px] font-medium text-[#1F2430] dark:text-[#F1EEF5] border border-[#ECECF1] dark:border-[#2A2536]"
                    >
                      {s}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-300 mb-1">
              {isEn ? 'Extra Note (optional)' : 'মন্তব্য (ঐচ্ছিক)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isEn ? 'Brand, special note...' : 'ব্র্যান্ড বা বাড়তি নোট...'}
              className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base sm:text-sm text-[#1F2430] dark:text-[#F1EEF5]"
            />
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
              className="flex-[1.4] wallet-btn-primary"
            >
              {initialItem
                ? isEn
                  ? 'Save Changes'
                  : 'আপডেট করুন'
                : isEn
                  ? 'Add to List'
                  : 'লিস্টে যোগ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
