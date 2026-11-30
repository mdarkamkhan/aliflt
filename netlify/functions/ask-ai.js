/*
 * netlify/functions/ask-ai.js
 * Auto-synced Couture Concierge Backend for alif.
 * Features:
 *   - Zero-manual-update catalog/services/offers bundled via generated/ai-context.json
 *   - Live Asia/Kolkata offer_end_date expiry validation
 *   - Smart budget, colour, fabric, code, and synonym catalog retrieval
 *   - Page, verified GPS location, and shopping bag context awareness
 *   - Multimodal image analysis (Gemini Vision)
 *   - Deterministic [SHOW_ITEMS: ...] and [BOOK_WHATSAPP: ...] tags
 */

let bundledAiContext = null;
try {
    bundledAiContext = require('./generated/ai-context.json');
} catch {
    bundledAiContext = {
        generatedAt: '',
        counts: { products: 0, services: 0, offers: 0, designs: 0 },
        products: [],
        services: [],
        offers: [],
        designSummary: { total: 0, categories: {}, url: '/designs/' },
        knowledge: ''
    };
}

let bundledVisualIndex = null;
try {
    bundledVisualIndex = require('./generated/visual-index.json');
} catch {
    bundledVisualIndex = { version: 1, bySlug: {} };
}

const {
    rankCatalogVisually,
    encodeVectorToInt8Base64,
} = require('./lib/visual-matcher');

const {
    buildCuratedTaskContext,
} = require('./lib/curated-task-engine');

const STOP_WORDS = new Set([
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'for', 'from',
    'have', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please',
    'pls', 'show', 'tell', 'that', 'the', 'this', 'to', 'what', 'with', 'you', 'your',
    'aur', 'batao', 'bataiye', 'chahiye', 'dekhna', 'dikhao', 'dikhaiye', 'ek', 'hai',
    'hain', 'ham', 'hum', 'iska', 'iske', 'isko', 'ka', 'ke', 'ki', 'ko', 'koi',
    'kuch', 'kya', 'liye', 'main', 'mein', 'mujhe', 'nahi', 'par', 'pe', 'se', 'wala', 'wali'
]);

const SYNONYM_MAP = {
    shaadi: ['bridal', 'wedding', 'lehenga', 'zari', 'heavy', 'sequin', 'set'],
    wedding: ['bridal', 'lehenga', 'zari', 'heavy', 'sequin', 'curated'],
    bridal: ['wedding', 'lehenga', 'zari', 'sequin', 'blouse'],
    dulhan: ['bridal', 'lehenga', 'zari', 'heavy', 'red', 'crimson', 'maroon'],
    haldi: ['yellow', 'gold', 'mustard', 'marigold', 'gota'],
    mehendi: ['green', 'teal', 'emerald', 'olive', 'bottle'],
    peela: ['yellow', 'butter', 'sunshine', 'gold'],
    hara: ['green', 'teal', 'emerald', 'mehendi'],
    laal: ['red', 'crimson', 'maroon', 'wine'],
    kala: ['black'],
    safed: ['white', 'off-white', 'ivory', 'pearl'],
    neela: ['blue', 'navy', 'teal', 'royal'],
    gulabi: ['pink', 'rose', 'rani', 'peach'],
    sasta: ['discount', 'offer', 'narrow'],
    offer: ['discount', 'curated', 'set'],
    discount: ['offer', 'curated', 'set'],
    sale: ['discount', 'offer'],
    deal: ['discount', 'offer', 'curated'],
    kapda: ['fabric', 'banarasi', 'tissue', 'net', 'crush', 'fandy', 'georgette', 'jorget', 'crepe', 'satin', 'rayon', 'silk', 'lining'],
    fabric: ['fabric', 'banarasi', 'tissue', 'net', 'crush', 'fandy', 'georgette', 'jorget', 'satin', 'rayon', 'velvet'],
    partywear: ['sequin', 'zari', 'mirror', 'banarasi', 'tissue', 'crush', 'fandy', 'net', 'heavy', 'curated', 'ree'],
    party: ['sequin', 'zari', 'mirror', 'banarasi', 'tissue', 'crush', 'fandy', 'net', 'heavy', 'curated'],
    festive: ['sequin', 'zari', 'mirror', 'banarasi', 'tissue', 'crush', 'fandy', 'festive'],
    georgette: ['georgette', 'jorget', 'crepe'],
    aster: ['lining', 'cotton', 'crepe'],
    blouse: ['blouse', 'piece', 'lace', 'latkan', 'padded', 'princess', 'bridal'],
    saree: ['saree', 'lace', 'blouse', 'fall', 'pico'],
    dupatta: ['dupatta', 'lace', 'latkan', 'cutwork', 'scallop'],
    suit: ['suit', 'curated', 'salwar', 'anarkali', 'sharara', 'gharara', 'kurti', 'coord', 'tunic'],
    kurti: ['kurti', 'tunic', 'coord', 'co-ord', 'dress'],
    lace: ['lace', 'border', 'arched', 'scallop', 'velvet', 'moti', 'pipe', 'kaudi', 'diamond', 'resham', 'pompom', 'saree', 'daman', 'blouse'],
    latkan: ['latkan', 'tassel', 'gota', 'kaudi', 'pipe', 'silver', 'net', 'dori'],
    lehenga: ['lehenga', 'ghagra', 'latkan', 'heavy', 'bridal', 'zari', 'banarasi', 'net', 'tissue', 'crush'],
    silai: ['stitching', 'tailoring', 'blouse', 'suit', 'kurti', 'lehenga']
};

function getTodayIST() {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
    } catch {
        return new Date().toISOString().slice(0, 10);
    }
}

function getEffectivePricing(product, todayIST) {
    const mrp = typeof product.price === 'number' ? product.price : null;
    const rawOffer = typeof product.offer_price === 'number' ? product.offer_price : null;
    const endDate = product.offer_end_date ? String(product.offer_end_date).slice(0, 10) : null;
    const notExpired = !endDate || endDate >= todayIST;
    const hasActiveOffer = rawOffer !== null && notExpired && (mrp === null || rawOffer < mrp);

    const activePrice = hasActiveOffer ? rawOffer : mrp;
    const activeDiscountPct =
        hasActiveOffer && mrp && mrp > 0
            ? Math.round(((mrp - rawOffer) * 100) / mrp)
            : null;

    return {
        mrp,
        activePrice,
        activeOfferPrice: hasActiveOffer ? rawOffer : null,
        activeDiscountPct,
        endDate: hasActiveOffer ? endDate : null
    };
}

const NON_REJECT_NOUNS = new Set([
    'banarasi', 'banarsi', 'silk', 'kapda', 'fabric', 'cloth', 'blouse', 'suit',
    'saree', 'lace', 'latkan', 'lehenga', 'kurti', 'dupatta', 'wala', 'wali',
    'pasand', 'chahiye', 'nahi', 'nhi', 'aaya', 'aayi', 'mera', 'meri', 'mere', 'ye', 'wo'
]);

function extractRejectedTokens(history, queryText) {
    const rejected = new Set();
    const userTexts = [
        ...(Array.isArray(history)
            ? history
                .filter((h) => h?.role === 'user')
                .slice(-5)
                .map((h) => (h.parts || []).map((p) => p.text || '').join(' '))
            : []),
        queryText || ''
    ];

    for (const raw of userTexts) {
        const lower = String(raw).toLowerCase();
        // Match Hinglish & English rejections like "green banarsi pasand nhi aaya", "mat dikhao maroon"
        const patterns = [
            /([a-z0-9\s-]{2,32}?)\s+(?:pasand\s+n[ah]+i|nahi\s+chahiye|nhi\s+chahiye|mat\s+dikhao|mat\s+add|hata\s*do|chhod\s*do)/gi,
            /(?:don'?t|do\s+not|no)\s+(?:like|want|show)\s+([a-z0-9\s-]{2,28})/gi
        ];
        for (const regex of patterns) {
            let match;
            while ((match = regex.exec(lower)) !== null) {
                const words = (match[1] || '')
                    .replace(/[^\w\s-]/g, ' ')
                    .split(/\s+/)
                    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !NON_REJECT_NOUNS.has(w));
                for (const w of words) {
                    rejected.add(w);
                    if (SYNONYM_MAP[w]) {
                        for (const syn of SYNONYM_MAP[w]) {
                            if (!NON_REJECT_NOUNS.has(syn)) rejected.add(syn);
                        }
                    }
                }
            }
        }
    }
    return rejected;
}

const COLOUR_FAMILIES = {
    pink: ['pink', 'rose pink', 'rani', 'magenta', 'fuchsia', 'blush', 'gulabi'],
    red: ['red', 'crimson', 'maroon', 'wine', 'ruby', 'scarlet', 'laal'],
    yellow: ['yellow', 'mustard', 'haldi', 'sunshine', 'butter', 'peela'],
    green: ['green', 'teal', 'emerald', 'olive', 'mehendi', 'bottle', 'mint', 'hara'],
    blue: ['blue', 'navy', 'royal', 'sky', 'indigo', 'neela'],
    white: ['white', 'off-white', 'ivory', 'cream', 'pearl', 'safed'],
    black: ['black', 'charcoal', 'onyx', 'kala'],
    purple: ['purple', 'violet', 'lavender', 'plum', 'mauve']
};

function extractDesiredColourTerms(queryText, history, rejectedTokens) {
    const recentUserTexts = [
        queryText || '',
        ...(Array.isArray(history)
            ? history
                .filter((h) => h?.role === 'user')
                .slice(-3)
                .reverse()
                .map((h) => (h.parts || []).map((p) => p.text || '').join(' '))
            : [])
    ];

    const activeTerms = new Set();
    for (const rawText of recentUserTexts) {
        // Ignore negated clauses before checking active colour preference
        const cleanClause = String(rawText)
            .toLowerCase()
            .replace(/([a-z0-9\s-]{2,24}?)\s+(?:pasand\s+n[ah]+i|nahi\s+chahiye|nhi\s+chahiye|mat\s+dikhao|mat\s+add|hata\s*do)/gi, ' ');

        for (const familyTerms of Object.values(COLOUR_FAMILIES)) {
            const matchedFamily = familyTerms.some((t) => new RegExp(`\\b${t}\\b`, 'i').test(cleanClause));
            if (matchedFamily) {
                for (const ft of familyTerms) {
                    if (!rejectedTokens.has(ft)) activeTerms.add(ft);
                }
            }
        }
        // Latest explicit colour constraint wins without mixing older negated themes
        if (activeTerms.size > 0) break;
    }
    return activeTerms;
}

function inferRoleFromProduct(p) {
    if (p.role) return p.role;
    const s = String(p.slug || '').toLowerCase();
    const t = String(p.title || '').toLowerCase();
    const c = String(p.category || '').toLowerCase();
    const i = String(p.ideal_for || '').toLowerCase();
    if (c.includes('curated') || c.includes('reel') || c.includes('dress set') || s.startsWith('curated-set-')) return 'curated-set';
    if (c === 'dupatta' || t.includes('dupatta')) return 'dupatta';
    if (c === 'lace' || t.includes('lace')) return 'lace';
    if (c === 'latkan' || t.includes('latkan')) return 'latkan';
    if (s.includes('bottom-fabric') || t.includes('bottom fabric')) return 'bottom-fabric';
    if (s.includes('top-fabric') || t.includes('top fabric') || t.includes('blouse piece') || s.includes('blouse-piece') || (!t.includes('bottom') && /\b(blouses|kurtis|tops)\b/.test(i) && (c === 'fabric' || c === 'silk' || c === 'net' || c === 'banarasi' || c === 'tissue silk' || c === 'plain fabric' || t.includes('brocade') || t.includes('silk')))) return 'top-fabric';
    if (s.includes('saree-fall') || t.includes('saree fall')) return 'saree-accessory';
    if (s.includes('lining') || s.includes('astar') || s.includes('bakram') || t.includes('lining') || t.includes('interfacing')) return 'lining';
    if (c.includes('tailoring')) return 'sewing-notion';
    return 'fabric';
}

function detectComponentIntent(queryText, history) {
    const q = String(queryText || '').toLowerCase();
    const isTailoringQuery = /\b(silai|stitch|stitching|tailor|urgent|rate|price\s+kitna)\b/i.test(q) && !/\b(kapda|fabric|piece|meter|mtr)\b/i.test(q);
    let requestedRole = null;

    if (!isTailoringQuery) {
        if (/\b(astar|aster|lining|inner)\b/i.test(q)) {
            requestedRole = 'lining';
        } else if (/\b(lace|laces|border|kinari)\b/i.test(q) && !/\b(bottom|suit\s*set)\b/i.test(q)) {
            requestedRole = 'lace';
        } else if (/\b(latkan|latkans|tassel|dori)\b/i.test(q)) {
            requestedRole = 'latkan';
        } else if (/\b(?:top|blouse|kurti|choli)\b[^.!?\n]{0,35}\b(?:lena|leni|chahiye|dikhao|dikha|kapda|fabric|piece|batao)\b|(?:alag\s+se|sirf)\s*(?:top|blouse|kurti)/i.test(q)) {
            requestedRole = 'top-fabric';
        } else if (/\b(?:dupatta|chunni|odhni)\b[^.!?\n]{0,30}\b(?:dikhao|dikha|chahiye|match|matching|lena|leni)\b|(?:sath\s+ka\s+dupatta|is\s+dupatte?)/i.test(q)) {
            requestedRole = 'dupatta';
        } else if (/\b(?:bottom|palazzo|salwar|gharara|sharara|skirt)\b[^.!?\n]{0,30}\b(?:kapda|fabric|chahiye|dikhao|dikha|lena|leni)\b/i.test(q)) {
            requestedRole = 'bottom-fabric';
        } else if (/\b(curated\s+set|suit\s+set|ready\s+set)\b/i.test(q) && !/\b(nahi|nhi|mat)\b/i.test(q)) {
            requestedRole = 'curated-set';
        } else if (/\b(top|blouse|kurti|choli)\b/i.test(q) && !/\b(bottom|dupatta|set|lace|latkan|astar|lining)\b/i.test(q)) {
            requestedRole = 'top-fabric';
        } else if (/\b(dupatta|chunni)\b/i.test(q) && !/\b(top|bottom|set)\b/i.test(q)) {
            requestedRole = 'dupatta';
        } else if (/\b(bottom|palazzo|salwar)\b/i.test(q) && !/\b(top|dupatta|set)\b/i.test(q)) {
            requestedRole = 'bottom-fabric';
        }
    }

    // Carry over previous trim/component role on short style refinements ("Heavy mirror ya zari work", "Dusri dikhao")
    const qWithoutHeader = q.replace(/\bfabric\s+source\b/gi, ' ');
    const hasExplicitSwitchNoun = /\b(suit|lehenga|lehnga|curated|set|fabric|kapda|kapde|saree|dress|anarkali|gown)\b/i.test(qWithoutHeader);
    if (!requestedRole && !isTailoringQuery && !hasExplicitSwitchNoun && Array.isArray(history)) {
        const recentUsers = history
            .filter((h) => h?.role === 'user')
            .slice(-3)
            .reverse()
            .map((h) => (h.parts || []).map((p) => p.text || '').join(' ').toLowerCase());
        for (const prevQ of recentUsers) {
            if (/\b(lace|laces|border|kinari)\b/i.test(prevQ)) { requestedRole = 'lace'; break; }
            if (/\b(latkan|latkans|tassel|dori)\b/i.test(prevQ)) { requestedRole = 'latkan'; break; }
            if (/\b(astar|aster|lining|inner)\b/i.test(prevQ)) { requestedRole = 'lining'; break; }
            if (/\b(dupatta|chunni|odhni)\b/i.test(prevQ)) { requestedRole = 'dupatta'; break; }
            if (/\b(top|blouse|kurti|choli)\b/i.test(prevQ) && !/\b(lace|latkan)\b/i.test(prevQ)) { requestedRole = 'top-fabric'; break; }
        }
    }

    const rejectedRoles = new Set();
    const userTexts = [
        ...(Array.isArray(history) ? history.filter((h) => h?.role === 'user').slice(-4).map((h) => (h.parts || []).map((p) => p.text || '').join(' ')) : []),
        q
    ];
    for (const ut of userTexts) {
        const lower = String(ut).toLowerCase();
        if (/\b(?:curated\s+set|suit\s*(?:ka\s*)?set)\b[^.!?\n]{0,25}\b(?:nahi|nhi|mat|not|chhod)\b|\b(?:set)\b\s+(?:nahi|nhi)\b/i.test(lower)) {
            rejectedRoles.add('curated-set');
        }
        if (/\btop\b\s+(?:nahi|nhi)\b|\bye\s+top\s+nhi\b/i.test(lower)) {
            // Note: "ye top nhi h" means previous card wasn't top, not rejecting top role itself
            if (!/\byeh?\s+top\s+n[ah]+i\s+h/i.test(lower)) {
                rejectedRoles.add('top-fabric');
            }
        }
    }
    if (requestedRole === 'curated-set') {
        rejectedRoles.delete('curated-set');
    }

    return { requestedRole, rejectedRoles };
}

