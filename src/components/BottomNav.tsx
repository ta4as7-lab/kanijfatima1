import React from 'react';
import {
  CalendarClock,
  Home,
  LayoutGrid,
  ReceiptText,
} from 'lucide-react';
import { Language, TabId } from '../types';

export const MORE_SUB_TABS: readonly TabId[] = [
  'accounts',
  'debts',
  'reports',
  'savings',
  'settings',
] as const;

export function isMoreSubTab(tab: TabId): boolean {
  return MORE_SUB_TABS.includes(tab);
}

const HouseWithHeartIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M3 10.5L12 3l9 7.5" />
    <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
    <path
      d="M12 16.8s-3.2-2-3.2-4.1a1.85 1.85 0 0 1 3.2-1.2 1.85 1.85 0 0 1 3.2 1.2c0 2.1-3.2 4.1-3.2 4.1z"
      fill="currentColor"
      stroke="none"
    />
  </svg>
);

interface BottomNavProps {
  activeTab: TabId;
  moreOpen: boolean;
  isKeyboardOpen: boolean;
  lang: Language;
  onSelectTab: (tab: 'home' | 'expenses' | 'bazar' | 'upcoming') => void;
  onToggleMore: () => void;
}

export const PRIMARY_NAV_ITEMS: {
  id: 'home' | 'expenses' | 'bazar' | 'upcoming';
  labelBn: string;
  labelEn: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'home', labelBn: 'হোম', labelEn: 'Home', Icon: Home },
  { id: 'expenses', labelBn: 'খরচ', labelEn: 'Expenses', Icon: ReceiptText },
  { id: 'bazar', labelBn: 'ফ্যামিলি', labelEn: 'Family', Icon: HouseWithHeartIcon },
  { id: 'upcoming', labelBn: 'আপকামিং', labelEn: 'Upcoming', Icon: CalendarClock },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  moreOpen,
  isKeyboardOpen,
  lang,
  onSelectTab,
  onToggleMore,
}) => {
  const moreHighlighted = moreOpen || isMoreSubTab(activeTab);

  return (
    <nav
      aria-label={lang === 'en' ? 'Primary navigation' : 'প্রধান নেভিগেশন'}
      aria-hidden={isKeyboardOpen || undefined}
      className={`fixed bottom-0 left-0 right-0 w-full max-w-[100vw] z-[80] bg-white/95 dark:bg-[#211421]/95 backdrop-blur-md rounded-t-[24px] border-t border-[rgba(226,19,110,0.10)] shadow-[0_-6px_22px_rgba(226,19,110,0.08)] dark:shadow-[0_-6px_22px_rgba(0,0,0,0.42)] pb-safe overflow-visible transition-transform duration-150 ${
        isKeyboardOpen ? 'translate-y-full pointer-events-none' : 'translate-y-0'
      }`}
    >
      <div className="grid grid-cols-5 items-end min-h-[64px] max-w-[480px] mx-auto px-1.5 pt-1 pb-1.5">
        {/* Item 1: Home */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          aria-current={!moreOpen && activeTab === 'home' ? 'page' : undefined}
          className={`relative h-[54px] flex flex-col items-center justify-end pb-1 gap-0.5 px-0.5 transition-all focus-visible:outline-none ${
            !moreOpen && activeTab === 'home'
              ? 'text-[#E2136E] dark:text-[#FF4D94] font-bold'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-[#F5EFF4]'
          }`}
        >
          <Home
            className={`w-[21px] h-[21px] shrink-0 ${
              !moreOpen && activeTab === 'home' ? 'fill-[#E2136E]/15 stroke-[2.4]' : 'stroke-[1.9]'
            }`}
          />
          <span className="text-[11px] leading-tight whitespace-nowrap">
            {lang === 'en' ? 'Home' : 'হোম'}
          </span>
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              !moreOpen && activeTab === 'home' ? 'bg-[#E2136E] dark:bg-[#FF4D94] opacity-100' : 'opacity-0'
            }`}
          />
        </button>

        {/* Item 2: Expenses */}
        <button
          type="button"
          onClick={() => onSelectTab('expenses')}
          aria-current={!moreOpen && activeTab === 'expenses' ? 'page' : undefined}
          className={`relative h-[54px] flex flex-col items-center justify-end pb-1 gap-0.5 px-0.5 transition-all focus-visible:outline-none ${
            !moreOpen && activeTab === 'expenses'
              ? 'text-[#E2136E] dark:text-[#FF4D94] font-bold'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-[#F5EFF4]'
          }`}
        >
          <ReceiptText
            className={`w-[21px] h-[21px] shrink-0 ${
              !moreOpen && activeTab === 'expenses' ? 'fill-[#E2136E]/15 stroke-[2.4]' : 'stroke-[1.9]'
            }`}
          />
          <span className="text-[11px] leading-tight whitespace-nowrap">
            {lang === 'en' ? 'Expenses' : 'খরচ'}
          </span>
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              !moreOpen && activeTab === 'expenses' ? 'bg-[#E2136E] dark:bg-[#FF4D94] opacity-100' : 'opacity-0'
            }`}
          />
        </button>

        {/* Item 3: Center Raised Round Pink Button for Family Expense (Bazar + Errands) */}
        <button
          type="button"
          onClick={() => onSelectTab('bazar')}
          aria-current={!moreOpen && activeTab === 'bazar' ? 'page' : undefined}
          className="relative h-[54px] flex flex-col items-center justify-end pb-1 gap-0.5 group focus-visible:outline-none"
        >
          <div
            className={`absolute -top-6 w-[54px] h-[54px] rounded-full bg-gradient-to-tr from-[#E2136E] to-[#FF4D94] text-white flex items-center justify-center shadow-[0_8px_20px_rgba(226,19,110,0.40)] group-active:scale-95 transition-transform border-[3px] border-white dark:border-[#211421] ${
              !moreOpen && activeTab === 'bazar' ? 'ring-2 ring-[#E2136E]/35' : ''
            }`}
          >
            <HouseWithHeartIcon className="w-[24px] h-[24px]" />
          </div>
          <span
            className={`text-[11px] leading-tight whitespace-nowrap ${
              !moreOpen && activeTab === 'bazar'
                ? 'text-[#E2136E] dark:text-[#FF4D94] font-bold'
                : 'text-[#7A8190] dark:text-[#A496A4] font-semibold'
            }`}
          >
            {lang === 'en' ? 'Family' : 'ফ্যামিলি'}
          </span>
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              !moreOpen && activeTab === 'bazar' ? 'bg-[#E2136E] dark:bg-[#FF4D94] opacity-100' : 'opacity-0'
            }`}
          />
        </button>

        {/* Item 4: Upcoming */}
        <button
          type="button"
          onClick={() => onSelectTab('upcoming')}
          aria-current={!moreOpen && activeTab === 'upcoming' ? 'page' : undefined}
          className={`relative h-[54px] flex flex-col items-center justify-end pb-1 gap-0.5 px-0.5 transition-all focus-visible:outline-none ${
            !moreOpen && activeTab === 'upcoming'
              ? 'text-[#E2136E] dark:text-[#FF4D94] font-bold'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-[#F5EFF4]'
          }`}
        >
          <CalendarClock
            className={`w-[21px] h-[21px] shrink-0 ${
              !moreOpen && activeTab === 'upcoming' ? 'fill-[#E2136E]/15 stroke-[2.4]' : 'stroke-[1.9]'
            }`}
          />
          <span className="text-[11px] leading-tight whitespace-nowrap">
            {lang === 'en' ? 'Upcoming' : 'আপকামিং'}
          </span>
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              !moreOpen && activeTab === 'upcoming' ? 'bg-[#E2136E] dark:bg-[#FF4D94] opacity-100' : 'opacity-0'
            }`}
          />
        </button>

        {/* Item 5: More */}
        <button
          type="button"
          onClick={onToggleMore}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          aria-current={moreHighlighted ? 'page' : undefined}
          className={`relative h-[54px] flex flex-col items-center justify-end pb-1 gap-0.5 px-0.5 transition-all focus-visible:outline-none ${
            moreHighlighted
              ? 'text-[#E2136E] dark:text-[#FF4D94] font-bold'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-[#F5EFF4]'
          }`}
        >
          <LayoutGrid
            className={`w-[21px] h-[21px] shrink-0 ${
              moreHighlighted ? 'fill-[#E2136E]/15 stroke-[2.4]' : 'stroke-[1.9]'
            }`}
          />
          <span className="text-[11px] leading-tight whitespace-nowrap">
            {lang === 'en' ? 'More' : 'আরও'}
          </span>
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              moreHighlighted ? 'bg-[#E2136E] dark:bg-[#FF4D94] opacity-100' : 'opacity-0'
            }`}
          />
        </button>
      </div>
    </nav>
  );
};
