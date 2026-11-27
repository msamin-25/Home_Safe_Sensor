/**
 * Rotatable 3D exploded view of the enclosure, loaded from the STLs that
 * hardware/enclosure/enclosure.py generates (copied to /models by
 * `make enclosure`). Click a part to select it. Keyboard users get the same
 * via the parts list and the rotate/reset buttons outside the canvas.
 */
import { OrbitControls } from '@react-three/drei';
import { Canvas, useLoader, type ThreeEvent } from '@react-three/fiber';
import { Suspense, forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import type { BufferGeometry } from 'three';

export interface ManifestPart {
  id: string;
  file: string;
  color: string;
  explode: [number, number, number];
  bom: string[];
  label: string;
  role: string;
  bbox_mm: [number, number, number];
}

export interface Manifest {
  units: string;
  params: Record<string, number>;
  parts: ManifestPart[];
}

export interface ViewerHandle {
  rotate: (deg: number) => void;
  reset: () => void;
}

const MM = 0.1; // scene units are centimetres

function Parts({ manifest, explode, selected, onSelect }: { manifest: Manifest; explode: number; selected: string | null; onSelect: (id: string) => void }) {
  const urls = manifest.parts.map((p) => `/models/${p.file}`);
  const geoms = useLoader(STLLoader, urls) as BufferGeometry[];
  const height = manifest.params.height ?? 26;
  return (
    // CAD is Z-up; three.js is Y-up. Centre the device on the origin.
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, -height * MM * 0.5, 0]} scale={MM}>
      {manifest.parts.map((p, i) => {
        const isSel = selected === p.id;
        const dim = selected !== null && !isSel;
        return (
          <mesh
            key={p.id}
            geometry={geoms[i]}
            position={[p.explode[0] * explode, p.explode[1] * explode, p.explode[2] * explode]}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onSelect(p.id);
            }}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => (document.body.style.cursor = '')}
          >
            <meshStandardMaterial
              color={p.color}
              roughness={0.55}
              metalness={p.id === 'sensor' ? 0.6 : 0.05}
              emissive={isSel ? '#1f5f5b' : '#000000'}
              emissiveIntensity={isSel ? 0.35 : 0}
              transparent={dim || p.id === 'shell'}
              opacity={dim ? 0.25 : p.id === 'shell' && explode < 0.15 ? 1 : p.id === 'shell' ? 0.92 : 1}
            />
          </mesh>
        );
      })}
    </group>
  );
}

export const Viewer3D = forwardRef<ViewerHandle, { manifest: Manifest; explode: number; selected: string | null; onSelect: (id: string | null) => void }>(function Viewer3D(
  { manifest, explode, selected, onSelect },
  ref,
) {
  const controls = useRef<OrbitControlsImpl | null>(null);
  const reduce = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);

  useImperativeHandle(ref, () => ({
    rotate: (deg: number) => {
      const c = controls.current;
      if (!c) return;
      c.setAzimuthalAngle(c.getAzimuthalAngle() + (deg * Math.PI) / 180);
      c.update();
    },
    reset: () => controls.current?.reset(),
  }));

  return (
    <Canvas
      camera={{ position: [11, -7, -19], fov: 38, near: 0.1, far: 200 }}
      dpr={[1, 2]}
      onPointerMissed={() => onSelect(null)}
      aria-label="3D model of the StillHot device. Use the parts list to select parts."
      role="img"
    >
      <color attach="background" args={['#ece5d9']} />
      <ambientLight intensity={0.65} />
      <directionalLight position={[8, 12, 10]} intensity={1.3} />
      <directionalLight position={[-6, -8, -4]} intensity={0.45} />
      <Suspense fallback={null}>
        <Parts manifest={manifest} explode={explode} selected={selected} onSelect={(id) => onSelect(id)} />
      </Suspense>
      <OrbitControls ref={controls} makeDefault enableDamping={!reduce} minDistance={6} maxDistance={40} />
    </Canvas>
  );
});
