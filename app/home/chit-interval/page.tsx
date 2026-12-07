import ChitIntervalEditor from "@/components/admin/chit-interval-editor"
import { requireRole } from "@/lib/auth-server"
import { listIntervals, listSchemes } from "@/lib/chit-interval-server"

export const metadata = { title: "Chit interval" }

export const dynamic = "force-dynamic"

export default async function ChitIntervalPage() {
  await requireRole(["SUPER_ADMIN"])
  const [schemes, intervals] = await Promise.all([listSchemes(), listIntervals()])
  return <ChitIntervalEditor schemes={schemes} intervals={intervals} />
}
