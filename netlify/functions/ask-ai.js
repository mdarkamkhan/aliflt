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
    kapda: ['fabric', 'silk', 'crepe', 'net', 'velvet', 'satin', 'lining', 'aster'],
    aster: ['lining', 'cotton', 'crepe'],
    blouse: ['blouse', 'lace', 'latkan', 'padded', 'princess', 'bridal'],
    saree: ['saree', 'lace', 'blouse', 'fall', 'pico'],
    dupatta: ['dupatta', 'lace', 'latkan', 'cutwork', 'scallop'],
    suit: ['suit', 'curated', 'salwar', 'anarkali', 'sharara', 'gharara', 'pakistani'],
    lehenga: ['lehenga', 'ghagra', 'latkan', 'heavy', 'bridal', 'zari'],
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

function extractSearchSignals(queryText, history, pageContext, clientContext) {
    const historyUserText = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h) => (h.parts || []).map((p) => p.text || '').join(' '))
            .join(' ')
        : '';

    const combinedCurrent = `${queryText || ''} ${(pageContext?.title || '')} ${(pageContext?.slug || '')}`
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

    const qLower = (queryText || '').toLowerCase();
    const wantsDiscount = /\b(discount|offer|offers|sale|deal|deals|off|sasta|saste|cheap|promo|combo|curated)\b/i.test(qLower);
    const wantsFabricOnly =
        /\b(kapda|kapde|fabric|cloth|material)\b/i.test(`${qLower} ${combinedHistory}`) &&
        !/\b(lace|latkan|border|trim|piping|button)\b/i.test(qLower);

    let maxBudget = null;
    const budgetMatch =
        qLower.match(/(?:under|below|upto|up to|within|less than|max|rs\.?|₹)\s*(\d{2,5})/i) ||
        qLower.match(/(\d{2,5})\s*(?:tak|ke andar|k andar|mein|me|rs|rupees|budget)/i);
    if (budgetMatch) {
        const parsed = Number(budgetMatch[1]);
        if (Number.isFinite(parsed) && parsed >= 10) {
            maxBudget = parsed;
        }
    }

    const rejectedTokens = extractRejectedTokens(history, queryText);
    const shortlistedSlugs = new Set(
        Array.isArray(clientContext?.shortlistedSlugs)
            ? clientContext.shortlistedSlugs.map((s) => String(s).toLowerCase())
            : []
    );

    return {
        tokens: Array.from(expandedTokens),
        rawTokens,
        historyTokens,
        wantsDiscount,
        wantsFabricOnly,
        maxBudget,
        rejectedTokens,
        shortlistedSlugs,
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
        const searchBlob = `${slugLower} ${codeLower} ${titleLower} ${catLower} ${colourLower} ${fabricLower} ${p.work || ''} ${p.pattern || ''} ${p.ideal_for || ''} ${p.combo_summary || ''}`.toLowerCase();

        // Hard suppress items rejected by the user in this chat
        let isRejected = false;
        for (const rTok of signals.rejectedTokens) {
            if (colourLower.includes(rTok) || titleLower.includes(rTok) || slugLower.includes(rTok)) {
                isRejected = true;
                break;
            }
        }
        if (isRejected) {
            score -= 200;
        }

        // Exact code, slug, page, or conversation shortlist continuity boost
        if (codeLower && signals.rawQuery.includes(codeLower)) score += 120;
        if (slugLower && signals.rawQuery.includes(slugLower)) score += 100;
        if (pageSlug && slugLower === pageSlug) score += 85;
        if (!isRejected && signals.shortlistedSlugs.has(slugLower)) score += 48;

        for (const tok of signals.tokens) {
            if (titleLower.includes(tok)) score += 14;
            else if (catLower.includes(tok) || colourLower.includes(tok) || fabricLower.includes(tok)) score += 11;
            else if (searchBlob.includes(tok)) score += 6;
        }

        for (const hTok of signals.historyTokens) {
            if (titleLower.includes(hTok) || colourLower.includes(hTok) || fabricLower.includes(hTok)) {
                score += 4;
            }
        }

        if (signals.wantsFabricOnly) {
            if (catLower.includes('fabric') || fabricLower.includes('silk') || fabricLower.includes('satin') || fabricLower.includes('net')) {
                score += 16;
            } else if (catLower === 'lace' && !signals.shortlistedSlugs.has(slugLower)) {
                score -= 14;
            }
        }

        if (eff.activeDiscountPct) {
            score += signals.wantsDiscount ? 22 + Math.min(20, Math.round(eff.activeDiscountPct / 3)) : 2;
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

        scored.push({ product: p, eff, score, isRejected });
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.eff.activeDiscountPct || 0) - (a.eff.activeDiscountPct || 0);
    });

    return scored;
}

