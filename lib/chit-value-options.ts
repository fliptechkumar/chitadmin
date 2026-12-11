import "server-only"

import { prisma } from "@/lib/prisma"
import { branchScope, type Principal } from "@/lib/rbac"

/** A chit value the groups run at, offered in the applicant form's dropdown. */
export type ChitValueOption = { amount: number; groups: number }

/**
 * Chit values the caller's branches run groups at, smallest first, so an
 * applicant is usually enrolled for an amount a group can actually seat.
 */
export async function chitValueOptions(user: Principal): Promise<ChitValueOption[]> {
  const rows = await prisma.chitGroup.groupBy({
    by: ["amount"],
    where: branchScope(user, "branchName"),
    _count: { _all: true },
    orderBy: { amount: "asc" },
  })
  return rows.map((r) => ({ amount: r.amount, groups: r._count._all }))
}
