import { NextResponse } from "next/server"

import { authorizeApi } from "@/lib/auth-server"
import { prisma } from "@/lib/prisma"

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

export type IntervalAmountOption = {
  amount: number
  /** Plans configured at this chit value, e.g. ["5L-25"]. */
  schemes: string[]
}

/**
 * GET /api/chit-intervals/amounts
 *
 * The chit values that have an active chit interval, for the group form's
 * Amount picker. Open to Chit Admins as well: they create groups but cannot
 * edit the schedules themselves.
 */
export async function GET() {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const intervals = await prisma.chitInterval.findMany({
    where: { status: "active" },
    select: { chitValue: true, scheme: true },
    orderBy: { chitValue: "asc" },
  })

  const byAmount = new Map<number, Set<string>>()
  for (const i of intervals) {
    const schemes = byAmount.get(i.chitValue) ?? new Set<string>()
    schemes.add(i.scheme)
    byAmount.set(i.chitValue, schemes)
  }

  const options: IntervalAmountOption[] = [...byAmount.entries()].map(([amount, schemes]) => ({
    amount,
    schemes: [...schemes].sort(),
  }))

  return NextResponse.json(options)
}
