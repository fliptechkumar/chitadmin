import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { authorizeApi } from "@/lib/auth-server"
import { branchScope } from "@/lib/rbac"
import { APPLICANT_EDIT_SELECT, applicantToDraft } from "@/lib/applicant-mapper"

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

/**
 * GET /api/applicants/lookup?mobile=98765
 *
 * Existing customers whose mobile number contains the digits typed, for the
 * Add applicant form to suggest. A customer joining a second chit gets a new
 * applicant record per chit, so records are grouped back into one person
 * (same mobile and name) and the latest one supplies the details to copy.
 *
 * Scoped to the caller's branches like every applicant read.
 */
export async function GET(request: Request) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const digits = (new URL(request.url).searchParams.get("mobile") ?? "").replace(/\D/g, "")
  // Fewer digits match half the register; wait for something distinctive.
  if (digits.length < 4) return NextResponse.json([])

  const rows = await prisma.applicant.findMany({
    where: { ...branchScope(auth.user, "branch"), mobile: { contains: digits } },
    select: {
      ...APPLICANT_EDIT_SELECT,
      id: true,
      applicantCode: true,
      status: true,
      createdAt: true,
    },
    // Exact matches first would need raw SQL; newest first is close enough
    // once the number is mostly typed.
    orderBy: { createdAt: "desc" },
    take: 40,
  })

  type Person = {
    key: string
    name: string
    mobile: string
    branch: string
    area: string
    codes: string[]
    chitValues: number[]
    draft: ReturnType<typeof applicantToDraft>
  }

  const people = new Map<string, Person>()
  for (const r of rows) {
    const name = `${r.firstName} ${r.lastName}`.trim()
    const key = `${r.mobile}|${name.toLowerCase()}`
    const existing = people.get(key)
    if (existing) {
      existing.codes.push(r.applicantCode)
      if (r.chitValue) existing.chitValues.push(r.chitValue)
      continue
    }
    // Rows are newest first, so the first one seen holds the latest details.
    people.set(key, {
      key,
      name,
      mobile: r.mobile,
      branch: r.branch,
      area: r.area ?? "",
      codes: [r.applicantCode],
      chitValues: r.chitValue ? [r.chitValue] : [],
      draft: applicantToDraft(r),
    })
  }

  const exact = (p: Person) => (p.mobile === digits ? 0 : 1)
  return NextResponse.json(
    [...people.values()].sort((a, b) => exact(a) - exact(b)).slice(0, 8)
  )
}
