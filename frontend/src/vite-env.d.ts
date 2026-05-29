/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SSO_ENABLED?: string;
  /** @deprecated prefer VITE_SSO_ENABLED; used as dev fallback when VITE_SSO_ENABLED is unset */
  readonly VITE_ENABLE_SSO?: string;
}

