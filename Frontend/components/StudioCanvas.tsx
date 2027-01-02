"use client";

import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls, useGLTF, useTexture } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";

export interface StudioLayerVisual {
  key: string;
  mm: number;
  color: string;
  selected?: boolean;
  label?: string;
}

export interface StudioCanvasProps {
  lengthMm: number;
  widthMm: number;
  layers: StudioLayerVisual[];
  topColor: string;
  borderColor: string;
  bottomColor: string;
  exploded: boolean;
  explosion: number;
  cutaway: boolean;
  view: "perspective" | "top" | "front" | "side";
  autoRotate: boolean;
  onSelectLayer?: (index: number) => void;
}

class CanvasErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

const CAMERA_VIEWS: Record<StudioCanvasProps["view"], [number, number, number]> = {
  perspective: [3.2, 2.3, 3.6],
  top: [0, 4.8, 0.01],
  front: [0, 1.0, 4.6],
  side: [4.8, 1.0, 0],
};

function CameraRig({
  view,
  autoRotate,
}: {
  view: StudioCanvasProps["view"];
  autoRotate: boolean;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const targetPosRef = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    targetPosRef.current = new THREE.Vector3(...CAMERA_VIEWS[view]);
  }, [view]);

  useFrame((_, delta) => {
    const goal = targetPosRef.current;
    if (!goal) return;
    camera.position.lerp(goal, Math.min(1, delta * 5.5));
    if (camera.position.distanceTo(goal) < 0.02) {
      camera.position.copy(goal);
      targetPosRef.current = null;
    }
    controlsRef.current?.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      minDistance={1.8}
      maxDistance={8}
      maxPolarAngle={Math.PI / 1.92}
      autoRotate={autoRotate}
      autoRotateSpeed={1.2}
      onStart={() => {
        targetPosRef.current = null;
      }}
    />
  );
}

function GlbPart({
  src,
  position,
  scale,
  color,
  baseTexture,
  cutPlane,
  selected = false,
  onClick,
}: {
  src: string;
  position: [number, number, number];
  scale: [number, number, number];
  color: string;
  baseTexture: THREE.Texture;
  cutPlane: THREE.Plane | null;
  selected?: boolean;
  onClick?: () => void;
}) {
  const { scene } = useGLTF(src);

  const texture = useMemo(() => {
    const cloned = baseTexture.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(2, 2);
    cloned.colorSpace = THREE.SRGBColorSpace;
    cloned.needsUpdate = true;
    return cloned;
  }, [baseTexture]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  const material = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.82,
      metalness: 0.02,
      map: texture,
      emissive: selected ? new THREE.Color("#542033") : new THREE.Color("#000000"),
      emissiveIntensity: selected ? 0.22 : 0,
      clippingPlanes: cutPlane ? [cutPlane] : [],
      clipShadows: true,
      side: cutPlane ? THREE.DoubleSide : THREE.FrontSide,
    });
  }, [color, texture, selected, cutPlane]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.material = material;
      }
    });
    return clone;
  }, [scene, material]);

  return (
    <primitive
      object={model}
      position={position}
      scale={scale}
      onClick={
        onClick
          ? (e: { stopPropagation: () => void }) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
    />
  );
}

function MattressAssembly(props: StudioCanvasProps) {
  const knit = useTexture("/studio/knit.png");
  const foam = useTexture("/studio/foam.png");

  // GLB reference shape is 1.5 m wide × 2.0 m long × 0.1 m high.
  const scaleX = Math.max(0.5, props.widthMm / 1500);
  const scaleZ = Math.max(0.5, props.lengthMm / 2000);
  const totalMm = Math.max(50, props.layers.reduce((sum, l) => sum + l.mm, 0));
  const totalMeters = totalMm / 1000;
  const gap = props.exploded ? 0.09 * props.explosion : 0;

  const cutPlane = useMemo(
    () => (props.cutaway ? new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0.12) : null),
    [props.cutaway],
  );

  // Stack layer vertical centers bottom → top (matching props.layers order top → bottom).
  const layerPositions = useMemo(() => {
    const stackHeight = totalMeters + gap * Math.max(0, props.layers.length - 1);
    let topY = stackHeight / 2;
    return props.layers.map((layer) => {
      const h = Math.max(0.015, layer.mm / 1000);
      const center = topY - h / 2;
      topY -= h + gap;
      return { ...layer, h, center };
    });
  }, [props.layers, totalMeters, gap]);

  const halfStack = (totalMeters + gap * Math.max(0, props.layers.length - 1)) / 2;
  const coverOffset = props.exploded ? 0.12 * props.explosion : 0;
  const topCoverY = halfStack + 0.025 + coverOffset;
  const bottomCoverY = -halfStack - 0.025 - coverOffset;

  return (
    <group position={[0, 0.15, 0]} scale={[1.45, 1.45, 1.45]}>
      {/* Bottom cover (clipped in cutaway mode so it never pokes out!) */}
      <GlbPart
        src="/studio/bottom-cover.glb"
        position={[0, bottomCoverY, 0]}
        scale={[scaleX, 0.42, scaleZ]}
        color={props.bottomColor}
        baseTexture={knit}
        cutPlane={cutPlane}
      />

      {/* Side border (clipped in cutaway mode & hidden while exploded to reveal foam cleanly) */}
      {!props.exploded && (
        <GlbPart
          src="/studio/side-border.glb"
          position={[0, 0, 0]}
          scale={[scaleX * 1.005, Math.max(0.6, (totalMeters + 0.04) / 0.1), scaleZ * 1.005]}
          color={props.borderColor}
          baseTexture={knit}
          cutPlane={cutPlane}
        />
      )}

      {/* Exact foam layers from backend configuration */}
      {layerPositions.map((layer, idx) => (
        <GlbPart
          key={layer.key}
          src="/studio/foam-layer.glb"
          position={[0, layer.center, 0]}
          scale={[scaleX * 0.96, layer.h / 0.1, scaleZ * 0.96]}
          color={layer.color}
          baseTexture={foam}
          cutPlane={cutPlane}
          selected={layer.selected}
          onClick={props.onSelectLayer ? () => props.onSelectLayer?.(idx) : undefined}
        />
      ))}

      {/* Top cover */}
      <GlbPart
        src="/studio/top-cover.glb"
        position={[0, topCoverY, 0]}
        scale={[scaleX, 0.48, scaleZ]}
        color={props.topColor}
        baseTexture={knit}
        cutPlane={cutPlane}
      />
    </group>
  );
}

