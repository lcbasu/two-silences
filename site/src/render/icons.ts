/** Line icons from the mocks (24 px grid, currentColor). */

const svg = (size: number, body: string): string =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const infoIcon = (size = 16): string => svg(size, `<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>`);
export const warningIcon = (size = 16): string => svg(size, `<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>`);
export const uploadIcon = (size = 16): string => svg(size, `<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>`);
