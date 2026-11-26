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
  payment_type?: string | null;
  method?: string | null;
  note?: string | null;
};

const normalize = (value?: string | null) =>
  (value || "").trim().replace(/\s+/g, " ").toLowerCase();

export function reconcileReportPayments<T extends Payment>(records: T[]) {
  const uniqueById = new Map(records.map(payment => [payment.id, payment]));
  const payments: T[] = [];
  const excluded: T[] = [];
  const legacyKeys = new Set<string>();

  for (const payment of uniqueById.values()) {
    const amount = Number(payment.amount);
    const type = normalize(payment.payment_type);
    // The new payment RPC uses this type and persists each request atomically.
    if (!payment.job_id || !payment.payment_date || !Number.isFinite(amount) || amount <= 0 || type === "thanh toán") {
      payments.push(payment);
      continue;
    }

    const key = JSON.stringify([
      payment.job_id, payment.payment_date, amount, type,
      normalize(payment.method), normalize(payment.note),
    ]);
    if (legacyKeys.has(key)) {
      excluded.push(payment);
    } else {
      legacyKeys.add(key);
      payments.push(payment);
    }
  }

  return { payments, excluded };
}
