export const CANONICAL_BUDGET_CATEGORIES = [
  'Venue',
  'Food and beverages',
  'Decoration',
  'Equipment',
  'Transportation',
  'Marketing',
  'Staff and volunteers',
  'Entertainment',
  'Security',
  'Emergency reserve',
  'Miscellaneous'
];

const CATEGORY_ALIASES = new Map<string, string>([
  ['venue', 'Venue'],
  ['hall', 'Venue'],
  ['space', 'Venue'],
  ['food', 'Food and beverages'],
  ['food & beverages', 'Food and beverages'],
  ['catering', 'Food and beverages'],
  ['refreshments', 'Food and beverages'],
  ['decor', 'Decoration'],
  ['decoration', 'Decoration'],
  ['decorations', 'Decoration'],
  ['equipment', 'Equipment'],
  ['av', 'Equipment'],
  ['audio visual', 'Equipment'],
  ['sound & lighting', 'Equipment'],
  ['tech', 'Equipment'],
  ['transport', 'Transportation'],
  ['transportation', 'Transportation'],
  ['logistics', 'Transportation'],
  ['marketing', 'Marketing'],
  ['promotion', 'Marketing'],
  ['publicity', 'Marketing'],
  ['staff', 'Staff and volunteers'],
  ['volunteers', 'Staff and volunteers'],
  ['staff and volunteers', 'Staff and volunteers'],
  ['entertainment', 'Entertainment'],
  ['speakers', 'Entertainment'],
  ['security', 'Security'],
  ['safety', 'Security'],
  ['emergency', 'Emergency reserve'],
  ['emergency reserve', 'Emergency reserve'],
  ['contingency', 'Emergency reserve'],
  ['misc', 'Miscellaneous'],
  ['miscellaneous', 'Miscellaneous']
]);

function normalizeCategoryName(rawCategory: unknown): string {
  const key = String(rawCategory || '')
    .trim()
    .toLowerCase();
  if (CATEGORY_ALIASES.has(key)) return CATEGORY_ALIASES.get(key)!;
  const partial = CANONICAL_BUDGET_CATEGORIES.find((cat) =>
    key.includes(cat.toLowerCase().split(' ')[0])
  );
  return partial || 'Miscellaneous';
}

export function analyzeBudget(eventInput: any, rawAllocations: any[] = []) {
  const totalBudget = Number(eventInput.totalBudget) || 0;
  const guestCount = Math.max(1, Number(eventInput.guestCount) || 1);
  const currency = eventInput.currency || 'INR';

  const grouped = new Map<
    string,
    { category: string; allocatedAmount: number; rationales: string[]; isEstimate: boolean }
  >();
  for (const cat of CANONICAL_BUDGET_CATEGORIES) {
    grouped.set(cat, {
      category: cat,
      allocatedAmount: 0,
      rationales: [],
      isEstimate: true
    });
  }

  for (const item of rawAllocations || []) {
    const canonical = normalizeCategoryName(item.category);
    const amount = Math.max(0, Math.round((Number(item.allocatedAmount) || 0) * 100) / 100);
    const entry = grouped.get(canonical)!;
    entry.allocatedAmount = Math.round((entry.allocatedAmount + amount) * 100) / 100;
    if (item.rationale) entry.rationales.push(item.rationale);
  }

  const categories: Array<{
    category: string;
    allocatedAmount: number;
    percentageOfTotal: number;
    rationale: string;
    isEstimate: boolean;
  }> = [];
  let totalAllocated = 0;

  for (const entry of grouped.values()) {
    totalAllocated = Math.round((totalAllocated + entry.allocatedAmount) * 100) / 100;
    const percentage =
      totalBudget > 0 ? Math.round((entry.allocatedAmount / totalBudget) * 1000) / 10 : 0;

    categories.push({
      category: entry.category,
      allocatedAmount: entry.allocatedAmount,
      percentageOfTotal: percentage,
      rationale: entry.rationales.join(' | ') || 'Estimated category allocation',
      isEstimate: true
    });
  }

  const remainingBalance = Math.round((totalBudget - totalAllocated) * 100) / 100;
  const overspentAmount = remainingBalance < 0 ? Math.abs(remainingBalance) : 0;
  const perGuestBudget = Math.round((totalBudget / guestCount) * 100) / 100;

  const foodAllocated =
    categories.find((c) => c.category === 'Food and beverages')?.allocatedAmount || 0;
  const emergencyAllocated =
    categories.find((c) => c.category === 'Emergency reserve')?.allocatedAmount || 0;
  const emergencyPct = totalBudget > 0 ? (emergencyAllocated / totalBudget) * 100 : 0;
  const perGuestFood = foodAllocated / guestCount;

  const errors: string[] = [];
  const warnings: string[] = [];
  const adjustments: string[] = [];

  if (totalAllocated <= 0) {
    errors.push('Total allocated budget is 0. At least one category must have an allocation.');
  }

  if (overspentAmount > 0) {
    errors.push(
      `Total allocated (${currency} ${totalAllocated.toLocaleString()}) exceeds total budget (${currency} ${totalBudget.toLocaleString()}) by ${currency} ${overspentAmount.toLocaleString()}.`
    );
    adjustments.push(
      `Reduce discretionary allocations (e.g., Decoration, Entertainment, or Miscellaneous) by ${currency} ${overspentAmount.toLocaleString()} to eliminate overspending.`
    );
  }

  if (emergencyPct < 5 && totalBudget > 0) {
    const recommendedReserve = Math.round(totalBudget * 0.08);
    warnings.push(
      `Emergency reserve is ${emergencyPct.toFixed(1)}% (${currency} ${emergencyAllocated.toLocaleString()}). Recommend at least 5-10% (${currency} ${recommendedReserve.toLocaleString()}).`
    );
    adjustments.push(
      `Increase Emergency reserve to at least ${currency} ${Math.round(totalBudget * 0.05).toLocaleString()} (5% minimum buffer).`
    );
  }

  const mealsRequired = eventInput.requireLunchBreak || eventInput.requireDinnerBreak;
  const minFoodPerGuest = currency === 'INR' ? 150 : 5;
  if (mealsRequired && perGuestFood < minFoodPerGuest) {
    warnings.push(
      `Food and beverages allocation (${currency} ${perGuestFood.toFixed(2)} per guest) appears low for ${guestCount} guests with meal breaks enabled.`
    );
    adjustments.push(
      `Reallocate funds toward Food and beverages so per-guest catering covers ${eventInput.durationDays} day(s) of meals/refreshments.`
    );
  }

  const tightPerGuestThreshold = (currency === 'INR' ? 300 : 10) * (eventInput.durationDays || 1);
  if (perGuestBudget < tightPerGuestThreshold) {
    warnings.push(
      `Overall budget per guest (${currency} ${perGuestBudget.toFixed(2)}) is tight for a ${eventInput.durationDays}-day ${eventInput.eventType}; consider prioritizing essentials and zero-cost/sponsored resources.`
    );
  }

  return {
    currency,
    totalBudget,
    totalAllocated,
    remainingBalance,
    overspentAmount,
    isOverspent: overspentAmount > 0,
    perGuestBudget,
    perGuestFood: Math.round(perGuestFood * 100) / 100,
    categories,
    validation: {
      passed: errors.length === 0,
      errors,
      warnings
    },
    suggestedAdjustments: adjustments,
    disclaimer:
      'All budget figures are planning estimates computed programmatically for guidance and are not confirmed vendor quotes.'
  };
}
