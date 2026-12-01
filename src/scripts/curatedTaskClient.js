// src/scripts/curatedTaskClient.js
// Pure client-side blueprint, meterage, budget math, ripple check & Master-Ji WhatsApp spec helpers
// Zero dependencies — safe to import in React/Vite and test in Node ESM.

export const OCCASION_OPTIONS = [
  { id: 'haldi', label: 'Haldi / Mehendi', hint: 'Daytime, breathable shades & bright trims', timeOfDay: 'day' },
  { id: 'sangeet', label: 'Sangeet / Cocktail', hint: 'Night shimmer, Crush/Tissue & festive drape', timeOfDay: 'night' },
  { id: 'bridal', label: 'Wedding / Bridal', hint: 'Rich zari, heavy flare & heirloom finish', timeOfDay: 'night' },
  { id: 'festive', label: 'Eid / Puja / Festive', hint: 'Graceful shimmer, scalloped edges & balanced glow', timeOfDay: 'unknown' },
  { id: 'casual', label: 'Casual / Daily Elegance', hint: 'Comfort cotton/rayon & minimal border accents', timeOfDay: 'day' },
];

export const SILHOUETTE_OPTIONS = [
  { id: 'lehenga', label: 'Lehenga Choli', hint: 'Flared skirt, blouse, dupatta, astar & border lace' },
  { id: 'anarkali', label: 'Anarkali Set', hint: 'Kalidar/flared kurta, bottom, dupatta & lace' },
  { id: 'gown', label: 'Designer Gown', hint: 'One-piece bodice + grand flare (no bottom needed)' },
  { id: 'salwar-suit', label: 'Salwar / Pant Suit', hint: 'Kurti top, bottom, dupatta, astar & trims' },
  { id: 'sharara', label: 'Sharara / Gharara Set', hint: 'Short kurti, wide flared bottom & festive dupatta' },
  { id: 'coord-set', label: 'Modern Co-ord Set', hint: 'Coordinated top + pant with tailored trim details' },
];

export const FLAIR_OPTIONS = [
  { id: 'standard', label: 'Balanced Boutique Fit', hint: 'Clean drape with standard fabric meterage & comfortable weight' },
  { id: 'heavy-flare', label: 'Grand Royal Ghera', hint: 'Extra flare meterage, rich work & statement border finishing' },
];

