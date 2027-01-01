import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bookJacket, FOOT, type Extent } from './book-jacket.ts';
import type { ShelfBook } from './books.ts';
import { openSpread } from './open-spread.ts';
import { buildBook, COVERS, FRONT_PARTS, PAGE_BLOCK } from './scene.ts';
import { DEFAULT_SETTINGS } from './shelf-settings.ts';

const DEPTH = 0.6;
const HEAD_CAP = DEFAULT_SETTINGS.books.headCap;

const entryOf = (over: Partial<ShelfBook> = {}): ShelfBook => ({
  book: { id: 'jacket-probe', title: 'Probe', status: 'read', tags: [] },
  thickness: 0.1,
  height: 0.9,
  binding: 'hardback',
  colour: '#7a4a2a',
  cloth: '#27477a',
  faceOut: false,
  footprint: 0.1,
  coverWidth: DEPTH,
  ...over,
});

const build = (entry: ShelfBook): THREE.Mesh[] => {
  const group = buildBook(entry, DEPTH, COVERS, false, DEFAULT_SETTINGS);
  group.updateMatrixWorld(true);
  return group.children.filter((part): part is THREE.Mesh => part instanceof THREE.Mesh);
};

const extentOf = (...parts: readonly THREE.Object3D[]): Extent => {
  const box = new THREE.Box3();
  for (const part of parts) box.expandByObject(part, true);
  return [box.min.x, box.max.x, box.min.y, box.max.y, box.min.z, box.max.z];
};

/** Each edge, to within a rounding error. */
const near = (edges: readonly number[]): unknown[] =>
  edges.map((edge): unknown => expect.closeTo(edge, 6));

/** Whether two boxes share any inside. Faces that only touch do not count. */
const overlap = (a: Extent, b: Extent): boolean =>
  [0, 2, 4].every((i) => Math.min(a[i + 1]!, b[i + 1]!) - Math.max(a[i]!, b[i]!) > 1e-7);

const named = (parts: readonly THREE.Mesh[], name: string): THREE.Mesh =>
  parts.find((part) => part.name === name)!;

/** The two jacket meshes: the only parts with a geometry of their own. */
const jacketOf = (parts: readonly THREE.Mesh[]): THREE.Mesh[] => {
  const front = named(parts, 'front-jacket');
  return parts.filter((part) => part.material === front.material);
};

beforeEach(() => {
  // No 2D context, so the book builds under `node` with its flat fallbacks.
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  ['a normal hardback', entryOf()],
  ['a very thin hardback', entryOf({ thickness: 0.03, footprint: 0.03 })],
])('the jacket on %s', (_, entry) => {
  it('is exactly as thick and as deep as the book, and stops above the foot', () => {
    const jacket = jacketOf(build(entry));
    expect(jacket).toHaveLength(2);

    const [x0, x1, y0, y1, z0, z1] = extentOf(...jacket);
    expect(x1 - x0).toBeCloseTo(entry.thickness, 6);
    expect(z1 - z0).toBeCloseTo(DEPTH, 6);
    expect(y0).toBeCloseTo(-entry.height / 2 + FOOT, 6);
    expect(y1).toBeCloseTo(entry.height / 2 - HEAD_CAP * entry.thickness, 6);
  });

  it('cuts into neither the case nor the page block', () => {
    const parts = build(entry);
    const jacket = bookJacket(entry, DEPTH, HEAD_CAP)!;
    const inside = parts.filter(
      (part) => !jacketOf(parts).includes(part) && !(part.geometry instanceof THREE.PlaneGeometry),
    );
    // Two boards, two board tops, the spine strip, the head cap and the pages.
    expect(inside).toHaveLength(7);
    for (const part of inside) {
      for (const paper of [...jacket.front, ...jacket.rest]) {
        expect(overlap(extentOf(part), paper)).toBe(false);
      }
    }
  });

  it('leaves the inside of the front board on the face of the pages, under the left page', () => {
    const parts = build(entry);
    const inside = extentOf(named(parts, 'front-board'))[0];
    expect(inside).toBeCloseTo(extentOf(named(parts, PAGE_BLOCK))[1], 6);
    expect(inside).toBeGreaterThan(openSpread(entry, DEPTH, HEAD_CAP).leftOnBoard.x);
  });

  it('leaves nothing standing over the pages once its front has swung away', () => {
    const parts = build(entry);
    const still = jacketOf(parts).find((part) => part.name !== 'front-jacket')!;
    expect(extentOf(still)[1]).toBeLessThanOrEqual(extentOf(named(parts, PAGE_BLOCK))[1] + 1e-6);
  });

  it('carries the printed cover and spine on its outside', () => {
    const parts = build(entry);
    const jacket = extentOf(...jacketOf(parts));
    const cover = extentOf(named(parts, 'cover'));
    expect(cover[0]).toBeCloseTo(jacket[1], 6);
    expect(cover.slice(2)).toEqual(near(jacket.slice(2)));

    const spine = parts.find(
      (part) => part.geometry instanceof THREE.PlaneGeometry && part.name !== 'cover',
    )!;
    expect(extentOf(spine)).toEqual(near([...jacket.slice(0, 4), jacket[5], jacket[5]]));
  });
});

describe('what a book is drawn with', () => {
  const colourOf = (part: THREE.Mesh): string =>
    `#${(part.material as THREE.MeshStandardMaterial).color.getHexString()}`;

  it('a hardback is 11 parts, cloth under paper', () => {
    const parts = build(entryOf());
    expect(parts).toHaveLength(11);
    expect(colourOf(named(parts, 'front-board'))).toBe('#27477a');
    expect(colourOf(named(parts, 'front-jacket'))).toBe('#7a4a2a');
  });

  it('the front of the jacket swings with the front board', () => {
    expect(FRONT_PARTS).toContain('front-jacket');
  });

  it('a paperback is the 6 parts it always was, in size, place and colour', () => {
    const entry = entryOf({ binding: 'paperback' });
    expect(bookJacket(entry, DEPTH, HEAD_CAP)).toBeUndefined();

    const parts = build(entry).map((part) => ({
      scale: part.scale.toArray(),
      position: part.position.toArray(),
      colour: part.name === PAGE_BLOCK ? 'paper' : colourOf(part),
    }));
    const board = '#6f4326';
    const print = '#7a4a2a';
    expect(parts).toEqual([
      { scale: near([0.0013, 0.9, 0.6]), position: near([0.04935, 0, 0]), colour: board },
      { scale: near([0.0013, 0.9, 0.6]), position: near([-0.04935, 0, 0]), colour: board },
      { scale: near([0.0974, 0.9, 0.0013]), position: near([0, 0, 0.29935]), colour: board },
      { scale: near([0.0974, 0.9, 0.5987]), position: near([0, 0, -0.00065]), colour: 'paper' },
      { scale: near([0.6, 0.9, 1]), position: near([0.05, 0, 0]), colour: print },
      { scale: near([0.1, 0.9, 1]), position: near([0, 0, 0.3]), colour: print },
    ]);
  });
});
