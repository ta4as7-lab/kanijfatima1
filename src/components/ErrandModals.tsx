import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Image as ImageIcon,
  Plus,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ErrandCategory,
  ErrandLeftoverAction,
  ErrandSpendingLine,
  ErrandTemplate,
  ErrandTripBudget,
  FamilyErrand,
  Language,
} from '../types';
import {
  formatTaka,
  getAccountLabel,
  getTodayISO,
  parseNumericInput,
  roundMoney,
} from '../utils/bengali';
import {
  resolveErrandTwoLevelCategory,
  STARTER_ERRAND_TEMPLATES,
} from '../utils/errandCategories';
import { EMOJI_PICKER_OPTIONS } from '../utils/emoji';
import { AccountSelector } from './AccountSelector';
import { CategoryPicker } from './CategoryPicker';

// Compress uploaded receipt photo to JPEG data URL <= 900px
async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const maxDim = 900;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// 1. CREATE / EDIT ERRAND MODAL
// ============================================================================

interface ErrandCreateEditModalProps {
  isOpen: boolean;
  lang: Language;
  initialErrand?: FamilyErrand | null;
  errandCategories: ErrandCategory[];
  customCategories: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  hiddenCategoryIds?: string[];
  categoryOrder?: Record<string, string[]>;
  errandTemplates: ErrandTemplate[];
  rememberedSenders: string[];
  errandBudget?: ErrandTripBudget;
  onClose: () => void;
  onSave: (
    payload: {
      title: string;
      categoryId: string;
      subCategoryId?: string;
      fromWhom: string;
      budgetReceived: number;
      date: string;
      note?: string;
      saveAsTemplate?: boolean;
    },
    editId?: string
  ) => void;
  onDeleteTemplate: (templateId: string) => void;
  onCreateErrandCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
}

