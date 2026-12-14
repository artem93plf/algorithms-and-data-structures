import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function makeLabelTexture(text, isStart, isDark) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;
  const r = 42;

  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.5)' : 'rgba(17,29,46,0.18)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = isStart
    ? (isDark ? '#5291ff' : '#185ee0')
    : (isDark ? '#1c2534' : '#ffffff');
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = isStart
    ? (isDark ? '#b8d4ff' : '#ffffff')
    : (isDark ? '#5291ff' : '#185ee0');
  ctx.stroke();

  ctx.fillStyle = isStart
    ? (isDark ? '#081224' : '#ffffff')
    : (isDark ? '#eef2f8' : '#111d2e');
  ctx.font = '600 40px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(text), cx, cy + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class RouteDiorama3D {
  constructor(container, { onHoverCity, reducedMotion = false } = {}) {
    this.container = container;
    this.onHoverCity = onHoverCity;
    this.reducedMotion = reducedMotion;

    this.active = false;
    this.isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    this.points = [];
    this.route = null;
    this.isPreview = false;

    this.cityRecords = [];
    this.pickMeshes = [];
    this.hoveredIndex = -1;
    this.camTween = null;
    this.clock = new THREE.Clock();
    this.rafId = null;

    this._initEngine();
    this._buildEuclideanBoard();
    this._bindEvents();
  }

  _palette() {
    return this.isDark
      ? {
          plinth: 0x182130,
          plinthRim: 0x243146,
          deck: 0x141b27,
          gridMajor: 0x33445e,
          gridMinor: 0x212c3e,
          accent: 0x5291ff,
          preview: 0xfbbf24,
          teal: 0x2dd4bf,
          stem: 0x64748b,
          orb: 0xe2e8f0,
          hemiSky: 0xe2e8f0,
          hemiGround: 0x0f172a,
        }
      : {
          plinth: 0xe7edf6,
          plinthRim: 0xd5dfed,
          deck: 0xffffff,
          gridMajor: 0xc5d2e3,
          gridMinor: 0xe4ebf4,
          accent: 0x185ee0,
          preview: 0xd97706,
          teal: 0x0d8a7e,
          stem: 0x7b8da3,
          orb: 0xffffff,
          hemiSky: 0xffffff,
          hemiGround: 0xcbd5e1,
        };
  }

  _initEngine() {
    this.scene = new THREE.Scene();

    const w = Math.max(1, this.container.clientWidth || 640);
    const h = Math.max(1, this.container.clientHeight || 380);

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 120);
    this.camera.position.set(0, 13.2, 14.8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.05;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 28;
    this.controls.target.set(0, 0.25, 0);
    this.controls.autoRotate = false;

    const pal = this._palette();
    this.hemiLight = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 1.0);
    this.hemiLight.position.set(0, 18, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    this.keyLight.position.set(8, 16, 10);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 42;
    const d = 9.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.baseGroup = new THREE.Group();
    this.citiesGroup = new THREE.Group();
    this.routesGroup = new THREE.Group();
    this.scene.add(this.baseGroup, this.citiesGroup, this.routesGroup);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-99, -99);
  }

  _buildEuclideanBoard() {
    this._clearGroup(this.baseGroup);
    const pal = this._palette();

    // Clean Flat Architectural Euclidean Platform
    const plinthGeo = new RoundedBoxGeometry(14.4, 0.44, 14.4, 4, 0.16);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: pal.plinth,
      roughness: 0.48,
      metalness: 0.05,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.24;
    plinth.receiveShadow = true;
    this.baseGroup.add(plinth);

    const deckGeo = new THREE.PlaneGeometry(13.4, 13.4);
    deckGeo.rotateX(-Math.PI / 2);
    const deckMat = new THREE.MeshStandardMaterial({
      color: pal.deck,
      roughness: 0.72,
      metalness: 0.02,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = 0.0;
    deck.receiveShadow = true;
    this.baseGroup.add(deck);

    const grid = new THREE.GridHelper(13.2, 12, pal.gridMajor, pal.gridMinor);
    grid.position.y = 0.01;
    grid.material.transparent = true;
    grid.material.opacity = this.isDark ? 0.45 : 0.65;
    this.baseGroup.add(grid);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this.controls.addEventListener('start', () => {
      this.camTween = null;
    });

    dom.addEventListener('pointermove', (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.pointerPx = [e.clientX - rect.left, e.clientY - rect.top];
      this._updateHover();
    });

    dom.addEventListener('pointerleave', () => {
      this.pointer.set(-99, -99);
      this._setHovered(-1);
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
  }

  _updateHover() {
    if (!this.active || !this.pickMeshes.length) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
    if (hits.length > 0) {
      this._setHovered(hits[0].object.userData.cityIndex);
    } else {
      this._setHovered(-1);
    }
  }

  _setHovered(index) {
    if (this.hoveredIndex === index && index === -1) return;
    this.hoveredIndex = index;
    if (index >= 0 && this.points[index]) {
      const stepIdx = this.route ? this.route.indexOf(index) : -1;
      this.onHoverCity?.({
        index,
        point: this.points[index],
        step: stepIdx >= 0 ? stepIdx + 1 : null,
        screen: this.pointerPx,
      });
    } else {
      this.onHoverCity?.(null);
    }
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children.pop();
      this._disposeNode(child);
    }
  }

  _disposeNode(node) {
    node.traverse?.((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
    });
  }

  _normalizePoints(points) {
    if (!points.length) return [];
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const extent = 10.2;

    return points.map(([x, y]) => {
      const wx = ((x - midX) / span) * extent;
      const wz = -((y - midY) / span) * extent;
      return new THREE.Vector3(wx, 0, wz);
    });
  }

  updateData({ points, route, isPreview = false }) {
    this.points = points || [];
    this.route = route || null;
    this.isPreview = isPreview;
    this._rebuildSceneObjects();
    if (this.active) this.renderOnce();
  }

  _rebuildSceneObjects() {
    this._clearGroup(this.citiesGroup);
    this._clearGroup(this.routesGroup);
    this.cityRecords = [];
    this.pickMeshes = [];

    if (!this.points.length) return;
    const pal = this._palette();
    const worldPts = this._normalizePoints(this.points);
    const startCity = this.route?.[0] ?? -1;
    const dense = worldPts.length > 26;

    const pinHeight = 0.56;
    const orbRadius = dense ? 0.16 : 0.20;
    const sphereGeo = new THREE.SphereGeometry(orbRadius, 24, 24);
    const padGeo = new THREE.RingGeometry(orbRadius * 0.85, orbRadius * 1.4, 28);
    padGeo.rotateX(-Math.PI / 2);

    // 1. Uniform Euclidean City Pins
    worldPts.forEach((basePos, idx) => {
      const isStart = idx === startCity;
      const topPos = new THREE.Vector3(basePos.x, pinHeight, basePos.z);
      const grp = new THREE.Group();

      const padMat = new THREE.MeshBasicMaterial({
        color: isStart ? pal.teal : pal.accent,
        transparent: true,
        opacity: isStart ? 0.7 : 0.32,
        side: THREE.DoubleSide,
      });
      const pad = new THREE.Mesh(padGeo.clone(), padMat);
      pad.position.set(basePos.x, 0.015, basePos.z);
      grp.add(pad);

      const stemGeo = new THREE.CylinderGeometry(0.045, 0.065, pinHeight, 14);
      const stemMat = new THREE.MeshStandardMaterial({
        color: isStart ? pal.accent : pal.stem,
        roughness: 0.4,
        metalness: 0.25,
      });
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(basePos.x, pinHeight / 2, basePos.z);
      stem.castShadow = true;
      grp.add(stem);

      const orbMat = new THREE.MeshPhysicalMaterial({
        color: isStart ? pal.teal : pal.orb,
        roughness: 0.22,
        metalness: 0.1,
        clearcoat: 0.85,
      });
      const orb = new THREE.Mesh(sphereGeo.clone(), orbMat);
      orb.position.copy(topPos);
      orb.castShadow = true;
      grp.add(orb);

      const hitGeo = new THREE.SphereGeometry(orbRadius * 2.2, 10, 10);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.copy(topPos);
      hitMesh.userData.cityIndex = idx;
      grp.add(hitMesh);
      this.pickMeshes.push(hitMesh);

      const tex = makeLabelTexture(idx + 1, isStart, this.isDark);
      const spriteMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      const labelScale = dense ? 0.54 : 0.64;
      sprite.scale.set(labelScale, labelScale, 1);
      sprite.position.set(topPos.x, topPos.y + orbRadius + 0.30, topPos.z);
      sprite.renderOrder = 10;
      grp.add(sprite);

      this.citiesGroup.add(grp);
      this.cityRecords.push({ basePos, topPos, orb });
    });

    // 2. Straight 3D Euclidean Route Segments + Direction Cones
    if (!this.route || this.route.length < 2) return;

    const lineColor = this.isPreview ? pal.preview : pal.accent;
    const segMat = new THREE.MeshStandardMaterial({
      color: lineColor,
      roughness: 0.3,
      metalness: 0.15,
    });
    const shadowLinePts = [];
    const upAxis = new THREE.Vector3(0, 1, 0);
    const tubeRadius = dense ? 0.038 : 0.048;
    const coneGeo = new THREE.ConeGeometry(tubeRadius * 2.3, tubeRadius * 5.5, 14);

    const n = this.route.length;
    for (let i = 0; i < n; i += 1) {
      const recA = this.cityRecords[this.route[i]];
      const recB = this.cityRecords[this.route[(i + 1) % n]];
      const pA = recA.topPos;
      const pB = recB.topPos;
      const dir = new THREE.Vector3().subVectors(pB, pA);
      const len = dir.length();
      if (len < 1e-4) continue;

      const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(upAxis, dir.clone().normalize());

      const cylGeo = new THREE.CylinderGeometry(tubeRadius, tubeRadius, len, 12);
      const cyl = new THREE.Mesh(cylGeo, segMat);
      cyl.position.copy(mid);
      cyl.quaternion.copy(quat);
      cyl.castShadow = true;
      this.routesGroup.add(cyl);

      // Subtle directional cone at midpoint
      if (len > 0.75) {
        const cone = new THREE.Mesh(coneGeo, segMat);
        cone.position.copy(mid);
        cone.quaternion.copy(quat);
        this.routesGroup.add(cone);
      }

      shadowLinePts.push(new THREE.Vector3(recA.basePos.x, 0.02, recA.basePos.z));
    }

    if (shadowLinePts.length > 1) {
      shadowLinePts.push(shadowLinePts[0].clone());
      const trackGeo = new THREE.BufferGeometry().setFromPoints(shadowLinePts);
      const trackMat = new THREE.LineBasicMaterial({
        color: lineColor,
        transparent: true,
        opacity: 0.22,
      });
      this.routesGroup.add(new THREE.Line(trackGeo, trackMat));
    }
  }

  setTheme(isDark) {
    if (this.isDark === isDark) return;
    this.isDark = isDark;
    const pal = this._palette();
    this.hemiLight.color.setHex(pal.hemiSky);
    this.hemiLight.groundColor.setHex(pal.hemiGround);
    this._buildEuclideanBoard();
    this._rebuildSceneObjects();
    if (this.active) this.renderOnce();
  }

  resetView() {
    const targetPos = new THREE.Vector3(0, 13.2, 14.8);
    const targetLook = new THREE.Vector3(0, 0.25, 0);
    if (this.reducedMotion) {
      this.camera.position.copy(targetPos);
      this.controls.target.copy(targetLook);
      this.controls.update();
      this.renderOnce();
      return;
    }
    this.camTween = {
      fromPos: this.camera.position.clone(),
      toPos: targetPos,
      fromTarget: this.controls.target.clone(),
      toTarget: targetLook,
      elapsed: 0,
      duration: 0.55,
    };
  }

  resize() {
    if (!this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.active) this.renderOnce();
  }

  setActive(active) {
    this.active = active;
    if (active) {
      this.resize();
      this.clock.getDelta();
      this._startLoop();
    } else {
      this._stopLoop();
      this._setHovered(-1);
    }
  }

  renderOnce() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  _startLoop() {
    if (this.rafId !== null) return;
    const tick = () => {
      if (!this.active) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.05, this.clock.getDelta());

      if (this.camTween) {
        this.camTween.elapsed += dt;
        const t = Math.min(1, this.camTween.elapsed / this.camTween.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        this.camera.position.lerpVectors(this.camTween.fromPos, this.camTween.toPos, ease);
        this.controls.target.lerpVectors(this.camTween.fromTarget, this.camTween.toTarget, ease);
        if (t >= 1) this.camTween = null;
      }

      this.cityRecords.forEach((rec, idx) => {
        const targetS = idx === this.hoveredIndex ? 1.3 : 1.0;
        const nextS = rec.orb.scale.x + (targetS - rec.orb.scale.x) * 0.2;
        rec.orb.scale.setScalar(nextS);
      });

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
