import "server-only"

import { prisma } from "./prisma"

/**
 * Seats carried over from the old register as prized: flagged with the due
 * they won (prizedDue) but named by no auction row and not marked from a hall
 * here. They belong to the round of their group with that due number, which
 * is how the rounds list and a round's winner list find them.
 */

export const roundKey = (groupId: number, installmentNo: number) =>
  `${groupId}#${installmentNo}`

const SEAT = {
  id: true,
  groupId: true,
  ticketNo: true,
  prizedDue: true,
  applicant: {
    select: {
      applicantCode: true,
      firstName: true,
      lastName: true,
      mobile: true,
    },
  },
} as const

/** Carried-over prized seats for the given groups, keyed by group and due. */
export async function carriedWinners(groupIds: number[]) {
  if (groupIds.length === 0) return new Map<string, CarriedSeat[]>()
  const seats = await prisma.chitTicket.findMany({
    where: {
      groupId: { in: groupIds },
      isPrized: true,
      isCompany: false,
      prizedDue: { not: null },
      prizedAuctionId: null,
      auctionsWon: { none: {} },
    },
    select: SEAT,
    orderBy: { ticketNo: "asc" },
  })
  const map = new Map<string, CarriedSeat[]>()
  for (const s of seats) {
    const key = roundKey(s.groupId, s.prizedDue as number)
    map.set(key, [...(map.get(key) ?? []), s])
  }
  return map
}

export type CarriedSeat = {
  id: number
  groupId: number
  ticketNo: number
  prizedDue: number | null
  applicant: {
    applicantCode: string
    firstName: string
    lastName: string
    mobile: string
  } | null
}

/**
 * The chit interval's payout for a group's due: the plan code and length pick
 * the interval, as everywhere else. Loaded once and looked up per row.
 */
export async function intervalPayouts() {
  const intervals = await prisma.chitInterval.findMany({
    select: {
      scheme: true,
      months: true,
      rows: { select: { monthNo: true, payout: true } },
    },
  })
  const byPlan = new Map(
    intervals.map((i) => [
      `${i.scheme}#${i.months}`,
      new Map(i.rows.map((r) => [r.monthNo, r.payout ?? 0])),
    ])
  )
  return (
    group: { percentage: string; totalTickets: number },
    due: number
  ): number | null => {
    const payout =
      byPlan.get(`${group.percentage}#${group.totalTickets}`)?.get(due) ?? 0
    return payout > 0 ? payout : null
  }
}
