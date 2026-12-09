/**
 * Resolves the active day-wise schedule and duration from the selected option
 * (OPTION_A uses Workhorse's primary plan; OPTION_B uses the smoother alternative).
 */
export function resolveSelectedSchedule({
  input,
  workhorseOutput,
  scheduleOptions,
  selectedScheduleOption = 'OPTION_A'
}) {
  const useOptionB =
    selectedScheduleOption === 'OPTION_B' && Boolean(scheduleOptions?.optionB);

  const activeSchedule = useOptionB
    ? scheduleOptions.optionB.dayWiseSchedule
    : workhorseOutput?.dayWiseSchedule || scheduleOptions?.optionA?.dayWiseSchedule || [];

  const activeDurationDays = useOptionB
    ? scheduleOptions.optionB.durationDays
    : input?.durationDays;

  return {
    selectedOption: useOptionB ? 'OPTION_B' : 'OPTION_A',
    activeSchedule,
    activeDurationDays
  };
}
