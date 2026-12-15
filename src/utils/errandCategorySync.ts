import { ErrandCategory } from '../types';

export function isErrandCategoryLinkedToDaily(ec: ErrandCategory): boolean {
  if (ec.isBuiltinErrandOnly) return false;
  if (ec.sourceCategoryId && ec.sourceCategoryId.trim() !== '') return true;
  // If id matches a builtin non-system daily category ID
  const builtinDailyIds = [
    'food', 'transport', 'stay', 'education', 'health', 'bills',
    'personal', 'home_repair', 'social', 'tech', 'others', 'savings',
    'medicine', 'gas_cylinder', 'tuition_fee', 'internet_talktime', 'gifts'
  ];
  if (builtinDailyIds.includes(ec.id)) return true;
  return false;
}
