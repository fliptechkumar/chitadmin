"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react"
import {
  Cake,
  Check,
  Loader2,
  MessageSquareText,
  Palette,
  PencilLine,
  RefreshCw,
  RotateCcw,
  Save,
  Users,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Combobox } from "@/components/ui/combobox"
import { EmptyState } from "@/components/ui/empty-state"
import {
  Field,
  Input,
  SearchInput,
  Select,
  Textarea,
} from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { StatTile } from "@/components/ui/stat-card"
import { SegmentedTabs } from "@/components/ui/tabs"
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
import {
  CARD_DESIGNS,
  cardPng,
  cardSvg,
  DEFAULT_WISH,
  svgDataUri,
  type CardData,
  type CardDesign,
} from "@/lib/birthday-card"
import {
  indianMobile,
  type BirthdayMember,
  type BirthdayPerson,
  type BirthdaysPayload,
  type MemberDetailsErrors,
} from "@/lib/birthday-types"
import { formatDay } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { GroupOption } from "./auctions-table"

type View = "today" | "details"

const VIEWS = [
  {
    id: "today",
    label: "Today's birthdays",
    icon: <Cake className="h-4 w-4" />,
  },
  {
    id: "details",
    label: "Update details",
    icon: <PencilLine className="h-4 w-4" />,
  },
] as const

const TEMPLATE_KEY = "birthday-template"
const DESIGN_KEY = "birthday-card-design"
const WISH_KEY = "birthday-card-wish"
const DEFAULT_TEMPLATE =
  "Dear {name},\n\nWishing you a very happy birthday! May the year ahead bring you good health, happiness and prosperity.\n\nWarm wishes,\n{company}"

// ---------------------------------------------------------------------------
// Browser storage, read without a hydration mismatch: the server and the
// first client render both see the fallback, then the stored value.
// ---------------------------------------------------------------------------

const STORAGE_EVENT = "birthdays-storage"

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(STORAGE_EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(STORAGE_EVENT, onChange)
  }
}

function useStored(
  key: string,
  fallback: string
): [string, (next: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(key) ?? fallback,
    () => fallback
  )
  const set = useCallback(
    (next: string) => {
      window.localStorage.setItem(key, next)
      window.dispatchEvent(new Event(STORAGE_EVENT))
    },
    [key]
  )
  return [value, set]
}

function fillTemplate(
  template: string,
  person: { name: string; turning: number },
  company: string
) {
  return template
    .replaceAll("{name}", person.name)
    .replaceAll("{company}", company)
    .replaceAll("{age}", String(person.turning))
}

/** "23 June" from yyyy-mm-dd, the year left out. */
function dayMonth(day: string) {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
  })
}

export type CompanyBrand = { name: string; phone: string; logo: string }

