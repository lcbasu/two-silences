/** Small DOM helpers shared by the pages. */

export function requireElement<T extends Element>(selector: string, type: new () => T): T {
  const el = document.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`The page is missing ${selector}; rebuild the site.`);
  return el;
}
