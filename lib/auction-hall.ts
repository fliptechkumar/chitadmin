import "server-only"

import { prisma } from "./prisma"
import { participantsFor } from "./auction-participants"
import { carriedWinners, roundKey } from "./round-winners"
import type { AuctionDetail, HallSeat } from "./auction-types"

export type { AuctionDetail, HallSeat }

/**
 * One round, read end to end: its figures, the members of the group put down
 * for that month's auction, and the field they were drawn from.
 *
 * The hall is attendance and nothing else. What the round settled at — the pot,
 * the discount, the dividend — is held on the Auction row, so assigning a
 * member to a month never moves money.
 */

/** The undiscounted monthly subscription: the chit value split over its seats. */
export function subscriptionFor(
  groupValue: number,
  totalTickets: number
): number {
  if (totalTickets <= 0) return 0
  return Math.round(groupValue / totalTickets)
}

/** yyyy-mm-dd in server-local time, matching how ?date= is interpreted. */
export function localDay(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(
    value.getDate()
  ).padStart(2, "0")}`
}

const SEAT_SELECT = {
  id: true,
  ticketNo: true,
  isPrized: true,
  prizedDue: true,
  prizedAmount: true,
  prizedAuctionId: true,
  applicant: {
    select: {
      applicantCode: true,
      firstName: true,
      lastName: true,
      mobile: true,
    },
  },
} as const

type SeatRow = {
  id: number
  ticketNo: number
  isPrized: boolean
  prizedDue: number | null
  prizedAmount: number | null
  prizedAuctionId: number | null
  applicant: {
    applicantCode: string
    firstName: string
    lastName: string
    mobile: string
  } | null
}

function seatFields(ticket: SeatRow) {
  return {
    ticketId: ticket.id,
    ticketNo: ticket.ticketNo,
    code: ticket.applicant?.applicantCode ?? "",
    name: `${ticket.applicant?.firstName ?? ""} ${ticket.applicant?.lastName ?? ""}`.trim(),
    mobile: ticket.applicant?.mobile ?? "",
  }
}

/**
 * The whole round for the detail page. Returns null when there is no such
 * auction; the caller checks the branch against `branch` before showing it.
 */
export async function auctionDetailFor(
  id: number
): Promise<AuctionDetail | null> {
  const auction = await prisma.auction.findUnique({
    where: { id },
    select: {
      id: true,
      installmentNo: true,
      auctionDate: true,
      auctionTime: true,
      prizeAmount: true,
      discount: true,
      dividend: true,
      status: true,
      winnerTicketId: true,
      group: {
        select: {
          id: true,
          group: true,
          branchName: true,
          amount: true,
          totalTickets: true,
          percentage: true,
        },
      },
      winnerTicket: { select: SEAT_SELECT },
      prizedSeats: { select: SEAT_SELECT, orderBy: { ticketNo: "asc" } },
      hall: {
        select: { id: true, addedAt: true, ticket: { select: SEAT_SELECT } },
        orderBy: { addedAt: "asc" },
      },
    },
  })
  if (!auction) return null

  const [{ eligible, won }, interval, carried] = await Promise.all([
    participantsFor(auction.group.id),
    prisma.chitInterval.findUnique({
      where: {
        scheme_months: {
          scheme: auction.group.percentage,
          months: auction.group.totalTickets,
        },
      },
      select: {
        rows: {
          where: { monthNo: auction.installmentNo },
          select: { payout: true },
        },
      },
    }),
    carriedWinners([auction.group.id]),
  ])
  const scheduledPrize = interval?.rows[0]?.payout || null

  const prizedHere = (t: SeatRow) => t.prizedAuctionId === auction.id
  const isWinner = (t: SeatRow) =>
    t.id === auction.winnerTicketId || prizedHere(t)
  const seat = (t: SeatRow, entryId: number, addedAt: Date): HallSeat => ({
    entryId,
    ...seatFields(t),
    addedAt: addedAt.toISOString(),
    isWinner: isWinner(t),
    prizedHere: prizedHere(t),
    prizeAmount: prizedHere(t)
      ? t.prizedAmount
      : t.id === auction.winnerTicketId
        ? auction.prizeAmount || null
        : null,
  })

  const hall = auction.hall.map((entry) =>
    seat(entry.ticket, entry.id, entry.addedAt)
  )

  // The winner list: the auction's own winner, then anyone marked prized from
  // this hall. A seat taken off the hall after being prized still shows here.
  const winners: HallSeat[] = []
  if (auction.winnerTicket) {
    winners.push(
      hall.find((h) => h.ticketId === auction.winnerTicket!.id) ??
        seat(auction.winnerTicket, 0, auction.auctionDate)
    )
  }
  for (const t of auction.prizedSeats) {
    if (winners.some((w) => w.ticketId === t.id)) continue
    winners.push(
      hall.find((h) => h.ticketId === t.id) ?? seat(t, 0, auction.auctionDate)
    )
  }
  // Members carried over as prized with this due, from the old register. Their
  // figure is the chit interval's payout for the due.
  for (const t of carried.get(
    roundKey(auction.group.id, auction.installmentNo)
  ) ?? []) {
    if (winners.some((w) => w.ticketId === t.id)) continue
    const inHall = hall.find((h) => h.ticketId === t.id)
    winners.push({
      entryId: inHall?.entryId ?? 0,
      ticketId: t.id,
      ticketNo: t.ticketNo,
      code: t.applicant?.applicantCode ?? "",
      name: `${t.applicant?.firstName ?? ""} ${t.applicant?.lastName ?? ""}`.trim(),
      mobile: t.applicant?.mobile ?? "",
      addedAt: inHall?.addedAt ?? auction.auctionDate.toISOString(),
      isWinner: true,
      prizedHere: false,
      prizeAmount: scheduledPrize,
    })
  }

  return {
    id: auction.id,
    branch: auction.group.branchName,
    groupId: auction.group.id,
    group: auction.group.group,
    groupValue: auction.group.amount,
    totalTickets: auction.group.totalTickets,
    subscription: subscriptionFor(
      auction.group.amount,
      auction.group.totalTickets
    ),
    installmentNo: auction.installmentNo,
    auctionDay: localDay(auction.auctionDate),
    auctionTime: auction.auctionTime,
    status: auction.status,
    prizeAmount: auction.prizeAmount,
    discount: auction.discount,
    dividend: auction.dividend,
    winners,
    scheduledPrize,
    hall,
    eligible,
    won,
  }
}

export type AuctionProblem = { message: string; status: number }

/** A round's hall is only worked on while the round is still to be held. */
function guardOpen(status: string): AuctionProblem | null {
  if (status === "completed") {
    return {
      message: "This round has been held — its hall is now a record.",
      status: 409,
    }
  }
  if (status === "cancelled") {
    return { message: "This round was cancelled.", status: 409 }
  }
  return null
}

/** Puts a member of the group down for this month's auction. */
export async function seatInHall(
  auctionId: number,
  ticketId: number
): Promise<AuctionProblem | null> {
  const auction = await prisma.auction.findUnique({
    where: { id: auctionId },
    select: { id: true, groupId: true, status: true },
  })
  if (!auction) return { message: "Auction not found", status: 404 }

  const open = guardOpen(auction.status)
  if (open) return open

  const ticket = await prisma.chitTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      groupId: true,
      isCompany: true,
      applicantId: true,
      isPrized: true,
    },
  })

  // Eligibility is the same rule the bidding field is drawn by: a seated,
  // non-company member of this group who has not already taken the pot.
  if (!ticket || ticket.groupId !== auction.groupId) {
    return { message: "That seat is not in this group.", status: 400 }
  }
  if (ticket.isCompany || ticket.applicantId === null) {
    return { message: "That seat has no member to assign.", status: 400 }
  }
  if (ticket.isPrized) {
    return { message: "That member has already taken the pot.", status: 409 }
  }

  const existing = await prisma.auctionHallEntry.findUnique({
    where: { auctionId_ticketId: { auctionId, ticketId } },
    select: { id: true },
  })
  if (existing)
    return { message: "That member is already in the hall.", status: 409 }

  await prisma.auctionHallEntry.create({ data: { auctionId, ticketId } })
  return null
}

/** Takes a member back off this month's auction. */
export async function leaveHall(
  auctionId: number,
  entryId: number
): Promise<AuctionProblem | null> {
  const entry = await prisma.auctionHallEntry.findUnique({
    where: { id: entryId },
    select: {
      auctionId: true,
      auction: { select: { status: true } },
      ticket: { select: { prizedAuctionId: true } },
    },
  })
  if (!entry || entry.auctionId !== auctionId) {
    return { message: "That member is not in this hall.", status: 404 }
  }

  const open = guardOpen(entry.auction.status)
  if (open) return open
  if (entry.ticket.prizedAuctionId === auctionId) {
    return {
      message: "Undo their prized mark before taking them off the hall.",
      status: 409,
    }
  }

  await prisma.auctionHallEntry.delete({ where: { id: entryId } })
  return null
}

/**
 * Marks a hall member as having taken the pot this round, or updates the
 * amount if they already were. The seat is flagged prized — which is what the
 * dues register, route app and reports all read — dated to this round, and
 * linked to it so the mark can be taken back from here. More than one seat
 * can be prized in a round.
 */
export async function markPrized(
  auctionId: number,
  entryId: number,
  prizeAmount: number | null
): Promise<AuctionProblem | null> {
  const entry = await prisma.auctionHallEntry.findUnique({
    where: { id: entryId },
    select: {
      auctionId: true,
      auction: {
        select: { status: true, installmentNo: true, auctionDate: true },
      },
      ticket: { select: { id: true, isPrized: true, prizedAuctionId: true } },
    },
  })
  if (!entry || entry.auctionId !== auctionId) {
    return { message: "That member is not in this hall.", status: 404 }
  }
  if (entry.auction.status === "cancelled") {
    return { message: "This round was cancelled.", status: 409 }
  }
  if (entry.ticket.isPrized && entry.ticket.prizedAuctionId !== auctionId) {
    return {
      message: "That member has already taken the pot in another round.",
      status: 409,
    }
  }

  // The round counts as held once someone takes the pot, which closes the
  // hall to further changes; more winners can still be marked from it.
  await prisma.$transaction([
    prisma.chitTicket.update({
      where: { id: entry.ticket.id },
      data: {
        isPrized: true,
        prizedDue: entry.auction.installmentNo,
        prizedOn: entry.auction.auctionDate,
        prizedAmount: prizeAmount,
        prizedAuctionId: auctionId,
      },
    }),
    prisma.auction.update({
      where: { id: auctionId },
      data: { status: "completed" },
    }),
  ])
  return null
}

/**
 * Takes back a prized mark made from this round's hall. Only marks made here
 * can be undone here: a seat prized by the old register or by another round
 * is left alone.
 */
export async function unmarkPrized(
  auctionId: number,
  entryId: number
): Promise<AuctionProblem | null> {
  const entry = await prisma.auctionHallEntry.findUnique({
    where: { id: entryId },
    select: {
      auctionId: true,
      auction: { select: { winnerTicketId: true } },
      ticket: { select: { id: true, prizedAuctionId: true } },
    },
  })
  if (!entry || entry.auctionId !== auctionId) {
    return { message: "That member is not in this hall.", status: 404 }
  }
  if (entry.ticket.prizedAuctionId !== auctionId) {
    return {
      message: "That member was not marked prized in this round.",
      status: 409,
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.chitTicket.update({
      where: { id: entry.ticket.id },
      data: {
        isPrized: false,
        prizedDue: null,
        prizedOn: null,
        prizedAmount: null,
        prizedAuctionId: null,
      },
    })
    // With nobody left holding the pot, the round reopens for bidding.
    const others = await tx.chitTicket.count({
      where: { prizedAuctionId: auctionId },
    })
    if (others === 0 && entry.auction.winnerTicketId === null) {
      await tx.auction.update({
        where: { id: auctionId },
        data: { status: "scheduled" },
      })
    }
  })
  return null
}
