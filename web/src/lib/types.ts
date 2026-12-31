export type Role = 'commissioner' | 'commander' | 'operator' | 'officer' | 'analyst'
export type User = { id: number; name: string; role: Role; unitId: string | null }

/** x and y run from 0 to 1 across and down the picture, so they fit any screen size. */
export type Point = [number, number]
export type Box = [number, number, number, number]

export type Status = 'sent' | 'acknowledged' | 'dispatched' | 'arrived' | 'closed'
export type Priority = 'low' | 'medium' | 'high'
export type Kind =
  | 'intrusion' | 'kidnapping' | 'banditry' | 'robbery' | 'farm' | 'road' | 'gang' | 'vehicle' | 'other'
export type Source = 'camera' | 'tip' | 'pin' | 'patrol' | 'vehicle'
export type Agency = 'Police' | 'Civil Defence' | 'Community Watch' | 'Emergency'

export type Camera = {
  id: string; name: string; zone: Point[]; practice: boolean
  lat: number | null; lng: number | null // null until someone places the camera on the map
}

export type Alert = {
  id: number
  cameraId: string
  camera: string
  label: string
  box: Box
  zone: Point[]
  createdAt: string
}

export type Incident = {
  id: number
  reference: string
  status: Status
  outcome: string | null
  createdAt: string
  source: Source
  kind: Kind
  priority: Priority
  agency: Agency
  summary: string | null
  state: string | null
  lga: string | null
  lat: number | null
  lng: number | null
  unitId: string | null
  unit: string | null
  practice: boolean
  operationId: number | null
  operation: string | null
  // Only when a camera raised it:
  alertId: number | null
  cameraId: string | null
  camera: string | null
  label: string | null
  box: Box | null
  zone: Point[] | null
  seenAt: string | null
  // Public reports joined to it. See lib/confidence.ts.
  phones: number
  unsigned: number
  /** Nobody gave a position, so lat and lng are only the middle of the area. */
  guessed: boolean
}

export type LogEntry = { id: number; name: string; action: string; detail: string | null; at: string }

export type Unit = {
  id: string; name: string; agency: Agency; kind: 'patrol' | 'drone' | 'ambulance' | 'fire'
  lat: number; lng: number; seenAt: string; practice: boolean
  operationId: number | null
  incident: string | null // the open incident it is working on, or "In the air" for a drone. Empty means free
}

export type TipKind = Kind | 'danger'
export type Channel = 'web' | 'phone' | 'sms' | 'whatsapp'
export type Tip = {
  id: number; code: string; channel: Channel; kind: TipKind; state: string; lga: string | null
  body: string; score: number; reasons: string[]; status: 'new' | 'verified' | 'promoted' | 'dismissed'
  incident: string | null; practice: boolean; createdAt: string
  lat: number | null; lng: number | null // only when the sender shared a position
  match: { id: number; reference: string } | null // an open incident that may be the same event
}
export type JoinedTip = Pick<Tip, 'id' | 'channel' | 'body' | 'createdAt'>

export type Sighting = { place: string; lat: number; lng: number; seenAt: string }
export type Vehicle = {
  id: number; plate: string; description: string; reason: string; expiresAt: string; practice: boolean
  sightings: Sighting[]
  handovers: { id: number; from: string; to: string; status: 'approved' | 'accepted' }[]
  crossing: { from: string; to: string; km: number } | null // where it seems to be heading
}
