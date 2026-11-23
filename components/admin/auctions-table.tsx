"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { CalendarDays, Eye, Gavel, Layers, Users } from "lucide-react"

import { Badge, type BadgeTone } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Combobox } from "@/components/ui/combobox"
import { EmptyState } from "@/components/ui/empty-state"
import { Input, SearchInput, Select } from "@/components/ui/input"
import { Pagination } from "@/components/ui/pagination"
import { ProgressBar } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { StatTile } from "@/components/ui/stat-card"
import {
  Table,
  TableWrap,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/table"
import { Toolbar } from "@/components/ui/toolbar"
import { formatDay, inr, inrCompact } from "@/lib/format"

export type AuctionRecord = {
  id: number
  branch: string
  groupId: number
  group: string
  groupStartDate: string
  /** Plan code, e.g. "5L-25". */
  plan: string
  groupValue: number
  totalTickets: number
  installmentNo: number
  auctionDate: string
  /** Server-local calendar day; see the note in the API route. */
  auctionDay: string
  auctionTime: string
  /** Seats prized up to and including this due. */
  prizedCount: number
  /** Seats prized in the group today. */
  prizedTotal: number
  prizeAmount: number
  discount: number
  dividend: number
  status: "scheduled" | "completed" | "cancelled"
  winner: {
    ticketNo: number
    code: string
    name: string
    mobile: string
  } | null
  /** Further seats prized in the same round, beyond `winner`. */
  moreWinners: number
  /** Everyone who took the pot this round, by seat. */
  winners: { ticketNo: number; code: string; name: string }[]
  /** What each winner takes when they all take the same; prizeAmount is the total. */
  prizeEach: number | null
}

export type GroupOption = { id: number; group: string; branchName: string }

const STATUS_TONE: Record<AuctionRecord["status"], BadgeTone> = {
  completed: "success",
  scheduled: "brand",
  cancelled: "neutral",
}

/** "Jun 2026" from a yyyy-mm-dd day, without a timezone shift. */
function monthYear(day: string) {
  const [y, m] = day.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
  })
}

const FILTER_WIDTH = "w-full sm:w-auto sm:min-w-40 sm:flex-1"

