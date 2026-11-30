// src/scripts/chatContext.js
// Live Page, Verified Location & Shopping Bag Context Bridge + Bag/Image Helpers

import { getLocationProfile } from './locationStore.js';

export function getPageSlugAndType(pathname) {
    const cleanPath = String(pathname || '/');
    const prodMatch = cleanPath.match(/^\/products\/([^/]+)\/?$/i);
    if (prodMatch) {
        return { type: 'product', slug: prodMatch[1] };
    }
    const servMatch = cleanPath.match(/^\/services\/([^/]+)\/?$/i);
    if (servMatch) {
        return { type: 'service', slug: servMatch[1] };
    }
    if (cleanPath.startsWith('/cart')) return { type: 'cart', slug: '' };
    if (cleanPath.startsWith('/reels')) return { type: 'reels', slug: '' };
    if (cleanPath.startsWith('/designs')) return { type: 'designs', slug: '' };
    return { type: cleanPath === '/' ? 'home' : 'page', slug: '' };
}

export function collectClientChatContext() {
    if (typeof window === 'undefined') {
        return { page: null, location: null, cart: [] };
    }

    const path = window.location.pathname || '/';
    const { type, slug } = getPageSlugAndType(path);

    const headingEl = document.querySelector('h1');
    const rawTitle = headingEl?.textContent?.trim() || document.title?.split('|')?.[0]?.trim() || '';
    const codeEl = document.querySelector('[data-code]');
    const pageCode = codeEl ? codeEl.getAttribute('data-code') || '' : '';

    const locProfile = getLocationProfile();
    const location = locProfile
        ? {
              shared: true,
              city: locProfile.display_city || null,
              in_sahibganj: typeof locProfile.in_sahibganj === 'boolean' ? locProfile.in_sahibganj : null
          }
        : { shared: false, city: null, in_sahibganj: null };

    let cart = [];
    try {
        const rawCart = JSON.parse(localStorage.getItem('alif_cart') || '[]');
        if (Array.isArray(rawCart)) {
            cart = rawCart.slice(0, 10).map((item) => ({
                id: item.id || '',
                code: item.code || '',
                title: item.title || '',
                price: Number(item.price || 0),
                quantity: Number(item.quantity || 1)
            }));
        }
    } catch {
        cart = [];
    }

    return {
        page: {
            path,
            type,
            slug,
            title: rawTitle.slice(0, 120),
            code: pageCode
        },
        location,
        cart
    };
}

function syncCartBadgesFromArray(cart) {
    const count = cart.reduce((sum, entry) => {
        const q = Number(entry.quantity || 1);
        return sum + (Number.isInteger(q) && q >= 1 ? q : 1);
    }, 0);
    const b1 = document.getElementById('cartCount');
    const b2 = document.getElementById('cartCountMobile');
    if (b1) b1.innerText = String(count);
    if (b2) b2.innerText = String(count);
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('alif:cart-updated', { detail: { count } }));
    }
}

