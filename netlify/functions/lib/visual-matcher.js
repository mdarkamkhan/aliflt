/*
 * netlify/functions/lib/visual-matcher.js
 * Shared perceptual colour (CIELAB), quantized vector math, and full-catalog
 * visual similarity scorer for alif.ai. Used by both build-time indexing
 * (scripts/index-catalog-visuals.mjs) and runtime matching (netlify/functions/ask-ai.js).
 */

const NAMED_HEX_MAP = {
  gold: '#C9A227',
  golden: '#D4AF37',
  'antique gold': '#B08D57',
  'champagne gold': '#DFC99B',
  champagne: '#E5D3B3',
  mustard: '#D49B1A',
  haldi: '#E3A81B',
  yellow: '#E8C538',
  marigold: '#E89B1E',
  red: '#B81D24',
  crimson: '#A51822',
  maroon: '#681822',
  wine: '#5D1B2A',
  burgundy: '#631D2B',
  pink: '#E27D9B',
  rani: '#C41E68',
  magenta: '#B81D6F',
  rose: '#D97B8D',
  'rose gold': '#C88E83',
  peach: '#F0AE93',
  coral: '#E56E5A',
  green: '#2A7243',
  emerald: '#186B46',
  'bottle green': '#174A34',
  mehendi: '#627A2C',
  olive: '#6A7134',
  mint: '#9AD4B5',
  teal: '#1B6E6E',
  peacock: '#1A5E6E',
  blue: '#27599D',
  royal: '#1D428A',
  navy: '#1B2848',
  sky: '#85BBE6',
  white: '#F4F3EF',
  'off-white': '#EFECE4',
  ivory: '#EDE7D8',
  pearl: '#EFECE6',
  cream: '#EDE3CD',
  beige: '#D5C3A5',
  black: '#1A1A1D',
  silver: '#BFC4CA',
  grey: '#8A8D94',
  purple: '#672E7A',
  lavender: '#B49ACA',
  orange: '#DE6A24',
  rust: '#A74124',
  brown: '#6B442A',
};

const FINISH_SYNONYMS = {
  zari: ['zari', 'jari', 'brocade', 'zardozi', 'metallic thread', 'kamdani'],
  sequin: ['sequin', 'sitara', 'shimmer', 'chamki', 'sparkle', 'glitter'],
  mirror: ['mirror', 'abhla', 'shisha', 'sheesha', 'foil mirror'],
  pearl: ['pearl', 'moti', 'bead', 'beaded', 'cutdana'],
  velvet: ['velvet', 'makhmal', 'chenille'],
  crush: ['crush', 'crushed', 'pleated silk'],
  banarasi: ['banarasi', 'banarsi', 'brocade', 'jacquard'],
  tissue: ['tissue', 'metallic silk', 'organza shimmer'],
  net: ['net', 'mesh', 'sheer', 'tulle'],
  plain: ['plain', 'solid', 'dyed', 'smooth satin', 'matte'],
  gota: ['gota', 'gota patti', 'kinari', 'kaudi', 'pipe'],
  thread: ['thread', 'resham', 'embroidery', 'chikankari', 'cutwork', 'kasab'],
};

const MOTIF_SYNONYMS = {
  floral: ['floral', 'flower', 'phool', 'rose', 'lotus', 'bloom', 'blossom'],
  paisley: ['paisley', 'kairi', 'ambi', 'mango'],
  jaal: ['jaal', 'allover', 'dense mesh', 'trellis', 'lattice', 'netting'],
  butti: ['butti', 'booti', 'dot', ' polka', 'scattered motif', 'small motif'],
  geometric: ['geometric', 'diamond', 'chevron', 'zigzag', 'triangle', 'square', 'check', 'stripes', 'striped'],
  scallop: ['scallop', 'cutwork', 'wave', 'arched edge', 'conical'],
  arched: ['arched', 'arch', 'mehrab', 'dome'],
  peacock: ['peacock', 'mor', 'bird'],
  vine: ['vine', 'creeper', 'bel', 'leaf', 'foliage', 'patti'],
  plain: ['plain', 'solid', 'minimal', 'no motif'],
};