// Single parameterized table driving all silhouettes cleanly (avoids duplicated builders)
const SILHOUETTE_BLUEPRINTS = {
  'lehenga': {
    label: 'Lehenga Choli',
    serviceSlug: 'lehenga',
    baseStitchRate: 350,
    steps: [
      { id: 'skirt', label: 'Lehenga Skirt Fabric', roles: ['bottom-fabric', 'fabric', 'top-fabric'], required: true, stdQty: 4.0, heavyQty: 5.0, unit: 'm', placementNote: 'Flared pleated/kalidar skirt base' },
      { id: 'blouse', label: 'Choli / Blouse Fabric', roles: ['top-fabric', 'fabric'], required: true, stdQty: 1.0, heavyQty: 1.25, unit: 'm', placementNote: 'Tailored choli / designer blouse' },
      { id: 'dupatta', label: 'Dupatta Drape', roles: ['dupatta', 'fabric'], required: true, stdQty: 2.25, heavyQty: 2.5, unit: 'm', placementNote: 'Full shoulder/sidha pallu drape' },
      { id: 'lining', label: 'Inner Lining (Astar)', roles: ['lining'], required: true, stdQty: 4.0, heavyQty: 5.0, unit: 'm', placementNote: 'Skirt + blouse comfort & opacity layer' },
      { id: 'lace', label: 'Ghera & Border Lace', roles: ['lace'], required: false, stdQty: 6.0, heavyQty: 8.5, unit: 'm', placementNote: 'Lehenga hem + dupatta border finishing' },
      { id: 'latkan', label: 'Latkan / Tassels', roles: ['latkan'], required: false, stdQty: 4, heavyQty: 4, unit: 'pcs', placementNote: '2 pcs blouse back + 2 pcs waist dori' },
      { id: 'stitching', label: 'Tailoring Plan', roles: ['service'], serviceSlug: 'lehenga', required: false, stdQty: 1, heavyQty: 1, unit: 'service', placementNote: 'Custom fitted lehenga & blouse stitching' },
    ],
  },
  'gown': {
    label: 'Designer Gown',
    serviceSlug: 'gown',
    baseStitchRate: 450,
    steps: [
      { id: 'main-flare', label: 'Main Gown Fabric', roles: ['top-fabric', 'fabric', 'bottom-fabric'], required: true, stdQty: 4.0, heavyQty: 5.0, unit: 'm', placementNote: 'Continuous bodice + flared gown silhouette' },
      { id: 'yoke', label: 'Yoke / Sleeve Accent', roles: ['top-fabric', 'fabric'], required: false, stdQty: 1.0, heavyQty: 1.25, unit: 'm', placementNote: 'Optional contrast bodice or sheer sleeves' },
      { id: 'lining', label: 'Inner Lining (Astar)', roles: ['lining'], required: true, stdQty: 3.5, heavyQty: 4.5, unit: 'm', placementNote: 'Smooth body drape & zero transparency' },
      { id: 'dupatta', label: 'Dupatta / Cape (Optional)', roles: ['dupatta'], required: false, stdQty: 2.25, heavyQty: 2.5, unit: 'm', placementNote: 'Optional draped dupatta with gown' },
      { id: 'lace', label: 'Ghera & Neck Lace', roles: ['lace'], required: false, stdQty: 6.0, heavyQty: 8.0, unit: 'm', placementNote: 'Flare hem + sleeve cuffs + neckline' },
      { id: 'latkan', label: 'Back Dori Latkan', roles: ['latkan'], required: false, stdQty: 2, heavyQty: 2, unit: 'pcs', placementNote: '1 pair for back tie/zipper accent' },
      { id: 'stitching', label: 'Tailoring Plan', roles: ['service'], serviceSlug: 'gown', required: false, stdQty: 1, heavyQty: 1, unit: 'service', placementNote: 'Custom tailored boutique gown stitching' },
    ],
  },
  'anarkali': {
    label: 'Anarkali Set',
    serviceSlug: 'anarkali',
    baseStitchRate: 350,
    steps: [
      { id: 'main-flare', label: 'Anarkali Kurta Fabric', roles: ['top-fabric', 'fabric'], required: true, stdQty: 4.0, heavyQty: 5.0, unit: 'm', placementNote: 'Flared kali/panel Anarkali length' },
      { id: 'bottom', label: 'Churidar / Pant Fabric', roles: ['bottom-fabric', 'fabric', 'top-fabric'], required: false, stdQty: 2.0, heavyQty: 2.25, unit: 'm', placementNote: 'Fitted churidar or sleek straight pant' },
      { id: 'dupatta', label: 'Dupatta Drape', roles: ['dupatta', 'fabric'], required: true, stdQty: 2.25, heavyQty: 2.5, unit: 'm', placementNote: '2.25m classic Anarkali dupatta' },
      { id: 'lining', label: 'Inner Lining (Astar)', roles: ['lining'], required: true, stdQty: 3.5, heavyQty: 4.5, unit: 'm', placementNote: 'Inner structure for kalis and comfort' },
      { id: 'lace', label: 'Ghera & Dupatta Lace', roles: ['lace'], required: false, stdQty: 7.0, heavyQty: 9.0, unit: 'm', placementNote: 'Hem border + sleeves + dupatta edge' },
      { id: 'latkan', label: 'Back Dori Latkan', roles: ['latkan'], required: false, stdQty: 2, heavyQty: 2, unit: 'pcs', placementNote: '1 pair for back neck tie' },
      { id: 'stitching', label: 'Tailoring Plan', roles: ['service'], serviceSlug: 'anarkali', required: false, stdQty: 1, heavyQty: 1, unit: 'service', placementNote: 'Kalidar Anarkali tailored finish' },
    ],
  },
  'salwar-suit': {
    label: 'Salwar / Pant Suit',
    serviceSlug: 'salwar-suit',
    baseStitchRate: 250,
    steps: [
      { id: 'top', label: 'Kurti / Suit Top', roles: ['top-fabric', 'fabric'], required: true, stdQty: 2.25, heavyQty: 2.5, unit: 'm', placementNote: 'Standard straight/A-line kurti cut' },
      { id: 'bottom', label: 'Bottom / Pant / Salwar', roles: ['bottom-fabric', 'fabric', 'top-fabric'], required: true, stdQty: 2.25, heavyQty: 2.5, unit: 'm', placementNote: 'Straight pant, cigarette trouser, or salwar' },
      { id: 'dupatta', label: 'Dupatta Drape', roles: ['dupatta', 'fabric'], required: true, stdQty: 2.25, heavyQty: 2.25, unit: 'm', placementNote: '2.25m coordinated or contrast dupatta' },
      { id: 'lining', label: 'Lining (Astar)', roles: ['lining'], required: false, stdQty: 2.0, heavyQty: 2.5, unit: 'm', placementNote: 'Recommended for net, tissue, crush or silk' },
      { id: 'lace', label: 'Daman & Sleeve Lace', roles: ['lace'], required: false, stdQty: 3.5, heavyQty: 5.0, unit: 'm', placementNote: 'Kurti daman + sleeve border + neck' },
      { id: 'latkan', label: 'Back Dori Latkan', roles: ['latkan'], required: false, stdQty: 2, heavyQty: 2, unit: 'pcs', placementNote: 'Optional 1 pair for back neckline' },
      { id: 'stitching', label: 'Tailoring Plan', roles: ['service'], serviceSlug: 'salwar-suit', required: false, stdQty: 1, heavyQty: 1, unit: 'service', placementNote: 'Custom fitted salwar/pant suit stitching' },
    ],
  },
  'sharara': {
    label: 'Sharara / Gharara Set',
    serviceSlug: 'sharara',
    baseStitchRate: 350,
    steps: [
      { id: 'top', label: 'Short / Peplum Kurti', roles: ['top-fabric', 'fabric'], required: true, stdQty: 2.0, heavyQty: 2.25, unit: 'm', placementNote: 'Flatteringly cropped kurti above sharara flare' },
      { id: 'bottom', label: 'Flared Sharara Bottom', roles: ['bottom-fabric', 'fabric', 'top-fabric'], required: true, stdQty: 3.0, heavyQty: 3.5, unit: 'm', placementNote: 'Wide-flare sharara/gharara silhouette' },
      { id: 'dupatta', label: 'Festive Dupatta', roles: ['dupatta', 'fabric'], required: true, stdQty: 2.25, heavyQty: 2.5, unit: 'm', placementNote: '2.25m light or scalloped festive dupatta' },
      { id: 'lining', label: 'Inner Lining (Astar)', roles: ['lining'], required: true, stdQty: 3.5, heavyQty: 4.5, unit: 'm', placementNote: 'Inner lining for kurti + wide leg flare' },
      { id: 'lace', label: 'Joint & Hem Lace', roles: ['lace'], required: false, stdQty: 6.0, heavyQty: 8.0, unit: 'm', placementNote: 'Sharara knee-joint/hem + kurti sleeves' },
      { id: 'latkan', label: 'Latkan Tassels', roles: ['latkan'], required: false, stdQty: 2, heavyQty: 2, unit: 'pcs', placementNote: '1 pair for back dori finish' },
      { id: 'stitching', label: 'Tailoring Plan', roles: ['service'], serviceSlug: 'sharara', required: false, stdQty: 1, heavyQty: 1, unit: 'service', placementNote: 'Boutique sharara/gharara tailoring' },
    ],
  },
  'coord-set': {
    label: 'Modern Co-ord Set',
    serviceSlug: 'coord-set',
    baseStitchRate: 350,
    steps: [
      { id: 'top', label: 'Co-ord Top / Shirt', roles: ['top-fabric', 'fabric'], required: true, stdQty: 1.75, heavyQty: 2.0, unit: 'm', placementNote: 'Relaxed or structured tunic/shirt cut' },
      { id: 'bottom', label: 'Matched Bottom Fabric', roles: ['bottom-fabric', 'top-fabric', 'fabric'], required: true, stdQty: 2.0, heavyQty: 2.25, unit: 'm', placementNote: 'Wide-leg trouser or tapered pant' },
      { id: 'lining', label: 'Inner Lining (Astar)', roles: ['lining'], required: false, stdQty: 2.0, heavyQty: 2.5, unit: 'm', placementNote: 'Optional inner comfort layer' },
      { id: 'lace', label: 'Cuff / Collar Trim Lace', roles: ['lace'], required: false, stdQty: 2.5, heavyQty: 3.5, unit: 'm', placementNote: 'Minimalist designer edging on collar/cuffs' },
      { id: 'stitching', label: 'Tailoring Plan', roles: ['service'], serviceSlug: 'coord-set', required: false, stdQty: 1, heavyQty: 1, unit: 'service', placementNote: 'Structured modern co-ord tailoring' },
    ],
  },
};

