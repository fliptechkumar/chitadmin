import "server-only"

import { joinedFromDb, type EmployeeRecord, type EmployeesPayload } from "@/lib/employee-schema"
import { prisma } from "@/lib/prisma"
import { branchScope, type Principal } from "@/lib/rbac"

/** "/11/2026" and "Nov 2026" for the current month in India. */
function currentMonth() {
  const now = new Date()
  const [, m, y] = now
    .toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })
    .split("/")
  const label = now.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    year: "numeric",
  })
  return { suffix: `/${m}/${y}`, label }
}

/**
 * Staff in the caller's branches, with this month's collections. Receipts are
 * counted by route rather than per person, so two executives sharing a route
 * do not count its cash twice; the page adds up the routes of whoever is shown.
 * Receipts written without a route count for the employee named on them.
 */
export async function loadEmployees(user: Principal): Promise<EmployeesPayload> {
  const month = currentMonth()

  const [staff, byRoute, byName] = await Promise.all([
    prisma.employee.findMany({
      where: branchScope(user, "branch"),
      select: {
        id: true,
        name: true,
        role: true,
        branch: true,
        phone: true,
        email: true,
        target: true,
        joinedDate: true,
        status: true,
        routeExecutives: {
          select: { route: { select: { id: true, code: true } } },
          orderBy: { route: { code: "asc" } },
        },
        routesAsIncharge: { select: { id: true, code: true }, orderBy: { code: "asc" } },
        _count: { select: { applicants: true } },
      },
      orderBy: [{ status: "asc" }, { branch: "asc" }, { name: "asc" }],
    }),
    prisma.collection.groupBy({
      by: ["routeId"],
      where: { date: { endsWith: month.suffix }, status: "paid", routeId: { not: null } },
      _sum: { amount: true },
    }),
    prisma.collection.groupBy({
      by: ["collectedBy"],
      where: { date: { endsWith: month.suffix }, status: "paid", routeId: null },
      _sum: { amount: true },
    }),
  ])

  const direct = new Map(byName.map((r) => [r.collectedBy.trim().toLowerCase(), r._sum.amount ?? 0]))

  const employees: EmployeeRecord[] = staff.map((e) => ({
    id: e.id,
    name: e.name,
    role: e.role,
    branch: e.branch,
    phone: e.phone,
    email: e.email,
    target: e.target,
    joinedDate: joinedFromDb(e.joinedDate),
    status: e.status,
    routes: e.routeExecutives.map((x) => x.route),
    inchargeOf: e.routesAsIncharge,
    applicants: e._count.applicants,
    directCollected: direct.get(e.name.trim().toLowerCase()) ?? 0,
  }))

  const routeCollected: Record<number, number> = {}
  for (const r of byRoute) if (r.routeId !== null) routeCollected[r.routeId] = r._sum.amount ?? 0

  return { month: month.label, employees, routeCollected }
}

/** Branches the caller may file staff under. */
export async function employeeBranches(user: Principal): Promise<string[]> {
  if (user.role !== "SUPER_ADMIN") return [...user.branches].sort()
  const [staff, groups, routes] = await Promise.all([
    prisma.employee.findMany({ select: { branch: true }, distinct: ["branch"] }),
    prisma.chitGroup.findMany({ select: { branchName: true }, distinct: ["branchName"] }),
    prisma.route.findMany({ select: { branch: true }, distinct: ["branch"] }),
  ])
  return [
    ...new Set([
      ...staff.map((s) => s.branch),
      ...groups.map((g) => g.branchName),
      ...routes.map((r) => r.branch),
    ]),
  ]
    .filter(Boolean)
    .sort()
}
