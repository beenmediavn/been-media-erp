import { workTime, vnToday } from "./salary-ledger";
import type { AppUser } from "./auth";

export const isAdminUser = (user: AppUser | null | undefined) => user?.role === "admin";
export function contactIsVisible(assignment: any, shootingDate?: string, startTime?: string, _jobStatus?: string, now = Date.now()) {
  if (assignment?.contact_visible === true) return true;
  const start = workTime(shootingDate, startTime || "00:00");
  return Number.isFinite(start) && start - now <= 48 * 60 * 60 * 1000;
}
export function workerStatus(shootingDate?: string, jobStatus?: string) {
  if (!shootingDate) return "Chưa có ngày làm";
  if (shootingDate >= vnToday()) return "Sắp tới";
  return String(jobStatus || "").toLowerCase().includes("hoàn thành") ? "Đã hoàn thành" : "Đã làm";
}
export function formatVNDate(value?: string) {
  if (!value) return ""; const [y,m,d] = value.split("-"); return y&&m&&d ? `${d}/${m}/${y}` : value;
}
