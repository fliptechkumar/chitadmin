"use client"

import { useEffect, useState } from "react"
import { AlertCircle, Loader2 } from "lucide-react"

import Modal from "./modal"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { Field, Input, Select } from "@/components/ui/input"
import type { IntervalAmountOption } from "@/app/api/chit-intervals/amounts/route"
import { inr } from "@/lib/format"
import type { ChitGroup } from "@/lib/mock-data"
import {
  GROUP_STATUSES,
  PERCENTAGE_OPTIONS,
  SPECIAL_TYPES,
  parseGroupInput,
  toDisplayDate,
  toInputDate,
  type GroupErrors,
} from "@/lib/group-schema"

type FormState = {
  branchName: string
  specialType: string
  group: string
  percentage: string
  amount: string
  startDate: string
  endDate: string
  totalTickets: string
  status: ChitGroup["status"]
}

/** Seats a group opens with unless the form says otherwise. */
const DEFAULT_SEATS = "20"

const EMPTY_FORM: FormState = {
  branchName: "",
  specialType: SPECIAL_TYPES[0],
  group: "",
  percentage: "",
  amount: "",
  startDate: "",
  endDate: "",
  totalTickets: DEFAULT_SEATS,
  status: "active",
}

/**
 * The date of the group's last monthly round: one round a month from the
 * start date, `months` rounds in all, so the start month counts as round 1.
 * Clamps to the month's last day (31 Jan + 1 month -> 28/29 Feb).
 * Takes and returns "yyyy-MM-dd" (native date input); "" when it can't tell.
 */