export function normalizeSilhouetteId(raw) {
  const s = String(raw || '').toLowerCase();
  if (/lehenga|lehnga|ghagra|chaniya/.test(s)) return 'lehenga';
  if (/anarkali|kalidar/.test(s)) return 'anarkali';
  if (/gown|maxi/.test(s)) return 'gown';
  if (/sharara|gharara/.test(s)) return 'sharara';
  if (/coord|co-ord/.test(s)) return 'coord-set';
  return 'salwar-suit';
}

export function normalizeOccasionInfo(raw) {
  const s = String(raw || '').toLowerCase();
  if (/haldi|mehendi|mehndi/.test(s)) return { id: 'haldi', timeOfDay: 'day', label: 'Haldi / Mehendi' };
  if (/sangeet|cocktail|reception|engagement|party/.test(s)) return { id: 'sangeet', timeOfDay: 'night', label: 'Sangeet / Cocktail' };
  if (/bridal|dulhan|shaadi|shadi|wedding|nikah|baraat/.test(s)) return { id: 'bridal', timeOfDay: 'night', label: 'Wedding / Bridal' };
  if (/casual|daily|office|college|simple/.test(s)) return { id: 'casual', timeOfDay: 'day', label: 'Casual / Daily' };
  return { id: 'festive', timeOfDay: 'unknown', label: 'Eid / Puja / Festive' };
}

export function getSilhouetteMeta(silhouette) {
  const key = normalizeSilhouetteId(silhouette);
  return SILHOUETTE_BLUEPRINTS[key] || SILHOUETTE_BLUEPRINTS['salwar-suit'];
}

export function buildSilhouetteBlueprint(silhouette, flairLevel = 'standard', occasion = 'festive') {
  const meta = getSilhouetteMeta(silhouette);
  const isHeavy = flairLevel === 'heavy-flare';
  const isDay = normalizeOccasionInfo(occasion).timeOfDay === 'day';

  return meta.steps.map((s, idx) => {
    const qty = isHeavy ? s.heavyQty : s.stdQty;
    const isOptionalForDayLace = isDay && s.id === 'lace' && s.unit === 'm' && qty > 6;
    return {
      id: s.id,
      label: s.label,
      roles: [...s.roles],
      serviceSlug: s.serviceSlug,
      required: s.required,
      status: idx === 0 ? 'active' : 'pending',
      recommendedMeters: isOptionalForDayLace ? Math.max(4, qty - 1.5) : qty,
      unit: s.unit,
      placementNote: s.placementNote,
    };
  });
}

export function createCuratedTaskState({
  occasion = 'festive',
  silhouette = 'salwar-suit',
  flairLevel = 'standard',
  budgetTarget = null,
} = {}) {
  const occ = normalizeOccasionInfo(occasion);
  const silId = normalizeSilhouetteId(silhouette);
  const flair = flairLevel === 'heavy-flare' ? 'heavy-flare' : 'standard';
  const steps = buildSilhouetteBlueprint(silId, flair, occ.id);

  return {
    taskId: 'task_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    active: true,
    stage: 'building',
    occasion: occ.id,
    occasionLabel: occ.label,
    timeOfDay: occ.timeOfDay,
    silhouette: silId,
    silhouetteLabel: getSilhouetteMeta(silId).label,
    flairLevel: flair,
    budgetTarget: Number.isFinite(Number(budgetTarget)) && Number(budgetTarget) > 0 ? Number(budgetTarget) : null,
    steps,
    activeStepId: steps[0]?.id || 'top',
    lockedParts: {},
    pinnedCompare: {},
    tailoringSpec: {
      neckStyle: '',
      sleeveStyle: '',
      liningChoice: 'none',
      deadlineMode: 'normal',
      customNotes: '',
    },
  };
}

export function resolveItemUnitPriceNumber(item) {
  if (!item) return 0;
  const offer = Number(String(item.offer_price || '').replace(/[^0-9.]/g, ''));
  const orig = Number(String(item.orig_price || item.price || '').replace(/[^0-9.]/g, ''));
  const offerEnd = item.offer_end_date ? String(item.offer_end_date).trim() : '';
  let isActiveOffer = Number.isFinite(offer) && offer > 0 && (!Number.isFinite(orig) || orig <= 0 || offer < orig);
  if (isActiveOffer && offerEnd) {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (offerEnd < todayIso) isActiveOffer = false;
  }
  if (isActiveOffer) return offer;
  return Number.isFinite(orig) && orig > 0 ? orig : 0;
}

export function resolveStepQuantityForItem(step, item) {
  if (!step) return 1;
  if (step.unit === 'service') return 1;
  const sizeStr = String(item?.size || '');
  if (/cut\s*piece/i.test(sizeStr)) {
    return 1;
  }
  return step.recommendedMeters || 1;
}

export function resolvePartUnitLabel(step, item) {
  if (!step) return 'pcs';
  if (step.unit === 'service') return 'service';
  if (/cut\s*piece/i.test(String(item?.size || ''))) return 'pc';
  return step.unit || 'm';
}