export const ErrandCreateEditModal: React.FC<ErrandCreateEditModalProps> = ({
  isOpen,
  lang,
  initialErrand,
  errandCategories,
  customCategories,
  customParentCategories = [],
  categoryOverrides = {},
  hiddenCategoryIds = [],
  categoryOrder = {},
  errandTemplates,
  rememberedSenders,
  errandBudget,
  onClose,
  onSave,
  onDeleteTemplate,
  onCreateErrandCategory,
}) => {
  const isEn = lang === 'en';
  const initialPair = useMemo(
    () =>
      initialErrand
        ? resolveErrandTwoLevelCategory(
            initialErrand.categoryId,
            initialErrand.subCategoryId,
            errandCategories,
            customCategories,
            customParentCategories
          )
        : { category: 'health', subCategory: 'medicine' },
    [initialErrand, errandCategories, customCategories, customParentCategories]
  );
  const [title, setTitle] = useState(initialErrand?.title || '');
  const [categoryId, setCategoryId] = useState(initialPair.category);
  const [subCategoryId, setSubCategoryId] = useState(initialPair.subCategory);
  const defaultFromWhom =
    errandBudget?.sourceType === 'own_money'
      ? isEn
        ? 'Own Money'
        : 'নিজের টাকা'
      : errandBudget?.fromWhom?.trim() || (isEn ? 'Home' : 'বাড়ি');
  const [fromWhom, setFromWhom] = useState(
    initialErrand?.fromWhom || defaultFromWhom
  );
  const [budgetStr, setBudgetStr] = useState(
    initialErrand
      ? String(initialErrand.budgetReceived || 0)
      : errandBudget?.sourceType !== 'own_money' && errandBudget?.tripBudget && errandBudget.tripBudget > 0
        ? String(errandBudget.tripBudget)
        : ''
  );
  const [date, setDate] = useState(initialErrand?.date || getTodayISO());
  const [note, setNote] = useState(initialErrand?.note || '');
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [error, setError] = useState('');

  const senderChips = useMemo(() => {
    const defaults = isEn
      ? ['Home', 'Mom', 'Dad', 'Family']
      : ['বাড়ি', 'আম্মু', 'আব্বু', 'বাসা'];
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const s of [...defaults, ...rememberedSenders]) {
      const clean = s.trim();
      if (!clean) continue;
      const k = clean.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(clean);
      }
    }
    return merged.slice(0, 8);
  }, [isEn, rememberedSenders]);

  const combinedTemplates = useMemo(() => {
    const customIds = new Set(errandTemplates.map((t) => t.id));
    return [
      ...errandTemplates,
      ...STARTER_ERRAND_TEMPLATES.filter((s) => !customIds.has(s.id)),
    ];
  }, [errandTemplates]);

  if (!isOpen) return null;

  const applyTemplate = (tpl: ErrandTemplate) => {
    setTitle(isEn ? tpl.titleEn || tpl.titleBn : tpl.titleBn || tpl.titleEn);
    const tplPair = resolveErrandTwoLevelCategory(
      tpl.categoryId,
      tpl.subCategoryId,
      errandCategories,
      customCategories,
      customParentCategories
    );
    setCategoryId(tplPair.category);
    setSubCategoryId(tplPair.subCategory);
    if (tpl.defaultFromWhom) setFromWhom(tpl.defaultFromWhom);
    if (tpl.defaultBudget > 0) setBudgetStr(String(tpl.defaultBudget));
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError(isEn ? 'Enter a title for this errand' : 'কাজের নাম লিখুন');
      return;
    }
    const parsedBudget = budgetStr.trim() ? parseNumericInput(budgetStr) : 0;
    if (budgetStr.trim() && (!Number.isFinite(parsedBudget) || parsedBudget < 0)) {
      setError(isEn ? 'Enter a valid received amount' : 'সঠিক পরিমাণ লিখুন');
      return;
    }
    onSave(
      {
        title: cleanTitle,
        categoryId,
        subCategoryId,
        fromWhom: fromWhom.trim() || (isEn ? 'Home' : 'বাড়ি'),
        budgetReceived: Math.max(0, roundMoney(parsedBudget || 0)),
        date: date || getTodayISO(),
        note: note.trim() || undefined,
        saveAsTemplate: !initialErrand && saveAsTemplate,
      },
      initialErrand?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={initialErrand ? (isEn ? 'Edit Errand' : 'কাজ এডিট') : isEn ? 'New Errand' : 'নতুন ফ্যামিলি কাজ'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-full overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
            {initialErrand
              ? isEn
                ? 'Edit Family Errand'
                : 'কাজের তথ্য পরিবর্তন'
              : isEn
                ? 'New Family Errand'
                : 'নতুন ফ্যামিলি কাজ'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Starter & Saved Templates */}
        {!initialErrand && combinedTemplates.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Quick Templates' : 'দ্রুত টেমপ্লেট'}
            </p>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {combinedTemplates.map((tpl) => {
                const label = isEn ? tpl.titleEn || tpl.titleBn : tpl.titleBn || tpl.titleEn;
                return (
                  <div
                    key={tpl.id}
                    className="inline-flex items-center rounded-2xl bg-[#FFF4F9] dark:bg-[#150B14] border border-[rgba(226,19,110,0.14)] shrink-0 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      className="min-h-[36px] px-3 flex items-center gap-1.5 text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4] hover:bg-[#FDE7F1] dark:hover:bg-[#E2136E]/15"
                    >
                      <span aria-hidden="true">{tpl.emoji || '📌'}</span>
                      <span>{label}</span>
                    </button>
                    {!tpl.isStarter && (
                      <button
                        type="button"
                        onClick={() => onDeleteTemplate(tpl.id)}
                        aria-label={isEn ? 'Delete template' : 'টেমপ্লেট মুছুন'}
                        className="pr-2 pl-0.5 min-h-[36px] flex items-center text-[#7A8190] hover:text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
              {isEn ? 'Errand Title' : 'কাজের নাম'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError('');
              }}
              placeholder={isEn ? 'e.g. Mom’s medicine, Gas cylinder...' : 'যেমন: আম্মুর ওষুধ, গ্যাস সিলিন্ডার...'}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
          </div>

          <CategoryPicker
            value={categoryId}
            subCategoryValue={subCategoryId}
            onChange={(cid) => {
              const pair = resolveErrandTwoLevelCategory(
                cid,
                undefined,
                errandCategories,
                customCategories,
                customParentCategories
              );
              setCategoryId(pair.category);
              setSubCategoryId(pair.subCategory);
            }}
            onChangePair={(cat, sub) => {
              setCategoryId(cat);
              setSubCategoryId(sub);
            }}
            customCategories={customCategories}
            customParentCategories={customParentCategories}
            categoryOverrides={categoryOverrides}
            hiddenCategoryIds={hiddenCategoryIds}
            categoryOrder={categoryOrder}
            errandCategories={errandCategories}
            onCreateCustomCategory={onCreateErrandCategory}
            lang={lang}
            label={isEn ? 'Select Category & Sub-category' : 'ক্যাটাগরি ও সাব-ক্যাটাগরি নির্বাচন করুন'}
          />

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4]">
                {isEn ? 'Money Received From (Person)' : 'টাকা কে দিয়েছে'}
              </label>
              {!initialErrand && errandBudget && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-[#FFF4F9] dark:bg-[#150B14] text-[#B80F5A] dark:text-[#FF8EC3]">
                  {errandBudget.sourceType === 'own_money'
                    ? isEn
                      ? `Default: Own (${getAccountLabel(errandBudget.account || 'cash', lang)})`
                      : `ডিফল্ট: নিজের (${getAccountLabel(errandBudget.account || 'cash', lang)})`
                    : isEn
                      ? `Default: Home (${errandBudget.fromWhom || 'Home'})`
                      : `ডিফল্ট: বাড়ি (${errandBudget.fromWhom || 'বাড়ি'})`}
                </span>
              )}
            </div>
            <input
              type="text"
              value={fromWhom}
              onChange={(e) => setFromWhom(e.target.value)}
              placeholder={isEn ? 'Home' : 'বাড়ি'}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {senderChips.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setFromWhom(s)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                    fromWhom.trim().toLowerCase() === s.toLowerCase()
                      ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/20 border-[#E2136E] text-[#E2136E] dark:text-[#FF4D94]'
                      : 'bg-[#FFF4F9]/60 dark:bg-[#150B14] border-[rgba(226,19,110,0.10)] text-[#1F2430] dark:text-[#F5EFF4]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                {isEn ? 'Cash Received (৳)' : 'হাতে পাওয়া টাকা (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={budgetStr}
                onChange={(e) => {
                  setBudgetStr(e.target.value);
                  setError('');
                }}
                placeholder="০"
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                {isEn ? 'Start Date' : 'তারিখ'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
              {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isEn ? 'Any extra detail...' : 'যদি কোনো বাড়তি তথ্য থাকে...'}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4]"
            />
          </div>

          {!initialErrand && (
            <label className="flex items-center gap-2 text-xs font-medium text-[#1F2430] dark:text-[#F5EFF4] cursor-pointer">
              <input
                type="checkbox"
                checked={saveAsTemplate}
                onChange={(e) => setSaveAsTemplate(e.target.checked)}
                className="w-4 h-4 accent-[#E2136E] rounded"
              />
              <span>
                {isEn
                  ? 'Save as reusable template'
                  : 'পরবর্তী কাজের জন্য টেমপ্লেট হিসেবে সেভ করুন'}
              </span>
            </label>
          )}

          {error && <p className="text-xs font-medium text-[#E8590C]">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="flex-1 wallet-btn-secondary text-sm">
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              className="flex-[2] min-h-[52px] rounded-[14px] text-sm font-bold text-white bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105 transition-all shadow-md"
            >
              {initialErrand
                ? isEn
                  ? 'Save Changes'
                  : 'আপডেট করুন'
                : isEn
                  ? 'Start Errand'
                  : 'কাজ শুরু করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 2. ADD / EDIT SPENDING LINE MODAL
// ============================================================================

interface ErrandAddLineModalProps {
  isOpen: boolean;
  lang: Language;
  errand: FamilyErrand;
  initialLine?: ErrandSpendingLine | null;
  errandCategories: ErrandCategory[];
  customCategories: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  hiddenCategoryIds?: string[];
  categoryOrder?: Record<string, string[]>;
  balances: Record<AccountId, number>;
  defaultAccount: CashAccountId;
  errandBudget?: ErrandTripBudget;
  getBudgetCheckInfo?: (params: {
    date: string;
    categoryId: string;
    subCategoryId?: string;
    editLineId?: string;
  }) => {
    catLimit: number;
    curCatSpent: number;
    monthBudget: number;
    monthSpent: number;
  };
  onClose: () => void;
  onSave: (
    errandId: string,
    line: {
      title: string;
      amount: number;
      categoryId: string;
      subCategoryId?: string;
      date: string;
      paidFrom: 'home_budget' | 'own_money';
      ownAccount?: CashAccountId;
      receiptPhotoDataUrl?: string;
      note?: string;
    },
    editLineId?: string
  ) => void;
  onCreateErrandCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
}

export const ErrandAddLineModal: React.FC<ErrandAddLineModalProps> = ({
  isOpen,
  lang,
  errand,
  initialLine,
  errandCategories,
  customCategories,
  customParentCategories = [],
  categoryOverrides = {},
  hiddenCategoryIds = [],
  categoryOrder = {},
  balances,
  defaultAccount,
  errandBudget,
  getBudgetCheckInfo,
  onClose,
  onSave,
  onCreateErrandCategory,
}) => {
  const isEn = lang === 'en';
  const fileRef = useRef<HTMLInputElement | null>(null);
  const initialPair = useMemo(
    () =>
      resolveErrandTwoLevelCategory(
        initialLine?.categoryId || errand.categoryId || 'health',
        initialLine ? initialLine.subCategoryId : errand.subCategoryId,
        errandCategories,
        customCategories,
        customParentCategories
      ),
    [
      initialLine,
      errand.categoryId,
      errand.subCategoryId,
      errandCategories,
      customCategories,
      customParentCategories,
    ]
  );
  const [title, setTitle] = useState(initialLine?.title || '');
  const [amountStr, setAmountStr] = useState(
    initialLine ? String(initialLine.amount) : ''
  );
  const [categoryId, setCategoryId] = useState(initialPair.category);
  const [subCategoryId, setSubCategoryId] = useState(initialPair.subCategory);
  const [date, setDate] = useState(initialLine?.date || getTodayISO());
  const [paidFrom, setPaidFrom] = useState<'home_budget' | 'own_money'>(
    initialLine?.paidFrom || errandBudget?.sourceType || 'home_budget'
  );
  const [ownAccount, setOwnAccount] = useState<CashAccountId>(
    initialLine?.ownAccount || errandBudget?.account || defaultAccount || 'cash'
  );
  const [receiptPhotoDataUrl, setReceiptPhotoDataUrl] = useState<string | undefined>(
    initialLine?.receiptPhotoDataUrl
  );
  const [note, setNote] = useState(initialLine?.note || '');
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState('');

  const liveBudgetWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (!getBudgetCheckInfo) return warnings;
    const amt = parseNumericInput(amountStr);
    if (!Number.isFinite(amt) || amt <= 0) return warnings;

    const info = getBudgetCheckInfo({
      date: date || getTodayISO(),
      categoryId,
      subCategoryId,
      editLineId: initialLine?.id,
    });

    if (info.catLimit > 0 && info.curCatSpent + amt > info.catLimit) {
      const over = roundMoney(info.curCatSpent + amt - info.catLimit);
      warnings.push(
        isEn
          ? `This will exceed your category limit by ${formatTaka(over, { lang })}`
          : `এতে ক্যাটাগরির মাসিক সীমা ${formatTaka(over, { lang })} ছাড়িয়ে যাবে`
      );
    }
    if (info.monthBudget > 0 && info.monthSpent + amt > info.monthBudget) {
      const over = roundMoney(info.monthSpent + amt - info.monthBudget);
      warnings.push(
        isEn
          ? `This will exceed your monthly errand budget by ${formatTaka(over, { lang })}`
          : `এতে মাসিক কাজের বাজেট ${formatTaka(over, { lang })} ছাড়িয়ে যাবে`
      );
    }
    return warnings;
  }, [getBudgetCheckInfo, amountStr, date, categoryId, subCategoryId, initialLine?.id, isEn, lang]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const dataUrl = await compressReceiptImage(file);
      setReceiptPhotoDataUrl(dataUrl);
    } catch {
      setError(isEn ? 'Could not read photo' : 'ছবি প্রসেস করা যায়নি');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const amt = parseNumericInput(amountStr);
    if (!cleanTitle) {
      setError(isEn ? 'Enter what was paid for' : 'কিসের খরচ তা লিখুন');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(isEn ? 'Enter a valid amount' : 'সঠিক টাকা লিখুন');
      return;
    }

    onSave(
      errand.id,
      {
        title: cleanTitle,
        categoryId,
        subCategoryId,
        amount: roundMoney(amt),
        date: date || getTodayISO(),
        paidFrom,
        ownAccount: paidFrom === 'own_money' ? ownAccount : undefined,
        receiptPhotoDataUrl,
        note: note.trim() || undefined,
      },
      initialLine?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={initialLine ? (isEn ? 'Edit Spending Line' : 'খরচ এডিট') : isEn ? 'Add Spending' : 'খরচ লিখুন'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-full overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4] truncate">
              {initialLine
                ? isEn
                  ? 'Edit Spending Line'
                  : 'খরচ পরিবর্তন করুন'
                : isEn
                  ? 'Add Errand Spending'
                  : 'কাজের খরচ লিখুন'}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-[#A496A4] truncate">
              {errand.title} · {errand.fromWhom}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
              {isEn ? 'Item / Task Description' : 'কিসের খরচ'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError('');
              }}
              placeholder={isEn ? 'e.g. Napa Extra, Rickshaw fare...' : 'যেমন: ওষুধ, অটো ভাড়া, বিল...'}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                {isEn ? 'Amount (৳)' : 'টাকা (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountStr}
                onChange={(e) => {
                  setAmountStr(e.target.value);
                  setError('');
                }}
                placeholder="০"
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                {isEn ? 'Date' : 'তারিখ'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4]"
              />
            </div>
          </div>

          <CategoryPicker
            value={categoryId}
            subCategoryValue={subCategoryId}
            onChange={(cid) => {
              const pair = resolveErrandTwoLevelCategory(
                cid,
                undefined,
                errandCategories,
                customCategories,
                customParentCategories
              );
              setCategoryId(pair.category);
              setSubCategoryId(pair.subCategory);
            }}
            onChangePair={(cat, sub) => {
              setCategoryId(cat);
              setSubCategoryId(sub);
            }}
            customCategories={customCategories}
            customParentCategories={customParentCategories}
            categoryOverrides={categoryOverrides}
            hiddenCategoryIds={hiddenCategoryIds}
            categoryOrder={categoryOrder}
            errandCategories={errandCategories}
            onCreateCustomCategory={onCreateErrandCategory}
            lang={lang}
            label={isEn ? 'Select Category & Sub-category' : 'ক্যাটাগরি ও সাব-ক্যাটাগরি নির্বাচন করুন'}
          />

          {/* Paid From Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Paid From' : 'কোন টাকা থেকে খরচ হয়েছে?'}
            </span>
            <div className="segmented-track">
              <button
                type="button"
                onClick={() => setPaidFrom('home_budget')}
                className={`segmented-btn ${
                  paidFrom === 'home_budget' ? 'segmented-btn-active-pink' : ''
                }`}
              >
                {isEn ? 'Home Money' : 'বাড়ির টাকা'}
              </button>
              <button
                type="button"
                onClick={() => setPaidFrom('own_money')}
                className={`segmented-btn ${
                  paidFrom === 'own_money' ? 'segmented-btn-active-pink' : ''
                }`}
              >
                {isEn ? 'Own Money' : 'নিজের টাকায়'}
              </button>
            </div>
            <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4]">
              {paidFrom === 'home_budget'
                ? isEn
                  ? 'Deducted from this errand’s home cash. Does not affect your personal balance.'
                  : 'বাড়ির দেওয়া টাকা থেকে খরচ হবে — আপনার ব্যক্তিগত ব্যালেন্স কমবে না।'
                : isEn
                  ? 'Deducted from your chosen personal account and logged in Daily Expenses.'
                  : 'আপনার ব্যক্তিগত অ্যাকাউন্ট ও দৈনিক খরচে যুক্ত হবে।'}
            </p>
          </div>

          {paidFrom === 'own_money' && (
            <AccountSelector<CashAccountId>
              value={ownAccount}
              onChange={(acc) => { if (acc !== 'loan') setOwnAccount(acc); }}
              balances={balances}
              lang={lang}
              label={isEn ? 'Select Your Account' : 'নিজের কোন অ্যাকাউন্ট থেকে?'}
            />
          )}

          {/* Receipt photo upload */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Receipt Photo (optional)' : 'রশিদ / মেমোর ছবি (ঐচ্ছিক)'}
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            {receiptPhotoDataUrl ? (
              <div className="relative rounded-2xl overflow-hidden border border-[rgba(226,19,110,0.14)] bg-[#FFF4F9] dark:bg-[#150B14] p-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={receiptPhotoDataUrl}
                    alt={isEn ? 'Receipt' : 'রশিদ'}
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                  />
                  <span className="text-xs font-semibold text-[#1FA971] flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    {isEn ? 'Receipt attached' : 'ছবি যুক্ত হয়েছে'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptPhotoDataUrl(undefined)}
                  className="min-h-[34px] px-2.5 rounded-xl text-xs font-bold text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Remove' : 'মুছুন'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={compressing}
                onClick={() => fileRef.current?.click()}
                className="w-full min-h-[44px] px-3 rounded-2xl border border-dashed border-[rgba(226,19,110,0.28)] bg-[#FFF4F9]/50 dark:bg-[#150B14] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center gap-2 hover:bg-[#FDE7F1]/50"
              >
                <Camera className="w-4 h-4" />
                <span>
                  {compressing
                    ? isEn
                      ? 'Preparing photo...'
                      : 'ছবি প্রস্তুত হচ্ছে...'
                    : isEn
                      ? 'Attach Receipt / Slip Photo'
                      : 'রশিদ বা স্লিপের ছবি যোগ করুন'}
                </span>
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
              {isEn ? 'Note (optional)' : 'মন্তব্য (ঐচ্ছিক)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isEn ? 'Extra detail...' : 'অতিরিক্ত নোট...'}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4]"
            />
          </div>

          {liveBudgetWarnings.length > 0 && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-700/60 p-3 space-y-1 text-xs">
              {liveBudgetWarnings.map((msg, idx) => (
                <p
                  key={idx}
                  className="font-semibold text-amber-800 dark:text-amber-300 flex items-start gap-1.5 tabular-nums"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <span>{msg}</span>
                </p>
              ))}
            </div>
          )}

          {error && <p className="text-xs font-medium text-[#E8590C]">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="flex-1 wallet-btn-secondary text-sm">
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              className="flex-[2] min-h-[52px] rounded-[14px] text-sm font-bold text-white bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105 transition-all shadow-md"
            >
              {initialLine
                ? isEn
                  ? 'Save Changes'
                  : 'আপডেট করুন'
                : isEn
                  ? 'Save Spending'
                  : 'খরচ সেভ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 3. ADD EXTRA CASH RECEIVED MODAL
// ============================================================================

interface ErrandExtraCashModalProps {
  isOpen: boolean;
  lang: Language;
  errand: FamilyErrand;
  onClose: () => void;
  onConfirm: (errandId: string, amount: number, date: string, note?: string) => void;
}

export const ErrandExtraCashModal: React.FC<ErrandExtraCashModalProps> = ({
  isOpen,
  lang,
  errand,
  onClose,
  onConfirm,
}) => {
  const isEn = lang === 'en';
  const [amtStr, setAmtStr] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNumericInput(amtStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(isEn ? 'Enter a valid amount' : 'সঠিক টাকা লিখুন');
      return;
    }
    onConfirm(errand.id, roundMoney(amt), date || getTodayISO(), note.trim() || undefined);
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Add Received Cash' : 'আরও টাকা পেলাম'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
              {isEn ? 'Add More Cash Received' : 'আরও টাকা পেলাম'}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
              {errand.title} · {errand.fromWhom}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                {isEn ? 'Amount Received (৳)' : 'নতুন পাওয়া টাকা (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amtStr}
                onChange={(e) => {
                  setAmtStr(e.target.value);
                  setError('');
                }}
                placeholder="০"
                autoFocus
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                {isEn ? 'Date' : 'তারিখ'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
              {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isEn ? 'e.g. Second installment from Mom' : 'যেমন: পরে আরও ৫০০ টাকা দিল'}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4]"
            />
          </div>

          {error && <p className="text-xs font-medium text-[#E8590C]">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="flex-1 wallet-btn-secondary">
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button type="submit" className="flex-[1.4] wallet-btn-primary">
              {isEn ? 'Add Cash' : 'টাকা যোগ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 4. FINISH ERRAND SETTLEMENT MODAL
// ============================================================================

interface ErrandFinishModalProps {
  isOpen: boolean;
  lang: Language;
  errand: FamilyErrand;
  balances: Record<AccountId, number>;
  defaultAccount: CashAccountId;
  onClose: () => void;
  onConfirm: (
    errandId: string,
    params: {
      date: string;
      leftoverAction?: ErrandLeftoverAction;
      leftoverReturnedAmount?: number;
      leftoverKeptAmount?: number;
      returnAccount?: CashAccountId;
      extraResolution?: 'receivable' | 'writeoff';
      extraPaidAccount?: CashAccountId;
    }
  ) => void;
}

export const ErrandFinishModal: React.FC<ErrandFinishModalProps> = ({
  isOpen,
  lang,
  errand,
  balances,
  defaultAccount,
  onClose,
  onConfirm,
}) => {
  const isEn = lang === 'en';
  const totalHomeCash = roundMoney(
    (errand.budgetReceived || 0) +
      (errand.extraCashHistory || []).reduce((s, c) => s + c.amount, 0)
  );
  const homeSpent = roundMoney(
    (errand.lines || [])
      .filter((l) => l.paidFrom === 'home_budget')
      .reduce((s, l) => s + l.amount, 0)
  );
  const ownSpent = roundMoney(
    (errand.lines || [])
      .filter((l) => l.paidFrom === 'own_money')
      .reduce((s, l) => s + l.amount, 0)
  );
  const diff = roundMoney(totalHomeCash - homeSpent);

  const [date, setDate] = useState(getTodayISO());
  const [leftoverAction, setLeftoverAction] =
    useState<ErrandLeftoverAction>('returned_home');
  const [returnAccount, setReturnAccount] = useState<CashAccountId>(
    defaultAccount || 'cash'
  );
  const [splitReturnedStr, setSplitReturnedStr] = useState(
    diff > 0 ? String(Math.round(diff / 2)) : '0'
  );
  const [extraResolution, setExtraResolution] = useState<'receivable' | 'writeoff'>(
    'receivable'
  );
  const [extraPaidAccount, setExtraPaidAccount] = useState<CashAccountId>(
    defaultAccount || 'cash'
  );

  if (!isOpen) return null;

  const parsedReturned = parseNumericInput(splitReturnedStr);
  const cleanReturned =
    leftoverAction === 'split'
      ? Math.min(diff, Math.max(0, roundMoney(Number.isFinite(parsedReturned) ? parsedReturned : 0)))
      : leftoverAction === 'returned_home'
        ? Math.max(0, diff)
        : 0;
  const cleanKept =
    diff > 0 ? Math.max(0, roundMoney(diff - cleanReturned)) : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(errand.id, {
      date: date || getTodayISO(),
      leftoverAction: diff > 0 ? leftoverAction : undefined,
      leftoverReturnedAmount: diff > 0 ? cleanReturned : undefined,
      leftoverKeptAmount: diff > 0 ? cleanKept : undefined,
      returnAccount: diff > 0 && cleanKept > 0 ? returnAccount : undefined,
      extraResolution: diff < 0 ? extraResolution : undefined,
      extraPaidAccount: diff < 0 ? extraPaidAccount : undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Finish Family Errand' : 'কাজ শেষ করুন'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-full overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/20 text-[#E2136E] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                {isEn ? 'Finish & Settle Errand' : 'কাজ শেষ ও হিসাব মিলান'}
              </h3>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4] truncate">
                {errand.title} · {errand.fromWhom}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Band */}
        <div className="rounded-2xl bg-[#FFF4F9] dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] p-3.5 grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div>
            <p className="text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Received' : 'মোট পেয়েছি'}
            </p>
            <p className="font-extrabold text-[#1F2430] dark:text-[#F5EFF4] mt-0.5">
              {formatTaka(totalHomeCash, { lang })}
            </p>
          </div>
          <div>
            <p className="text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Home Spent' : 'বাড়ি থেকে খরচ'}
            </p>
            <p className="font-extrabold text-[#1F2430] dark:text-[#F5EFF4] mt-0.5">
              {formatTaka(homeSpent, { lang })}
            </p>
          </div>
          <div>
            <p className="text-[#7A8190] dark:text-[#A496A4]">
              {diff > 0
                ? isEn
                  ? 'Leftover'
                  : 'বেঁচে গেছে'
                : diff < 0
                  ? isEn
                    ? 'Overspent'
                    : 'বেশি গেছে'
                  : isEn
                    ? 'Difference'
                    : 'পার্থক্য'}
            </p>
            <p
              className={`font-extrabold mt-0.5 ${
                diff > 0
                  ? 'text-[#1FA971]'
                  : diff < 0
                    ? 'text-[#E8590C]'
                    : 'text-[#1F2430] dark:text-[#F5EFF4]'
              }`}
            >
              {formatTaka(Math.abs(diff), { lang })}
            </p>
          </div>
        </div>

        {ownSpent > 0 && (
          <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] px-1">
            {isEn
              ? `Note: ${formatTaka(ownSpent, { lang })} was already logged separately from your own money.`
              : `বি.দ্র.: নিজের টাকা থেকে আলাদা ${formatTaka(ownSpent, { lang })} ইতোমধ্যে দৈনিক খরচে যুক্ত আছে।`}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {diff > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-[#1FA971]">
                {isEn
                  ? `You have ${formatTaka(diff, { lang })} leftover. What did you do with it?`
                  : `হাতে ${formatTaka(diff, { lang })} বেঁচে গেছে — এই টাকা কী করেছেন?`}
              </p>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'returned_home',
                      bn: 'বাড়িতে ফেরত',
                      en: 'Returned',
                    },
                    {
                      id: 'kept_own_balance',
                      bn: 'নিজের কাছে',
                      en: 'Kept in Bal',
                    },
                    {
                      id: 'split',
                      bn: 'আংশিক ভাগ',
                      en: 'Split',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLeftoverAction(opt.id)}
                    className={`min-h-[42px] px-2 rounded-2xl border text-xs font-bold transition-colors ${
                      leftoverAction === opt.id
                        ? 'bg-[#E2136E] text-white border-[#E2136E]'
                        : 'bg-[#FFF4F9]/60 dark:bg-[#150B14] border-[rgba(226,19,110,0.12)] text-[#1F2430] dark:text-[#F5EFF4]'
                    }`}
                  >
                    {isEn ? opt.en : opt.bn}
                  </button>
                ))}
              </div>

              {leftoverAction === 'split' && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] text-[#7A8190] mb-1">
                      {isEn ? 'Returned Home (৳)' : 'ফেরত দেওয়া (৳)'}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={splitReturnedStr}
                      onChange={(e) => setSplitReturnedStr(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#7A8190] mb-1">
                      {isEn ? 'Kept in Balance' : 'নিজের ব্যালেন্সে যোগ'}
                    </label>
                    <div className="min-h-[40px] px-3 rounded-xl bg-[#E8F7F0] dark:bg-[#1FA971]/20 text-sm font-extrabold text-[#1FA971] flex items-center tabular-nums">
                      {formatTaka(cleanKept, { lang })}
                    </div>
                  </div>
                </div>
              )}

              {cleanKept > 0 && (
                <AccountSelector<CashAccountId>
                  value={returnAccount}
                  onChange={(acc) => { if (acc !== 'loan') setReturnAccount(acc); }}
                  balances={balances}
                  lang={lang}
                  label={isEn ? 'Add leftover to which account?' : 'কোন অ্যাকাউন্টে যোগ হবে?'}
                />
              )}
            </div>
          )}

          {diff < 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-[#E8590C]">
                {isEn
                  ? `You spent ${formatTaka(Math.abs(diff), { lang })} extra beyond the home cash given.`
                  : `দেওয়া টাকার চেয়ে ${formatTaka(Math.abs(diff), { lang })} বেশি খরচ হয়েছে।`}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExtraResolution('receivable')}
                  className={`min-h-[46px] px-3 rounded-2xl border text-xs font-bold text-left ${
                    extraResolution === 'receivable'
                      ? 'bg-[#E2136E] text-white border-[#E2136E]'
                      : 'bg-[#FFF4F9]/60 dark:bg-[#150B14] border-[rgba(226,19,110,0.12)] text-[#1F2430] dark:text-[#F5EFF4]'
                  }`}
                >
                  {isEn
                    ? `Receive from ${errand.fromWhom} later`
                    : `${errand.fromWhom} থেকে পরে নেব (পাওনা)`}
                </button>
                <button
                  type="button"
                  onClick={() => setExtraResolution('writeoff')}
                  className={`min-h-[46px] px-3 rounded-2xl border text-xs font-bold text-left ${
                    extraResolution === 'writeoff'
                      ? 'bg-[#E8590C] text-white border-[#E8590C]'
                      : 'bg-[#FFF4F9]/60 dark:bg-[#150B14] border-[rgba(226,19,110,0.12)] text-[#1F2430] dark:text-[#F5EFF4]'
                  }`}
                >
                  {isEn ? 'Count as my own expense' : 'নিজের খরচ হিসেবে ধরুন'}
                </button>
              </div>

              <AccountSelector<CashAccountId>
                value={extraPaidAccount}
                onChange={(acc) => { if (acc !== 'loan') setExtraPaidAccount(acc); }}
                balances={balances}
                lang={lang}
                label={
                  isEn
                    ? 'Which personal account covered the extra?'
                    : 'বাড়তি টাকা নিজের কোন অ্যাকাউন্ট থেকে দিয়েছেন?'
                }
              />
            </div>
          )}

          {diff === 0 && (
            <div className="rounded-2xl bg-[#E8F7F0] dark:bg-[#1FA971]/15 p-3 text-xs font-semibold text-[#1FA971]">
              {isEn
                ? 'Home cash and spent amount match evenly!'
                : 'পাওয়া টাকা ও খরচ সমান সমান মিলেছে!'}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
              {isEn ? 'Completion Date' : 'শেষ করার তারিখ'}
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4]"
            />
          </div>

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="flex-1 wallet-btn-secondary">
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button type="submit" className="flex-[1.4] wallet-btn-primary">
              {isEn ? 'Confirm & Finish' : 'নিশ্চিত ও শেষ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 5. RECEIPT PHOTO LIGHTBOX MODAL
// ============================================================================

export const ReceiptPhotoLightbox: React.FC<{
  photoUrl: string | null;
  title?: string;
  lang: Language;
  onClose: () => void;
}> = ({ photoUrl, title, lang, onClose }) => {
  if (!photoUrl) return null;
  const isEn = lang === 'en';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Receipt photo' : 'রশিদের ছবি'}
      onClick={onClose}
    >
      <div
        className="relative max-w-md w-full rounded-3xl overflow-hidden bg-[#211421] border border-white/15 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 text-white">
          <span className="text-xs font-bold flex items-center gap-1.5 truncate">
            <ImageIcon className="w-4 h-4 text-[#FF4D94]" />
            <span className="truncate">{title || (isEn ? 'Receipt Photo' : 'রশিদের ছবি')}</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <img
          src={photoUrl}
          alt={title || (isEn ? 'Receipt' : 'রশিদ')}
          className="w-full max-h-[70vh] object-contain bg-black"
        />
      </div>
    </div>
  );
};

// Re-export EMOJI_PICKER_OPTIONS unused guard if needed
export { EMOJI_PICKER_OPTIONS, Plus, getAccountLabel };
