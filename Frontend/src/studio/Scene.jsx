import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, Suspense } from 'react';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { weltGeometry, quiltGeometry, stitchMap } from './upholstery';
import { height, layout, swatch } from './model';
import { resolveMediaUrl } from '../lib/format';

const base = '/studio/';
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => motionPreference.matches;
const clip = [new T.Plane(new T.Vector3(0, 0, -1), 0.14)];
const vec = new T.Vector3();
function Rig({ fit, action, under, labels, anchors }) {
  const { camera, gl, size, invalidate, setDpr } = useThree();
  const controls = useRef();
  const motion = useRef(false);
  const fitZoom = Math.min(size.width / fit[0], size.height / fit[1]);
  const zoom = useRef(1);
  useEffect(() => {
    const c = (controls.current = new OrbitControls(camera, gl.domElement));
    c.enablePan = false;
    c.enableDamping = !reduced();
    c.dampingFactor = 0.15;
    c.zoomSpeed = 0.7;
    c.addEventListener('change', invalidate);
    c.addEventListener('end', () => {
      zoom.current = camera.zoom / fitZoom;
    });
    return () => c.dispose();
  }, [camera, gl, invalidate, fitZoom]);
  useEffect(() => {
    const c = controls.current;
    c.minZoom = fitZoom * 0.5;
    c.maxZoom = fitZoom * 4;
    camera.zoom = fitZoom * zoom.current;
    camera.updateProjectionMatrix();
    c.update();
    invalidate();
  }, [fitZoom, camera, invalidate]);
  useEffect(() => {
    const c = controls.current;
    camera.position.set(3, under ? -2.35 : 1.85, 4.4);
    camera.lookAt(0, 0, 0);
    c.update();
    invalidate();
  }, [under, camera, invalidate]);
  useEffect(() => {
    const c = controls.current;
    switch (action.type) {
      case 'reset':
        camera.position.set(3, under ? -2.35 : 1.85, 4.4);
        camera.zoom = c.minZoom * 2;
        motion.current = false;
        break;
      case 'spin':
        clearTimeout(idleTimer.current);
        motion.current = !motion.current;
        break;
      case 'in':
        camera.zoom *= 1.24;
        break;
      case 'out':
        camera.zoom /= 1.24;
        break;
      default:
        return;
    }
    camera.zoom = T.MathUtils.clamp(camera.zoom, c.minZoom, c.maxZoom);
    camera.updateProjectionMatrix();
    zoom.current = camera.zoom / (2 * c.minZoom);
    c.update();
    invalidate();
  }, [action, camera, invalidate]);
  const slow = useRef(0),
    fast = useRef(0),
    previous = useRef(0);
  const idleTimer = useRef(null);
  useEffect(() => () => clearTimeout(idleTimer.current), []);
  const limit = Math.min(window.devicePixelRatio, 1.65);
  useFrame((state, dt) => {
    const c = controls.current;
    if (!c) return;
    c.autoRotate = motion.current;
    c.autoRotateSpeed = 1.7;
    c.update(Math.min(dt, 0.05));
    if (motion.current) invalidate();
    // Disregard isolated wakeups after idle. Reduce fill cost during sustained slow motion.
    const dpr = state.viewport.dpr;
    if (dt > 0.035 && dt < 1.4 && previous.current > 0.035 && previous.current < 1.4) {
      fast.current = 0;
      if (++slow.current >= 2 && dpr > 0.5) {
        setDpr(Math.max(0.5, dpr * (dt > 0.1 ? 0.48 : 0.85)));
        slow.current = 0;
      }
    } else if (dt < 0.019) {
      slow.current = 0;
      if (++fast.current >= 80 && dpr < limit) {
        setDpr(Math.min(limit, dpr + 0.1));
        fast.current = 0;
      }
    }
    if (dpr < limit && !motion.current) {
      clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => {
        slow.current = 0;
        previous.current = 0;
        setDpr(limit);
        invalidate();
      }, 850);
    }
    previous.current = dt;
    if (!labels.current) return;
    camera.updateMatrixWorld();
    let last = -40;
    for (let i = 0; i < anchors.length; i++) {
      const tag = labels.current.children[i];
      if (!tag) continue;
      const y = ((1 - vec.set(0, anchors[i], 0).project(camera).y) * size.height) / 2;
      last = Math.min(size.height - (anchors.length - i) * 32, Math.max(y, last + 32));
      tag.style.top = last + 'px';
    }
  });
  return null;
}