const EDGE_CUT_SYNONYMS = {
  'scallop-edge': ['scallop', 'scalloped', 'wave edge', 'cutwork edge'],
  'straight-border': ['straight', 'flat border', 'band', 'ribbon', 'patti'],
  'beaded-drop': ['drop', 'hanging pearl', 'moti hang', 'fringe', 'jhalar', 'beaded edge', 'pipe'],
  'tassel-cluster': ['latkan', 'tassel', 'pompom', 'lumba', 'hanging'],
  'anarkali-flared': ['anarkali', 'flared', 'kali', 'gown'],
  'straight-kurti': ['straight', 'kurti', 'suit', 'salwar', 'pant', 'coord'],
  sharara: ['sharara', 'gharara', 'wide leg'],
  lehenga: ['lehenga', 'ghagra', 'bridal skirt'],
  'unstitched-cut': ['fabric', 'meter', 'yardage', 'unstitched', 'cloth', 'blouse piece'],
};

const ROLE_EQUIVALENTS = {
  'top-fabric': new Set(['top-fabric', 'banarasi', 'fabric']),
  fabric: new Set(['fabric', 'top-fabric', 'bottom-fabric', 'banarasi']),
  banarasi: new Set(['banarasi', 'top-fabric', 'fabric']),
  'bottom-fabric': new Set(['bottom-fabric', 'fabric']),
  'curated-set': new Set(['curated-set']),
  dupatta: new Set(['dupatta']),
  lace: new Set(['lace']),
  latkan: new Set(['latkan']),
  lining: new Set(['lining', 'bottom-fabric']),
  'sewing-notion': new Set(['sewing-notion']),
  'saree-accessory': new Set(['saree-accessory', 'lace']),
};

