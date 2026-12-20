import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import {
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ErrandCategory,
  Language,
} from '../types';
import {
  getParentCategories,
  getParentCategoryDef,
  getSubCategoriesForParent,
  getTwoLevelCategoryDisplay,
  resolveTwoLevelCategory,
  searchTwoLevelCategories,
} from '../utils/categories';
import { EMOJI_PICKER_OPTIONS, GROUP_EMOJI_MAP } from '../utils/emoji';
import {
  hasErrandCategoryConflict,
  resolveErrandTwoLevelCategory,
} from '../utils/errandCategories';
import { CategoryIcon } from './CategoryIcon';

interface CategoryPickerProps {
  value: string;
  subCategoryValue?: string;
  onChange: (categoryId: string) => void;
  onChangePair?: (categoryId: string, subCategoryId: string) => void;
  customCategories: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  hiddenCategoryIds?: string[];
  categoryOrder?: Record<string, string[]>;
  recentCategoryIds?: string[];
  lastSubByParent?: Record<string, string>;
  errandCategories?: ErrandCategory[];
  onCreateCustomCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  lang: Language;
  disabled?: boolean;
  label?: string;
}

export const CategoryPicker: React.FC<CategoryPickerProps> = ({
  value,
  subCategoryValue,
  onChange,
  onChangePair,
  customCategories,
  customParentCategories = [],
  categoryOverrides = {},
  hiddenCategoryIds = [],
  categoryOrder = {},
  recentCategoryIds = [],
  lastSubByParent = {},
  errandCategories,
  onCreateCustomCategory,
  lang,
  disabled = false,
  label,
}) => {
  const isEn = lang === 'en';
  const hasErrandScope = Array.isArray(errandCategories) && errandCategories.length > 0;

  const resolvedPair = useMemo(
    () =>
      hasErrandScope
        ? resolveErrandTwoLevelCategory(
            value,
            subCategoryValue,
            errandCategories,
            customCategories,
            customParentCategories
          )
        : resolveTwoLevelCategory(
            value,
            subCategoryValue,
            customCategories,
            customParentCategories
          ),
    [
      hasErrandScope,
      value,
      subCategoryValue,
      errandCategories,
      customCategories,
      customParentCategories,
    ]
  );

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [activeParentId, setActiveParentId] = useState<string>(resolvedPair.category);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [customBn, setCustomBn] = useState('');
  const [customEn, setCustomEn] = useState('');
  const [customGroup, setCustomGroup] = useState<CategoryGroupId>(
    (resolvedPair.category as CategoryGroupId) || 'others'
  );
  const [customEmoji, setCustomEmoji] = useState('📦');
  const [customErr, setCustomErr] = useState('');

  const display = useMemo(
    () =>
      getTwoLevelCategoryDisplay(
        resolvedPair.category,
        resolvedPair.subCategory,
        lang,
        customCategories,
        customParentCategories,
        categoryOverrides,
        errandCategories || []
      ),
    [
      resolvedPair.category,
      resolvedPair.subCategory,
      lang,
      customCategories,
      customParentCategories,
      categoryOverrides,
      errandCategories,
    ]
  );

  const parentList = useMemo(() => {
    const parents = getParentCategories(
      customParentCategories,
      categoryOverrides,
      hiddenCategoryIds,
      categoryOrder,
      false,
      false
    );
    if (!recentCategoryIds || recentCategoryIds.length === 0) return parents;
    const rank = new Map<string, number>();
    recentCategoryIds.forEach((pid, idx) => {
      if (!rank.has(pid)) rank.set(pid, idx);
    });
    return [...parents].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return 0;
    });
  }, [
    customParentCategories,
    categoryOverrides,
    hiddenCategoryIds,
    categoryOrder,
    recentCategoryIds,
  ]);

  const activeParentDef = useMemo(
    () => getParentCategoryDef(activeParentId, customParentCategories, categoryOverrides),
    [activeParentId, customParentCategories, categoryOverrides]
  );

  const subCategoriesForActiveParent = useMemo(
    () =>
      getSubCategoriesForParent(
        activeParentId,
        customCategories,
        customParentCategories,
        categoryOverrides,
        hiddenCategoryIds,
        categoryOrder,
        false,
        errandCategories || []
      ),
    [
      activeParentId,
      customCategories,
      customParentCategories,
      categoryOverrides,
      hiddenCategoryIds,
      categoryOrder,
      errandCategories,
    ]
  );

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    return searchTwoLevelCategories(
      search,
      customCategories,
      customParentCategories,
      categoryOverrides,
      hiddenCategoryIds,
      false,
      errandCategories || []
    );
  }, [
    search,
    customCategories,
    customParentCategories,
    categoryOverrides,
    hiddenCategoryIds,
    errandCategories,
  ]);

  const emitSelection = (parentId: string, subId: string) => {
    if (onChangePair) {
      onChangePair(parentId, subId);
    } else {
      // Legacy single-value callers still get a resolvable ID
      onChange(subId === 'general' ? parentId : subId);
    }
  };

  const handleOpenPicker = () => {
    setActiveParentId(resolvedPair.category);
    setCustomGroup((resolvedPair.category as CategoryGroupId) || 'others');
    setCustomEmoji(display.categoryEmoji || '📦');
    setStep(1);
    setSearch('');
    setShowCreateForm(false);
    setOpen(true);
  };

  // The sub-category that is highlighted as the default when a parent category is opened:
  // the one used last time for this parent, else "general", else the first one available.
  const getDefaultSubForParent = (parentId: string): string => {
    const subs = getSubCategoriesForParent(
      parentId,
      customCategories,
      customParentCategories,
      categoryOverrides,
      hiddenCategoryIds,
      categoryOrder,
      false,
      errandCategories || []
    );
    const remembered = lastSubByParent[parentId];
    if (remembered && subs.some((sub) => sub.id === remembered)) return remembered;
    if (subs.some((sub) => sub.id === 'general')) return 'general';
    return subs[0]?.id ?? 'general';
  };

  const handleSelectParent = (parentId: string) => {
    setActiveParentId(parentId);
    setCustomGroup((parentId as CategoryGroupId) || 'others');
    const pDef = getParentCategoryDef(parentId, customParentCategories, categoryOverrides);
    setCustomEmoji(pDef.emoji || '📦');
    // Commit the parent together with its highlighted default sub-category right away, so what
    // the user sees as selected is what actually gets saved even if they close the picker or
    // press Save without tapping a sub-category. Tapping a sub-category still changes it.
    emitSelection(parentId, getDefaultSubForParent(parentId));
    setStep(2);
  };

  const handleSelectPair = (parentId: string, subId: string) => {
    setActiveParentId(parentId);
    emitSelection(parentId, subId);
    setOpen(false);
    setSearch('');
    setShowCreateForm(false);
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const bn = customBn.trim();
    const en = customEn.trim();
    if (!bn && !en) {
      setCustomErr(
        isEn ? 'Enter at least one category name' : 'কমপক্ষে একটি নাম লিখুন'
      );
      return;
    }
    if (hasErrandScope && errandCategories) {
      const conflict = hasErrandCategoryConflict(errandCategories, {
        nameBn: bn || en,
        nameEn: en || bn,
      });
      if (conflict) {
        setCustomErr(
          isEn
            ? `Category already exists: ${conflict.nameEn || conflict.nameBn}`
            : `এই ক্যাটাগরি আগেই আছে: ${conflict.nameBn || conflict.nameEn}`
        );
        return;
      }
    }
    if (!onCreateCustomCategory) return;
    const targetParent = step === 2 ? activeParentId : customGroup;
    const newId = onCreateCustomCategory({
      nameBn: bn || en,
      nameEn: en || bn,
      groupId: (targetParent as CategoryGroupId) || 'others',
      parentId: targetParent,
      emoji: customEmoji || GROUP_EMOJI_MAP[targetParent] || '📦',
    });
    emitSelection(targetParent, newId);
    setCustomBn('');
    setCustomEn('');
    setCustomEmoji('📦');
    setCustomErr('');
    setShowCreateForm(false);
    setOpen(false);
  };

  const triggerPrimaryLabel = display.primaryLabel;

  const triggerSecondaryLabel = display.isGeneral
    ? isEn
      ? 'General'
      : 'সাধারণ'
    : display.categoryLabel;

  return (
    <div className="space-y-1.5">
      {label && (
        <span className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4]">
          {label}
        </span>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={handleOpenPicker}
        className="w-full min-h-[46px] px-3.5 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] flex items-center justify-between gap-2 text-left disabled:opacity-60 hover:border-[#E2136E]/60 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CategoryIcon
            categoryId={resolvedPair.category}
            subCategoryId={resolvedPair.subCategory}
            customCategories={customCategories}
            customParentCategories={customParentCategories}
            categoryOverrides={categoryOverrides}
            errandCategories={errandCategories}
            className="w-4 h-4"
          />
          <div className="min-w-0">
            <span className="text-sm font-semibold text-[#1F2430] dark:text-[#F5EFF4] truncate block">
              {triggerPrimaryLabel}
            </span>
          </div>
          {triggerSecondaryLabel && (
            <span className="text-[11px] text-[#7A8190] dark:text-[#A496A4] shrink-0">
              · {triggerSecondaryLabel}
            </span>
          )}
        </div>
        <ChevronDown className="w-4 h-4 text-[#7A8190] shrink-0" />
      </button>

      {open && (
        <div
          className="fixed modal-above-nav z-[95] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Choose Category' : 'ক্যাটাগরি নির্বাচন করুন'}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setOpen(false);
              setShowCreateForm(false);
            }
          }}
        >
          <div className="w-full sm:max-w-md max-h-full flex flex-col rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] shadow-2xl overflow-hidden animate-wallet-in">
            <div className="p-4 pb-3 border-b border-[rgba(226,19,110,0.10)] space-y-3">
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {step === 2 && !search.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setShowCreateForm(false);
                      }}
                      className="min-h-[36px] min-w-[36px] -ml-1 flex items-center justify-center rounded-full bg-[#FFF4F9] dark:bg-[#150B14] text-[#1F2430] dark:text-[#F5EFF4]"
                      aria-label={isEn ? 'Back to categories' : 'ক্যাটাগরিতে ফিরুন'}
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  )}
                  <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                    {search.trim()
                      ? isEn
                        ? 'Matching Categories'
                        : 'খুঁজে পাওয়া ক্যাটাগরি'
                      : step === 1
                        ? isEn
                          ? '1. Select Category'
                          : '১. ক্যাটাগরি বাছাই করুন'
                        : `${activeParentDef.emoji} ${isEn ? activeParentDef.nameEn : activeParentDef.nameBn}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setShowCreateForm(false);
                  }}
                  className="min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
                  aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#7A8190] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search category or sub-category (e.g. cng, auto)...'
                      : 'খুঁজুন (যেমন: অটো, cng, ডাক্তার, বই)...'
                  }
                  className="w-full min-h-[44px] pl-9 pr-9 rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] text-sm text-[#1F2430] dark:text-[#F5EFF4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label={isEn ? 'Clear search' : 'মুছুন'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#7A8190] hover:text-[#1F2430]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {onCreateCustomCategory && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm((v) => !v);
                    setCustomErr('');
                  }}
                  className="w-full min-h-[40px] px-3 rounded-2xl border border-dashed border-[#E2136E]/50 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center gap-1.5 hover:bg-[#E2136E]/8"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {showCreateForm
                      ? isEn
                        ? 'Hide form'
                        : 'ফর্ম লুকান'
                      : step === 2
                        ? isEn
                          ? `+ New Sub-category in ${activeParentDef.nameEn}`
                          : `+ নতুন সাব-ক্যাটাগরি (${activeParentDef.nameBn})`
                        : isEn
                          ? '+ New Sub-category'
                          : '+ নতুন সাব-ক্যাটাগরি যোগ করুন'}
                  </span>
                </button>
              )}

              {showCreateForm && (
                <form
                  onSubmit={handleAddCustom}
                  className="rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] p-3 space-y-2.5"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                        {isEn ? 'Bengali Name' : 'বাংলা নাম'}
                      </label>
                      <input
                        type="text"
                        value={customBn}
                        onChange={(e) => {
                          setCustomBn(e.target.value);
                          setCustomErr('');
                        }}
                        placeholder={isEn ? 'e.g. Gym' : 'যেমন: জিম'}
                        className="w-full min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-xs text-[#1F2430] dark:text-[#F5EFF4]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                        {isEn ? 'English Name' : 'ইংরেজি নাম'}
                      </label>
                      <input
                        type="text"
                        value={customEn}
                        onChange={(e) => {
                          setCustomEn(e.target.value);
                          setCustomErr('');
                        }}
                        placeholder="e.g. Gym Fee"
                        className="w-full min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-xs text-[#1F2430] dark:text-[#F5EFF4]"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-[#7A8190] dark:text-[#A496A4] mb-1">
                      {isEn ? 'Icon Emoji' : 'ইমোজি বাছাই'}
                    </span>
                    <div className="flex items-center gap-1 overflow-x-auto pb-1">
                      {EMOJI_PICKER_OPTIONS.map((em, idx) => (
                        <button
                          key={`${em}-${idx}`}
                          type="button"
                          onClick={() => setCustomEmoji(em)}
                          className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-base border transition-all ${
                            customEmoji === em
                              ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#E2136E]/25 scale-105'
                              : 'border-transparent bg-white dark:bg-[#211421]'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={step === 2 ? activeParentId : customGroup}
                      onChange={(e) => {
                        const g = e.target.value as CategoryGroupId;
                        setCustomGroup(g);
                        if (step === 2) setActiveParentId(g);
                        setCustomEmoji(GROUP_EMOJI_MAP[g] || '📦');
                      }}
                      className="flex-1 min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-xs text-[#1F2430] dark:text-[#F5EFF4]"
                    >
                      {parentList.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.emoji} {isEn ? p.nameEn : p.nameBn}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="flex-1 min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white hover:brightness-105 whitespace-nowrap"
                    >
                      {isEn ? 'Create' : 'যোগ করুন'}
                    </button>
                  </div>
                  {customErr && <p className="text-xs text-red-600 dark:text-red-400">{customErr}</p>}
                </form>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {search.trim() ? (
                searchResults.length === 0 ? (
                  <p className="text-sm text-center text-[#7A8190] py-8">
                    {isEn ? 'No matching category found' : 'কোনো ক্যাটাগরি পাওয়া যায়নি'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {searchResults.map((hit) => {
                      const active =
                        resolvedPair.category === hit.categoryId &&
                        resolvedPair.subCategory === hit.subCategoryId;
                      const pLabel = isEn ? hit.parentDef.nameEn : hit.parentDef.nameBn;
                      const sLabel = isEn ? hit.subDef.nameEn : hit.subDef.nameBn;
                      return (
                        <button
                          key={`${hit.categoryId}::${hit.subCategoryId}`}
                          type="button"
                          onClick={() => handleSelectPair(hit.categoryId, hit.subCategoryId)}
                          className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/20 border-[#E2136E] text-[#E2136E] dark:text-[#FF4D94]'
                              : 'bg-[#FFF4F9]/50 dark:bg-[#150B14] border-[rgba(226,19,110,0.10)] text-[#1F2430] dark:text-[#F5EFF4]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-base shrink-0">
                              {hit.subDef.emoji || hit.parentDef.emoji}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">
                                {sLabel}
                              </p>
                              <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] truncate">
                                {hit.parentDef.emoji} {pLabel}
                              </p>
                            </div>
                          </div>
                          {active && (
                            <Check className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )
              ) : step === 1 ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {parentList.map((parent) => {
                    const isSelectedParent = resolvedPair.category === parent.id;
                    const mainLabel = isEn ? parent.nameEn : parent.nameBn;
                    const subLabel = isEn ? parent.nameBn : parent.nameEn;
                    return (
                      <button
                        key={parent.id}
                        type="button"
                        onClick={() => handleSelectParent(parent.id)}
                        className={`min-h-[52px] px-3 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          isSelectedParent
                            ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/20 border-[#E2136E] text-[#E2136E] dark:text-[#FF4D94]'
                            : 'bg-[#FFF4F9]/50 dark:bg-[#150B14] border-[rgba(226,19,110,0.10)] text-[#1F2430] dark:text-[#F5EFF4]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-lg shrink-0 leading-none">{parent.emoji}</span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{mainLabel}</p>
                            {subLabel !== mainLabel && (
                              <p className="text-[10px] text-[#7A8190] dark:text-[#A496A4] truncate">
                                {subLabel}
                              </p>
                            )}
                          </div>
                        </div>
                        {isSelectedParent && (
                          <Check className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#7A8190] dark:text-[#A496A4] px-1">
                    {isEn ? '2. Pick sub-category' : '২. সাব-ক্যাটাগরি বেছে নিন'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {subCategoriesForActiveParent.map((sub) => {
                      const active =
                        (resolvedPair.category === activeParentId &&
                          resolvedPair.subCategory === sub.id) ||
                        (resolvedPair.category !== activeParentId &&
                          getDefaultSubForParent(activeParentId) === sub.id);
                      const mainLabel = isEn ? sub.nameEn : sub.nameBn;
                      const altLabel = isEn ? sub.nameBn : sub.nameEn;
                      return (
                        <button
                          key={`${activeParentId}::${sub.id}`}
                          type="button"
                          onClick={() => handleSelectPair(activeParentId, sub.id)}
                          className={`min-h-[48px] px-3 py-2 rounded-2xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/20 border-[#E2136E] text-[#E2136E] dark:text-[#FF4D94] font-bold'
                              : 'bg-[#FFF4F9]/50 dark:bg-[#150B14] border-[rgba(226,19,110,0.10)] text-[#1F2430] dark:text-[#F5EFF4]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-base shrink-0 leading-none">
                              {sub.emoji || activeParentDef.emoji}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{mainLabel}</p>
                              {altLabel !== mainLabel && (
                                <p className="text-[10px] text-[#7A8190] dark:text-[#A496A4] truncate">
                                  {altLabel}
                                </p>
                              )}
                            </div>
                          </div>
                          {active && (
                            <Check className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
