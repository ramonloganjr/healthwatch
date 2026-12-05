/// <reference types="astro/client" />
/// <reference types="@unplugin-pwa/core/info" />
/// <reference types="@unplugin-pwa/core/vanillajs" />

interface ImportMetaEnv {
  /** Public source repository (issues, code). Defaults to REPOSITORY_URL_DEFAULT in src/lib/brand.ts. */
  readonly PUBLIC_REPO_URL?: string;
}