export function getNextPendingStepId(steps, lockedParts = {}) {
  if (!Array.isArray(steps) || steps.length === 0) return '';
  const pendingReq = steps.find((s) => s.status !== 'locked' && s.status !== 'skipped' && !lockedParts[s.id]);
  if (pendingReq) return pendingReq.id;
  return steps[steps.length - 1]?.id || '';
}

export function lockPartIntoTask(taskState, stepId, item, qtyOverride = null, swatches = []) {
  if (!taskState || !Array.isArray(taskState.steps) || !item) return taskState;
  const step = taskState.steps.find((s) => s.id === stepId);
  if (!step) return taskState;

  const unitPrice = resolveItemUnitPriceNumber(item);
  const rawQty = qtyOverride !== null && Number.isFinite(Number(qtyOverride)) && Number(qtyOverride) > 0
    ? Number(qtyOverride)
    : resolveStepQuantityForItem(step, item);
  const qty = step.unit === 'pcs' || step.unit === 'service'
    ? Math.max(1, Math.round(rawQty))
    : Math.max(0.25, Math.round(rawQty * 100) / 100);
  const unit = resolvePartUnitLabel(step, item);
  const lineTotal = Math.round(unitPrice * qty * 100) / 100;

  const slug =
    item.id ||
    item.slug ||
    (item.url ? String(item.url).replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '') ||
    item.title;

  const resolvedSwatches =
    Array.isArray(swatches) && swatches.length > 0
      ? swatches.slice(0, 3)
      : inferClientSwatchesForItem(item);

  const lockedPart = {
    stepId,
    slug,
    code: item.code || '',
    title: item.title,
    image: item.image || '/icons/icon-512x512.png',
    url: item.url || `/products/${slug}/`,
    role: item.role || '',
    colour: item.colour || '',
    fabric: item.fabric || '',
    size: item.size || '',
    price: String(unitPrice || item.price || ''),
    unitPrice,
    qty,
    unit,
    lineTotal,
    swatches: resolvedSwatches,
  };

  const nextLocked = { ...taskState.lockedParts, [stepId]: lockedPart };
  const nextStepsPreliminary = taskState.steps.map((s) => {
    if (s.id === stepId) return { ...s, status: 'locked' };
    if (nextLocked[s.id]) return { ...s, status: 'locked' };
    if (s.status === 'skipped') return s;
    return { ...s, status: 'pending' };
  });

  const nextActiveId = getNextPendingStepId(nextStepsPreliminary, nextLocked);
  const allResolved = nextStepsPreliminary.every((s) => s.status === 'locked' || s.status === 'skipped');

  const finalSteps = nextStepsPreliminary.map((s) => {
    if (s.id === nextActiveId && s.status !== 'locked' && s.status !== 'skipped') {
      return { ...s, status: 'active' };
    }
    return s;
  });

  return {
    ...taskState,
    stage: allResolved ? 'review' : 'building',
    steps: finalSteps,
    activeStepId: allResolved ? stepId : nextActiveId,
    lockedParts: nextLocked,
  };
}

export function skipStepInTask(taskState, stepId) {
  if (!taskState || !Array.isArray(taskState.steps)) return taskState;
  const nextLocked = { ...taskState.lockedParts };
  delete nextLocked[stepId];

  const preliminary = taskState.steps.map((s) => {
    if (s.id === stepId) return { ...s, status: 'skipped' };
    if (nextLocked[s.id]) return { ...s, status: 'locked' };
    if (s.status === 'skipped') return s;
    return { ...s, status: 'pending' };
  });

  const nextActiveId = getNextPendingStepId(preliminary, nextLocked);
  const allResolved = preliminary.every((s) => s.status === 'locked' || s.status === 'skipped');

  const finalSteps = preliminary.map((s) => {
    if (s.id === nextActiveId && s.status !== 'locked' && s.status !== 'skipped') {
      return { ...s, status: 'active' };
    }
    return s;
  });

  return {
    ...taskState,
    stage: allResolved ? 'review' : 'building',
    steps: finalSteps,
    activeStepId: allResolved ? stepId : nextActiveId,
    lockedParts: nextLocked,
  };
}

export function focusStepInTask(taskState, stepId) {
  if (!taskState || !Array.isArray(taskState.steps)) return taskState;
  const target = taskState.steps.find((s) => s.id === stepId);
  if (!target) return taskState;

  const finalSteps = taskState.steps.map((s) => {
    if (s.id === stepId && !taskState.lockedParts[s.id]) {
      return { ...s, status: 'active' };
    }
    if (!taskState.lockedParts[s.id] && s.status === 'active') {
      return { ...s, status: 'pending' };
    }
    return s;
  });

  return {
    ...taskState,
    stage: 'building',
    steps: finalSteps,
    activeStepId: stepId,
  };
}

export function adjustLockedPartQty(taskState, stepId, delta) {
  const existing = taskState?.lockedParts?.[stepId];
  if (!existing || existing.unit === 'service') return taskState;

  const stepSize = existing.unit === 'pcs' || existing.unit === 'pc' ? 1 : 0.25;
  const rawNext = existing.qty + delta;
  const nextQty = existing.unit === 'pcs' || existing.unit === 'pc'
    ? Math.max(1, Math.min(20, Math.round(rawNext)))
    : Math.max(0.5, Math.min(15, Math.round(rawNext * 100) / 100));

  if (nextQty === existing.qty && stepSize > 0) return taskState;

  const updatedPart = {
    ...existing,
    qty: nextQty,
    lineTotal: Math.round(existing.unitPrice * nextQty * 100) / 100,
  };

  return {
    ...taskState,
    lockedParts: {
      ...taskState.lockedParts,
      [stepId]: updatedPart,
    },
  };
}

export function detectHarmonyRipple(taskState, changedStepId, newItem) {
  const anchorSteps = new Set(['top', 'main-flare', 'skirt']);
  if (!anchorSteps.has(changedStepId)) return null;

  const downstreamIds = ['bottom', 'dupatta', 'lace', 'latkan'].filter((id) => Boolean(taskState?.lockedParts?.[id]));
  if (downstreamIds.length === 0) return null;

  const newColor = String(newItem?.colour || '').trim();
  const labels = downstreamIds
    .map((id) => taskState.steps.find((s) => s.id === id)?.label || id)
    .join(', ');

  return {
    changedStepId,
    newColourLabel: newColor || newItem?.title || 'new fabric',
    affectedSteps: downstreamIds,
    message: `${newColor || 'Naya fabric'} lock hua hai — aapke pehle selected ${labels} abhi bhi is look ke saath suit karte hain ya swap check karein?`,
  };
}

