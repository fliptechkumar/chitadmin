import { NextResponse } from "next/server"

import { joinedToDb, parseEmployeeInput } from "@/lib/employee-schema"
import { loadEmployees } from "@/lib/employees-server"
import { prisma } from "@/lib/prisma"
import { authorizeApi } from "@/lib/auth-server"
import { branchScope, canAccessBranch } from "@/lib/rbac"

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

/**
 * GET /api/employees — active staff for pickers (route executives, applicant
 * assignment), branch-scoped.
 * GET /api/employees?all=1 — every staff record with routes and this month's
 * collections, for the Employees page.
 */
export async function GET(request: Request) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  if (new URL(request.url).searchParams.get("all") === "1") {
    return NextResponse.json(await loadEmployees(auth.user))
  }

  const employees = await prisma.employee.findMany({
    where: { ...branchScope(auth.user, "branch"), status: "active" },
    select: { id: true, name: true, branch: true, role: true },
    orderBy: { name: "asc" },
  })

  return NextResponse.json(employees)
}

/** POST /api/employees — add a staff member. */
export async function POST(request: Request) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const parsed = parseEmployeeInput(await request.json().catch(() => null))
  if (!parsed.ok) return NextResponse.json({ errors: parsed.errors }, { status: 400 })
  const input = parsed.data

  if (!canAccessBranch(auth.user, input.branch)) {
    return NextResponse.json(
      { errors: { branch: "You cannot add staff to that branch" } },
      { status: 403 }
    )
  }

  const created = await prisma.employee.create({
    data: { ...input, joinedDate: joinedToDb(input.joinedDate) },
    select: { id: true },
  })
  return NextResponse.json(created, { status: 201 })
}