function Surface({
  asset,
  w,
  l,
  h,
  y = 0,
  z = 0,
  pattern = 'plain',
  color,
  texture,
  cut = false,
  onClick,
  highlight = false,
  hidden = false,
  quilt = null,
}) {
  const pillow = quilt !== null;
  const cloth = useMemo(() => (pillow ? quiltGeometry(w, l, quilt) : null), [pillow, w, l, quilt]);
  const stitching = useMemo(() => (pillow && quilt !== 'plain' ? stitchMap() : null), [pillow, quilt]);
  useEffect(() => () => cloth?.dispose(), [cloth]);
  useEffect(() => () => stitching?.dispose(), [stitching]);
  const model = useLoader(GLTFLoader, base + asset + '.glb');
  const geo = model.scene.children[0].geometry;
  const foam = pattern === 'foam',
    side = asset === 'side-border';
  const [normal, diffuse, rough] = useLoader(T.TextureLoader, [
    base + pattern + '.png',
    base + (foam ? 'grain' : 'knit') + '.png',
    base + 'roughness.png',
  ]);
  const invalidate = useThree((s) => s.invalidate);
  const uScale = pillow ? 1 : side ? (w + l) / 3.5 : w / 1.5;
  const vScale = pillow ? 1 : side ? h / 0.1 : l / 2;
  const ref = useRef(),
    mat = useRef();
  const maps = useMemo(() => {
    return [normal, diffuse, rough].map((src, i) => {
      const t = src.clone();
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.colorSpace = i === 1 ? T.SRGBColorSpace : T.NoColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    });
  }, [normal, diffuse, rough]);
  useEffect(() => () => maps.forEach((t) => t.dispose()), [maps]);
  useEffect(() => {
    const url = resolveMediaUrl(texture);
    const m = mat.current;
    m.map = maps[1];
    if (!url) {
      if (texture) m.color.set(color);
      return;
    }
    let alive = true;
    const t = new T.TextureLoader().load(
      url,
      () => {
        if (!alive) return;
        t.wrapS = t.wrapT = T.RepeatWrapping;
        t.colorSpace = T.SRGBColorSpace;
        t.repeat.set(uScale / 0.4, vScale / 0.4);
        t.anisotropy = 4;
        m.map = t;
        m.color.set('white');
        m.needsUpdate = true;
        invalidate();
      },
      undefined,
      () => {
        if (alive) {
          m.color.set(color);
          invalidate();
        }
      },
    );
    return () => {
      alive = false;
      t.dispose();
    };
  }, [texture, maps, w, l, h, side, invalidate, color]);
  useEffect(() => {
    maps.forEach((t, i) => {
      const tile = foam ? 0.38 : side ? 0.145 : 0.175;
      t.repeat.set(uScale / tile, vScale / tile);
    });
    invalidate();
  }, [uScale, vScale, side, foam, maps, invalidate]);
  const start = useRef([0, y, z]);
  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    const a = hidden || reduced() ? 1 : 1 - Math.exp(-Math.min(delta, 0.25) * 15);
    const target = hidden ? 0.001 : 1;
    mesh.position.y += (y - mesh.position.y) * a;
    mesh.position.z += (z - mesh.position.z) * a;
    mesh.scale.y += ((target * h) / 0.1 - mesh.scale.y) * a;
    mesh.visible = !hidden;
    if (hidden) return;
    if (
      Math.abs(mesh.position.y - y) +
        Math.abs(mesh.position.z - z) +
        Math.abs(mesh.scale.y - (target * h) / 0.1) >
      0.0004
    )
      invalidate();
  });
  return (
    <mesh
      geometry={cloth || geo}
      ref={ref}
      position={start.current}
      scale={pillow ? [1, 1, 1] : [w / 1.5, h / 0.1, l / 2]}
      onClick={
        onClick
          ? (e) => {
              if (e.delta < 5) {
                e.stopPropagation();
                onClick();
              }
            }
          : undefined
      }
    >
      <meshStandardMaterial
        ref={mat}
        vertexColors={!!(cloth || geo).attributes.color}
        aoMap={stitching}
        map={maps[1]}
        normalMap={maps[0]}
        roughnessMap={maps[2]}
        roughness={0.96}
        normalScale={foam ? [1.15, 1.15] : [0.87, 0.87]}
        color={texture ? 'white' : color}
        clippingPlanes={cut ? clip : null}
        side={side ? T.DoubleSide : T.FrontSide}
        emissive={highlight ? '#b57639' : '#000000'}
        emissiveIntensity={0.24}
      />
    </mesh>
  );
}

