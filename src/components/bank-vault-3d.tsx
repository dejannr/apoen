'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DENOMINATION_IMAGE_PATHS } from '@/domain/denominations';

type Pile = { denomination: number; count: number; color: string };

export default function BankVault3D({ piles, preview = false }: { piles: Pile[]; preview?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => {});
  const labelsVisibleRef = useRef(false);
  const applyLabelsVisibility = useRef<(visible: boolean) => void>(() => {});
  const [labelsVisible, setLabelsVisible] = useState(false);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch {
      element.textContent = '3D prikaz nije dostupan u ovom pregledaču. Tvoje novčanice:';
      element.parentElement?.setAttribute('data-unavailable', 'true');
      return () => { element.textContent = ''; element.parentElement?.removeAttribute('data-unavailable'); };
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.tabIndex = preview ? -1 : 0;
    renderer.domElement.setAttribute('aria-label', preview ? 'Pregled ravni sa složenim novčanicama' : 'Prikaz novčanica. Koristi strelice na tastaturi za rotiranje.');
    element.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    let frame = 0;
    let invalidate = () => {};
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, preview ? 6 : 7.2, preview ? 4.8 : 10.8);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enabled = !preview;
    controls.target.set(0, preview ? -0.3 : 0.1, 0);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = 8;
    controls.maxDistance = 22;
    controls.enableDamping = true;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.update();
    controls.saveState();
    reset.current = () => controls.reset();
    const onKeyDown = (event: KeyboardEvent) => {
      const offsets: Record<string, [number, number]> = {
        ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0],
        ArrowUp: [0, -0.12], ArrowDown: [0, 0.12],
      };
      const offset = offsets[event.key];
      if (!offset) return;
      event.preventDefault();
      const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      spherical.theta += offset[0];
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + offset[1], controls.minPolarAngle, controls.maxPolarAngle);
      camera.position.copy(new THREE.Vector3().setFromSpherical(spherical).add(controls.target));
      controls.update();
    };
    if (!preview) renderer.domElement.addEventListener('keydown', onKeyDown);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb0a9a0, 2));
    const textures: THREE.Texture[] = [];
    let alive = true;
    let refreshLabels = () => {};
    let drawPreviewSurface = (_light: boolean) => {};
    let boardMaterial: THREE.MeshStandardMaterial | null = null;
    let gridMaterial: THREE.LineBasicMaterial | null = null;
    if (preview) {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 800;
      const context = canvas.getContext('2d');
      if (context) {
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        textures.push(texture);
        const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 7.2), material);
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = 0.002;
        scene.add(plane);
        drawPreviewSurface = (light) => {
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.fillStyle = light ? '#e9e8e4' : '#181819';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.strokeStyle = light ? 'rgba(93,95,98,0.48)' : 'rgba(112,112,118,0.5)';
          context.lineWidth = 1.5;
          context.beginPath();
          for (let x = -5.25; x <= 5.25; x += 0.5) {
            const px = ((x + 5.4) / 10.8) * canvas.width;
            context.moveTo(px, 0);
            context.lineTo(px, canvas.height);
          }
          for (let z = -3.5; z <= 3.5; z += 0.5) {
            const py = ((z + 3.6) / 7.2) * canvas.height;
            context.moveTo(0, py);
            context.lineTo(canvas.width, py);
          }
          context.stroke();
          context.globalCompositeOperation = 'destination-in';
          const horizontalFade = context.createLinearGradient(0, 0, canvas.width, 0);
          horizontalFade.addColorStop(0, 'rgba(255,255,255,0)');
          horizontalFade.addColorStop(0.1, 'rgba(255,255,255,1)');
          horizontalFade.addColorStop(0.9, 'rgba(255,255,255,1)');
          horizontalFade.addColorStop(1, 'rgba(255,255,255,0)');
          context.fillStyle = horizontalFade;
          context.fillRect(0, 0, canvas.width, canvas.height);
          const verticalFade = context.createLinearGradient(0, 0, 0, canvas.height);
          verticalFade.addColorStop(0, 'rgba(255,255,255,0)');
          verticalFade.addColorStop(0.12, 'rgba(255,255,255,1)');
          verticalFade.addColorStop(0.88, 'rgba(255,255,255,1)');
          verticalFade.addColorStop(1, 'rgba(255,255,255,0)');
          context.fillStyle = verticalFade;
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.globalCompositeOperation = 'source-over';
          texture.needsUpdate = true;
        };
      }
    } else {
      boardMaterial = new THREE.MeshStandardMaterial({ color: 0x181819, roughness: 1 });
      const board = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.08, 7.2), boardMaterial);
      board.position.y = -0.05;
      scene.add(board);
      const gridPoints: number[] = [];
      for (let x = -5.25; x <= 5.25; x += 0.5) gridPoints.push(x, 0, -3.5, x, 0, 3.5);
      for (let z = -3.5; z <= 3.5; z += 0.5) gridPoints.push(-5.25, 0, z, 5.25, 0, z);
      const gridGeometry = new THREE.BufferGeometry();
      gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3));
      gridMaterial = new THREE.LineBasicMaterial({ color: 0x515153, transparent: true, opacity: 0.55 });
      scene.add(new THREE.LineSegments(gridGeometry, gridMaterial));
    }
    const updateTheme = () => {
      const light = document.documentElement.dataset.theme === 'light';
      boardMaterial?.color.setHex(light ? 0xe9e8e4 : 0x181819);
      gridMaterial?.color.setHex(light ? 0x8d8d8b : 0x515153);
      drawPreviewSurface(light);
      refreshLabels();
      invalidate();
    };
    updateTheme();
    const themeObserver = new MutationObserver(updateTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const loader = new THREE.TextureLoader();
    const noteWidth = 2.9;
    const noteDepth = 1.335;
    const noteGap = 0.38;
    const stackGap = 0.08;
    const stackWidth = (noteWidth - stackGap) / 2;
    const stackDepth = (noteDepth - stackGap) / 2;
    const stackOffsets = [
      [-stackWidth / 2 - stackGap / 2, -stackDepth / 2 - stackGap / 2],
      [ stackWidth / 2 + stackGap / 2, -stackDepth / 2 - stackGap / 2],
      [-stackWidth / 2 - stackGap / 2,  stackDepth / 2 + stackGap / 2],
      [ stackWidth / 2 + stackGap / 2,  stackDepth / 2 + stackGap / 2],
    ] as const;
    const stackCountFor = (total: number, stackIndex: number) => {
      const fullRounds = Math.floor(total / 40);
      const remaining = total % 40;
      return fullRounds * 10 + Math.min(10, Math.max(0, remaining - stackIndex * 10));
    };
    const numberFormat = new Intl.NumberFormat('sr-Latn-RS');
    const noteWord = (count: number) => {
      const lastTwo = count % 100;
      if (lastTwo >= 11 && lastTwo <= 14) return 'novčanica';
      const last = count % 10;
      return last === 1 ? 'novčanica' : last >= 2 && last <= 4 ? 'novčanice' : 'novčanica';
    };
    const labelDrawers: Array<() => void> = [];
    const labelGroups: THREE.Group[] = [];
    refreshLabels = () => labelDrawers.forEach(draw => draw());
    const addFloatingLabel = (x: number, z: number, y: number, denomination: number, count: number, color: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 176;
      const context = canvas.getContext('2d');
      if (!context) return;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      textures.push(texture);
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(x, y, z);
      sprite.scale.set(2.25, 0.62, 1);
      sprite.renderOrder = 5;
      const labelGroup = new THREE.Group();
      labelGroup.add(sprite);
      const lineGeometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, Math.max(0.04, y - 0.32), z),
        new THREE.Vector3(x, Math.max(0.04, y - 0.71), z),
      ]);
      const lineMaterial = new THREE.LineDashedMaterial({ color, dashSize: 0.075, gapSize: 0.055, transparent: true, opacity: 0.9 });
      const line = new THREE.Line(lineGeometry, lineMaterial);
      line.computeLineDistances();
      line.renderOrder = 4;
      labelGroup.add(line);
      labelGroup.visible = labelsVisibleRef.current;
      scene.add(labelGroup);
      labelGroups.push(labelGroup);
      const draw = () => {
        const light = document.documentElement.dataset.theme === 'light';
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.beginPath();
        context.roundRect(8, 8, 624, 160, 34);
        context.fillStyle = light ? 'rgba(248,247,242,0.55)' : 'rgba(19,21,25,0.4)';
        context.fill();
        context.lineWidth = 4;
        context.strokeStyle = color;
        context.globalAlpha = 0.82;
        context.stroke();
        context.globalAlpha = 1;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.font = '750 43px system-ui, -apple-system, sans-serif';
        context.fillStyle = light ? '#191a1c' : '#f5f3ee';
        const denominationText = `${numberFormat.format(denomination)} RSD`;
        const denominationWidth = context.measureText(denominationText).width;
        const groupWidth = denominationWidth + 42;
        const groupStart = (canvas.width - groupWidth) / 2;
        context.beginPath();
        context.arc(groupStart + 13, 58, 13, 0, Math.PI * 2);
        context.fillStyle = color;
        context.fill();
        context.fillStyle = light ? '#191a1c' : '#f5f3ee';
        context.fillText(denominationText, groupStart + 42 + denominationWidth / 2, 58);
        context.font = '500 27px system-ui, -apple-system, sans-serif';
        context.fillStyle = light ? '#55585c' : '#d0d0d2';
        context.fillText(`${numberFormat.format(count)} ${noteWord(count)} · ${numberFormat.format(denomination * count)} RSD`, canvas.width / 2, 119);
        texture.needsUpdate = true;
      };
      labelDrawers.push(draw);
      draw();
    };
    const addEmptyNoteOutline = (x: number, z: number, color: string) => {
      const radius = Math.min(0.045, stackDepth * 0.08);
      const shape = new THREE.Shape();
      shape.moveTo(-stackWidth / 2 + radius, -stackDepth / 2);
      shape.lineTo(stackWidth / 2 - radius, -stackDepth / 2);
      shape.absarc(stackWidth / 2 - radius, -stackDepth / 2 + radius, radius, -Math.PI / 2, 0);
      shape.lineTo(stackWidth / 2, stackDepth / 2 - radius);
      shape.absarc(stackWidth / 2 - radius, stackDepth / 2 - radius, radius, 0, Math.PI / 2);
      shape.lineTo(-stackWidth / 2 + radius, stackDepth / 2);
      shape.absarc(-stackWidth / 2 + radius, stackDepth / 2 - radius, radius, Math.PI / 2, Math.PI);
      shape.lineTo(-stackWidth / 2, -stackDepth / 2 + radius);
      shape.absarc(-stackWidth / 2 + radius, -stackDepth / 2 + radius, radius, Math.PI, Math.PI * 1.5);
      const points = shape.getPoints(5);
      const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(x + point.x, 0.012, z + point.y)));
      const outline = new THREE.LineLoop(geometry, new THREE.LineDashedMaterial({ color, dashSize: 0.075, gapSize: 0.045, transparent: true, opacity: 0.9 }));
      outline.computeLineDistances();
      scene.add(outline);
    };
    piles.forEach(({ denomination, count, color }, i) => {
      const x = (i % 3 - 1) * (noteWidth + noteGap);
      const z = (Math.floor(i / 3) - 1) * (noteDepth + noteGap);
      const tallestStack = Math.max(...stackOffsets.map((_, stackIndex) => stackCountFor(count, stackIndex)));
      const tallestStackHeight = Math.min(1.6, tallestStack * 0.016);
      addFloatingLabel(x, z, tallestStackHeight + 0.81, denomination, count, color);
      if (!count) {
        stackOffsets.forEach(([offsetX, offsetZ]) => {
          addEmptyNoteOutline(x + offsetX, z + offsetZ, color);
        });
        return;
      }
      const paper = document.createElement('canvas');
      paper.width = 4; paper.height = 128;
      const ctx = paper.getContext('2d')!;
      ctx.fillStyle = color; ctx.fillRect(0, 0, 4, 128);
      const visibleLayers = Math.min(Math.max(...stackOffsets.map((_, stackIndex) => stackCountFor(count, stackIndex))), 32);
      for (let layer = 1; layer < visibleLayers; layer++) {
        const y = Math.round(layer * 128 / visibleLayers);
        ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fillRect(0, y, 4, 1);
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(0, y + 1, 4, 1);
      }
      const edgeTexture = new THREE.CanvasTexture(paper);
      edgeTexture.colorSpace = THREE.SRGBColorSpace;
      textures.push(edgeTexture);
      const side = new THREE.MeshStandardMaterial({ map: edgeTexture, roughness: 1 });
      const face = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const imageUrl = `/_next/image?url=${encodeURIComponent(DENOMINATION_IMAGE_PATHS[denomination])}&w=640&q=75`;
      const texture = loader.load(imageUrl, () => { if (alive) { face.needsUpdate = true; invalidate(); } });
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      textures.push(texture);
      face.map = texture;
      stackOffsets.forEach(([offsetX, offsetZ], stackIndex) => {
        const stackCount = stackCountFor(count, stackIndex);
        if (stackCount === 0) {
          addEmptyNoteOutline(x + offsetX, z + offsetZ, color);
          return;
        }
        const height = Math.min(1.6, stackCount * 0.016);
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(stackWidth, height, stackDepth), [side, side, face, side, side, side]);
        mesh.position.set(x + offsetX, height / 2 + 0.01, z + offsetZ);
        scene.add(mesh);
      });
    });
    const resize = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      if (preview) {
        const distance = camera.position.distanceTo(controls.target);
        const previewFrameWidth = Math.max(12.4, camera.aspect * 4.7);
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(previewFrameWidth / (2 * distance * camera.aspect)));
      } else {
        camera.fov = width < 600 ? 52 : 35;
      }
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      invalidate();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element); resize();
    const render = () => {
      frame = 0;
      controls.update();
      renderer.render(scene, camera);
    };
    invalidate = () => { if (!frame) frame = requestAnimationFrame(render); };
    applyLabelsVisibility.current = visible => {
      labelGroups.forEach(group => { group.visible = visible; });
      invalidate();
    };
    controls.addEventListener('change', invalidate);
    invalidate();
    return () => {
      alive = false; cancelAnimationFrame(frame); observer.disconnect(); themeObserver.disconnect();
      controls.removeEventListener('change', invalidate); controls.dispose();
      applyLabelsVisibility.current = () => {};
      renderer.domElement.removeEventListener('keydown', onKeyDown);
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => material.dispose());
        }
      });
      textures.forEach(texture => texture.dispose()); renderer.dispose(); renderer.domElement.remove(); reset.current = () => {};
    };
  }, [piles]);

  return <div className={`bank-3d-wrapper${preview ? ' bank-3d-preview' : ''}`}>
    <div ref={host} className="bank-3d-canvas" aria-label="Trodimenzionalni prikaz kamara novčanica" />
    {!preview && <div className="bank-3d-controls">
      <span>Prevuci ili koristi strelice za rotiranje</span>
      <div className="bank-3d-control-actions">
        <button type="button" aria-pressed={labelsVisible} onClick={() => {
          const visible = !labelsVisibleRef.current;
          labelsVisibleRef.current = visible;
          setLabelsVisible(visible);
          applyLabelsVisibility.current(visible);
        }}>{labelsVisible ? 'Sakrij oznake' : 'Prikaži oznake'}</button>
        <button type="button" onClick={() => reset.current()}>Početni pogled</button>
      </div>
    </div>}
    <ul className="bank-3d-accessible">{piles.map(p => <li key={p.denomination}>{new Intl.NumberFormat('sr-Latn-RS').format(p.denomination)} RSD: {p.count} novčanica</li>)}</ul>
  </div>;
}
