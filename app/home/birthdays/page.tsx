import BirthdaysView from "@/components/admin/birthdays-view"
import { requireRole } from "@/lib/auth-server"
import { birthdaysOn, todayIst } from "@/lib/birthdays-server"
import { getCompany } from "@/lib/company"
import { prisma } from "@/lib/prisma"
import { branchScope } from "@/lib/rbac"

export const metadata = { title: "Birthdays" }

export const dynamic = "force-dynamic"

export default async function BirthdaysPage() {
  const user = await requireRole(["SUPER_ADMIN", "CHIT_ADMIN"])
  const today = todayIst()

  const [initial, groups, company] = await Promise.all([
    birthdaysOn(user, today),
    prisma.chitGroup.findMany({
      where: branchScope(user, "branchName"),
      select: { id: true, group: true, branchName: true },
      orderBy: [{ branchName: "asc" }, { group: "asc" }],
    }),
    getCompany(),
  ])
  const branches = [...new Set(groups.map((g) => g.branchName))]

  return (
    <div className="space-y-5">
      <div className="reveal" style={{ "--i": 0 } as React.CSSProperties}>
        <h2 className="text-lg font-semibold tracking-tight">Birthdays</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Wish today&apos;s customers on WhatsApp, and fill in dates of birth
          group by group.
        </p>
      </div>

      <BirthdaysView
        initial={initial}
        today={today}
        groups={groups}
        branches={branches}
        company={{
          name: company.name,
          phone: company.phone,
          logo: company.logo,
        }}
      />
    </div>
  )
}
