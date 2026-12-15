import React from 'react';
import {
  BarChart3,
  ChevronRight,
  HelpCircle,
  ReceiptText,
  Settings,
  Shield,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Language, TabId } from '../types';
import { toBengaliNumber } from '../utils/bengali';

interface MoreMenuSheetProps {
  isOpen: boolean;
  activeTab: TabId;
  lang: Language;
  trashCount?: number;
  onSelectPage: (tab: 'accounts' | 'debts' | 'reports' | 'savings' | 'settings') => void;
  onOpenMyRealCost: () => void;
  onOpenTrash: () => void;
  onOpenSupport: () => void;
  onClose: () => void;
}

const MORE_MENU_ITEMS: {
  id: 'accounts' | 'debts' | 'reports' | 'savings' | 'settings';
  labelBn: string;
  labelEn: string;
  descBn: string;
  descEn: string;
  badgeCls: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'accounts',
    labelBn: 'ব্যালেন্স',
    labelEn: 'Accounts & Balance',
    descBn: 'বিকাশ, ব্যাংক, হাতে নগদ, ট্রান্সফার ও ঋণ',
    descEn: 'bKash, Bank, Hand Cash, transfers & loans',
    badgeCls: 'bg-[#FCE7F1] text-[#E2136E] dark:bg-[#E2136E]/20 dark:text-[#FF4D94]',
    Icon: Wallet,
  },
  {
    id: 'debts',
    labelBn: 'দেনা-পাওনা',
    labelEn: 'Debts & Splits',
    descBn: 'বন্ধুদের সাথে পাওনা, ধার ও ভাগ-বাঁটোয়ারা',
    descEn: 'Friends balances, repayments & bill splits',
    badgeCls: 'bg-[#EFEAFE] text-[#7C5CFC] dark:bg-[#7C5CFC]/20 dark:text-[#A992FF]',
    Icon: Users,
  },
  {
    id: 'reports',
    labelBn: 'রিপোর্ট',
    labelEn: 'Reports & Export',
    descBn: 'মাসিক চার্ট, ক্যালেন্ডার ও রিপোর্ট ছবি',
    descEn: 'Charts, calendar view & report images',
    badgeCls: 'bg-[#FDECEB] text-[#E8590C] dark:bg-[#E8590C]/20 dark:text-[#FF8547]',
    Icon: BarChart3,
  },
  {
    id: 'savings',
    labelBn: 'রিজার্ভ',
    labelEn: 'Reserve',
    descBn: 'রিজার্ভ ব্যালেন্স, জমা-উত্তোলন ও সঞ্চয় লক্ষ্য',
    descEn: 'Reserve balance, move in/out & savings goals',
    badgeCls: 'bg-[#E6F8F7] text-[#0D9488] dark:bg-[#0D9488]/20 dark:text-[#2DD4BF]',
    Icon: Shield,
  },
  {
    id: 'settings',
    labelBn: 'সেটিংস',
    labelEn: 'Settings',
    descBn: 'ভাষা (বাং/EN), ডার্ক মোড, পিন লক ও ব্যাকআপ',
    descEn: 'Language, dark mode, PIN lock & backup',
    badgeCls: 'bg-[#FBEAF4] text-[#C026D3] dark:bg-[#C026D3]/20 dark:text-[#E879F9]',
    Icon: Settings,
  },
];

