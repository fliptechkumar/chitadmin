import { NextResponse } from "next/server"
import type { Prisma } from "@/lib/generated/prisma"

import { prisma } from "@/lib/prisma"
import { authorizeApi } from "@/lib/auth-server"
import { branchScope } from "@/lib/rbac"
import { carriedWinners, intervalPayouts, roundKey } from "@/lib/round-winners"

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

/** yyyy-mm-dd in server-local time, matching how ?date= is interpreted. */
function localDay(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(
    value.getDate()
  ).padStart(2, "0")}`
}

/**
 * GET /api/auctions
 *
 * The auction register. Filters: ?date (a single day), ?month (yyyy-mm),
 * ?branch, ?groupId, ?status. With no date filter it returns everything the
 * caller may see, newest first.
 */
export async function GET(request: Request) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const date = url.searchParams.get("date")
  const month = url.searchParams.get("month")
  const branch = url.searchParams.get("branch")?.trim()
  const groupId = Number(url.searchParams.get("groupId"))
  const status = url.searchParams.get("status")?.trim()

  // A single date means that whole local day, not an instant.
  let dateFilter: Prisma.DateTimeFilter | undefined
  if (date) {
    const start = new Date(`${date}T00:00:00`)
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start)
      end.setDate(end.getDate() + 1)
      dateFilter = { gte: start, lt: end }
    }
  } else if (month && /^\d{4}-\d{2}$/.test(month)) {
    // The whole local month, on the same basis as ?date.
    const start = new Date(`${month}-01T00:00:00`)
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start)
      end.setMonth(end.getMonth() + 1)
      dateFilter = { gte: start, lt: end }
    }
  }

  const where: Prisma.AuctionWhereInput = {
    ...(dateFilter ? { auctionDate: dateFilter } : {}),
    ...(Number.isInteger(groupId) && groupId > 0 ? { groupId } : {}),
    group: {
      // AND, not a spread: spreading would let ?branch= overwrite the caller's
      // scope on the same key, handing a Chit Admin any branch they name.
      AND: [
        branchScope(auth.user, "branchName"),
        ...(branch ? [{ branchName: branch }] : []),
      ],
    },
  }

  const auctions = await prisma.auction.findMany({
    where,
    select: {
      id: true,
      installmentNo: true,
      auctionDate: true,
      auctionTime: true,
      prizeAmount: true,
      discount: true,
      dividend: true,
      status: true,
      group: {
        select: {
          id: true,
          group: true,
          branchName: true,
          amount: true,
          startDate: true,
          totalTickets: true,
          percentage: true,
          // Counts how many seats have already taken the pot, which is what
          // makes a round's position in the chit legible at a glance.
          _count: { select: { tickets: { where: { isPrized: true } } } },
        },
      },
      winnerTicket: {
        select: {
          id: true,
          ticketNo: true,
          applicant: {
            select: {
              applicantCode: true,
              firstName: true,
              lastName: true,
              mobile: true,
            },
          },
        },
      },
      // Seats marked prized from this round's hall; a round may prize several.
      prizedSeats: {
        select: {
          id: true,
          ticketNo: true,
          prizedAmount: true,
          applicant: {
            select: {
              applicantCode: true,
              firstName: true,
              lastName: true,
              mobile: true,
            },
          },
        },
        orderBy: { ticketNo: "asc" },
      },
    },
    orderBy: [{ auctionDate: "desc" }, { auctionTime: "asc" }],
  })

  // Members carried over as prized from the old register belong to the round
  // of their group with the due they won; no auction row names them.
  const groupIds = [...new Set(auctions.map((a) => a.group.id))]
  const [carried, payoutFor, prizedSeats] = await Promise.all([
    carriedWinners(groupIds),
    intervalPayouts(),
    // Every prized seat with the due it was won in, so each round can say how
    // many seats had taken the pot by then — not just the group's total today.
    prisma.chitTicket.findMany({
      where: { groupId: { in: groupIds }, isPrized: true, isCompany: false },
      select: {
        groupId: true,
        prizedDue: true,
        auctionsWon: { select: { installmentNo: true }, take: 1 },
      },
    }),
  ])

  const duesByGroup = new Map<number, number[]>()
  for (const t of prizedSeats) {
    const due = t.auctionsWon[0]?.installmentNo ?? t.prizedDue
    if (due === null || due === undefined) continue
    duesByGroup.set(t.groupId, [...(duesByGroup.get(t.groupId) ?? []), due])
  }

  const rows = auctions.map((a) => {
    const carriedHere = carried.get(roundKey(a.group.id, a.installmentNo)) ?? []
    const winners = [
      ...(a.winnerTicket ? [a.winnerTicket] : []),
      ...a.prizedSeats.filter((t) => t.id !== a.winnerTicket?.id),
      ...carriedHere,
    ]
    const first = winners.find((w) => w.applicant)
    // Rounds settled outside the Auction row have no figures on it: use what
    // hall winners were entered as taking, else the chit interval's payout
    // for each carried-over winner.
    // Every winner takes the full payout — two winners in a due each get it,
    // it is never shared — so the list shows the amount a winner takes.
    const scheduled = payoutFor(a.group, a.installmentNo) ?? 0
    const amounts = [
      ...(a.winnerTicket ? [a.prizeAmount] : []),
      ...a.prizedSeats
        .filter((t) => t.id !== a.winnerTicket?.id)
        .map((t) => t.prizedAmount ?? scheduled),
      ...carriedHere.map(() => scheduled),
    ]
    const otherPrize = amounts.reduce((s, n) => s + n, 0)
    const sameForAll =
      amounts.length > 0 && amounts.every((n) => n === amounts[0])
    // A round someone has taken the pot in counts as held, even when the
    // register that recorded it never closed the round off.
    const derivedStatus =
      a.status === "scheduled" && winners.length > 0
        ? ("completed" as const)
        : a.status
    return {
      id: a.id,
      branch: a.group.branchName,
      groupId: a.group.id,
      group: a.group.group,
      groupStartDate: a.group.startDate,
      groupValue: a.group.amount,
      plan: a.group.percentage,
      totalTickets: a.group.totalTickets,
      installmentNo: a.installmentNo,
      auctionDate: a.auctionDate.toISOString(),
      /**
       * The calendar day the auction falls on, server-local — the same basis
       * ?date= filters by. Sent explicitly because the ISO instant above lands
       * on the previous UTC day for any timezone ahead of UTC, and reading the
       * day off it silently drifts by one.
       */
      auctionDay: localDay(a.auctionDate),
      auctionTime: a.auctionTime,
      /** Seats prized up to and including this due. */
      prizedCount: (duesByGroup.get(a.group.id) ?? []).filter(
        (d) => d <= a.installmentNo
      ).length,
      /** Seats prized in the group today, whatever the due. */
      prizedTotal: a.group._count.tickets,
      prizeAmount: a.prizeAmount || otherPrize,
      discount: a.discount,
      dividend: a.dividend,
      status: derivedStatus,
      winner: first?.applicant
        ? {
            ticketNo: first.ticketNo,
            code: first.applicant.applicantCode,
            name: `${first.applicant.firstName} ${first.applicant.lastName}`.trim(),
            mobile: first.applicant.mobile,
          }
        : null,
      moreWinners: Math.max(0, winners.length - 1),
      /** Everyone who took the pot this round, by seat. */
      winners: winners
        .map((w) => ({
          ticketNo: w.ticketNo,
          code: w.applicant?.applicantCode ?? "",
          name: w.applicant
            ? `${w.applicant.firstName} ${w.applicant.lastName}`.trim()
            : "Vacant seat",
        }))
        .sort((x, y) => x.ticketNo - y.ticketNo),
      /** What each winner takes, when they all take the same; null if they differ. */
      prizeEach: sameForAll && amounts[0] > 0 ? amounts[0] : null,
    }
  })

  return NextResponse.json(
    status ? rows.filter((r) => r.status === status) : rows
  )
}
