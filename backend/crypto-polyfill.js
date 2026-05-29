/**
 * MSAL / @azure/identity expect Web Crypto on globalThis.crypto (browser-style).
 * Node < 19 often does not define it; Translator and other Azure auth then throw "crypto is not defined".
 */
import { webcrypto } from 'node:crypto';

if (typeof globalThis.crypto === 'undefined') {
  globalThis.crypto = webcrypto;
}
