import React from 'react';
import { LogOut } from 'lucide-react';

interface ExitConfirmDialogProps {
  open: boolean;
  isEn: boolean;
  onCancel: () => void;
  onExit: () => void;
}

/** Shown when Android Back is pressed on Home with nothing left to close. */
export const ExitConfirmDialog: React.FC<ExitConfirmDialogProps> = ({
  open,
  isEn,
  onCancel,
  onExit,
}) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Exit the app?' : 'অ্যাপ থেকে বের হবেন?'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-4 animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-1 sm:hidden" />
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E2136E]/10 text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center shrink-0">
            <LogOut className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F5EFF4]">
              {isEn ? 'Exit the app?' : 'অ্যাপ থেকে বের হবেন?'}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-1">
              {isEn
                ? 'Your data is saved. You can open the app again anytime.'
                : 'আপনার ডেটা সেভ করা আছে। যেকোনো সময় আবার অ্যাপ খুলতে পারবেন।'}
            </p>
          </div>
        </div>
        <div className="flex gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="flex-1 min-h-[46px] wallet-btn-primary text-sm font-bold"
          >
            {isEn ? 'Cancel' : 'বাতিল'}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="flex-1 min-h-[46px] rounded-[14px] wallet-btn-secondary text-sm font-semibold"
          >
            {isEn ? 'Exit' : 'বের হন'}
          </button>
        </div>
      </div>
    </div>
  );
};
