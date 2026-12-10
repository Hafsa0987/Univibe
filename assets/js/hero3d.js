/* UniVibe hero 3D: rotating campus globe + orbiting event tickets (Three.js r128). */
(() => {
  const host = document.getElementById("hero3d");
  if (!host || typeof THREE === "undefined") return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || innerWidth < 980) {
    host.remove();
    return;
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    host.remove();
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0.5, 9.4);
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 0.95);
  key.position.set(4, 6, 5);
  scene.add(key);
  const rim = new THREE.PointLight(0x60a5fa, 1.4, 30);
  rim.position.set(-5, -2, 4);
  scene.add(rim);

  const rig = new THREE.Group();
  scene.add(rig);
  // --- campus globe: glowing sphere, surface dots, event pins and orbit rings ---
  const cap = new THREE.Group(); // (kept the name "cap" so the animation loop below still drives it)
  const R = 1.45;
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(R, 48, 48),
    new THREE.MeshStandardMaterial({
      color: 0x1e40af,
      roughness: 0.55,
      metalness: 0.25,
      transparent: true,
      opacity: 0.88,
    }),
  );
  const grid = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.012, 28, 18),
    new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      wireframe: true,
      transparent: true,
      opacity: 0.35,
    }),
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.14, 40, 40),
    new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.1,
      side: THREE.BackSide,
    }),
  );
  // glowing dots spread evenly over the surface (fibonacci sphere)
  const DN = 260,
    dpos = new Float32Array(DN * 3),
    ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < DN; i++) {
    const y = 1 - (i / (DN - 1)) * 2,
      r = Math.sqrt(1 - y * y),
      th = ga * i;
    dpos.set(
      [Math.cos(th) * r * R * 1.02, y * R * 1.02, Math.sin(th) * r * R * 1.02],
      i * 3,
    );
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
  const dots = new THREE.Points(
    dg,
    new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.045,
      transparent: true,
      opacity: 0.9,
    }),
  );
  // gold location pins (campus / event markers)
  const gold = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.3,
    metalness: 0.6,
    emissive: 0x7a5200,
    emissiveIntensity: 0.5,
  });
  const pins = [];
  [
    [31.5, 74.3],
    [33.7, 73.0],
    [24.8, 67.0],
    [34.0, 71.5],
    [30.2, 71.4],
    [25.4, 68.3],
    [51.5, -0.1],
    [40.7, -74.0],
  ].forEach(([lat, lon], i) => {
    const phi = ((90 - lat) * Math.PI) / 180,
      th = ((lon + 180) * Math.PI) / 180;
    const dir = new THREE.Vector3(
      -Math.sin(phi) * Math.cos(th),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(th),
    );
    const pin = new THREE.Group();
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.3, 8),
      gold,
    );
    stem.position.y = 0.15;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), gold);
    head.position.y = 0.32;
    pin.add(stem, head);
    pin.position.copy(dir.clone().multiplyScalar(R));
    pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    pin.userData = { off: i * 0.9, head };
    pins.push(pin);
    cap.add(pin);
  });
  // tilted orbit rings
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x93c5fd,
    transparent: true,
    opacity: 0.55,
  });
  const ring1 = new THREE.Mesh(
    new THREE.TorusGeometry(R * 1.45, 0.012, 8, 120),
    ringMat,
  );
  ring1.rotation.x = Math.PI / 2.6;
  ring1.rotation.y = 0.3;
  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(R * 1.7, 0.008, 8, 120),
    ringMat,
  );
  ring2.rotation.x = Math.PI / 1.8;
  ring2.rotation.y = -0.5;
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 16), gold); // small satellite riding ring 1
  ring1.add(orb);
  cap.add(core, grid, halo, dots, ring1, ring2);
  cap.rotation.x = 0.32;
  cap.rotation.z = -0.18;
  rig.add(cap);

  // --- tickets ---
  const ticketTexture = (title, sub, c1, c2) => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 300;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 512, 300);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 300);
    g.fillStyle = "rgba(255,255,255,.14)";
    g.beginPath();
    g.arc(440, 40, 120, 0, 7);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.9)";
    g.font = "700 22px Arial";
    g.fillText("UNIVIBE  •  ADMIT ONE", 32, 56);
    g.font = "800 50px Arial";
    g.fillText(title, 32, 150);
    g.font = "500 26px Arial";
    g.fillStyle = "rgba(255,255,255,.85)";
    g.fillText(sub, 32, 200);
    g.strokeStyle = "rgba(255,255,255,.5)";
    g.setLineDash([8, 8]);
    g.beginPath();
    g.moveTo(360, 20);
    g.lineTo(360, 280);
    g.stroke();
    return new THREE.CanvasTexture(c);
  };
  const defs = [
    ["Tech Fest", "12 Dec · Auditorium", "#2563eb", "#7c3aed"],
    ["Music Night", "20 Dec · Main Lawn", "#0891b2", "#2563eb"],
    ["Hackathon", "05 Jan · Lab Block", "#7c3aed", "#db2777"],
  ];
  const tickets = defs.map((d, i) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.29, 0.06),
      (() => {
        const tex = ticketTexture(...d),
          face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }),
          edge = new THREE.MeshStandardMaterial({
            color: 0xdbeafe,
            roughness: 0.5,
          });
        return [edge, edge, edge, edge, face, face];
      })(),
    );
    m.userData = {
      a: (i / defs.length) * Math.PI * 2,
      r: 3.0,
      y: [0.9, -1.1, 1.7][i],
      s: 0.35 + i * 0.07,
    };
    rig.add(m);
    return m;
  });
  // --- particles ---
  const N = 140,
    pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos.set(
      [
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 8 - 1,
      ],
      i * 3,
    );
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(
    pg,
    new THREE.PointsMaterial({
      color: 0xbfdbfe,
      size: 0.06,
      transparent: true,
      opacity: 0.85,
    }),
  );
  scene.add(points);

  const resize = () => {
    const w = host.clientWidth,
      h = host.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  addEventListener("resize", resize);
  let mx = 0,
    my = 0,
    tx = 0,
    ty = 0,
    running = true,
    t = 0;
  addEventListener("pointermove", (e) => {
    mx = (e.clientX / innerWidth - 0.5) * 2;
    my = (e.clientY / innerHeight - 0.5) * 2;
  });
  new IntersectionObserver((en) => {
    running = en[0].isIntersecting && !document.hidden;
    if (running) loop();
  }).observe(host);
  document.addEventListener("visibilitychange", () => {
    running = !document.hidden;
    if (running) loop();
  });
  let raf;
  function loop() {
    cancelAnimationFrame(raf);
    if (!running) return;
    t += 0.016;
    tx += (mx - tx) * 0.05;
    ty += (my - ty) * 0.05;
    cap.rotation.y = t * 0.35 + tx * 0.5;
    cap.rotation.x = 0.32 + ty * 0.2;
    cap.position.y = Math.sin(t * 1.2) * 0.15;
    ring1.rotation.z = t * 0.5;
    ring2.rotation.z = -t * 0.35;
    orb.position.set(
      Math.cos(t * 1.6) * R * 1.45,
      Math.sin(t * 1.6) * R * 1.45,
      0,
    );
    pins.forEach((p) => {
      const k = 1 + Math.sin(t * 2.4 + p.userData.off) * 0.25;
      p.userData.head.scale.setScalar(k);
    });
    rig.rotation.y = tx * 0.25;
    tickets.forEach((m) => {
      const u = m.userData;
      u.a += 0.006 * (1 + u.s);
      m.position.set(
        Math.cos(u.a) * u.r,
        u.y + Math.sin(t * 1.2 + u.a) * 0.2,
        Math.sin(u.a) * u.r * 0.55,
      );
      m.rotation.y = -u.a + Math.PI / 2 + 0.2;
      m.rotation.z = Math.sin(t + u.a) * 0.08;
    });
    points.rotation.y = t * 0.03;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }
  loop();
  host.classList.add("is-ready");
})();
