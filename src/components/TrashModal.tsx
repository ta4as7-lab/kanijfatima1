import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, Trash2, X } from 'lucide-react';
import { Language, TrashEntry } from '../types';
import { formatDate, formatDigits, formatTaka } from '../utils/bengali';
import {
  getTrashDaysLeft,
  getTrashDefaultEmoji,
  getTrashItemBreakdown,
  getTrashPrimaryAmount,
  getTrashSearchText,
} from '../utils/trash';

type TrashFilterGroup =
  | 'all'
  | 'expense'
  | 'income'
  | 'transfer'
  | 'debt'
  | 'upcoming'
  | 'bazar_trip'
  | 'errand'
  | 'savings_goal'
  | 'loan'
  | 'template';

function matchesFilterGroup(entry: TrashEntry, group: TrashFilterGroup): boolean {
  if (group === 'all') return true;
  if (group === 'debt') {
    return (
      entry.kind === 'debt_tx' ||
      entry.kind === 'debt_batch' ||
      entry.kind === 'party_bundle'
    );
  }
  if (group === 'upcoming') {
    return entry.kind === 'upcoming' || entry.kind === 'estimated';
  }
  return entry.kind === group;
}

const FILTER_OPTIONS: {
  id: TrashFilterGroup;
  emoji: string;
  labelBn: string;
  labelEn: string;
}[] = [
  { id: 'all', emoji: '🗑️', labelBn: 'সব', labelEn: 'All' },
  { id: 'expense', emoji: '💸', labelBn: 'খরচ', labelEn: 'Expenses' },
  { id: 'income', emoji: '💰', labelBn: 'আয়', labelEn: 'Income' },
  { id: 'transfer', emoji: '🔁', labelBn: 'ট্রান্সফার', labelEn: 'Transfers' },
  { id: 'debt', emoji: '🤝', labelBn: 'দেনা-পাওনা', labelEn: 'Debts' },
  { id: 'upcoming', emoji: '📅', labelBn: 'আপকামিং', labelEn: 'Upcoming' },
  { id: 'bazar_trip', emoji: '🛒', labelBn: 'বাজার', labelEn: 'Bazar' },
  { id: 'errand', emoji: '🧾', labelBn: 'কাজ', labelEn: 'Errands' },
  { id: 'savings_goal', emoji: '🐷', labelBn: 'সঞ্চয়', labelEn: 'Savings' },
  { id: 'loan', emoji: '🏦', labelBn: 'ঋণ', labelEn: 'Loans' },
  { id: 'template', emoji: '⚡', labelBn: 'টেমপ্লেট', labelEn: 'Templates' },
];

