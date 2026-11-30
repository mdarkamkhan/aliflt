// scripts/index-catalog-visuals.mjs
// Incremental Visual Catalog Indexer for alif.ai.
// 1. Resolves Catalog Image Source from local thumbnails (public/thumbs/...).
// 2. Runs free local CPU pixel analysis (sharp -> CIELAB swatches, luminance, texture).
// 3. When GOOGLE_API_KEY / GEMINI_API_KEY is present, extracts one-time Vision DNA
//    and quantized Int8 semantic vectors ONLY for new or changed imageSha256 items.
// 4. Saves output to netlify/functions/generated/visual-index.json (never fails keyless builds).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const {
  extractPaletteFromRgba,
  encodeVectorToInt8Base64,
} = require('../netlify/functions/lib/visual-matcher.js');

const DEFAULT_VISION_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
const EMBED_MODELS = ['gemini-embedding-001', 'text-embedding-004'];

/** Load GOOGLE_API_KEY / GEMINI_API_KEY from .env files into process.env if not already present. */
function loadDotEnvIfNeeded(rootDir) {
  if (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY) return;
  for (const fname of ['.env.local', '.env']) {
    const fpath = path.join(rootDir, fname);
    if (!fs.existsSync(fpath)) continue;
    const raw = fs.readFileSync(fpath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*(GOOGLE_API_KEY|GEMINI_API_KEY|GEMINI_VISION_MODEL)\s*=\s*(.+?)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
      }
    }
  }
}

/** Resolve local file path under public/ or static/ for a catalog product's image URL. */
function resolveLocalCatalogImagePath(rootDir, imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  const rel = imageUrl.split('?')[0].replace(/^\/+/, '');
  if (!rel) return null;
  for (const base of ['public', 'static']) {
    const candidate = path.join(rootDir, base, rel);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** Compute short sha256 content hash of image bytes for incremental change detection. */
function hashBufferShort(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRateLimitError(errTxt) {
  const txt = String(errTxt || '');
  const isDailyExhausted = /PerDay|GenerateRequestsPerDay|billing details/i.test(txt) && !/PerMinute/i.test(txt);
  const delayMatch = txt.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  const retryMs = delayMatch ? Math.min(35000, Math.max(3000, Math.ceil(Number(delayMatch[1]) * 1000))) : 6000;
  return { isDailyExhausted, retryMs };
}

/** Call Gemini Vision once to inspect a catalog thumbnail and emit structured boutique DNA JSON. */
async function extractProductVisionDna(product, imgBuffer, localPath, apiKey, quotaState) {
  if (quotaState?.exhausted) return null;
  const ext = path.extname(localPath).toLowerCase();
  const mimeType =
    ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/webp';
  const base64Data = imgBuffer.toString('base64');

  const prompt = [
    'Analyze this Indian boutique catalog product thumbnail carefully. Output ONLY strict JSON matching:',
    '{',
    '  "primary_object": "short category tag e.g. lace-trim | latkan-tassel | fabric-yardage | 3pc-suit-set | lehenga-set | dupatta | notion",',
    '  "color_tags": ["exact visible shade 1", "secondary metallic or accent shade"],',
    '  "finish": ["keywords from: zari, sequin, mirror, pearl, velvet, crush, banarasi, tissue, net, plain, gota, thread"],',
    '  "motif": ["keywords from: floral, paisley, jaal, butti, geometric, scallop, arched, peacock, vine, plain"],',
    '  "edge_or_cut": "one from: scallop-edge, straight-border, beaded-drop, tassel-cluster, anarkali-flared, straight-kurti, sharara, lehenga, unstitched-cut",',
    '  "visual_summary": "15-20 word crisp factual description of actual visible motif, edge geometry, density, sheen, and shades"',
    '}',
    `Product Context -> Title: ${product.title || ''} | Category: ${product.category || ''} | Role: ${product.role || ''}`,
  ].join('\n');

  const models = process.env.GEMINI_VISION_MODEL
    ? [process.env.GEMINI_VISION_MODEL, ...DEFAULT_VISION_MODELS]
    : DEFAULT_VISION_MODELS;

  let loggedVisionErr = false;
  for (const model of models) {
    if (quotaState?.exhausted) break;
    for (let attempt = 0; attempt < 2; attempt++) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: mimeType, data: base64Data } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.15,
              responseMimeType: 'application/json',
            },
          }),
        });
        if (!res.ok) {
          const errTxt = await res.text().catch(() => '');
          if (!loggedVisionErr) {
            console.warn(`[visual-index] Vision API ${model} HTTP ${res.status}: ${errTxt.slice(0, 180)}`);
            loggedVisionErr = true;
          }
          if (res.status === 429) {
            const { isDailyExhausted, retryMs } = parseRateLimitError(errTxt);
            if (isDailyExhausted) {
              if (quotaState) quotaState.dailyHitCount = (quotaState.dailyHitCount || 0) + 1;
              break;
            }
            if (attempt === 0) {
              await sleep(retryMs);
              continue;
            }
          }
          break;
        }
        if (quotaState) quotaState.consecutiveFailures = 0;
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(rawText);
        return {
          primary_object: String(parsed.primary_object || product.role || 'fabric').trim(),
          color_tags: Array.isArray(parsed.color_tags) ? parsed.color_tags.slice(0, 4).map(String) : [],
          finish: Array.isArray(parsed.finish) ? parsed.finish.slice(0, 5).map(String) : [],
          motif: Array.isArray(parsed.motif) ? parsed.motif.slice(0, 5).map(String) : [],
          edge_or_cut: String(parsed.edge_or_cut || '').trim(),
          visual_summary: String(parsed.visual_summary || '').trim(),
        };
      } catch (err) {
        if (!loggedVisionErr) {
          console.warn(`[visual-index] Vision parse/net notice (${model}):`, err?.message || err);
          loggedVisionErr = true;
        }
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }
  if (quotaState) {
    quotaState.consecutiveFailures = (quotaState.consecutiveFailures || 0) + 1;
    if ((quotaState.dailyHitCount || 0) >= models.length || quotaState.consecutiveFailures >= 3) {
      quotaState.exhausted = true;
    }
  }
  return null;
}

