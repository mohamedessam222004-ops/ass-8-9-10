// My Profile: photo (camera on phone or laptop, upload, remove), name + phone, delete the account.
// Backend: GET/PATCH/DELETE /user/me, PUT/DELETE /user/avatar.
(() => {
  if (!window.ArriveAuth.getSession()) return;
  const api = window.ArriveAPI, auth = window.ArriveAuth;
  const AR = window.ArrivePrefs?.lang === 'ar', LOCALE = window.ArrivePrefs?.locale || 'en-GB';
  const t = s => window.ArrivePrefs?.t ? window.ArrivePrefs.t(s) : s;
  const $ = (s, r = document) => r.querySelector(s);
  const box = $('#alert');
  const banner = (type, msg) => { box.className = 'alert ' + type; box.textContent = msg; box.hidden = false; box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const form = $('#pfForm');
  const fieldMsg = (f, name, msg) => { const row = f.querySelector(`[data-f="${name}"]`); if (!row) return; row.classList.toggle('err', !!msg); row.querySelector('.msg').textContent = msg || ''; };
  let me = null;

  // ---------------------------------------------------------------- show the profile
  function paint(p) {
    me = p;
    const av = $('#pfAvatar');
    av.querySelector('img')?.remove();
    av.classList.toggle('has-photo', !!p.image);
    if (p.image) { const img = new Image(); img.alt = ''; img.referrerPolicy = 'no-referrer'; img.src = p.image; av.append(img); }
    $('#pfRemove').hidden = !p.image;
    $('#pfName').textContent = p.fullName || p.email;
    $('#pfEmail').textContent = p.email;
    if (p.memberSince) { $('#pfSince').hidden = false; $('#pfSince').textContent = `${t('Member since')} ${new Date(p.memberSince).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' })}`; }
    form.fullName.value = p.fullName || '';
    form.phone.value = p.phone || '';
    form.email.value = p.email;
    $('#pfPhoneRemove').hidden = !p.phone;
    $('#pfDob').textContent = p.dateOfBirth ? new Date(p.dateOfBirth + 'T00:00:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }) : t('Not added yet');
    $('#pfNid').textContent = p.nationalId || '—';
    $('#pfProvider').textContent = p.provider === 'google' && !p.hasPassword ? 'Google' : p.hasPassword && p.provider === 'google' ? t('Google + password') : t('Email + password');
    $('#delPassRow').hidden = !p.hasPassword;
  }
  async function load() {
    try { paint(await api.get('/user/me')); }
    catch (e) { banner('error', e.message); }
  }
  // the header (name + photo) everywhere updates from the cached session
  const refreshHeader = () => auth.loadProfile().catch(() => {});

  // ---------------------------------------------------------------- photo
  // crop the middle square and shrink it to 256x256 JPEG (a phone photo of several MB becomes about 20-40 KB)
  function squareJpeg(source, w, h, mirror = false) {
    const side = Math.min(w, h), size = Math.min(256, side);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    if (mirror) { ctx.translate(size, 0); ctx.scale(-1, 1); }
    ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.85);
  }
  async function fileToJpeg(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
      return squareJpeg(img, img.naturalWidth, img.naturalHeight);
    } finally { URL.revokeObjectURL(url); }
  }
  async function savePhoto(dataUrl) {
    const av = $('#pfAvatar'); av.classList.add('busy');
    try {
      await api.put('/user/avatar', { image: dataUrl });
      await load(); refreshHeader();
      banner('success', 'Profile photo updated.');
    } catch (e) { banner('error', e.message || 'Could not save the photo. Try again.'); }
    finally { av.classList.remove('busy'); }
  }
  $('#pfUpload').addEventListener('click', () => { $('#pfFile').value = ''; $('#pfFile').click(); });
  $('#pfFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) && !/^image\//.test(f.type)) return banner('error', 'Choose a JPEG, PNG or WebP picture.');
    try { await savePhoto(await fileToJpeg(f)); } catch { banner('error', 'This picture could not be read. Try another one.'); }
  });
  $('#pfCapture').addEventListener('change', async e => { const f = e.target.files[0]; if (f) { try { await savePhoto(await fileToJpeg(f)); } catch { banner('error', 'This picture could not be read. Try another one.'); } } });
  $('#pfRemove').addEventListener('click', async () => {
    try { await api.del('/user/avatar'); await load(); refreshHeader(); banner('success', 'Profile photo removed.'); }
    catch (e) { banner('error', e.message); }
  });

  // ---- camera: live preview in the page (phone front/back camera, laptop webcam). The browser / app asks for permission.
  const modal = $('#camModal'), video = $('#camVideo'), shot = $('#camShot'), msg = $('#camMsg');
  let stream = null, facing = 'user', taken = null;
  const stopCam = () => { stream?.getTracks().forEach(tr => tr.stop()); stream = null; video.srcObject = null; };
  const camState = state => {
    const preview = state === 'preview';
    shot.hidden = preview; video.hidden = !preview;
    $('#camSnap').hidden = !preview; $('#camRetake').hidden = preview; $('#camUse').hidden = preview;
  };
  async function startCam() {
    stopCam(); msg.hidden = true; camState('preview');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      video.srcObject = stream; video.classList.toggle('mirror', facing === 'user');
      await video.play().catch(() => {});
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      $('#camFlip').hidden = cams.length < 2;
    } catch (e) {
      $('#camSnap').hidden = true;
      msg.hidden = false;
      msg.textContent = e?.name === 'NotAllowedError' ? t('Camera permission was denied. Allow the camera for ARRIVE in your browser or phone settings, then try again.')
        : e?.name === 'NotFoundError' ? t('No camera was found on this device.') : t('The camera could not be opened.');
    }
  }
  function openModal(m) { m.hidden = false; document.body.classList.add('pf-lock'); }
  function closeModal(m) { m.hidden = true; document.body.classList.remove('pf-lock'); if (m === modal) stopCam(); }
  async function openCamera() {
    // no live camera API (very old browser / not https): the phone's own camera app through the file picker
    if (!navigator.mediaDevices?.getUserMedia) { $('#pfCapture').value = ''; $('#pfCapture').click(); return; }
    taken = null; openModal(modal); await startCam();
  }
  $('#pfTake').addEventListener('click', openCamera);
  $('#pfCamBadge').addEventListener('click', openCamera);
  $('#camFlip').addEventListener('click', () => { facing = facing === 'user' ? 'environment' : 'user'; startCam(); });
  $('#camSnap').addEventListener('click', () => {
    if (!video.videoWidth) return;
    taken = squareJpeg(video, video.videoWidth, video.videoHeight, facing === 'user');
    shot.src = taken; camState('taken');
  });
  $('#camRetake').addEventListener('click', () => { taken = null; camState('preview'); });
  $('#camUse').addEventListener('click', async () => { const img = taken; closeModal(modal); if (img) await savePhoto(img); });

  // ---------------------------------------------------------------- name + phone
  const PHONE = /^\+?\d{8,15}$/;
  form.phone.addEventListener('input', () => fieldMsg(form, 'phone', ''));
  form.fullName.addEventListener('input', () => fieldMsg(form, 'fullName', ''));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fullName = form.fullName.value.trim().replace(/\s+/g, ' ');
    const phone = form.phone.value.replace(/[\s-]/g, '');
    let bad = false;
    if (fullName.split(' ').length < 2) { fieldMsg(form, 'fullName', t('Enter your first and last name')); bad = true; }
    if (phone && !PHONE.test(phone)) { fieldMsg(form, 'phone', t('Enter 8-15 digits, e.g. 01012345678')); bad = true; }
    if (bad) return;
    const body = {};
    if (fullName !== me.fullName) body.fullName = fullName;
    if (phone !== (me.phone || '')) body.phone = phone;
    if (!Object.keys(body).length) return banner('info', 'Nothing changed.');
    const btn = $('#pfSave'); btn.disabled = true;
    try {
      paint(await api.patch('/user/me', body));
      refreshHeader();
      banner('success', 'Your changes are saved.');
    } catch (ex) { banner('error', ex.message); }
    finally { btn.disabled = false; }
  });
  $('#pfPhoneRemove').addEventListener('click', async () => {
    try { paint(await api.patch('/user/me', { phone: '' })); banner('success', 'Phone number removed.'); }
    catch (ex) { banner('error', ex.message); }
  });

  // ---------------------------------------------------------------- delete the account
  const del = $('#delModal'), delForm = $('#delForm');
  $('#pfDelete').addEventListener('click', async () => {
    delForm.reset(); fieldMsg(delForm, 'password', ''); fieldMsg(delForm, 'confirm', '');
    openModal(del);
    (me?.hasPassword ? delForm.password : delForm.confirm).focus();
    try {
      const w = await api.get('/payment/wallet');
      const li = $('#delBalance');
      li.hidden = !(Number(w.balance) > 0);
      if (!li.hidden) li.textContent = AR ? `رصيد محفظتك (${Number(w.balance)} ج.م) هيضيع.` : `Your wallet balance (EGP ${Number(w.balance)}) will be lost.`;
    } catch { /* ignore */ }
  });
  delForm.addEventListener('submit', async e => {
    e.preventDefault();
    let bad = false;
    if (me?.hasPassword && !delForm.password.value) { fieldMsg(delForm, 'password', t('Enter your password')); bad = true; }
    if (delForm.confirm.value.trim().toUpperCase() !== 'DELETE') { fieldMsg(delForm, 'confirm', t('Type DELETE in capital letters')); bad = true; }
    if (bad) return;
    const btn = $('#delGo'); btn.disabled = true;
    try {
      await api.del('/user/me', undefined, { confirm: 'DELETE', ...(me?.hasPassword && { password: delForm.password.value }) });
      // forget this account on the device and go to the start page
      try { const k = 'arrive_accounts'; localStorage.setItem(k, JSON.stringify(JSON.parse(localStorage.getItem(k) || '[]').filter(a => a.email !== me.email))); } catch { /* ignore */ }
      await auth.logout().catch(() => {});
      location.replace('index.html?deleted=1');
    } catch (ex) {
      if (ex.status === 401) fieldMsg(delForm, 'password', t('Wrong password'));
      else { closeModal(del); banner('error', ex.message); }
    } finally { btn.disabled = false; }
  });

  // close buttons, backdrop, Escape
  document.querySelectorAll('.pf-modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) closeModal(m); });
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.pf-modal:not([hidden])').forEach(closeModal); });
  window.addEventListener('pagehide', stopCam);

  load();
})();
