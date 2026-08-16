import { describe, expect, it } from 'bun:test'
import { extractLevels, levelBaseElevation } from '../core/wall-model'
import { computeLevel } from './compute'

/**
 * A roof segment normally lives on its OWN level above the one the framing
 * node sits on. `extractRoofs` composes transforms only up to the level it is
 * asked about, so those coordinates are local to the ROOF's level — while the
 * members it produces are rendered in the framing node's level frame.
 *
 * Reported from a real 4-storey scene: the framing node sat on level 2 and the
 * roof on level 3, so the whole roof framed 2.5 m low — visibly sunk into the
 * floor slab.
 */

type Nodes = Record<string, Record<string, unknown>>

const STOREY = 2.5

function scene(framingLevelOrdinal: number): { nodes: Nodes; framingId: string } {
  const nodes: Nodes = {
    building_1: { id: 'building_1', type: 'building', children: [], parentId: null },
  }
  // Four storeys: 0/1/2 are living levels, 3 carries the roof.
  for (let i = 0; i <= 3; i += 1) {
    nodes[`level_${i}`] = {
      id: `level_${i}`,
      type: 'level',
      level: i,
      height: STOREY,
      baseElevation: 0,
      parentId: 'building_1',
      children: [],
    }
  }
  // A square of walls on the framing node's level so the roof has something
  // to bear on (frameRoofs takes the wall list).
  const pts: [number, number][] = [
    [0, 0],
    [8, 0],
    [8, 8],
    [0, 8],
  ]
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i] as [number, number]
    const b = pts[(i + 1) % pts.length] as [number, number]
    nodes[`wall_${i}`] = {
      id: `wall_${i}`,
      type: 'wall',
      parentId: `level_${framingLevelOrdinal}`,
      start: [a[0], a[1]],
      end: [b[0], b[1]],
      height: STOREY,
      thickness: 0.14,
      children: [],
    }
  }
  nodes.roof_1 = {
    id: 'roof_1',
    type: 'roof',
    parentId: 'level_3',
    position: [0, 0, 0],
    rotation: 0,
    children: ['rseg_1'],
  }
  nodes.rseg_1 = {
    id: 'rseg_1',
    type: 'roof-segment',
    parentId: 'roof_1',
    position: [4, 0, 4],
    rotation: 0,
    roofType: 'gable',
    width: 8,
    depth: 8,
    pitch: 30,
    overhang: 0.3,
    wallHeight: 0.5,
    children: [],
  }
  const framingId = 'bones_1'
  nodes[framingId] = {
    id: framingId,
    type: 'bones:framing',
    parentId: `level_${framingLevelOrdinal}`,
    children: [],
  }
  return { nodes, framingId }
}

const config = (parentId: string) =>
  ({
    id: 'bones_1',
    type: 'bones:framing',
    parentId,
    detail: '300',
    studSpacingIn: 16,
    jurisdiction: 'INTL',
    showWallFraming: false,
    showFloor: false,
    showRoof: true,
    showFoundation: false,
    showElectrical: false,
    showPlumbing: false,
    showHvac: false,
    // biome-ignore lint/suspicious/noExplicitAny: test fixture stands in for the node schema
  }) as any

const roofY = (nodes: Nodes, parentId: string): number[] => {
  const { members } = computeLevel(nodes as never, config(parentId))
  return members.map((m) => m.position[1])
}

describe('roof framing across storeys', () => {
  it('lifts a roof found on a higher level by the storey delta', () => {
    const { nodes } = scene(2)
    const ys = roofY(nodes, 'level_2')
    expect(ys.length).toBeGreaterThan(0)
    // Level 2 sits at 5.0 m and the roof level at 7.5 m, so every member must
    // land at or above that 2.5 m delta in level-2-local space. Before the
    // fix these clustered around 0 — a full storey low, inside the floor.
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(STOREY - 0.01)
  })

  it('leaves a roof on the framing node own level untouched', () => {
    const { nodes } = scene(3)
    // Framing node on the roof level: delta is zero, nothing shifts.
    const ys = roofY(nodes, 'level_3')
    expect(ys.length).toBeGreaterThan(0)
    expect(Math.min(...ys)).toBeLessThan(STOREY)
  })

  it('stacks storey elevations the way the host storey service does', () => {
    const { nodes } = scene(2)
    const levels = extractLevels(nodes as never)
    expect(levelBaseElevation(levels, 'level_0')).toBeCloseTo(0, 5)
    expect(levelBaseElevation(levels, 'level_2')).toBeCloseTo(5, 5)
    expect(levelBaseElevation(levels, 'level_3')).toBeCloseTo(7.5, 5)
  })

  it('honours a per-level baseElevation offset', () => {
    const { nodes } = scene(2)
    ;(nodes.level_3 as Record<string, unknown>).baseElevation = 0.4
    const levels = extractLevels(nodes as never)
    expect(levelBaseElevation(levels, 'level_3')).toBeCloseTo(7.9, 5)
  })
})
