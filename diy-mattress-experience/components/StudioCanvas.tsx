"use client";
import {Canvas} from "@react-three/fiber";
import {OrbitControls,Environment,ContactShadows,useGLTF,useTexture} from "@react-three/drei";
import {Suspense,useMemo} from "react";
import * as THREE from "three";

const finishColors:Record<string,string>={cream:"#e9dfd0",sand:"#c6ae91",wine:"#633044",sage:"#9aa18d",blue:"#8295a3"};
function Part({src,position,color,texture,scaleY=1}:{src:string;position:[number,number,number];color:string;texture?:THREE.Texture;scaleY?:number}){
 const {scene}=useGLTF(src);const model=useMemo(()=>{const clone=scene.clone(true);clone.traverse(o=>{if((o as THREE.Mesh).isMesh){const m=o as THREE.Mesh;m.castShadow=true;m.receiveShadow=true;m.material=new THREE.MeshStandardMaterial({color,roughness:.78,map:texture||null});}},);return clone;},[scene,color,texture]);
 return <primitive object={model} position={position} scale={[2.06,scaleY,1.025]}/>;
}
function Mattress({surfaceFabrics,showLayers,layerCount,explosion}:{surfaceFabrics:Record<string,string>;showLayers:boolean;layerCount:number;explosion:number}){
 const topColor=finishColors[surfaceFabrics.Top]||finishColors.cream;const borderColor=finishColors[surfaceFabrics.Border]||finishColors.cream;const bottomColor=finishColors[surfaceFabrics.Bottom]||finishColors.cream;
 const knit=useTexture("/studio/knit.png");const foam=useTexture("/studio/foam.png");
 knit.wrapS=knit.wrapT=THREE.RepeatWrapping;knit.repeat.set(2,2);foam.wrapS=foam.wrapT=THREE.RepeatWrapping;foam.repeat.set(2,2);
 const spread=showLayers?explosion:0;
 return <group rotation={[0.02,0,0]}>
  <Part src="/studio/bottom-cover.glb" position={[0,-.38-spread*.75,0]} color={bottomColor} texture={knit}/>
  <Part src="/studio/side-border.glb" position={[0,-.12,0]} color={borderColor} texture={knit}/>
  {showLayers&&Array.from({length:Math.max(1,layerCount-1)}).map((_,i)=><Part key={i} src="/studio/foam-layer.glb" position={[0,.02+i*(.15+spread*.34),0]} color={i===0?"#d8c5a7":"#a9878b"} texture={foam}/>) }
  <Part src="/studio/top-cover.glb" position={[0,.34+spread*(layerCount*.34),0]} color={topColor} texture={knit}/>
 </group>
}
function Scene(props:any){const cameraPositions:any={perspective:[4,3.1,4.4],top:[0,6.5,.01],side:[6,1.5,0],front:[0,1.7,7]};return <Canvas key={props.view} shadows dpr={[1,1.7]} camera={{position:cameraPositions[props.view]||cameraPositions.perspective,fov:36}} gl={{antialias:true,alpha:true}}><color attach="background" args={["#eee8de"]}/><ambientLight intensity={1.15}/><directionalLight position={[3,6,4]} intensity={2.1} castShadow/><directionalLight position={[-4,2,-3]} intensity={.65}/><Environment preset="apartment"/><Suspense fallback={null}><Mattress {...props}/></Suspense><ContactShadows position={[0,-.78,0]} opacity={.32} blur={2.5} scale={8}/><OrbitControls makeDefault enableDamping dampingFactor={.08} enablePan={false} minDistance={3.2} maxDistance={9} maxPolarAngle={Math.PI/1.9} autoRotate={props.autoRotate} autoRotateSpeed={1.1}/></Canvas>}
export default function StudioCanvas(props:{surfaceFabrics:Record<string,string>;showLayers:boolean;layerCount:number;explosion:number;view:string;autoRotate:boolean}){return <div className="studio-canvas"><Scene {...props}/><span className="canvas-hint">DRAG TO ROTATE · SCROLL TO ZOOM</span></div>}
useGLTF.preload("/studio/top-cover.glb");useGLTF.preload("/studio/bottom-cover.glb");useGLTF.preload("/studio/side-border.glb");useGLTF.preload("/studio/foam-layer.glb");