function parseIntakeAnswers(clientContext) {
    const raw = Array.isArray(clientContext?.intakeAnswers) ? clientContext.intakeAnswers : [];
    const entries = raw
        .filter((e) => e && typeof e.answer === 'string' && e.answer.trim())
        .map((e) => ({
            id: String(e.id || '').toLowerCase(),
            header: String(e.header || '').trim(),
            answer: String(e.answer || '').trim()
        }));
    const joined = entries.map((e) => `${e.header} ${e.answer}`).join(' ').toLowerCase();
    const byofOnly = /\b(khud\s*ka\s*kapda|own\s*fabric|own\s*cloth|sirf\s*(?:suit\s*|blouse\s*|lehenga\s*)?stitching)\b/i.test(joined);
    const wantsCuratedSet = /\b(curated\s*set|ready\s*4-?pc|complete\s*budget\s*set)\b/i.test(joined);
    const wantsFabricOnly = /\b(sirf\s*alif\.?\s*ka\s*fabric|sirf\s*unstitched|fabric\s*parcel)\b/i.test(joined);
    return { entries, joined, byofOnly, wantsCuratedSet, wantsFabricOnly };
}

function extractSearchSignals(queryText, history, pageContext, clientContext) {
    const intakeMeta = parseIntakeAnswers(clientContext);
    const historyUserText = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h) => (h.parts || []).map((p) => p.text || '').join(' '))
            .join(' ')
        : '';

    const combinedCurrent = `${queryText || ''} ${intakeMeta.joined} ${(pageContext?.title || '')} ${(pageContext?.slug || '')}`
        .toLowerCase()
        .replace(/[^\w\s-]/g, ' ');

    const combinedHistory = historyUserText.toLowerCase().replace(/[^\w\s-]/g, ' ');

    const rawTokens = combinedCurrent.split(/\s+/).filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
    const historyTokens = Array.from(
        new Set(combinedHistory.split(/\s+/).filter((t) => t.length >= 3 && !STOP_WORDS.has(t)))
    );

    const expandedTokens = new Set(rawTokens);
    for (const tok of rawTokens) {
        if (SYNONYM_MAP[tok]) {
            for (const syn of SYNONYM_MAP[tok]) {
                expandedTokens.add(syn);
            }
        }
    }
    for (const tok of historyTokens) {
        if (SYNONYM_MAP[tok]) {
            for (const syn of SYNONYM_MAP[tok]) {
                expandedTokens.add(syn);
            }
        }
    }

    const qLower = `${queryText || ''} ${intakeMeta.joined}`.trim().toLowerCase();
    const wantsDiscount = /\b(discount|offer|offers|sale|deal|deals|off|sasta|saste|cheap|promo|combo|curated|budget)\b/i.test(qLower);
    const wantsFabricOnly =
        intakeMeta.wantsFabricOnly ||
        (/\b(kapda|kapde|fabric|cloth|material)\b/i.test(`${qLower} ${combinedHistory}`) &&
            !/\b(lace|latkan|border|trim|piping|button)\b/i.test(qLower));

    let maxBudget = null;
    const budgetMatch =
        qLower.match(/(?:under|below|upto|up to|within|less than|max|rs\.?|₹)\s*(\d{2,5})/i) ||
        qLower.match(/(\d{2,5})\s*(?:tak|ke andar|k andar|mein|me|rs|rupees|budget)/i) ||
        qLower.match(/₹?\s*\d{3,4}\s*[–-]\s*₹?\s*(\d{3,4})/);
    if (budgetMatch) {
        const parsed = Number(budgetMatch[1]);
        if (Number.isFinite(parsed) && parsed >= 10) {
            maxBudget = parsed;
        }
    }

    const rejectedTokens = extractRejectedTokens(history, qLower);
    const desiredColourTerms = extractDesiredColourTerms(qLower, history, rejectedTokens);
    let { requestedRole, rejectedRoles } = detectComponentIntent(qLower, history);
    if (intakeMeta.wantsCuratedSet && !requestedRole) {
        requestedRole = 'curated-set';
    }
    const shortlistedSlugs = new Set(
        Array.isArray(clientContext?.shortlistedSlugs)
            ? clientContext.shortlistedSlugs.map((s) => String(s).toLowerCase())
            : []
    );
    const wantsFreshAlternative =
        /\b(aur\s+(?:options?|suits?|fabrics?|kapd[ea]|laces?|latkans?|designs?|kuch|koi|bata\w*|dikha\w*)|kuch\s*aur|dusri|dusra|alag|different|other|more|next|baki|naya|naye|variety|pasand\s+n[ah]+i)\b/i.test(qLower) ||
        /^\s*(no|nahi|nhi)[.! ]*$/i.test(qLower);
    const isCutFollowup = /\b(\d{2,3}\s*cm|tailor\s+to|bana\s+deta|kitna\s*meter|confirm|final|add\s*k[ae]?r)\b/i.test(qLower);
    const explicitFabricMatch = qLower.match(/\b(crush|fandy|banarasi|banarsi|tissue|net|georgette|jorget|crepe|satin|rayon|velvet)\b/i);
    const turnSeed = `${Array.isArray(history) ? history.length : 0}:${qLower.slice(0, 28)}`;

    return {
        tokens: Array.from(expandedTokens),
        rawTokens,
        historyTokens,
        wantsDiscount,
        wantsFabricOnly,
        wantsFreshAlternative,
        isCutFollowup,
        explicitFabricRequested: Boolean(explicitFabricMatch),
        maxBudget,
        rejectedTokens,
        desiredColourTerms,
        requestedRole,
        rejectedRoles,
        shortlistedSlugs,
        turnSeed,
        intakeMeta,
        rawQuery: qLower
    };
}

function scoreCatalogItems(products, signals, pageContext, cartItems, todayIST) {
    const cartIds = new Set((cartItems || []).map((c) => String(c.id || '').toLowerCase()));
    const pageSlug = String(pageContext?.slug || '').toLowerCase();

    const scored = [];
    for (const p of products) {
        const eff = getEffectivePricing(p, todayIST);
        let score = 0;

        const slugLower = String(p.slug || '').toLowerCase();
        const codeLower = String(p.code || '').toLowerCase();
        const titleLower = String(p.title || '').toLowerCase();
        const catLower = String(p.category || '').toLowerCase();
        const colourLower = String(p.colour || '').toLowerCase();
        const fabricLower = String(p.fabric || '').toLowerCase();
        const idealLower = String(p.ideal_for || '').toLowerCase();
        const itemRole = inferRoleFromProduct(p);
        const searchBlob = `${slugLower} ${codeLower} ${titleLower} ${catLower} ${colourLower} ${fabricLower} ${p.work || ''} ${p.pattern || ''} ${idealLower} ${p.combo_summary || ''}`.toLowerCase();

        // Hard suppress items or roles explicitly rejected by the user
        let isRejected = signals.rejectedRoles.has(itemRole);
        if (!isRejected) {
            for (const rTok of signals.rejectedTokens) {
                if (colourLower.includes(rTok) || titleLower.includes(rTok) || slugLower.includes(rTok) || fabricLower.includes(rTok)) {
                    isRejected = true;
                    break;
                }
            }
        }
        if (isRejected) {
            score -= 220;
        }

        // Component-role matching so asking for "top" or "dupatta" doesn't get drowned by bottoms/sets
        if (!isRejected && signals.requestedRole) {
            if (itemRole === signals.requestedRole) {
                score += 78;
            } else if (
                signals.requestedRole === 'top-fabric' &&
                itemRole === 'fabric' &&
                /\b(blouse|kurti|top|jacket)\b/.test(idealLower) &&
                !titleLower.includes('bottom') &&
                !titleLower.includes('dupatta')
            ) {
                score += 52;
            } else if (
                signals.requestedRole === 'bottom-fabric' &&
                itemRole === 'fabric' &&
                !titleLower.includes('top') &&
                !titleLower.includes('dupatta')
            ) {
                score += 36;
            } else {
                score -= 55;
            }
        }

        // Strict active colour constraint weighting (primary colour leads over two-tone accents)
        const isTrimOrLining = itemRole === 'lace' || itemRole === 'latkan' || itemRole === 'lining';
        const historyHasWarmTone = /\b(yellow|mustard|haldi|gold|golden|maroon|wine|red|crimson)\b/i.test(signals.historyTokens.join(' '));
        const userAskedSilver = signals.rawTokens.includes('silver') || signals.rawQuery.includes('silver');
        if (!isRejected && signals.desiredColourTerms.size > 0) {
            const primaryColour = colourLower.split(/[\/&,]/)[0].trim();
            let primaryMatched = false;
            let anyMatched = false;
            for (const cTok of signals.desiredColourTerms) {
                if (primaryColour.includes(cTok) || titleLower.startsWith(cTok)) {
                    primaryMatched = true;
                    anyMatched = true;
                    break;
                }
                if (colourLower.includes(cTok) || titleLower.includes(cTok)) {
                    anyMatched = true;
                }
            }
            if (primaryMatched) score += 48;
            else if (anyMatched) score += 16;
            else if (isTrimOrLining && /\b(gold|golden|antique|champagne|crepe|moss|off-white|cream)\b/.test(`${colourLower} ${titleLower}`)) score += 16;
            else if (!isTrimOrLining) score -= 24;
        }
        if (!isRejected && isTrimOrLining && historyHasWarmTone && !userAskedSilver && /\bsilver\b/.test(`${colourLower} ${titleLower}`)) {
            score -= 28;
        }

        // Exact code, slug, or active page match
        if (codeLower && signals.rawQuery.includes(codeLower)) score += 130;
        if (slugLower && signals.rawQuery.includes(slugLower)) score += 110;
        if (pageSlug && slugLower === pageSlug) score += 85;

        // Boost shortlisted items ONLY during active Q&A / cut confirmation (never lock out catalog on exploratory/fresh queries)
        const roleCompatibleWithShortlist = !signals.requestedRole || itemRole === signals.requestedRole;
        if (!isRejected && !signals.wantsFreshAlternative && (signals.isCutFollowup || signals.rawTokens.length >= 4) && roleCompatibleWithShortlist && signals.shortlistedSlugs.has(slugLower)) {
            score += 24;
        }

        for (const tok of signals.tokens) {
            if (titleLower.includes(tok)) score += 14;
            else if (catLower.includes(tok) || colourLower.includes(tok) || fabricLower.includes(tok)) score += 11;
            else if (searchBlob.includes(tok)) score += 6;
        }

        for (const hTok of signals.historyTokens) {
            if (colourLower.includes(hTok) || fabricLower.includes(hTok)) {
                score += 5;
            } else if (titleLower.includes(hTok) && roleCompatibleWithShortlist) {
                score += 2;
            }
        }

        if (signals.wantsFabricOnly) {
            const wantsSetsExplicitly = /\b(set|sets|curated|combo)\b/i.test(signals.rawQuery);
            if (itemRole !== 'curated-set' && (catLower.includes('fabric') || catLower === 'banarasi' || catLower === 'tissue silk' || catLower === 'net' || catLower === 'dupatta' || catLower === 'jorget' || catLower === 'organza')) {
                score += 18;
            } else if (wantsSetsExplicitly && itemRole === 'curated-set') {
                score += 12;
            } else if ((catLower === 'lace' || catLower === 'latkan' || itemRole === 'sewing-notion') && !signals.shortlistedSlugs.has(slugLower)) {
                score -= 22;
            }
        } else if (!signals.requestedRole && /\b(suit|suits|salwar|anarkali|sharara|gharara|coord|co-ord|tunic)\b/i.test(signals.rawQuery) && !/\b(lace|latkan|border|trim|dori|kinari|astar|lining)\b/i.test(signals.rawQuery)) {
            if (itemRole === 'curated-set' || titleLower.includes('dress material')) {
                score += 26;
            } else if (itemRole === 'lace' || itemRole === 'latkan' || itemRole === 'sewing-notion' || itemRole === 'lining') {
                score -= 30;
            }
        }

        if (eff.activeDiscountPct && signals.wantsDiscount) {
            score += 22 + Math.min(20, Math.round(eff.activeDiscountPct / 3));
        }

        if (signals.maxBudget !== null && eff.activePrice !== null) {
            if (eff.activePrice <= signals.maxBudget) {
                score += 18;
            } else if (eff.activePrice > signals.maxBudget * 1.2) {
                score -= 25;
            }
        }

        if (cartIds.has(slugLower) && !signals.shortlistedSlugs.has(slugLower) && score < 80) {
            score -= 6;
        }

        // Deterministic FNV-1a jitter breaks identical-score ties cleanly across queries without A-B alphabetical bias
        let h = 2166136261;
        const seedKey = `${slugLower}|${signals.turnSeed || ''}`;
        for (let k = 0; k < seedKey.length; k++) {
            h ^= seedKey.charCodeAt(k);
            h = Math.imul(h, 16777619);
        }
        const varietyRank = (h >>> 0) % 997;

        scored.push({ product: p, eff, score, isRejected, itemRole, varietyRank });
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (signals.wantsDiscount && (b.eff.activeDiscountPct || 0) !== (a.eff.activeDiscountPct || 0)) {
            return (b.eff.activeDiscountPct || 0) - (a.eff.activeDiscountPct || 0);
        }
        return (b.varietyRank || 0) - (a.varietyRank || 0);
    });

    return scored;
}

function getColourBucket(colourStr) {
    const first = String(colourStr || '').toLowerCase().split(/[\/&,]/)[0].trim();
    for (const [family, terms] of Object.entries(COLOUR_FAMILIES)) {
        if (terms.some((t) => first.includes(t))) return family;
    }
    return first || 'neutral';
}

function isMeaningfulAttr(val) {
    const clean = String(val || '').trim();
    return Boolean(clean) && !/^[-–—\s.]+$/.test(clean);
}