function lastRoundDate(isoStart: string, months: number) {
  if (!isoStart || !Number.isInteger(months) || months < 1) return ""
  const [y, m, d] = isoStart.split("-").map(Number)
  if (!y || !m || !d) return ""
  const target = new Date(y, m - 1 + (months - 1), 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(d, lastDay))
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`
}

/** Chit value a plan code spells: "50K-25" -> 50000, "5L-25" -> 500000. */
function chitValueFromCode(code: string) {
  const match = /^(\d+(?:\.\d+)?)([KL])/i.exec(code)
  if (!match) return undefined
  const unit = match[2].toUpperCase() === "L" ? 100_000 : 1_000
  return Math.round(Number(match[1]) * unit)
}

function toFormState(group: ChitGroup): FormState {
  return {
    branchName: group.branchName,
    specialType: group.specialType,
    group: group.group,
    // A group written before this list existed can hold a percentage that is
    // no longer offered; blank it so the edit has to pick a current one.
    percentage: PERCENTAGE_OPTIONS.includes(group.percentage) ? group.percentage : "",
    amount: String(group.amount),
    startDate: toInputDate(group.startDate),
    endDate: toInputDate(group.endDate),
    totalTickets: String(group.totalTickets),
    status: group.status,
  }
}

type Props = {
  open: boolean
  /** Group being edited, or null when creating a new one. */
  group: ChitGroup | null
  branches: string[]
  /** Branch a new group starts on; falls back to the first branch. */
  defaultBranch?: string
  onClose: () => void
  onSaved: (group: ChitGroup) => void
}

export default function GroupFormModal({
  open,
  group,
  branches,
  defaultBranch,
  onClose,
  onSaved,
}: Props) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<GroupErrors>({})
  const [formError, setFormError] = useState("")
  const [saving, setSaving] = useState(false)
  const [amountOptions, setAmountOptions] = useState<IntervalAmountOption[]>([])
  const [amountsLoading, setAmountsLoading] = useState(false)

  // Reset the fields every time the modal is opened for a different row.
  // A new group starts on the current branch so it rarely needs picking.
  useEffect(() => {
    if (!open) return
    setForm(
      group
        ? toFormState(group)
        : { ...EMPTY_FORM, branchName: defaultBranch || branches[0] || "" }
    )
    setErrors({})
    setFormError("")
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open / row change
  }, [open, group])

  // Amounts come from the configured chit intervals, so a group is only ever
  // created at a chit value that has a collection schedule behind it.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setAmountsLoading(true)
    fetch("/api/chit-intervals/amounts")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: IntervalAmountOption[]) => {
        if (!cancelled) setAmountOptions(data)
      })
      .catch(() => {
        if (!cancelled) setAmountOptions([])
      })
      .finally(() => {
        if (!cancelled) setAmountsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  /**
   * Plan picked: select the chit value its chit interval runs at. Falls back
   * to the value the code spells ("5L-25" -> 5,00,000). Leaves Amount alone if
   * neither gives one; it stays editable either way.
   */
  function setPercentage(percentage: string) {
    const fromInterval = amountOptions.find((o) => o.schemes.includes(percentage))?.amount
    const amount = fromInterval ?? chitValueFromCode(percentage)

    setForm((f) => ({ ...f, percentage, ...(amount ? { amount: String(amount) } : {}) }))
    setErrors((e) => ({ ...e, percentage: undefined, ...(amount ? { amount: undefined } : {}) }))
  }

  /**
   * Start date or seats changed: move the end date to the last round's date
   * (start + seats months, the start month being round 1). It stays editable;
   * the next change to start or seats recalculates it.
   */
  function setAndFillEnd(key: "startDate" | "totalTickets", value: string) {
    setForm((f) => {
      const next = { ...f, [key]: value }
      const end = lastRoundDate(next.startDate, Number(next.totalTickets))
      return end ? { ...next, endDate: end } : next
    })
    setErrors((e) => ({ ...e, [key]: undefined, endDate: undefined }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const payload = {
      ...form,
      amount: form.amount === "" ? "" : Number(form.amount),
      totalTickets: form.totalTickets === "" ? "" : Number(form.totalTickets),
      startDate: toDisplayDate(form.startDate),
      endDate: toDisplayDate(form.endDate),
    }

    const parsed = parseGroupInput(payload)
    if (!parsed.ok) {
      setErrors(parsed.errors)
      return
    }

    setSaving(true)
    setFormError("")
    try {
      const res = await fetch(group ? `/api/groups/${group.id}` : "/api/groups", {
        method: group ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        if (body?.errors) setErrors(body.errors)
        setFormError("Could not save the group. Check the fields and try again.")
        return
      }

      onSaved(await res.json())
    } catch {
      setFormError("Network error — the group was not saved.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      size="xl"
      title={group ? "Edit chit group" : "Add chit group"}
      description={
        group
          ? `Updating ${group.group}`
          : "Create a new chit group and its schedule."
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="group-form" size="sm" disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {group ? "Save changes" : "Create group"}
          </Button>
        </>
      }
    >
      <form id="group-form" onSubmit={handleSubmit} className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Branch" error={errors.branchName}>
          <Input
            list="branch-options"
            value={form.branchName}
            onChange={(e) => set("branchName", e.target.value)}
            placeholder="KovilPatti"
          />
          <datalist id="branch-options">
            {branches.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </Field>

        <Field label="Type" error={errors.specialType}>
          <Select
            value={form.specialType}
            onChange={(e) => set("specialType", e.target.value)}
          >
            {SPECIAL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Group name" error={errors.group}>
          <Input
            value={form.group}
            onChange={(e) => set("group", e.target.value.toUpperCase())}
            placeholder="MIKEE18"
          />
        </Field>

        <Field label="Percentage" error={errors.percentage}>
          <Select
            value={form.percentage}
            onChange={(e) => setPercentage(e.target.value)}
          >
            <option value="" disabled>
              Select percentage
            </option>
            {PERCENTAGE_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Amount (₹)"
          error={errors.amount}
          hint={
            Number(form.amount) > 0
              ? inr(Number(form.amount))
              : !amountsLoading && amountOptions.length === 0
                ? "Type the amount — no chit interval amounts to pick from yet."
                : "Pick from the list or type an amount."
          }
        >
          {/* Typed or picked: the chit interval amounts are suggestions only. */}
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            list="amount-options"
            value={form.amount}
            onChange={(e) => set("amount", e.target.value)}
            placeholder={amountsLoading ? "Loading amounts…" : "Select or type amount"}
          />
          <datalist id="amount-options">
            {amountOptions.map((o) => (
              <option key={o.amount} value={String(o.amount)} />
            ))}
          </datalist>
        </Field>

        <Field label="Status" error={errors.status}>
          <Select
            value={form.status}
            onChange={(e) => set("status", e.target.value as ChitGroup["status"])}
            className="capitalize"
          >
            {GROUP_STATUSES.map((s) => (
              <option key={s} value={s} className="capitalize">
                {s}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Start date" error={errors.startDate}>
          <DatePicker
            aria-label="Start date"
            placeholder="Pick start date"
            value={form.startDate}
            onChange={(v) => setAndFillEnd("startDate", v)}
          />
        </Field>

        <Field
          label="End date"
          error={errors.endDate}
          hint="Filled in from the start date and seats (one round a month)."
        >
          <DatePicker
            aria-label="End date"
            placeholder="Pick end date"
            value={form.endDate}
            min={form.startDate || undefined}
            onChange={(v) => set("endDate", v)}
          />
        </Field>

        {/* Seats, not members: the roster is created to this size and the
            members/vacants columns are counted off it as seats are filled. */}
        <Field
          label="Seats (tickets)"
          error={errors.totalTickets}
          hint={
            group
              ? "Seats can only be dropped while they are empty."
              : "Seat 1 is the company's own; the rest open vacant."
          }
        >
          <Input
            type="number"
            min={2}
            value={form.totalTickets}
            onChange={(e) => setAndFillEnd("totalTickets", e.target.value)}
            placeholder={DEFAULT_SEATS}
          />
        </Field>

        {formError && (
          <p className="animate-fade-in flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-xs font-medium text-danger-soft-foreground col-span-full">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {formError}
          </p>
        )}
      </form>
    </Modal>
  )
}
