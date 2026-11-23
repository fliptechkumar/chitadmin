import EmployeesTable from "@/components/admin/employees-table"
import { requireRole } from "@/lib/auth-server"
import { employeeBranches, loadEmployees } from "@/lib/employees-server"

export const metadata = { title: "Employees" }

export const dynamic = "force-dynamic"

export default async function EmployeesPage() {
  const user = await requireRole(["SUPER_ADMIN", "CHIT_ADMIN"])
  const [initial, branches] = await Promise.all([loadEmployees(user), employeeBranches(user)])

  return <EmployeesTable initial={initial} branches={branches} />
}