export default function BirthdaysView({
  initial,
  today,
  groups,
  branches,
  company,
}: {
  initial: BirthdaysPayload
  today: string
  groups: GroupOption[]
  branches: string[]
  company: CompanyBrand
}) {
  const [view, setView] = useState<View>("today")

  return (
    <div className="space-y-4">
      <SegmentedTabs items={VIEWS} value={view} onChange={setView} />
      {view === "today" ? (
        <TodayList initial={initial} today={today} company={company} />
      ) : (
        <MemberDetails groups={groups} branches={branches} today={today} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Today's birthdays
// ---------------------------------------------------------------------------

function TodayList({
  initial,
  today,
  company,
}: {
  initial: BirthdaysPayload
  today: string
  company: CompanyBrand
}) {
  const [data, setData] = useState(initial)
  const [day, setDay] = useState(initial.day)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [studio, setStudio] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)

  const [template, setTemplate] = useStored(TEMPLATE_KEY, DEFAULT_TEMPLATE)
  const [designRaw, setDesign] = useStored(DESIGN_KEY, "celebration")
  const design = (
    CARD_DESIGNS.some((d) => d.id === designRaw) ? designRaw : "celebration"
  ) as CardDesign
  const [wish, setWish] = useStored(WISH_KEY, DEFAULT_WISH)
  // Who has been wished, per day, on this computer — so staff working down the
  // list can see where they stopped.
  const [sentRaw, setSentRaw] = useStored(`birthday-sent-${day}`, "[]")
  const sent = useMemo(
    () => new Set<number>(JSON.parse(sentRaw) as number[]),
    [sentRaw]
  )

  const load = useCallback(async (next: string) => {
    setLoading(true)
    setError("")
    try {
      const response = await fetch(`/api/birthdays?day=${next}`)
      if (!response.ok) throw new Error()
      setData(await response.json())
    } catch {
      setError("Could not load birthdays. Try again.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (day !== data.day) void load(day)
  }, [day, data.day, load])

  function markSent(id: number) {
    if (sent.has(id)) return
    setSentRaw(JSON.stringify([...sent, id]))
  }

  const cardFor = (name: string): CardData => ({
    name,
    wish,
    company: company.name,
    phone: company.phone,
    logo: company.logo,
  })

  /**
   * The card goes with the message. Phones hand both to the share sheet, where
   * WhatsApp picks them up together; a computer cannot pass an image to
   * WhatsApp Web, so the card downloads and the chat opens to attach it.
   */
  async function sendCard(p: BirthdayPerson, mobile: string) {
    setBusyId(p.applicantId)
    setNotice("")
    setError("")
    const text = fillTemplate(template, p, company.name)
    try {
      const file = await cardPng(
        design,
        cardFor(p.name),
        `birthday-${p.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`
      )
      // The share sheet only on phones and tablets: desktop share menus rarely
      // offer WhatsApp, and some refuse files outright.
      const touch = window.matchMedia("(pointer: coarse)").matches
      if (touch && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text })
          markSent(p.applicantId)
          return
        } catch (e) {
          if ((e as Error).name === "AbortError") return
          // Anything else falls through to download and open the chat.
        }
      }
      const url = URL.createObjectURL(file)
      const a = document.createElement("a")
      a.href = url
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      window.open(
        `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}`,
        "_blank",
        "noopener"
      )
      markSent(p.applicantId)
      setNotice(
        `Card saved to Downloads. In the WhatsApp chat with ${p.name}, attach it with the clip icon and send.`
      )
    } catch {
      setError("Could not make the card. Try again, or send the text only.")
    } finally {
      setBusyId(null)
    }
  }

  const people = data.people
  const reachable = people.filter((p) => indianMobile(p.mobile))
  const sentCount = people.filter((p) => sent.has(p.applicantId)).length
  const isToday = day === today
  const sample = people[0] ?? { name: "Customer Name", turning: 30 }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label={isToday ? "Birthdays today" : "Birthdays"}
          value={people.length}
          tone="violet"
          index={0}
        />
        <StatTile label="Wished" value={sentCount} tone="success" index={1} />
        <StatTile
          label="Still to wish"
          value={Math.max(0, reachable.length - sentCount)}
          tone="brand"
          index={2}
        />
        <StatTile
          label="No valid mobile"
          value={people.length - reachable.length}
          tone="warning"
          index={3}
        />
      </div>

      <Toolbar
        actions={
          <>
            <Button
              variant={studio ? "default" : "outline"}
              onClick={() => setStudio((v) => !v)}
            >
              <Palette className="h-4 w-4" />
              {studio ? "Close card design" : "Card & message"}
            </Button>
            <Button
              variant="outline"
              onClick={() => void load(day)}
              disabled={loading}
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              Refresh
            </Button>
          </>
        }
      >
        <Input
          type="date"
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className="w-full sm:w-44"
          aria-label="Birthday on"
        />
        {!isToday && (
          <Button variant="ghost" onClick={() => setDay(today)}>
            Back to today
          </Button>
        )}
      </Toolbar>

      {studio && (
        <CardStudio
          design={design}
          onDesign={setDesign}
          wish={wish}
          onWish={setWish}
          template={template}
          onTemplate={setTemplate}
          card={cardFor(sample.name)}
          message={fillTemplate(template, sample, company.name)}
          company={company.name}
        />
      )}

      {(error || notice) && (
        <p
          role="status"
          className={cn(
            "animate-scale-in rounded-lg px-3 py-2 text-sm font-medium",
            error
              ? "bg-danger-soft text-danger-soft-foreground"
              : "bg-success-soft text-success-soft-foreground"
          )}
        >
          {error || notice}
        </p>
      )}

      {loading && people.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-96" />
          ))}
        </div>
      ) : people.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Cake className="h-5 w-5" />}
            title={
              isToday
                ? "No birthdays today"
                : `No birthdays on ${formatDay(day)}`
            }
            description="Only customers with a date of birth saved appear here. Add them under Update details."
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {people.map((p) => {
            const mobile = indianMobile(p.mobile)
            const wished = sent.has(p.applicantId)
            const textLink = mobile
              ? `https://wa.me/91${mobile}?text=${encodeURIComponent(fillTemplate(template, p, company.name))}`
              : null
            return (
              <Card
                key={p.applicantId}
                className={cn(
                  "flex flex-col overflow-hidden",
                  wished && "border-success/50"
                )}
              >
                <div className="relative bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: URI */}
                  <img
                    src={svgDataUri(cardSvg(design, cardFor(p.name)))}
                    alt={`Birthday card for ${p.name}`}
                    className="aspect-square w-full"
                  />
                  {wished && (
                    <Badge
                      tone="success"
                      className="absolute top-3 right-3 normal-case shadow-sm"
                    >
                      <Check className="h-3 w-3" />
                      Wished
                    </Badge>
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="tnum truncate text-xs text-muted-foreground">
                      {p.code} · {p.mobile || "no mobile"}
                    </p>
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Turns{" "}
                    <span className="tnum font-semibold text-foreground">
                      {p.turning}
                    </span>{" "}
                    · {dayMonth(p.dateOfBirth)} · {p.branch}
                    {p.referName && <> · Ref: {p.referName}</>}
                  </p>

                  {p.seats.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {p.seats.map((s) => (
                        <Badge
                          key={`${s.group}-${s.ticketNo}`}
                          className="normal-case"
                        >
                          {s.group} · {s.ticketNo}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="mt-auto flex gap-2 pt-1">
                    {mobile && textLink ? (
                      <>
                        <Button
                          className={cn(
                            "flex-1",
                            !wished &&
                              "bg-[#25D366] text-white hover:bg-[#1ebe5b]"
                          )}
                          variant={wished ? "outline" : "default"}
                          disabled={busyId === p.applicantId}
                          onClick={() => void sendCard(p, mobile)}
                        >
                          {busyId === p.applicantId ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <WhatsAppIcon />
                          )}
                          {wished ? "Send card again" : "Send card"}
                        </Button>
                        <Button
                          variant="outline"
                          asChild
                          title="Message only, no card"
                        >
                          <a
                            href={textLink}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => markSent(p.applicantId)}
                          >
                            <MessageSquareText className="h-4 w-4" />
                            Text
                          </a>
                        </Button>
                      </>
                    ) : (
                      <Button variant="outline" className="w-full" disabled>
                        No valid mobile number
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Pick the card design and words, with a live preview of both. */
function CardStudio({
  design,
  onDesign,
  wish,
  onWish,
  template,
  onTemplate,
  card,
  message,
  company,
}: {
  design: CardDesign
  onDesign: (d: string) => void
  wish: string
  onWish: (w: string) => void
  template: string
  onTemplate: (t: string) => void
  card: CardData
  message: string
  company: string
}) {
  return (
    <Card className="animate-scale-in overflow-hidden">
      <CardHeader>
        <div>
          <CardTitle>Birthday card & message</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Saved on this computer and used for every customer.
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            onDesign("celebration")
            onWish(DEFAULT_WISH)
            onTemplate(DEFAULT_TEMPLATE)
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </CardHeader>

      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm font-medium">Design</p>
            <div className="grid grid-cols-3 gap-3">
              {CARD_DESIGNS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onDesign(d.id)}
                  aria-pressed={design === d.id}
                  className={cn(
                    "press group overflow-hidden rounded-xl border-2 text-left transition-colors",
                    design === d.id
                      ? "border-brand ring-4 ring-brand/15"
                      : "border-border hover:border-muted-foreground/40"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: URI */}
                  <img
                    src={svgDataUri(cardSvg(d.id, { ...card, logo: "" }))}
                    alt=""
                    className="aspect-square w-full"
                  />
                  <span className="flex items-center justify-between px-2.5 py-2 text-xs font-medium">
                    {d.label}
                    {design === d.id && (
                      <Check className="h-3.5 w-3.5 text-brand" />
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <Field
            label="Wish on the card"
            hint={`${wish.length}/170 · keep it short so it fits`}
          >
            <Textarea
              value={wish}
              maxLength={170}
              rows={3}
              onChange={(e) => onWish(e.target.value)}
            />
          </Field>

          <Field
            label="WhatsApp message"
            hint={`{name} → customer's name · {company} → ${company} · {age} → age they turn`}
          >
            <Textarea
              value={template}
              rows={6}
              onChange={(e) => onTemplate(e.target.value)}
            />
          </Field>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium">Preview</p>
          <div className="overflow-hidden rounded-2xl border border-border bg-[#0b141a] p-3 shadow-inner">
            <div className="ml-auto max-w-[85%] rounded-xl rounded-tr-sm bg-[#005c4b] p-1.5 text-white shadow">
              {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: URI */}
              <img
                src={svgDataUri(cardSvg(design, card))}
                alt="Card preview"
                className="aspect-square w-full rounded-lg"
              />
              <p className="px-1.5 pt-2 pb-1 text-[13px] leading-snug whitespace-pre-wrap">
                {message}
              </p>
              <p className="px-1.5 text-right text-[10px] text-white/60">
                9:00 am ✓✓
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function WhatsAppIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="currentColor"
      aria-hidden
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.2h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm5.8 14.11c-.24.68-1.42 1.3-1.96 1.34-.5.05-.98.24-3.3-.69-2.8-1.1-4.57-3.97-4.71-4.15-.14-.18-1.12-1.49-1.12-2.85 0-1.36.71-2.02.97-2.3.25-.27.55-.34.73-.34l.53.01c.17.01.4-.06.62.48.24.56.8 1.94.87 2.08.07.14.12.3.02.48-.09.18-.14.3-.27.46l-.41.48c-.14.14-.28.29-.12.57.16.27.72 1.19 1.55 1.93 1.06.95 1.96 1.24 2.24 1.38.27.14.43.12.6-.07.16-.18.69-.8.87-1.08.18-.27.37-.23.62-.14.25.09 1.6.76 1.87.9.27.14.46.2.53.32.07.11.07.66-.17 1.33Z" />
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Update details: a group's members, with date of birth and refer name
// ---------------------------------------------------------------------------

type Draft = { dateOfBirth: string; referName: string }

function MemberDetails({
  groups,
  branches,
  today,
}: {
  groups: GroupOption[]
  branches: string[]
  today: string
}) {
  const [groupId, setGroupId] = useState("")
  const [members, setMembers] = useState<BirthdayMember[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [q, setQ] = useState("")
  const [show, setShow] = useState<"" | "missing" | "filled">("")

  // Edits keyed by member, so a member holding two seats in the group edits
  // once and both rows follow.
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const [errors, setErrors] = useState<Record<number, MemberDetailsErrors>>({})
  const [saving, setSaving] = useState<Set<number>>(new Set())
  const [saved, setSaved] = useState<Set<number>>(new Set())

  const load = useCallback(async (id: string) => {
    setDrafts({})
    setErrors({})
    setSaved(new Set())
    if (!id) {
      setMembers([])
      return
    }
    setLoading(true)
    setError("")
    try {
      const response = await fetch(`/api/birthdays/members?groupId=${id}`)
      if (!response.ok) throw new Error()
      setMembers(await response.json())
    } catch {
      setError("Could not load this group's members.")
    } finally {
      setLoading(false)
    }
  }, [])

  const groupChoices = useMemo(
    () =>
      groups.map((g) => ({
        value: String(g.id),
        label: g.group,
        ...(branches.length > 1 ? { group: g.branchName } : {}),
      })),
    [groups, branches.length]
  )

  const current = (m: BirthdayMember): Draft =>
    drafts[m.applicantId] ?? {
      dateOfBirth: m.dateOfBirth,
      referName: m.referName,
    }
  const isDirty = (m: BirthdayMember) => {
    const d = drafts[m.applicantId]
    return Boolean(
      d && (d.dateOfBirth !== m.dateOfBirth || d.referName !== m.referName)
    )
  }

  const filtered = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return members.filter((m) => {
      if (show === "missing" && m.dateOfBirth) return false
      if (show === "filled" && !m.dateOfBirth) return false
      if (!words.length) return true
      const hay =
        `${m.name} ${m.code} ${m.mobile} ${m.ticketNo} ${m.referName}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [members, q, show])

  const unique = useMemo(() => {
    const seen = new Map<number, BirthdayMember>()
    for (const m of members) seen.set(m.applicantId, m)
    return [...seen.values()]
  }, [members])
  const withBirthday = unique.filter((m) => m.dateOfBirth).length
  const dirty = unique.filter(isDirty)

  function edit(m: BirthdayMember, patch: Partial<Draft>) {
    setDrafts((prev) => ({
      ...prev,
      [m.applicantId]: { ...current(m), ...patch },
    }))
    setSaved((prev) => {
      if (!prev.has(m.applicantId)) return prev
      const next = new Set(prev)
      next.delete(m.applicantId)
      return next
    })
    setErrors((prev) => {
      if (!prev[m.applicantId]) return prev
      const next = { ...prev }
      delete next[m.applicantId]
      return next
    })
  }

  async function save(m: BirthdayMember) {
    const draft = current(m)
    setSaving((prev) => new Set(prev).add(m.applicantId))
    try {
      const response = await fetch(`/api/birthdays/members/${m.applicantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      })
      const body = (await response.json().catch(() => null)) as
        | (Draft & { errors?: MemberDetailsErrors })
        | null
      if (!response.ok || !body) {
        setErrors((prev) => ({
          ...prev,
          [m.applicantId]: body?.errors ?? { form: "Could not save" },
        }))
        return false
      }
      setMembers((prev) =>
        prev.map((x) =>
          x.applicantId === m.applicantId
            ? { ...x, dateOfBirth: body.dateOfBirth, referName: body.referName }
            : x
        )
      )
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[m.applicantId]
        return next
      })
      setSaved((prev) => new Set(prev).add(m.applicantId))
      return true
    } catch {
      setErrors((prev) => ({
        ...prev,
        [m.applicantId]: { form: "Could not reach the server" },
      }))
      return false
    } finally {
      setSaving((prev) => {
        const next = new Set(prev)
        next.delete(m.applicantId)
        return next
      })
    }
  }

  async function saveAll() {
    for (const m of dirty) await save(m)
  }

  return (
    <div className="space-y-4">
      <Toolbar
        actions={
          dirty.length > 0 && (
            <Button onClick={() => void saveAll()} disabled={saving.size > 0}>
              {saving.size > 0 ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save all ({dirty.length})
            </Button>
          )
        }
      >
        <Combobox
          value={groupId}
          onChange={(v) => {
            if (
              dirty.length &&
              !window.confirm(
                "You have unsaved changes. Switch group and lose them?"
              )
            )
              return
            setGroupId(v)
            void load(v)
          }}
          options={groupChoices}
          placeholder="Select group"
          searchPlaceholder="Search groups…"
          emptyText="No groups match"
          className="w-full sm:w-auto sm:min-w-48 sm:flex-1"
          aria-label="Group"
        />
        <Select
          value={show}
          onChange={(e) => setShow(e.target.value as typeof show)}
          wrapperClassName="w-full sm:w-48"
          aria-label="Show"
          disabled={!groupId}
        >
          <option value="">All members</option>
          <option value="missing">Birthday missing</option>
          <option value="filled">Birthday saved</option>
        </Select>
        <SearchInput
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, ID, mobile or seat"
          className="w-full sm:w-auto sm:min-w-48 sm:flex-1"
          aria-label="Search members"
          disabled={!groupId}
        />
      </Toolbar>

      {groupId && members.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatTile label="Members" value={unique.length} index={0} />
          <StatTile
            label="Birthday saved"
            value={withBirthday}
            tone="success"
            index={1}
          />
          <StatTile
            label="Birthday missing"
            value={unique.length - withBirthday}
            tone="warning"
            index={2}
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
            icon={<Users className="h-5 w-5" />}
            title="Select a group"
            description="Choose a group to fill in its members' dates of birth and refer names."
          />
        ) : loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title={
              members.length ? "No members match" : "No members in this group"
            }
            description={
              members.length
                ? "Try another search or filter."
                : "Seats appear here once they are filled."
            }
          />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <tr>
                  <TH className="w-16">Seat</TH>
                  <TH>Member</TH>
                  <TH className="w-48">Date of birth</TH>
                  <TH>Refer name</TH>
                  <TH className="w-32 text-right" />
                </tr>
              </THead>
              <TBody>
                {filtered.map((m, index) => {
                  const draft = current(m)
                  const rowErrors = errors[m.applicantId]
                  const busy = saving.has(m.applicantId)
                  const changed = isDirty(m)
                  return (
                    <TR
                      key={m.ticketId}
                      index={index}
                      className={cn(changed && "bg-brand-soft/30")}
                    >
                      <TD>
                        <span className="tnum flex h-7 min-w-7 items-center justify-center rounded-md bg-muted px-1.5 text-xs font-bold">
                          {m.ticketNo}
                        </span>
                      </TD>
                      <TD>
                        <div className="font-medium">{m.name}</div>
                        <div className="tnum text-xs text-muted-foreground">
                          {m.code} · {m.mobile || "no mobile"}
                        </div>
                      </TD>
                      <TD>
                        <Field label="" error={rowErrors?.dateOfBirth}>
                          <Input
                            type="date"
                            max={today}
                            value={draft.dateOfBirth}
                            onChange={(e) =>
                              edit(m, { dateOfBirth: e.target.value })
                            }
                            aria-label={`Date of birth of ${m.name}`}
                          />
                        </Field>
                      </TD>
                      <TD>
                        <Field
                          label=""
                          error={rowErrors?.referName ?? rowErrors?.form}
                        >
                          <Input
                            value={draft.referName}
                            onChange={(e) =>
                              edit(m, { referName: e.target.value })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && changed) void save(m)
                            }}
                            placeholder="Who referred them"
                            aria-label={`Refer name of ${m.name}`}
                          />
                        </Field>
                      </TD>
                      <TD className="text-right">
                        {changed ? (
                          <Button
                            size="sm"
                            onClick={() => void save(m)}
                            disabled={busy}
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Save className="h-3.5 w-3.5" />
                            )}
                            Save
                          </Button>
                        ) : saved.has(m.applicantId) ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-success-soft-foreground">
                            <Check className="h-3.5 w-3.5" />
                            Saved
                          </span>
                        ) : null}
                      </TD>
                    </TR>
                  )
                })}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>
    </div>
  )
}
