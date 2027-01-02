import * as THREE from 'three';

/** The line of three's shader that reads what the ambient light reflects, and the one that reads nothing. */
const REFLECTS =
  'vec3 radiance = getIndirectLightRadiance( reflect( - geometryViewDir, radianceNormal ), radianceNormal, material.roughness );';
const PLAIN = 'vec3 radiance = vec3( 0.0 );';

/**
 * Keeps an `AmbientLight` a flat fill, as it was before three 0.188.
 *
 * Since 0.188 a standard material also **reflects** the ambient light, as if it were a room of that
 * colour. At a shallow angle that lays a grey film over the bookcase's inner sides and the undersides
 * of its planks. three has no setting for it, on the light or on the material, so the line is changed in
 * three's own shader chunk, which every program is put together from when it is compiled. Call it
 * before the first frame.
 */
export function keepAmbientFlat(
  chunks: { lights_fragment_begin: string } = THREE.ShaderChunk,
): void {
  chunks.lights_fragment_begin = chunks.lights_fragment_begin.replace(REFLECTS, PLAIN);
}
