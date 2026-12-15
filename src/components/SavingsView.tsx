import React from 'react';
import { Shield } from 'lucide-react';
import { HisabData, SavingsGoal, SavingsTransaction } from '../types';
import { SavingsGoalsSection } from './SavingsGoalsSection';

interface SavingsViewProps {
  data: HisabData;
  onSaveGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt'>, editId?: string) => void;
  onDeleteGoal: (goalId: string) => void;
  onAddSavingsTransaction: (tx: Omit<SavingsTransaction, 'id' | 'createdAt'>) => void;
  onDeleteSavingsTransaction: (txId: string) => void;
  onUpdateOpeningReserve?: (amount: number) => void;
}

export const SavingsView: React.FC<SavingsViewProps> = ({
  data,
  onSaveGoal,
  onDeleteGoal,
  onAddSavingsTransaction,
  onDeleteSavingsTransaction,
  onUpdateOpeningReserve,
}) => {
  const isEn = data.settings.language === 'en';

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-full bg-[#E6F8F7] dark:bg-[#0D9488]/20 flex items-center justify-center shrink-0">
          <Shield className="w-5 h-5 text-[#0D9488] dark:text-[#2DD4BF]" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
            {isEn ? 'Reserve' : 'রিজার্ভ'}
          </h1>
          <p className="text-xs text-[#7A8190] dark:text-slate-400">
            {isEn
              ? 'Money set aside separately from daily spendable accounts'
              : 'দৈনন্দিন খরচযোগ্য অ্যাকাউন্ট থেকে আলাদা রাখা সঞ্চিত টাকা'}
          </p>
        </div>
      </div>

      <SavingsGoalsSection
        data={data}
        variant="full"
        onSaveGoal={onSaveGoal}
        onDeleteGoal={onDeleteGoal}
        onAddSavingsTransaction={onAddSavingsTransaction}
        onDeleteSavingsTransaction={onDeleteSavingsTransaction}
        onUpdateOpeningReserve={onUpdateOpeningReserve}
      />
    </div>
  );
};
