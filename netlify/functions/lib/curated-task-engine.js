// netlify/functions/lib/curated-task-engine.js
// Server-side Designer Task Engine for Curated Set Builder
// Handles CIELAB color harmony, drape & opacity physics, step-role routing with safe fallbacks,
// meterage & budget reality checks, and structured non-amnesia prompt context for ask-ai.js.

const {
    NAMED_HEX_MAP,
    hexToRgb,
    rgbToLab,
    deltaE
} = require('./visual-matcher');

const COLOR_HEX_WORDS = Object.keys(NAMED_HEX_MAP);

const CONTRAST_PAIRINGS = [
    ['wine', ['champagne', 'gold', 'ivory', 'cream', 'beige', 'peach', 'pink']],
    ['maroon', ['gold', 'champagne', 'yellow', 'haldi', 'ivory', 'cream', 'beige']],
    ['red', ['gold', 'champagne', 'ivory', 'cream', 'yellow', 'green']],
    ['teal', ['gold', 'champagne', 'ivory', 'cream', 'peach', 'pink', 'silver']],
    ['green', ['gold', 'champagne', 'yellow', 'haldi', 'ivory', 'pink', 'magenta']],
    ['emerald', ['gold', 'champagne', 'ivory', 'peach', 'pink']],
    ['yellow', ['red', 'scarlet', 'pink', 'rani', 'magenta', 'green', 'gold', 'ivory']],
    ['haldi', ['red', 'pink', 'rani', 'magenta', 'green', 'white', 'ivory', 'gold']],
    ['pink', ['gold', 'ivory', 'champagne', 'silver', 'teal', 'green', 'sage']],
    ['rani', ['gold', 'yellow', 'champagne', 'ivory', 'teal', 'sage']],
    ['purple', ['gold', 'silver', 'champagne', 'ivory', 'lavender', 'pink']],
    ['black', ['gold', 'silver', 'champagne', 'ivory', 'white', 'beige', 'red']],
    ['white', ['gold', 'rose gold', 'silver', 'pearl', 'wine', 'pink', 'teal', 'green']],
    ['ivory', ['gold', 'rose gold', 'wine', 'maroon', 'pink', 'teal', 'emerald', 'champagne']],
    ['gold', ['wine', 'maroon', 'teal', 'emerald', 'red', 'pink', 'ivory', 'black']],
    ['champagne', ['wine', 'teal', 'emerald', 'maroon', 'pink', 'rose gold', 'ivory']],
    ['blue', ['silver', 'gold', 'white', 'ivory', 'champagne', 'pink']],
];

function inferNamedLabFromText(text) {
    const q = String(text || '').toLowerCase();
    for (const key of COLOR_HEX_WORDS) {
        if (q.includes(key)) {
            const rgb = hexToRgb(NAMED_HEX_MAP[key]);
            if (rgb) return { hex: NAMED_HEX_MAP[key], lab: rgbToLab(rgb[0], rgb[1], rgb[2]), name: key };
        }
    }
    return null;
}

function getChroma(lab) {
    if (!Array.isArray(lab) || lab.length < 3) return 0;
    return Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
}

