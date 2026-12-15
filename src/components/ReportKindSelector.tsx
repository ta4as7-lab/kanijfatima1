import React from 'react';
import { Language } from '../types';
import {
  REPORT_CATALOG,
  REPORT_GROUPS,
  ReportKind,
} from '../utils/reportCatalog';

interface ReportKindSelectorProps {
  selectedKind: ReportKind;
  uiLang: Language;
  onSelectKind: (kind: ReportKind) => void;
}

export const ReportKindSelector: React.FC<ReportKindSelectorProps> = ({
  selectedKind,
  uiLang,
  onSelectKind,
}) => {
  const isEn = uiLang === 'en';

  return (
    <div className="space-y-2.5" role="radiogroup" aria-label={isEn ? 'Report Types' : 'রিপোর্টের ধরন'}>
      {REPORT_GROUPS.map((group) => {
        const items = REPORT_CATALOG.filter((item) => item.groupId === group.id);
        return (
          <div key={group.id} className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#7A8190] dark:text-slate-400 px-0.5">
              {isEn ? group.en : group.bn}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {items.map((item) => {
                const active = selectedKind === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSelectKind(item.id)}
                    className={`w-full text-left px-3 py-2 rounded-[13px] border transition-all ${
                      active
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5] hover:border-[#E2136E]/45'
                    }`}
                  >
                    <div className="text-xs font-bold leading-snug truncate">
                      {isEn ? item.en : item.bn}
                    </div>
                    <div
                      className={`text-[10.5px] leading-snug mt-0.5 line-clamp-1 ${
                        active ? 'text-white/90' : 'text-[#7A8190] dark:text-slate-400'
                      }`}
                    >
                      {isEn ? item.descEn : item.descBn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
