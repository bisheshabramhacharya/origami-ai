import type { DisplayMesh, Vec3 } from '@origami/fold'
import type { Model } from './types'

const dot = (a: number[], b: Vec3) => a[0]! * b.x + a[1]! * b.y + a[2]! * b.z
const unit = (v: number[]) => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!)
  return v.map((x) => x / l)
}

/**
 * The finished model turned so it stands as a person would show it (display only). The Model's
 * `display.finished` directions go to: up to +z, forward to +x, so its left side is +y. The turn is
 * rigid; the result keeps the old box's centre in x and y and rests on z = 0. Without display data
 * the mesh comes back as it is.
 */
export function presentFinished(mesh: DisplayMesh, model: Model): DisplayMesh {
  const finished = model.display?.finished
  if (!finished) return mesh
  const up = unit(finished.up)
  const ahead = finished.forward
  const along = ahead[0] * up[0]! + ahead[1] * up[1]! + ahead[2] * up[2]!
  const forward = unit(ahead.map((x, i) => x - along * up[i]!))
  const left = [up[1]! * forward[2]! - up[2]! * forward[1]!, up[2]! * forward[0]! - up[0]! * forward[2]!, up[0]! * forward[1]! - up[1]! * forward[0]!]
  const turn = (p: Vec3): Vec3 => ({ x: dot(forward, p), y: dot(left, p), z: dot(up, p) })

  const turned = mesh.faces.flatMap((f) => f.points.map(turn))
  const min = (k: 'x' | 'y' | 'z') => Math.min(...turned.map((p) => p[k]))
  const max = (k: 'x' | 'y' | 'z') => Math.max(...turned.map((p) => p[k]))
  const shift = {
    x: (mesh.box.minX + mesh.box.maxX) / 2 - (min('x') + max('x')) / 2,
    y: (mesh.box.minY + mesh.box.maxY) / 2 - (min('y') + max('y')) / 2,
    z: -min('z'),
  }
  const place = (p: Vec3): Vec3 => {
    const q = turn(p)
    return { x: q.x + shift.x, y: q.y + shift.y, z: q.z + shift.z }
  }
  const faces = mesh.faces.map((f) => ({ ...f, points: f.points.map(place), flat: f.flat.map((p) => ({ ...p })), normal: turn(f.normal) }))
  const edges = mesh.edges.map((e) => ({ ...e, from: place(e.from), to: place(e.to) }))
  const all = faces.flatMap((f) => f.points)
  const box = {
    minX: Math.min(...all.map((p) => p.x)),
    minY: Math.min(...all.map((p) => p.y)),
    minZ: Math.min(...all.map((p) => p.z)),
    maxX: Math.max(...all.map((p) => p.x)),
    maxY: Math.max(...all.map((p) => p.y)),
    maxZ: Math.max(...all.map((p) => p.z)),
  }
  return { faces, edges, box }
}