function Trim({ w, l, y, color, cut, glow, radius = 0.008, offset = 0 }) {
  const geometry = useMemo(
    () => weltGeometry(w, l, glow ? 0.0035 : radius, offset),
    [w, l, radius, offset, glow],
  );
  const texture = useLoader(T.TextureLoader, base + 'knit.png');
  const weave = useMemo(() => {
    const t = texture.clone();
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(7, 0.24);
    t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }, [texture]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => weave.dispose(), [weave]);
  return (
    <mesh geometry={geometry} position={[0, y, 0]}>
      <meshStandardMaterial
        map={weave}
        color={color}
        roughness={0.9}
        emissive={glow ? '#ffdf97' : '#000'}
        emissiveIntensity={1.45}
        clippingPlanes={cut ? clip : null}
      />
    </mesh>
  );
}

function contactMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  c.fillStyle = '#392310';
  c.filter = 'blur(17px)';
  c.fillRect(36, 36, 184, 184);
  return new T.CanvasTexture(canvas);
}
function Shadow({ w, l, y }) {
  const map = useMemo(contactMap, []);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[w * 1.46, l * 1.46, 1]}>
      <planeGeometry />
      <meshBasicMaterial transparent opacity={0.52} map={map} depthWrite={false} />
    </mesh>
  );
}
function Tag({ l, y }) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#32251e';
    ctx.fillRect(0, 0, 256, 80);
    ctx.strokeStyle = '#bf9d7f';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(5, 5, 246, 70);
    ctx.fillStyle = '#fff2db';
    ctx.font = '42px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText('N O C T E', 128, 55);
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh position={[0, y, l / 2 + 0.005]}>
      <planeGeometry args={[0.24, 0.062]} />
      <meshBasicMaterial map={map} />
    </mesh>
  );
}

