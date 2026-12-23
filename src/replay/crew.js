// v3 has rounded world coordinates and no seat IDs. Confirm a fixed seat
// in vehicle coordinates over several moving frames, including turns.
export function crewTracker() {
  let tracks = new Map()
  const frames = []

  function record(objects) {
    const i = frames.length
    frames.push(new Map())
    const vehicles = [...objects.values()].filter(o => o.kind === 'V' && o.type !== 'airdrop')
    const next = new Map()
    for (const p of objects.values()) {
      if (p.kind !== 'P') continue
      for (const v of vehicles) {
        const dx = p.x - v.x, dz = p.z - v.z
        const large = v.type.endsWith('_helicopter')
        if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue
        const angle = v.yaw * Math.PI / 180
        const side = dx * Math.cos(angle) + dz * Math.sin(angle)
        const along = dz * Math.cos(angle) - dx * Math.sin(angle)
        if (Math.abs(side) > (large ? 3 : 2) || Math.abs(along) > (large ? 9 : 4.5)) continue

        const key = p.key + '/' + v.key
        let track = tracks.get(key)
        if (!track || track.type !== v.type || Math.hypot(side-track.side, along-track.along) > 1.65) {
          track = { type: v.type, side, along, start: i, x: v.x, z: v.z, moves: 0 }
        } else {
          const weight = 1 / Math.min(12, i - track.start + 1)
          track.side += (side - track.side) * weight
          track.along += (along - track.along) * weight
          if (v.x !== track.lastX || v.z !== track.lastZ) track.moves++
        }
        next.set(key, track)
        track.lastX = v.x
        track.lastZ = v.z
        let from = i
        if (!track.confirmed) {
          if (track.moves < 3 || Math.hypot(v.x-track.x, v.z-track.z) < 7) continue
          track.confirmed = true
          // Limit backfill so a long wait next to a parked vehicle stays visible.
          from = Math.max(track.start, i - 6)
        }
        for (let j = from; j <= i; j++) {
          const seats = frames[j]
          // Ambiguous convoy matches should leave the player visible.
          seats.set(p.key, seats.has(p.key) ? null : v.key)
        }
      }
    }
    tracks = next
  }

  return { record, frames }
}

export function nameGrid(count) {
  const columns = count <= 2 ? 1 : count <= 6 ? 2 : Math.ceil(Math.sqrt(count))
  return { columns, rows: Math.ceil(count / columns) }
}