export function addCatalogItemToBag(item, requestedQty = 1) {
    if (typeof window === 'undefined' || !item) return false;
    try {
        const itemId =
            item.id ||
            (item.url ? item.url.replace(/^\/products\//, '').replace(/\/$/, '') : '') ||
            item.code ||
            item.title;
        if (!itemId) return false;

        const parsedQty = Number(requestedQty);
        const safeQty = Number.isFinite(parsedQty) && parsedQty > 0
            ? Math.round(parsedQty * 100) / 100
            : 1;

        const effectivePrice = Number(
            String(item.offer_price || item.price || 0).replace(/[^0-9.]/g, '')
        ) || 0;

        let cart = JSON.parse(localStorage.getItem('alif_cart') || '[]');
        if (!Array.isArray(cart)) cart = [];

        const existing = cart.find((c) => c.id === itemId);
        if (existing) {
            existing.quantity = Math.round(((Number(existing.quantity) || 1) + safeQty) * 100) / 100;
            if (item.code && !existing.code) existing.code = item.code;
        } else {
            cart.push({
                id: itemId,
                title: item.title,
                price: effectivePrice,
                image: item.image || '/icons/icon-512x512.png',
                code: item.code || '',
                quantity: safeQty
            });
        }

        localStorage.setItem('alif_cart', JSON.stringify(cart));
        syncCartBadgesFromArray(cart);
        return true;
    } catch {
        return false;
    }
}

export function removeCatalogItemFromBag(identifier) {
    if (typeof window === 'undefined' || !identifier) return null;
    try {
        const cleanTok = (v) =>
            String(v || '')
                .trim()
                .toLowerCase()
                .replace(/^\/?(products|services)\//, '')
                .replace(/\/$/, '');

        const targets =
            typeof identifier === 'object'
                ? [
                      cleanTok(identifier.id),
                      cleanTok(identifier.slug),
                      cleanTok(identifier.code),
                      cleanTok(identifier.url),
                      cleanTok(identifier.title),
                  ].filter(Boolean)
                : [cleanTok(identifier)].filter(Boolean);

        if (targets.length === 0) return null;

        let cart = JSON.parse(localStorage.getItem('alif_cart') || '[]');
        if (!Array.isArray(cart) || cart.length === 0) return null;

        const matchIndex = cart.findIndex((c) => {
            const cId = cleanTok(c.id);
            const cCode = cleanTok(c.code);
            const cUrl = cleanTok(c.url);
            const cTitle = String(c.title || '').trim().toLowerCase();
            return targets.some(
                (t) =>
                    (cId && cId === t) ||
                    (cCode && cCode === t) ||
                    (cUrl && cUrl === t) ||
                    (cTitle && (cTitle === t || (t.length >= 4 && cTitle.includes(t))))
            );
        });

        if (matchIndex === -1) return null;
        const [removed] = cart.splice(matchIndex, 1);
        localStorage.setItem('alif_cart', JSON.stringify(cart));
        syncCartBadgesFromArray(cart);
        return removed?.title || targets[0];
    } catch {
        return null;
    }
}

export function openWhatsAppWithText(messageText) {
    if (typeof window === 'undefined' || !messageText) return;
    const url = `https://wa.me/917250470009?text=${encodeURIComponent(messageText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
}

export function compressOutfitImage(file, maxDimension = 900, quality = 0.78) {
    return new Promise((resolve, reject) => {
        if (!file || !file.type.startsWith('image/')) {
            reject(new Error('Please select a valid image file.'));
            return;
        }

        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Could not decode image.'));
            img.onload = () => {
                let { width, height } = img;
                if (width > maxDimension || height > maxDimension) {
                    if (width >= height) {
                        height = Math.round((height * maxDimension) / width);
                        width = maxDimension;
                    } else {
                        width = Math.round((width * maxDimension) / height);
                        height = maxDimension;
                    }
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('Canvas context unavailable.'));
                    return;
                }

                ctx.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL('image/jpeg', quality);
                const base64 = dataUrl.split(',')[1] || '';
                const visualMeta = extractQuickCanvasPalette(img);

                resolve({
                    mimeType: 'image/jpeg',
                    data: base64,
                    previewUrl: dataUrl,
                    swatches: visualMeta.swatches,
                    textureScore: visualMeta.textureScore
                });
            };
            img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
    });
}

function extractQuickCanvasPalette(img, sampleSize = 48) {
    try {
        const sCanvas = document.createElement('canvas');
        sCanvas.width = sampleSize;
        sCanvas.height = sampleSize;
        const sCtx = sCanvas.getContext('2d');
        if (!sCtx) return { swatches: [], textureScore: 0 };

        sCtx.drawImage(img, 0, 0, sampleSize, sampleSize);
        const { data } = sCtx.getImageData(0, 0, sampleSize, sampleSize);
        const bins = new Map();
        let totalWeight = 0;
        let gradSum = 0;
        let gradCount = 0;
        let centerNonWhite = 0;
        let centerTotal = 0;

        for (let y = 0; y < sampleSize; y++) {
            for (let x = 0; x < sampleSize; x++) {
                const i = (y * sampleSize + x) * 4;
                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                const dx = x / (sampleSize - 1) - 0.5;
                const dy = y / (sampleSize - 1) - 0.5;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= 0.36) {
                    centerTotal++;
                    if (!(r >= 242 && g >= 242 && b >= 242)) centerNonWhite++;
                }
                if (x + 1 < sampleSize) {
                    const l1 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    const l2 = 0.2126 * data[i + 4] + 0.7152 * data[i + 5] + 0.0722 * data[i + 6];
                    gradSum += Math.abs(l1 - l2);
                    gradCount++;
                }
            }
        }

        const ignoreWhite = centerTotal > 0 && (centerNonWhite / centerTotal) >= 0.28;
        for (let y = 0; y < sampleSize; y++) {
            for (let x = 0; x < sampleSize; x++) {
                const i = (y * sampleSize + x) * 4;
                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                if (ignoreWhite && r >= 242 && g >= 242 && b >= 242) continue;
                const dx = x / (sampleSize - 1) - 0.5;
                const dy = y / (sampleSize - 1) - 0.5;
                const w = Math.sqrt(dx * dx + dy * dy) <= 0.34 ? 1.5 : 0.6;
                const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
                let bucket = bins.get(key);
                if (!bucket) {
                    bucket = { w: 0, rs: 0, gs: 0, bs: 0 };
                    bins.set(key, bucket);
                }
                bucket.w += w;
                bucket.rs += r * w;
                bucket.gs += g * w;
                bucket.bs += b * w;
                totalWeight += w;
            }
        }

        const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        const swatches = Array.from(bins.values())
            .sort((a, b) => b.w - a.w)
            .slice(0, 3)
            .map((bkt) => {
                const r = Math.round(bkt.rs / bkt.w);
                const g = Math.round(bkt.gs / bkt.w);
                const b = Math.round(bkt.bs / bkt.w);
                return {
                    r,
                    g,
                    b,
                    hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
                    weight: totalWeight > 0 ? Math.round((bkt.w / totalWeight) * 1000) / 1000 : 0.33
                };
            });

        const textureScore = gradCount > 0 ? Math.min(100, Math.round(((gradSum / gradCount) / 45) * 100)) : 0;
        return { swatches, textureScore };
    } catch {
        return { swatches: [], textureScore: 0 };
    }
}