export function computeTaskTotals(taskState) {
  const locked = taskState?.lockedParts || {};
  let fabricTotal = 0;
  let liningTotal = 0;
  let trimsTotal = 0;
  let stitchingTotal = 0;
  let bagItemsCount = 0;

  for (const step of taskState?.steps || []) {
    const part = locked[step.id];
    if (!part) continue;

    if (step.id === 'stitching' || part.unit === 'service') {
      stitchingTotal += part.lineTotal || 0;
      continue;
    }

    bagItemsCount += 1;
    if (step.id === 'lining') {
      liningTotal += part.lineTotal || 0;
    } else if (step.id === 'lace' || step.id === 'latkan') {
      trimsTotal += part.lineTotal || 0;
    } else {
      fabricTotal += part.lineTotal || 0;
    }
  }

  const materialsSubtotal = Math.round((fabricTotal + liningTotal + trimsTotal) * 100) / 100;
  const grandEstimate = Math.round((materialsSubtotal + stitchingTotal) * 100) / 100;
  const meta = getSilhouetteMeta(taskState?.silhouette);
  const fallbackStitchEstimate = stitchingTotal > 0 ? stitchingTotal : meta.baseStitchRate;
  const freeDeliveryRemaining = materialsSubtotal > 0 && materialsSubtotal < 199 ? Math.round((199 - materialsSubtotal) * 100) / 100 : 0;
  const exceedsUpiLimit = grandEstimate > 1950;

  const lockedCount = (taskState?.steps || []).filter((s) => s.status === 'locked').length;
  const skippedCount = (taskState?.steps || []).filter((s) => s.status === 'skipped').length;
  const totalSteps = (taskState?.steps || []).length;

  return {
    fabricTotal: Math.round(fabricTotal * 100) / 100,
    liningTotal: Math.round(liningTotal * 100) / 100,
    trimsTotal: Math.round(trimsTotal * 100) / 100,
    stitchingTotal: Math.round(stitchingTotal * 100) / 100,
    fallbackStitchEstimate,
    materialsSubtotal,
    grandEstimate,
    bagItemsCount,
    freeDeliveryRemaining,
    exceedsUpiLimit,
    lockedCount,
    skippedCount,
    totalSteps,
  };
}

export function buildMasterJiSpecWhatsApp(taskState, locationInfo = null) {
  if (!taskState) return '';
  const totals = computeTaskTotals(taskState);
  const spec = taskState.tailoringSpec || {};
  const lines = [
    '*alif.ai CUSTOM CURATED SET — MASTER-JI DESIGN BRIEF*',
    '',
    `*Silhouette:* ${taskState.silhouetteLabel || taskState.silhouette}`,
    `*Occasion:* ${taskState.occasionLabel || taskState.occasion}`,
    `*Flair Profile:* ${taskState.flairLevel === 'heavy-flare' ? 'Grand Royal Ghera' : 'Balanced Boutique Fit'}`,
    '',
    '*Selected Fabrics & Trims:*',
  ];

  for (const step of taskState.steps || []) {
    const part = taskState.lockedParts?.[step.id];
    if (part) {
      const codeStr = part.code ? ` [${part.code}]` : '';
      const qtyStr = part.unit === 'service' ? 'Tailoring Service' : `${part.qty}${part.unit}`;
      lines.push(`- ${step.label}: ${part.title}${codeStr} (${qtyStr} = ₹${part.lineTotal})`);
    } else if (step.status === 'skipped') {
      lines.push(`- ${step.label}: Skipped / Own arrangement`);
    }
  }

  lines.push('');
  if (spec.neckStyle || spec.sleeveStyle || (spec.liningChoice && spec.liningChoice !== 'none') || spec.deadlineMode) {
    lines.push('*Tailoring Specifications:*');
    if (spec.neckStyle) lines.push(`- Neckline: ${spec.neckStyle}`);
    if (spec.sleeveStyle) lines.push(`- Sleeves: ${spec.sleeveStyle}`);
    if (spec.liningChoice && spec.liningChoice !== 'none') lines.push(`- Preferred Lining: ${spec.liningChoice === 'crepe' ? 'Deluxe / Crepe feel' : 'Breathable Cotton'}`);
    lines.push(`- Timeline: ${spec.deadlineMode === 'urgent-48h' ? 'Urgent 24-48h Express Slot Check (₹0 extra fee)' : 'Normal Boutique Timeline'}`);
    if (spec.customNotes) lines.push(`- Custom Notes: ${spec.customNotes}`);
    lines.push('');
  }

  lines.push(`*Materials Subtotal:* ₹${totals.materialsSubtotal}`);
  lines.push(
    totals.stitchingTotal > 0
      ? `*Tailoring Included:* ₹${totals.stitchingTotal}+ | *Est. Grand Total:* ₹${totals.grandEstimate}+`
      : `*Est. Stitching:* Starts ₹${totals.fallbackStitchEstimate} (confirm exact design rate)`
  );

  if (locationInfo?.shared && locationInfo?.city) {
    lines.push(`*Customer City:* ${locationInfo.city}`);
  }
  lines.push('Please confirm stock cuts & stitching slot.');
  return lines.join('\n');
}

