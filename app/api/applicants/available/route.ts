import { NextResponse } from "next/server"
import type { Prisma } from "@/lib/generated/prisma"

import { prisma } from "@/lib/prisma"
import { authorizeApi } from "@/lib/auth-server"
import { branchScope } from "@/lib/rbac"

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

/**
 * Applicants who can take a seat, for the assign dialog.
 *
 * Filtered to one branch (`?branch=`) because a seat belongs to its group's
 * branch. Only pending and approved applicants are offered, and never anyone
 * already holding a seat in any group: the list is for people still waiting.
 *
 * With `?excludeGroupId=` (the group being filled), only applicants who
 * enrolled for that group's chit value are offered — a ₹1L group is filled
 * from ₹1L applicants, not ₹5L ones.
 *
 * The seat check backs up the status one: a seat is the real test, in case a
 * status was never moved on when someone was seated.
 */
export async function GET(request: Request) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const q = url.searchParams.get("q")?.trim()
  const branch = url.searchParams.get("branch")?.trim()
  const excludeGroupId = Number(url.searchParams.get("excludeGroupId"))

  const group =
    Number.isInteger(excludeGroupId) && excludeGroupId > 0
      ? await prisma.chitGroup.findUnique({
          where: { id: excludeGroupId },
          select: { amount: true },
        })
      : null

  const where: Prisma.ApplicantWhereInput = {
    ...branchScope(auth.user, "branch"),
    ...(branch ? { branch } : {}),
    // Only people still waiting for a seat: allocated and rejected are out.
    status: { in: ["pending", "approved"] },
    tickets: { none: {} },
    ...(group ? { chitValue: group.amount } : {}),
    ...(q
      ? {
          OR: [
            { firstName: { contains: q, mode: "insensitive" } },
            { lastName: { contains: q, mode: "insensitive" } },
            { applicantCode: { contains: q, mode: "insensitive" } },
            { mobile: { contains: q } },
          ],
        }
      : {}),
  }

  const applicants = await prisma.applicant.findMany({
    where,
    select: {
      id: true,
      applicantCode: true,
      firstName: true,
      lastName: true,
      mobile: true,
      area: true,
      chitValue: true,
      status: true,
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  })

  return NextResponse.json(
    applicants.map((a) => ({
      id: a.id,
      code: a.applicantCode,
      name: `${a.firstName} ${a.lastName}`.trim(),
      mobile: a.mobile,
      area: a.area,
      chitValue: a.chitValue,
      status: a.status,
    }))
  )
}