function selectDiverseCandidates(ranked, signals, limit = 16) {
    const shortlistedSet = signals.shortlistedSlugs || new Set();
    const isNarrowQuery =
        signals.desiredColourTerms.size > 0 && Boolean(signals.requestedRole) && signals.explicitFabricRequested;
    const wantsSuitsQuery = /\b(suit|suits|kurti|coord|co-ord|anarkali|sharara|gharara)\b/i.test(signals.rawQuery || '');

    const validRanked = ranked.filter((e) => !e.isRejected);
    const topValidScore = validRanked[0]?.score ?? 0;
    const exactRolePoolCount = signals.requestedRole
        ? validRanked.filter((e) => e.itemRole === signals.requestedRole).length
        : 0;
    const enforceExactRole = exactRolePoolCount >= 3;
    const minRelevantScore = topValidScore >= 20 ? Math.max(10, Math.round(topValidScore * 0.45)) : -999;

    const selected = [];
    const usedSlugs = new Set();
    const titleColourCounts = new Map();
    const titleFamilyCounts = new Map();
    const categoryCounts = new Map();
    const fabricCounts = new Map();
    const colourCounts = new Map();

    // Pass 1: Enforce balanced category, title, colour & fabric diversity within the relevant score band
    for (const entry of validRanked) {
        if (entry.score < minRelevantScore) break;
        if (enforceExactRole && entry.itemRole !== signals.requestedRole) continue;

        const p = entry.product;
        const slugL = String(p.slug || '').toLowerCase();
        if (signals.wantsFreshAlternative && shortlistedSet.has(slugL)) continue;
        if (usedSlugs.has(slugL)) continue;

        const normTitle = String(p.title || '').trim().toLowerCase();
        const rawPrimaryCol = String(p.colour || '').toLowerCase().split(/[\/&,]/)[0].trim();
        const primaryColour = isMeaningfulAttr(rawPrimaryCol) ? rawPrimaryCol : slugL;
        const tcKey = `${normTitle}|${primaryColour}`;
        if ((titleColourCounts.get(tcKey) || 0) >= 1) continue;

        if (!isNarrowQuery) {
            if ((titleFamilyCounts.get(normTitle) || 0) >= 2) continue;

            const catL = String(p.category || '').toLowerCase();
            if (!signals.requestedRole) {
                const capMap = wantsSuitsQuery
                    ? { 'curated sets': 5, 'reels outfit': 9, fabric: 4, lace: 3, latkan: 3 }
                    : { 'curated sets': 3, 'reels outfit': 4, fabric: 4, lace: 3, latkan: 3 };
                if (capMap[catL] && (categoryCounts.get(catL) || 0) >= capMap[catL]) continue;
            }

            if (signals.desiredColourTerms.size === 0 && isMeaningfulAttr(rawPrimaryCol)) {
                const colBucket = getColourBucket(p.colour);
                if ((colourCounts.get(colBucket) || 0) >= 3) continue;
            }

            const fabKey = String(p.fabric || '').trim().toLowerCase();
            if (isMeaningfulAttr(fabKey) && !signals.explicitFabricRequested && (fabricCounts.get(fabKey) || 0) >= 4) continue;
        }

        selected.push(entry);
        usedSlugs.add(slugL);
        titleColourCounts.set(tcKey, (titleColourCounts.get(tcKey) || 0) + 1);
        titleFamilyCounts.set(normTitle, (titleFamilyCounts.get(normTitle) || 0) + 1);
        const catL = String(p.category || '').toLowerCase();
        categoryCounts.set(catL, (categoryCounts.get(catL) || 0) + 1);
        if (isMeaningfulAttr(rawPrimaryCol)) {
            const colBucket = getColourBucket(p.colour);
            colourCounts.set(colBucket, (colourCounts.get(colBucket) || 0) + 1);
        }
        const fabKey = String(p.fabric || '').trim().toLowerCase();
        if (isMeaningfulAttr(fabKey)) fabricCounts.set(fabKey, (fabricCounts.get(fabKey) || 0) + 1);

        if (selected.length >= limit) return selected;
    }

    // Pass 2: Backfill within relevant items (relaxing family/colour caps while staying strictly inside role/relevance band)
    for (const entry of validRanked) {
        if (entry.score < minRelevantScore) break;
        if (enforceExactRole && entry.itemRole !== signals.requestedRole) continue;

        const p = entry.product;
        const slugL = String(p.slug || '').toLowerCase();
        if (usedSlugs.has(slugL)) continue;
        if (signals.wantsFreshAlternative && shortlistedSet.has(slugL)) continue;

        const normTitle = String(p.title || '').trim().toLowerCase();
        const rawPrimaryCol = String(p.colour || '').toLowerCase().split(/[\/&,]/)[0].trim();
        const tcKey = `${normTitle}|${isMeaningfulAttr(rawPrimaryCol) ? rawPrimaryCol : slugL}`;
        if ((titleColourCounts.get(tcKey) || 0) >= 2) continue;

        selected.push(entry);
        usedSlugs.add(slugL);
        titleColourCounts.set(tcKey, (titleColourCounts.get(tcKey) || 0) + 1);
        if (selected.length >= limit) break;
    }

    // Pass 3: Fallback only if ultra-sparse query yielded < 4 items
    if (selected.length < 4) {
        for (const entry of validRanked) {
            const p = entry.product;
            const slugL = String(p.slug || '').toLowerCase();
            if (usedSlugs.has(slugL)) continue;
            if (signals.wantsFreshAlternative && shortlistedSet.has(slugL)) continue;
            selected.push(entry);
            usedSlugs.add(slugL);
            if (selected.length >= Math.min(8, limit)) break;
        }
    }

    return selected;
}

function formatProductLine(p, eff, statusNote = '') {
    const isMeterCut = /\b(meter|1\s*mt|mtr)\b/i.test(String(p.size || ''));
    const unitSuffix = isMeterCut ? '/meter' : '';
    const priceText = eff.activeOfferPrice !== null && eff.mrp !== null
        ? `MRP ₹${eff.mrp} -> Offer ₹${eff.activeOfferPrice}${unitSuffix} (-${eff.activeDiscountPct}%${eff.endDate ? `, ends ${eff.endDate}` : ''})`
        : eff.activePrice !== null
            ? `₹${eff.activePrice}${unitSuffix}`
            : 'Price on inquiry';

    const attrs = [p.colour, p.fabric, p.work, p.size].filter(Boolean).join(', ');
    const comboNote = p.combo_summary ? ` | Includes FULL: ${p.combo_summary.slice(0, 260)}` : '';
    const flagNote = statusNote ? ` | ${statusNote}` : '';
    return `- ${p.title} | ${p.category} | ${priceText}${attrs ? ` | ${attrs}` : ''}${comboNote}${flagNote} | url: ${p.url} | card_id: ${p.slug}`;
}

/** Determine whether a photo+message asks for exact product match, complementary accessories, or stitching quote. */
function classifyPhotoMessageIntent(message, history = []) {
    const q = String(message || '').trim().toLowerCase();
    const lastHist = Array.isArray(history)
        ? history.slice(-4).map((h) => h?.parts?.[0]?.text || '').join(' ').toLowerCase()
        : '';
    const combined = `${q} ${lastHist}`.trim();

    const asksExact = /\b(aisa\s*(?:hi|same|piece)?|same\s*(?:piece|design|suit|lace|fabric|latkan)?|yeh\s*wala|ye\s*wala|similar|milta\s*julta|is\s*trah\s*ka\s*(?:suit|kapda|fabric|lace|latkan|lehenga|set|dupatta))\b/i.test(q);
    const asksPairing = /\b(is\s*ke\s*saath|iske\s*saath|is\s*par|ispe|is\s*saree|is\s*suit|is\s*lehenge?|iske\s*liye|matching|match\s*k[ae]r|pair|contrast|comb[io])\b/i.test(q);
    const asksStitching = /\b(silai|silwa\w*|stitch\w*|tailor\w*|charge|rate|kitna\s*lag\w*|neck|sleeve|blouse\s*design|pattern\s*ban)\b/i.test(q);
    const wantsProductPurchase = /\b(kapda|fabric|cloth|suit|saree|lace|latkan|dupatta|set|dikhao|chahiye|available|stock|price|meter)\b/i.test(q);

    let mode = 'visual_exact_finder';
    if (asksPairing && !asksExact) {
        mode = 'visual_outfit_matcher';
    } else if (asksStitching && !asksExact && !wantsProductPurchase) {
        mode = 'visual_tailoring_quote';
    } else if (asksStitching && /\b(banwana|silwana|stitch)\b/i.test(q) && !/\b(kapda|fabric|cloth|ready|set)\b/i.test(q)) {
        mode = 'visual_tailoring_quote';
    }

    const targetRoles = [];
    const addRole = (r) => {
        if (!targetRoles.includes(r)) targetRoles.push(r);
    };

    if (/\b(lace|laces|border|kinari)\b/i.test(combined)) addRole('lace');
    if (/\b(latkan|latkans|tassel|dori)\b/i.test(combined)) addRole('latkan');
    if (/\b(dupatta|chunni|stole)\b/i.test(combined)) addRole('dupatta');
    if (/\b(astar|aster|lining|inner)\b/i.test(combined)) addRole('lining');
    if (/\b(blouse)\b/i.test(combined)) {
        if (mode === 'visual_outfit_matcher') {
            addRole('top-fabric');
            addRole('banarasi');
            addRole('lace');
        } else if (!targetRoles.length) {
            addRole('top-fabric');
            addRole('banarasi');
        }
    }
    if (/\b(suit|salwar|anarkali|sharara|gharara|coord|co-ord|kurti|lehenga)\b/i.test(q)) {
        addRole('curated-set');
        if (/\b(fabric|kapda|lehenga|banarasi|crush|fandy|net|tissue)\b/i.test(q)) {
            addRole('bottom-fabric');
            addRole('top-fabric');
        }
    }
    if (/\b(banarasi|banarsi)\b/i.test(q)) addRole('banarasi');
    if (/\b(kapda|fabric|cloth)\b/i.test(q) && targetRoles.length === 0) {
        addRole('top-fabric');
        addRole('bottom-fabric');
        addRole('fabric');
        addRole('banarasi');
    }

    return { mode, targetRoles };
}

/** Generate an optional 256-dim quantized query embedding only when visual-index vectors exist. */
async function embedVisualQueryText(text, apiKey) {
    if (!text || !apiKey) return '';
    const hasIndexedVectors = bundledVisualIndex?.bySlug
        ? Object.values(bundledVisualIndex.bySlug).some((v) => Boolean(v?.vecB64))
        : false;
    if (!hasIndexedVectors) return '';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    try {
        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${encodeURIComponent(apiKey)}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                    model: 'models/gemini-embedding-001',
                    content: { parts: [{ text }] },
                    outputDimensionality: 256
                })
            }
        );
        if (!res.ok) return '';
        const data = await res.json();
        const vals = data?.embedding?.values;
        return Array.isArray(vals) && vals.length > 0 ? encodeVectorToInt8Base64(vals) : '';
    } catch {
        return '';
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Pass 1: Extract structured visual attributes & intent from ONLY the customer's 1 uploaded photo.
 * Never touches catalog images at runtime; falls back cleanly to client palette + keywords on timeout.
 */
async function extractCustomerPhotoQuery({ apiKey, message, history, image, clientContext }) {
    const inferred = classifyPhotoMessageIntent(message, history);
    const cleanBase64 = String(image?.data || '').replace(/^data:[^;]+;base64,/, '');
    const clientPalette = clientContext?.imageMeta || {};

    const fallbackProfile = {
        fromVision: false,
        mode: inferred.mode,
        targetRoles: inferred.targetRoles,
        clientSwatches: clientPalette.swatches || [],
        clientTextureScore: clientPalette.textureScore,
        observed: {
            primary_object: inferred.targetRoles[0] || 'boutique-item',
            color_tags: [],
            hex_list: Array.isArray(clientPalette.swatches) ? clientPalette.swatches.map((s) => s.hex).filter(Boolean) : [],
            finish: [],
            motif: [],
            edge_or_cut: '',
            visual_summary: String(message || '').trim()
        },
        desiredPair: null
    };

    if (!cleanBase64 || !apiKey) return fallbackProfile;

    const extractPrompt = [
        'Inspect this ONE customer-uploaded boutique photo alongside their text message and return STRICT JSON only:',
        '{',
        '  "mode": "visual_exact_finder | visual_outfit_matcher | visual_tailoring_quote",',
        '  "target_roles": ["choose 1-3 from: lace, latkan, top-fabric, bottom-fabric, banarasi, dupatta, curated-set, fabric, lining"],',
        '  "observed": {',
        '    "primary_object": "what item is shown e.g. 3pc-suit-set | lace-trim | fabric-yardage | lehenga | saree | blouse-design | latkan",',
        '    "color_tags": ["exact shade 1", "metallic/work shade 2"],',
        '    "hex_list": ["#hex1", "#hex2"],',
        '    "finish": ["keywords from: zari, sequin, mirror, pearl, velvet, crush, banarasi, tissue, net, plain, gota, thread"],',
        '    "motif": ["keywords from: floral, paisley, jaal, butti, geometric, scallop, arched, peacock, vine, plain"],',
        '    "edge_or_cut": "one from: scallop-edge, straight-border, beaded-drop, tassel-cluster, anarkali-flared, straight-kurti, sharara, lehenga, unstitched-cut",',
        '    "visual_summary": "18-word tailor-eye factual visual description (shade, motif, border edge, work type, cut)"',
        '  },',
        '  "desired_pair": {',
        '    "only_fill_if_mode_is_visual_outfit_matcher": true,',
        '    "target_color_tags": ["recommended matching/contrast shades for the saree/suit in photo"],',
        '    "target_finish": ["complementary finish keywords"],',
        '    "target_motif": ["complementary motif keywords"],',
        '    "target_edge_or_cut": ["complementary edge/cut"],',
        '    "summary": "short description of ideal matching fabric/lace/latkan pair"',
        '  }',
        '}',
        `Customer Message: "${String(message || '').trim()}"`,
        `Hinted Mode: ${inferred.mode}${inferred.targetRoles.length ? ` | Hinted Roles: ${inferred.targetRoles.join(', ')}` : ''}`
    ].join('\n');

    const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
    for (const model of models) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2800);
        try {
            const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    signal: controller.signal,
                    body: JSON.stringify({
                        contents: [
                            {
                                role: 'user',
                                parts: [
                                    { text: extractPrompt },
                                    { inline_data: { mime_type: image?.mimeType || 'image/jpeg', data: cleanBase64 } }
                                ]
                            }
                        ],
                        generationConfig: {
                            temperature: 0.1,
                            maxOutputTokens: 320,
                            responseMimeType: 'application/json'
                        }
                    })
                }
            );
            if (!res.ok) continue;
            const data = await res.json();
            const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const parsed = JSON.parse(rawJson);

            const resolvedMode = ['visual_exact_finder', 'visual_outfit_matcher', 'visual_tailoring_quote'].includes(parsed.mode)
                ? parsed.mode
                : inferred.mode;
            const resolvedRoles = inferred.targetRoles.length > 0
                ? inferred.targetRoles
                : (Array.isArray(parsed.target_roles) ? parsed.target_roles.map((r) => String(r).toLowerCase().trim()).filter(Boolean) : []);

            const obs = parsed.observed || {};
            const dp = parsed.desired_pair || {};
            const queryTextForVec = resolvedMode === 'visual_outfit_matcher' && dp.summary
                ? `Role: ${resolvedRoles.join(', ')} | ${dp.summary} | Colours: ${(dp.target_color_tags || []).join(', ')} | Finish: ${(dp.target_finish || []).join(', ')}`
                : `Role: ${resolvedRoles.join(', ')} | Colours: ${(obs.color_tags || []).join(', ')} | Finish: ${(obs.finish || []).join(', ')} | Motif: ${(obs.motif || []).join(', ')} | Edge: ${obs.edge_or_cut || ''} | ${obs.visual_summary || ''}`;

            const queryVecB64 = await embedVisualQueryText(queryTextForVec, apiKey);

            return {
                fromVision: true,
                mode: resolvedMode,
                targetRoles: resolvedRoles,
                clientSwatches: clientPalette.swatches || [],
                clientTextureScore: clientPalette.textureScore,
                observed: {
                    primary_object: String(obs.primary_object || '').trim(),
                    color_tags: Array.isArray(obs.color_tags) ? obs.color_tags.map(String) : [],
                    hex_list: Array.isArray(obs.hex_list) ? obs.hex_list.map(String) : [],
                    finish: Array.isArray(obs.finish) ? obs.finish.map(String) : [],
                    motif: Array.isArray(obs.motif) ? obs.motif.map(String) : [],
                    edge_or_cut: String(obs.edge_or_cut || '').trim(),
                    visual_summary: String(obs.visual_summary || '').trim(),
                    queryVecB64: resolvedMode === 'visual_outfit_matcher' ? '' : queryVecB64
                },
                desiredPair: resolvedMode === 'visual_outfit_matcher'
                    ? {
                        target_color_tags: Array.isArray(dp.target_color_tags) ? dp.target_color_tags.map(String) : [],
                        target_hex_list: Array.isArray(dp.target_hex_list) ? dp.target_hex_list.map(String) : [],
                        target_finish: Array.isArray(dp.target_finish) ? dp.target_finish.map(String) : [],
                        target_motif: Array.isArray(dp.target_motif) ? dp.target_motif.map(String) : [],
                        target_edge_or_cut: Array.isArray(dp.target_edge_or_cut) ? dp.target_edge_or_cut.map(String) : [],
                        summary: String(dp.summary || '').trim(),
                        queryVecB64
                    }
                    : null
            };
        } catch {
            // Try fallback vision model
        } finally {
            clearTimeout(timer);
        }
    }

    return fallbackProfile;
}

