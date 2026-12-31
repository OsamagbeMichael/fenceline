import { notFound } from 'next/navigation'
import { requireCan } from '@/lib/auth'
import { Measure } from './Measure'

/** A check for developers: how well does the AI find a person from the air? Results are in the README. */
export default async function MeasurePage() {
  if (process.env.NODE_ENV === 'production') notFound()
  await requireCan('dispatch')
  return <Measure />
}
