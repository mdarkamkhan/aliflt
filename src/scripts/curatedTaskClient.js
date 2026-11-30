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
    swatches: Array.isArray(swatches) ? swatches.slice(0, 3) : [],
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