/** Embed rich product visual profile text into a quantized 256-dim Int8 base64 vector. */
async function embedVisualProfile(product, dna, apiKey) {
  const profileText = [
    product.title || '',
    `Role: ${dna?.primary_object || product.role || ''}`,
    `Category: ${product.category || ''}`,
    `Colours: ${(dna?.color_tags || []).join(', ')} ${product.colour || ''}`,
    `Finish: ${(dna?.finish || []).join(', ')} ${product.work || ''} ${product.fabric || ''}`,
    `Motif: ${(dna?.motif || []).join(', ')} ${product.pattern || ''}`,
    `Edge or Cut: ${dna?.edge_or_cut || ''}`,
    dna?.visual_summary ? `Visual Detail: ${dna.visual_summary}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  for (const model of EMBED_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const body = {
        model: `models/${model}`,
        content: { parts: [{ text: profileText }] },
        ...(model.includes('gemini-embedding') ? { outputDimensionality: 256 } : {}),
      };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const values = data?.embedding?.values;
      if (Array.isArray(values) && values.length > 0) {
        return encodeVectorToInt8Base64(values);
      }
    } catch {
      // Try next embedding model
    } finally {
      clearTimeout(timer);
    }
  }
  return '';
}

/** Run controlled async worker pool over an array of items. */
async function mapWithConcurrency(items, concurrency, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

/** Build or incrementally update netlify/functions/generated/visual-index.json from local catalog images. */
export async function syncVisualIndex({
  rootDir = process.cwd(),
  paletteOnly = false,
  forceRefresh = false,
  concurrency = 1,
  delayMs = 1500,
} = {}) {
  loadDotEnvIfNeeded(rootDir);

  const distCtxPath = path.join(rootDir, 'dist', 'ai-context.json');
  const genCtxPath = path.join(rootDir, 'netlify', 'functions', 'generated', 'ai-context.json');
  const ctxPath = fs.existsSync(distCtxPath) ? distCtxPath : genCtxPath;
  if (!fs.existsSync(ctxPath)) {
    throw new Error('[visual-index] Missing catalog context JSON. Run astro build first.');
  }

  const aiCtx = JSON.parse(fs.readFileSync(ctxPath, 'utf8'));
  const products = Array.isArray(aiCtx.products) ? aiCtx.products : [];

  const targetDir = path.join(rootDir, 'netlify', 'functions', 'generated');
  const targetPath = path.join(targetDir, 'visual-index.json');
  fs.mkdirSync(targetDir, { recursive: true });

  let existing = { version: 1, updatedAt: '', bySlug: {} };
  if (fs.existsSync(targetPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
      if (parsed && typeof parsed.bySlug === 'object') {
        existing = parsed;
      }
    } catch {
      existing = { version: 1, updatedAt: '', bySlug: {} };
    }
  }

  const nextBySlug = {};
  const activeSlugs = new Set();
  const visionQueue = [];
  let missingLocalImages = 0;
  let reusedCount = 0;
  let paletteRefreshedCount = 0;

  for (const product of products) {
    const slug = String(product.slug || '');
    if (!slug) continue;
    activeSlugs.add(slug);

    const prev = existing.bySlug[slug] || {};
    const localImgPath = resolveLocalCatalogImagePath(rootDir, product.image);
    if (!localImgPath) {
      missingLocalImages++;
      nextBySlug[slug] = { ...prev, slug };
      continue;
    }

    const imgBytes = fs.readFileSync(localImgPath);
    const sha = hashBufferShort(imgBytes);
    const imageChanged = !prev.imageSha256 || prev.imageSha256 !== sha;

    let palette = prev.palette;
    if (forceRefresh || imageChanged || !palette || !Array.isArray(palette.swatches)) {
      const { data, info } = await sharp(imgBytes)
        .resize(64, 64, { fit: 'cover' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      palette = extractPaletteFromRgba(data, info.width, info.height);
      paletteRefreshedCount++;
    }

    const hasDna = Boolean(prev.dna && prev.dna.visual_summary);
    const hasVec = Boolean(prev.vecB64);

    if (!forceRefresh && !imageChanged && hasDna) {
      reusedCount++;
      nextBySlug[slug] = {
        ...prev,
        slug,
        imageSha256: sha,
        palette,
      };
      if (!paletteOnly && !hasVec) {
        visionQueue.push({ product, localImgPath, imgBytes, sha, needDna: false, needVec: true });
      }
    } else {
      nextBySlug[slug] = {
        ...prev,
        slug,
        imageSha256: sha,
        palette,
      };
      visionQueue.push({ product, localImgPath, imgBytes, sha, needDna: true, needVec: true });
    }
  }

  const apiKey = !paletteOnly ? (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || '') : '';
  let visionUpdated = 0;
  let vectorUpdated = 0;

  const persist = () => {
    const payload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      totalIndexed: Object.keys(nextBySlug).length,
      bySlug: nextBySlug,
    };
    fs.writeFileSync(targetPath, JSON.stringify(payload));
  };

  const quotaState = { exhausted: false, dailyHitCount: 0, consecutiveFailures: 0 };

  if (apiKey && visionQueue.length > 0) {
    let processed = 0;
    try {
      await mapWithConcurrency(visionQueue, concurrency, async (job, idx) => {
        if (quotaState.exhausted) return;
        const { product, localImgPath, imgBytes, sha, needDna, needVec } = job;
        const cur = nextBySlug[product.slug] || {};
        let dna = cur.dna || null;
        if (needDna) {
          dna = await extractProductVisionDna(product, imgBytes, localImgPath, apiKey, quotaState);
          if (dna) {
            cur.dna = dna;
            visionUpdated++;
          }
        }
        if (!quotaState.exhausted && needVec && (cur.dna || product.title)) {
          const vecB64 = await embedVisualProfile(product, cur.dna || {}, apiKey);
          if (vecB64) {
            cur.vecB64 = vecB64;
            vectorUpdated++;
          }
        }
        cur.imageSha256 = sha;
        cur.indexedAt = new Date().toISOString();
        nextBySlug[product.slug] = cur;

        processed++;
        if (processed % 10 === 0) persist();
        if (!quotaState.exhausted && delayMs > 0 && idx < visionQueue.length - 1) {
          await sleep(delayMs);
        }
      });
    } finally {
      persist();
    }
    if (quotaState.exhausted) {
      const remaining = Math.max(0, visionQueue.filter((q) => !nextBySlug[q.product.slug]?.dna?.visual_summary).length);
      console.warn(`[visual-index] Quota exhausted cleanly — saved ${visionUpdated} Vision DNA + ${vectorUpdated} vectors; ${remaining} Vision DNA remaining for next reset.`);
    }
  }

  persist();

  const stats = {
    totalProducts: products.length,
    missingLocalImages,
    reusedUnchanged: reusedCount,
    paletteRefreshedCount,
    pendingVisionItems: apiKey ? 0 : visionQueue.filter((q) => q.needDna).length,
    visionUpdated,
    vectorUpdated,
    hasApiKey: Boolean(apiKey),
  };

  console.log(
    `[visual-index] ${stats.totalProducts} products (${stats.paletteRefreshedCount} palettes refreshed, ${stats.reusedUnchanged} unchanged cached` +
    (apiKey
      ? `, ${stats.visionUpdated} Vision DNA + ${stats.vectorUpdated} vectors updated`
      : stats.pendingVisionItems > 0
        ? `, ${stats.pendingVisionItems} Vision DNA pending (set GOOGLE_API_KEY/GEMINI_API_KEY and run npm run index:visuals once)`
        : ', 100% Vision DNA cached') +
    ') -> netlify/functions/generated/visual-index.json'
  );

  return stats;
}

const isDirectRun =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  const args = new Set(process.argv.slice(2));
  syncVisualIndex({
    paletteOnly: args.has('--palette-only'),
    forceRefresh: args.has('--force'),
  }).catch((err) => {
    console.error('[visual-index] Error:', err);
    process.exit(1);
  });
}