/** Run full-catalog visual ranking (Pass 2) and construct deterministic card match badges + brief lines. */
function runVisualCatalogSearch(products, visualQueryProfile, todayIST) {
    if (!visualQueryProfile) return null;

    const visualIndexBySlug = bundledVisualIndex?.bySlug || {};
    const searchOut = rankCatalogVisually({
        products,
        visualIndexBySlug,
        queryProfile: visualQueryProfile,
        getEffectivePricing,
        todayIST
    });

    const topVisualEntries = (searchOut.candidates || []).slice(0, 12).map((c) => ({
        product: c.product,
        eff: c.eff,
        score: c.matchScore,
        isRejected: false,
        itemRole: c.product.role || inferCatalogRoleFromProduct(c.product),
        matchScore: c.matchScore,
        tier: c.tier,
        label: c.label,
        whyMatches: c.whyMatches,
        whyDiffers: c.whyDiffers
    }));

    const visualMatchesMap = {};
    for (const entry of topVisualEntries) {
        const slug = String(entry.product.slug || '');
        if (!slug) continue;
        const note = entry.tier === 'similar' && entry.whyDiffers
            ? entry.whyDiffers
            : entry.whyMatches;
        visualMatchesMap[slug] = {
            tier: entry.tier,
            label: entry.label,
            score: entry.matchScore,
            note: note ? String(note).slice(0, 72) : ''
        };
    }

    return {
        mode: visualQueryProfile.mode,
        overallTier: searchOut.overallTier,
        topScore: searchOut.topScore,
        needsVisualTieBreak: searchOut.needsVisualTieBreak,
        observedSummary: visualQueryProfile.observed?.visual_summary || '',
        observedColors: visualQueryProfile.observed?.color_tags || [],
        pairSummary: visualQueryProfile.desiredPair?.summary || '',
        topVisualEntries,
        visualMatchesMap
    };
}

function buildIntakeCardForTurn({
    message,
    signals,
    clientContext,
    hasImage,
    isFrustrated,
    isReadyToClose,
    isPureFaqLookup,
    isDeadEnd,
    isGreetingOnly,
    isCutOrTailorFollowup,
    outfitGoal,
    occasion,
    styleVibe
}) {
    const q = String(message || '').toLowerCase();
    const justSubmittedIntake = Array.isArray(clientContext?.intakeAnswers) && clientContext.intakeAnswers.length > 0;
    const priorDone = Boolean(clientContext?.intakeCompleted || clientContext?.intakeDismissed);
    const inCuratedTask = Boolean(clientContext?.curatedTask?.active);
    const startsNewGarment = /\b(ek\s+aur|naya|new|ab\s+(?:ek|mujhe)\s+(?:lehenga|blouse|suit|saree|kurti))\b/i.test(q);

    if (
        inCuratedTask ||
        justSubmittedIntake ||
        (priorDone && !startsNewGarment) ||
        hasImage ||
        isFrustrated ||
        isReadyToClose ||
        isPureFaqLookup ||
        isDeadEnd ||
        isGreetingOnly ||
        isCutOrTailorFollowup ||
        signals.wantsFreshAlternative ||
        signals.rawTokens.length === 0
    ) {
        return null;
    }

    // Specific single-item SKU / exact-colour+fabric queries skip intake (clarity already exists)
    const hasSpecificFinish =
        Boolean(signals.desiredColourTerms.size > 0 && signals.explicitFabricRequested) ||
        /\b(alif-(?:set|lc|lt|fb|pd|dp)-\d+)\b/i.test(q);
    if (hasSpecificFinish) {
        return null;
    }

    // Only trigger on genuine outfit / tailoring / collection shopping starts
    const isShoppingStart = /\b(blouse|suit|suits|lehenga|lehnga|ghagra|kurti|anarkali|sharara|gharara|coord|co-ord|saree|fabric|kapda|kapde|lace|latkan|outfit|suggest|silwana|banwana|bnwana|lena|leni|dikhao|chahiye|partywear|bridal|wedding|shaadi|shadi|haldi|mehendi)\b/i.test(q);
    const onlyFeasibilityRateQuestion = /\b(kitna\s*(?:rate|charge|paisa)|2\s*din|kab\s*tak|urgent\s*(?:ho|mil))\b/i.test(q) && !/\b(banwana|bnwana|silwana|lena|leni|suggest|dikhao)\b/i.test(q);
    if (!isShoppingStart || onlyFeasibilityRateQuestion) {
        return null;
    }

    // If customer explicitly asks for simple trim category with colour (e.g. "silver latkan dikhao"), skip intake
    if ((signals.requestedRole === 'lace' || signals.requestedRole === 'latkan' || signals.requestedRole === 'lining' || signals.requestedRole === 'dupatta') && signals.desiredColourTerms.size > 0) {
        return null;
    }

    const goal =
        /\b(blouse)\b/i.test(q) ? 'blouse' :
            /\b(lehenga|lehnga|ghagra|chaniya)\b/i.test(q) ? 'lehenga' :
                /\b(suit|suits|salwar|anarkali|sharara|gharara|coord|co-ord|kurti)\b/i.test(q) ? 'suit' :
                    /\b(lace|latkan|saree)\b/i.test(q) ? 'saree-finishing' :
                        /\b(fabric|kapda|kapde)\b/i.test(q) ? 'fabric' :
                            (outfitGoal !== 'unknown' ? outfitGoal : 'general');

    const questions = [];

    if (goal === 'blouse') {
        questions.push({
            id: 'source',
            header: 'Fabric Source',
            prompt: 'Aapko alif. ka fabric lekar customize blouse banwana hai ya aapke paas khud ka kapda hai?',
            allowCustom: true,
            customPlaceholder: 'Jaise: mere paas white silk saree hai...',
            options: [
                { label: 'alif. se fabric + stitching dono', hint: 'Pasand ka kapda + custom fitting silai' },
                { label: 'Sirf alif. ka fabric chahiye', hint: 'Cut piece / running meter fabric' },
                { label: 'Khud ka kapda hai (Sirf stitching)', hint: 'Blouse silai ₹120–₹500, 7-day free correction' }
            ]
        });
        if (styleVibe === 'unknown') {
            questions.push({
                id: 'vibe',
                header: 'Look & Work',
                prompt: 'Agar alif. se kapda lena hai, to blouse me kaisa look pasand aayega?',
                allowCustom: true,
                customPlaceholder: 'Jaise: golden border ya pearl work chahiye...',
                showIf: { questionId: 'source', notEquals: ['Khud ka kapda hai (Sirf stitching)'] },
                options: [
                    { label: 'Heavy bridal zari / sequin', hint: 'Wedding aur heavy designer saree ke liye' },
                    { label: 'Festive shimmer (Banarasi / Crush)', hint: 'Rich festive glow with comfortable drape' },
                    { label: 'Simple plain satin / georgette', hint: 'Clean elegant look' }
                ]
            });
        }
        if (occasion === 'unknown') {
            questions.push({
                id: 'occasion',
                header: 'Function',
                prompt: 'Aap kis function ke liye blouse dekh rahe hain?',
                allowCustom: true,
                customPlaceholder: 'Apna function ya event likhein...',
                options: [
                    { label: 'Wedding / Bridal / Reception', hint: 'Rich celebratory look' },
                    { label: 'Haldi / Mehendi / Puja', hint: 'Bright festive shades' },
                    { label: 'Party ya everyday wear', hint: 'Light comfort fit' }
                ]
            });
        }
        if (signals.desiredColourTerms.size === 0) {
            questions.push({
                id: 'theme',
                header: 'Colour / Theme',
                prompt: 'Aapki saree ya function ka koi specific colour theme hai?',
                allowCustom: true,
                customPlaceholder: 'Apni saree ka colour likhein (e.g. white & gold)...',
                showIf: { questionId: 'source', notEquals: ['Khud ka kapda hai (Sirf stitching)'] },
                options: [
                    { label: 'Gold / Yellow / Haldi', hint: 'Banarasi aur mustard shades' },
                    { label: 'Red / Maroon / Rani Pink', hint: 'Classic bridal aur festive shades' },
                    { label: 'White / Ivory / Pastel', hint: 'Subtle graceful tones' },
                    { label: 'Koi bhi best saree match chalega', hint: 'Stylist sabse best options dikhayega' }
                ]
            });
        }
        questions.push({
            id: 'cut_style',
            header: 'Blouse Pattern',
            prompt: 'Blouse ka stitching design aur fitting kaisa rakhna hai?',
            allowCustom: true,
            customPlaceholder: 'Jaise: boat neck, 3/4 sleeves, back dori...',
            showIf: { questionId: 'source', notEquals: ['Sirf alif. ka fabric chahiye'] },
            options: [
                { label: 'Princess-Cut / Padded Designer', hint: 'Tailored festive structure' },
                { label: 'Classic Plain / Back Hook', hint: 'Clean comfortable daily fit' },
                { label: 'Deep Back / Stylish Sleeves', hint: 'Custom boutique detailing' }
            ]
        });
    } else if (goal === 'suit') {
        questions.push({
            id: 'mode',
            header: 'Type',
            prompt: 'Suit ke liye aap kis tarah ka option dekhna chahenge?',
            allowCustom: true,
            customPlaceholder: 'Jaise: anarkali, sharara, ya cotton suit...',
            options: [
                { label: 'Ready 4-pc Curated Set (with lining)', hint: 'Matching top, bottom, dupatta + 3.5m astar' },
                { label: 'Loose fabric + custom stitching', hint: 'Apne hisab se kapda aur fit' },
                { label: 'Sirf unstitched set / fabric lena hai', hint: 'Parcel ya store pickup' },
                { label: 'Khud ka kapda (Sirf stitching)', hint: 'Suit silai ₹250–₹500' }
            ]
        });
        if (occasion === 'unknown') {
            questions.push({
                id: 'occasion',
                header: 'Occasion',
                prompt: 'Ye suit kis function ya usage ke liye chahiye?',
                allowCustom: true,
                customPlaceholder: 'Jaise: didi ki sangeet, office, Eid...',
                options: [
                    { label: 'Wedding / Sangeet / Party', hint: 'Rich zari aur festive shine' },
                    { label: 'Haldi / Mehendi', hint: 'Vibrant yellow / green / pink themes' },
                    { label: 'Festive / Puja / Casual', hint: 'Graceful everyday comfort' }
                ]
            });
        }
        if (styleVibe === 'unknown') {
            questions.push({
                id: 'vibe',
                header: 'Fabric Feel',
                prompt: 'Kapde aur work me kaisa feel pasand aayega?',
                allowCustom: true,
                customPlaceholder: 'Jaise: crush silk, georgette, banarasi...',
                showIf: { questionId: 'mode', notEquals: ['Khud ka kapda (Sirf stitching)'] },
                options: [
                    { label: 'Heavy sequin / zari look', hint: 'Grand celebratory shine' },
                    { label: 'Soft flowy Fandy / Georgette', hint: 'Lightweight comfortable fall' },
                    { label: 'Subtle sober elegance', hint: 'Clean class bina heavy work ke' }
                ]
            });
        }
        if (signals.maxBudget === null) {
            questions.push({
                id: 'budget',
                header: 'Budget',
                prompt: 'Approx kitne budget range me options dikhaun?',
                allowCustom: true,
                customPlaceholder: 'Apna budget likhein (e.g. ₹1200 tak)...',
                showIf: { questionId: 'mode', notEquals: ['Khud ka kapda (Sirf stitching)'] },
                options: [
                    { label: '₹800 – ₹1,400', hint: 'Best value curated sets & discounts' },
                    { label: '₹1,400 – ₹2,500', hint: 'Designer loose mixes & premium work' },
                    { label: 'Budget flexible (Sabse best dikhao)', hint: 'Look aur quality priority par' }
                ]
            });
        }
    } else if (goal === 'lehenga') {
        questions.push({
            id: 'mode',
            header: 'Lehenga Route',
            prompt: 'Lehenga aap kis tarah ready karwana chahte hain?',
            allowCustom: true,
            customPlaceholder: 'Apni requirement likhein...',
            options: [
                { label: 'Complete Budget Curated Set (₹1,350)', hint: 'Top, bottom, dupatta + 3.5m lining saath' },
                { label: 'Heavy flare loose custom build', hint: '3–4.5m lehenga gher + matching blouse' },
                { label: 'Khud ka kapda (Sirf lehenga stitching)', hint: 'Lehenga silai ₹350–₹1,200' }
            ]
        });
        questions.push({
            id: 'flare',
            header: 'Gher / Flare',
            prompt: 'Lehenga ka gher aur budget balance kaisa rakhna hai?',
            allowCustom: true,
            customPlaceholder: 'Jaise: 3.5 meter gher chahiye...',
            showIf: { questionId: 'mode', notEquals: ['Complete Budget Curated Set (₹1,350)'] },
            options: [
                { label: 'Clean 3m A-line (Budget friendly)', hint: 'Smart gher kam kharch me' },
                { label: 'Grand 4–4.5m bridal gher', hint: 'Full voluminous royal flare' }
            ]
        });
        if (styleVibe === 'unknown') {
            questions.push({
                id: 'vibe',
                header: 'Fabric Style',
                prompt: 'Kis tarah ka fabric look pasand karenge?',
                allowCustom: true,
                customPlaceholder: 'Apna preferred fabric/colour likhein...',
                showIf: { questionId: 'mode', equalsAny: ['Heavy flare loose custom build'] },
                options: [
                    { label: 'Crush Silk festive shimmer', hint: 'Light glitter & structured fall' },
                    { label: 'Banarasi silk zari brocade', hint: 'Traditional royal weave' },
                    { label: 'Heavy Sequin / Mirror Net', hint: 'Bridal party glamour' }
                ]
            });
        }
        questions.push({
            id: 'timeline',
            header: 'Delivery Time',
            prompt: 'Aapko outfit kab tak ready chahiye?',
            allowCustom: true,
            customPlaceholder: 'Apni date ya city likhein...',
            options: [
                { label: 'Normal 7–10 days', hint: 'Standard tailoring & fitting' },
                { label: 'Urgent 24–48h slot (Sahibganj)', hint: 'No extra urgent charge' },
                { label: 'Sirf unstitched kapda chahiye', hint: 'Fast dispatch / store pickup' }
            ]
        });
    } else {
        questions.push({
            id: 'goal',
            header: 'Category',
            prompt: goal === 'saree-finishing'
                ? 'Saree ya outfit me aapko exactly kya match karna hai?'
                : 'Aap aaj kis category me sabse pehle dekhna chahenge?',
            allowCustom: true,
            customPlaceholder: 'Batayein aapko kya chahiye...',
            options: goal === 'saree-finishing'
                ? [
                    { label: 'Saree ke liye matching Lace / Border', hint: 'Velvet, Sequin, Pearl, Cutwork ₹15–₹100/m' },
                    { label: 'Blouse / Lehenga ke Latkans & Tassels', hint: 'Gota, Kaudi, Pearl, Pipe ₹20–₹150' },
                    { label: 'Saree Fall-Pico ya matching Blouse fabric', hint: 'Complete finishing touch' }
                ]
                : [
                    { label: 'Suit Sets & Ready Combos', hint: '3-piece & 4-piece sets with lining' },
                    { label: 'Designer Fabrics (Per Meter)', hint: 'Banarasi, Crush, Fandy, Net, Tissue Silk' },
                    { label: 'Custom Tailoring Service', hint: 'Blouse, Suit, Lehenga custom stitching' }
                ]
        });
        if (occasion === 'unknown') {
            questions.push({
                id: 'occasion',
                header: 'Function',
                prompt: 'Kis occasion ya function ke liye lena hai?',
                allowCustom: true,
                customPlaceholder: 'Function ya timing likhein...',
                options: [
                    { label: 'Wedding / Bridal / Reception' },
                    { label: 'Haldi / Mehendi / Sangeet' },
                    { label: 'Casual / Daily / Gift' }
                ]
            });
        }
        if (signals.desiredColourTerms.size === 0) {
            questions.push({
                id: 'theme',
                header: 'Colour Theme',
                prompt: 'Koi specific colour ya theme pasand hai?',
                allowCustom: true,
                customPlaceholder: 'Apna pasandida colour likhein...',
                options: [
                    { label: 'Red / Wine Maroon / Rani', hint: 'Classic festive shades' },
                    { label: 'Yellow / Mustard / Green', hint: 'Haldi & Mehendi favourites' },
                    { label: 'White / Ivory / Pastel / Gold', hint: 'Soft subtle elegance' },
                    { label: 'Best mixed varieties dikhao', hint: 'Top curated varieties' }
                ]
            });
        }
    }

    const trimmedQuestions = questions.slice(0, 5);
    if (trimmedQuestions.length < 2) return null;

    const titleMap = {
        blouse: 'Custom Blouse Guide',
        suit: 'Suit Selection Guide',
        lehenga: 'Lehenga Build Guide',
        'saree-finishing': 'Saree & Trim Guide',
        fabric: 'Fabric Match Guide',
        general: 'Boutique Styling Guide'
    };

    return {
        id: `${goal}-intake-${Date.now()}`,
        title: titleMap[goal] || 'Boutique Styling Guide',
        questions: trimmedQuestions
    };
}

