import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

function createDocumentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep translucent glass backing
    const bg = ctx.createLinearGradient(0, 0, 512, 640);
    bg.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    bg.addColorStop(0.5, 'rgba(237, 233, 255, 0.14)');
    bg.addColorStop(1, 'rgba(56, 189, 248, 0.16)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 640);

    // Subtle border highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 492, 620);

    // Header bar
    ctx.fillStyle = 'rgba(121, 87, 255, 0.85)';
    ctx.beginPath();
    ctx.roundRect(48, 52, 118, 18, 9);
    ctx.fill();

    // Accent badge line
    ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.beginPath();
    ctx.roundRect(48, 86, 260, 12, 6);
    ctx.fill();

    // Simulated document lines
    const rows = [
      { y: 148, w: 380, a: 0.72 },
      { y: 178, w: 340, a: 0.56 },
      { y: 208, w: 405, a: 0.62 },
      { y: 238, w: 280, a: 0.48 },
      { y: 294, w: 390, a: 0.68 },
      { y: 324, w: 350, a: 0.52 },
      { y: 354, w: 310, a: 0.58 },
      { y: 416, w: 190, a: 0.78, color: '#8B7CF6' },
      { y: 452, w: 390, a: 0.6 },
      { y: 482, w: 360, a: 0.5 },
      { y: 512, w: 295, a: 0.54 },
    ];
    rows.forEach((r) => {
      ctx.fillStyle = r.color ?? `rgba(255, 255, 255, ${r.a})`;
      ctx.beginPath();
      ctx.roundRect(48, r.y, r.w, 12, 6);
      ctx.fill();
    });

    // Small check accent corner
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(432, 560, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(420, 560);
    ctx.lineTo(429, 570);
    ctx.lineTo(446, 549);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlyphCardTexture(glyph: string, label: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(18, 22, 52, 0.88)';
    ctx.beginPath();
    ctx.roundRect(6, 6, 244, 148, 24);
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 6, 244, 148, 24);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 62px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, 128, 66);

    ctx.fillStyle = 'rgba(237, 233, 255, 0.82)';
    ctx.font = '500 22px "DM Sans", system-ui, sans-serif';
    ctx.fillText(label, 128, 124);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function HeroScene3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || 520;
    const height = container.clientHeight || 460;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.3, 8.6);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Lighting rig: warm-neutral key + cool electric fill + indigo rim
    const hemi = new THREE.HemisphereLight(0xdce8ff, 0x1e1848, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(5, 6, 6);
    scene.add(keyLight);

    const purpleLight = new THREE.PointLight(0x7957ff, 18, 22);
    purpleLight.position.set(-4.2, 2.2, 3.5);
    scene.add(purpleLight);

    const blueLight = new THREE.PointLight(0x38bdf8, 16, 22);
    blueLight.position.set(4.5, -2.0, 3.2);
    scene.add(blueLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Hero composite group
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const docGroup = new THREE.Group();
    rootGroup.add(docGroup);

    const docTexture = createDocumentTexture();
    docTexture.anisotropy = maxAniso;

    // 1. Primary frosted glass document plate
    const docGeo = new THREE.BoxGeometry(2.85, 3.6, 0.14);
    const docMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.72,
      transparent: true,
      opacity: isSoftwareGl ? 0.52 : 0.96,
      ior: 1.5,
      thickness: 0.6,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      depthWrite: false,
    });
    const docPlate = new THREE.Mesh(docGeo, docMat);
    docPlate.renderOrder = 2;
    docGroup.add(docPlate);

    // 2. Printed crisp UI overlay plane slightly in front of glass plate
    const faceGeo = new THREE.PlaneGeometry(2.74, 3.48);
    const faceMat = new THREE.MeshBasicMaterial({
      map: docTexture,
      transparent: true,
      depthWrite: false,
    });
    const docFace = new THREE.Mesh(faceGeo, faceMat);
    docFace.position.z = 0.08;
    docFace.renderOrder = 3;
    docGroup.add(docFace);

    // 3. Secondary offset backing slab for depth
    const backSlabGeo = new THREE.BoxGeometry(2.8, 3.5, 0.08);
    const backSlabMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e44,
      roughness: 0.45,
      metalness: 0.35,
      transparent: true,
      opacity: 0.78,
    });
    const backSlab = new THREE.Mesh(backSlabGeo, backSlabMat);
    backSlab.position.set(0.32, -0.26, -0.36);
    backSlab.rotation.z = -0.05;
    docGroup.add(backSlab);

    // 4. Metallic beveled trim frame accent
    const trimGeo = new THREE.BoxGeometry(2.94, 3.69, 0.04);
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x7957ff,
      emissive: 0x4b2be0,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.85,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.z = 0.0;
    docGroup.add(trim);

    // 5. Orbital energy rings
    const ringOuterGeo = new THREE.TorusGeometry(2.85, 0.025, 16, 100);
    const ringOuterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.8,
    });
    const ringOuter = new THREE.Mesh(ringOuterGeo, ringOuterMat);
    ringOuter.rotation.set(1.18, 0.35, 0.12);
    rootGroup.add(ringOuter);

    const ringInnerGeo = new THREE.TorusGeometry(2.38, 0.02, 16, 96);
    const ringInnerMat = new THREE.MeshStandardMaterial({
      color: 0x7957ff,
      emissive: 0x7957ff,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.75,
    });
    const ringInner = new THREE.Mesh(ringInnerGeo, ringInnerMat);
    ringInner.rotation.set(-0.95, -0.45, 0.3);
    rootGroup.add(ringInner);

    // 6. Floating language symbol cards
    const glyphConfigs = [
      { glyph: 'અ', label: 'Gujarati', color: '#8B7CF6', pos: [-2.45, 1.38, 0.9], rot: 0.18 },
      { glyph: 'हि', label: 'Hindi', color: '#6655E8', pos: [2.52, 1.15, 0.75], rot: -0.2 },
      { glyph: '文', label: 'Chinese', color: '#8B7CF6', pos: [2.38, -1.28, 1.05], rot: -0.14 },
      { glyph: 'Ñ', label: 'Español', color: '#6655E8', pos: [-2.35, -1.18, 0.95], rot: 0.15 },
      { glyph: 'ع', label: 'Arabic', color: '#A599FA', pos: [0.15, 2.38, 0.65], rot: 0.02 },
    ];
    const glyphMeshes: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];
    const cardGeo = new THREE.PlaneGeometry(1.12, 0.7);
    const disposableTextures: THREE.Texture[] = [docTexture];
    const disposableMaterials: THREE.Material[] = [
      docMat,
      faceMat,
      backSlabMat,
      trimMat,
      ringOuterMat,
      ringInnerMat,
    ];

    glyphConfigs.forEach((cfg, idx) => {
      const tex = createGlyphCardTexture(cfg.glyph, cfg.label, cfg.color);
      tex.anisotropy = maxAniso;
      disposableTextures.push(tex);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        side: THREE.DoubleSide,
      });
      disposableMaterials.push(mat);
      const mesh = new THREE.Mesh(cardGeo, mat);
      mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      mesh.rotation.y = cfg.rot;
      mesh.renderOrder = 4;
      rootGroup.add(mesh);
      glyphMeshes.push({ mesh, baseY: cfg.pos[1], phase: idx * 1.25 });
    });

    // 7. Glowing AI orbs
    const orbGeo = new THREE.SphereGeometry(0.16, 24, 24);
    const orbPurpleMat = new THREE.MeshStandardMaterial({
      color: 0xa78bfa,
      emissive: 0x7957ff,
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.3,
    });
    const orbBlueMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.35,
      roughness: 0.15,
      metalness: 0.3,
    });
    disposableMaterials.push(orbPurpleMat, orbBlueMat);

    const orbs: Array<{ mesh: THREE.Mesh; radius: number; speed: number; offset: number; yAmp: number }> = [];
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(orbGeo, i % 2 === 0 ? orbPurpleMat : orbBlueMat);
      const scale = 0.65 + (i % 3) * 0.35;
      mesh.scale.setScalar(scale);
      rootGroup.add(mesh);
      orbs.push({
        mesh,
        radius: 2.3 + (i % 2) * 0.65,
        speed: 0.32 + i * 0.06,
        offset: (i * Math.PI * 2) / 6,
        yAmp: 0.9 + (i % 3) * 0.35,
      });
    }

    // 8. Instanced ambient particles
    const particleCount = 64;
    const pGeo = new THREE.SphereGeometry(0.032, 8, 8);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xede9ff,
      transparent: true,
      opacity: 0.65,
    });
    disposableMaterials.push(pMat);
    const particles = new THREE.InstancedMesh(pGeo, pMat, particleCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < particleCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const r = 2.8 + Math.random() * 2.6;
      dummy.position.set(
        Math.cos(theta) * r,
        (Math.random() - 0.5) * 5.2,
        (Math.random() - 0.5) * 3.8 - 0.5,
      );
      const s = 0.4 + Math.random() * 1.1;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      particles.setMatrixAt(i, dummy.matrix);
    }
    particles.instanceMatrix.needsUpdate = true;
    particles.computeBoundingSphere();
    scene.add(particles);

    // Pre-allocated pointer state
    const pointer = { x: 0, y: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 8);
    };

    const renderFrame = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      if (!prefersReduced) {
        docGroup.position.y = Math.sin(t * 0.9) * 0.14;
        docGroup.rotation.y = THREE.MathUtils.damp(docGroup.rotation.y, -0.22 + pointer.x * 0.25, 4, dt);
        docGroup.rotation.x = THREE.MathUtils.damp(docGroup.rotation.x, 0.06 - pointer.y * 0.16, 4, dt);

        ringOuter.rotation.z = t * 0.16;
        ringInner.rotation.z = -t * 0.22;
        particles.rotation.y = t * 0.035;

        glyphMeshes.forEach((g) => {
          g.mesh.position.y = g.baseY + Math.sin(t * 1.15 + g.phase) * 0.16;
        });

        orbs.forEach((o) => {
          const angle = t * o.speed + o.offset;
          o.mesh.position.set(
            Math.cos(angle) * o.radius,
            Math.sin(angle * 1.3) * o.yAmp,
            Math.sin(angle) * 1.25,
          );
        });
      }

      renderer.render(scene, camera);

      if (prefersReduced) return;
      if (isSoftwareGl) afterDraw(renderFrame);
      else frameId = requestAnimationFrame(renderFrame);
    };

    renderFrame();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      docGeo.dispose();
      faceGeo.dispose();
      backSlabGeo.dispose();
      trimGeo.dispose();
      ringOuterGeo.dispose();
      ringInnerGeo.dispose();
      cardGeo.dispose();
      orbGeo.dispose();
      pGeo.dispose();
      disposableTextures.forEach((tx) => tx.dispose());
      disposableMaterials.forEach((mt) => mt.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="relative h-[360px] w-full sm:h-[420px] lg:h-[500px]"
      aria-label="Interactive 3D illustration of a glass document with multilingual symbols"
    />
  );
}
