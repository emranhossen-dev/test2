/**
 * vault-crypto.js
 * Cryptographic engine using native Web Crypto API (AES-256-GCM + PBKDF2)
 * Ensures zero-knowledge client-side encryption.
 */

const VaultCrypto = (() => {
  const PBKDF2_ITERATIONS = 100000;
  const HASH_ALGO = 'SHA-256';
  const CIPHER_ALGO = 'AES-GCM';
  const KEY_LENGTH = 256;
  const CHECK_PHRASE = 'VAULT_AUTHENTICATION_OK_v1';

  // Helper to convert string to Uint8Array
  function textToBuffer(str) {
    return new TextEncoder().encode(str);
  }

  // Helper to convert ArrayBuffer to string
  function bufferToText(buf) {
    return new TextDecoder().decode(buf);
  }

  /**
   * Derive an AES-GCM 256-bit CryptoKey from a 6-digit PIN string and salt
   */
  async function deriveKeyFromPin(pin, saltUint8Array) {
    const pinBuffer = textToBuffer(String(pin));
    const baseKey = await crypto.subtle.importKey(
      'raw',
      pinBuffer,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltUint8Array,
        iterations: PBKDF2_ITERATIONS,
        hash: HASH_ALGO,
      },
      baseKey,
      {
        name: CIPHER_ALGO,
        length: KEY_LENGTH,
      },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Initializes master vault credentials when first setting up a PIN
   */
  async function setupVault(pin) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKeyFromPin(pin, salt);
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const checkCipher = await crypto.subtle.encrypt(
      { name: CIPHER_ALGO, iv },
      key,
      textToBuffer(CHECK_PHRASE)
    );

    return {
      salt: Array.from(salt),
      iv: Array.from(iv),
      checkCipher: Array.from(new Uint8Array(checkCipher)),
      created: Date.now()
    };
  }

  /**
   * Verifies an entered PIN against stored vault credentials
   * Returns { valid: true, key } if match, else { valid: false }
   */
  async function verifyPin(pin, credentials) {
    try {
      const salt = new Uint8Array(credentials.salt);
      const iv = new Uint8Array(credentials.iv);
      const checkCipher = new Uint8Array(credentials.checkCipher);

      const key = await deriveKeyFromPin(pin, salt);
      const decrypted = await crypto.subtle.decrypt(
        { name: CIPHER_ALGO, iv },
        key,
        checkCipher
      );

      const decryptedText = bufferToText(decrypted);
      if (decryptedText === CHECK_PHRASE) {
        return { valid: true, key };
      }
      return { valid: false };
    } catch (e) {
      // AES-GCM fails decryption with authentication tag mismatch if PIN is wrong
      return { valid: false };
    }
  }

  /**
   * Encrypts an ArrayBuffer with AES-GCM using the active session key
   */
  async function encryptData(arrayBuffer, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encryptedBuffer = await crypto.subtle.encrypt(
      { name: CIPHER_ALGO, iv },
      key,
      arrayBuffer
    );

    return {
      iv: Array.from(iv),
      cipherBuffer: encryptedBuffer
    };
  }

  /**
   * Decrypts an encrypted ArrayBuffer back to original ArrayBuffer
   */
  async function decryptData(cipherBuffer, ivArray, key) {
    const iv = new Uint8Array(ivArray);
    return crypto.subtle.decrypt(
      { name: CIPHER_ALGO, iv },
      key,
      cipherBuffer
    );
  }

  return {
    setupVault,
    verifyPin,
    deriveKeyFromPin,
    encryptData,
    decryptData
  };
})();
