import { NextResponse } from "next/server"

import { authorizeApi } from "@/lib/auth-server"
import { birthdaysOn, todayIst } from "@/lib/birthdays-server"

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

/**
 * GET /api/birthdays?day=yyyy-mm-dd
 *
 * Customers whose birthday falls on that day (today in India by default), in
 * the caller's branches.
 */
export async function GET(request: Request) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const asked = new URL(request.url).searchParams.get("day") ?? ""
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : todayIst()

  return NextResponse.json(await birthdaysOn(auth.user, day))
}
