/* Photorealistic 3D view (Google Map Tiles API + CesiumJS) for the hosted copy.
   Falls back to the built-in massing model if the tiles can't load. */
(() => {
  const KEY = 'AIzaSyClwaFZCczyRhs5t6oHvMLawMF7_b9y6b8';
  const BASE = 'https://cdn.jsdelivr.net/npm/cesium@1.124.0/Build/Cesium/';
  const v3 = document.getElementById('v3');
  if (!v3) return;

  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pref = true;
  try { pref = localStorage.getItem('ph3d') !== 'off'; } catch (e) {}
  let on = pref, plan = false, failed = false;
  let viewer = null, tiles = null, loading = null, cur = null;
  let target = null, range = 220, heading = 0.6, spinning = !RM, fails = 0, pin = null;

  // container that sits over the massing canvas
  const box = document.createElement('div');
  box.id = 'phv';
  box.style.cssText = 'position:absolute;inset:0;z-index:2;display:none;background:#dfe6ee;border-radius:inherit;overflow:hidden';
  v3.style.position = v3.style.position || 'relative';
  v3.prepend(box);
  const st = document.createElement('style');
  st.textContent = '#phv .cesium-viewer-bottom{top:0!important;bottom:auto!important;height:auto!important;max-height:34px;left:0;right:0;padding:6px 10px 14px;background:linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,0));font-size:10.5px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}#phv .cesium-viewer-bottom *{color:rgba(255,255,255,.92)!important;font-size:10.5px!important}#phv .cesium-credit-logoContainer{display:none!important}#phv .cesium-credit-textContainer{display:inline!important}#phv .cesium-credit-expand-link{display:none!important}#phv .cesium-credit-lightbox-overlay{display:none!important}';
  document.head.appendChild(st);
  const vb = v3.querySelector('.vizbar');
  if (vb) vb.style.zIndex = '3';
  const msg = document.createElement('div');
  msg.style.cssText = 'position:absolute;left:12px;top:12px;z-index:3;background:rgba(255,255,255,.92);border-radius:8px;padding:6px 10px;font-size:12.5px;display:none';
  v3.appendChild(msg);

  // model toggle
  const grp = document.createElement('div');
  grp.className = 'chips';
  grp.setAttribute('role', 'group');
  grp.setAttribute('aria-label', 'Model');
  grp.innerHTML = '<button type="button" class="chip" data-ph="1">Photo 3D</button><button type="button" class="chip" data-ph="0">Massing</button>';
  const holder = v3.querySelector('.vizbar > div');
  if (holder) holder.prepend(grp);
  const sun = document.getElementById('sunbar');
  const note = document.getElementById('v3note');
  const head = v3.closest('.card')?.querySelector('h3');
  const spinBtn = document.getElementById('spin');

  function syncUI() {
    const show = on && !plan && !failed;
    grp.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.ph === '1') === (on && !failed))));
    grp.querySelector('[data-ph="1"]').disabled = failed;
    box.style.display = show ? 'block' : 'none';
    if (sun) sun.style.display = show ? 'none' : '';
    if (head) head.textContent = show ? '3D model' : '3D massing model';
    const PT = 'Drag to rotate, scroll or pinch to zoom. Photorealistic 3D from Google Maps; the blue pin marks the listing.';
    if (note) {
      if (note.textContent !== PT) note.dataset.m = note.textContent;
      note.textContent = show ? PT : (note.dataset.m || note.textContent);
    }
    if (show && spinBtn) spinBtn.textContent = spinning ? 'Pause rotation' : 'Rotate';
    msg.style.display = 'none';
  }

  function loadCesium() {
    if (loading) return loading;
    window.CESIUM_BASE_URL = BASE;
    loading = new Promise((res, rej) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = BASE + 'Widgets/widgets.css';
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = BASE + 'Cesium.js';
      s.onload = () => res();
      s.onerror = () => rej(new Error('Cesium failed to load'));
      document.head.appendChild(s);
      setTimeout(() => rej(new Error('Cesium load timed out')), 20000);
    });
    return loading;
  }

  function fail(why) {
    if (failed) return;
    failed = true;
    console.warn('Photo 3D off:', why);
    syncUI();
    msg.textContent = 'Photo 3D is unavailable right now, showing the massing model.';
    msg.style.display = 'block';
    setTimeout(() => { msg.style.display = 'none'; }, 6000);
  }

  async function ensure() {
    await loadCesium();
    if (viewer) return;
    const C = window.Cesium;
    viewer = new C.Viewer(box, {
      globe: false, baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false,
      sceneModePicker: false, navigationHelpButton: false, animation: false, timeline: false,
      fullscreenButton: false, infoBox: false, selectionIndicator: false
    });
    viewer.scene.skyAtmosphere.show = false;
    viewer.scene.fog.enabled = false;
    if (viewer.scene.skyBox) viewer.scene.skyBox.show = false;
    viewer.scene.highDynamicRange = false;
    viewer.scene.postProcessStages.fxaa.enabled = true;
    viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 2);
    viewer.scene.backgroundColor = C.Color.fromCssColorString('#cfdbe6');
    tiles = await C.Cesium3DTileset.fromUrl('https://tile.googleapis.com/v1/3dtiles/root.json?key=' + KEY, { showCreditsOnScreen: true });
    viewer.scene.primitives.add(tiles);
    tiles.tileFailed.addEventListener(() => { if (++fails > 25) fail('too many tile errors'); });
    viewer.scene.preRender.addEventListener(() => {
      if (!target || !spinning || plan || !on) return;
      heading += 0.0022;
      viewer.camera.lookAt(target, new C.HeadingPitchRange(heading, -0.42, range));
    });
    const h = new C.ScreenSpaceEventHandler(viewer.scene.canvas);
    const stop = () => { if (spinning) { spinning = false; if (spinBtn) spinBtn.textContent = 'Rotate'; } };
    h.setInputAction(stop, C.ScreenSpaceEventType.LEFT_DOWN);
    h.setInputAction(stop, C.ScreenSpaceEventType.WHEEL);
    h.setInputAction(stop, C.ScreenSpaceEventType.PINCH_START);
  }

  async function show(d) {
    if (!d || !d.lat || !d.lng) { box.style.display = 'none'; return; }
    try {
      await ensure();
    } catch (e) { fail(e.message); return; }
    if (cur !== d || failed) return;
    const C = window.Cesium;
    const sz = Math.sqrt(d.bsf || d.lot || 6000);
    range = Math.min(210, Math.max(95, sz * 0.95 + (d.stories || 1) * 9));
    heading = 0.6;
    spinning = !RM;
    let p = C.Cartesian3.fromDegrees(d.lng, d.lat, 30);
    target = p;
    viewer.camera.lookAt(target, new C.HeadingPitchRange(heading, -0.42, range));
    if (pin) viewer.entities.remove(pin);
    pin = viewer.entities.add({ position: p, point: { pixelSize: 12, color: C.Color.fromCssColorString('#1240e0'), outlineColor: C.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    syncUI();
    // settle the target on the real ground / roof once the tiles near it load
    try {
      const out = await viewer.scene.clampToHeightMostDetailed([C.Cartesian3.fromDegrees(d.lng, d.lat, 30)]);
      if (cur !== d || !out[0]) return;
      const c = C.Cartographic.fromCartesian(out[0]);
      target = C.Cartesian3.fromRadians(c.longitude, c.latitude, c.height);
      pin.position = C.Cartesian3.fromRadians(c.longitude, c.latitude, c.height + 4);
      if (!spinning) viewer.camera.lookAt(target, new C.HeadingPitchRange(heading, -0.42, range));
    } catch (e) {}
  }

  grp.addEventListener('click', e => {
    const b = e.target.closest('button[data-ph]');
    if (!b || b.disabled) return;
    on = b.dataset.ph === '1';
    try { localStorage.setItem('ph3d', on ? 'on' : 'off'); } catch (e) {}
    syncUI();
    if (on && cur) show(cur);
  });
  document.getElementById('fpMode')?.addEventListener('click', e => {
    const b = e.target.closest('button[data-m]');
    if (!b) return;
    plan = b.dataset.m === 'plan';
    syncUI();
  });
  spinBtn?.addEventListener('click', () => {
    if (!(on && !plan && !failed)) return;
    spinning = !spinning;
    spinBtn.textContent = spinning ? 'Pause rotation' : 'Rotate';
  });

  if (note) new MutationObserver(() => {
    if (on && !plan && !failed && note.textContent.indexOf('Photorealistic') < 0) syncUI();
  }).observe(note, { childList: true, characterData: true, subtree: true });

  window.PH3D = {
    open(d) {
      cur = d;
      plan = false;
      if (on && !failed) show(d); else syncUI();
    }
  };
  syncUI();
})();
