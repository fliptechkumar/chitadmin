"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Popover as Primitive } from "radix-ui"
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react"

import { controlBase } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

const pad = (n: number) => String(n).padStart(2, "0")

/** Date -> "yyyy-MM-dd" in local time. */
function toIso(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "yyyy-MM-dd" -> local Date, or null. */
function fromIso(value: string | undefined): Date | null {
  if (!value) return null
  const [y, m, d] = value.split("-").map(Number)
  if (!y || !m || !d) return null
  const date = new Date(y, m - 1, d)
  return Number.isNaN(date.getTime()) ? null : date
}

const sameDay = (a: Date | null, b: Date | null) =>
  !!a && !!b && toIso(a) === toIso(b)

/** The 6×7 grid of days shown for a month, starting on Sunday. */
function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1)
  const start = new Date(year, month, 1 - first.getDay())
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  )
}

/**
 * A calendar date field. The whole field opens the calendar, not just an
 * icon. Values are "yyyy-MM-dd", the same as a native date input, so it can
 * replace one without changing the form's state.
 *
 * Keyboard: arrows move a day / week, PageUp/PageDown a month, Enter picks.
 */
function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  min,
  max,
  disabled = false,
  clearable = true,
  className,
  "aria-label": ariaLabel,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** Earliest selectable day, "yyyy-MM-dd". */
  min?: string
  /** Latest selectable day, "yyyy-MM-dd". */
  max?: string
  disabled?: boolean
  clearable?: boolean
  className?: string
  "aria-label"?: string
}) {
  const selected = fromIso(value)
  const minDate = fromIso(min)
  const maxDate = fromIso(max)
  const today = new Date()

  const [open, setOpen] = useState(false)
  // The day keyboard focus sits on; also decides which month is shown.
  const [focus, setFocus] = useState<Date>(selected ?? today)
  const gridRef = useRef<HTMLDivElement>(null)

  const year = focus.getFullYear()
  const month = focus.getMonth()
  const days = useMemo(() => monthGrid(year, month), [year, month])

  const years = useMemo(() => {
    const base = (selected ?? today).getFullYear()
    const from = Math.min(base, today.getFullYear()) - 10
    const to = Math.max(base, today.getFullYear()) + 10
    return Array.from({ length: to - from + 1 }, (_, i) => from + i)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute per open
  }, [open])

  const isDisabled = (d: Date) =>
    (minDate !== null && d < minDate) || (maxDate !== null && d > maxDate)

  // Move real focus with the keyboard cursor while the calendar is open.
  useEffect(() => {
    if (!open) return
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${toIso(focus)}"]`)
      ?.focus({ preventScroll: true })
  }, [open, focus])

  function openChange(next: boolean) {
    setOpen(next)
    if (next) setFocus(selected ?? (minDate && minDate > today ? minDate : today))
  }

  function pick(date: Date) {
    if (isDisabled(date)) return
    onChange(toIso(date))
    setOpen(false)
  }

  function shiftMonth(delta: number) {
    setFocus((f) => {
      const target = new Date(f.getFullYear(), f.getMonth() + delta, 1)
      const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
      target.setDate(Math.min(f.getDate(), last))
      return target
    })
  }

  function onGridKeyDown(e: React.KeyboardEvent) {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in step) {
      e.preventDefault()
      setFocus((f) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + step[e.key]))
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault()
      shiftMonth(e.key === "PageUp" ? -1 : 1)
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault()
      setFocus((f) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + (e.key === "Home" ? -f.getDay() : 6 - f.getDay())))
    }
  }

  const label = selected
    ? selected.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", weekday: "short" })
    : placeholder

  return (
    <Primitive.Root open={open} onOpenChange={openChange}>
      <div className={cn("relative", className)}>
        <Primitive.Trigger
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            controlBase,
            "flex cursor-pointer items-center gap-2 text-left data-[state=open]:border-brand data-[state=open]:bg-card data-[state=open]:ring-4 data-[state=open]:ring-brand/12",
            clearable && selected ? "pr-8" : "pr-2.5"
          )}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={cn("tnum min-w-0 flex-1 truncate", !selected && "text-muted-foreground/70")}>
            {label}
          </span>
        </Primitive.Trigger>
        {clearable && selected && !disabled && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={() => onChange("")}
            className="absolute right-2 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <Primitive.Portal>
        <Primitive.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "z-[70] w-[18.5rem] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg",
            "origin-[var(--radix-popover-content-transform-origin)]",
            "data-[state=open]:animate-scale-in data-[state=closed]:animate-scale-out"
          )}
        >
          {/* Header: month / year jump + prev / next */}
          <div className="mb-2 flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex flex-1 items-center justify-center gap-1">
              <select
                aria-label="Month"
                value={month}
                onChange={(e) => setFocus(new Date(year, Number(e.target.value), Math.min(focus.getDate(), 28)))}
                className="cursor-pointer rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand/30"
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={year}
                onChange={(e) => setFocus(new Date(Number(e.target.value), month, Math.min(focus.getDate(), 28)))}
                className="tnum cursor-pointer rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand/30"
              >
                {(years.includes(year) ? years : [...years, year].sort((a, b) => a - b)).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday labels */}
          <div className="grid grid-cols-7 pb-1">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1 text-center text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                {w}
              </span>
            ))}
          </div>

          {/* Day grid */}
          <div ref={gridRef} role="grid" onKeyDown={onGridKeyDown} className="grid grid-cols-7 gap-0.5">
            {days.map((d) => {
              const iso = toIso(d)
              const outside = d.getMonth() !== month
              const isSelected = sameDay(d, selected)
              const isToday = sameDay(d, today)
              const isFocus = sameDay(d, focus)
              const off = isDisabled(d)
              return (
                <button
                  key={iso}
                  type="button"
                  role="gridcell"
                  data-day={iso}
                  tabIndex={isFocus ? 0 : -1}
                  disabled={off}
                  aria-selected={isSelected}
                  aria-label={d.toDateString()}
                  onClick={() => pick(d)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      pick(d)
                    }
                  }}
                  className={cn(
                    "tnum relative grid h-9 place-items-center rounded-lg text-sm outline-none transition-colors",
                    "focus-visible:ring-2 focus-visible:ring-brand/40",
                    isSelected
                      ? "bg-brand font-semibold text-brand-foreground shadow-sm hover:bg-brand"
                      : "hover:bg-muted",
                    !isSelected && outside && "text-muted-foreground/50",
                    !isSelected && isToday && "font-semibold text-brand",
                    off && "cursor-not-allowed opacity-30 hover:bg-transparent"
                  )}
                >
                  {d.getDate()}
                  {isToday && !isSelected && (
                    <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand" />
                  )}
                </button>
              )
            })}
          </div>

          {/* Footer */}
          <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
            <button
              type="button"
              onClick={() => pick(new Date(today.getFullYear(), today.getMonth(), today.getDate()))}
              disabled={isDisabled(new Date(today.getFullYear(), today.getMonth(), today.getDate()))}
              className="rounded-md px-2 py-1 text-xs font-medium text-brand transition-colors hover:bg-brand/10 disabled:opacity-40"
            >
              Today
            </button>
            {clearable && (
              <button
                type="button"
                onClick={() => {
                  onChange("")
                  setOpen(false)
                }}
                className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                Clear
              </button>
            )}
          </div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}

export { DatePicker }
