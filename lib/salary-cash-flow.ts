type SalaryPayment = {
  id: string;
  employee_id: string;
  amount: number | string;
  note?: string | null;
  request_id?: string | null;
  payment_date?: string;
  advance_date?: string;
  allocations?: { key: string; amount: number }[] | null;
};

type FinanceExpense = {
  id: string;
  employee_id?: string | null;
  amount: number | string;
  transaction_date?: string;
  transaction_type: string;
  source_type?: string | null;
  source_id?: string | null;
  category?: string | null;
  description?: string | null;
};

function uniqueRows<T extends { id: string }>(rows: T[]) {
  return Array.from(new Map(rows.map(row => [row.id, row])).values());
}

export function salaryPaymentRecords<T extends SalaryPayment>(records: T[]) {
  const requests = new Set<string>();
  return uniqueRows(records).filter(record => {
    if (!record.request_id) return true;
    const key = JSON.stringify([record.employee_id, record.request_id]);
    if (requests.has(key)) return false;
    requests.add(key);
    return true;
  });
}

export function expenseCashFlow<T extends FinanceExpense>(
  transactions: T[], payments: SalaryPayment[], advances: SalaryPayment[],
) {
  const salary = [
    ...salaryPaymentRecords(payments).map(row => ({
      ...row, date: row.payment_date, type: "Thanh toán lương", source: "salary_payment",
    })),
    ...uniqueRows(advances).map(row => ({
      ...row, date: row.advance_date, type: "Tạm ứng lương", source: "salary_advance",
    })),
  ];
  const linkedIds = new Set([...payments, ...advances].map(row => row.id));
  const signature = (source: string, employeeId: string, date: string, amount: number | string) =>
    JSON.stringify([source, employeeId, date, Number(amount)]);
  const salarySignatures = new Set(salary.filter(row => row.date).map(row =>
    signature(row.source, row.employee_id, row.date!, row.amount),
  ));

  const operating: T[] = [];
  const salaryFinanceOnly: T[] = [];
  for (const row of uniqueRows(transactions)) {
    if (row.transaction_type !== "expense") continue;
    if (row.source_id && linkedIds.has(row.source_id)) continue;

    const category = String(row.category || "").trim().toLowerCase();
    const description = String(row.description || "").trim().toLowerCase();
    const source = row.source_type === "salary_payment" || row.source_type === "salary_advance"
      ? row.source_type
      : !row.source_type && category === "lương thợ" && description === "thanh toán lương nhân sự"
        ? "salary_payment"
        : !row.source_type && category === "ứng lương" && description === "ứng lương nhân sự"
          ? "salary_advance"
          : null;
    if (source) {
      // Older app-generated cash entries may lack the link to the salary record.
      if ((!row.source_id || row.source_type !== source) && row.employee_id && row.transaction_date &&
          salarySignatures.has(signature(source, row.employee_id, row.transaction_date, row.amount))) continue;
      // A typed mirror whose source was deleted is no longer a payroll transaction.
      if (row.source_id && row.source_type === source) continue;
      salaryFinanceOnly.push(row);
    } else {
      operating.push(row);
    }
  }

  return { salary, operating, salaryFinanceOnly };
}
