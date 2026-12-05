/**
 * Line icons, drawn in the text colour (currentColor) at the text size
 * (.ico in app.css): no emoji, whose look changes with every phone. Always
 * decorative: the text or aria-label beside them says what they mean.
 */

const icon = (body) =>
  `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const LOCK = icon('<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>');
