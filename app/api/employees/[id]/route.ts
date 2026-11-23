import { NextResponse } from "next/server"

import { joinedToDb, parseEmployeeInput } from "@/lib/employee-schema"
import { prisma } from "@/lib/prisma"
import { authorizeApi } from "@/lib/auth-server"
import { canAccessBranch } from "@/lib/rbac"

type Context = { params: Promise<{ id: string }> }

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

const notFound = () =>
  NextResponse.json({ errors: { id: "Employee not found" } }, { status: 404 })

/** The record, if it exists and sits in one of the caller's branches. */
async function findOwn(id: number, user: Parameters<typeof canAccessBranch>[0]) {
  if (!Number.isInteger(id) || id < 1) return null
  const employee = await prisma.employee.findUnique({
    where: { id },
    select: {
      id: true,
      branch: true,
      _count: { select: { routeExecutives: true, routesAsIncharge: true, applicants: true } },
    },
  })
  // Another branch's record answers as missing, so ids cannot be probed.
  return employee && canAccessBranch(user, employee.branch) ? employee : null
}

/** PUT /api/employees/:id — edit a staff record. */
export async function PUT(request: Request, { params }: Context) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const existing = await findOwn(Number((await params).id), auth.user)
  if (!existing) return notFound()

  const parsed = parseEmployeeInput(await request.json().catch(() => null))
  if (!parsed.ok) return NextResponse.json({ errors: parsed.errors }, { status: 400 })
  const input = parsed.data

  if (!canAccessBranch(auth.user, input.branch)) {
    return NextResponse.json(
      { errors: { branch: "You cannot move staff to that branch" } },
      { status: 403 }
    )
  }

  await prisma.employee.update({
    where: { id: existing.id },
    data: { ...input, joinedDate: joinedToDb(input.joinedDate) },
  })
  return NextResponse.json({ id: existing.id })
}

/**
 * DELETE /api/employees/:id — remove a staff record. Someone still on a route
 * or assigned applicants is marked inactive instead, so those records keep
 * their history; take them off first to remove them for good.
 */
export async function DELETE(_request: Request, { params }: Context) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const existing = await findOwn(Number((await params).id), auth.user)
  if (!existing) return notFound()

  const { routeExecutives, routesAsIncharge, applicants } = existing._count
  if (routeExecutives + routesAsIncharge + applicants > 0) {
    await prisma.employee.update({ where: { id: existing.id }, data: { status: "inactive" } })
    return NextResponse.json({ removed: false, deactivated: true })
  }

  await prisma.employee.delete({ where: { id: existing.id } })
  return NextResponse.json({ removed: true, deactivated: false })
}
