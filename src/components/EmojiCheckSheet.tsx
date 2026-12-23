import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Smile, X } from 'lucide-react';
import { HisabData, Language } from '../types';
import { formatDigits } from '../utils/bengali';
import {
  getParentCategories,
  getParentCategoryDef,
  getSubCategoriesForParent,
} from '../utils/categories';
import { getTwoLevelCategoryEmoji, isEmojiSupported } from '../utils/emoji';
import { copyTextToClipboard } from '../utils/exports';

interface EmojiCheckSheetProps {
  isOpen: boolean;
  onClose: () => void;
  data: HisabData;
  lang: Language;
  onNotify?: (msg: string) => void;
}

interface EmojiAuditRow {
  key: string;
  idLabel: string;
  nameBn: string;
  nameEn: string;
  color: string;
  definedEmoji: string;
  resolvedEmoji: string;
  supported: boolean;
  isFallback: boolean;
}

export const EmojiCheckSheet: React.FC<EmojiCheckSheetProps> = ({
  isOpen,
  onClose,
  data,
  lang,
  onNotify,
}) => {
  const isEn = lang === 'en';

  const { rows, totalCount, okCount, fallbackCount, failingRows } = useMemo(() => {
    if (!isOpen) {
      return {
        rows: [] as EmojiAuditRow[],
        totalCount: 0,
        okCount: 0,
        fallbackCount: 0,
        failingRows: [] as EmojiAuditRow[],
      };
    }

    const list: EmojiAuditRow[] = [];
    const parents = getParentCategories(
      data.customParentCategories,
      data.categoryOverrides,
      [],
      {},
      true,
      true
    );

    for (const p of parents) {
      const pDef = getParentCategoryDef(
        p.id,
        data.customParentCategories,
        data.categoryOverrides
      );
      const definedParentEmoji = pDef.emoji || '📦';
      const resolvedParentEmoji = getTwoLevelCategoryEmoji(
        p.id,
        'general',
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides,
        data.errandCategories
      );
      const parentSupported = isEmojiSupported(definedParentEmoji);
      const parentIsOthers = p.id === 'others';
      const parentFallback =
        !parentIsOthers &&
        (resolvedParentEmoji === '📦' || resolvedParentEmoji !== definedParentEmoji);

      list.push({
        key: `parent:${p.id}`,
        idLabel: p.id,
        nameBn: pDef.nameBn,
        nameEn: pDef.nameEn,
        color: pDef.color || '#64748B',
        definedEmoji: definedParentEmoji,
        resolvedEmoji: resolvedParentEmoji,
        supported: parentSupported,
        isFallback: parentFallback,
      });

      const subs = getSubCategoriesForParent(
        p.id,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides,
        [],
        {},
        true,
        data.errandCategories
      );

      for (const s of subs) {
        if (s.isGeneral || s.id === 'general') continue;
        const definedSubEmoji = s.emoji || definedParentEmoji;
        const resolvedSubEmoji = getTwoLevelCategoryEmoji(
          p.id,
          s.id,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides,
          data.errandCategories
        );
        const subSupported = isEmojiSupported(definedSubEmoji);
        const subIsOthersBox = p.id === 'others' && definedSubEmoji === '📦';
        const subFallback =
          !subIsOthersBox &&
          (resolvedSubEmoji === '📦' || resolvedSubEmoji !== definedSubEmoji);

        list.push({
          key: `sub:${p.id}::${s.id}`,
          idLabel: `${p.id} / ${s.id}`,
          nameBn: `${pDef.nameBn} › ${s.nameBn}`,
          nameEn: `${pDef.nameEn} › ${s.nameEn}`,
          color: s.color || pDef.color || '#64748B',
          definedEmoji: definedSubEmoji,
          resolvedEmoji: resolvedSubEmoji,
          supported: subSupported,
          isFallback: subFallback,
        });
      }
    }

    const fails = list.filter((r) => r.isFallback);
    return {
      rows: list,
      totalCount: list.length,
      okCount: list.length - fails.length,
      fallbackCount: fails.length,
      failingRows: fails,
    };
  }, [
    isOpen,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    data.errandCategories,
  ]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleCopyReport = async () => {
    const lines = [
      `Amar Hisab Emoji Check — Total ${totalCount}, OK ${okCount}, Fallback ${fallbackCount}`,
      ...failingRows.map(
        (r) =>
          `${r.idLabel} | defined: ${r.definedEmoji} | resolved: ${r.resolvedEmoji} | canvas: ${r.supported}`
      ),
    ];
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      onNotify?.(
        isEn ? 'Emoji report copied' : 'ইমোজি রিপোর্ট কপি হয়েছে'
      );
    } else {
      onNotify?.(
        isEn ? 'Could not copy report' : 'রিপোর্ট কপি করা যায়নি'
      );
    }
  };

  return createPortal(
    <div
      className="fixed modal-above-nav z-[95] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Emoji check' : 'ইমোজি চেক'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] shadow-2xl overflow-hidden animate-wallet-in">
        {/* Header */}
        <div className="p-4 pb-3 border-b border-[#ECECF1] dark:border-[#2A2536] shrink-0 space-y-2.5">
          <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smile className="w-5 h-5 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
              <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                {isEn ? 'Emoji check' : 'ইমোজি চেক'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              className="min-h-[36px] min-w-[36px] -mr-1 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Summary + optional Copy report */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2">
            <p className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
              {isEn
                ? `Total ${totalCount}, OK ${okCount}, Fallback ${fallbackCount}`
                : `মোট ${formatDigits(totalCount, lang)}, ঠিক ${formatDigits(
                    okCount,
                    lang
                  )}, ফলব্যাক ${formatDigits(fallbackCount, lang)}`}
            </p>
            {fallbackCount > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyReport()}
                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg bg-[#E2136E] text-white text-[11px] font-bold shrink-0 active:scale-95 transition-transform"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{isEn ? 'Copy report' : 'রিপোর্ট কপি'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Category rows */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {rows.map((row) => (
            <div
              key={row.key}
              className={`rounded-2xl border p-2.5 flex items-center gap-2.5 ${
                row.isFallback
                  ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700/70'
                  : 'bg-[#F8F8FA] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536]'
              }`}
            >
              {/* Plain text defined emoji + 44px tile side by side */}
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className="w-7 text-center text-lg leading-none select-none"
                  title={isEn ? 'Plain defined emoji' : 'সাধারণ ইমোজি'}
                >
                  {row.definedEmoji}
                </span>
                <span
                  className="w-11 h-11 text-lg rounded-[14px] inline-flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${row.color}16`,
                    color: row.color,
                  }}
                  title={isEn ? '44px tile' : '৪৪px টাইল'}
                >
                  <span className="leading-none select-none">
                    {row.definedEmoji}
                  </span>
                </span>
              </div>

              {/* Names, IDs, resolved & canvas check */}
              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                  {row.nameBn} / {row.nameEn}
                </p>
                <p className="text-[10px] font-mono text-[#7A8190] dark:text-slate-400 truncate">
                  {row.idLabel}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#7A8190] dark:text-slate-400">
                  <span>
                    {isEn ? 'Resolved:' : 'দেখাচ্ছে:'}{' '}
                    <span className="text-xs">{row.resolvedEmoji}</span>
                  </span>
                  <span className="font-mono">
                    {isEn ? 'isEmojiSupported:' : 'ক্যানভাস:'}{' '}
                    {row.supported ? 'true' : 'false'}
                  </span>
                </div>
              </div>

              {/* Status badge */}
              <span
                className={`text-[11px] font-bold px-2 py-1 rounded-lg shrink-0 ${
                  row.isFallback
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {row.isFallback
                  ? isEn
                    ? '⚠️ Fallback'
                    : '⚠️ ফলব্যাক'
                  : '✅ OK'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
};
