import { NextResponse } from "next/server"

import { parseMemberDetails } from "@/lib/birthday-types"
import { authorizeApi } from "@/lib/auth-server"
import { dobDay, dobToDb, todayIst } from "@/lib/birthdays-server"
import { prisma } from "@/lib/prisma"
import { canAccessBranch } from "@/lib/rbac"

type Context = { params: Promise<{ applicantId: string }> }

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

/**
 * PATCH /api/birthdays/members/:applicantId
 * { dateOfBirth: "yyyy-mm-dd" | "", referName: string }
 *
 * Saves a member's date of birth and refer (introducer) name. Blank clears.
 */
export async function PATCH(request: Request, { params }: Context) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const id = Number((await params).applicantId)
  const applicant = Number.isInteger(id)
    ? await prisma.applicant.findUnique({
        where: { id },
        select: { id: true, branch: true },
      })
    : null
  // Another branch's member answers as missing, so ids cannot be probed.
  if (!applicant || !canAccessBranch(auth.user, applicant.branch)) {
    return NextResponse.json(
      { errors: { form: "Member not found" } },
      { status: 404 }
    )
  }

  const parsed = parseMemberDetails(
    await request.json().catch(() => null),
    todayIst()
  )
  if (!parsed.ok)
    return NextResponse.json({ errors: parsed.errors }, { status: 400 })

  const saved = await prisma.applicant.update({
    where: { id: applicant.id },
    data: {
      dateOfBirth: parsed.data.dateOfBirth
        ? dobToDb(parsed.data.dateOfBirth)
        : null,
      introducerName: parsed.data.referName || null,
    },
    select: { dateOfBirth: true, introducerName: true },
  })

  return NextResponse.json({
    dateOfBirth: saved.dateOfBirth ? dobDay(saved.dateOfBirth) : "",
    referName: saved.introducerName ?? "",
  })
}
