/** Dark circular badges (white pictograms) for elevator / escalator / stairs. */
export const CHANGER_ICONS: Record<'elevator' | 'escalator' | 'stairs', string> = {
  elevator: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#3F3F46"/><rect x="20" y="14" width="24" height="36" rx="2" fill="none" stroke="#fff" stroke-width="2.5"/><circle cx="26" cy="32" r="1.8" fill="#fff"/><circle cx="38" cy="32" r="1.8" fill="#fff"/><path d="M28 22h8M28 42h8" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M24 48c0-4 3.5-7 8-7s8 3 8 7" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
  )}`,
  escalator: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#3F3F46"/><circle cx="26" cy="18" r="3.2" fill="#fff"/><path d="M23 24h6l2 6 10 8v4l-12-9-2 9h-4l2-10z" fill="#fff"/><path d="M16 40l28-14" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M18 44h8M26 40h8M34 36h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M40 46l-6 6M40 46h-8" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  )}`,
  stairs: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#3F3F46"/><path d="M14 46h12v-8h12v-8h12v-8h10v6H52v8H40v8H28v8H14z" fill="#fff"/></svg>`,
  )}`,
}
