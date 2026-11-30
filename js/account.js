const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwOrMEX19gFv0YkVnKnimA9lV3B4iFuy9hIFgaS7eCvxyLTD4LAFzzGmktGe7qsbqo-DA/exec';

async function callGas(fn, args = []) {
  const res = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ fn: fn, args: args })
  });
  if (!res.ok) {
    throw new Error('Network error (' + res.status + ') contacting Apps Script.');
  }
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || ('Error running ' + fn));
  }
  return data.result;
}

(function () {
  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function getAvatarStorageKey(name) {
    return `upton_avatar_${String(name || 'user').trim().toLowerCase()}`;
  }

  function renderAvatar(picDataUrl, initials) {
    const avatarEl = document.getElementById('acctAvatar');
    if (!avatarEl) return;
    if (picDataUrl) {
      avatarEl.innerHTML = `<img src="${picDataUrl}" alt="Profile" onerror="this.parentElement.textContent='${initials}'" />`;
    } else {
      avatarEl.textContent = initials;
    }
  }

  function findActiveSession() {
    for (const store of [sessionStorage, localStorage]) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        try {
          const parsed = JSON.parse(store.getItem(key));
          if (parsed && parsed.email && (parsed.authType || parsed.password || parsed.credential)) {
            return { store, key, data: parsed };
          }
        } catch (_) {}
      }
    }
    return null;
  }

  window.syncAccountHeader = function () {
    const nameInput = document.getElementById('invigilatorName');
    const emailHint = document.getElementById('loggedInEmailHint');
    const rawName = (nameInput?.value || '').trim();

    const savedOverride = localStorage.getItem('upton_custom_invig_name');
    if (savedOverride && nameInput && rawName && savedOverride !== rawName) {
      nameInput.value = savedOverride;
    }

    const finalName = (nameInput?.value || 'Invigilator').trim();
    const savedPhoto = localStorage.getItem(getAvatarStorageKey(finalName)) || '';

    renderAvatar(savedPhoto, getInitials(finalName));

    const displayEl = document.getElementById('acctDisplayName');
    const menuNameEl = document.getElementById('acctMenuFullName');
    const menuEmailEl = document.getElementById('acctMenuEmail');

    if (displayEl) displayEl.textContent = finalName;
    if (menuNameEl) menuNameEl.textContent = finalName;
    if (menuEmailEl && emailHint) {
      menuEmailEl.textContent = emailHint.textContent.replace(/^Signed in as\s*/i, '');
    }
  };

  window.handleAvatarUpload = function (input) {
    const file = input.files && input.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');

        const size = Math.min(img.width, img.height);
        const sx = (img.width - size) / 2;
        const sy = (img.height - size) / 2;
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 128, 128);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const currentName = (document.getElementById('invigilatorName')?.value || 'user').trim();

        try {
          localStorage.setItem(getAvatarStorageKey(currentName), dataUrl);
          renderAvatar(dataUrl, getInitials(currentName));
        } catch (err) {
          alert('Could not save photo — browser storage is full.');
        }

        document.getElementById('acctMenuWrap')?.classList.remove('open');
        input.value = '';
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  };

  window.toggleAccountMenu = function (e) {
    if (e) e.stopPropagation();
    window.closeMobileNav();
    const wrap = document.getElementById('acctMenuWrap');
    const btn = document.getElementById('acctTriggerBtn');
    if (!wrap) return;
    const isOpen = wrap.classList.toggle('open');
    if (btn) btn.setAttribute('aria-expanded', isOpen);
  };

  /* Edit Name Modal */
  window.openEditNameModal = function () {
    document.getElementById('acctMenuWrap')?.classList.remove('open');
    const modal = document.getElementById('editNameModal');
    const input = document.getElementById('editNameInput');
    const err = document.getElementById('editNameErr');
    const currentName = (document.getElementById('invigilatorName')?.value || '').trim();

    if (err) err.textContent = '';
    if (input) input.value = currentName;
    if (modal) modal.classList.add('show');

    requestAnimationFrame(() => {
      if (input) {
        input.focus();
        input.select();
      }
    });
  };

  window.closeEditNameModal = function () {
    document.getElementById('editNameModal')?.classList.remove('show');
  };

  window.saveEditedName = async function () {
    const input = document.getElementById('editNameInput');
    const err = document.getElementById('editNameErr');
    const saveBtn = document.querySelector('#editNameModal .guide-btn-pri');
    const newName = (input?.value || '').replace(/\s+/g, ' ').trim();

    if (!newName) {
      if (err) err.textContent = 'Please enter your full name.';
      input?.focus();
      return;
    }

    const nameField = document.getElementById('invigilatorName');
    const sigField = document.getElementById('signature');
    const oldName = (nameField?.value || document.getElementById('acctMenuFullName')?.textContent || '').trim();

    if (oldName === newName) {
      window.closeEditNameModal();
      return;
    }

    // Update the Google Sheet roster, Drafts, and personal summary tab
    const session = findActiveSession();
    if (session && typeof callGas === 'function') {
      try {
        if (err) err.textContent = '';
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.textContent = 'Saving...';
        }

        await callGas('updateInvigilatorName', [
          newName,
          session.data.email || '',
          session.data.password || '',
          session.data.authType || '',
          session.data.credential || ''
        ]);

        // Keep stored login session in sync
        session.data.name = newName;
        session.data.invigilatorName = newName;
        session.store.setItem(session.key, JSON.stringify(session.data));
      } catch (e) {
        if (err) err.textContent = e.message || 'Could not update name in spreadsheet.';
        return;
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Name';
        }
      }
    }

    // Migrate local avatar photo to the new name key
    const oldPhoto = localStorage.getItem(getAvatarStorageKey(oldName));
    if (oldPhoto && oldName.toLowerCase() !== newName.toLowerCase()) {
      localStorage.setItem(getAvatarStorageKey(newName), oldPhoto);
      localStorage.removeItem(getAvatarStorageKey(oldName));
    }

    if (nameField) {
      nameField.value = newName;
      nameField.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (sigField && (!sigField.value.trim() || sigField.value.trim() === oldName)) {
      sigField.value = newName;
    }

    localStorage.setItem('upton_custom_invig_name', newName);
    if (typeof saveLocalDraft === 'function') saveLocalDraft();

    window.syncAccountHeader();
    window.closeEditNameModal();
  };

  /* Sign Out Modal */
  window.openSignOutModal = function () {
    document.getElementById('acctMenuWrap')?.classList.remove('open');
    document.getElementById('signOutModal')?.classList.add('show');
  };

  window.closeSignOutModal = function () {
    document.getElementById('signOutModal')?.classList.remove('show');
  };

  window.confirmSignOut = function () {
    window.closeSignOutModal();
    if (typeof signOutUser === 'function') {
      signOutUser();
    } else {
      window.location.href = './login.html';
    }
  };

  /* Mobile Hamburger Menu */
  window.toggleMobileNav = function (e) {
    if (e) e.stopPropagation();
    document.getElementById('acctMenuWrap')?.classList.remove('open');
    const btn = document.getElementById('hamburgerBtn');
    const links = document.getElementById('portalNavLinks');
    if (!btn || !links) return;
    const isOpen = links.classList.toggle('open');
    btn.classList.toggle('open', isOpen);
    btn.setAttribute('aria-expanded', isOpen);
  };

  window.closeMobileNav = function () {
    document.getElementById('portalNavLinks')?.classList.remove('open');
    document.getElementById('hamburgerBtn')?.classList.remove('open');
    document.getElementById('hamburgerBtn')?.setAttribute('aria-expanded', 'false');
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#acctMenuWrap')) {
      document.getElementById('acctMenuWrap')?.classList.remove('open');
      document.getElementById('acctTriggerBtn')?.setAttribute('aria-expanded', 'false');
    }
    if (!e.target.closest('.portal-nav-left')) {
      window.closeMobileNav();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.getElementById('acctMenuWrap')?.classList.remove('open');
      window.closeMobileNav();
      window.closeEditNameModal();
      window.closeSignOutModal();
    }
  });

  window.addEventListener('DOMContentLoaded', () => {
    window.syncAccountHeader();
    const nameInput = document.getElementById('invigilatorName');
    if (nameInput) {
      new MutationObserver(window.syncAccountHeader).observe(nameInput, {
        attributes: true,
        attributeFilter: ['value']
      });
    }
    setTimeout(window.syncAccountHeader, 500);
  });
})();