function getProductVisualProfile(product, visualBySlug) {
    const vRec = visualBySlug?.[product.slug];
    const colorBlob = `${product.colour || ''} ${product.title || ''} ${(vRec?.dna?.color_tags || []).join(' ')}`.toLowerCase();
    const fabricBlob = `${product.fabric || ''} ${product.work || ''} ${product.title || ''} ${(vRec?.dna?.finish || []).join(' ')}`.toLowerCase();
    const isLightNeutralExpected = /\b(white|ivory|pearl|cream|off\s*white|silver|grey|gray|beige)\b/.test(colorBlob);

    const rawSwatches = Array.isArray(vRec?.palette?.swatches) ? vRec.palette.swatches : [];
    const usableSwatches = rawSwatches.filter((sw) => {
        if (!sw || !Array.isArray(sw.lab)) return false;
        const chroma = getChroma(sw.lab);
        const lum = sw.lab[0];
        if (!isLightNeutralExpected && chroma < 9 && lum > 74) return false;
        return true;
    });

    const rankedSwatches = (usableSwatches.length > 0 ? usableSwatches : rawSwatches)
        .slice()
        .sort((a, b) => {
            const scoreA = (a.weight || 0.1) * (1 + Math.min(getChroma(a.lab), 60) / 45);
            const scoreB = (b.weight || 0.1) * (1 + Math.min(getChroma(b.lab), 60) / 45);
            return scoreB - scoreA;
        });

    let primaryLab = rankedSwatches[0]?.lab || null;
    const hexSwatches = rankedSwatches.map((s) => s.hex).filter(Boolean).slice(0, 3);

    if (!primaryLab) {
        const named = inferNamedLabFromText(colorBlob);
        if (named) {
            primaryLab = named.lab;
            if (hexSwatches.length === 0) hexSwatches.push(named.hex);
        }
    } else if (hexSwatches.length === 0) {
        const named = inferNamedLabFromText(colorBlob);
        if (named) hexSwatches.push(named.hex);
    }

    const textureScore = Number(vRec?.palette?.textureScore || 0);
    const isSheerOrTextured = /\b(net|tissue|crush|organza|georgette|jorget|chiffon)\b/.test(fabricBlob);
    const isHeavyWork =
        textureScore >= 24 ||
        /\b(heavy|sequin|zari|banarasi|brocade|jaal|mirror|bridal|dense|scallop)\b/.test(fabricBlob);
    const isBreathableBase = /\b(cotton|rayon|linen|fandy|georgette|jorget|crepe)\b/.test(fabricBlob);
    const isPlainClean =
        /\b(plain|solid|satin)\b/.test(fabricBlob) &&
        !/\b(heavy|sequin|jaal|paisley|mirror)\b/.test(fabricBlob);

    const isMetallicGold = /\b(gold|champagne|antique|bronze|copper|brass|zari|gota)\b/.test(colorBlob);
    const isCoolSilver = /\b(silver|pearl|white|ivory|platinum|grey|gray|diamond)\b/.test(colorBlob);

    return {
        primaryLab,
        hexSwatches,
        textureScore,
        isSheerOrTextured,
        isHeavyWork,
        isBreathableBase,
        isPlainClean,
        isMetallicGold,
        isCoolSilver,
        colorBlob,
        fabricBlob
    };
}

function isNamedContrastMatch(anchorBlob, candBlob) {
    for (const [baseKey, complements] of CONTRAST_PAIRINGS) {
        if (anchorBlob.includes(baseKey) && complements.some((c) => candBlob.includes(c))) {
            return true;
        }
    }
    return false;
}

function evaluateHarmony(anchorProfile, candProfile, stepId, occasionId) {
    if (!anchorProfile || !candProfile) {
        return { bonus: 6, lane: 'balanced', note: 'Versatile boutique pairing' };
    }

    const isTrimStep = stepId === 'lace' || stepId === 'latkan';
    const isWarmAnchor = /\b(wine|maroon|red|scarlet|crimson|mustard|haldi|yellow|gold|champagne|rust|orange|magenta|rani|emerald|green|teal|peach)\b/.test(anchorProfile.colorBlob);
    const isCoolAnchor = /\b(silver|white|pearl|grey|gray|blue|navy|lavender|aqua|mint|ice)\b/.test(anchorProfile.colorBlob);

    let dE = 50;
    if (anchorProfile.primaryLab && candProfile.primaryLab) {
        dE = deltaE(anchorProfile.primaryLab, candProfile.primaryLab);
    }

    if (dE <= 19) {
        return {
            bonus: 26,
            lane: 'tone-on-tone',
            note: 'Tone-on-Tone shade match for seamless elongated drape'
        };
    }

    if (isTrimStep) {
        if (isWarmAnchor && candProfile.isMetallicGold) {
            return {
                bonus: 25,
                lane: 'metallic-accent',
                note: 'Warm Gold / Champagne finish elevates rich festive anchor hue'
            };
        }
        if (isCoolAnchor && candProfile.isCoolSilver) {
            return {
                bonus: 24,
                lane: 'metallic-accent',
                note: 'Pearl / Silver finish keeps cool-toned look crisp'
            };
        }
        if (occasionId === 'haldi' && /\b(kaudi|gota|mirror|yellow|pink|rainbow|multicolor)\b/.test(candProfile.colorBlob + ' ' + candProfile.fabricBlob)) {
            return {
                bonus: 23,
                lane: 'occasion-accent',
                note: 'Playful daytime Haldi/Mehendi handcrafted trim'
            };
        }
    }

    if (isNamedContrastMatch(anchorProfile.colorBlob, candProfile.colorBlob)) {
        return {
            bonus: 22,
            lane: 'contrast',
            note: 'Intentional boutique contrast for layered visual depth'
        };
    }

    if (dE <= 30) {
        return {
            bonus: 16,
            lane: 'harmonious',
            note: 'Soft tonal harmony with your locked base shade'
        };
    }

    return {
        bonus: 5,
        lane: 'alternative',
        note: 'Contrast option — check moodboard swatches together'
    };
}