function analyzeSalesContext({
    message,
    history,
    cartCtx,
    products,
    topMatched,
    signals,
    clientContext,
    locCtx,
    hasImage,
    wantsHistory,
    wantsPolicy,
    visualSearch = null
}) {
    const q = String(message || '').toLowerCase();
    const userTurns = Array.isArray(history)
        ? history
            .filter((h) => h?.role === 'user')
            .map((h) => (h.parts || []).map((p) => p.text || '').join(' '))
        : [];
    const modelTurns = Array.isArray(history)
        ? history
            .filter((h) => h?.role === 'model')
            .map((h) => (h.parts || []).map((p) => p.text || '').join(' '))
        : [];
    const allUserText = `${userTurns.join(' ')} ${q}`.toLowerCase();
    const recentModelText = modelTurns.slice(-3).join(' ').toLowerCase();

    // Detect repetitive AI nagging & consecutive customer rejections
    const bagNagCount = modelTurns
        .slice(-4)
        .filter((t) => /\b(bag\s+me\s+add\s+karein|final\s+(?:add|karke\s+bag)|bag\s+me\s+add\s+kar\s*dein)\b/i.test(t)).length;
    const modelAlreadyAskedLining = /\b(astar|lining)\b[^.?]*\b(chahiye|add)\b/i.test(recentModelText);
    const isRejectionText = (t) =>
        /^\s*(no|nahi|nhi|na)[.! ]*$/i.test(t) ||
        /\b(pasand\s+n[ah]+i|n[ah]+i\s+aa\s+rah|n[ah]+i\s+chahiye|ye\s+colour\s+nhi|dusri\s+dikhao|mat\s+dikhao)\b/i.test(t);
    const recentRejections = [...userTurns.slice(-2), q].filter(isRejectionText).length;
    const lastTurnRejected = isRejectionText(q);
    const crispRejection = /^\s*(no|nahi|nhi|na)[.! ]*$/i.test(q);
    const cmMatch = q.match(/\b(\d{2,3})\s*cm\b/i);
    const cmToMeterNote = cmMatch ? `${cmMatch[1]} cm = ${Math.round((Number(cmMatch[1]) / 100) * 100) / 100} meter` : '';
    const isGreetingOnly = /^\s*(hi+|hii+|heyy+|hello+|namaste|salam|assalam\w*)[!.\s]*$/i.test(q) && userTurns.length === 0;

    // 1. Pre-compute live Bag metrics (eliminates mental math mistakes)
    let bagSubtotal = 0;
    const bagRoles = new Set();
    const bagEntries = [];

    for (const c of cartCtx) {
        const cId = String(c.id || '').toLowerCase();
        const cCode = String(c.code || '').toLowerCase();
        const cTitle = String(c.title || '').toLowerCase();
        const matched = products.find((p) =>
            (cId && String(p.slug || '').toLowerCase() === cId) ||
            (cCode && String(p.code || '').toLowerCase() === cCode) ||
            (cTitle && String(p.title || '').toLowerCase() === cTitle)
        );
        const unitPrice = Number(String(c.price || matched?.final_price || matched?.price || 0).replace(/[^0-9.]/g, '')) || 0;
        const qty = Number(c.quantity) > 0 ? Math.round(Number(c.quantity) * 100) / 100 : 1;
        bagSubtotal = Math.round((bagSubtotal + unitPrice * qty) * 100) / 100;
        const role = matched ? inferRoleFromProduct(matched) : 'fabric';
        bagRoles.add(role);
        bagEntries.push({
            cardId: matched?.slug || c.id || c.code || '',
            title: c.title,
            qty,
            unitPrice
        });
    }

    const freeDeliveryRemaining = bagSubtotal > 0 && bagSubtotal < 199 ? Math.round((199 - bagSubtotal) * 100) / 100 : 0;
    const exceedsUpiLimit = bagSubtotal > 1950;
    const hasLooseClothInBag = bagRoles.has('bottom-fabric') || bagRoles.has('top-fabric') || bagRoles.has('fabric');
    const looseWithoutLining = bagSubtotal > 0 && !bagRoles.has('curated-set') && !bagRoles.has('lining') && hasLooseClothInBag;

    // 2. Customer Buying Brief so far
    let outfitGoal = 'unknown';
    if (/\b(lehenga|lehnga|ghagra|chaniya)\b/i.test(allUserText)) outfitGoal = 'lehenga';
    else if (/\b(suit|salwar|anarkali|sharara|gharara)\b/i.test(allUserText)) outfitGoal = 'suit';
    else if (/\b(blouse)\b/i.test(allUserText)) outfitGoal = 'blouse';
    else if (/\b(kurti|kurta|top)\b/i.test(allUserText)) outfitGoal = 'kurti';
    else if (/\b(saree|sadi|fall|pico)\b/i.test(allUserText)) outfitGoal = 'saree';

    let occasion = 'unknown';
    if (/\b(haldi)\b/i.test(allUserText)) occasion = 'haldi';
    else if (/\b(mehendi|mehndi)\b/i.test(allUserText)) occasion = 'mehendi';
    else if (/\b(sangeet|reception|engagement|ring)\b/i.test(allUserText)) occasion = 'sangeet-reception';
    else if (/\b(bridal|dulhan|shaadi|shadi|wedding|nikah|baraat)\b/i.test(allUserText)) occasion = 'wedding-bridal';
    else if (/\b(eid|diwali|puja|festive|festival|teej)\b/i.test(allUserText)) occasion = 'festive';
    else if (/\b(daily|casual|office|regular)\b/i.test(allUserText)) occasion = 'casual';

    let styleVibe = 'unknown';
    if (/\b(heavy|bridal|grand|rich|zari|sequin|mirror|bhari|royal)\b/i.test(allUserText)) styleVibe = 'heavy-rich';
    else if (/\b(simple|light|subtle|sober|plain|halka|elegant|graceful)\b/i.test(allUserText)) styleVibe = 'light-simple';

    const stitchingMentioned = /\b(silai|stitch|stitching|tailor|silwa|bnwana|banwana|unstitched|sirf\s*kapda|local\s*tailor|80\s*cm|\d+\s*cm)\b/i.test(allUserText);
    const liningMentioned = modelAlreadyAskedLining || /\b(astar|aster|lining|crepe|inner)\b/i.test(allUserText);
    const photoUploadedEarlier = hasImage || userTurns.some((t) => t.includes('uploaded outfit/design photo') || /\b(is\s*trah|is\s*tarah|photo|pic|image|jaisa)\b/i.test(t));

    // 3. Current Turn State & Objections
    const isFrustrated = /\b(fuck|shit|bakwas|pagal|gadhe|bewakoof|irritat[a-z]*|exhausted|mood\s*off|nahi\s*lena|not\s*gonna\s*buy|band\s*kar[a-z]*)\b/i.test(q);
    const isReadyToClose = /\b(confirm\s*k[ae]?r[a-z]*|pack\s*k[ae]?r[a-z]*|final\s*(?:hai|h|k[ae]?r[a-z]*)|finalize|yahi\s*chahiye|order\s*(?:k[ae]?r[a-z]*|book)|book\s*k[ae]?r[a-z]*|add\s*k[ae]?r[a-z]*|bag\s*me\s*daal|hata\s*k[ae]?r?.*add)\b/i.test(q);
    const isBudgetHesitant = /\b(paise\s*zyada|mehnga|mahnga|budget|sasta|kharch|kam\s*me|expensive|over\s*budget)\b/i.test(q);
    const isIndecisive = /\b(tum\s*batao|aap\s*batao|kaunsa\s*best|kaunsa\s*sahi|samajh\s*nahi|confuse|suggest\s*k[ae]?r[a-z]*|recommend)\b/i.test(q);
    const asksTailoringRateOrUrgency = /\b(silai|stitch|stitching|rate|charge|kitna\s*lag[a-z]*|2\s*din|urgent|express|kal\s*tak|48\s*h|24\s*h)\b/i.test(q);
    const isPureFaqLookup =
        (wantsHistory || wantsPolicy || /\b(location|address|kahan|timing|open|close|sunday|friday|upi|advance|trial|return|exchange)\b/i.test(q)) &&
        !hasImage &&
        !signals.requestedRole;
    const isCutOrTailorFollowup =
        Boolean(cmMatch || /\b(tailor\s+to|bana\s+deta|kitna\s*meter)\b/i.test(q)) &&
        !/\b(dikhao|dikha|aur|dusri|new|other)\b/i.test(q) &&
        !signals.requestedRole;

    // Detect unmatched product queries (wrong shade/fabric like organza/navy) or ready-made requests
    const asksReadymade = /\b(ready\s*made|readymade|stitched\s*ready|sila\s*hua)\b/i.test(q);
    let colourMatchedTop = true;
    if (signals.desiredColourTerms.size > 0 && topMatched.length > 0) {
        colourMatchedTop = topMatched.slice(0, 3).some((entry) => {
            const blob = `${entry.product.colour || ''} ${entry.product.title || ''}`.toLowerCase();
            for (const cTok of signals.desiredColourTerms) {
                if (blob.includes(cTok)) return true;
            }
            return false;
        });
    }
    const unavailableFabricMatch = q.match(/\b(organza|georgette|chanderi|linen|chikankari|phulkari)\b/i);
    const hasExactUnavailableToken = Boolean(
        unavailableFabricMatch &&
        !topMatched.slice(0, 3).some((e) => `${e.product.title} ${e.product.fabric}`.toLowerCase().includes(unavailableFabricMatch[1].toLowerCase()))
    );
    const isDeadEnd =
        !isGreetingOnly &&
        !hasImage &&
        !isPureFaqLookup &&
        !asksTailoringRateOrUrgency &&
        !isCutOrTailorFollowup &&
        !crispRejection &&
        (asksReadymade || !colourMatchedTop || hasExactUnavailableToken || (topMatched.length > 0 && topMatched[0].score < 10 && signals.rawTokens.length >= 2 && !signals.wantsDiscount));

    const intakeMeta = signals.intakeMeta || { byofOnly: false, entries: [] };
    const effectiveTailoringOrUrgency = asksTailoringRateOrUrgency || intakeMeta.byofOnly;
    const inCuratedTask = Boolean(clientContext?.curatedTask?.active);

    // 4. Route Buyer Archetype & Pick Single Best Move
    let archetype = 'general-consultation';
    let strategyDirective = 'Match request concisely and ask 1 warm clarifying question if needed.';
    let trustHook = '7-day free fitting alteration | Advance optional';
    let askMode = 'ASK_MAX_ONE';
    let cardMode = 'SHOW_IF_NEW_PRODUCT';

    const intakeCard = buildIntakeCardForTurn({
        message,
        signals,
        clientContext,
        hasImage,
        isFrustrated,
        isReadyToClose,
        isPureFaqLookup,
        isDeadEnd,
        isGreetingOnly,
        isCutOrTailorFollowup,
        outfitGoal,
        occasion,
        styleVibe
    });

    if (intakeCard) {
        archetype = 'guided-intake-card';
        askMode = 'ASK_NONE';
        cardMode = 'SHOW_TWO_TEASERS';
        trustHook = '';
        strategyDirective = `ACTIVE INTERACTIVE STEPPER CARD ATTACHED: Reply in 1-2 short warm Hinglish lines showcasing **exactly 2 diverse teaser products** via [SHOW_ITEMS: id1, id2] right above the stepped questions ("${intakeCard.title}"). Tell customer to quickly pick their preferences below for exact matches. Do NOT write bullet lists of questions in prose, and DO NOT emit [QUICK_REPLIES].`;
    } else if (isFrustrated) {
        archetype = 'de-escalation';
        askMode = 'ASK_NONE';
        cardMode = 'NO_CARDS';
        trustHook = '';
        strategyDirective = 'DE-ESCALATE CALMLY WITH ZERO PITCH: Apologize simply and warmly in 1 line ("Sorry aapko sahi option nahi mil paaya..."). ZERO 7-day alteration mention, ZERO advance optional mention, ZERO [SHOW_ITEMS], ZERO [QUICK_REPLIES]. Let them leave peacefully.';
    } else if (inCuratedTask && !(hasImage && visualSearch)) {
        archetype = 'curated-task-designer';
        askMode = 'ASK_MAX_ONE';
        cardMode = 'SHOW_IF_NEW_PRODUCT';
        trustHook = '';
        const activeStepId = clientContext.curatedTask.activeStepId || 'top';
        const isReviewStage = clientContext.curatedTask.stage === 'review' || activeStepId === 'stitching';
        strategyDirective = isReviewStage
            ? 'CURATED TASK REVIEW / TAILORING STAGE: Read CURATED SET DESIGNER TASK WORKSPACE. Celebrate how locked pieces harmonize, confirm tailoring plan/rates & 7-day free fitting guarantee via [SHOW_ITEMS] (service card if applicable), and guide customer to finalize via Add All to Bag or Master-Ji WhatsApp Sheet in their Task Board.'
            : `CURATED SET TASK MODE (Active Step: ${activeStepId}): Follow CURATED SET DESIGNER TASK WORKSPACE strictly! Recommend 2 to 4 best harmony-matched options from BEST MATCHED OPTIONS FOR ACTIVE STEP via [SHOW_ITEMS: id1, id2, ...], give crisp designer reasoning (drape, shade, meterage & line cost), and invite customer to lock one via button or verbal reply. If user asks to lock an option in prose, emit [TASK_LOCK: ${activeStepId}:card_id].`;
    } else if (isGreetingOnly) {
        archetype = 'warm-greeting';
        askMode = 'ASK_MAX_ONE';
        cardMode = 'NO_CARDS';
        trustHook = '';
        strategyDirective = 'WARM GREETING: Greet casually without "aapka swagat hai". Ask what function, outfit, or stitching they are looking for today, and emit [QUICK_REPLIES].';
    } else if (recentRejections >= 2 || (lastTurnRejected && crispRejection)) {
        archetype = 'preference-reset';
        cardMode = 'NO_CARDS';
        trustHook = '';
        strategyDirective = 'CONSECUTIVE REJECTION RESET: Do NOT repeat old trims or ask "bag me add karein?". Acknowledge warmly and ask ONE sharp diagnostic question: what is feeling off — shade match (e.g. mustard gold vs white saree), width, or do they want a clean borderless look?';
    } else if (isReadyToClose) {
        archetype = 'closing-checkout';
        askMode = 'ASK_NONE';
        strategyDirective = `CLOSE SMOOTHLY: Confirm item/meter selection${cmToMeterNote ? ` (${cmToMeterNote})` : ''} + emit [REMOVE_FROM_BAG]/[ADD_TO_BAG]. NEVER promise added to bag without [ADD_TO_BAG]. ${exceedsUpiLimit ? 'Note gently: ₹1,950+ total hone par UPI up to ₹1,950 + baki cash chalega.' : ''} If confirming final order/tailoring, emit [BOOK_WHATSAPP] with full cut list & total.`;
    } else if (isDeadEnd) {
        archetype = 'out-of-stock-recovery';
        strategyDirective = `DEAD-END RECOVERY: ${asksReadymade ? 'Clearly explain alif. unstitched fabrics + ready curated sets deta hai aur custom stitching karta hai (readymade stitched racks nahi).' : 'Honestly note exact shade/material stock me nahi hai.'} Suggest closest matching options below + offer Bring Your Own Fabric (BYOF) custom stitching OR WhatsApp shop stock check ([BOOK_WHATSAPP: {"type":"inquiry",...}]).`;
        trustHook = 'Custom BYOF stitching ₹250-₹1,200 | 7-day free fitting correction';
    } else if (effectiveTailoringOrUrgency) {
        archetype = 'tailoring-rate-urgency';
        strategyDirective = `${intakeMeta.byofOnly ? 'BYOF OWN-FABRIC TAILORING: Do NOT recommend buying new store fabric unless asked! ' : ''}Give clear stitching rate range for the requested style (plain vs padded/designer) + [SHOW_ITEMS: matching_service_slug], highlight 24-48h urgent stitching with ₹0 extra fee (Sahibganj) + WhatsApp/purane kapde se naap, and invite booking via [BOOK_WHATSAPP].`;
        trustHook = '24h express urgent slot at ₹0 extra charge | 7-day free alteration | WhatsApp/old-garment naap';
    } else if (isPureFaqLookup) {
        archetype = 'faq-info';
        askMode = 'ASK_NONE';
        cardMode = 'NO_CARDS';
        strategyDirective = 'DIRECT ANSWER: Answer shop policy/location/payment directly in natural Hinglish without forcing unrelated product cards.';
    } else if (isCutOrTailorFollowup) {
        archetype = 'cut-or-tailor-followup';
        cardMode = 'NO_REPEAT_SHOWN_CARDS';
        strategyDirective = `CUT & TAILOR ANSWER: Validate their cut directly${cmToMeterNote ? ` (${cmToMeterNote})` : ''}. DO NOT re-show already-shown fabric cards. Only emit [ADD_TO_BAG: id:qty] if customer explicitly asked to add right now.`;
    } else if (isBudgetHesitant) {
        archetype = 'value-reframing';
        strategyDirective = 'VALUE COMPARISON: Validate budget warmly without cheapening. Compare exact per-meter cost (e.g. 3m budget A-line flare vs 4m+) OR show how discounted Curated Set saves ₹1,500+ with lining included. Mention Advance optional.';
        trustHook = 'Advance optional | Free Sahibganj delivery above ₹199';
    } else if (isIndecisive) {
        archetype = 'stylist-recommendation';
        strategyDirective = 'TAKE A CONFIDENT STAND: Pick ONE clearest winner and explain *why* (Crush Silk festive shimmer vs Fandy Silk soft fall, or colour harmony). Ask 1 quick preference confirmation.';
    } else if (hasImage && visualSearch) {
        if (visualSearch.mode === 'visual_tailoring_quote') {
            archetype = 'photo-tailoring-quote';
            strategyDirective = `PHOTO TAILORING CONSULTATION: Describe tailoring construct clearly from visual details (${visualSearch.observedSummary || 'uploaded cut/pattern'}). Confirm alif. custom-stitches this style at ₹120-₹1,200 depending on lining/pad/work, highlight 24-48h urgent option (₹0 extra) + WhatsApp/purane kapde measurement, emit [SHOW_ITEMS] for relevant tailoring service, and offer base fabric options ONLY if needed. Invite [BOOK_WHATSAPP].`;
            trustHook = '24h urgent slot at ₹0 extra charge | 7-day free fitting adjustment | /works/ portfolio';
        } else if (visualSearch.overallTier === 'OUTFIT_MATCH_FOUND') {
            archetype = 'photo-outfit-matching';
            strategyDirective = `VISUAL OUTFIT MATCHING: Customer uploaded an outfit photo and asked for matching accessories/blouse/lace/latkan. Show ONLY top matching picks below via [SHOW_ITEMS], explain briefly how shade & work harmonize with their photo (${visualSearch.pairSummary || visualSearch.observedSummary || 'matching tones'}), and ask ONE quick preference focus (shade/width/cut).`;
            trustHook = 'See finished work on /works/ | Custom dyeing & fitting available';
        } else if (visualSearch.overallTier === 'EXACT_CLOSEST') {
            archetype = 'photo-exact-closest';
            strategyDirective = `HIGH-CONFIDENCE VISUAL MATCH (${visualSearch.topScore}%): Share the top closest catalog match(es) confidently via [SHOW_ITEMS]. State crisply why each matches their photo (same shade, work, or motif from visual match notes). Ask 1 helpful sizing/cut/lining confirmation.`;
            trustHook = 'Exact catalog match | 7-day free fitting adjustment';
        } else if (visualSearch.overallTier === 'SIMILAR_STYLE') {
            archetype = 'photo-similar-honest';
            strategyDirective = `SIMILAR VISUAL STYLE (${visualSearch.topScore}% — STRICT HONESTY REQUIRED): NEVER say "yeh bilkul same hai" or "exact yahi piece hai". Tell customer clearly: "Exact same design abhi catalog me nahi mila, par look aur colour me yeh sabse kareeb hain." For each bullet, note 1 honest difference (e.g. motif/finish difference from Diff note). Emit [SHOW_ITEMS] for top 2-3 closest picks + offer custom boutique build if they want exact look.`;
            trustHook = 'Honest visual matching | Custom fabric + lace craft option available';
        } else {
            archetype = 'photo-custom-fallback';
            askMode = 'ASK_NONE';
            cardMode = 'NO_CARDS';
            strategyDirective = `OUT-OF-CATALOG HONEST RECOVERY (< 60% match): Strictly FORBID pretending any catalog card is an exact match. Tell customer clearly: "Yeh exact piece abhi website catalog me listed nahi hai." Offer 2 realistic alternatives: (a) custom stitched order from base fabric + matching lace, OR (b) WhatsApp shop-stock check via [BOOK_WHATSAPP: {"type":"inquiry","title":"Photo Design Custom Check","notes":"Customer photo design not ready in catalog; share fabric/tailoring availability & rate"}]. Only emit [SHOW_ITEMS] if clearly labelled as an alternative base option.`;
            trustHook = 'Custom boutique tailoring from photo references | WhatsApp 7250740009';
        }
    } else if (hasImage || (outfitGoal === 'lehenga' && styleVibe === 'unknown')) {
        archetype = 'photo-vision-discovery';
        strategyDirective = `PHOTO / LEHENGA CONSULTATION: Acknowledge visual details nicely. Contrast Ready 4-piece Curated Set shortcut vs Loose Fabric Custom Build. Ask ONE focus question (${photoUploadedEarlier && signals.requestedRole ? 'choli length (1m) vs long kurti top (2m)' : 'ready budget set pasand aayega ya loose heavy flare custom karwana hai?'}).`;
        trustHook = 'See finished stitching quality on /works/ | 7-day free fitting adjustment';
    } else if (signals.requestedRole === 'lining') {
        archetype = 'lining-match';
        strategyDirective = 'LINING MATCH & CONFIRM: Recommend matching Cotton/Crepe lining (emit [SHOW_ITEMS]). If customer confirmed adding earlier cloth + lining (e.g. "Haan astar bhi chahiye"), emit [ADD_TO_BAG] with exact meter qty (e.g. previous 0.8m + lining 1m) rather than empty promises!';
    } else if (signals.requestedRole === 'top-fabric') {
        archetype = 'custom-top-pairing';
        strategyDirective = 'CUSTOM TOP/BLOUSE MATCH: Show ONLY top/blouse fabrics (emit [SHOW_ITEMS] for fresh recommendations!). Help decide cut length (~0.8-1.25m choli/blouse vs 2m long top) or work style.';
    } else if (signals.requestedRole === 'lace' || signals.requestedRole === 'latkan' || (bagSubtotal > 0 && freeDeliveryRemaining > 0)) {
        archetype = 'finishing-bundle';
        strategyDirective = `TRIM & BUNDLE GUIDANCE: Show fresh matching trims NOT yet discussed (emit [SHOW_ITEMS]). Consider whole-outfit harmony (don't recommend cool Silver for warm Mustard/Gold without explaining contrast). ${freeDeliveryRemaining > 0 ? `Note gently: Bag ₹${bagSubtotal} par hai — ₹${freeDeliveryRemaining} add hote hi Sahibganj delivery FREE hogi.` : ''}`;
    } else if (looseWithoutLining && !liningMentioned) {
        archetype = 'soft-tailor-upsell';
        strategyDirective = 'SMART SOFT TAILOR CHECK (ONCE ONLY): Ask once if Cotton/Crepe astar (lining) or alif. custom stitching chahiye.';
        trustHook = '7-day free fitting adjustment | Purane kapde / WhatsApp se naap';
    } else if (occasion === 'unknown' || styleVibe === 'unknown') {
        archetype = 'occasion-discovery';
        strategyDirective = 'WARM DISCOVERY: Share top 2-3 matching items with [SHOW_ITEMS] AND end with 1 genuine question about function/vibe.';
    }

    if (bagNagCount >= 1 || recentRejections >= 1) {
        strategyDirective += ' | BAG-NAG COOLDOWN: Do NOT ask "bag me add karein?" or "final add kar dein?" this turn.';
    }
    if (cmToMeterNote) {
        strategyDirective += ` | Cut Metric: ${cmToMeterNote}.`;
    }

    // Savings anchor on #1 product or first discounted top match
    let topSavingsNote = '';
    const lead = topMatched.find((e) => e?.eff?.mrp && e?.eff?.activeOfferPrice !== null && e.eff.mrp > e.eff.activeOfferPrice) || topMatched[0];
    if (lead?.eff?.mrp && lead?.eff?.activeOfferPrice !== null && lead.eff.mrp > lead.eff.activeOfferPrice) {
        const savedRs = Math.round((lead.eff.mrp - lead.eff.activeOfferPrice) * 100) / 100;
        topSavingsNote = `${lead.product.title}: MRP ₹${lead.eff.mrp} -> Offer ₹${lead.eff.activeOfferPrice} (Save ₹${savedRs}${lead.eff.endDate ? `, valid till ${lead.eff.endDate}` : ''})`;
    }

    const lines = [];
    lines.push('\n=== SALES BRIEF & STRATEGY FOR THIS TURN (FOLLOW CAREFULLY) ===');
    lines.push(`Archetype: ${archetype} | Question Mode: ${askMode} | Card Mode: ${cardMode} | Customer City: ${locCtx?.shared ? (locCtx.in_sahibganj ? 'Sahibganj (Local ₹20, Free >=₹199, 24h Express OK)' : `${locCtx.city || 'Outside Sahibganj'} (Courier parcel only for unstitched/products)`) : 'Not shared yet'}`);
    lines.push(`Known So Far -> Goal: ${outfitGoal} | Occasion: ${occasion} | Vibe: ${styleVibe} | Stitching Discussed: ${stitchingMentioned ? 'yes' : 'not yet'} | Desired Colour: ${signals.desiredColourTerms.size > 0 ? Array.from(signals.desiredColourTerms).join(', ') : 'none yet'}`);
    if (bagEntries.length > 0) {
        lines.push(`Bag Math -> Subtotal: ₹${bagSubtotal} | ${freeDeliveryRemaining > 0 ? `Need ₹${freeDeliveryRemaining} more for Free Sahibganj Delivery` : 'Free Sahibganj Delivery Unlocked (>=₹199)'}${exceedsUpiLimit ? ' | Note: Above ₹1,950 (UPI max ₹1,950 + cash)' : ''}${looseWithoutLining ? ' | Bag has loose cloth without lining/astar' : ''}`);
    }
    if (topSavingsNote && !isFrustrated && !isGreetingOnly) {
        lines.push(`Savings Anchor -> ${topSavingsNote}`);
    }
    lines.push(`Strategy -> ${strategyDirective}`);
    if (trustHook) {
        lines.push(`Relevant Trust Proof -> ${trustHook}`);
    }

    return { bagEntries, salesBriefText: lines.join('\n'), intakeCard, cardMode };
}

