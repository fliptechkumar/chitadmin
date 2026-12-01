import { NextResponse } from "next/server"

import { authorizeApi, denyOutsideBranch } from "@/lib/auth-server"
import { groupMembers } from "@/lib/birthdays-server"
import { prisma } from "@/lib/prisma"

const ADMIN_ROLES = ["SUPER_ADMIN", "CHIT_ADMIN"] as const

/** GET /api/birthdays/members?groupId= — a group's seated members and their details. */
export async function GET(request: Request) {
  const auth = await authorizeApi(ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const groupId = Number(new URL(request.url).searchParams.get("groupId"))
  if (!Number.isInteger(groupId) || groupId < 1) {
    return NextResponse.json(
      { errors: { form: "Choose a group" } },
      { status: 400 }
    )
  }

  const group = await prisma.chitGroup.findUnique({
    where: { id: groupId },
    select: { branchName: true },
  })
  if (!group)
    return NextResponse.json(
      { errors: { form: "Group not found" } },
      { status: 404 }
    )
  const denied = denyOutsideBranch(auth.user, group.branchName)
  if (denied) return denied

  return NextResponse.json(await groupMembers(groupId))
}