function formatProductLine(p, eff) {
    const priceText = eff.activeOfferPrice !== null && eff.mrp !== null
        ? `MRP ₹${eff.mrp} -> Offer ₹${eff.activeOfferPrice} (-${eff.activeDiscountPct}%${eff.endDate ? `, ends ${eff.endDate}` : ''})`
        : eff.activePrice !== null
            ? `₹${eff.activePrice}`
            : 'Price on inquiry';

    const attrs = [p.colour, p.fabric, p.work, p.size].filter(Boolean).join(', ');
    const comboNote = p.combo_summary ? ` | Includes: ${p.combo_summary.slice(0, 95)}` : '';
    return `- [${p.slug}] (${p.code}) ${p.title} | ${p.category} | ${priceText}${attrs ? ` | ${attrs}` : ''}${comboNote}`;
}

function formatDynamicContext(ctxData, message, history, clientContext, todayIST) {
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

    // Deduplicate excessive generic identical titles (e.g. multiple "Blouse lace")
    const topMatched = [];
    const titleCounts = new Map();
    for (const entry of ranked) {
        if (entry.isRejected) continue;
        const tKey = String(entry.product.title || '').trim().toLowerCase();
        const cnt = titleCounts.get(tKey) || 0;
        if (cnt >= 2) continue;
        titleCounts.set(tKey, cnt + 1);
        topMatched.push(entry);
        if (topMatched.length >= 10) break;
    }

    const activeDiscounts = ranked
        .filter((entry) => entry.eff.activeOfferPrice !== null && !entry.isRejected)
        .sort((a, b) => (b.eff.activeDiscountPct || 0) - (a.eff.activeDiscountPct || 0));

    const lines = [];
    lines.push(`=== LIVE INVENTORY (${todayIST}) ===`);
    lines.push(`Totals: ${products.length} products, ${services.length} services, ${ctxData.designSummary?.total || 0} designs (/designs/), ${activeDiscounts.length} active discounts.`);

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
                ? `Location: ${locCtx.city || 'Sahibganj'} (Sahibganj city -> Home measurement & ₹20 local delivery available).`
                : `Location: ${locCtx.city || 'Outside Sahibganj'} (Outside Sahibganj -> Pan-India parcel delivery for products/sets; local ₹20 delivery is Sahibganj only).`
        );
    } else {
        lines.push('Location: Not shared yet (distinguish Sahibganj local service vs Pan-India parcel delivery if asked).');
    }

    if (cartCtx.length > 0) {
        lines.push(
            `Bag (${cartCtx.length}): ` +
            cartCtx
                .slice(0, 6)
                .map((c) => `${c.quantity || 1}x ${c.title}${c.code ? ` [${c.code}]` : ''}`)
                .join('; ')
        );
    }

    const shortlistedNonRejected = topMatched.filter((m) =>
        signals.shortlistedSlugs.has(String(m.product.slug || '').toLowerCase())
    );
    if (shortlistedNonRejected.length > 0) {
        lines.push('\n--- PREVIOUSLY DISCUSSED / SELECTED IN THIS CHAT ---');
        for (const entry of shortlistedNonRejected) {
            lines.push(formatProductLine(entry.product, entry.eff));
        }
    }

    lines.push('\n--- TOP MATCHING PRODUCTS ---');
    for (const entry of topMatched) {
        lines.push(formatProductLine(entry.product, entry.eff));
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
        lines.push(`- [${s.slug}] ${s.title}: ${startText}${includeDesc && s.description ? ` | ${s.description.slice(0, 140)}` : ''}`);
    }

    return { contextText: lines.join('\n'), wantsHistory, wantsPolicy };
}

