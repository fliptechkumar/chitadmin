import "server-only"

import { prisma } from "@/lib/prisma"
import {
  blankRows,
  type ChitIntervalConfig,
  type IntervalInput,
  type SavedInterval,
  type SchemeOption,
} from "@/lib/chit-interval"

/** Every plan the groups register uses, with what has been configured. */
export async function listSchemes(): Promise<SchemeOption[]> {
  const [groups, intervals] = await Promise.all([
    prisma.chitGroup.groupBy({
      by: ["percentage", "amount", "totalTickets"],
      _count: { _all: true },
    }),
    prisma.chitInterval.findMany({ select: { scheme: true, months: true, chitValue: true } }),
  ])

  const byScheme = new Map<string, SchemeOption & { tally: Map<number, number> }>()
  for (const g of groups) {
    const entry =
      byScheme.get(g.percentage) ??
      { scheme: g.percentage, chitValue: g.amount, months: g.totalTickets, groups: 0, configured: [], tally: new Map() }
    entry.groups += g._count._all
    entry.tally.set(g.totalTickets, (entry.tally.get(g.totalTickets) ?? 0) + g._count._all)
    byScheme.set(g.percentage, entry)
  }

  // A scheme can be set up before any group runs on it; list those too.
  for (const i of intervals) {
    if (byScheme.has(i.scheme)) continue
    byScheme.set(i.scheme, {
      scheme: i.scheme,
      chitValue: i.chitValue,
      months: i.months,
      groups: 0,
      configured: [],
      tally: new Map([[i.months, 0]]),
    })
  }

  return [...byScheme.values()]
    .map(({ tally, ...s }) => ({
      ...s,
      months: [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0],
      configured: intervals.filter((i) => i.scheme === s.scheme).map((i) => i.months),
    }))
    .sort((a, b) => a.chitValue - b.chitValue || a.months - b.months)
}

/** Every saved schedule, for the list on the Chit interval page. */
export async function listIntervals(): Promise<SavedInterval[]> {
  const rows = await prisma.chitInterval.findMany({
    select: {
      id: true,
      scheme: true,
      chitValue: true,
      months: true,
      status: true,
      updatedAt: true,
      updatedBy: { select: { name: true } },
    },
    orderBy: [{ chitValue: "asc" }, { scheme: "asc" }, { months: "asc" }],
  })
  return rows.map((r) => ({
    id: r.id,
    scheme: r.scheme,
    chitValue: r.chitValue,
    months: r.months,
    status: r.status,
    updatedAt: r.updatedAt.toISOString(),
    updatedBy: r.updatedBy?.name ?? null,
  }))
}

/**
 * The saved schedule for a scheme and duration, or a fresh draft when none
 * has been saved yet. The draft takes its chit amount from the scheme's
 * groups or, for a scheme no group uses yet, from `chitValue`.
 */
export async function getInterval(
  scheme: string,
  months?: number,
  chitValue?: number
): Promise<ChitIntervalConfig | null> {
  const groups = await prisma.chitGroup.findMany({
    where: { percentage: scheme },
    select: { amount: true, totalTickets: true },
  })
  const saved = months
    ? await prisma.chitInterval.findUnique({
        where: { scheme_months: { scheme, months } },
        include: { rows: { orderBy: { monthNo: "asc" } }, updatedBy: { select: { name: true } } },
      })
    : null

  if (saved) {
    return {
      id: saved.id,
      scheme: saved.scheme,
      chitValue: saved.chitValue,
      months: saved.months,
      status: saved.status,
      notes: saved.notes ?? "",
      rows: saved.rows.map((r) => ({ monthNo: r.monthNo, installment: r.installment, payout: r.payout })),
      updatedAt: saved.updatedAt.toISOString(),
      updatedBy: saved.updatedBy?.name ?? null,
    }
  }

  if (groups.length === 0 && !(chitValue && months)) return null

  const value = groups[0]?.amount ?? chitValue!
  const duration = months ?? groups[0].totalTickets

  return {
    id: null,
    scheme,
    chitValue: value,
    months: duration,
    status: "active",
    notes: "",
    rows: blankRows(value, duration),
    updatedAt: null,
    updatedBy: null,
  }
}

/**
 * Creates or replaces the schedule for (scheme, months). Keyed on that pair,
 * so saving the same scheme and duration again updates it rather than adding
 * a second schedule.
 */
export async function saveInterval(input: IntervalInput, userId: number) {
  const fields = {
    chitValue: input.chitValue,
    status: input.status,
    notes: input.notes || null,
    updatedById: userId,
  }

  await prisma.$transaction(async (tx) => {
    const interval = await tx.chitInterval.upsert({
      where: { scheme_months: { scheme: input.scheme, months: input.months } },
      create: { scheme: input.scheme, months: input.months, ...fields },
      update: fields,
      select: { id: true },
    })
    await tx.chitIntervalMonth.deleteMany({ where: { intervalId: interval.id } })
    await tx.chitIntervalMonth.createMany({
      data: input.rows.map((r) => ({
        intervalId: interval.id,
        monthNo: r.monthNo,
        installment: r.installment,
        payout: r.payout,
      })),
    })
  })
}

/**
 * The active schedule a group collects on: matched by plan code and duration.
 * Returns the instalment for each month, or null when no active schedule
 * covers the group.
 */
export async function activeScheduleFor(group: { percentage: string; totalTickets: number }) {
  const interval = await prisma.chitInterval.findUnique({
    where: { scheme_months: { scheme: group.percentage, months: group.totalTickets } },
    select: {
      id: true,
      scheme: true,
      status: true,
      rows: { select: { monthNo: true, installment: true } },
    },
  })
  if (!interval || interval.status !== "active") return null
  return {
    id: interval.id,
    scheme: interval.scheme,
    installment: new Map(interval.rows.map((r) => [r.monthNo, r.installment])),
  }
}
