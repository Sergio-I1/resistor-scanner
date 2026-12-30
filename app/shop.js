// The one-time "OhmSnap Plus" purchase. In the iPhone app this talks to Apple through ios/App/App/ShopPlugin.swift.
// In a browser nothing can be bought, so Plus stays locked there.
const plugin = () => window.Capacitor?.Plugins?.Shop;
export const shop = { owned: false, price: '$1.99', canBuy: false };

export async function initShop(onChange) {
  const p = plugin();
  if (new URLSearchParams(location.search).get('plus') === '1') { shop.owned = true; onChange(); return; }   // for pictures and tests
  if (!p) { onChange(); return; }
  shop.canBuy = true;
  try { p.addListener?.('change', r => { shop.owned = !!r.owned; onChange(); }); } catch (e) { }
  try { shop.owned = !!(await p.owned()).owned; } catch (e) { }
  onChange();
  try { shop.price = (await p.info()).price || shop.price; onChange(); } catch (e) { }
}
// Returns 'bought', 'pending', 'cancelled', or throws with a message to show.
export async function buy() {
  const p = plugin(); if (!p) throw new Error('Buying only works in the iPhone app.');
  const r = await p.buy(); if (r.state === 'bought') shop.owned = true; return r.state;
}
export async function restore() {
  const p = plugin(); if (!p) throw new Error('This only works in the iPhone app.');
  const r = await p.restore(); shop.owned = !!r.owned; return shop.owned;
}