export const STUDIO_COLOR_FILTERS = [
  { id: 'all', label: 'All Shades', tokens: [] },
  { id: 'wine', label: 'Wine / Maroon', tokens: ['wine', 'maroon', 'burgundy', 'plum'] },
  { id: 'red', label: 'Red / Scarlet', tokens: ['red', 'scarlet', 'crimson', 'vermillion', 'rust'] },
  { id: 'gold', label: 'Gold / Champagne', tokens: ['gold', 'champagne', 'antique', 'beige', 'bronze'] },
  { id: 'yellow', label: 'Haldi / Yellow', tokens: ['yellow', 'haldi', 'mustard', 'butter'] },
  { id: 'green', label: 'Teal / Emerald', tokens: ['teal', 'green', 'emerald', 'sage', 'olive', 'mehendi', 'peacock'] },
  { id: 'pink', label: 'Pink / Rani', tokens: ['pink', 'rani', 'magenta', 'rose', 'mauve', 'peach'] },
  { id: 'white', label: 'White / Ivory', tokens: ['white', 'ivory', 'pearl', 'cream', 'off white', 'off-white'] },
  { id: 'blue', label: 'Blue / Navy', tokens: ['blue', 'navy', 'royal', 'aqua', 'sky'] },
  { id: 'black', label: 'Black / Silver', tokens: ['black', 'silver', 'grey', 'gray'] },
];

const CLIENT_HEX_MAP = [
  ['wine', '#6b1d2f'],
  ['burgundy', '#6b1d2f'],
  ['maroon', '#6e1b26'],
  ['crimson', '#a81c2b'],
  ['scarlet', '#b92228'],
  ['red', '#b8252a'],
  ['rust', '#a64d2d'],
  ['rani', '#c82b6e'],
  ['magenta', '#b82468'],
  ['pink', '#d86d8f'],
  ['rose', '#c97b84'],
  ['mauve', '#9b7485'],
  ['peach', '#e6a58d'],
  ['haldi', '#eab308'],
  ['mustard', '#c8941e'],
  ['yellow', '#ebc138'],
  ['antique gold', '#b58d3d'],
  ['champagne', '#dfd1b8'],
  ['gold', '#c9a145'],
  ['beige', '#d6c6ad'],
  ['emerald', '#0f5c41'],
  ['teal', '#115e59'],
  ['sage', '#9caf88'],
  ['green', '#1d6b47'],
  ['navy', '#1d2b4f'],
  ['royal blue', '#1e429f'],
  ['blue', '#2e5ea8'],
  ['purple', '#5b2a6e'],
  ['lavender', '#b8a2cc'],
  ['pearl', '#f2eee4'],
  ['ivory', '#f4f0e4'],
  ['cream', '#efe9d9'],
  ['white', '#f7f7f5'],
  ['silver', '#c2c5ca'],
  ['black', '#1e1e21'],
];

const CLIENT_CONTRAST_MAP = {
  wine: ['champagne', 'gold', 'ivory', 'cream', 'beige', 'peach', 'pink', 'pearl'],
  maroon: ['gold', 'champagne', 'yellow', 'haldi', 'ivory', 'cream', 'beige'],
  red: ['gold', 'champagne', 'ivory', 'cream', 'yellow', 'green'],
  yellow: ['red', 'scarlet', 'pink', 'rani', 'magenta', 'green', 'gold', 'ivory'],
  green: ['gold', 'champagne', 'yellow', 'haldi', 'ivory', 'pink', 'magenta', 'teal'],
  pink: ['gold', 'ivory', 'champagne', 'silver', 'teal', 'green', 'sage'],
  white: ['gold', 'rose gold', 'silver', 'pearl', 'wine', 'pink', 'teal', 'green'],
  gold: ['wine', 'maroon', 'teal', 'emerald', 'red', 'pink', 'ivory', 'black'],
  blue: ['silver', 'gold', 'white', 'ivory', 'champagne', 'pink'],
  black: ['gold', 'silver', 'champagne', 'ivory', 'white', 'red'],
};

export function inferClientSwatchesForItem(item) {
  const blob = `${item?.colour || ''} ${item?.title || ''}`.toLowerCase();
  const hexes = [];
  for (const [tok, hex] of CLIENT_HEX_MAP) {
    if (blob.includes(tok) && !hexes.includes(hex)) {
      hexes.push(hex);
      if (hexes.length >= 3) break;
    }
  }
  return hexes;
}

const STEP_SUBCATEGORY_FILTERS = {
  fabricMain: [
    { id: 'all', label: 'All Fabrics' },
    { id: 'crush-fandy', label: 'Crush & Fandy' },
    { id: 'net-sequin', label: 'Net & Sequin' },
    { id: 'banarasi-tissue', label: 'Banarasi & Tissue' },
    { id: 'plain-satin', label: 'Plain & Satin' },
  ],
  bottom: [
    { id: 'all', label: 'All Bottom Bases' },
    { id: 'dedicated-bottom', label: 'Embroidered Bottoms' },
    { id: 'plain-satin', label: 'Plain & Silk Bases' },
  ],
  dupatta: [
    { id: 'all', label: 'All Dupattas' },
    { id: 'crush', label: 'Crush Silk' },
    { id: 'fandy', label: 'Fandy Silk' },
    { id: 'tissue-net', label: 'Tissue & Sheer Net' },
  ],
  lining: [
    { id: 'all', label: 'All Linings' },
    { id: 'cotton', label: 'Breathable Cotton' },
    { id: 'deluxe', label: 'Premium & Deluxe' },
  ],
  lace: [
    { id: 'all', label: 'All Laces' },
    { id: 'narrow', label: 'Narrow (<=1")' },
    { id: 'wide', label: 'Wide Border (>1")' },
    { id: 'scallop-zari', label: 'Scallop / Mirror / Moti' },
  ],
  latkan: [
    { id: 'all', label: 'All Latkans' },
    { id: 'gota', label: 'Gota' },
    { id: 'kaudi', label: 'Kaudi' },
    { id: 'designer', label: 'Pearl / Mirror / Heavy' },
  ],
  stitching: [
    { id: 'all', label: 'All Services' },
  ],
};

export function getStepFilterSubcategories(stepId) {
  if (stepId === 'bottom') return STEP_SUBCATEGORY_FILTERS.bottom;
  if (stepId === 'dupatta') return STEP_SUBCATEGORY_FILTERS.dupatta;
  if (stepId === 'lining') return STEP_SUBCATEGORY_FILTERS.lining;
  if (stepId === 'lace') return STEP_SUBCATEGORY_FILTERS.lace;
  if (stepId === 'latkan') return STEP_SUBCATEGORY_FILTERS.latkan;
  if (stepId === 'stitching') return STEP_SUBCATEGORY_FILTERS.stitching;
  return STEP_SUBCATEGORY_FILTERS.fabricMain;
}

