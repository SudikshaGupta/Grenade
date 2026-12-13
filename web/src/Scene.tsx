import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

function Shatter({ progress }: { progress: number }) {
  const points = useRef<THREE.Points>(null);
  const { geometry, directions, speeds } = useMemo(() => {
    const count = 980, directions = new Float32Array(count * 3), speeds = new Float32Array(count), positions = new Float32Array(count * 3), colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const y = Math.random() * 2 - 1, angle = Math.random() * Math.PI * 2, radius = Math.sqrt(1 - y * y), k = i * 3;
      directions[k] = Math.cos(angle) * radius; directions[k + 1] = y; directions[k + 2] = Math.sin(angle) * radius; speeds[i] = 1.1 + Math.random() * 3.2;
      colors[k] = 1; colors[k + 1] = .2 + Math.random() * .65; colors[k + 2] = .025 + Math.random() * .1;
    }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { geometry, directions, speeds };
  }, []);
  useFrame(({ clock }) => {
    if (!points.current) return;
    const launch = THREE.MathUtils.smoothstep(progress, .34, .52), fall = THREE.MathUtils.smoothstep(progress, .58, .96), positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < directions.length / 3; i++) {
      const k = i * 3, t = 1 - Math.pow(1 - launch, 2.2), distance = speeds[i] * t, flicker = Math.sin(clock.elapsedTime * 8 + i * 1.7) * .035;
      positions.array[k] = directions[k] * distance + Math.sin(clock.elapsedTime * 1.8 + i) * flicker;
      positions.array[k + 1] = directions[k + 1] * distance + .3 * t - fall * t * t * (.45 + (i % 9) * .06);
      positions.array[k + 2] = directions[k + 2] * distance;
    }
    positions.needsUpdate = true;
    const fade = 1 - THREE.MathUtils.smoothstep(progress, .78, .96);
    (points.current.material as THREE.PointsMaterial).opacity = THREE.MathUtils.smoothstep(progress, .32, .38) * fade;
    points.current.rotation.y = clock.elapsedTime * .08;
  });
  return <points ref={points} geometry={geometry}><pointsMaterial vertexColors size={.034} sizeAttenuation transparent depthWrite={false} blending={THREE.AdditiveBlending}/></points>;
}

function ShellShard({ index, progress, geometry }: { index: number; progress: number; geometry: THREE.BufferGeometry }) {
  const mesh = useRef<THREE.Mesh>(null);
  const data = useMemo(() => {
    const angle = index * 2.39996, y = ((index * 37) % 17) / 17 * 1.28 - .64, jitter = Math.sin(index * 8.1) * .35;
    const start = new THREE.Vector3(Math.cos(angle) * .53, y, Math.sin(angle) * .53);
    const direction = new THREE.Vector3(Math.cos(angle) + jitter, Math.sin(index * 3.71) * .9, Math.sin(angle) + Math.cos(index * 4.3) * .35).normalize();
    return { start, direction, range: 1.05 + ((index * 13) % 19) / 19 * 1.9, spin: new THREE.Vector3(.8 + index % 4, 1.1 + index % 5, .7 + index % 3), size: new THREE.Vector3(.08 + index % 3 * .025, .12 + index % 4 * .025, .055 + index % 2 * .025), color: ['#66705a','#81816b','#a27a51','#535c50'][index % 4] };
  }, [index]);
  useFrame(() => {
    if (!mesh.current) return;
    const t = THREE.MathUtils.clamp((progress - .36) / .52, 0, 1), flight = 1 - Math.pow(1 - t, 2), fall = Math.max(0, progress - .54);
    mesh.current.position.copy(data.start).addScaledVector(data.direction, data.range * flight);
    mesh.current.position.y += .26 * flight - fall * fall * (2.2 + index % 4 * .32);
    mesh.current.rotation.set(data.spin.x * flight, data.spin.y * flight, data.spin.z * flight);
    const appear = THREE.MathUtils.smoothstep(progress, .33, .39), fade = 1 - THREE.MathUtils.smoothstep(progress, .83, .99), scale = appear * fade;
    mesh.current.scale.set(data.size.x * scale, data.size.y * scale, data.size.z * scale);
  });
  return <mesh ref={mesh} geometry={geometry} castShadow><meshStandardMaterial color={data.color} metalness={.58} roughness={.31} emissive="#ff4819" emissiveIntensity={.85}/></mesh>;
}