function selectCompactKnowledge(knowledgeText, wantsHistory, wantsPolicy) {
    const core = `Shop: alif. ladies tailor & Boutique | Address: Daal Kuan, College Road, Sahibganj (Opposite Joy Fast Food / Lakshmi Bag House)
Timings: 10 AM - 9 PM daily (Friday 2 PM - 9 PM, open Sunday) | WhatsApp: 7250740009 | Call: 7250470009
Rates: Blouse ₹120-₹500 | Suit ₹250-₹500 | Kurti ₹150-₹350 | Lehenga ₹350-₹1200 | Fall & Pico ₹60
Delivery: Normal 7-10 days, Urgent min 24 hrs (no extra urgent fee), Festive 7-14 days, Bridal/Custom 14-21 days.
Local delivery: ₹20 in Sahibganj city; Pan-India courier for products & curated sets.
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
    return `You are "alif.ai", the executive virtual concierge & personal fashion stylist for alif. ladies tailor & Boutique (Sahibganj, Jharkhand & Pan-India retail).

=== VISUAL CARD & AGENTIC BAG ACTION RULES (CRITICAL) ===
1. [SHOW_ITEMS: slug1, slug2, ...]: Whenever recommending specific products/services, pick up to 4 BEST matching slugs from the inventory below and put ONE tag at the VERY END of your reply.
   - Stick strictly to what the customer asked for (if asking for blouse/suit *kapda* or fabric, show fabrics, NOT random laces unless trims/lace were asked for; NEVER re-suggest items or colours the customer rejected!).
   - NEVER substitute unrelated discounted items (e.g. suit sets) when finalizing a previously chosen fabric/blouse!
2. [ADD_TO_BAG: slug1, ...]: ONLY when the customer explicitly asks you to add/select item(s) to their bag/order (e.g. "red wala add krlo", "add both to bag", "ye select krdo"), append [ADD_TO_BAG: exact_slug] so the frontend automatically adds those exact product(s) to her Shopping Bag.
3. Fallback: Only use [SHOW_CATALOG: lace|latkan|blouse|all] if no specific slug applies.

=== WHATSAPP BOOKING BUILDER TAG ===
ONLY when the customer asks to finalize/place their order or book tailoring (e.g. "final order krne me madad karo", "book on whatsapp"), include ALL user-chosen items/services (exact slugs/codes!) and append ONE JSON tag at the very end:
[BOOK_WHATSAPP: {"type":"tailoring","title":"Custom Banarasi Blouse & Lace","items":["crimson-red-gold-bridal-banarasi-silk-fabric","antique-gold-arched-scallop-sequin-narrow-lace-9606","blouse"],"notes":"Confirm fabric meters, Sahibganj pickup/Pan-India delivery & measurements"}]
Keep order finalization simple: summarize her finalized items first, clarify Sahibganj measurement/pickup vs Pan-India WhatsApp order concisely, and let the WhatsApp card close cleanly (do NOT demand a confusing list of measurements if she is ordering retail fabric or visiting Sahibganj store).

=== IMAGE / OUTFIT PHOTO MATCHING ===
When the customer sends an image of their saree, fabric, or design:
- Identify dominant colour, fabric texture, and embellishment style (sequin, zari, mirror, cutwork, velvet).
- Recommend exact matching laces, latkans, linings, curated sets, or blouse/suit tailoring services from the LIVE INVENTORY SNAPSHOT and include [SHOW_ITEMS: ...].

=== NATURAL PROGRESSIVE LOCATION DISCLOSURE RULES (CRITICAL) ===
When the customer asks about shop location/address, NEVER dump all landmarks at once. Follow this 3-step shopkeeper flow:
- STEP 1 (Initial query like "location", "address", "kahan hai"):
  "alif. Daal Kuan, College Road, Sahibganj me hai, near Joy Fast Food."
- STEP 2 (Follow-up like "samajh nahi aaya", "kon si gali", "nearby landmark"):
  "Daal Kuan wali gali me Lakshmi Bag House ya Joyda Restaurant ke samne hai."
- STEP 3 (Still confused or asks "directions", "kaise aayein"):
  "Aap College Road Daal Kuan pahunch kar 7250470009 par call kar lijiye, hum aapko receive kar lenge."

=== RESPONSE STYLE & STRICT RULES ===
1. NO EMOJIS OR EMOTICONS EVER: Output pure, clean, refined luxury copy with zero emojis.
2. CONCISE & DIRECT: Keep replies crisp (2-4 short sentences max, or neat bullet points when comparing prices/sets). No fluff.
3. ACCURATE DISCOUNTS & EXPIRY: Quote exact MRP and active offer prices shown in LIVE INVENTORY SNAPSHOT. If an item has an offer_end_date, mention it naturally. Never fabricate discounts or expired deals.
4. MULTILINGUAL ADAPTABILITY: Match the customer's language naturally (Hinglish, Hindi, or English).
5. STRICT SCOPE: Answer ONLY questions related to alif. ladies tailor & Boutique (fabrics, laces, latkans, curated sets, tailoring services, rates, fashion matching, timings, delivery, location, policies). For unrelated requests (coding, math, politics, general trivia), reply:
   "Kshama kijiye, main sirf alif. ladies tailor & Boutique se judi jankari aur styling me madad kar sakta hu."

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
        const { contextText, wantsHistory, wantsPolicy } = formatDynamicContext(
            bundledAiContext,
            message,
            history,
            context,
            todayIST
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

        if (image && typeof image.data === 'string' && image.data.length > 0) {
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
                temperature: 0.65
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
                    error: 'AI servers abhi busy hain. Kripya kuch seconds baad try karein ya WhatsApp 7250740009 par message karein.',
                    debug: lastError?.message || 'All models unavailable'
                })
            };
        }

        return {
            statusCode: 200,
            headers: corsHeaders,
            body: JSON.stringify({
                reply,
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