function parseLaceWidthInches(sizeStr) {
  const clean = String(sizeStr || '').toLowerCase();
  if (!clean) return null;
  if (clean.includes('2½') || clean.includes('2.5')) return 2.5;
  if (clean.includes('1½') || clean.includes('1.5')) return 1.5;
  if (clean.includes('¾') || clean.includes('three-fourth') || clean.includes('0.75')) return 0.75;
  if (clean.includes('½') || clean.includes('half') || clean.includes('0.5')) return 0.5;
  const numMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:inch|in|")/);
  return numMatch ? Number(numMatch[1]) : null;
}

function matchesSubFilter(item, stepId, subFilterId) {
  if (!subFilterId || subFilterId === 'all') return true;
  const blob = `${item.title || ''} ${item.category || ''} ${item.fabric || ''} ${item.work || ''} ${item.pattern || ''}`.toLowerCase();

  if (stepId === 'bottom') {
    if (subFilterId === 'dedicated-bottom') return item.role === 'bottom-fabric';
    if (subFilterId === 'plain-satin') return item.role !== 'bottom-fabric' && /\b(plain|satin|tissue|crush|fandy|cotton|rayon|solid)\b/.test(blob);
    return true;
  }
  if (stepId === 'dupatta') {
    if (subFilterId === 'crush') return blob.includes('crush');
    if (subFilterId === 'fandy') return blob.includes('fandy');
    if (subFilterId === 'tissue-net') return /\b(tissue|net|organza|georgette|jorget)\b/.test(blob);
    return true;
  }
  if (stepId === 'lining') {
    if (subFilterId === 'cotton') return blob.includes('cotton');
    if (subFilterId === 'deluxe') return /\b(deluxe|premium)\b/.test(blob);
    return true;
  }
  if (stepId === 'lace') {
    if (subFilterId === 'narrow') {
      const w = parseLaceWidthInches(item.size);
      return w !== null && w <= 1.05;
    }
    if (subFilterId === 'wide') {
      const w = parseLaceWidthInches(item.size);
      return w !== null && w > 1.05;
    }
    if (subFilterId === 'scallop-zari') {
      return /\b(scallop|mirror|moti|pearl|diamond|zari|kaudi|cutwork|arched)\b/.test(blob);
    }
    return true;
  }
  if (stepId === 'latkan') {
    if (subFilterId === 'gota') return blob.includes('gota');
    if (subFilterId === 'kaudi') return blob.includes('kaudi');
    if (subFilterId === 'designer') return /\b(pearl|moti|mirror|pipe|silver|heavy|bridal|kundan)\b/.test(blob) || !/\b(gota|kaudi)\b/.test(blob);
    return true;
  }
  // Fabric main tabs (top / main-flare / skirt / blouse / yoke)
  if (subFilterId === 'crush-fandy') return /\b(crush|fandy|crepe)\b/.test(blob);
  if (subFilterId === 'net-sequin') return /\b(net|sequin|georgette|jorget|organza)\b/.test(blob);
  if (subFilterId === 'banarasi-tissue') return /\b(banarasi|banarsi|tissue|brocade)\b/.test(blob);
  if (subFilterId === 'plain-satin') return /\b(plain|satin|cotton|rayon|solid)\b/.test(blob);
  return true;
}

export function rebuildTaskConfiguration(taskState, { silhouette, occasion, flairLevel, budgetTarget } = {}) {
  const nextSil = normalizeSilhouetteId(silhouette || taskState?.silhouette || 'salwar-suit');
  const occInfo = normalizeOccasionInfo(occasion || taskState?.occasion || 'festive');
  const nextFlair = flairLevel === 'heavy-flare' || flairLevel === 'standard'
    ? flairLevel
    : (taskState?.flairLevel || 'standard');

  const rawSteps = buildSilhouetteBlueprint(nextSil, nextFlair, occInfo.id);
  const prevLocked = taskState?.lockedParts || {};
  const nextLocked = {};

  for (const step of rawSteps) {
    if (prevLocked[step.id]) {
      const prev = prevLocked[step.id];
      const nextQty = prev.unit === 'service' || /cut\s*piece/i.test(String(prev.size || ''))
        ? prev.qty
        : step.recommendedMeters;
      nextLocked[step.id] = {
        ...prev,
        qty: nextQty,
        lineTotal: Math.round(prev.unitPrice * nextQty * 100) / 100,
      };
    }
  }

  const nextActiveId = getNextPendingStepId(rawSteps, nextLocked);
  const allDone = rawSteps.every((s) => Boolean(nextLocked[s.id]));
  const finalSteps = rawSteps.map((s) => {
    if (nextLocked[s.id]) return { ...s, status: 'locked' };
    if (s.id === nextActiveId) return { ...s, status: 'active' };
    return s;
  });

  return {
    ...taskState,
    silhouette: nextSil,
    silhouetteLabel: getSilhouetteMeta(nextSil).label,
    occasion: occInfo.id,
    occasionLabel: occInfo.label,
    timeOfDay: occInfo.timeOfDay,
    flairLevel: nextFlair,
    budgetTarget: budgetTarget !== undefined ? budgetTarget : taskState?.budgetTarget ?? null,
    stage: allDone ? 'review' : 'building',
    steps: finalSteps,
    activeStepId: allDone ? (finalSteps[0]?.id || 'top') : nextActiveId,
    lockedParts: nextLocked,
  };
}

