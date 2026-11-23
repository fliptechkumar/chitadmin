"use client"

import { useCallback, useMemo, useState } from "react"
import { Edit2, Loader2, Plus, RefreshCw, Trash2, Trophy, UserX } from "lucide-react"

import Modal from "@/components/admin/modal"
import { Badge, toneFor } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { Field, Input, SearchInput, Select } from "@/components/ui/input"
import { Pagination } from "@/components/ui/pagination"
import { ProgressBar } from "@/components/ui/progress"
import { StatTile } from "@/components/ui/stat-card"
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table"
import { Toolbar } from "@/components/ui/toolbar"
import {
  EMPLOYEE_ROLES,
  type EmployeeErrors,
  type EmployeeRecord,
  type EmployeeRole,
  type EmployeesPayload,
  type EmployeeStatus,
} from "@/lib/employee-schema"
import { formatDay, inrCompact } from "@/lib/format"

type FormState = {
  name: string
  role: EmployeeRole
  branch: string
  phone: string
  email: string
  target: string
  joinedDate: string
  status: EmployeeStatus
}

const EMPTY_FORM: FormState = {
  name: "",
  role: "Agent",
  branch: "",
  phone: "",
  email: "",
  target: "",
  joinedDate: "",
  status: "active",
}

const FILTER_WIDTH = "w-full sm:w-auto sm:min-w-36"

function Performance({ collected, target }: { collected: number; target: number }) {
  if (!target) return <span className="text-xs text-muted-foreground">No target</span>
  const pct = Math.round((collected / target) * 100)
  return (
    <div className="flex items-center gap-2">
      <ProgressBar pct={Math.min(pct, 100)} className="w-24" />
      <span className="tnum text-xs font-semibold text-foreground">{pct}%</span>
    </div>
  )
}

