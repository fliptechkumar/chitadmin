import "server-only"

import type { BirthdayMember, BirthdaysPayload } from "./birthday-types"
import { prisma } from "./prisma"
import { branchScope, type Principal } from "./rbac"

/**
 * Dates of birth are kept as UTC midnight of the calendar day (that is how the
 * applicant form writes them), so the day is read back from the UTC parts.
 */
export const dobDay = (d: Date) => d.toISOString().slice(0, 10)
export const dobToDb = (day: string) => new Date(`${day}T00:00:00Z`)

/** Today in India, yyyy-mm-dd. */
export function todayIst() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

/**
 * Customers with a birthday on `day`, in the caller's branches. Someone born
 * on 29 February is wished on the 28th in years without one.
 */
export async function birthdaysOn(
  user: Principal,
  day: string
): Promise<BirthdaysPayload> {
  const [y, m, d] = day.split("-").map(Number)
  const alsoLeapDay = m === 2 && d === 28 && !isLeap(y)

  const applicants = await prisma.applicant.findMany({
    where: { ...branchScope(user, "branch"), dateOfBirth: { not: null } },
    select: {
      id: true,
      applicantCode: true,
      firstName: true,
      lastName: true,
      mobile: true,
      branch: true,
      dateOfBirth: true,
      introducerName: true,
      tickets: {
        select: { ticketNo: true, group: { select: { group: true } } },
        orderBy: [{ group: { group: "asc" } }, { ticketNo: "asc" }],
      },
    },
  })

  const people = applicants
    .filter((a) => {
      const dob = a.dateOfBirth as Date
      const bm = dob.getUTCMonth() + 1
      const bd = dob.getUTCDate()
      return (bm === m && bd === d) || (alsoLeapDay && bm === 2 && bd === 29)
    })
    .map((a) => {
      const dob = a.dateOfBirth as Date
      return {
        applicantId: a.id,
        code: a.applicantCode,
        name: `${a.firstName} ${a.lastName}`.trim(),
        mobile: a.mobile,
        branch: a.branch,
        dateOfBirth: dobDay(dob),
        turning: y - dob.getUTCFullYear(),
        referName: a.introducerName ?? "",
        seats: a.tickets.map((t) => ({
          group: t.group.group,
          ticketNo: t.ticketNo,
        })),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  return { day, people }
}

/** The seated members of one group, for filling in their details. */
export async function groupMembers(groupId: number): Promise<BirthdayMember[]> {
  const seats = await prisma.chitTicket.findMany({
    where: { groupId, isCompany: false, applicantId: { not: null } },
    select: {
      id: true,
      ticketNo: true,
      applicant: {
        select: {
          id: true,
          applicantCode: true,
          firstName: true,
          lastName: true,
          mobile: true,
          dateOfBirth: true,
          introducerName: true,
        },
      },
    },
    orderBy: { ticketNo: "asc" },
  })

  return seats.flatMap((s) =>
    s.applicant
      ? [
          {
            ticketId: s.id,
            ticketNo: s.ticketNo,
            applicantId: s.applicant.id,
            code: s.applicant.applicantCode,
            name: `${s.applicant.firstName} ${s.applicant.lastName}`.trim(),
            mobile: s.applicant.mobile,
            dateOfBirth: s.applicant.dateOfBirth
              ? dobDay(s.applicant.dateOfBirth)
              : "",
            referName: s.applicant.introducerName ?? "",
          },
        ]
      : []
  )
}