function Model({ d, c, mode, index, select, action, labels, under, ready }) {
  const submitted = useRef(false);
  useFrame(() => {
    if (!submitted.current) {
      submitted.current = true;
      requestAnimationFrame(() => ready(true));
    }
  });
  const expanded = mode === 'Exploded',
    cut = mode === 'Cutaway',
    inspect = mode === 'Inspect';
  const w = Math.max(1, Math.min(d.width_mm, 100000)) / 1000,
    l = Math.max(1, Math.min(d.length_mm, 100000)) / 1000;
  const total = height(d.layers) / 1000;
  const gap = expanded ? Math.min(245, 880 / d.layers.length) : 0;
  const positions = layout(d.layers, gap).map((y) => y / 1000 - gap / 2000);
  const top = total / 2 + (gap * d.layers.length) / 2000;
  const bottom = -top;
  const covers = d.covers.map((id) => c.fabrics.find((f) => f.id === id));
  const finish = c.policy?.finishes.find((f) => f.name === d.finish);
  const fabric = (i) => ({
    texture: covers[i]?.texture,
    color: covers[i]?.hex || ['#fff8ec', '#cbbba7', '#eee4d9'][i],
  });
  const anchors = [top, ...positions];
  const breadth = w * 0.826 + l * 0.564;
  const fit = [breadth * (expanded ? 1.29 : 1.12), ((l * 0.826 + w * 0.564) * 0.35 + top * 2) * 1.18];
  const underView = under && !expanded && !inspect;
  const extent = inspect ? (d.layers[index]?.mm || 0) / 2000 : top;
  return (
    <>
      <Rig {...{ fit, action, labels, anchors }} under={underView} />
      <hemisphereLight args={['#fff9f0', '#d5bfa9', 1.36]} />
      <directionalLight position={[-4, 3.1, 1]} intensity={2.66} color="#fff9f1" />
      <directionalLight position={[2, 1, -4]} intensity={1.16} />
      <directionalLight position={[2, -3, 2]} intensity={underView ? 2 : 0.32} />
      <group position={expanded ? [-breadth * 0.11, 0, breadth * 0.055] : [0, 0, 0]}>
        {!underView && <Shadow w={w} l={l} y={-extent - (expanded ? 0.115 : 0.025)} />}
        {d.layers.map((layer, i) => {
          const idx = c.foams.findIndex((f) => f.id === layer.foam);
          const y = inspect ? 0 : positions[i],
            h = layer.mm / 1000;
          return (
            <group key={i}>
              <Surface
                asset="foam-layer"
                w={w * 0.998}
                l={l * 0.998}
                h={h}
                y={y}
                texture={c.foams[idx]?.texture}
                pattern="foam"
                color={swatch(idx)}
                hidden={(inspect && i !== index) || mode === 'Assembled'}
                highlight={i === index && expanded}
                onClick={() => select(i)}
              />
              {expanded &&
                index === i &&
                [-1, 1].map((s) => (
                  <Trim key={s} w={w} l={l} y={y + s * (h / 2 - 0.004)} color="#fff6d3" glow />
                ))}
            </group>
          );
        })}
        <Surface
          asset="side-border"
          w={w}
          l={l}
          h={total}
          {...fabric(1)}
          cut={cut}
          hidden={expanded || inspect}
        />
        <Surface
          asset="top-cover"
          w={w}
          l={l}
          h={0.019}
          y={top + 0.004}
          {...fabric(0)}
          cut={cut}
          hidden={inspect}
        />
        <Surface
          asset="top-cover"
          w={w}
          l={l}
          h={0.1}
          y={top}
          quilt={finish?.quilt || 'tufted'}
          {...fabric(0)}
          cut={cut}
          hidden={inspect}
        />
        {!expanded &&
          !inspect &&
          [-1, 1].map((s) => (
            <Trim
              key={s}
              w={w}
              l={l}
              y={s * total * 0.11}
              color={fabric(1).color}
              cut={cut}
              radius={0.0028}
              offset={0.001}
            />
          ))}
        <Surface
          asset="bottom-cover"
          w={w}
          l={l}
          h={0.012}
          y={bottom - 0.004}
          {...fabric(2)}
          hidden={inspect || expanded}
        />
        {!inspect && finish?.piping !== false && (
          <>
            <Trim w={w} l={l} y={top} color={fabric(0).color} cut={cut} />
            {!expanded && <Trim w={w} l={l} y={bottom} color={fabric(2).color} />}
          </>
        )}
        {!expanded && !inspect && !cut && total > 0.078 && <Tag l={l} y={0} />}
      </group>
    </>
  );
}
export default function Scene(props) {
  // Start independent fetches together before any child suspends.
  useMemo(() => {
    for (const asset of ['top-cover', 'bottom-cover', 'foam-layer', 'side-border'])
      useLoader.preload(GLTFLoader, base + asset + '.glb');
    for (const pattern of ['plain', 'foam']) {
      useLoader.preload(T.TextureLoader, [
        base + pattern + '.png',
        base + (pattern === 'foam' ? 'grain' : 'knit') + '.png',
        base + 'roughness.png',
      ]);
    }
  }, [props.c, props.d.finish]);
  return (
    <Canvas
      orthographic
      frameloop="demand"
      dpr={[1, 1.65]}
      camera={{ position: [3, 1.85, 4.4], near: 0.01, far: 50, zoom: 120 }}
      gl={{
        antialias: window.devicePixelRatio < 1.5,
        alpha: true,
        powerPreference: 'low-power',
        toneMapping: T.NoToneMapping,
        localClippingEnabled: true,
      }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
        gl.domElement.addEventListener('webglcontextlost', props.fallback, { once: true });
      }}
    >
      <Suspense fallback={null}>
        <Model {...props} />
      </Suspense>
    </Canvas>
  );
}