export default function EmployeesTable({
  initial,
  branches,
}: {
  initial: EmployeesPayload
  branches: string[]
}) {
  const [payload, setPayload] = useState(initial)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState("")
  const [notice, setNotice] = useState("")

  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState("")
  const [branchFilter, setBranchFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("active")
  const [page, setPage] = useState(1)
  const [rowsPerPage, setRows] = useState(25)

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<EmployeeRecord | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<EmployeeErrors>({})
  const [saving, setSaving] = useState(false)

  const [deleting, setDeleting] = useState<EmployeeRecord | null>(null)
  const [removing, setRemoving] = useState(false)

  const { employees, routeCollected, month } = payload

  const reload = useCallback(async () => {
    setLoading(true)
    setLoadError("")
    try {
      const response = await fetch("/api/employees?all=1")
      if (!response.ok) throw new Error()
      setPayload(await response.json())
    } catch {
      setLoadError("Could not load employees. Try again.")
    } finally {
      setLoading(false)
    }
  }, [])

  const collectedBy = useCallback(
    (e: EmployeeRecord) =>
      e.routes.reduce((s, r) => s + (routeCollected[r.id] ?? 0), 0) + e.directCollected,
    [routeCollected]
  )

  const branchOptions = useMemo(
    () => [...new Set([...branches, ...employees.map((e) => e.branch)])].sort(),
    [branches, employees]
  )

  const hasFilters = Boolean(search || roleFilter || branchFilter || statusFilter !== "active")

  function handleClear() {
    setSearch("")
    setRoleFilter("")
    setBranchFilter("")
    setStatusFilter("active")
    setPage(1)
  }

  function openAdd() {
    setEditing(null)
    setErrors({})
    setForm({
      ...EMPTY_FORM,
      branch: branchFilter || (branches.length === 1 ? branches[0] : ""),
    })
    setShowForm(true)
  }

  function openEdit(e: EmployeeRecord) {
    setEditing(e)
    setErrors({})
    setForm({
      name: e.name,
      role: e.role,
      branch: e.branch,
      phone: e.phone,
      email: e.email,
      target: e.target ? String(e.target) : "",
      joinedDate: e.joinedDate,
      status: e.status,
    })
    setShowForm(true)
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  async function handleSubmit() {
    setSaving(true)
    setErrors({})
    try {
      const response = await fetch(editing ? `/api/employees/${editing.id}` : "/api/employees", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, target: form.target === "" ? 0 : Number(form.target) }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { errors?: EmployeeErrors } | null
        setErrors(body?.errors ?? { id: "Could not save. Try again." })
        return
      }
      setShowForm(false)
      setNotice(editing ? `Saved ${form.name}.` : `Added ${form.name}.`)
      await reload()
    } catch {
      setErrors({ id: "Could not save. Check the connection and try again." })
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    setRemoving(true)
    try {
      const response = await fetch(`/api/employees/${deleting.id}`, { method: "DELETE" })
      if (!response.ok) throw new Error()
      const result = (await response.json()) as { removed: boolean; deactivated: boolean }
      setNotice(
        result.removed
          ? `Removed ${deleting.name}.`
          : `${deleting.name} is on routes or applicants, so they were marked inactive instead.`
      )
      setDeleting(null)
      await reload()
    } catch {
      setNotice(`Could not remove ${deleting.name}. Try again.`)
      setDeleting(null)
    } finally {
      setRemoving(false)
    }
  }

  const filtered = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return employees.filter((e) => {
      if (roleFilter && e.role !== roleFilter) return false
      if (branchFilter && e.branch !== branchFilter) return false
      if (statusFilter && e.status !== statusFilter) return false
      if (!words.length) return true
      const hay = `${e.name} ${e.branch} ${e.phone} ${e.email} ${e.routes.map((r) => r.code).join(" ")}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [employees, search, roleFilter, branchFilter, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage)

  const stats = useMemo(() => {
    // Each route's cash once, however many of the shown staff share it.
    const routeIds = new Set(filtered.flatMap((e) => e.routes.map((r) => r.id)))
    const collected =
      [...routeIds].reduce((s, id) => s + (routeCollected[id] ?? 0), 0) +
      filtered.reduce((s, e) => s + e.directCollected, 0)
    return {
      total: filtered.length,
      onRoutes: filtered.filter((e) => e.routes.length > 0).length,
      target: filtered.reduce((s, e) => s + e.target, 0),
      collected,
    }
  }, [filtered, routeCollected])

  const topPerformer = useMemo(() => {
    let best: { e: EmployeeRecord; pct: number } | null = null
    for (const e of filtered) {
      if (!e.target || e.status !== "active") continue
      const pct = collectedBy(e) / e.target
      if (!best || pct > best.pct) best = { e, pct }
    }
    return best && best.pct > 0 ? best : null
  }, [filtered, collectedBy])

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile index={0} label="Staff" value={stats.total} />
        <StatTile index={1} label="On routes" value={stats.onRoutes} tone="success" />
        <StatTile index={2} label="Month target" value={stats.target} format={inrCompact} tone="brand" />
        <StatTile
          index={3}
          label={`Collected · ${month}`}
          value={stats.collected}
          format={inrCompact}
          tone="violet"
        />
      </div>

      {topPerformer && (
        <div className="reveal flex items-center gap-3 rounded-xl border border-success/25 bg-success-soft px-5 py-3">
          <Trophy className="h-5 w-5 shrink-0 text-success-soft-foreground" />
          <p className="text-sm text-foreground">
            <span className="font-semibold text-success-soft-foreground">Top performer: </span>
            {topPerformer.e.name} ({topPerformer.e.branch}) —{" "}
            <span className="tnum font-semibold">{Math.round(topPerformer.pct * 100)}%</span> of
            target in {month}
          </p>
        </div>
      )}

      <Toolbar
        showClear={hasFilters}
        onClear={handleClear}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
              <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              Refresh
            </Button>
            <Button size="sm" onClick={openAdd}>
              <Plus className="h-3.5 w-3.5" />
              Add employee
            </Button>
          </>
        }
      >
        <SearchInput
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search name, phone or route…"
          className="w-full sm:min-w-[220px] sm:flex-1"
          aria-label="Search employees"
        />
        <Select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value)
            setPage(1)
          }}
          wrapperClassName={FILTER_WIDTH}
          aria-label="Role"
        >
          <option value="">All roles</option>
          {EMPLOYEE_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
        {branchOptions.length > 1 && (
          <Select
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value)
              setPage(1)
            }}
            wrapperClassName={FILTER_WIDTH}
            aria-label="Branch"
          >
            <option value="">All branches</option>
            {branchOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        )}
        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(1)
          }}
          wrapperClassName={FILTER_WIDTH}
          aria-label="Status"
        >
          <option value="">All status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </Select>
      </Toolbar>

      {(loadError || notice) && (
        <p
          className={
            loadError
              ? "animate-scale-in rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger-soft-foreground"
              : "animate-scale-in rounded-lg bg-success-soft px-3 py-2 text-sm font-medium text-success-soft-foreground"
          }
          role="status"
        >
          {loadError || notice}
        </p>
      )}

      <Card className="reveal overflow-hidden">
        <CardHeader>
          <CardTitle>
            Employee list
            <span className="tnum ml-2 text-xs font-normal text-muted-foreground">
              {filtered.length} records
            </span>
          </CardTitle>
        </CardHeader>

        <TableWrap>
          <Table>
            <THead>
              <tr>
                <TH className="w-12">#</TH>
                <TH>Name</TH>
                <TH>Role</TH>
                <TH>Branch</TH>
                <TH>Phone</TH>
                <TH>Routes</TH>
                <TH className="text-right">Target</TH>
                <TH className="text-right">Collected</TH>
                <TH>Performance</TH>
                <TH>Status</TH>
                <TH className="w-20" />
              </tr>
            </THead>
            <TBody key={`${safePage}-${filtered.length}`}>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={11}>
                    <EmptyState
                      icon={<UserX className="h-5 w-5" />}
                      title="No employees found"
                      description={
                        hasFilters
                          ? "Try relaxing the filters above."
                          : "Add your first staff member to get started."
                      }
                      action={
                        hasFilters ? (
                          <Button variant="outline" size="sm" onClick={handleClear}>
                            Clear filters
                          </Button>
                        ) : (
                          <Button size="sm" onClick={openAdd}>
                            <Plus className="h-3.5 w-3.5" />
                            Add employee
                          </Button>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                pageRows.map((e, idx) => {
                  const collected = collectedBy(e)
                  return (
                    <TR key={e.id} index={idx} className="group">
                      <TD className="tnum">{(safePage - 1) * rowsPerPage + idx + 1}</TD>
                      <TD>
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-soft text-xs font-bold uppercase text-violet-soft-foreground">
                            {e.name.slice(0, 2)}
                          </span>
                          <div className="min-w-0">
                            <div className="font-medium text-foreground">{e.name}</div>
                            {(e.email || e.joinedDate) && (
                              <div className="truncate text-xs text-muted-foreground">
                                {e.email}
                                {e.email && e.joinedDate && " · "}
                                {e.joinedDate && `Joined ${formatDay(e.joinedDate)}`}
                              </div>
                            )}
                          </div>
                        </div>
                      </TD>
                      <TD>
                        <Badge tone={toneFor(e.role)}>{e.role}</Badge>
                      </TD>
                      <TD>{e.branch}</TD>
                      <TD className="tnum">{e.phone || <span className="text-muted-foreground">—</span>}</TD>
                      <TD>
                        {e.routes.length || e.inchargeOf.length ? (
                          <div
                            className="flex w-max max-w-64 flex-wrap gap-1"
                            title={[
                              e.routes.length && `Collects on ${e.routes.map((r) => r.code).join(", ")}`,
                              e.inchargeOf.length && `Incharge of ${e.inchargeOf.map((r) => r.code).join(", ")}`,
                            ]
                              .filter(Boolean)
                              .join("\n")}
                          >
                            {e.routes.slice(0, 3).map((r) => (
                              <Badge key={r.id} className="normal-case">
                                {r.code}
                              </Badge>
                            ))}
                            {e.routes.length > 3 && (
                              <Badge className="normal-case">+{e.routes.length - 3} more</Badge>
                            )}
                            {e.inchargeOf.length > 0 && (
                              <Badge tone="violet" className="normal-case">
                                Incharge · {e.inchargeOf.length}
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TD>
                      <TD className="tnum text-right font-medium text-foreground">
                        {e.target ? inrCompact(e.target) : "—"}
                      </TD>
                      <TD className="tnum text-right font-medium text-foreground">
                        {collected ? inrCompact(collected) : "—"}
                      </TD>
                      <TD>
                        <Performance collected={collected} target={e.target} />
                      </TD>
                      <TD>
                        <Badge tone={toneFor(e.status)} dot>
                          {e.status}
                        </Badge>
                      </TD>
                      <TD>
                        <div className="flex items-center gap-1 opacity-60 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => openEdit(e)}
                            aria-label={`Edit ${e.name}`}
                          >
                            <Edit2 />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => setDeleting(e)}
                            aria-label={`Remove ${e.name}`}
                            className="hover:bg-danger-soft hover:text-danger-soft-foreground"
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  )
                })
              )}
            </TBody>
          </Table>
        </TableWrap>

        <Pagination
          page={safePage}
          totalPages={totalPages}
          totalRows={filtered.length}
          rowsPerPage={rowsPerPage}
          onPageChange={setPage}
          onRowsChange={(r) => {
            setRows(r)
            setPage(1)
          }}
        />
      </Card>

      <Modal
        open={showForm}
        onClose={() => !saving && setShowForm(false)}
        title={editing ? "Edit employee" : "Add employee"}
        description={editing ? `Updating ${editing.name}` : "Create a new staff record."}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowForm(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmit} disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editing ? "Save changes" : "Add employee"}
            </Button>
          </>
        }
      >
        {errors.id && (
          <p className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger-soft-foreground">
            {errors.id}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name *" error={errors.name}>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Suresh Kumar" />
          </Field>
          <Field label="Mobile" error={errors.phone}>
            <Input
              type="tel"
              inputMode="numeric"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
              placeholder="9876543001"
            />
          </Field>
          <Field label="Email" error={errors.email}>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              placeholder="name@example.com"
            />
          </Field>
          <Field label="Branch *" error={errors.branch}>
            <Select value={form.branch} onChange={(e) => set("branch", e.target.value)}>
              <option value="">Choose branch</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              {form.branch && !branches.includes(form.branch) && (
                <option value={form.branch}>{form.branch}</option>
              )}
            </Select>
          </Field>
          <Field label="Role *" error={errors.role}>
            <Select value={form.role} onChange={(e) => set("role", e.target.value as EmployeeRole)}>
              {EMPLOYEE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Monthly target (₹)" error={errors.target} hint="Leave blank for none">
            <Input
              type="number"
              min={0}
              step={1000}
              value={form.target}
              onChange={(e) => set("target", e.target.value)}
              placeholder="200000"
            />
          </Field>
          <Field label="Joined on" error={errors.joinedDate}>
            <Input type="date" value={form.joinedDate} onChange={(e) => set("joinedDate", e.target.value)} />
          </Field>
          <Field label="Status" error={errors.status}>
            <Select value={form.status} onChange={(e) => set("status", e.target.value as EmployeeStatus)}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={deleting !== null}
        size="sm"
        title="Remove employee"
        onClose={() => !removing && setDeleting(null)}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDeleting(null)} disabled={removing}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={confirmDelete} disabled={removing}>
              {removing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Remove
            </Button>
          </>
        }
      >
        {deleting && (
          <p className="text-sm text-muted-foreground">
            {deleting.routes.length + deleting.inchargeOf.length + deleting.applicants > 0 ? (
              <>
                <span className="font-semibold text-foreground">{deleting.name}</span> is on{" "}
                {[
                  deleting.routes.length + deleting.inchargeOf.length > 0 &&
                    `${deleting.routes.length + deleting.inchargeOf.length} route(s)`,
                  deleting.applicants > 0 && `${deleting.applicants} applicant(s)`,
                ]
                  .filter(Boolean)
                  .join(" and ")}
                , so they will be marked <span className="font-semibold text-foreground">inactive</span>{" "}
                instead of removed. Those records keep their name.
              </>
            ) : (
              <>
                Remove <span className="font-semibold text-foreground">{deleting.name}</span> from the
                staff list? This cannot be undone.
              </>
            )}
          </p>
        )}
      </Modal>
    </div>
  )
}