function getAnchorPartsFromTask(taskState, productsBySlug, visualBySlug) {
    const locked = taskState?.lockedParts || {};
    const anchorOrder = ['top', 'main-flare', 'skirt', 'blouse', 'bottom', 'dupatta'];
    const anchors = [];

    for (const id of anchorOrder) {
        const part = locked[id];
        if (!part || !part.slug) continue;
        const prod = productsBySlug.get(String(part.slug).toLowerCase());
        if (prod) {
            anchors.push({
                stepId: id,
                part,
                product: prod,
                profile: getProductVisualProfile(prod, visualBySlug)
            });
        } else {
            const synthetic = {
                slug: part.slug,
                title: part.title || '',
                colour: part.colour || '',
                fabric: part.fabric || '',
                work: ''
            };
            anchors.push({
                stepId: id,
                part,
                product: synthetic,
                profile: getProductVisualProfile(synthetic, visualBySlug)
            });
        }
    }
    return anchors;
}

function scoreStepCandidates({
    products,
    services,
    visualIndex,
    taskState,
    querySignals,
    todayIST,
    getEffectivePricing,
    inferRole
}) {
    const visualBySlug = visualIndex?.bySlug || {};
    const activeStep = (taskState?.steps || []).find((s) => s.id === taskState.activeStepId) || taskState?.steps?.[0];
    if (!activeStep) {
        return { activeStep: null, candidates: [], isBottomHybridFallback: false, swatchMap: {} };
    }

    // Tailoring Plan step: match target service directly
    if (activeStep.id === 'stitching' || activeStep.unit === 'service') {
        const targetSlug = activeStep.serviceSlug || taskState.silhouette || 'salwar-suit';
        const matchedServices = (services || [])
            .filter((s) => s.slug === targetSlug || s.slug.includes(targetSlug) || /salwar|blouse|lehenga|gown|anarkali|sharara|gharara|coord/.test(s.slug))
            .sort((a, b) => (a.slug === targetSlug ? -1 : b.slug === targetSlug ? 1 : 0))
            .slice(0, 4);

        return {
            activeStep,
            candidates: matchedServices.map((s) => ({
                kind: 'service',
                service: s,
                unitPrice: Number(s.starting_price || 250),
                estimatedLineCost: Number(s.starting_price || 250),
                harmonyLane: 'tailoring',
                harmonyNote: `Custom fitted ${s.title} stitching with 7-day free fitting adjustment`,
                score: s.slug === targetSlug ? 100 : 70
            })),
            isBottomHybridFallback: false,
            swatchMap: {}
        };
    }

    const productsBySlug = new Map();
    for (const p of products) {
        productsBySlug.set(String(p.slug || '').toLowerCase(), p);
    }

    const anchors = getAnchorPartsFromTask(taskState, productsBySlug, visualBySlug);
    const primaryAnchor = anchors[0] || null;
    const anchorNeedsLining = anchors.some((a) => a.profile.isSheerOrTextured);
    const anchorIsHeavy = anchors.some((a) => a.profile.isHeavyWork);
    const anchorIsCottonBreathable = anchors.some((a) => /\b(cotton|rayon|linen)\b/.test(a.profile.fabricBlob));

    const alreadyLockedSlugs = new Set(
        Object.values(taskState?.lockedParts || {})
            .map((lp) => String(lp?.slug || '').toLowerCase())
            .filter(Boolean)
    );

    const allowedRoles = new Set(activeStep.roles || []);
    const primaryRole = activeStep.roles?.[0] || 'fabric';
    const qty = activeStep.recommendedMeters || 1;
    const occasionId = taskState.occasion || 'festive';
    const timeOfDay = taskState.timeOfDay || 'unknown';
    const isHeavyFlair = taskState.flairLevel === 'heavy-flare';

    const desiredColours = querySignals?.desiredColourTerms || new Set();
    const rejectedTokens = querySignals?.rejectedTokens || new Set();
    const shortlistedSet = querySignals?.shortlistedSlugs || new Set();
    const wantsFresh = Boolean(querySignals?.wantsFreshAlternative);

    const scored = [];
    let exactBottomMatchCount = 0;

    for (const p of products) {
        const slugL = String(p.slug || '').toLowerCase();
        const role = inferRole(p);

        // Exclude curated sets unless step explicitly allows, and never suggest notions/saree accessories wrongly
        if (role === 'curated-set' || role === 'saree-accessory' || role === 'sewing-notion') continue;
        if (alreadyLockedSlugs.has(slugL)) continue;

        // Lining step strictly uses lining SKUs (Cotton, Premium, Deluxe, Bakram)
        if (activeStep.id === 'lining' && role !== 'lining') continue;
        if (activeStep.id !== 'lining' && role === 'lining') continue;

        if (!allowedRoles.has(role)) continue;

        const searchBlob = `${p.title} ${p.colour} ${p.fabric} ${p.work} ${p.pattern} ${p.ideal_for}`.toLowerCase();
        let isRejected = false;
        for (const rTok of rejectedTokens) {
            if (searchBlob.includes(rTok)) {
                isRejected = true;
                break;
            }
        }
        if (isRejected) continue;
        if (wantsFresh && shortlistedSet.has(slugL)) continue;

        const eff = getEffectivePricing(p, todayIST);
        const unitPrice = Number(eff.activePrice || 0);
        const lineCost = Math.round(unitPrice * qty * 100) / 100;
        const candProfile = getProductVisualProfile(p, visualBySlug);

        let score = 0;
        if (role === primaryRole) score += 38;
        else score += 20;

        // Guardrail: avoid recommending cut-piece 80cm blouse pieces when step needs multi-meter yardage (e.g. 4m gown/lehenga skirt)
        const isCutPiece = /cut\s*piece/i.test(String(p.size || ''));
        if (isCutPiece && qty >= 1.75) {
            score -= 35;
        }

        // Bottom compatibility notes when drawing from plain/top fabrics alongside dedicated bottom-fabric
        if (activeStep.id === 'bottom' && role === 'bottom-fabric') {
            exactBottomMatchCount++;
            score += 8;
        } else if (activeStep.id === 'bottom' && !candProfile.isPlainClean && candProfile.isHeavyWork) {
            // Heavy blouse/sequin fabric doesn't easily serve as subtle bottom unless heavy bridal
            score -= isHeavyFlair ? 4 : 14;
        }

        // 1. CIELAB Color Harmony (if an anchor piece is already locked)
        let harmony = { bonus: 10, lane: 'anchor-choice', note: 'Strong base candidate for your selected occasion' };
        if (primaryAnchor && activeStep.id !== 'lining') {
            harmony = evaluateHarmony(primaryAnchor.profile, candProfile, activeStep.id, occasionId);
            score += harmony.bonus;
        }

        // 2. Designer Drape, Opacity & Bulk Balance Physics
        if (activeStep.id === 'lining') {
            if (slugL.includes('bakram')) {
                score -= 20;
            } else if (anchorNeedsLining) {
                if (slugL.includes('deluxe') || slugL.includes('premium')) {
                    score += 28;
                    harmony = { bonus: 28, lane: 'physics-match', note: 'Dense wider weave gives smooth opaque fall under sheer/textured fabric' };
                } else {
                    score += 14;
                    harmony = { bonus: 14, lane: 'physics-match', note: 'Lightweight cotton astar for breathable structure' };
                }
            } else if (anchorIsCottonBreathable || occasionId === 'haldi' || occasionId === 'casual') {
                if (slugL.includes('cotton')) {
                    score += 28;
                    harmony = { bonus: 28, lane: 'physics-match', note: '100% breathable Cotton astar — ideal for daytime & warm weather' };
                }
            } else if (slugL.includes('premium')) {
                score += 22;
            }
        } else if (primaryAnchor) {
            // Heavy Top/Skirt balances best with calmer/plain bottom or light scalloped dupatta
            if (anchorIsHeavy && (activeStep.id === 'bottom' || activeStep.id === 'dupatta')) {
                if (candProfile.isPlainClean || (activeStep.id === 'dupatta' && !candProfile.isHeavyWork)) {
                    score += 14;
                    harmony.note = 'Calmer texture balances heavy work on anchor piece';
                } else if (!isHeavyFlair && candProfile.isHeavyWork && dE_isSameHeavy(candProfile, primaryAnchor.profile)) {
                    score -= 8;
                }
            } else if (!anchorIsHeavy && isHeavyFlair && candProfile.isHeavyWork) {
                // Plain top -> richly worked dupatta or skirt adds festive grandeur
                score += 14;
                harmony.note = 'Adds festive detail to balance clean base fabric';
            }
        }

        // 3. Occasion & Time-of-Day Styling
        if (occasionId === 'haldi' || timeOfDay === 'day') {
            if (candProfile.isBreathableBase) score += 10;
            if (/\b(yellow|haldi|mustard|ivory|cream|white|peach|mint|sage|pink)\b/.test(candProfile.colorBlob)) score += 14;
            if (/\b(black)\b/.test(candProfile.colorBlob) && desiredColours.size === 0) score -= 12;
        } else if (occasionId === 'sangeet' || occasionId === 'bridal' || timeOfDay === 'night') {
            if (candProfile.isHeavyWork || /\b(crush|tissue|banarasi|silk|sequin|zari)\b/.test(candProfile.fabricBlob)) score += 12;
            if (/\b(wine|maroon|teal|emerald|gold|champagne|red|crimson|rani|magenta)\b/.test(candProfile.colorBlob)) score += 10;
        } else if (occasionId === 'casual') {
            if (candProfile.isBreathableBase || candProfile.isPlainClean) score += 12;
            if (unitPrice > 320 && activeStep.unit === 'm') score -= 8;
        }

        // 4. Current-turn customer text colour/preference signal boost
        if (desiredColours.size > 0) {
            let colorHit = false;
            for (const cTok of desiredColours) {
                if (candProfile.colorBlob.includes(cTok)) {
                    colorHit = true;
                    break;
                }
            }
            score += colorHit ? 28 : -10;
        }

        if (querySignals?.tokens?.length) {
            for (const tok of querySignals.tokens) {
                if (tok.length >= 3 && searchBlob.includes(tok)) {
                    score += 5;
                }
            }
        }

        if (querySignals?.maxBudget && lineCost > 0 && activeStep.unit !== 'service') {
            if (unitPrice <= querySignals.maxBudget) score += 6;
        }

        scored.push({
            kind: 'product',
            product: p,
            eff,
            unitPrice,
            estimatedLineCost: lineCost,
            role,
            harmonyLane: harmony.lane,
            harmonyNote: harmony.note,
            hexSwatches: candProfile.hexSwatches,
            score
        });
    }

    scored.sort((a, b) => b.score - a.score);

    // Diversify top picks across titles & shades (up to 12)
    const diverse = [];
    const seenTitleCol = new Set();
    for (const item of scored) {
        const tcKey = `${String(item.product.title || '').toLowerCase()}|${String(item.product.colour || item.product.slug).toLowerCase()}`;
        if (seenTitleCol.has(tcKey) && diverse.length < 8) continue;
        seenTitleCol.add(tcKey);
        diverse.push(item);
        if (diverse.length >= 12) break;
    }

    const swatchMap = {};
    for (const item of diverse) {
        if (item.kind === 'product' && item.hexSwatches?.length > 0) {
            swatchMap[item.product.slug] = item.hexSwatches;
        }
    }

    const topBottomHasPlainFallback =
        activeStep.id === 'bottom' &&
        diverse.some((d) => d.role !== 'bottom-fabric');

    return {
        activeStep,
        candidates: diverse,
        isBottomHybridFallback: topBottomHasPlainFallback && exactBottomMatchCount < 4,
        swatchMap
    };
}