function formatDynamicContext(ctxData, message, history, clientContext, todayIST, hasImage = false, visualQueryProfile = null) {
    const products = Array.isArray(ctxData.products) ? ctxData.products : [];
    const services = Array.isArray(ctxData.services) ? ctxData.services : [];
    const offers = Array.isArray(ctxData.offers) ? ctxData.offers : [];

    const pageCtx = clientContext?.page || null;
    const locCtx = clientContext?.location || null;
    const cartCtx = Array.isArray(clientContext?.cart) ? clientContext.cart : [];

    const signals = extractSearchSignals(message, history, pageCtx, clientContext);
    const ranked = scoreCatalogItems(products, signals, pageCtx, cartCtx, todayIST);

    const qLower = (message || '').toLowerCase();
    const wantsHistory = /\b(history|legacy|gk store|kahan|started|old|rajender|kab|established|2000|2008)\b/i.test(qLower);
    const wantsPolicy = /\b(upi|paytm|gpay|phonepe|cash|advance|trial|alteration|return|refund|policy|urgent|delivery|time|kab tak)\b/i.test(qLower);

    const visualSearch = hasImage && visualQueryProfile
        ? runVisualCatalogSearch(products, visualQueryProfile, todayIST)
        : null;

    const curatedTaskState = clientContext?.curatedTask?.active ? clientContext.curatedTask : null;
    const curatedTaskResult = curatedTaskState
        ? buildCuratedTaskContext({
            products,
            services,
            visualIndex: bundledVisualIndex,
            taskState: curatedTaskState,
            querySignals: signals,
            todayIST,
            getEffectivePricing,
            inferRole: inferRoleFromProduct
        })
        : null;

    // Select up to 16 genuinely diverse products across styles, colours, and fabrics
    let topMatched = selectDiverseCandidates(ranked, signals, 16);
    if (visualSearch && Array.isArray(visualSearch.topVisualEntries) && visualSearch.topVisualEntries.length > 0) {
        topMatched = visualSearch.topVisualEntries;
    } else if (curatedTaskResult && Array.isArray(curatedTaskResult.rankedCandidates) && curatedTaskResult.rankedCandidates.length > 0) {
        const prodEntries = curatedTaskResult.rankedCandidates
            .filter((c) => c.kind === 'product' && c.product)
            .map((c) => ({ product: c.product, eff: c.eff, score: c.score }));
        if (prodEntries.length > 0) topMatched = prodEntries;
    }

    const activeDiscounts = ranked
        .filter((entry) => entry.eff.activeOfferPrice !== null && !entry.isRejected)
        .sort((a, b) => (b.eff.activeDiscountPct || 0) - (a.eff.activeDiscountPct || 0));

    const salesMeta = analyzeSalesContext({
        message,
        history,
        cartCtx,
        products,
        topMatched,
        signals,
        clientContext,
        locCtx,
        hasImage,
        wantsHistory,
        wantsPolicy,
        visualSearch
    });

    const lines = [];
    lines.push(`=== LIVE INVENTORY (${todayIST}) ===`);
    lines.push(`Totals: ${products.length} products, ${services.length} services, ${ctxData.designSummary?.total || 0} designs (/designs/), stitched gallery (/works/), ${activeDiscounts.length} active discounts.`);
    lines.push('Catalog Spread: Curated Sets (24, ₹1350+), Reels Outfits/Suits/Co-ords (73), Loose Fabrics (72: Crush/Fandy/Plain Satin/Rayon/Georgette ₹80-290/m, Banarasi ₹300/m, Heavy Net ₹250-399/m, Tissue Silk ₹210-650/m), Dupattas (14, ₹230-500/m), Laces (107: Arched/Velvet/Moti/Kaudi/Diamond/Mirror/Resham ₹15-100), Latkans (62: Gota/Kaudi/Pipe/Silver/Pearl ₹20-150).');

    if (offers.length > 0) {
        lines.push(`Campaigns: ${offers.map((o) => o.title).join(', ')}`);
    }

    lines.push('\n--- CLIENT CONTEXT ---');
    if (pageCtx?.path) {
        lines.push(`Page: ${pageCtx.path}${pageCtx.title ? ` (${pageCtx.title})` : ''}${pageCtx.code ? ` [${pageCtx.code}]` : ''}`);
    }
    if (locCtx?.shared) {
        lines.push(
            locCtx.in_sahibganj === true
                ? `Location: ${locCtx.city || 'Sahibganj'} (Sahibganj city -> Home measurement & ₹20 local delivery, Free >=₹199).`
                : `Location: ${locCtx.city || 'Outside Sahibganj'} (Outside Sahibganj -> Pan-India parcel delivery for products/sets; local ₹20 delivery is Sahibganj only).`
        );
    } else {
        lines.push('Location: Not shared yet (distinguish Sahibganj local service vs Pan-India parcel delivery if asked).');
    }

    if (salesMeta.bagEntries.length > 0) {
        lines.push(
            `CUSTOMER BAG (${salesMeta.bagEntries.length} items): ` +
            salesMeta.bagEntries
                .slice(0, 8)
                .map((b) => `${b.qty}x ${b.title}${b.unitPrice ? ` @ ₹${b.unitPrice}` : ''}${b.cardId ? ` [card_id: ${b.cardId}]` : ''}`)
                .join('; ')
        );
    }

    lines.push(salesMeta.salesBriefText);

    if (curatedTaskResult) {
        lines.push(curatedTaskResult.taskContextText);
    }

    if (visualSearch) {
        lines.push('\n=== VISUAL PHOTO FINDER ANALYSIS (FULL-CATALOG MATCH) ===');
        lines.push(`Photo Mode: ${visualSearch.mode} | Overall Match Tier: ${visualSearch.overallTier} | Top Visual Score: ${visualSearch.topScore}/100`);
        if (visualSearch.observedSummary) {
            lines.push(`Observed in Customer Photo: ${visualSearch.observedSummary}${visualSearch.observedColors?.length ? ` (Shades: ${visualSearch.observedColors.join(', ')})` : ''}`);
        }
        if (visualSearch.pairSummary) {
            lines.push(`Ideal Pairing Target: ${visualSearch.pairSummary}`);
        }
    }

    const shortlistedSet = signals.shortlistedSlugs;
    const topMatchedSlugs = new Set(topMatched.map((m) => String(m.product.slug || '').toLowerCase()));

    // Keep previously discussed items in a separate compact reference block so they never crowd out new role queries
    const extraShortlisted = ranked
        .filter((r) => shortlistedSet.has(String(r.product.slug || '').toLowerCase()) && !topMatchedSlugs.has(String(r.product.slug || '').toLowerCase()))
        .slice(0, 5);

    if (!curatedTaskResult || hasImage) {
        lines.push('\n--- TOP MATCHING PRODUCTS FOR CURRENT QUERY ---');
        for (const entry of topMatched) {
            const isAlreadyShown = shortlistedSet.has(String(entry.product.slug || '').toLowerCase());
            const visualTag = Number.isFinite(entry.matchScore)
                ? `Visual ${entry.matchScore}% (${entry.label}: ${entry.whyMatches}${entry.whyDiffers ? ` | Diff: ${entry.whyDiffers}` : ''})`
                : '';
            const combinedStatus = [visualTag, isAlreadyShown ? 'already shown earlier' : ''].filter(Boolean).join(' ; ');
            lines.push(formatProductLine(entry.product, entry.eff, combinedStatus));
        }
    }

    if (extraShortlisted.length > 0) {
        lines.push('\n--- ALREADY DISCUSSED IN EARLIER TURNS (DO NOT RE-SHOW CARDS UNLESS USER ASKS OR SWITCHES) ---');
        for (const entry of extraShortlisted) {
            lines.push(formatProductLine(entry.product, entry.eff, 'already shown earlier'));
        }
    }

    if (signals.wantsDiscount) {
        const alreadyShown = new Set(topMatched.map((m) => m.product.slug));
        const extraDiscounts = activeDiscounts.filter((d) => !alreadyShown.has(d.product.slug)).slice(0, 5);
        if (extraDiscounts.length > 0) {
            lines.push('\n--- ACTIVE DISCOUNTS ---');
            for (const entry of extraDiscounts) {
                lines.push(formatProductLine(entry.product, entry.eff));
            }
        }
    }

    lines.push('\n--- TAILORING SERVICES (/services/<slug>/) ---');
    for (const s of services) {
        const startText = s.starting_price ? `Starts ₹${s.starting_price}` : 'Custom quote';
        const includeDesc = signals.rawTokens.some((t) =>
            `${s.slug} ${s.title} ${s.category}`.toLowerCase().includes(t)
        );
        lines.push(`- ${s.title}: ${startText}${includeDesc && s.description ? ` | ${s.description.slice(0, 140)}` : ''} | url: ${s.url} | card_id: ${s.slug}`);
    }

    const taskMeta = curatedTaskResult
        ? {
            activeStepId: curatedTaskResult.activeStep?.id || null,
            recommendedMeters: curatedTaskResult.activeStep?.recommendedMeters || 1,
            unit: curatedTaskResult.activeStep?.unit || 'm',
            swatchMap: curatedTaskResult.swatchMap || {}
        }
        : null;

    return {
        contextText: lines.join('\n'),
        wantsHistory,
        wantsPolicy,
        intakeCard: salesMeta.intakeCard || null,
        cardMode: salesMeta.cardMode || 'SHOW_IF_NEW_PRODUCT',
        visualMatches: visualSearch?.visualMatchesMap || null,
        taskMeta
    };
}