/** Clamp numeric value safely within [min, max]. */
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/** Convert RGB [0..255] components to lowercase #rrggbb hex string. */
function rgbToHex(r, g, b) {
  const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Parse a hex color (#rgb or #rrggbb) into [r, g, b], or null if invalid. */
function hexToRgb(hex) {
  if (typeof hex !== 'string') return null;
  let clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/** Convert sRGB [0..255] to D65 CIELAB [L, a, b] rounded to 1 decimal place. */
function rgbToLab(r, g, b) {
  const srgb = [r, g, b].map((v) => {
    const c = clamp(v, 0, 255) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });

  const [lr, lg, lb] = srgb;
  const x = (lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) / 0.95047;
  const y = (lr * 0.2126729 + lg * 0.7151522 + lb * 0.0721750) / 1.00000;
  const z = (lr * 0.0193339 + lg * 0.1191920 + lb * 0.9503041) / 1.08883;

  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  const L = 116 * fy - 16;
  const a = 500 * (fx - fy);
  const bLab = 200 * (fy - fz);
  return [
    Math.round(L * 10) / 10,
    Math.round(a * 10) / 10,
    Math.round(bLab * 10) / 10,
  ];
}

/** Euclidean CIE76 perceptual distance between two CIELAB triplets. */
function deltaE(lab1, lab2) {
  if (!Array.isArray(lab1) || !Array.isArray(lab2) || lab1.length < 3 || lab2.length < 3) {
    return 999;
  }
  const dL = lab1[0] - lab2[0];
  const dA = lab1[1] - lab2[1];
  const dB = lab1[2] - lab2[2];
  return Math.sqrt(dL * dL + dA * dA + dB * dB);
}

/** Convert normalized raw client swatches [{ r, g, b, weight }] to full { hex, rgb, lab, weight } entries. */
function hydrateSwatches(rawSwatches) {
  if (!Array.isArray(rawSwatches)) return [];
  return rawSwatches
    .map((s) => {
      const rgb = Array.isArray(s?.rgb)
        ? s.rgb
        : [Number(s?.r), Number(s?.g), Number(s?.b)];
      if (rgb.some((v) => !Number.isFinite(v))) return null;
      const [r, g, b] = rgb.map((v) => clamp(Math.round(v), 0, 255));
      const lab = Array.isArray(s?.lab) && s.lab.length === 3 ? s.lab : rgbToLab(r, g, b);
      const weight = Number.isFinite(s?.weight) ? Math.round(s.weight * 1000) / 1000 : 0.33;
      return {
        hex: typeof s?.hex === 'string' && s.hex.startsWith('#') ? s.hex.toLowerCase() : rgbToHex(r, g, b),
        rgb: [r, g, b],
        lab,
        weight,
      };
    })
    .filter(Boolean)
    .slice(0, 4);
}

/**
 * Extract top 3 center-weighted dominant swatches, mean luminance, and edge texture score
 * from an RGBA buffer (compatible with both Sharp raw output and Browser Canvas ImageData).
 */
function extractPaletteFromRgba(rgba, width, height) {
  if (!rgba || !width || !height) {
    return { swatches: [], luminance: 50, textureScore: 0 };
  }

  const bins = new Map();
  let totalWeight = 0;
  let lumSum = 0;
  let lumCount = 0;
  let gradSum = 0;
  let gradCount = 0;
  let centerNonWhiteWeight = 0;
  let centerTotalWeight = 0;

  const isBgWhite = (r, g, b) => r >= 242 && g >= 242 && b >= 242;

  // First pass: check whether foreground itself is genuinely white/ivory or dark/colorful on studio white
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a < 40) continue;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];

      const dx = (x / Math.max(1, width - 1)) - 0.5;
      const dy = (y / Math.max(1, height - 1)) - 0.5;
      const centerDist = Math.sqrt(dx * dx + dy * dy);
      const spatialW = centerDist <= 0.34 ? 1.5 : 0.65;

      if (centerDist <= 0.38) {
        centerTotalWeight += spatialW;
        if (!isBgWhite(r, g, b)) centerNonWhiteWeight += spatialW;
      }

      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lumSum += luma;
      lumCount++;

      if (x + 1 < width) {
        const idxR = idx + 4;
        const lumaR = 0.2126 * rgba[idxR] + 0.7152 * rgba[idxR + 1] + 0.0722 * rgba[idxR + 2];
        gradSum += Math.abs(luma - lumaR);
        gradCount++;
      }
      if (y + 1 < height) {
        const idxD = idx + width * 4;
        const lumaD = 0.2126 * rgba[idxD] + 0.7152 * rgba[idxD + 1] + 0.0722 * rgba[idxD + 2];
        gradSum += Math.abs(luma - lumaD);
        gradCount++;
      }
    }
  }

  // Keep studio white only when the garment itself is predominantly white/pearl/ivory
  const ignoreStudioWhite = centerTotalWeight > 0 && (centerNonWhiteWeight / centerTotalWeight) >= 0.28;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a < 40) continue;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      if (ignoreStudioWhite && isBgWhite(r, g, b)) continue;

      const dx = (x / Math.max(1, width - 1)) - 0.5;
      const dy = (y / Math.max(1, height - 1)) - 0.5;
      const centerDist = Math.sqrt(dx * dx + dy * dy);
      const weight = centerDist <= 0.34 ? 1.6 : 0.6;

      // Boost chroma slightly so small zari/sequin motifs stay visible alongside base fabric
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chromaBoost = 1 + ((maxC - minC) / 255) * 0.45;
      const w = weight * chromaBoost;

      const br = r >> 4;
      const bg = g >> 4;
      const bb = b >> 4;
      const key = (br << 8) | (bg << 4) | bb;
      let entry = bins.get(key);
      if (!entry) {
        entry = { w: 0, rs: 0, gs: 0, bs: 0 };
        bins.set(key, entry);
      }
      entry.w += w;
      entry.rs += r * w;
      entry.gs += g * w;
      entry.bs += b * w;
      totalWeight += w;
    }
  }

  const sortedClusters = Array.from(bins.values())
    .sort((x, y) => y.w - x.w)
    .map((c) => {
      const r = Math.round(c.rs / c.w);
      const g = Math.round(c.gs / c.w);
      const b = Math.round(c.bs / c.w);
      return {
        hex: rgbToHex(r, g, b),
        rgb: [r, g, b],
        lab: rgbToLab(r, g, b),
        weight: totalWeight > 0 ? Math.round((c.w / totalWeight) * 1000) / 1000 : 0,
      };
    });

  // Greedy perceptual separation so top-3 swatches stay distinct
  const swatches = [];
  for (const cand of sortedClusters) {
    if (swatches.every((kept) => deltaE(kept.lab, cand.lab) >= 14)) {
      swatches.push(cand);
      if (swatches.length === 3) break;
    }
  }
  if (swatches.length === 0 && sortedClusters[0]) {
    swatches.push(sortedClusters[0]);
  }

  const luminance = lumCount > 0 ? Math.round((lumSum / lumCount / 255) * 100) : 50;
  const meanGrad = gradCount > 0 ? gradSum / gradCount : 0;
  const textureScore = clamp(Math.round((meanGrad / 45) * 100), 0, 100);

  return { swatches, luminance, textureScore };
}