function dE_isSameHeavy(p1, p2) {
    if (!p1?.primaryLab || !p2?.primaryLab) return false;
    return deltaE(p1.primaryLab, p2.primaryLab) > 35;
}

function buildReadySetComparisonTip({
    products,
    taskState,
    projectedFabricTotal,
    todayIST,
    getEffectivePricing,
    inferRole
}) {
    if (!taskState) return null;
    const suitableSilhouettes = new Set(['salwar-suit', 'sharara', 'anarkali']);
    if (!suitableSilhouettes.has(taskState.silhouette)) return null;
    if (projectedFabricTotal < 2100) return null;

    const anchorColours = Object.values(taskState.lockedParts || {})
        .map((lp) => String(lp?.colour || '').toLowerCase())
        .filter(Boolean)
        .join(' ');

    let bestSet = null;
    for (const p of products) {
        if (inferRole(p) !== 'curated-set') continue;
        const eff = getEffectivePricing(p, todayIST);
        if (!eff.activeOfferPrice || eff.activePrice > 1550) continue;

        const cLower = `${p.colour || ''} ${p.title || ''}`.toLowerCase();
        const sharesTone = anchorColours
            ? anchorColours.split(/[\s/,]+/).some((tok) => tok.length >= 3 && cLower.includes(tok))
            : false;

        if (!bestSet || (sharesTone && !bestSet.sharesTone)) {
            bestSet = { product: p, eff, sharesTone };
            if (sharesTone) break;
        }
    }

    if (!bestSet) return null;
    return `Designer Savings Alert: Custom build is heading around ₹${Math.round(projectedFabricTotal)}+. If customer wants a lighter budget option, mention ONCE that ready 4-piece [${bestSet.product.title}](${bestSet.product.url}) (includes top, bottom, dupatta & lining) is on offer at ₹${bestSet.eff.activePrice} (MRP ₹${bestSet.eff.mrp}) — otherwise continue building custom smoothly.`;
}