export const MoreMenuSheet: React.FC<MoreMenuSheetProps> = ({
  isOpen,
  activeTab,
  lang,
  trashCount = 0,
  onSelectPage,
  onOpenMyRealCost,
  onOpenTrash,
  onOpenSupport,
  onClose,
}) => {
  if (!isOpen) return null;
  const isEn = lang === 'en';

  return (
    <div
      className="fixed modal-above-nav z-[75] flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'More options' : 'আরও অপশন'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-4 sm:p-5 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />

        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
            {isEn ? 'More' : 'আরও'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {MORE_MENU_ITEMS.map(({ id, labelBn, labelEn, descBn, descEn, badgeCls, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectPage(id)}
                className={`w-full min-h-[58px] px-3.5 py-2.5 rounded-[18px] border flex items-center justify-between gap-3 text-left transition-all ${
                  active
                    ? 'bg-[#FDE7F1] dark:bg-[#E2136E]/18 border-[#E2136E]/40'
                    : 'bg-[#FFF4F9]/55 dark:bg-[#150B14] border-[rgba(226,19,110,0.10)] hover:bg-pink-50/70 dark:hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-gradient-to-tr from-[#E2136E] to-[#FF4D94] text-white shadow-xs'
                        : badgeCls
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-bold truncate ${
                        active
                          ? 'text-[#E2136E] dark:text-[#FF4D94]'
                          : 'text-[#1F2430] dark:text-[#F5EFF4]'
                      }`}
                    >
                      {isEn ? labelEn : labelBn}
                    </p>
                    <p className="text-xs text-[#7A8190] dark:text-[#A496A4] truncate">
                      {isEn ? descEn : descBn}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#E2136E] dark:text-[#FF4D94]' : 'text-[#7A8190]'
                  }`}
                />
              </button>
            );
          })}

          {/* My Real Cost */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenMyRealCost();
            }}
            className="w-full min-h-[58px] px-3.5 py-2.5 rounded-[18px] border border-[rgba(226,19,110,0.10)] bg-[#FFF4F9]/55 dark:bg-[#150B14] hover:bg-pink-50/70 dark:hover:bg-white/5 flex items-center justify-between gap-3 text-left transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-[#E8F7F0] text-[#1FA971] dark:bg-[#1FA971]/20 dark:text-[#26C281]">
                <ReceiptText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate text-[#1F2430] dark:text-[#F5EFF4]">
                  {isEn ? 'My Real Cost' : 'আমার আসল খরচ'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-[#A496A4] truncate">
                  {isEn
                    ? 'Personal expenses + own money spent on Family'
                    : 'ব্যক্তিগত + পরিবারে নিজের দেওয়া টাকার হিসাব'}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0 text-[#7A8190]" />
          </button>

          {/* Trash */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTrash();
            }}
            className="w-full min-h-[58px] px-3.5 py-2.5 rounded-[18px] border border-[rgba(226,19,110,0.10)] bg-[#FFF4F9]/55 dark:bg-[#150B14] hover:bg-pink-50/70 dark:hover:bg-white/5 flex items-center justify-between gap-3 text-left transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-[#FEF6E9] text-[#D97706] dark:bg-[#F5A524]/20 dark:text-[#FFB340]">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex items-center gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate text-[#1F2430] dark:text-[#F5EFF4]">
                    {isEn ? 'Trash' : 'ট্র্যাশ'}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-[#A496A4] truncate">
                    {isEn ? 'Restore deleted items within 30 days' : '৩০ দিনের মধ্যে মুছে ফেলা হিসাব ফেরত আনুন'}
                  </p>
                </div>
                {trashCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF6E9] text-[#D97706] dark:bg-[#F5A524]/20 shrink-0">
                    {isEn ? trashCount : toBengaliNumber(trashCount)}
                  </span>
                )}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0 text-[#7A8190]" />
          </button>

          {/* Support & Feedback */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSupport();
            }}
            className="w-full min-h-[58px] px-3.5 py-2.5 rounded-[18px] border border-[rgba(226,19,110,0.10)] bg-[#FFF4F9]/55 dark:bg-[#150B14] hover:bg-pink-50/70 dark:hover:bg-white/5 flex items-center justify-between gap-3 text-left transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-[#E6F8FA] text-[#0891B2] dark:bg-[#0891B2]/20 dark:text-[#22D3EE]">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate text-[#1F2430] dark:text-[#F5EFF4]">
                  {isEn ? 'Support & Feedback' : 'সাপোর্ট ও মতামত'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-[#A496A4] truncate">
                  {isEn ? 'Help center, FAQ & feedback' : 'সহায়তা কেন্দ্র, প্রশ্নোত্তর ও মতামত'}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0 text-[#7A8190]" />
          </button>
        </div>
      </div>
    </div>
  );
};