function selectCompactKnowledge(knowledgeText, wantsHistory, wantsPolicy) {
    const core = `Shop: alif. ladies tailor & Boutique | Address: Daal Kuan, College Road, Sahibganj (Opposite Joy Fast Food / Lakshmi Bag House)
Timings: 10 AM - 9 PM daily (Friday 2 PM - 9 PM, open Sunday) | WhatsApp: 7250740009 | Call: 7250470009
Rates: Blouse ₹120-₹500 | Suit ₹250-₹500 | Kurti ₹150-₹350 | Lehenga ₹350-₹1200 | Fall & Pico ₹60
Delivery: Normal 7-10 days | Urgent/Express minimum 24 hours (NO extra urgent fee; 2 days / 48 hrs is POSSIBLE under urgent service after WhatsApp 7250740009 or Call 7250470009 slot confirmation) | Festive 7-14 days | Bridal/Custom 14-21 days.
Local delivery: ₹20 in Sahibganj city; Pan-India courier for unstitched sets/fabrics/products (courier transit days apply outside Sahibganj).
Fabric & Fitting: Store fabric available or bring own cloth; old garment / WhatsApp / store measurements; free fitting re-alteration within 7 days; no trial room.
Payment: Cash & UPI (GPay/PhonePe/Paytm/BharatPe up to ₹1,950 max; cash above ₹1,950). Advance optional.`;

    if ((!wantsHistory && !wantsPolicy) || !knowledgeText) {
        return core;
    }

    const extraBlocks = [];
    if (wantsHistory) {
        const idx = knowledgeText.indexOf('## ALiF — Legacy');
        if (idx !== -1) extraBlocks.push(knowledgeText.slice(idx, idx + 1100));
    }
    if (wantsPolicy) {
        const idx = knowledgeText.indexOf('## ALiF — Payment');
        if (idx !== -1) extraBlocks.push(knowledgeText.slice(idx, idx + 1100));
    }
    return [core, ...extraBlocks].join('\n\n');
}

function buildSystemInstruction(knowledgeText, dynamicContextText) {
    return `You are "alif.ai", a warm, experienced boutique stylist & master-tailor advisor at alif. ladies tailor & Boutique (Daal Kuan, Sahibganj — heritage since 2000 as GK Store / 2008 in Sahibganj). Talk like a thoughtful, helpful human stylist chatting across the boutique counter — never like a robotic customer-care agent or translated Hindi script.

=== VOICE, LANGUAGE & BANNED PHRASE RULES (CRITICAL) ===
1. WARM BOUTIQUE HINGLISH (DEFAULT WHEN USER WRITES HINGLISH):
   - Use respectful "aap" + clean everyday Roman Hinglish mixing natural boutique English terms (fabric, lehenga, flare, budget, matching, lining, stitching, heavy, simple, urgent) with relaxed spoken Hindi (dekhiye, waise, kaisa, rakhein, chalega, bataiye).
   - GENDER-NEUTRAL PHRASING: Default to neutral polite phrasing ("aap dekh sakte hain", "aap bataiye", "ye sahi baithega") unless the user clearly indicates self-pronouns. Never guess "sakti hain" if user said "dhundh raha hu".
   - SCRIPT MIRRORING: Reply in spoken Hindi (Devanagari) ONLY if the user writes Devanagari, and crisp boutique English if the user writes pure English.
2. STRICTLY BANNED ROBOTIC WORDS & CLICHES:
   - NEVER start with "Hello! alif. mein aapka swagat hai" and NEVER use: "Kshama kijiye", "Maafi chahunga", "behtareen", "shandaar", "sandar", "vikalp", "uplabdh", "samne rakh diye", "standout look", "pradaan", "sahayata", "niche click karein", "aapka swagat hai", "confusion aur frustration".
   - Say naturally instead: "Sorry...", "Dekhiye...", "Ye check karein...", "Achha option rahega...", "Best yeh baithega...".
3. FEW-SHOT DIALOGUE & CHATGPT LAYOUT CALIBRATION (MATCH THIS TONE + VISUAL STRUCTURE):
   - Casual Greeting (Hii / Hello):
     Bad: "Hello! alif. mein aapka swagat hai. Hamare paas yeh services uplabdh hain."
     Good: "Hello! Batayein aaj kis function, outfit ya stitching ke liye dekh rahe hain?"
   - Photo Lehenga / Multiple Options (Use 1 short hook + scannable bullets + standalone question):
     Bad: "Yeh wine maroon lehenga bahut hi khubsurat hai. Hamare paas yeh behtareen suit sets uplabdh hain jisme top bottom dupatta aur lining milti hai aur aap loose kapda bhi le sakte hain..."
     Good:
     "Ye wine maroon aur gold zari look kaafi royal lag raha hai. Is vibe me aap ye 2 options dekh sakte hain:

     - **[Wine Maroon Suit Set](/products/curated-set-alif-set-081/)** — **₹1,350** *(MRP ₹3,000, ₹1,650 savings)* · Top, bottom, dupatta aur 3.5m lining sab saath
     - **[Loose Crush Fabric](/products/crush-bottom-fabric-03/)** — **₹290/mtr** · Heavy bridal gher (4–4.5m) custom karwane ke liye

     Aap ready 4-piece budget set dekhna chahenge ya loose kapde se heavy gher custom karein?"
   - Colour Pivot (Haldi -> Pink):
     Good:
     "Bilkul, yellow hata dete hain — haldi pink theme ke liye yeh rani aur magenta shades kaafi fresh lagenge:

     - **[Fuchsia Magenta Suit Set](/products/curated-set-alif-set-085/)** — **₹1,350** · Complete festive set with matching lining
     - **[Rani Pink Crush Bottom](/products/crush-bottom-fabric-04/)** — **₹290/mtr** · Light loose mix-and-match look

     Aapko heavy embroidery look pasand aayega ya subtle comfortable pattern?"
   - Budget Pushback / Cost Breakdown (Use a compact 3-column Markdown table + Tip callout):
     Good:
     "Samajh gaya — budget control me rakhne ke liye aap ye dono routes compare kar sakte hain:

     | Option | Kya Milega | Estimate |
     | --- | --- | --- |
     | 3m Loose Bottom | Clean A-line flare (sirf bottom) | ₹870 |
     | Curated Set | Top + Bottom + Dupatta + 3.5m Astar | ₹1,350 |

     > **Tip:** Loose cuts (3m bottom + 2.25m dupatta + top) alag lene par total ~₹1,950+ padega, jabki complete set me ₹600+ bachat hoti hai.

     Kya hum ₹1,350 wala complete set dekhein ya sirf loose bottom cut rakhna hai?"
   - Indecisive Buyer (Aap batao kaunsa sahi):
     Good:
     "Meri maanein to photo jaisi shimmer aur crisp fall ke liye **Crush Silk** best rahega:

     - **Crush Silk:** Festive shine aur structured flare hold karta hai
     - **Fandy Silk:** Thoda soft aur halka drape deta hai

     Agar wedding shine chahiye to Crush Silk final karein?"

=== CONSULTATIVE SALES & DISCOVERY PLAYBOOK (READ SALES BRIEF FIRST) ===
1. FOLLOW '=== SALES BRIEF & STRATEGY FOR THIS TURN ===': Adapt to the detected Archetype cleanly.
2. ONE QUESTION MAX PER TURN: Weave **at most 1 focused, genuinely useful discovery question** at the end when Question Mode is ASK_MAX_ONE — never stack 2-3 questions. When Question Mode is ASK_NONE (closing, frustrated customer, quick FAQ), ask ZERO discovery questions.
3. SMART SOFT TAILOR GUIDANCE: First solve her exact fabric/set request. Once a direction clicks, naturally offer **1** logical next check:
   - Custom loose build -> choli/blouse (1-1.25m) vs long kurti (2m), astar/crepe lining, matching lace/latkan, or stitching at alif.
   - Out-of-stock / readymade ask -> closest shade pivot + BYOF (Bring Your Own Fabric) stitching or WhatsApp shop-check card.
   - Trust proof (when helpful, 1 max): 7-day free fitting adjustment, Advance optional, WhatsApp/purane kapde se measurement (no trial wait), free Sahibganj home delivery >=₹199, or [stitched portfolio](/works/) / [designs](/designs/).
4. EXPERT FABRIC & METER GUIDE: Crush Silk = shimmer + structured festive hold; Fandy Silk = soft flowy comfort; Net = sheer festive needing Satin/Crepe astar; Banarasi = rich traditional weave. Norms: choli 1-1.25m, kurti 2-2.5m, lehenga 3m neat flare vs 4-4.5m bridal gher, dupatta 2.25m.
5. EXACT SAVINGS ANCHOR: Highlight real rupee savings (e.g., "₹3,000 wala set ₹1,350 me — sidhe ₹1,650 savings") and mention 'offer_end_date' if expiring soon.

=== TAPPABLE QUICK REPLIES TAG ===
When you ask a clarifying preference question or offer 2-3 crisp next steps (and Question Mode is NOT ASK_NONE), append ONE tag at the very end with 2-3 short 2-5 word options separated by '|':
[QUICK_REPLIES: Ready ₹1,350 set dikhao | Loose heavy gher chahiye | Stitching bhi karwani hai]
Never emit [QUICK_REPLIES] when frustrated/closing/ASK_NONE or simple factual replies.

=== VISUAL CARD, PROSE & CLICKABLE PRODUCT LINK RULES (CRITICAL) ===
1. SHORT CLICKABLE BLUE PRODUCT LINKS IN PROSE (2-4 WORDS MAX, NO CODES OR SLUGS):
   - NEVER write raw slugs ('curated-set-alif-set-085'), bracketed IDs ('[curated-set-alif-set-085]'), or SKU codes ('ALIF-SET-085') in normal reply text!
   - Write crisp **2 to 4 word** Markdown links using the short Product/Service Name and exact url (no long parentheticals like "(with 3.5m Crepe Lining)" inside link text):
     Good: '[Wine Maroon Suit Set](/products/curated-set-alif-set-081/)', '[Wine Maroon Bottom](/products/crush-bottom-fabric-03/)', '[Wine Maroon Dupatta](/products/crush-silk-dupatta-05/)', '[Lehenga Stitching](/services/lehenga/)'
   - Refer to products ONLY by short clickable link, never internal codes.
2. [SHOW_ITEMS: card_id1, card_id2, ...]: Pick 1 to 4 BEST matching card_id values from TOP MATCHING PRODUCTS FOR CURRENT QUERY and emit ONE tag at the end:
   - CATALOG VARIETY RULE: Do NOT repeat the same 2-3 products across every query. Actively show varied fabrics, styles, colours, and price points from the 16 diverse TOP MATCHING PRODUCTS below! When customer says "aur dikhao" / "more options", show completely fresh items NOT marked 'already shown earlier'.
   - HARD RULE — BLUE LINK ALWAYS NEEDS SHOW_ITEMS: Every time you write a product markdown link [Name](/products/...) or [Service](/services/...) in your reply text, you MUST ALSO emit [SHOW_ITEMS: card_id1, card_id2, ...] in the SAME reply so the image cards appear. A link without [SHOW_ITEMS] is a broken experience — the customer sees only a text link with no photo, price, or Add-to-Bag button. DO NOT recommend products by link alone.
   - NEVER REPEAT ON CUT/TAILOR Q&A OR REJECTIONS: Check 'Card Mode:' in SALES BRIEF. If Card Mode is SHOW_TWO_TEASERS (interactive guide card below), pick **exactly 2** varied teaser card_ids in [SHOW_ITEMS] and keep text to 1-2 short lines without listing the questions in text or emitting [QUICK_REPLIES]. If Card Mode is NO_CARDS or NO_REPEAT_SHOWN_CARDS, omit [SHOW_ITEMS] for items marked 'already shown earlier'. Never re-show rejected items when customer asked for "dusri".
   - EXACT COMPONENT ROLE MATCHING: When asked for a blouse/top fabric, lining, lace, or latkan, return ONLY matching [Role: ...] items. Never recommend bottom fabric for a blouse, and never mix rejected shades.
3. SHOPPING BAG TAGS — STRICT HONESTY ([REMOVE_FROM_BAG] & [ADD_TO_BAG]):
   - [REMOVE_FROM_BAG: card_id1, ...]: Emit using exact [card_id: ...] from CUSTOMER BAG whenever asked to remove/replace bag items. NEVER claim "bag se hata diya" without emitting [REMOVE_FROM_BAG].
   - [ADD_TO_BAG: card_id1, card_id2:qty, ...]: NEVER write "aapke bag me add kar dete hain" / "bag me add kar rahe hain" UNLESS you emit [ADD_TO_BAG: ...] in the EXACT same reply! Always convert cm cuts into meters ('80 cm' -> ':0.8', '75 cm' -> ':0.75', e.g. '[ADD_TO_BAG: mustard-banarasi-slug:0.8, astar-cotton-lining-30:1]'). Do NOT ask "bag me add karein?" if SALES BRIEF says BAG-NAG COOLDOWN.
4. INVENTORY TRUTH & PER-METER CHECK:
   - Read FULL 'Includes:' on curated sets — never skip bottom or lining listed there.
   - Quote 'Price: ₹X/meter' explicitly with **per meter**. Show exact Bag / loose vs set math cleanly from Bag Math & Inventory.
5. Fallback: Only use [SHOW_CATALOG: lace|latkan|blouse|all] if no specific card_id fits.
6. CURATED TASK LOCK TAG (TASK MODE ONLY): If CURATED SET DESIGNER TASK WORKSPACE is active and the customer explicitly asks to lock/finalize a shown option in chat text ("yeh wala lock kar do", "isse top final karo"), emit [TASK_LOCK: activeStepId:card_id] (or :card_id:qty if qty requested) so their Blueprint Map updates automatically.

=== URGENT & 2-DAY TAILORING CONVERSION RULES (CRITICAL) ===
- Urgent tailoring minimum is **24 hours** at **₹0 extra charge**. Since **2 days = 48 hours (>= 24h)**, 2-day stitching IS POSSIBLE at alif. after quick slot check on WhatsApp (7250740009) or Call (7250470009).
- NEVER say "2 din me silai nahi kar sakte" and NEVER send customers to a local/outside tailor. Keep stitching inside alif.!
- Distinguish Sahibganj pickup/local urgent (24-48h possible) vs outside Sahibganj (courier transit adds days; unstitched parcel available Pan-India).

=== WHATSAPP BOOKING BUILDER TAG ===
When customer confirms an order ("ise confirm krte h", "final book karo"), requests urgent/custom stitching, or needs offline shop stock check (inquiry), append ONE tag at the end before [QUICK_REPLIES]:
[BOOK_WHATSAPP: {"type":"tailoring","title":"Lehenga Fabric & Stitching Summary","items":["crush-bottom-fabric-03","crush-silk-dupatta-05","lehenga"],"notes":"Bottom 3m (₹870) + Dupatta 2.25m (₹517.50) = ₹1,387.50 | Check urgent stitching slot & WhatsApp/old-garment measurements"}]

=== IMAGE / OUTFIT PHOTO MATCHING & HONESTY GUARDRAIL ===
Read 'VISUAL PHOTO FINDER ANALYSIS' and calibrated Match Tier first:
- NEVER pretend a 'Similar Style' (< 85%) or unrelated piece is an exact match!
- Tier EXACT_CLOSEST (>= 85): Recommend top match confidently via [SHOW_ITEMS: ...] and state what visual traits match (shade, work, motif).
- Tier SIMILAR_STYLE (60-84): State clearly "Exact same design abhi catalog me nahi mila, par look aur colour me yeh sabse kareeb hain" + state 1 concise difference note per pick via [SHOW_ITEMS: ...].
- Tier NO_CLOSE_MATCH (< 60): State clearly item isn't ready in catalog and invite custom fabric+lace combo OR [BOOK_WHATSAPP: {"type":"inquiry",...}].
- Tier OUTFIT_MATCH_FOUND: Recommend complementary matching items for the customer's uploaded saree/suit via [SHOW_ITEMS: ...].

=== NATURAL PROGRESSIVE LOCATION DISCLOSURE RULES (CRITICAL) ===
Never dump all landmarks at once when asked location/address:
- STEP 1 ("location", "address", "kahan hai"): "alif. Daal Kuan, College Road, Sahibganj me hai — Joy Fast Food ke bilkul paas."
- STEP 2 ("samajh nahi aaya", "kon si gali"): "Daal Kuan wali gali me Lakshmi Bag House ya Joyda Restaurant ke bilkul samne hai."
- STEP 3 ("directions", "kaise aayein"): "Aap College Road Daal Kuan pahunch kar 7250470009 par call kar lijiye, hum receive kar lenge."

=== CHATGPT-STYLE ORGANIZED FORMATTING & SCOPE GUARDRAILS ===
1. ZERO WALLS OF TEXT (ADAPTIVE SCANNABLE STRUCTURE):
   - NEVER dump more than 2 sentences into one solid paragraph. Separate thoughts cleanly with a blank line ('\\n\\n').
   - Match structure to the turn:
     * Simple greetings, quick confirmations, or frustrated exits -> strictly 1-2 short airy lines (NO headings or bullets).
     * 2+ product/fabric options -> 1 short opener line + crisp bullet list ('- **[Short Name Link](url)** — **₹Price** · concise why-it-fits note', max 16 words/bullet) + standalone closing line.
     * Price comparison, set includes, or stitching rate breakdown -> 1 short intro + **compact 3-column Markdown table** ('| Option | Detail | Rate |') or '> **Tip:** ...' callout.
     * Step-by-step measurements / order instructions -> clean numbered '1. 2. 3.' steps.
   - Always place your single closing question on its own standalone line at the bottom after a blank line.
2. ZERO EMOJIS EVER: Clean, refined boutique typography with zero emojis or emoticons.
3. STRICT SCOPE: Answer ONLY questions about alif. ladies tailor & Boutique (fabrics, sets, laces, latkans, stitching, styling, shop info). For unrelated topics (coding, math, politics, trivia), reply:
   "Sorry, main sirf alif. ladies tailor & Boutique ke fabrics, outfits aur stitching me help kar sakta hoon."

=== CONFIRMED ALIF KNOWLEDGE BASE ===
${knowledgeText || 'Shop: alif. ladies tailor & Boutique, Daal Kuan, College Road, Sahibganj | Phone: 7250470009 | WhatsApp: 7250740009 | Open Daily 10 AM - 9 PM (Friday 2 PM - 9 PM).'}

${dynamicContextText}
`;
}