function buildCuratedTaskContext({
    products,
    services,
    visualIndex,
    taskState,
    querySignals,
    todayIST,
    getEffectivePricing,
    inferRole
}) {
    const stepSearch = scoreStepCandidates({
        products,
        services,
        visualIndex,
        taskState,
        querySignals,
        todayIST,
        getEffectivePricing,
        inferRole
    });

    const lines = [];
    lines.push('\n=== CURATED SET DESIGNER TASK WORKSPACE (STRICT MEMORY — NEVER FORGET) ===');
    lines.push(
        `Project: ${taskState.silhouetteLabel || taskState.silhouette} | Occasion: ${taskState.occasionLabel || taskState.occasion} (${taskState.timeOfDay || 'unknown'}) | Flair: ${taskState.flairLevel === 'heavy-flare' ? 'Grand Royal Ghera' : 'Balanced Boutique Fit'}${taskState.budgetTarget ? ` | Target Budget: ₹${taskState.budgetTarget}` : ''}`
    );

    const lockedSummary = [];
    let runningMaterialCost = 0;
    for (const step of taskState.steps || []) {
        const part = taskState.lockedParts?.[step.id];
        if (part) {
            const qtyLabel = part.unit === 'service' ? 'service' : `${part.qty}${part.unit}`;
            lockedSummary.push(`[DONE] ${step.label}: ${part.title} [card_id: ${part.slug}] (${qtyLabel} @ ₹${part.unitPrice} = ₹${part.lineTotal})`);
            if (part.unit !== 'service') runningMaterialCost += Number(part.lineTotal || 0);
        } else if (step.status === 'skipped') {
            lockedSummary.push(`[SKIPPED] ${step.label}`);
        } else if (step.id === stepSearch.activeStep?.id) {
            lockedSummary.push(`[ACTIVE NOW] ${step.label} (Recommended: ${step.recommendedMeters}${step.unit} — ${step.placementNote})`);
        } else {
            lockedSummary.push(`[PENDING] ${step.label}`);
        }
    }

    lines.push('Map Progress:\n' + lockedSummary.map((l) => `  - ${l}`).join('\n'));
    lines.push(`Running Materials Subtotal So Far: ₹${Math.round(runningMaterialCost)}`);

    // Designer Advisories
    const advisories = [];
    const active = stepSearch.activeStep;
    const lockedCount = Object.keys(taskState.lockedParts || {}).length;

    if (active) {
        advisories.push(
            `Current Focus Step -> "${active.label}" | Default Cut: ${active.recommendedMeters}${active.unit} (${active.placementNote}).`
        );
    }

    const productsBySlug = new Map(products.map((p) => [String(p.slug || '').toLowerCase(), p]));
    const anchors = getAnchorPartsFromTask(taskState, productsBySlug, visualIndex?.bySlug || {});

    if (anchors.some((a) => a.profile.isSheerOrTextured) && !taskState.lockedParts?.lining) {
        advisories.push('Opacity/Drape Guardrail: Locked base fabric is sheer/textured (Net/Tissue/Crush) — definitely remind/guide customer to include Astar Lining on the Lining step for crisp drape and skin comfort.');
    }

    if (anchors.some((a) => a.profile.isHeavyWork) && (active?.id === 'bottom' || active?.id === 'dupatta')) {
        advisories.push('Texture Balance Rule: Anchor piece already carries rich work/shimmer — recommend calmer or sheer-edged pairings so final outfit stays refined rather than bulky.');
    }

    if (stepSearch.isBottomHybridFallback) {
        advisories.push('Hybrid Bottom Note: Exact-shade dedicated bottom fabric may be limited online — plain/compatible fabrics are included below as smooth Pant/Salwar bases, plus customer can Skip or request Shop WhatsApp custom dyeing.');
    }

    if (lockedCount === (taskState.steps || []).length || taskState.stage === 'review') {
        advisories.push('All Map Steps Resolved! Present a crisp final designer review celebrating how the fabrics/trims work together, confirm estimated stitching + 7-day free fitting guarantee, and tell customer to tap "Add All to Bag" or "Send Master-Ji Design Sheet" in their Task Board.');
    }

    const projectedEstimate = runningMaterialCost + (stepSearch.candidates[0]?.estimatedLineCost || 0);
    const readyTip = buildReadySetComparisonTip({
        products,
        taskState,
        projectedFabricTotal: projectedEstimate,
        todayIST,
        getEffectivePricing,
        inferRole
    });
    if (readyTip) advisories.push(readyTip);

    if (advisories.length > 0) {
        lines.push('Designer Engine Advisories:\n' + advisories.map((a) => `  * ${a}`).join('\n'));
    }

    // Inject harmony-scored step candidates explicitly
    if (stepSearch.candidates.length > 0) {
        lines.push(`\n--- BEST MATCHED OPTIONS FOR ACTIVE STEP (${active?.label}) ---`);
        for (const cand of stepSearch.candidates.slice(0, 12)) {
            if (cand.kind === 'service') {
                lines.push(`- ${cand.service.title} | Tailoring Service | Starts ₹${cand.unitPrice} | Harmony: ${cand.harmonyNote} | url: ${cand.service.url} | card_id: ${cand.service.slug}`);
            } else {
                const p = cand.product;
                const unitLbl = active?.unit === 'm' && !/cut\s*piece/i.test(String(p.size || '')) ? '/meter' : '';
                const attrs = [p.colour, p.fabric, p.work, p.size].filter(Boolean).join(', ');
                lines.push(`- ${p.title} | ${p.category} | ₹${cand.unitPrice}${unitLbl} (Est. ${active?.recommendedMeters}${active?.unit} = ₹${cand.estimatedLineCost})${attrs ? ` | ${attrs}` : ''} | Designer Note: ${cand.harmonyNote} | url: ${p.url} | card_id: ${p.slug}`);
            }
        }
    }

    lines.push('TASK MODE RESPONSE RULES: Speak like alif.\'s senior boutique designer. Explain WHY these 2-4 options fit the customer\'s occasion + previously locked fabrics in 1-2 crisp lines, show exact cards via [SHOW_ITEMS: id1, id2, ...], state suggested cut meterage & line cost, and invite them to click "Select for [Step]" on their favorite card (or Skip if arranging themselves).');

    return {
        taskContextText: lines.join('\n'),
        activeStep: stepSearch.activeStep,
        rankedCandidates: stepSearch.candidates,
        swatchMap: stepSearch.swatchMap
    };
}

module.exports = {
    scoreStepCandidates,
    buildCuratedTaskContext,
    getProductVisualProfile
};
