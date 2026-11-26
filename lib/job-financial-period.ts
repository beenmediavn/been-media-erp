type JobDay = {
  job_id: string;
  shooting_date: string | null;
};

export function lastShootingDates(days: JobDay[]) {
  const dates = new Map<string, string>();
  for (const { job_id, shooting_date } of days) {
    if (shooting_date && shooting_date > (dates.get(job_id) || "")) {
      dates.set(job_id, shooting_date);
    }
  }
  return dates;
}

type Payment = {
  id: string;
  job_id?: string | null;
  payment_date?: string | null;
  amount: number | string;
};

export function repeatedPaymentIds(payments: Payment[]) {
  const firstByDetails = new Map<string, string>();
  const candidates = new Set<string>();
  for (const payment of payments) {
    if (!payment.job_id || !payment.payment_date || Number(payment.amount) <= 0) continue;
    const key = JSON.stringify([payment.job_id, payment.payment_date, Number(payment.amount)]);
    const first = firstByDetails.get(key);
    if (first) {
      candidates.add(first);
      candidates.add(payment.id);
    } else {
      firstByDetails.set(key, payment.id);
    }
  }
  return candidates;
}
