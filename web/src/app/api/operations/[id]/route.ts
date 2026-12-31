import { userWho } from '@/lib/auth'
import { getOperation } from '@/lib/operations'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await userWho('view'))) return new Response(null, { status: 401 })
  const id = Number((await params).id)
  const found = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await getOperation(id) : null
  return found ? Response.json(found) : new Response(null, { status: 404 })
}
