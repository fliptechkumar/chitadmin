import { useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'

import { Icon } from '@/components/Icon'
import { Sheet } from '@/components/overlays'
import { Button, IconButton, Row, Segmented, Txt } from '@/components/ui'
import { MONTHS, dLong } from '@/lib/format'
import { useTheme } from '@/theme/theme'
import { fs, radius, sp } from '@/theme/tokens'

/** "on": oldest unpaid month falls due that day. "by": on or before it. */
export type DateMode = 'on' | 'by'
export type DateFilter = { date: string; mode: DateMode } | null

const pad = (n: number) => String(n).padStart(2, '0')
/** yyyy-mm-dd for a local calendar day — the format due dates arrive in. */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const matchesDate = (due: string | null, f: DateFilter) =>
  !f || (!!due && (f.mode === 'on' ? due === f.date : due <= f.date))

export const dateFilterLabel = (f: DateFilter) => {
  if (!f) return 'Any date'
  const [, m, d] = f.date.split('-').map(Number)
  return `${f.mode === 'on' ? 'Due' : 'Due by'} ${pad(d)} ${MONTHS[m - 1]}`
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/**
 * Calendar for filtering customers by due date. Written in plain React Native
 * rather than a native picker so it ships in an over-the-air update, and so
 * each day can show how many customers fall due on it.
 */
export function DateFilterSheet({
  visible,
  value,
  dueDates,
  onClose,
  onApply,
}: {
  visible: boolean
  value: DateFilter
  /** nextDueDate of every customer the other filters leave, nulls skipped. */
  dueDates: string[]
  onClose: () => void
  onApply: (f: DateFilter) => void
}) {
  const { c, isDark } = useTheme()
  const today = ymd(new Date())

  const [date, setDate] = useState<string | null>(null)
  const [mode, setMode] = useState<DateMode>('on')
  const [month, setMonth] = useState(() => new Date())
  const [wasVisible, setWasVisible] = useState(false)

  // Start from the applied filter each time the sheet opens.
  if (visible && !wasVisible) {
    setWasVisible(true)
    setDate(value?.date ?? null)
    setMode(value?.mode ?? 'on')
    const [y, m] = (value?.date ?? today).split('-').map(Number)
    setMonth(new Date(y, m - 1, 1))
  }
  if (!visible && wasVisible) setWasVisible(false)

  const perDay = useMemo(() => {
    const map = new Map<string, number>()
    for (const d of dueDates) map.set(d, (map.get(d) ?? 0) + 1)
    return map
  }, [dueDates])

  const matchCount = useMemo(
    () => (date ? dueDates.filter((d) => matchesDate(d, { date, mode })).length : 0),
    [dueDates, date, mode],
  )

  const year = month.getFullYear()
  const mon = month.getMonth()
  const cells = useMemo(() => {
    const first = new Date(year, mon, 1).getDay()
    const days = new Date(year, mon + 1, 0).getDate()
    const list: (string | null)[] = Array.from({ length: first }, () => null)
    for (let d = 1; d <= days; d++) list.push(`${year}-${pad(mon + 1)}-${pad(d)}`)
    while (list.length % 7) list.push(null)
    return list
  }, [year, mon])

  const monthTotal = useMemo(() => {
    const prefix = `${year}-${pad(mon + 1)}`
    let n = 0
    for (const [d, count] of perDay) if (d.startsWith(prefix)) n += count
    return n
  }, [perDay, year, mon])

  const shift = (by: number) => setMonth(new Date(year, mon + by, 1))
  const selectedBg = isDark ? c.primary : c.ink
  const selectedFg = isDark ? c.primaryInk : c.surface

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Filter by due date"
      sub="Each customer's oldest unpaid month"
      footer={
        <Row>
          <Button
            variant="outline"
            title="Clear"
            style={{ flex: 1 }}
            onPress={() => {
              onApply(null)
              onClose()
            }}
          />
          <Button
            title={date ? `Show ${matchCount} customer${matchCount === 1 ? '' : 's'}` : 'Pick a date'}
            disabled={!date}
            style={{ flex: 2 }}
            onPress={() => {
              if (date) onApply({ date, mode })
              onClose()
            }}
          />
        </Row>
      }
    >
      <Segmented
        options={[
          { value: 'on', label: 'Due on' },
          { value: 'by', label: 'Due on or before' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <Row style={{ marginTop: sp[4], alignItems: 'center' }}>
        <IconButton name="chevL" label="Previous month" onPress={() => shift(-1)} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Txt size={fs.md} weight="bold" color={c.ink}>
            {MONTHS[mon]} {year}
          </Txt>
          <Txt size={fs.xs} weight="medium" muted>
            {monthTotal ? `${monthTotal} customer${monthTotal === 1 ? '' : 's'} due this month` : 'No one falls due this month'}
          </Txt>
        </View>
        <IconButton name="chevR" label="Next month" onPress={() => shift(1)} />
      </Row>

      <View style={{ flexDirection: 'row', marginTop: sp[3] }}>
        {WEEKDAYS.map((w, i) => (
          <Txt key={i} size={fs.xs} weight="semibold" muted align="center" style={{ flex: 1 }}>
            {w}
          </Txt>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: sp[1] }}>
        {cells.map((d, i) => {
          if (!d) return <View key={`e${i}`} style={{ width: `${100 / 7}%`, height: 50 }} />
          const count = perDay.get(d) ?? 0
          const selected = d === date
          // In "on or before" mode, shade the days the filter takes in.
          const inRange = !selected && date && mode === 'by' && d < date && count > 0
          const isToday = d === today
          return (
            <View key={d} style={{ width: `${100 / 7}%`, height: 50, padding: 2 }}>
              <Pressable
                onPress={() => setDate(d)}
                accessibilityRole="button"
                accessibilityLabel={`${dLong(d)}, ${count} customer${count === 1 ? '' : 's'} due`}
                accessibilityState={{ selected }}
                style={{
                  flex: 1,
                  borderRadius: radius.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: selected ? selectedBg : inRange ? c.primarySoft : 'transparent',
                  borderWidth: isToday && !selected ? 1 : 0,
                  borderColor: c.primary,
                }}
              >
                <Txt size={fs.md} weight={count ? 'bold' : 'regular'} num color={selected ? selectedFg : count ? c.ink : c.muted}>
                  {Number(d.slice(8))}
                </Txt>
                {count > 0 ? (
                  <Txt size={10} weight="semibold" num color={selected ? selectedFg : c.primary}>
                    {count}
                  </Txt>
                ) : (
                  <View style={{ height: 13 }} />
                )}
              </Pressable>
            </View>
          )
        })}
      </View>

      <Row style={{ marginTop: sp[3], alignItems: 'center' }} gap={sp[2]}>
        <Icon name="info" size={14} color={c.muted} />
        <Txt size={fs.xs} muted style={{ flex: 1 }}>
          The number under a day is how many customers fall due on it.
        </Txt>
        <Button
          small
          variant="outline"
          title="Today"
          onPress={() => {
            setDate(today)
            setMonth(new Date())
          }}
        />
      </Row>
    </Sheet>
  )
}
