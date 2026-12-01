/**
 * Shapes the Birthdays page sends over the wire, kept apart from the server
 * module so the client can import them without pulling in Prisma.
 */

export type SeatLabel = { group: string; ticketNo: number }

/** A customer whose birthday falls on the day asked for. */
export type BirthdayPerson = {
  applicantId: number
  code: string
  name: string
  mobile: string
  branch: string
  /** yyyy-mm-dd */
  dateOfBirth: string
  /** The age they turn on this birthday. */
  turning: number
  referName: string
  seats: SeatLabel[]
}

export type BirthdaysPayload = {
  /** yyyy-mm-dd the list is for. */
  day: string
  people: BirthdayPerson[]
}

/** One seated member of a group, for filling in birthdays and refer names. */
export type BirthdayMember = {
  ticketId: number
  ticketNo: number
  applicantId: number
  code: string
  name: string
  mobile: string
  /** yyyy-mm-dd, or "" when not recorded. */
  dateOfBirth: string
  referName: string
}

export type MemberDetailsInput = { dateOfBirth: string; referName: string }

export type MemberDetailsErrors = Partial<
  Record<keyof MemberDetailsInput, string>
> & {
  form?: string
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** Shared by the form and the API: a real past date of birth, or blank. */
export function parseMemberDetails(
  raw: unknown,
  today: string
):
  | { ok: true; data: MemberDetailsInput }
  | { ok: false; errors: MemberDetailsErrors } {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >
  const dateOfBirth =
    typeof body.dateOfBirth === "string" ? body.dateOfBirth.trim() : ""
  const referName =
    typeof body.referName === "string"
      ? body.referName.trim().replace(/\s+/g, " ")
      : ""

  const errors: MemberDetailsErrors = {}
  if (dateOfBirth) {
    const [y, m, d] = dateOfBirth.split("-").map(Number)
    const real =
      DAY_RE.test(dateOfBirth) &&
      new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === dateOfBirth
    if (!real) errors.dateOfBirth = "Enter a valid date"
    else if (dateOfBirth > today)
      errors.dateOfBirth = "Date of birth cannot be in the future"
    else if (y < Number(today.slice(0, 4)) - 120)
      errors.dateOfBirth = "Check the year"
  }
  if (referName.length > 80) errors.referName = "Keep it under 80 characters"

  if (Object.keys(errors).length) return { ok: false, errors }
  return { ok: true, data: { dateOfBirth, referName } }
}

/** A 10-digit Indian mobile from whatever the register holds, or null. */
export function indianMobile(value: string): string | null {
  const digits = value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "")
  return /^[6-9]\d{9}$/.test(digits) ? digits : null
}
