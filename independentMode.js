export const defaultIndependentMode = {
  sessionValue: 0,
  attendedSessions: 0,
  expectedSessions: 0,
  attendanceRate: 100,
  fixedExpenses: 0,
  variableExpenses: 0,
  minimumGoal: 0,
  idealGoal: 0
};

export const normalizeIndependentMode = (data = {}) => ({
  sessionValue: nonNegative(data.sessionValue),
  attendedSessions: nonNegative(data.attendedSessions),
  expectedSessions: nonNegative(data.expectedSessions),
  attendanceRate: clampPercent(data.attendanceRate === "" || data.attendanceRate === undefined ? 100 : data.attendanceRate),
  fixedExpenses: nonNegative(data.fixedExpenses),
  variableExpenses: nonNegative(data.variableExpenses),
  minimumGoal: nonNegative(data.minimumGoal),
  idealGoal: nonNegative(data.idealGoal)
});

export const getIndependentProjection = (data = {}) => {
  const values = normalizeIndependentMode(data);
  const confirmedIncome = values.attendedSessions * values.sessionValue;
  const projectedIncome = values.expectedSessions * values.sessionValue * (values.attendanceRate / 100);
  const estimatedTotalIncome = confirmedIncome + projectedIncome;
  const totalExpenses = values.fixedExpenses + values.variableExpenses;
  const estimatedResult = estimatedTotalIncome - totalExpenses;
  const breakEvenPatients = values.sessionValue > 0 ? Math.ceil(totalExpenses / values.sessionValue) : 0;
  const patientsToBreakEven =
    values.sessionValue > 0 ? Math.max(0, Math.ceil((totalExpenses - estimatedTotalIncome) / values.sessionValue)) : 0;
  const targetGoal = values.idealGoal || values.minimumGoal || 0;
  const patientsToGoal =
    values.sessionValue > 0 && targetGoal > 0 ? Math.max(0, Math.ceil((targetGoal - estimatedTotalIncome) / values.sessionValue)) : 0;
  const expensesCoverage = totalExpenses > 0 ? (estimatedTotalIncome / totalExpenses) * 100 : estimatedTotalIncome > 0 ? 100 : 0;
  const monthStatus = getIndependentMonthStatus(estimatedResult, expensesCoverage);

  return {
    ...values,
    confirmedIncome,
    projectedIncome,
    estimatedTotalIncome,
    totalExpenses,
    estimatedResult,
    breakEvenPatients,
    patientsToBreakEven,
    targetGoal,
    patientsToGoal,
    expensesCoverage,
    monthStatus
  };
};

export const getIndependentMonthStatus = (estimatedResult, expensesCoverage) => {
  if (estimatedResult > 0) return { key: "positive", label: "estas sobrado", level: "ok" };
  if (estimatedResult === 0) return { key: "covered", label: "cubierto", level: "ok" };
  if (expensesCoverage >= 75) return { key: "tight", label: "ajustado", level: "warning" };
  return { key: "risk", label: "al horno", level: "danger" };
};

const nonNegative = (value) => {
  const number = Number(value || 0);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

const clampPercent = (value) => {
  const number = Number(value || 0);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.min(number, 100);
};
