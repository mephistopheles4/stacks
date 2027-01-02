import * as THREE from 'three';
import { expect, it } from 'vitest';
import { keepAmbientFlat } from './ambient-reflection.ts';

it('takes the ambient reflection out of the shader the installed three ships', () => {
  const chunks = { lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin };
  const reflects = /vec3 radiance = getIndirectLightRadiance\(/;
  // If a three upgrade rewords the line, the change finds nothing to change and nothing else says so.
  expect(chunks.lights_fragment_begin).toMatch(reflects);

  keepAmbientFlat(chunks);
  expect(chunks.lights_fragment_begin).not.toMatch(reflects);
  expect(chunks.lights_fragment_begin).toContain('vec3 radiance = vec3( 0.0 );');
});
