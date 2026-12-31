import type { Box, Point } from '@/lib/types'

/** A saved picture with the zone and the person's box drawn on top. The picture itself is never altered. */
export function Picture({ src, alt, box, zone }: { src: string; alt: string; box?: Box; zone: Point[] }) {
  return (
    <div className="relative aspect-video overflow-hidden rounded-md bg-raised">
      {/* eslint-disable-next-line @next/next/no-img-element -- private evidence must skip the image cache */}
      <img src={src} alt={alt} className="size-full object-cover" />
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
        <ZoneShape zone={zone} />
        {box && (
          <rect
            x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]}
            fill="none" stroke="#ff5236" strokeWidth="2.5" vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    </div>
  )
}

export function ZoneShape({ zone }: { zone: Point[] }) {
  return (
    <polygon
      points={zone.map((p) => p.join(',')).join(' ')}
      fill="#f7c600" fillOpacity="0.14" stroke="#f7c600" strokeWidth="2.5" vectorEffect="non-scaling-stroke"
    />
  )
}