export default function AuctionsTable({
  branches,
  groups,
}: {
  branches: string[]
  groups: GroupOption[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [rows, setRows] = useState<AuctionRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  // Group, month and status live in the address too, so coming back from a
  // round lands on the same group's rounds rather than an empty page.
  const [groupId, setGroupId] = useState(searchParams.get("group") ?? "")
  const [month, setMonth] = useState(searchParams.get("month") ?? "")
  const [status, setStatus] = useState(searchParams.get("status") ?? "")
  const [q, setQ] = useState("")

  const [page, setPage] = useState(1)
  const [rowsPerPage, setRowsPerPage] = useState(25)

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of [
      ["group", groupId],
      ["month", month],
      ["status", status],
    ] as const) {
      if (value) params.set(key, value)
      else params.delete(key)
    }
    const next = params.toString()
    if (next !== searchParams.toString()) {
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
    }
  }, [groupId, month, status, pathname, router, searchParams])

  // Nothing is fetched until a group is chosen: the register is read one
  // group at a time.
  const load = useCallback(async () => {
    if (!groupId) {
      setRows([])
      return
    }
    setLoading(true)
    setError("")

    const params = new URLSearchParams({ groupId })
    if (month) params.set("month", month)
    if (status) params.set("status", status)

    try {
      const response = await fetch(`/api/auctions?${params}`)
      if (!response.ok) throw new Error(String(response.status))
      const data = (await response.json()) as AuctionRecord[]
      // One group's rounds read best in due order.
      setRows(data.sort((a, b) => a.installmentNo - b.installmentNo))
    } catch {
      setError("Could not load auctions.")
    } finally {
      setLoading(false)
    }
  }, [groupId, month, status])

  useEffect(() => {
    void load()
    setPage(1)
  }, [load])

  const groupChoices = useMemo(
    () =>
      groups.map((g) => ({
        value: String(g.id),
        label: g.group,
        ...(branches.length > 1 ? { group: g.branchName } : {}),
      })),
    [groups, branches.length]
  )

  const filtered = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return rows
    return rows.filter((r) => {
      const hay = [
        `due ${r.installmentNo}`,
        String(r.installmentNo),
        formatDay(r.auctionDay),
        monthYear(r.auctionDay),
        r.winner?.name ?? "",
        r.winner?.code ?? "",
        r.winner ? `ticket ${r.winner.ticketNo}` : "",
        r.status === "completed" ? "held" : r.status,
      ]
        .join(" ")
        .toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [rows, q])

  const selectedGroup = groups.find((g) => String(g.id) === groupId) ?? null

  const totals = useMemo(
    () => ({
      rounds: filtered.length,
      upcoming: filtered.filter((r) => r.status === "scheduled").length,
      prized: filtered.reduce(
        (sum, r) => sum + (r.status === "completed" ? r.prizeAmount : 0),
        0
      ),
      discount: filtered.reduce((sum, r) => sum + r.discount, 0),
    }),
    [filtered]
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage))
  const currentPage = Math.min(page, totalPages)
  const visible = filtered.slice(
    (currentPage - 1) * rowsPerPage,
    currentPage * rowsPerPage
  )

  const narrowed = Boolean(month || status || q)
  const hasFilters = Boolean(groupId || narrowed)

  return (
    <div className="space-y-4">
      <Toolbar
        showClear={hasFilters}
        onClear={() => {
          setGroupId("")
          setMonth("")
          setStatus("")
          setQ("")
        }}
      >
        <Combobox
          value={groupId}
          onChange={(v) => setGroupId(v)}
          options={groupChoices}
          placeholder="Select group"
          searchPlaceholder="Search groups…"
          emptyText="No groups match"
          className={FILTER_WIDTH}
          aria-label="Group"
        />

        <Input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="w-full sm:w-44"
          aria-label="Month and year"
          title="Month and year"
        />

        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          wrapperClassName="w-full sm:w-36"
          aria-label="Status"
        >
          <option value="">All statuses</option>
          <option value="completed">Held</option>
          <option value="scheduled">Scheduled</option>
          <option value="cancelled">Cancelled</option>
        </Select>

        <SearchInput
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(1)
          }}
          placeholder="Search due no, winner or ticket"
          className={FILTER_WIDTH}
          aria-label="Search rounds"
          disabled={!groupId}
        />
      </Toolbar>

      {groupId && <GroupHeader group={selectedGroup} sample={rows[0]} />}

      {groupId && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Rounds" value={totals.rounds} index={1} />
          <StatTile
            label="Upcoming"
            value={totals.upcoming}
            tone="brand"
            index={2}
          />
          <StatTile
            label="Prized"
            value={totals.prized}
            format={inrCompact}
            tone="success"
            index={3}
          />
          <StatTile
            label="Discount given"
            value={totals.discount}
            format={inrCompact}
            tone="warning"
            index={4}
          />
        </div>
      )}

      {error && (
        <p className="animate-scale-in rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger-soft-foreground">
          {error}
        </p>
      )}

      <Card className="overflow-hidden">
        {!groupId ? (
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title="Select a group"
            description="Choose a group to see all its auction rounds. Then narrow by month, status or search."
          />
        ) : loading && rows.length === 0 ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Gavel className="h-5 w-5" />}
            title={narrowed ? "No rounds match" : "No rounds for this group"}
            description={
              narrowed
                ? "Try another month, status or search."
                : "Rounds appear once the group's auction schedule is set."
            }
          />
        ) : (
          <>
            <TableWrap>
              <Table>
                <THead>
                  <tr>
                    <TH>Month</TH>
                    <TH className="text-right">Due no</TH>
                    <TH>Winner</TH>
                    <TH className="text-right">Prize</TH>
                    <TH>Prized</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Actions</TH>
                  </tr>
                </THead>
                <TBody
                  key={`${currentPage}-${groupId}-${month}-${status}-${q}`}
                >
                  {visible.map((row, index) => (
                    <TR key={row.id} index={index}>
                      <TD
                        className="tnum font-medium whitespace-nowrap text-foreground"
                        title={`${formatDay(row.auctionDay)} · ${row.auctionTime}`}
                      >
                        {monthYear(row.auctionDay)}
                      </TD>

                      <TD className="text-right">
                        <span className="tnum inline-flex h-7 min-w-7 items-center justify-center rounded-md bg-muted px-1.5 text-xs font-bold text-foreground">
                          {row.installmentNo}
                        </span>
                      </TD>

                      <TD>
                        {row.winners.length > 0 ? (
                          <div className="flex flex-col items-start gap-1.5">
                            {row.winners.map((w) => (
                              <span
                                key={w.ticketNo}
                                title={
                                  w.code ? `Member ID ${w.code}` : undefined
                                }
                                className="inline-flex max-w-64 items-center gap-2 rounded-full border border-success/25 bg-success-soft py-0.5 pr-3 pl-0.5 text-xs text-success-soft-foreground"
                              >
                                <span className="tnum flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-success px-1.5 text-2xs font-bold text-success-foreground">
                                  {w.ticketNo}
                                </span>
                                <span className="truncate font-medium">
                                  {w.name}
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {row.status === "cancelled"
                              ? "Cancelled"
                              : "Not yet held"}
                          </span>
                        )}
                      </TD>

                      <TD className="text-right whitespace-nowrap">
                        {row.status === "completed" ? (
                          <>
                            <span className="tnum block font-medium text-foreground">
                              {inr(
                                row.moreWinners > 0 && row.prizeEach
                                  ? row.prizeEach
                                  : row.prizeAmount
                              )}
                            </span>
                            {row.moreWinners > 0 && (
                              <span className="tnum block text-xs text-muted-foreground">
                                {row.prizeEach ? "each" : "total"} ·{" "}
                                {row.moreWinners + 1} winners
                              </span>
                            )}
                            {row.discount > 0 && (
                              <span className="tnum block text-xs text-success-soft-foreground">
                                −{inr(row.discount)} bid
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </TD>

                      <TD
                        title={`${row.prizedCount} of ${row.totalTickets} seats prized by due ${row.installmentNo}`}
                      >
                        <div className="w-24 space-y-1">
                          <span className="tnum flex items-center gap-1 text-xs font-medium text-foreground">
                            <Users className="h-3 w-3 text-muted-foreground" />
                            {row.prizedCount}/{row.totalTickets}
                            {row.winners.length > 0 && (
                              <span className="font-semibold text-success-soft-foreground">
                                +{row.winners.length}
                              </span>
                            )}
                          </span>
                          <ProgressBar
                            pct={
                              row.totalTickets
                                ? Math.round(
                                    (row.prizedCount / row.totalTickets) * 100
                                  )
                                : 0
                            }
                            tone="violet"
                            className="w-full"
                          />
                        </div>
                      </TD>

                      <TD>
                        <Badge tone={STATUS_TONE[row.status]} dot>
                          {row.status === "completed" ? "held" : row.status}
                        </Badge>
                      </TD>

                      {/* The round opens as a page rather than a dialog: the
                          auction hall is worked in, not glanced at. */}
                      <TD>
                        <div className="flex justify-end">
                          <Button variant="ghost" size="icon-sm" asChild>
                            <Link
                              href={`/home/auctions/${row.id}`}
                              aria-label={`Open ${row.group} due ${row.installmentNo}`}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>

            <Pagination
              page={currentPage}
              totalPages={totalPages}
              totalRows={filtered.length}
              rowsPerPage={rowsPerPage}
              onPageChange={setPage}
              onRowsChange={(next) => {
                setRowsPerPage(next)
                setPage(1)
              }}
            />
          </>
        )}
      </Card>
    </div>
  )
}

/** "13/05/2026" from the register, shown as 13 May 2026. */
function registerDay(value: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  if (m) return formatDay(`${m[3]}-${m[2]}-${m[1]}`)
  return /^\d{4}-\d{2}-\d{2}/.test(value)
    ? formatDay(value.slice(0, 10))
    : value
}

/**
 * The selected group's particulars, said once above its rounds instead of on
 * every row. Read off the first round, which carries the group's figures.
 */
function GroupHeader({
  group,
  sample,
}: {
  group: GroupOption | null
  sample: AuctionRecord | undefined
}) {
  const name = sample?.group ?? group?.group ?? ""
  const branch = sample?.branch ?? group?.branchName ?? ""
  const facts = sample
    ? [
        { label: "Chit value", value: inr(sample.groupValue) },
        { label: "Seats", value: String(sample.totalTickets) },
        {
          label: "Monthly",
          value: inr(
            sample.totalTickets
              ? Math.round(sample.groupValue / sample.totalTickets)
              : 0
          ),
        },
        {
          label: "Prized",
          value: `${sample.prizedTotal}/${sample.totalTickets}`,
        },
      ]
    : []

  return (
    <Card className="flex animate-scale-in flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-soft-foreground">
          <Layers className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold tracking-tight">{name}</h3>
            {sample?.plan && (
              <Badge tone="brand" className="normal-case">
                {sample.plan}
              </Badge>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            {branch} branch
            {sample?.groupStartDate && (
              <>
                <span aria-hidden>·</span>
                <CalendarDays className="h-3 w-3" />
                Started {registerDay(sample.groupStartDate)}
              </>
            )}
          </p>
        </div>
      </div>

      {facts.length > 0 && (
        <dl className="ml-auto grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
          {facts.map((f) => (
            <div key={f.label}>
              <dt className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
                {f.label}
              </dt>
              <dd className="tnum text-sm font-semibold text-foreground">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}
