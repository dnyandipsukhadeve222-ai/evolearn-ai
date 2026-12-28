import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface LoopStageInfo {
  id: string;
  step: string;
  title: string;
  summary: string;
  color: string;
}

export const LOOP_STAGES: LoopStageInfo[] = [
  {
    id: 'analyze',
    step: '01',
    title: 'Analyze Data',
    summary:
      'Parses CSV/Excel files deterministically and inspects duplicates, missing fields, dates, numeric formatting, and calculation mismatches.',
    color: '#FF6B35',
  },
  {
    id: 'evaluate',
    step: '02',
    title: 'Evaluate Output',
    summary:
      'Runs explicit validation checks against computed totals, uniqueness rules, and business constraints to score every execution honestly.',
    color: '#22C55E',
  },
  {
    id: 'reflect',
    step: '03',
    title: 'Reflect on Errors',
    summary:
      'Pinpoints root causes behind detected mistakes or data anomalies and drafts structured, reusable prevention rules.',
    color: '#8B5CF6',
  },
  {
    id: 'remember',
    step: '04',
    title: 'Experience Memory',
    summary:
      'Persists validated lessons in SQLite with semantic embeddings and keyword fallback so knowledge survives refreshes and restarts.',
    color: '#FF8C5E',
  },
  {
    id: 'improve',
    step: '05',
    title: 'Improve Future Runs',
    summary:
      'Retrieves matching past lessons before calculating new datasets and measures verified Before vs After improvements.',
    color: '#38BDF8',
  },
];

// Reusable module-scope math objects (zero GC in render loop)
const _tmpPos = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();

function createFloorGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0B0D10';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 107, 53, 0.10)');
    grad.addColorStop(0.55, 'rgba(139, 92, 246, 0.05)');
    grad.addColorStop(1, 'rgba(11, 13, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildStationNode(accentHex: string): THREE.Group {
  const group = new THREE.Group();

  // Base pedestal (matte dark titanium)
  const baseGeo = new THREE.CylinderGeometry(0.46, 0.56, 0.14, 24);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e26,
    metalness: 0.72,
    roughness: 0.42,
  });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.07;
  group.add(base);

  // Mid accent collar ring
  const collarGeo = new THREE.TorusGeometry(0.42, 0.032, 12, 32);
  const collarMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.9,
    metalness: 0.3,
    roughness: 0.25,
  });
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.16;
  group.add(collar);

  // Central glass prism housing
  const prismGeo = new THREE.OctahedronGeometry(0.32, 0);
  const prismMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.15,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.22,
  });
  const prism = new THREE.Mesh(prismGeo, prismMat);
  prism.position.y = 0.62;
  prism.name = 'nodePrism';
  group.add(prism);

  // Outer protective metallic frame ring
  const frameGeo = new THREE.TorusGeometry(0.48, 0.022, 10, 28);
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.88,
    roughness: 0.22,
  });
  const frame = new THREE.Mesh(frameGeo, frameMat);
  frame.position.y = 0.62;
  frame.name = 'nodeRing';
  group.add(frame);

  // Top precision cap dot
  const capGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.06, 16);
  const cap = new THREE.Mesh(capGeo, collarMat);
  cap.position.y = 1.02;
  group.add(cap);

  return group;
}