/** Quantize an arbitrary float vector into a compact L2-normalized Int8 base64 string. */
function encodeVectorToInt8Base64(vec) {
  if (!Array.isArray(vec) || vec.length === 0) return '';
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = Number(vec[i]) || 0;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm <= 1e-8) return '';

  const bytes = Buffer.allocUnsafe(vec.length);
  for (let i = 0; i < vec.length; i++) {
    const scaled = clamp(Math.round(((Number(vec[i]) || 0) / norm) * 127), -127, 127);
    bytes.writeInt8(scaled, i);
  }
  return bytes.toString('base64');
}

/** Cosine similarity [-1..1] between two base64-encoded Int8 vectors (requires matching dimension). */
function cosineSimInt8Base64(b64A, b64B) {
  if (!b64A || !b64B || typeof b64A !== 'string' || typeof b64B !== 'string') return null;
  const bufA = Buffer.from(b64A, 'base64');
  const bufB = Buffer.from(b64B, 'base64');
  if (bufA.length === 0 || bufA.length !== bufB.length) return null;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < bufA.length; i++) {
    const a = bufA.readInt8(i);
    const b = bufB.readInt8(i);
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Map free-form visual phrases into canonical synonym keys from the given lookup dictionary. */
function canonicalizeVisualTokens(rawList, dict) {
  const out = new Set();
  const text = (Array.isArray(rawList) ? rawList : [rawList])
    .filter(Boolean)
    .map((s) => String(s).toLowerCase())
    .join(' ');
  if (!text.trim()) return out;

  for (const [canon, variants] of Object.entries(dict)) {
    if (variants.some((v) => text.includes(v))) {
      out.add(canon);
    }
  }
  return out;
}

/** Convert named color tags or hex strings into CIELAB triplets for perceptual fallback comparisons. */
function buildQueryLabSwatches(clientSwatches, observed = {}) {
  const hydrated = hydrateSwatches(clientSwatches);
  if (hydrated.length > 0) return hydrated;

  const labs = [];
  const hexes = Array.isArray(observed.hex_list) ? observed.hex_list : [];
  for (const h of hexes) {
    const rgb = hexToRgb(h);
    if (rgb) {
      labs.push({ hex: h.toLowerCase(), rgb, lab: rgbToLab(rgb[0], rgb[1], rgb[2]), weight: 0.5 });
    }
  }
  if (labs.length > 0) return labs;

  const colorTags = Array.isArray(observed.color_tags) ? observed.color_tags : [];
  for (const tag of colorTags) {
    const lower = String(tag || '').toLowerCase().trim();
    const matchedKey = Object.keys(NAMED_HEX_MAP).find((k) => lower.includes(k));
    if (matchedKey) {
      const rgb = hexToRgb(NAMED_HEX_MAP[matchedKey]);
      if (rgb) {
        labs.push({ hex: NAMED_HEX_MAP[matchedKey], rgb, lab: rgbToLab(rgb[0], rgb[1], rgb[2]), weight: 0.4 });
      }
    }
  }
  return labs;
}

/** Check role match score (0..20) separating exact role, sister fabric family, and mismatch. */
function scoreRoleFit(itemRole, targetRoles = []) {
  if (!Array.isArray(targetRoles) || targetRoles.length === 0) return 15;
  const normalizedTargets = targetRoles.map((r) => String(r || '').toLowerCase());
  const roleLower = String(itemRole || 'fabric').toLowerCase();

  if (normalizedTargets.includes(roleLower)) return 20;
  for (const t of normalizedTargets) {
    const equiv = ROLE_EQUIVALENTS[t];
    if (equiv && equiv.has(roleLower)) return 15;
  }
  // Never promote lining/sewing-notion unless requested
  if (roleLower === 'sewing-notion' || roleLower === 'lining') return 0;
  return 4;
}

/** Score perceptual CIELAB distance + color tag overlap (0..28) and identify strongest shade overlap/diff. */
function scoreColorSimilarity(querySwatches, queryColorTags, itemPalette, itemDna, productColour) {
  const itemSwatches = Array.isArray(itemPalette?.swatches) ? itemPalette.swatches : [];
  const itemColorBlob = `${(itemDna?.color_tags || []).join(' ')} ${productColour || ''}`.toLowerCase();
  const qColorLower = (Array.isArray(queryColorTags) ? queryColorTags : [])
    .map((c) => String(c || '').toLowerCase().trim())
    .filter(Boolean);

  let bestDelta = 999;
  if (querySwatches.length > 0 && itemSwatches.length > 0) {
    for (const qs of querySwatches) {
      for (const is of itemSwatches) {
        const d = deltaE(qs.lab, is.lab);
        if (d < bestDelta) bestDelta = d;
      }
    }
  }

  let labScore = 0;
  if (bestDelta <= 10) labScore = 28;
  else if (bestDelta <= 18) labScore = 23;
  else if (bestDelta <= 26) labScore = 17;
  else if (bestDelta <= 36) labScore = 9;
  else if (bestDelta <= 48) labScore = 3;

  let matchedTagCount = 0;
  let matchedTagExample = '';
  for (const qt of qColorLower) {
    const words = qt.split(/\s+/).filter((w) => w.length >= 3);
    if (itemColorBlob.includes(qt) || words.some((w) => itemColorBlob.includes(w))) {
      matchedTagCount++;
      if (!matchedTagExample) matchedTagExample = qt;
    }
  }
  const tagScore = qColorLower.length > 0
    ? Math.round((matchedTagCount / qColorLower.length) * 28)
    : 0;

  let combined = 0;
  if (bestDelta < 999 && qColorLower.length > 0) {
    combined = Math.round(labScore * 0.55 + tagScore * 0.45);
  } else {
    combined = Math.max(labScore, tagScore);
  }

  return {
    score: clamp(combined, 0, 28),
    bestDelta: bestDelta < 999 ? Math.round(bestDelta) : null,
    matchedColor: matchedTagExample,
  };
}

/** Compute structural overlap across finish, motif, and edge/cut taxonomies (0..32). */
function scoreAttributeDNA(queryObs, itemDna, itemTextBlob, itemTextureScore, queryTextureScore) {
  const qFin = canonicalizeVisualTokens(queryObs.finish, FINISH_SYNONYMS);
  const qMot = canonicalizeVisualTokens(queryObs.motif, MOTIF_SYNONYMS);
  const qEdg = canonicalizeVisualTokens(queryObs.edge_or_cut, EDGE_CUT_SYNONYMS);

  const iFin = canonicalizeVisualTokens([itemDna?.finish, itemTextBlob], FINISH_SYNONYMS);
  const iMot = canonicalizeVisualTokens([itemDna?.motif, itemTextBlob], MOTIF_SYNONYMS);
  const iEdg = canonicalizeVisualTokens([itemDna?.edge_or_cut, itemTextBlob], EDGE_CUT_SYNONYMS);

  const overlapRatio = (qSet, iSet) => {
    if (qSet.size === 0) return { ratio: 0.5, shared: [], missing: [] };
    const shared = [];
    const missing = [];
    for (const q of qSet) {
      if (iSet.has(q)) shared.push(q);
      else missing.push(q);
    }
    return { ratio: shared.length / qSet.size, shared, missing };
  };

  const finRes = overlapRatio(qFin, iFin);
  const motRes = overlapRatio(qMot, iMot);
  const edgRes = overlapRatio(qEdg, iEdg);

  let raw = Math.round(finRes.ratio * 13 + motRes.ratio * 12 + edgRes.ratio * 7);
  if (Number.isFinite(queryTextureScore) && Number.isFinite(itemTextureScore)) {
    const texDiff = Math.abs(queryTextureScore - itemTextureScore);
    if (texDiff > 35 && raw > 8) raw -= 4;
  }

  const missingDesignCount = finRes.missing.length + motRes.missing.length;
  return {
    score: clamp(raw, 0, 32),
    sharedTraits: [...finRes.shared, ...motRes.shared, ...edgRes.shared],
    missingTraits: [...finRes.missing, ...motRes.missing, ...edgRes.missing],
    missingDesignCount,
    itemFinishes: Array.from(iFin),
    itemMotifs: Array.from(iMot),
  };
}

/** Format a crisp 1-line explanation of what matched vs what differed for UI badges and LLM honesty. */
function buildMatchExplanation(colorRes, dnaRes, isMatcherMode) {
  const matches = [];
  if (colorRes.matchedColor) matches.push(`${colorRes.matchedColor} tone`);
  else if (colorRes.bestDelta !== null && colorRes.bestDelta <= 20) matches.push('close shade');
  for (const t of dnaRes.sharedTraits.slice(0, 2)) {
    matches.push(t.replace(/-/g, ' '));
  }

  const differs = [];
  if (!isMatcherMode) {
    if (colorRes.bestDelta !== null && colorRes.bestDelta > 30 && !colorRes.matchedColor) {
      differs.push('shade thoda alag hai');
    }
    if (dnaRes.missingTraits.length > 0) {
      const want = dnaRes.missingTraits[0].replace(/-/g, ' ');
      const alt = dnaRes.itemFinishes[0] || dnaRes.itemMotifs[0];
      differs.push(alt && alt !== want ? `${want} ke bajaye ${alt}` : `${want} pattern thoda alag`);
    }
  }

  return {
    whyMatches: matches.length > 0 ? matches.join(' · ') : 'overall boutique aesthetic',
    whyDiffers: differs.length > 0 ? differs.slice(0, 2).join('; ') : '',
  };
}

/**
 * Rank ALL catalog products against an extracted customer visual query profile.
 * Returns normalized 0..100 matchScore, calibrated honesty tier, and per-item explanations.
 */
function rankCatalogVisually({
  products,
  visualIndexBySlug = {},
  queryProfile,
  getEffectivePricing,
  todayIST,
}) {
  const mode = queryProfile?.mode || 'visual_exact_finder';
  const isMatcherMode = mode === 'visual_outfit_matcher';
  const targetRoles = Array.isArray(queryProfile?.targetRoles) ? queryProfile.targetRoles : [];

  const profileForScoring = isMatcherMode && queryProfile?.desiredPair
    ? {
      color_tags: queryProfile.desiredPair.target_color_tags || [],
      hex_list: queryProfile.desiredPair.target_hex_list || [],
      finish: queryProfile.desiredPair.target_finish || [],
      motif: queryProfile.desiredPair.target_motif || [],
      edge_or_cut: queryProfile.desiredPair.target_edge_or_cut || [],
      textureScore: undefined,
      queryVecB64: queryProfile.desiredPair.queryVecB64 || '',
    }
    : (queryProfile?.observed || {});

  const querySwatches = isMatcherMode
    ? buildQueryLabSwatches([], profileForScoring)
    : buildQueryLabSwatches(queryProfile?.clientSwatches, profileForScoring);

  const queryVecB64 = profileForScoring.queryVecB64 || '';
  const queryTexScore = queryProfile?.clientTextureScore;

  const ranked = [];
  for (const product of products) {
    const slug = String(product.slug || '');
    const idxRec = visualIndexBySlug[slug] || {};
    const dna = idxRec.dna || {};
    const palette = idxRec.palette || {};
    const vecB64 = idxRec.vecB64 || '';

    const eff = getEffectivePricing
      ? getEffectivePricing(product, todayIST)
      : { mrp: product.price, activePrice: product.final_price ?? product.price, activeDiscountPct: product.discount_pct };

    const rolePts = scoreRoleFit(product.role || 'fabric', targetRoles);
    if (targetRoles.length > 0 && rolePts === 0) {
      continue;
    }

    const colorRes = scoreColorSimilarity(
      querySwatches,
      profileForScoring.color_tags,
      palette,
      dna,
      product.colour
    );

    const itemBlob = `${product.title || ''} ${product.fabric || ''} ${product.work || ''} ${product.pattern || ''} ${product.category || ''} ${dna.visual_summary || ''}`;
    const dnaRes = scoreAttributeDNA(
      profileForScoring,
      dna,
      itemBlob,
      palette.textureScore,
      queryTexScore
    );

    const vecSim = cosineSimInt8Base64(queryVecB64, vecB64);
    let rawTotal;
    if (vecSim !== null) {
      const vecPts = clamp(Math.round(((vecSim + 0.1) / 1.1) * 20), 0, 20);
      rawTotal = rolePts + colorRes.score + dnaRes.score + vecPts;
    } else {
      // Scale cleanly from 80 -> 100 when running without embedding vectors
      rawTotal = Math.round(((rolePts + colorRes.score + dnaRes.score) / 80) * 100);
    }

    // Honest calibration caps: never label Closest Match (>=85) if role, colour, or key work/motif differs
    let score = rolePts < 15 ? Math.min(rawTotal, 62) : clamp(rawTotal, 0, 100);
    if (!isMatcherMode && dnaRes.missingDesignCount >= 2) {
      score = Math.min(score, 78);
    } else if (!isMatcherMode && dnaRes.missingDesignCount === 1) {
      score = Math.min(score, 83);
    }
    if (!isMatcherMode && colorRes.score < 14) {
      score = Math.min(score, 72);
    }
    const { whyMatches, whyDiffers } = buildMatchExplanation(colorRes, dnaRes, isMatcherMode);

    let tier;
    let label;
    if (isMatcherMode) {
      tier = 'pairing';
      label = score >= 70 ? 'Matching Pair' : 'Coordinating Pick';
    } else if (score >= 85) {
      tier = 'closest';
      label = 'Closest Match';
    } else if (score >= 60) {
      tier = 'similar';
      label = 'Similar Style';
    } else {
      tier = 'custom';
      label = 'Custom Option';
    }

    ranked.push({
      product,
      eff,
      visualRecord: idxRec,
      matchScore: score,
      tier,
      label,
      whyMatches,
      whyDiffers,
    });
  }

  ranked.sort((a, b) => b.matchScore - a.matchScore);

  const topScore = ranked[0]?.matchScore ?? 0;
  let overallTier = 'NO_CLOSE_MATCH';
  if (isMatcherMode) {
    overallTier = topScore >= 52 ? 'OUTFIT_MATCH_FOUND' : 'NO_CLOSE_MATCH';
  } else if (topScore >= 85) {
    overallTier = 'EXACT_CLOSEST';
  } else if (topScore >= 60) {
    overallTier = 'SIMILAR_STYLE';
  }

  const gap12 = ranked.length >= 2 ? ranked[0].matchScore - ranked[1].matchScore : 99;
  const needsVisualTieBreak = overallTier === 'SIMILAR_STYLE' && gap12 <= 4;

  return {
    candidates: ranked,
    topScore,
    overallTier,
    needsVisualTieBreak,
  };
}

module.exports = {
  NAMED_HEX_MAP,
  FINISH_SYNONYMS,
  MOTIF_SYNONYMS,
  EDGE_CUT_SYNONYMS,
  rgbToHex,
  hexToRgb,
  rgbToLab,
  deltaE,
  hydrateSwatches,
  extractPaletteFromRgba,
  encodeVectorToInt8Base64,
  cosineSimInt8Base64,
  rankCatalogVisually,
};