interface TrashModalProps {
  isOpen: boolean;
  trash: TrashEntry[];
  lang: Language;
  onRestore: (trashId: string) => void;
  onDeletePermanent: (trashId: string) => void;
  onEmptyTrash: () => void;
  onClose: () => void;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  isOpen,
  trash,
  lang,
  onRestore,
  onDeletePermanent,
  onEmptyTrash,
  onClose,
}) => {
  const isEn = lang === 'en';
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<TrashFilterGroup>('all');

  const sortedItems = useMemo(
    () => [...trash].sort((a, b) => b.deletedAt - a.deletedAt),
    [trash]
  );

  const groupCounts = useMemo(() => {
    const counts = new Map<TrashFilterGroup, number>();
    for (const opt of FILTER_OPTIONS) {
      counts.set(
        opt.id,
        opt.id === 'all'
          ? sortedItems.length
          : sortedItems.filter((e) => matchesFilterGroup(e, opt.id)).length
      );
    }
    return counts;
  }, [sortedItems]);

  const visibleFilterOptions = useMemo(() => {
    return FILTER_OPTIONS.filter(
      (opt) => opt.id === 'all' || (groupCounts.get(opt.id) || 0) > 0 || activeGroup === opt.id
    );
  }, [groupCounts, activeGroup]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedItems.filter((entry) => {
      if (!matchesFilterGroup(entry, activeGroup)) return false;
      if (!q) return true;
      return getTrashSearchText(entry).includes(q);
    });
  }, [sortedItems, activeGroup, searchQuery]);

  if (!isOpen) return null;

  const now = Date.now();

  return (
    <div
      className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Trash' : 'ট্র্যাশ'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-4 sm:p-5 shadow-2xl animate-wallet-in space-y-3.5">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-[#FEF6E9] dark:bg-[#F5A524]/20 text-[#D97706] flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'Trash' : 'ট্র্যাশ'}
                {sortedItems.length > 0 && (
                  <span className="ml-1.5 text-xs font-bold text-[#7A8190] dark:text-[#A496A4] tabular-nums">
                    ({formatDigits(sortedItems.length, lang)})
                  </span>
                )}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
                {isEn
                  ? 'Deleted items are kept for 30 days'
                  : 'মুছে ফেলা হিসাব ৩০ দিন পর্যন্ত এখানে থাকে'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {sortedItems.length > 0 && (
          <div className="space-y-2.5">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#7A8190] dark:text-[#A496A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isEn ? 'Search deleted items...' : 'মুছে ফেলা হিসাব খুঁজুন...'
                }
                className="w-full min-h-[40px] pl-9 pr-9 rounded-xl bg-[#F6F6F8] dark:bg-[#150B14] border border-[rgba(226,19,110,0.10)] text-xs font-medium text-[#1F2430] dark:text-[#F5EFF4] placeholder:text-[#7A8190] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[#7A8190] hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filter chips by type */}
            {visibleFilterOptions.length > 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {visibleFilterOptions.map((opt) => {
                  const count = groupCounts.get(opt.id) || 0;
                  const selected = activeGroup === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setActiveGroup(opt.id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 border transition-colors ${
                        selected
                          ? 'bg-[#E2136E] text-white border-[#E2136E] shadow-xs'
                          : 'bg-[#FFF4F9]/60 dark:bg-[#150B14] text-[#1F2430] dark:text-[#E5DCE4] border-[rgba(226,19,110,0.10)] hover:bg-pink-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <span>{opt.emoji}</span>
                      <span>{isEn ? opt.labelEn : opt.labelBn}</span>
                      <span
                        className={`tabular-nums ${
                          selected ? 'text-white/90' : 'text-[#7A8190] dark:text-[#A496A4]'
                        }`}
                      >
                        ({formatDigits(count, lang)})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {sortedItems.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF4F9] dark:bg-white/5 text-[#E2136E]/60 mx-auto flex items-center justify-center">
              <Trash2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
              {isEn ? 'Trash is empty' : 'ট্র্যাশ খালি আছে'}
            </p>
            <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
              {isEn
                ? 'Deleted expenses, debts, trips, or records will appear here for 30 days.'
                : 'মুছে ফেলা খরচ, দেনা-পাওনা, বাজার বা যেকোনো হিসাব ৩০ দিন এখানে থাকবে।'}
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
              {isEn ? 'No matching items in Trash' : 'খুঁজে পাওয়া যায়নি'}
            </p>
            <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
              {isEn
                ? 'Try clearing the search or choosing another type filter.'
                : 'অন্য ধরন বেছে নিন বা সার্চ লেখাটি মুছে দেখুন।'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredItems.map((entry) => {
              const deletedDateISO = new Date(entry.deletedAt).toISOString().slice(0, 10);
              const daysLeft = getTrashDaysLeft(entry, now);
              const emoji = getTrashDefaultEmoji(entry);
              const primaryAmount = getTrashPrimaryAmount(entry);
              const breakdown = getTrashItemBreakdown(entry, lang);
              const isExpiringSoon = daysLeft <= 3;

              return (
                <div
                  key={entry.id}
                  className="rounded-2xl border border-[rgba(226,19,110,0.10)] bg-[#FFF4F9]/50 dark:bg-[#150B14] p-3 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] flex items-center justify-center text-base shrink-0">
                      {emoji}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                          {isEn ? entry.labelEn : entry.labelBn}
                        </p>
                        {typeof primaryAmount === 'number' && (
                          <span className="text-sm font-extrabold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums shrink-0">
                            {formatTaka(primaryAmount, { lang })}
                          </span>
                        )}
                      </div>

                      {(entry.partyOrSubject || breakdown.length > 0) && (
                        <p className="text-[11px] font-medium text-[#555D6D] dark:text-[#C5B9C5] leading-snug">
                          {[entry.partyOrSubject, ...breakdown].filter(Boolean).join(' · ')}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#7A8190] dark:text-[#A496A4]">
                        <span>
                          {isEn ? 'Deleted ' : 'মুছে ফেলা: '}
                          {formatDate(deletedDateISO, lang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            isExpiringSoon
                              ? 'text-[#D97706] dark:text-[#FBBF24]'
                              : ''
                          }`}
                        >
                          {isEn
                            ? `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`
                            : `${formatDigits(daysLeft, lang)} দিন বাকি`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onRestore(entry.id)}
                      className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#E8F7F0] dark:bg-[#1FA971]/20 text-[#1FA971] text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>{isEn ? 'Restore' : 'ফিরিয়ে আনুন'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePermanent(entry.id)}
                      className="min-h-[36px] px-3 rounded-xl border border-red-200/80 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{isEn ? 'Delete permanently' : 'চিরতরে মুছুন'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={onEmptyTrash}
              className="w-full min-h-[42px] rounded-xl border border-red-200 dark:border-red-900/40 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              {isEn ? 'Empty Trash' : 'ট্র্যাশ খালি করুন'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
