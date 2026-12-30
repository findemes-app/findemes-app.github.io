import {
  getCurrentMonthRange,
  getMonthDaysUntilToday,
  formatMonthKey,
  isInRange,
  isBeforeCurrentMonth,
  isSameDay,
  isThisMonth,
  isThisWeek,
  toISODate,
  monthKey
} from "./dateUtils.js?v=15";

export const money = (value, currency = "ARS") => {
  const n = Number.isFinite(value) ? value : 0;
  const digits = Math.round(Math.abs(n) * 100) % 100 ? 2 : 0;
  return new Intl.NumberFormat("es-AR", {
    style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: 2
  }).format(n);
};

export const sortByDateDesc = (movements) =>
  [...movements].sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`));

export const totalByType = (movements, type) =>
  movements.filter((item) => item.type === type).reduce((sum, item) => sum + Number(item.amount || 0), 0);

export const spending = item => item.type==="expense"&&item.category!=="Ahorro";
export const getBalance = (movements) => totalByType(movements, "income") - totalByType(movements, "expense");

export const getDashboardMetrics = (movements, settings, reference = new Date()) => {
  const monthExpenses = movements.filter((item) => spending(item) && isThisMonth(item.date, reference));
  const monthIncome = movements.filter((item) => item.type === "income" && isThisMonth(item.date, reference));
  const spentMonth = totalByType(monthExpenses, "expense");
  const monthlyIncome = totalByType(monthIncome.filter(m=>m.date<=toISODate(reference)), "income");

  return {
    balance: getBalance(movements),
    spentToday: totalByType(
      movements.filter((item) => spending(item) && isSameDay(item.date, reference)),
      "expense"
    ),
    spentWeek: totalByType(
      movements.filter((item) => spending(item) && isThisWeek(item.date, reference)),
      "expense"
    ),
    spentMonth,
    monthlyIncome,
    monthDifference: monthlyIncome - spentMonth,
    budget: Number(settings.monthlyBudget || 0)
  };
};

export const filterMovements = (movements, filters) => {
  return sortByDateDesc(movements).filter((item) => {
    if (filters.period === "today" && !isSameDay(item.date)) return false;
    if (filters.period === "week" && !isThisWeek(item.date)) return false;
    if (filters.period === "month" && !isThisMonth(item.date)) return false;
    if (filters.period === "custom" && filters.from && filters.to && !isInRange(item.date, filters.from, filters.to)) {
      return false;
    }
    if (filters.category && item.category !== filters.category) return false;
    if (filters.paymentMethod && item.paymentMethod !== filters.paymentMethod) return false;
    return true;
  });
};

export const expensesByCategory = (movements, reference = new Date()) => {
  const totals = {};
  movements
    .filter((item) => spending(item) && isThisMonth(item.date, reference))
    .forEach((item) => {
      totals[item.category || "Otros"] = (totals[item.category || "Otros"] || 0) + item.amount;
    });
  return Object.entries(totals)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
};

export const dailyExpenseEvolution = (movements, reference = new Date()) => {
  const days = getMonthDaysUntilToday(reference);
  let running = 0;
  return days.map((date) => {
    running += totalByType(
      movements.filter((item) => spending(item) && item.date === date),
      "expense"
    );
    return { date, value: running };
  });
};

export const incomeVsExpense = (movements, reference = new Date()) => {
  const monthMovements = movements.filter((item) => isThisMonth(item.date, reference));
  return [
    { name: "Ingresos", value: totalByType(monthMovements, "income") },
    { name: "Gastos", value: totalByType(monthMovements, "expense") }
  ];
};

export const currentMonthExpenses = (movements, reference = new Date()) =>
  movements.filter((item) => spending(item) && isThisMonth(item.date, reference));

export const currentMonthIncome = (movements, reference = new Date()) =>
  movements.filter((item) => item.type === "income" && isThisMonth(item.date, reference));

export const monthlySummaries = (movements, settings = {}, reference = new Date()) => {
  const grouped = {};
  movements.forEach((item) => {
    if(item.date>toISODate(reference))return;
    const key = monthKey(item.date);
    if (!grouped[key]) {
      grouped[key] = {
        key,
        label: formatMonthKey(key),
        income: 0,
        expenses: 0,
        balance: 0,
        savingsRate: 0,
        closed: isBeforeCurrentMonth(item.date, reference),
        movements: 0
      };
    }
    grouped[key].movements += 1;
    if (item.type === "income") grouped[key].income += item.amount;
    if (spending(item)) grouped[key].expenses += item.amount;
  });

  return Object.values(grouped)
    .map((summary) => ({
      ...summary,
      balance: summary.income - summary.expenses,
      savingsRate: summary.income ? ((summary.income - summary.expenses) / summary.income) * 100 : 0,
      budget: Number(settings.monthlyBudget || 0)
    }))
    .sort((a, b) => b.key.localeCompare(a.key));
};

export const historicalDailyAverage = (movements, reference = new Date()) => {
  const summaries = monthlySummaries(movements, {}, reference).filter((item) => item.closed && item.expenses > 0);
  if (!summaries.length) return 0;
  const lastMonths = summaries.slice(0, 3);
  const total = lastMonths.reduce((sum, item) => {
    const [year, month] = item.key.split("-").map(Number);
    const days = new Date(year, month, 0).getDate();
    return sum + item.expenses / days;
  }, 0);
  return total / lastMonths.length;
};

export const currentMonthRange = getCurrentMonthRange;
