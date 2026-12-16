export function resolveSelectedSchedule({
  input,
  workhorseOutput,
  scheduleOptions,
  selectedScheduleOption = 'OPTION_A'
}: {
  input: any;
  workhorseOutput: any;
  scheduleOptions: any;
  selectedScheduleOption?: string;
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