function LayerDiagramFallback({ layers, topColor, borderColor, bottomColor, onSelectLayer }: StudioCanvasProps) {
  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        gap: 6,
      }}
    >
      <small style={{ color: "var(--muted)", marginBottom: 6 }}>
        2D Layer Preview (WebGL unavailable)
      </small>
      <div
        style={{
          width: "80%",
          maxWidth: 340,
          height: 22,
          borderRadius: 8,
          background: topColor,
          border: "1px solid rgba(0,0,0,0.18)",
        }}
        title="Top cover"
      />
      {layers.map((l, i) => (
        <button
          key={l.key}
          type="button"
          onClick={() => onSelectLayer?.(i)}
          style={{
            width: "78%",
            maxWidth: 332,
            height: Math.max(24, Math.min(64, l.mm * 0.6)),
            borderRadius: 6,
            background: l.color,
            border: l.selected ? "2px solid #542033" : "1px solid rgba(0,0,0,0.18)",
            cursor: "pointer",
            fontSize: 12,
            fontWeight: 600,
            color: "#292123",
          }}
        >
          {l.label || `Layer ${i + 1}`} · {l.mm} mm
        </button>
      ))}
      <div
        style={{
          width: "80%",
          maxWidth: 340,
          height: 18,
          borderRadius: 8,
          background: bottomColor || borderColor,
          border: "1px solid rgba(0,0,0,0.18)",
        }}
        title="Bottom cover"
      />
    </div>
  );
}

export default function StudioCanvas(props: StudioCanvasProps) {
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) {
    return <LayerDiagramFallback {...props} />;
  }

  return (
    <CanvasErrorBoundary fallback={<LayerDiagramFallback {...props} />}>
      <div className="diy-studio-viewport">
        <Canvas
          shadows
          dpr={[1, 1.65]}
          camera={{ position: CAMERA_VIEWS.perspective, fov: 36 }}
          gl={{ antialias: true, alpha: true, localClippingEnabled: true }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const onLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            const onRestored = () => setContextLost(false);
            canvas.addEventListener("webglcontextlost", onLost);
            canvas.addEventListener("webglcontextrestored", onRestored);
          }}
        >
          <ambientLight intensity={0.95} />
          <hemisphereLight args={["#fff8ef", "#8b7f76", 0.7]} />
          <directionalLight position={[4, 6, 4]} intensity={1.7} castShadow />
          <directionalLight position={[-4, 3, -3]} intensity={0.65} />
          <Suspense fallback={null}>
            <MattressAssembly {...props} />
          </Suspense>
          <ContactShadows position={[0, -0.58, 0]} opacity={0.34} blur={2.4} scale={6} />
          <CameraRig view={props.view} autoRotate={props.autoRotate} />
        </Canvas>
        <span
          className="canvas-hint"
          style={{
            position: "absolute",
            left: 14,
            bottom: 12,
            background: "rgba(255,253,248,0.82)",
            color: "#292123",
            padding: "4px 10px",
            borderRadius: 999,
            fontWeight: 600,
          }}
        >
          Drag to rotate · Scroll to zoom
        </span>
      </div>
    </CanvasErrorBoundary>
  );
}

useGLTF.preload("/studio/top-cover.glb");
useGLTF.preload("/studio/bottom-cover.glb");
useGLTF.preload("/studio/side-border.glb");
useGLTF.preload("/studio/foam-layer.glb");