function BlastFlash({ progress }: { progress: number }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uProgress: { value: 0 }, uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `uniform float uProgress; uniform float uTime; varying vec2 vUv; void main(){float phase=clamp((uProgress-.33)/.38,0.0,1.0);float onset=smoothstep(0.0,.045,phase);float tail=1.0-smoothstep(.48,.88,phase);float active=onset*tail;vec2 p=(vUv-.5)*2.0;float r=length(p);float a=atan(p.y,p.x);float tongues=sin(a*11.0+uTime*2.8)*.045+sin(a*19.0-uTime*1.9)*.026;float radius=mix(.10,.92,smoothstep(.0,.5,phase));float core=1.0-smoothstep(radius*.14,radius+tongues,r);float halo=exp(-max(0.0,r-radius*.2)*4.6);float heat=1.0-smoothstep(.12,radius,r);vec3 color=mix(vec3(1.0,.96,.65),vec3(1.0,.19,.025),smoothstep(.16,radius,r));float alpha=active*(core*.82+halo*.22)*heat;gl_FragColor=vec4(color*alpha,alpha);}`,
  }), []);
  useFrame(({ clock }) => { material.uniforms.uProgress.value = progress; material.uniforms.uTime.value = clock.elapsedTime; });
  return <mesh position={[0,0,1.1]} scale={[3.7,3.7,1]} renderOrder={4}><planeGeometry args={[1,1]}/><primitive object={material} attach="material"/></mesh>;
}

function Model({ progress }: { progress: number }) {
  const body = useRef<THREE.Group>(null), cap = useRef<THREE.Mesh>(null), pin = useRef<THREE.Mesh>(null);
  useFrame(({ clock,pointer }) => {
    const dissolve = THREE.MathUtils.smoothstep(progress, .34, .47), approach = THREE.MathUtils.smoothstep(progress,0,.2), pull = THREE.MathUtils.smoothstep(progress,.2,.34);
    if (body.current) { body.current.rotation.y = clock.elapsedTime * .12 + pointer.x*.2; body.current.rotation.x = .18 + Math.sin(clock.elapsedTime * .3) * .035 + pointer.y*.14; body.current.position.set(0,0,0); body.current.scale.setScalar((1-dissolve)*(1+approach*.18)); }
    if (cap.current) { cap.current.rotation.y = clock.elapsedTime * .12 + progress * 2.4; cap.current.position.set(.28 + pull * .42, .82 + pull * .4 + dissolve * .3, 0); cap.current.rotation.z = -.4 - pull * 1.8; cap.current.scale.setScalar(1-dissolve); }
    if (pin.current) { pin.current.position.set(.27 + pull * .8,1.03 + pull * .5,0); pin.current.rotation.z = -.4 - pull * 2; pin.current.scale.setScalar(1-dissolve); }
  });
  return <>
    <group ref={body}><mesh castShadow><cylinderGeometry args={[.62,.54,1.45,32,1]}/><meshStandardMaterial color="#73796c" metalness={.48} roughness={.34}/></mesh>{[-.48,-.2,.2,.48].map(y=><mesh key={y} position={[0,y,0]} rotation={[Math.PI/2,0,0]}><torusGeometry args={[.56,.018,8,40]}/><meshStandardMaterial color="#c1a774" metalness={.42} roughness={.3}/></mesh>)}</group>
    <mesh ref={cap} position={[0,.82,0]}><cylinderGeometry args={[.23,.25,.24,20]}/><meshStandardMaterial color="#c5aa77" metalness={.62} roughness={.26}/></mesh>
    <mesh ref={pin} position={[.27,1.03,0]} rotation={[0,0,-.4]}><torusGeometry args={[.26,.055,10,32]}/><meshStandardMaterial color="#ddd4c1" metalness={.55} roughness={.22}/></mesh>
  </>;
}

function Explosion({ progress }: { progress: number }) {
  const shardGeometry = useMemo(() => new THREE.DodecahedronGeometry(1,0), []);
  return <><BlastFlash progress={progress}/><Model progress={progress}/><BlastDebris progress={progress} geometry={shardGeometry}/><Shatter progress={progress}/></>;
}

function BlastDebris({ progress, geometry }: { progress: number; geometry: THREE.BufferGeometry }) {
  return <>{Array.from({length:24},(_,index)=><ShellShard key={index} index={index} progress={progress} geometry={geometry}/>)}</>;
}

