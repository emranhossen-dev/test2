/**
 * app.js
 * Minimalist 100vh Client Secure Portal Controller
 * Decrypts Google Drive delivery assets using 6-digit PIN: 476272
 */

(() => {
  'use strict';

  // --- CRYPTOGRAPHICALLY ENCRYPTED GOOGLE DRIVE PAYLOAD ---
  // PBKDF2 (100,000 rounds) + AES-GCM-256 derived from PIN "476272"
  const ENCRYPTED_DELIVERY_PACKAGE = {
    salt: [222, 127, 214, 166, 61, 80, 176, 4, 137, 64, 167, 161, 129, 253, 76, 55],
    iv: [205, 58, 198, 144, 8, 157, 80, 74, 136, 108, 184, 0],
    encryptedHex: "cabb169f7971a947220be8ea6653bf49b83f5e60fea02f82680ad6d5ddf44042f14f140ebae159f58fc2526643db95e865bb1a28cd0e1cabff2b2bcaa42b50265c8dd22e08001cf257df804af92e166f10ee96de71446bb99d866b33c64b0853cd48b6ac84701f78016fd89e355369bcc481425e1dd3da45c6c69e669dca388dfdf6a67438952b8e522654be30d72b7dcac60ce27cd1b3fc060cb582a276269c3985eaa57020841ccdaedd2751af95f2f79ef0302492bc73ae06f6d6e24d14dfe37989e8118e168c33cc3b94eb262f7b825916e9ec73e4d03438db358df317c116be1a8eea7809c69e1d3672afabfddda325743ced61a0dacc56efe1ced1f6e25af269d5dc0a904a25a18579623c6cb4a714884d9077b4bf43b20df5fc543794318199d431707965546907b23083e9ac2d314f37aef66661e6e9ff5d7e37"
  };

  // Application State
  const state = {
    isUnlocked: false,
    enteredPin: '',
    failedAttempts: 0
  };

  // DOM Elements
  const el = {
    btnSoundToggle: document.getElementById('btn-sound-toggle'),
    soundIconOn: document.getElementById('sound-icon-on'),
    soundIconOff: document.getElementById('sound-icon-off'),
    btnLockNow: document.getElementById('btn-lock-now'),

    viewLocked: document.getElementById('view-locked'),
    viewUnlocked: document.getElementById('view-unlocked'),

    pinCard: document.getElementById('pin-card'),
    vaultEmblem: document.getElementById('vault-emblem'),
    pinSlots: document.querySelectorAll('.pin-slot'),
    pinStatusMsg: document.getElementById('pin-status-message'),
    keypad: document.getElementById('pin-keypad'),
    physicalPinInput: document.getElementById('physical-pin-input'),

    driveFolderName: document.getElementById('drive-folder-name'),
    driveLinkInput: document.getElementById('drive-link-input'),
    btnCopyDrive: document.getElementById('btn-copy-drive'),
    copyBtnText: document.getElementById('copy-btn-text'),
    btnOpenDrive: document.getElementById('btn-open-drive'),

    toastContainer: document.getElementById('toast-container')
  };

  // --- CRYPTO HELPER ---
  function hexToUint8Array(hexString) {
    const bytes = new Uint8Array(hexString.length / 2);
    for (let i = 0; i < hexString.length; i += 2) {
      bytes[i / 2] = parseInt(hexString.substr(i, 2), 16);
    }
    return bytes;
  }

  async function attemptDecryption(pin) {
    try {
      const pinBuffer = new TextEncoder().encode(String(pin));
      const salt = new Uint8Array(ENCRYPTED_DELIVERY_PACKAGE.salt);
      const iv = new Uint8Array(ENCRYPTED_DELIVERY_PACKAGE.iv);
      const ciphertext = hexToUint8Array(ENCRYPTED_DELIVERY_PACKAGE.encryptedHex);

      const baseKey = await crypto.subtle.importKey(
        'raw',
        pinBuffer,
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
      );

      const aesKey = await crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: salt,
          iterations: 100000,
          hash: 'SHA-256'
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );

      const decryptedBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv },
        aesKey,
        ciphertext
      );

      const decryptedText = new TextDecoder().decode(decryptedBuf);
      return JSON.parse(decryptedText);
    } catch (e) {
      return null;
    }
  }

  // --- PIN MANAGEMENT ---
  function handleDigitInput(digit) {
    if (state.isUnlocked) return;
    if (state.enteredPin.length >= 6) return;

    state.enteredPin += digit;
    VaultAudio.playKeyClick();
    updatePinSlots();

    if (state.enteredPin.length === 6) {
      processEnteredPin();
    }
  }

  function handleBackspace() {
    if (state.isUnlocked) return;
    if (state.enteredPin.length > 0) {
      state.enteredPin = state.enteredPin.slice(0, -1);
      VaultAudio.playKeyClick();
      updatePinSlots();
      el.pinStatusMsg.textContent = '';
    }
  }

  function handleClear() {
    if (state.isUnlocked) return;
    state.enteredPin = '';
    VaultAudio.playKeyClick();
    updatePinSlots();
    el.pinStatusMsg.textContent = '';
  }

  function updatePinSlots() {
    const len = state.enteredPin.length;
    el.pinSlots.forEach((slot, index) => {
      slot.classList.remove('active', 'filled');
      if (index < len) {
        slot.classList.add('filled');
      } else if (index === len) {
        slot.classList.add('active');
      }
    });
  }

  async function processEnteredPin() {
    const pin = state.enteredPin;

    el.vaultEmblem.querySelector('.vault-dial').classList.add('spinning');
    el.pinStatusMsg.textContent = 'Verifying access credentials...';
    el.pinStatusMsg.className = 'pin-status-msg info';

    const decryptedData = await attemptDecryption(pin);

    setTimeout(() => {
      el.vaultEmblem.querySelector('.vault-dial').classList.remove('spinning');

      if (decryptedData && decryptedData.driveUrl) {
        state.failedAttempts = 0;
        VaultAudio.playUnlockSound();
        unlockVault(decryptedData);
      } else {
        state.failedAttempts++;
        VaultAudio.playDeniedSound();
        triggerPinError(`Access Denied: Incorrect PIN (${state.failedAttempts} attempt${state.failedAttempts > 1 ? 's' : ''})`);
        handleClear();
      }
    }, 450);
  }

  function triggerPinError(message) {
    el.pinStatusMsg.textContent = message;
    el.pinStatusMsg.className = 'pin-status-msg error';
    el.pinCard.classList.add('shake');
    setTimeout(() => {
      el.pinCard.classList.remove('shake');
    }, 500);
  }

  // --- UNLOCK / LOCK LIFECYCLE ---
  function unlockVault(data) {
    state.isUnlocked = true;
    state.enteredPin = '';

    el.driveFolderName.textContent = data.folderName || 'Project Delivery Assets';
    el.driveLinkInput.value = data.driveUrl;
    el.btnOpenDrive.href = data.driveUrl;

    el.viewLocked.classList.add('hidden');
    el.viewUnlocked.classList.remove('hidden');

    showToast('Access Verified! Google Drive ready.', 'success');
  }

  function lockVault() {
    state.isUnlocked = false;
    state.enteredPin = '';

    VaultAudio.playLockSound();

    el.viewUnlocked.classList.add('hidden');
    el.viewLocked.classList.remove('hidden');

    handleClear();
    focusInput();
    showToast('Vault secured & locked', 'info');
  }

  // --- COPY GOOGLE DRIVE LINK ---
  async function copyDriveLink() {
    const url = el.driveLinkInput.value;
    try {
      await navigator.clipboard.writeText(url);
      VaultAudio.playKeyClick();
      el.copyBtnText.textContent = 'Copied!';
      el.btnCopyDrive.style.borderColor = 'var(--accent-emerald)';
      el.btnCopyDrive.style.color = 'var(--accent-emerald)';
      showToast('Drive link copied!', 'success');

      setTimeout(() => {
        el.copyBtnText.textContent = 'Copy';
        el.btnCopyDrive.style.borderColor = '';
        el.btnCopyDrive.style.color = '';
      }, 2000);
    } catch (e) {
      el.driveLinkInput.select();
      document.execCommand('copy');
      showToast('Link copied to clipboard', 'info');
    }
  }

  function focusInput() {
    if (window.innerWidth > 768) {
      el.physicalPinInput.focus();
    }
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, 2800);
  }

  // --- EVENT LISTENERS ---
  function setupEventListeners() {
    // Keypad Click
    el.keypad.addEventListener('click', (e) => {
      const keyBtn = e.target.closest('.key-btn');
      if (!keyBtn) return;

      const num = keyBtn.dataset.key;
      const action = keyBtn.dataset.action;

      if (num !== undefined) {
        handleDigitInput(num);
      } else if (action === 'backspace') {
        handleBackspace();
      } else if (action === 'clear') {
        handleClear();
      }
    });

    // Physical Keyboard
    window.addEventListener('keydown', (e) => {
      if (!state.isUnlocked) {
        if (/^[0-9]$/.test(e.key)) {
          handleDigitInput(e.key);
        } else if (e.key === 'Backspace') {
          handleBackspace();
        } else if (e.key === 'c' || e.key === 'C') {
          handleClear();
        }
      }
    });

    // Sound Toggle
    el.btnSoundToggle.addEventListener('click', () => {
      const isMuted = VaultAudio.isAudioMuted();
      VaultAudio.setMuted(!isMuted);
      if (!isMuted) {
        el.soundIconOn.classList.add('hidden');
        el.soundIconOff.classList.remove('hidden');
        showToast('Sound muted', 'info');
      } else {
        el.soundIconOn.classList.remove('hidden');
        el.soundIconOff.classList.add('hidden');
        VaultAudio.playKeyClick();
        showToast('Sound enabled', 'info');
      }
    });

    // Lock Button
    el.btnLockNow.addEventListener('click', lockVault);

    // Copy Button
    el.btnCopyDrive.addEventListener('click', copyDriveLink);
  }

  function init() {
    setupEventListeners();
    handleClear();
    focusInput();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
