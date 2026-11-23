import { fail, failWith, requireAuction, respondWithDetail } from "@/lib/auction-api"
import { leaveHall, markPrized, unmarkPrized } from "@/lib/auction-hall"

type Context = { params: Promise<{ id: string; entryId: string }> }

/**
 * DELETE /api/auctions/{id}/hall/{entryId}
 *
 * Takes a member back off this month's auction.
 */
export async function DELETE(_request: Request, { params }: Context) {
  const { id, entryId } = await params

  const access = await requireAuction(id)
  if (!access.ok) return access.response

  const entry = Number(entryId)
  if (!Number.isInteger(entry)) return fail("Invalid hall entry", 400)

  const problem = await leaveHall(access.detail.id, entry)
  if (problem) return failWith(problem)

  return respondWithDetail(access.detail.id)
}

/**
 * PATCH /api/auctions/{id}/hall/{entryId}
 *
 * { prized: true, prizeAmount?: number } marks the member as having taken the
 * pot this round (or updates the amount); { prized: false } takes it back.
 * A blank amount is allowed: the prized list then shows the chit interval's.
 */
export async function PATCH(request: Request, { params }: Context) {
  const { id, entryId } = await params

  const access = await requireAuction(id)
  if (!access.ok) return access.response

  const entry = Number(entryId)
  if (!Number.isInteger(entry)) return fail("Invalid hall entry", 400)

  const body = (await request.json().catch(() => null)) as {
    prized?: unknown
    prizeAmount?: unknown
  } | null
  if (typeof body?.prized !== "boolean") return fail("Say whether the member is prized.", 400)

  let problem
  if (body.prized) {
    const raw = body.prizeAmount
    const amount = raw === null || raw === undefined || raw === "" ? null : Number(raw)
    if (amount !== null && (!Number.isInteger(amount) || amount <= 0 || amount > access.detail.groupValue)) {
      return fail("Enter the prize amount in whole rupees, up to the chit value.", 400)
    }
    problem = await markPrized(access.detail.id, entry, amount)
  } else {
    problem = await unmarkPrized(access.detail.id, entry)
  }
  if (problem) return failWith(problem)

  return respondWithDetail(access.detail.id)
}