export function LearningLoop3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL cleanly from renderer string (cost pacing only)
    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!probeGl) {
      setWebglError(true);
      return;
    }
    const debugExt = probeGl.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = String(
      probeGl.getParameter(debugExt ? debugExt.UNMASKED_RENDERER_WEBGL : probeGl.RENDERER)
    );
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuStr);
    probeGl.getExtension('WEBGL_lose_context')?.loseContext();

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d10);
    scene.fog = new THREE.FogExp2(0x0b0d10, 0.06);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    camera.position.set(0, 4.4, 8.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio environment map for crisp metallic & clearcoat reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // 3-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0x94a3b8, 0x0b0d10, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1e6, 2.2);
    keyLight.position.set(6, 10, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 1.5);
    rimLight.position.set(-7, 5, -5);
    scene.add(rimLight);

    // Ground plane with subtle procedural grid
    const gridTex = createFloorGridTexture();
    gridTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const floorGeo = new THREE.PlaneGeometry(18, 18);
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.9,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    scene.add(floor);

    // Root assembly
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Central Self-Learning Core (multi-part composite)
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.72;
    rootGroup.add(coreGroup);

    const corePedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.15, 0.16, 32),
      new THREE.MeshStandardMaterial({ color: 0x191c22, metalness: 0.8, roughness: 0.35 })
    );
    corePedestal.position.y = -0.64;
    coreGroup.add(corePedestal);

    const coreHeart = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.62, 1),
      new THREE.MeshPhysicalMaterial({
        color: 0xff6b35,
        emissive: 0xff6b35,
        emissiveIntensity: 0.25,
        metalness: 0.45,
        roughness: 0.18,
        clearcoat: 1.0,
        flatShading: true,
      })
    );
    coreGroup.add(coreHeart);

    const gyroOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.04, 16, 64),
      new THREE.MeshStandardMaterial({ color: 0xff6b35, metalness: 0.85, roughness: 0.22 })
    );
    coreGroup.add(gyroOuter);

    const gyroInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.028, 16, 64),
      new THREE.MeshStandardMaterial({ color: 0x8b5cf6, metalness: 0.82, roughness: 0.24 })
    );
    gyroInner.rotation.x = Math.PI / 2.6;
    coreGroup.add(gyroInner);

    // 5 Orbiting Stage Nodes + connecting feedback loop tube
    const radius = 3.15;
    const nodeGroups: THREE.Group[] = [];
    const nodePositions: THREE.Vector3[] = [];

    LOOP_STAGES.forEach((stage, i) => {
      const angle = (i / LOOP_STAGES.length) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const node = buildStationNode(stage.color);
      node.position.set(x, 0, z);
      rootGroup.add(node);
      nodeGroups.push(node);
      nodePositions.push(new THREE.Vector3(x, 0.62, z));

      // Radial spoke linking node back to core memory pedestal
      const spokeCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0.12, 0),
        new THREE.Vector3(x * 0.5, 0.36, z * 0.5),
        new THREE.Vector3(x, 0.12, z)
      );
      const spokeGeo = new THREE.TubeGeometry(spokeCurve, 20, 0.02, 8, false);
      const spokeMat = new THREE.MeshStandardMaterial({
        color: 0x30343d,
        metalness: 0.8,
        roughness: 0.35,
      });
      rootGroup.add(new THREE.Mesh(spokeGeo, spokeMat));
    });

    // Closed Catmull-Rom glowing feedback loop connecting all 5 stages
    const loopCurve = new THREE.CatmullRomCurve3(nodePositions, true, 'centripetal', 0.5);
    const loopTubeGeo = new THREE.TubeGeometry(loopCurve, 120, 0.042, 12, true);
    const loopTubeMat = new THREE.MeshStandardMaterial({
      color: 0xff6b35,
      emissive: 0xff6b35,
      emissiveIntensity: 0.45,
      metalness: 0.4,
      roughness: 0.25,
    });
    const loopTube = new THREE.Mesh(loopTubeGeo, loopTubeMat);
    rootGroup.add(loopTube);

    // Subtle secondary elevated purple loop
    const upperPoints = nodePositions.map((p) => new THREE.Vector3(p.x * 1.04, p.y + 0.48, p.z * 1.04));
    const upperCurve = new THREE.CatmullRomCurve3(upperPoints, true, 'centripetal', 0.5);
    const upperTubeGeo = new THREE.TubeGeometry(upperCurve, 100, 0.018, 8, true);
    const upperTubeMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x8b5cf6,
      emissiveIntensity: 0.65,
      metalness: 0.3,
      roughness: 0.25,
    });
    rootGroup.add(new THREE.Mesh(upperTubeGeo, upperTubeMat));

    // Orbiting signal pulses (small glowing spheres traveling along the loop)
    const pulseGeo = new THREE.SphereGeometry(0.11, 16, 16);
    const pulseOrangeMat = new THREE.MeshBasicMaterial({ color: 0xff9f73 });
    const pulsePurpleMat = new THREE.MeshBasicMaterial({ color: 0xc4b5fd });
    const pulses: Array<{ mesh: THREE.Mesh; offset: number; curve: THREE.CatmullRomCurve3; speed: number }> = [];
    for (let i = 0; i < 6; i += 1) {
      const isUpper = i % 2 === 1;
      const mesh = new THREE.Mesh(pulseGeo, isUpper ? pulsePurpleMat : pulseOrangeMat);
      mesh.scale.setScalar(isUpper ? 0.72 : 1.0);
      rootGroup.add(mesh);
      pulses.push({
        mesh,
        offset: i / 6,
        curve: isUpper ? upperCurve : loopCurve,
        speed: isUpper ? 0.085 : 0.11,
      });
    }

    // OrbitControls for interactive drag/zoom
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 6.2;
    controls.maxDistance = 13;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.35;
    controls.target.set(0, 0.55, 0);
    controls.update();

    let userInteracted = false;
    controls.addEventListener('start', () => {
      userInteracted = true;
    });

    // Resize handling
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    // Respect reduced motion preference
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let frameId = 0;
    let disposed = false;
    const startTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const elapsed = (performance.now() - startTime) * 0.001;
      const motionFactor = reducedMotion ? 0 : 1;

      if (!userInteracted) {
        rootGroup.rotation.y = elapsed * 0.13 * motionFactor;
      }

      // Gyroscopic core motion
      coreHeart.rotation.y = elapsed * 0.45 * motionFactor;
      coreHeart.rotation.x = Math.sin(elapsed * 0.7) * 0.15 * motionFactor;
      gyroOuter.rotation.z = elapsed * 0.55 * motionFactor;
      gyroOuter.rotation.x = Math.PI / 3 + Math.sin(elapsed * 0.4) * 0.12 * motionFactor;
      gyroInner.rotation.y = -elapsed * 0.7 * motionFactor;

      // Subtle floating motion & highlight scale on active node
      const activeIdx = activeIndexRef.current;
      for (let i = 0; i < nodeGroups.length; i += 1) {
        const ng = nodeGroups[i];
        const isActive = i === activeIdx;
        const targetScale = isActive ? 1.24 : 0.96;
        ng.scale.lerp(_tmpTarget.set(targetScale, targetScale, targetScale), 0.1);
        const prism = ng.getObjectByName('nodePrism');
        const ring = ng.getObjectByName('nodeRing');
        if (prism) {
          prism.rotation.y = elapsed * (isActive ? 1.4 : 0.5) * motionFactor;
          prism.position.y = 0.62 + Math.sin(elapsed * 1.8 + i) * 0.05 * motionFactor;
        }
        if (ring) {
          ring.rotation.y = -elapsed * 0.8 * motionFactor;
          ring.rotation.x = Math.sin(elapsed * 1.1 + i) * 0.25 * motionFactor;
        }
      }

      // Signal packets orbiting around the curves
      for (const p of pulses) {
        const t = (p.offset + elapsed * p.speed * motionFactor) % 1;
        p.curve.getPointAt(t, _tmpPos);
        p.mesh.position.copy(_tmpPos);
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObs.disconnect();
      controls.dispose();
      envTex.dispose();
      gridTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry.dispose();
          const mat = mesh.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      });
      renderer.dispose();
    };
  }, []);

  const activeStage = LOOP_STAGES[activeIndex];

  if (webglError) {
    return (
      <div className="rounded-2xl bg-[#111318] border border-[#30343D] p-8 text-center space-y-4">
        <p className="text-sm font-medium text-[#F8FAFC]">
          EVOLearn AI Self-Learning Feedback Loop
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#94A3B8]">
          {LOOP_STAGES.map((st, idx) => (
            <button
              key={st.id}
              onClick={() => setActiveIndex(idx)}
              className={`px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                idx === activeIndex
                  ? 'border-[#FF6B35] text-[#F8FAFC] bg-[#FF6B35]/10'
                  : 'border-[#30343D] bg-[#191C22]'
              }`}
            >
              {st.step}. {st.title}
            </button>
          ))}
        </div>
        <p className="text-xs text-[#94A3B8] max-w-xl mx-auto leading-relaxed">
          {activeStage.summary}
        </p>
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl bg-[#0B0D10] border border-[#30343D]/80 overflow-hidden">
      {/* Unobstructed 3D Viewport (stays dark for WebGL contrast) */}
      <div className="relative keep-dark bg-[#0B0D10]">
        <div
          ref={mountRef}
          className="w-full h-[380px] sm:h-[440px] cursor-grab active:cursor-grabbing"
          aria-label="Interactive 3D diagram of EVOLearn AI self-learning loop"
        />

        {/* Subtle corner hint */}
        <div className="pointer-events-none absolute top-4 left-5">
          <p className="text-xs font-medium text-[#F8FAFC] keep-dark">Interactive 3D Feedback Loop</p>
          <p className="text-[11px] text-[#94A3B8] keep-dark">Drag to orbit · Scroll to zoom</p>
        </div>
      </div>

      {/* Unified solid bottom dock (no backdrop-filter over WebGL) */}
      <div className="border-t border-[#242830] bg-[#111318] px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2.5">
          {LOOP_STAGES.map((stage, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={stage.id}
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#22262E] text-[#F8FAFC] border border-[#30343D]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: stage.color }}
                />
                {stage.step}. {stage.title}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[#94A3B8] text-center max-w-2xl mx-auto leading-relaxed">
          <span className="font-semibold text-[#F8FAFC]">{activeStage.title}:</span>{' '}
          {activeStage.summary}
        </p>
      </div>
    </div>
  );
}
