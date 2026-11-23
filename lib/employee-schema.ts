/**
 * Staff records: the shape the Employees page works with, and the validation
 * both the form and the API apply. No server imports, so it runs in either.
 */

export const EMPLOYEE_ROLES = ["Manager", "Agent", "Accountant", "Supervisor"] as const
export type EmployeeRole = (typeof EMPLOYEE_ROLES)[number]
export type EmployeeStatus = "active" | "inactive"

/** One row of the Employees page. */
export type EmployeeRecord = {
  id: number
  name: string
  role: EmployeeRole
  branch: string
  phone: string
  email: string
  /** Monthly collection target in rupees; 0 means none set. */
  target: number
  /** yyyy-mm-dd, or "" when not recorded. */
  joinedDate: string
  status: EmployeeStatus
  /** Routes this person collects on, as executive. */
  routes: { id: number; code: string }[]
  /** Routes this person supervises as incharge. */
  inchargeOf: { id: number; code: string }[]
  applicants: number
  /** Receipts this month written under their own name rather than a route's. */
  directCollected: number
}

/** Everything the page needs: staff plus this month's collections by route. */
export type EmployeesPayload = {
  /** "Nov 2026" — the month the collected figures cover. */
  month: string
  employees: EmployeeRecord[]
  /** Route id → rupees collected on it this month. */
  routeCollected: Record<number, number>
}

export type EmployeeInput = {
  name: string
  role: EmployeeRole
  branch: string
  phone: string
  email: string
  target: number
  joinedDate: string
  status: EmployeeStatus
}

export type EmployeeErrors = Partial<Record<keyof EmployeeInput, string>> & { id?: string }

const PHONE_RE = /^[6-9]\d{9}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

export function parseEmployeeInput(
  raw: unknown
): { ok: true; data: EmployeeInput } | { ok: false; errors: EmployeeErrors } {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const errors: EmployeeErrors = {}

  const name = str(body.name).replace(/\s+/g, " ")
  if (!name) errors.name = "Enter the employee's name"
  else if (name.length > 80) errors.name = "Keep the name under 80 characters"

  const role = str(body.role) as EmployeeRole
  if (!EMPLOYEE_ROLES.includes(role)) errors.role = "Choose a role"

  const branch = str(body.branch)
  if (!branch) errors.branch = "Choose a branch"

  const phone = str(body.phone).replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, "")
  if (phone && !PHONE_RE.test(phone)) errors.phone = "Enter a 10-digit mobile number"

  const email = str(body.email).toLowerCase()
  if (email && !EMAIL_RE.test(email)) errors.email = "Enter a valid email"

  const targetRaw = body.target === "" || body.target === null || body.target === undefined ? 0 : Number(body.target)
  if (!Number.isInteger(targetRaw) || targetRaw < 0 || targetRaw > 1_000_000_000)
    errors.target = "Enter the target in whole rupees"

  const joinedDate = str(body.joinedDate)
  if (joinedDate && (!DAY_RE.test(joinedDate) || Number.isNaN(Date.parse(joinedDate))))
    errors.joinedDate = "Enter a valid date"

  const status = str(body.status) === "inactive" ? "inactive" : "active"

  if (Object.keys(errors).length) return { ok: false, errors }
  return {
    ok: true,
    data: { name, role, branch, phone, email, target: targetRaw, joinedDate, status },
  }
}

/** The database keeps joining dates as dd/mm/yyyy, as the original register did. */
export function joinedToDb(day: string) {
  if (!day) return ""
  const [y, m, d] = day.split("-")
  return `${d}/${m}/${y}`
}

export function joinedFromDb(value: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim())
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ""
}