export function getCatalogItemsForStep({
  searchCatalog = [],
  taskState,
  stepId,
  subFilter = 'all',
  colorFilter = 'all',
  searchText = '',
  offerOnly = false,
  sortBy = 'harmony',
} = {}) {
  const step = (taskState?.steps || []).find((s) => s.id === stepId) || taskState?.steps?.[0];
  if (!step || !Array.isArray(searchCatalog)) return [];

  // Service / Tailoring Plan step
  if (step.id === 'stitching' || step.unit === 'service') {
    const targetSlug = step.serviceSlug || taskState?.silhouette || '';
    const q = String(searchText || '').trim().toLowerCase();
    return searchCatalog
      .filter((item) => item.type === 'service')
      .filter((item) => !q || `${item.title} ${item.category}`.toLowerCase().includes(q))
      .map((item) => {
        const isExact = (item.id || '') === targetSlug || (item.url || '').includes(`/${targetSlug}/`);
        return {
          item,
          unitPrice: resolveItemUnitPriceNumber(item),
          harmonyBadge: isExact ? 'Recommended Service' : '',
          harmonyScore: isExact ? 100 : 10,
        };
      })
      .sort((a, b) => b.harmonyScore - a.harmonyScore);
  }

  const allowedRoles = new Set(step.roles || []);
  const colorFilterObj = STUDIO_COLOR_FILTERS.find((c) => c.id === colorFilter);
  const colorFilterTokens = colorFilterObj?.tokens || [];
  const qWords = String(searchText || '').trim().toLowerCase().split(/\s+/).filter(Boolean);

  // Gather anchor shade tokens from already-locked primary garment pieces
  const anchorOrder = ['top', 'main-flare', 'skirt', 'blouse', 'bottom'];
  const anchorColorWords = [];
  for (const aId of anchorOrder) {
    const lp = taskState?.lockedParts?.[aId];
    if (!lp) continue;
    const blob = `${lp.colour || ''} ${lp.title || ''}`.toLowerCase();
    for (const grp of STUDIO_COLOR_FILTERS) {
      if (grp.id === 'all') continue;
      if (grp.tokens.some((tok) => blob.includes(tok)) && !anchorColorWords.includes(grp.id)) {
        anchorColorWords.push(grp.id);
      }
    }
  }
  const primaryAnchorGroup = anchorColorWords[0] || '';
  const anchorGroupObj = STUDIO_COLOR_FILTERS.find((c) => c.id === primaryAnchorGroup);
  const contrastWords = primaryAnchorGroup ? (CLIENT_CONTRAST_MAP[primaryAnchorGroup] || []) : [];

  const results = [];
  for (const item of searchCatalog) {
    if (item.type !== 'product') continue;
    const role = String(item.role || 'fabric').toLowerCase();

    if (role === 'curated-set' || role === 'sewing-notion' || role === 'saree-accessory') continue;
    if (step.id === 'lining' && role !== 'lining') continue;
    if (step.id !== 'lining' && role === 'lining') continue;
    if (!allowedRoles.has(role)) continue;

    // Exclude heavy cut pieces from yardage tabs; on Dupatta tab only include dedicated dupattas or sheer/drapey fabrics
    const isCutPiece = /cut\s*piece/i.test(String(item.size || ''));
    if (isCutPiece && (step.id === 'bottom' || step.id === 'skirt' || step.id === 'dupatta') && qWords.length === 0) continue;

    const fullBlob = `${item.title || ''} ${item.colour || ''} ${item.fabric || ''} ${item.work || ''} ${item.pattern || ''} ${item.category || ''} ${item.code || ''} ${item.size || ''}`.toLowerCase();
    if (step.id === 'dupatta' && role !== 'dupatta' && !/\b(tissue|net|organza|georgette|jorget|crush|fandy|chiffon)\b/.test(fullBlob)) continue;

    if (!matchesSubFilter(item, step.id, subFilter)) continue;

    if (qWords.length > 0 && !qWords.every((w) => fullBlob.includes(w))) continue;

    if (colorFilterTokens.length > 0 && !colorFilterTokens.some((ct) => fullBlob.includes(ct))) continue;

    const hasDiscount = Boolean(item.discount_percent && item.offer_price);
    if (offerOnly && !hasDiscount) continue;

    let harmonyScore = 0;
    let harmonyBadge = '';

    if (step.id === 'bottom' && role === 'bottom-fabric') {
      harmonyScore += 28;
      harmonyBadge = 'Dedicated Bottom';
    } else if (role === step.roles[0]) {
      harmonyScore += 18;
    }

    if (primaryAnchorGroup && step.id !== 'lining') {
      const sharesAnchorTone = anchorGroupObj?.tokens?.some((t) => fullBlob.includes(t));
      const hitsContrast = contrastWords.some((c) => fullBlob.includes(c));
      if (sharesAnchorTone) {
        harmonyScore += 45;
        harmonyBadge = 'Shade Match';
      } else if (hitsContrast) {
        harmonyScore += 34;
        harmonyBadge = harmonyBadge || 'Contrast Match';
      }
    }

    if (step.id === 'lining') {
      const anchorIsSheer = ['top', 'main-flare', 'skirt', 'blouse'].some((id) => {
        const lp = taskState?.lockedParts?.[id];
        return lp && /\b(net|tissue|crush|organza|georgette|jorget)\b/i.test(`${lp.fabric || ''} ${lp.title || ''}`);
      });
      if (anchorIsSheer && /\b(deluxe|premium)\b/i.test(fullBlob)) {
        harmonyScore += 40;
        harmonyBadge = 'Best for Sheer/Crush';
      } else if (!anchorIsSheer && fullBlob.includes('cotton') && !fullBlob.includes('bakram')) {
        harmonyScore += 35;
        harmonyBadge = 'Breathable Pick';
      } else if (fullBlob.includes('bakram')) {
        harmonyScore -= 20;
      }
    }

    if (isCutPiece) harmonyBadge = harmonyBadge || 'Cut Piece';
    else if (hasDiscount) harmonyScore += 6;

    results.push({
      item,
      unitPrice: resolveItemUnitPriceNumber(item),
      harmonyScore,
      harmonyBadge,
    });
  }

  results.sort((a, b) => {
    if (sortBy === 'price-asc') return a.unitPrice - b.unitPrice;
    if (sortBy === 'price-desc') return b.unitPrice - a.unitPrice;
    if (sortBy === 'discount') return (b.item.discount_percent || 0) - (a.item.discount_percent || 0) || b.harmonyScore - a.harmonyScore;
    return b.harmonyScore - a.harmonyScore || (b.item.discount_percent || 0) - (a.item.discount_percent || 0);
  });

  return results;
}