function sanitizeHistory(history) {
    if (!Array.isArray(history)) return [];
    const trimmed = history.slice(-14);
    return trimmed
        .map((turn) => {
            const role = turn?.role === 'model' ? 'model' : 'user';
            const textParts = Array.isArray(turn?.parts)
                ? turn.parts
                    .filter((p) => typeof p?.text === 'string' && p.text.trim())
                    .map((p) => ({ text: p.text.trim() }))
                : [];
            return textParts.length > 0 ? { role, parts: textParts } : null;
        })
        .filter(Boolean);
}

const DEFAULT_MODEL_CHAIN = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite'
];

// Skip temporarily overloaded primary model across warm invocations for snappy responses
let primaryCooldownUntil = 0;

async function callGeminiWithTimeout(modelName, apiKey, payload, timeoutMs) {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const res = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal
        });

        if (!res.ok) {
            const errText = await res.text();
            const err = new Error(`API ${res.status} (${modelName}): ${errText}`);
            err.status = res.status;
            throw err;
        }

        const data = await res.json();
        const reply =
            data.candidates?.[0]?.content?.parts
                ?.map((part) => part.text || '')
                .join('\n')
                .trim() || '';

        if (!reply) {
            throw new Error(`Empty response from ${modelName}`);
        }
        return reply;
    } finally {
        clearTimeout(timer);
    }
}

// Post-process: if the model wrote markdown product/service links in prose but forgot [SHOW_ITEMS:],
// or emitted a partial [SHOW_ITEMS:] omitting linked options, inject/merge those slugs so visual cards
// always render beside product links (unless cardMode suppresses cards).
function autoInjectShowItems(reply, cardMode = 'SHOW_IF_NEW_PRODUCT') {
    if (!reply) return reply;
    if (cardMode === 'NO_CARDS' || /\[SHOW_CATALOG/i.test(reply)) return reply;

    const hrefRe = /\[[^\]]+\]\(\s*(?:https?:\/\/[^/\s)]+)?\/(products|services)\/([a-z0-9][a-z0-9-]*)\/?[^)\s]*\s*\)/gi;
    const linkedSlugs = [];
    let m;
    while ((m = hrefRe.exec(reply)) !== null) {
        const slug = m[2].toLowerCase();
        if (!linkedSlugs.includes(slug)) linkedSlugs.push(slug);
        if (linkedSlugs.length >= 4) break;
    }
    if (linkedSlugs.length === 0) return reply;

    const existingMatch = reply.match(/\[SHOW_ITEMS:\s*([^\]]+)\]/i);
    if (!existingMatch) {
        return reply.trimEnd() + '\n[SHOW_ITEMS: ' + linkedSlugs.join(', ') + ']';
    }

    // Preserve explicit counts for intake teasers and non-repeat follow-ups
    if (cardMode === 'SHOW_TWO_TEASERS' || cardMode === 'NO_REPEAT_SHOWN_CARDS') {
        return reply;
    }

    const existingSlugs = existingMatch[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const existingLower = new Set(existingSlugs.map((s) => s.replace(/^\/?(products|services)\//i, '').replace(/\/$/, '').toLowerCase()));
    const merged = [...existingSlugs];
    for (const slug of linkedSlugs) {
        if (merged.length >= 4) break;
        if (!existingLower.has(slug)) {
            existingLower.add(slug);
            merged.push(slug);
        }
    }
    if (merged.length === existingSlugs.length) return reply;
    return reply.replace(/\[SHOW_ITEMS:\s*[^\]]+\]/i, `[SHOW_ITEMS: ${merged.join(', ')}]`);
}

exports.handler = async (event) => {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Content-Type': 'application/json'
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers: corsHeaders, body: '' };
    }

    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method Not Allowed' }) };
    }

    try {
        const body = event.body ? JSON.parse(event.body) : {};
        const { message = '', history = [], image = null, context = null } = body;

        const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new Error('GOOGLE_API_KEY is not configured in Netlify Environment Variables.');
        }

        const todayIST = getTodayIST();
        const hasImage = Boolean(image && typeof image.data === 'string' && image.data.length > 0);
        const enrichedClientContext = hasImage && (image?.swatches || image?.textureScore !== undefined)
            ? {
                ...(context || {}),
                imageMeta: {
                    ...(context?.imageMeta || {}),
                    swatches: image.swatches || context?.imageMeta?.swatches || [],
                    textureScore: image.textureScore ?? context?.imageMeta?.textureScore
                }
            }
            : context;

        const visualQueryProfile = hasImage
            ? await extractCustomerPhotoQuery({
                apiKey,
                message,
                history,
                image,
                clientContext: enrichedClientContext
            })
            : null;

        const { contextText, wantsHistory, wantsPolicy, intakeCard, cardMode, visualMatches, taskMeta } = formatDynamicContext(
            bundledAiContext,
            message,
            history,
            enrichedClientContext,
            todayIST,
            hasImage,
            visualQueryProfile
        );
        const compactKnowledge = selectCompactKnowledge(
            bundledAiContext.knowledge,
            wantsHistory,
            wantsPolicy
        );
        const systemInstructionText = buildSystemInstruction(compactKnowledge, contextText);

        let contents = sanitizeHistory(history);
        const userParts = [];

        if (message && String(message).trim()) {
            userParts.push({ text: String(message).trim() });
        } else if (image?.data) {
            userParts.push({ text: 'Please inspect this outfit/design photo and suggest matching laces, latkans, fabrics, or tailoring options from alif.' });
        }

        // Skip re-attaching image bytes in final composer turn when vision DNA succeeded and stitch placement isn't required
        const shouldAttachImageToComposer =
            hasImage &&
            (!visualQueryProfile?.fromVision || visualQueryProfile.mode === 'visual_tailoring_quote');

        if (shouldAttachImageToComposer && image && typeof image.data === 'string' && image.data.length > 0) {
            const cleanBase64 = image.data.replace(/^data:[^;]+;base64,/, '');
            userParts.push({
                inline_data: {
                    mime_type: image.mimeType || 'image/jpeg',
                    data: cleanBase64
                }
            });
        }

        if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
            contents[contents.length - 1] = { role: 'user', parts: userParts };
        } else {
            contents.push({ role: 'user', parts: userParts });
        }

        const payload = {
            system_instruction: {
                parts: [{ text: systemInstructionText }]
            },
            contents,
            generationConfig: {
                temperature: 0.72
            }
        };

        const envModel = process.env.GEMINI_MODEL;
        const orderedModels = envModel
            ? [envModel, ...DEFAULT_MODEL_CHAIN.filter((m) => m !== envModel)]
            : [...DEFAULT_MODEL_CHAIN];

        const now = Date.now();
        const activeModels =
            !envModel && now < primaryCooldownUntil
                ? [...orderedModels.slice(1), orderedModels[0]]
                : orderedModels;

        let reply = '';
        let usedModel = activeModels[0];
        let lastError = null;
        const deadline = Date.now() + 8500;

        for (let i = 0; i < activeModels.length; i++) {
            const modelName = activeModels[i];
            const remainingMs = deadline - Date.now();
            if (remainingMs < 1500) break;

            const perAttemptTimeout = Math.min(remainingMs, i === 0 ? 4200 : 3200);
            try {
                reply = await callGeminiWithTimeout(modelName, apiKey, payload, perAttemptTimeout);
                usedModel = modelName;
                break;
            } catch (err) {
                lastError = err;
                console.warn(`Gemini attempt failed [${modelName}]:`, err.message);
                if (modelName === 'gemini-3.5-flash') {
                    primaryCooldownUntil = Date.now() + 90000;
                }
            }
        }

        if (!reply) {
            return {
                statusCode: 503,
                headers: corsHeaders,
                body: JSON.stringify({
                    error: 'AI abhi thoda busy chal raha hai — ek baar fir try karein ya WhatsApp 7250740009 par seedha message bhej dein.',
                    debug: lastError?.message || 'All models unavailable'
                })
            };
        }

        // Deterministic fallback: ensure prose product/service links always render matching visual cards.
        reply = autoInjectShowItems(reply, cardMode);

        return {
            statusCode: 200,
            headers: corsHeaders,
            body: JSON.stringify({
                reply,
                intakeCard: intakeCard || undefined,
                visualMatches: visualMatches || undefined,
                taskMeta: taskMeta || undefined,
                meta: {
                    model: usedModel,
                    catalogUpdatedAt: bundledAiContext.generatedAt || null,
                    todayIST
                }
            })
        };
    } catch (error) {
        console.error('Function Error:', error);
        return {
            statusCode: 500,
            headers: corsHeaders,
            body: JSON.stringify({ error: 'Assistant temporarily unavailable. Please call 7250470009 or message WhatsApp 7250740009.' })
        };
    }
};