export default function Scene({ progress = 0 }: { progress?: number }) {
  return <Canvas camera={{position:[0,0,5.6],fov:38}} dpr={[1,1.5]} gl={{alpha:true,antialias:true}}>
    <hemisphereLight color="#f6d3ad" groundColor="#18120f" intensity={1.35}/><ambientLight intensity={.75}/><pointLight position={[3,3,3]} intensity={45} color="#ff9a57"/><pointLight position={[-3,-2,-2]} intensity={24} color="#d63b20"/>
    <Explosion progress={progress}/>
  </Canvas>;
}

type ElementKind='water'|'fire'|'earth'|'wind';

function AvatarModel({ kind }: { kind: ElementKind }) {
  const avatar=useRef<THREE.Group>(null),bubbles=useRef<THREE.Group>(null);
  const mouth=useMemo(()=>{
    const curve=new THREE.CatmullRomCurve3([
      new THREE.Vector3(-.115,-.16,.585),
      new THREE.Vector3(0,-.235,.635),
      new THREE.Vector3(.115,-.16,.585),
    ]);
    return new THREE.TubeGeometry(curve,18,.018,8,false);
  },[]);
  const colors={water:'#36c6e8',fire:'#ff7046',earth:'#86b86c',wind:'#d3f3e7'};
  useFrame(({clock,pointer},delta)=>{
    if(avatar.current){
      avatar.current.rotation.y=THREE.MathUtils.damp(avatar.current.rotation.y,Math.sin(clock.elapsedTime*.55)*.18+pointer.x*.3,4,delta);
      avatar.current.rotation.x=THREE.MathUtils.damp(avatar.current.rotation.x,pointer.y*.16,4,delta);
      avatar.current.rotation.z=Math.sin(clock.elapsedTime*.7)*.035;
      const bob=Math.sin(clock.elapsedTime*2)*.055;
      avatar.current.position.y=bob;
      const breathe=1+Math.sin(clock.elapsedTime*2.2)*.018;
      avatar.current.scale.set(breathe,1/breathe,breathe);
    }
    if(bubbles.current)bubbles.current.rotation.y=clock.elapsedTime*.35;
  });
  return <group ref={avatar}>
    <mesh castShadow scale={[1,1.04,.84]}>
      <sphereGeometry args={[.68,48,40]}/>
      <meshPhysicalMaterial color={colors[kind]} metalness={kind==='water'?.18:.08} roughness={kind==='water'?.18:.34} clearcoat={kind==='water'?.9:.45} clearcoatRoughness={.2} emissive={kind==='fire'?'#9f2815':kind==='water'?'#06485c':kind==='earth'?'#183916':'#6b9d8e'} emissiveIntensity={kind==='fire'?.3:.12}/>
    </mesh>
    {kind==='water'&&<group ref={bubbles}>
      <mesh position={[-.65,.58,-.02]}><sphereGeometry args={[.13,24,24]}/><meshPhysicalMaterial color="#9af4ff" roughness={.08} metalness={.1} clearcoat={1} transparent opacity={.82}/></mesh>
      <mesh position={[.57,.71,.04]}><sphereGeometry args={[.085,20,20]}/><meshPhysicalMaterial color="#c5fbff" roughness={.08} clearcoat={1} transparent opacity={.8}/></mesh>
      <mesh position={[.69,-.27,-.05]}><sphereGeometry args={[.07,18,18]}/><meshPhysicalMaterial color="#a8f3ff" roughness={.08} clearcoat={1} transparent opacity={.72}/></mesh>
      <mesh position={[0,.72,.03]} scale={[.43,.56,.6]}><sphereGeometry args={[.36,24,24]}/><meshPhysicalMaterial color="#55d9ef" roughness={.2} clearcoat={1} emissive="#08748a" emissiveIntensity={.3}/></mesh>
    </group>}
    {kind==='fire'&&<group>
      <mesh position={[-.35,.64,.02]} rotation={[0,0,-.2]}><coneGeometry args={[.18,.43,7]}/><meshStandardMaterial color="#ff8b43" emissive="#f54b20" emissiveIntensity={.65} roughness={.3}/></mesh>
      <mesh position={[0,.73,0]}><coneGeometry args={[.22,.53,7]}/><meshStandardMaterial color="#ffd66c" emissive="#ff6c23" emissiveIntensity={.75} roughness={.28}/></mesh>
      <mesh position={[.34,.62,.01]} rotation={[0,0,.22]}><coneGeometry args={[.17,.39,7]}/><meshStandardMaterial color="#ff8b43" emissive="#f54b20" emissiveIntensity={.65} roughness={.3}/></mesh>
      <mesh position={[0,-.4,.46]} scale={[.23,.12,.04]}><sphereGeometry args={[1,20,16]}/><meshBasicMaterial color="#ffd37c" transparent opacity={.75}/></mesh>
    </group>}
    {kind==='earth'&&<group>
      <mesh position={[0,.68,0]}><cylinderGeometry args={[.025,.035,.28,8]}/><meshStandardMaterial color="#547d43" roughness={.6}/></mesh>
      <mesh position={[-.12,.79,.015]} rotation={[0,0,-.72]} scale={[.18,.09,.07]}><sphereGeometry args={[1,20,16]}/><meshStandardMaterial color="#a4d873" roughness={.4}/></mesh>
      <mesh position={[.12,.78,.015]} rotation={[0,0,.72]} scale={[.18,.09,.07]}><sphereGeometry args={[1,20,16]}/><meshStandardMaterial color="#b6e67c" roughness={.4}/></mesh>
      <mesh position={[-.57,.42,.12]} rotation={[0,0,.4]}><dodecahedronGeometry args={[.16,0]}/><meshStandardMaterial color="#b9a77c" roughness={.76}/></mesh>
      <mesh position={[.57,.41,.12]} rotation={[0,0,-.36]}><dodecahedronGeometry args={[.13,0]}/><meshStandardMaterial color="#ccb98b" roughness={.75}/></mesh>
    </group>}
    {kind==='wind'&&<group ref={bubbles}>
      <mesh position={[-.68,.16,-.06]} rotation={[.2,.4,.5]}><torusGeometry args={[.28,.045,10,40,Math.PI*1.45]}/><meshStandardMaterial color="#f7fff9" metalness={.18} roughness={.25} emissive="#b2f6e6" emissiveIntensity={.4}/></mesh>
      <mesh position={[.64,.39,-.04]} rotation={[.7,.3,-.5]}><torusGeometry args={[.23,.035,8,36,Math.PI*1.5]}/><meshStandardMaterial color="#effff8" metalness={.2} roughness={.24}/></mesh>
      <mesh position={[0,.57,-.05]}><sphereGeometry args={[.095,16,16]}/><meshBasicMaterial color="#ffffff"/></mesh>
      <mesh position={[-.1,.51,-.05]}><sphereGeometry args={[.07,16,16]}/><meshBasicMaterial color="#ffffff"/></mesh>
      <mesh position={[.1,.51,-.05]}><sphereGeometry args={[.07,16,16]}/><meshBasicMaterial color="#ffffff"/></mesh>
    </group>}
    <group>
      {[-.235,.235].map((x,i)=><group key={i}>
        <mesh position={[x,.105,.545]} scale={[.13,.16,.095]}><sphereGeometry args={[1,24,20]}/><meshBasicMaterial color="#fffdf8"/></mesh>
        <mesh position={[x+.018,.085,.627]} scale={[.07,.092,.045]}><sphereGeometry args={[1,20,16]}/><meshBasicMaterial color="#17202a"/></mesh>
        <mesh position={[x-.005,.128,.665]} scale={[.026,.032,.018]}><sphereGeometry args={[1,12,12]}/><meshBasicMaterial color="#ffffff"/></mesh>
      </group>)}
      {[-.39,.39].map(x=><mesh key={x} position={[x,-.075,.49]} scale={[.075,.038,.022]}><sphereGeometry args={[1,16,12]}/><meshBasicMaterial color={kind==='fire'?'#ffb58d':kind==='water'?'#a3f5ff':'#f6b8a8'} transparent opacity={.8}/></mesh>)}
      <mesh geometry={mouth}><meshBasicMaterial color="#433039"/></mesh>
    </group>
  </group>;
}

export function AvatarScene({ kind }: { kind: ElementKind }) {
  return <Canvas camera={{position:[0,0,3.45],fov:39}} dpr={[1,1.5]} gl={{alpha:true,antialias:true}}>
    <hemisphereLight color="#f9f6e8" groundColor="#14211c" intensity={1.4}/>
    <ambientLight intensity={.8}/>
    <pointLight position={[2,2.5,3]} intensity={28} color={kind==='water'?'#7fefff':kind==='fire'?'#ffbd62':kind==='earth'?'#baff8b':'#c8fff1'}/>
    <pointLight position={[-2,-1,-2]} intensity={13} color={kind==='fire'?'#ff573a':'#8bbcff'}/>
    <AvatarModel kind={kind}/>
  </Canvas>;
}
