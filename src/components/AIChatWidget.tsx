import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  collectClientChatContext,
  addCatalogItemToBag,
  removeCatalogItemFromBag,
  openWhatsAppWithText,
  compressOutfitImage,
} from '../scripts/chatContext.js';
import {
  createNewThreadId,
  generateThreadTitle,
  getActiveThreadId,
  setActiveThreadId,
  getAllThreads,
  getThreadById,
  saveThread,
  deleteThreadById,
  groupThreadsByDate,
  buildShortlistWhatsAppMessage,
} from '../scripts/chatHistoryStore.js';
import {
  createCuratedTaskState,
  lockPartIntoTask,
  skipStepInTask,
  focusStepInTask,
  adjustLockedPartQty,
  detectHarmonyRipple,
  computeTaskTotals,
  buildMasterJiSpecWhatsApp,
  resolveStepQuantityForItem,
  resolvePartUnitLabel,
  resolveItemUnitPriceNumber,
  rebuildTaskConfiguration,
} from '../scripts/curatedTaskClient.js';
import CuratedTaskBoard, {
  CuratedBriefCard,
  type CuratedBriefSubmitPayload,
} from './CuratedTaskBoard';
import CuratedCatalogPicker from './CuratedCatalogPicker';

interface CatalogItem {
  id?: string;
  type?: string;
  title: string;
  subtitle?: string;
  category: string;
  image: string;
  price: string;
  orig_price?: string;
  offer_price?: string;
  offer_end_date?: string;
  discount_percent?: number | null;
  url: string;
  code?: string;
  colour?: string;
  fabric?: string;
  size?: string;
  role?: string;
  description?: string;
}

interface WhatsAppBooking {
  type?: string;
  title: string;
  items?: string[];
  notes?: string;
}

interface IntakeQuestionOption {
  label: string;
  hint?: string;
}

interface IntakeCondition {
  questionId: string;
  equalsAny?: string[];
  notEquals?: string[];
}

interface IntakeQuestion {
  id: string;
  header: string;
  prompt: string;
  multi?: boolean;
  allowCustom?: boolean;
  customPlaceholder?: string;
  options: IntakeQuestionOption[];
  showIf?: IntakeCondition;
}

interface IntakeCardData {
  id: string;
  title: string;
  questions: IntakeQuestion[];
}

interface IntakeAnswerPayload {
  id: string;
  header: string;
  prompt: string;
  answer: string;
}

interface VisualMatchInfo {
  tier: 'closest' | 'similar' | 'pairing' | 'custom';
  label: string;
  score?: number;
  note?: string;
}

interface TaskLockReceipt {
  stepId: string;
  stepLabel: string;
  itemTitle: string;
  qtyLabel: string;
  lineTotal: number;
}

interface Message {
  id: string;
  role: 'ai' | 'user';
  text: string;
  imagePreview?: string;
  catalog?: CatalogItem[];
  visualMatches?: Record<string, VisualMatchInfo>;
  addedItems?: string[];
  removedItems?: string[];
  quickReplies?: string[];
  booking?: WhatsAppBooking;
  intakeCard?: IntakeCardData;
  intakeStatus?: 'pending' | 'submitted' | 'dismissed';
  intakeSummary?: IntakeAnswerPayload[];
  taskReceipt?: TaskLockReceipt;
}

interface GeminiPart {
  text: string;
}

interface GeminiHistoryItem {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface StoredThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
  geminiHistory: GeminiHistoryItem[];
  shortlistedCodes?: string[];
  threadType?: 'chat' | 'curated-task';
  curatedTask?: any;
}

interface AttachedSwatch {
  r: number;
  g: number;
  b: number;
  hex: string;
  weight: number;
}

interface AttachedImage {
  mimeType: string;
  data: string;
  previewUrl: string;
  swatches?: AttachedSwatch[];
  textureScore?: number;
}

const PHOTO_INTENT_CHIPS = [
  'Bilkul aisa / similar piece chahiye',
  'Iske saath matching blouse / lace dikhao',
  'Aisa stitch karwana hai (rate batao)',
];

const PROMPT_SUGGESTIONS = [
  {
    id: 'style',
    label: 'Function / shadi ke liye outfit suggest karo',
    msg: 'Mujhe ek function ke liye outfit suggest karna hai, kya options hain?',
    icon: 'sparkles',
  },
  {
    id: 'deals',
    label: 'Best budget curated sets & active offers',
    msg: 'Abhi kaunse curated sets aur fabrics par best offer chal raha hai?',
    icon: 'tag',
  },
  {
    id: 'rates',
    label: 'Blouse & suit stitching + 24-48h urgent',
    msg: 'Blouse aur suit stitching rates kya hain, aur urgent me kab tak milta hai?',
    icon: 'scissors',
  },
  {
    id: 'laces',
    label: 'Matching laces, latkans & accessories',
    msg: 'Outfit matching ke liye laces aur latkans dikhao',
    icon: 'layers',
  },
];

function PromptIcon({ type }: { type: string }) {
  if (type === 'sparkles') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" />
        <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />
      </svg>
    );
  }
  if (type === 'tag') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
        <line x1="7" y1="7" x2="7.01" y2="7" />
      </svg>
    );
  }
  if (type === 'pin') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    );
  }
  if (type === 'scissors') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="6" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <line x1="20" y1="4" x2="8.12" y2="15.88" />
        <line x1="14.47" y1="14.48" x2="20" y2="20" />
        <line x1="8.12" y1="8.12" x2="12" y2="12" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}

function getTodayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function resolveDisplayPricing(item: CatalogItem) {
  const todayISO = getTodayLocalISO();
  const hasOfferPrice = Boolean(item.offer_price && item.orig_price && Number(item.offer_price) < Number(item.orig_price));
  const notExpired = !item.offer_end_date || item.offer_end_date.slice(0, 10) >= todayISO;
  const isActiveOffer = hasOfferPrice && notExpired;

  const displayPrice = isActiveOffer
    ? String(item.offer_price).replace(/^₹/, '')
    : String(item.orig_price || item.price || '').replace(/^₹/, '');

  const mrpPrice = isActiveOffer ? String(item.orig_price || '').replace(/^₹/, '') : '';
  const discountPct = isActiveOffer && item.discount_percent ? item.discount_percent : null;

  return { displayPrice, mrpPrice, discountPct };
}

function findCatalogMatches(rawTokenString: string, catalog: CatalogItem[], limit: number = 4): CatalogItem[] {
  if (!catalog || catalog.length === 0 || !rawTokenString) return [];
  const requestedTokens = rawTokenString
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const matched: CatalogItem[] = [];
  const seen = new Set<string>();

  for (const tok of requestedTokens) {
    const cleanTok = tok.replace(/^\/?(products|services)\//, '').replace(/\/$/, '');
    const found = catalog.find((item) => {
      const idL = (item.id || '').toLowerCase();
      const urlL = (item.url || '').toLowerCase();
      const codeL = (item.code || '').toLowerCase();
      return (
        idL === cleanTok ||
        codeL === cleanTok ||
        urlL.includes(`/${cleanTok}/`) ||
        urlL.endsWith(`/${cleanTok}`)
      );
    });
    if (found && !seen.has(found.url)) {
      seen.add(found.url);
      matched.push(found);
    }
    if (matched.length >= limit) break;
  }
  return matched;
}

function resolveBookingItemLabel(rawToken: string, catalog: CatalogItem[]): string {
  const clean = String(rawToken || '').trim();
  if (!clean) return '';
  const match = findCatalogMatches(clean, catalog, 1)[0];
  if (match) {
    const pricing = resolveDisplayPricing(match);
    const codePart = match.code ? ` [${match.code}]` : '';
    const pricePart = pricing.displayPrice ? ` (₹${pricing.displayPrice})` : '';
    return `${match.title}${codePart}${pricePart}`;
  }
  // Format friendly title if raw slug was passed when catalog isn't loaded yet
  if (/^[a-z0-9-]+$/i.test(clean) && clean.includes('-')) {
    return clean
      .replace(/-\d{4}$/, '')
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  return clean;
}

interface BagActionEntry {
  rawToken: string;
  item: CatalogItem | null;
  qty: number;
}

function compactProductLabel(rawTitle: string, rawColour?: string): string {
  const cleaned = String(rawTitle || '')
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s*-\s*\d+(?:\.\d+)?\s*(?:m|mtr|meter|meters|pc|pcs|piece)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return String(rawTitle || '').trim();
  const words = cleaned.split(/\s+/).filter((w) => w && w !== '&' && w !== '/');
  if (words.length <= 2 && rawColour) {
    const primaryColour = String(rawColour).split(/[/,]/)[0].trim();
    if (primaryColour && !cleaned.toLowerCase().includes(primaryColour.toLowerCase())) {
      return `${primaryColour} ${cleaned}`.trim();
    }
  }
  if (words.length <= 4) return cleaned;
  return `${words[0]} ${words[1]} ${words[words.length - 2]} ${words[words.length - 1]}`;
}

function isPerMeterItem(item: CatalogItem): boolean {
  const sizeOrTitle = `${item.size || ''} ${item.title || ''}`;
  return /\b(?:1\s*m(?:eter|tr)?|per\s*m(?:eter|tr)?)\b/i.test(sizeOrTitle);
}

function parseBagActionEntries(rawTokenString: string, catalog: CatalogItem[]): BagActionEntry[] {
  if (!rawTokenString) return [];
  const parts = rawTokenString
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const out: BagActionEntry[] = [];

  for (const part of parts) {
    const segs = part.split(':');
    let idTok = part;
    let qty = 1;
    if (segs.length >= 2) {
      const maybeQty = Number(segs[segs.length - 1].trim());
      if (Number.isFinite(maybeQty) && maybeQty > 0 && maybeQty <= 100) {
        qty = Math.round(maybeQty * 100) / 100;
        idTok = segs.slice(0, -1).join(':').trim();
      }
    }
    const cleanId = idTok.replace(/^\/?(products|services)\//, '').replace(/\/$/, '').trim();
    const matched = findCatalogMatches(cleanId, catalog, 1)[0] || null;
    out.push({ rawToken: cleanId || idTok, item: matched, qty });
  }
  return out;
}

function extractTagsFromReply(rawReply: string, catalog: CatalogItem[]) {
  let text = rawReply || '';
  let matchedItems: CatalogItem[] = [];
  const removedEntries: BagActionEntry[] = [];
  const addedEntries: BagActionEntry[] = [];
  const taskLockEntries: { stepId: string; item: CatalogItem | null; qty: number | null }[] = [];
  let quickReplies: string[] = [];
  let booking: WhatsAppBooking | undefined = undefined;

  // 0a. Parse [TASK_LOCK: stepId:slug[:qty]] for verbal map locking inside Curated Task mode
  for (const tlMatch of text.matchAll(/\[TASK_LOCK:\s*([^\]]+)\]/gi)) {
    const rawParts = tlMatch[1].split(':').map((s) => s.trim()).filter(Boolean);
    if (rawParts.length >= 2) {
      const stepId = rawParts[0].toLowerCase();
      const slugTok = rawParts[1];
      const parsedQty = rawParts.length >= 3 ? Number(rawParts[2]) : NaN;
      const item = findCatalogMatches(slugTok, catalog, 1)[0] || null;
      taskLockEntries.push({
        stepId,
        item,
        qty: Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : null,
      });
    }
  }
  if (/\[TASK_LOCK:/i.test(text)) {
    text = text.replace(/\[TASK_LOCK:\s*[^\]]+\]/gi, '').trim();
  }

  // 0. Parse [QUICK_REPLIES: opt1 | opt2 | opt3]
  const qrMatch = text.match(/\[QUICK_REPLIES:\s*([^\]]+)\]/i);
  if (qrMatch) {
    quickReplies = qrMatch[1]
      .split('|')
      .map((s) => s.replace(/^["'\s]+|["'\s]+$/g, '').trim())
      .filter(Boolean)
      .slice(0, 3);
    text = text.replace(/\[QUICK_REPLIES:\s*[^\]]+\]/gi, '').trim();
  }

  // 1. Parse [BOOK_WHATSAPP: {...}]
  const bookMatch = text.match(/\[BOOK_WHATSAPP:\s*(\{[\s\S]*?\})\s*\]/i);
  if (bookMatch) {
    text = text.replace(bookMatch[0], '').trim();
    try {
      const parsed = JSON.parse(bookMatch[1]);
      if (parsed && typeof parsed.title === 'string') {
        booking = {
          type: parsed.type || 'tailoring',
          title: parsed.title,
          items: Array.isArray(parsed.items) ? parsed.items.map(String) : [],
          notes: typeof parsed.notes === 'string' ? parsed.notes : '',
        };
      }
    } catch {
      // Malformed booking tag safely ignored
    }
  }

  // 2a. Parse [REMOVE_FROM_BAG: slug1, slug2, ...]
  for (const remMatch of text.matchAll(/\[REMOVE_FROM_BAG:\s*([^\]]+)\]/gi)) {
    removedEntries.push(...parseBagActionEntries(remMatch[1], catalog));
  }
  if (removedEntries.length > 0) {
    text = text.replace(/\[REMOVE_FROM_BAG:\s*[^\]]+\]/gi, '').trim();
  }

  // 2b. Parse [ADD_TO_BAG: slug1[:qty], slug2[:qty], ...]
  for (const addMatch of text.matchAll(/\[ADD_TO_BAG:\s*([^\]]+)\]/gi)) {
    for (const entry of parseBagActionEntries(addMatch[1], catalog)) {
      if (entry.item) {
        addedEntries.push(entry);
      }
    }
  }
  if (addedEntries.length > 0) {
    text = text.replace(/\[ADD_TO_BAG:\s*[^\]]+\]/gi, '').trim();
  }

  const addedCatalogItems = addedEntries
    .map((e) => e.item)
    .filter((item): item is CatalogItem => Boolean(item));

  // 3. Parse [SHOW_ITEMS: slug1, slug2, ...]
  const itemsMatch = text.match(/\[SHOW_ITEMS:\s*([^\]]+)\]/i);
  if (itemsMatch) {
    matchedItems = findCatalogMatches(itemsMatch[1], catalog, 4);
    text = text.replace(/\[SHOW_ITEMS:\s*[^\]]+\]/gi, '').trim();
  }

  // Ensure auto-added products are also surfaced cleanly if no SHOW_ITEMS tag was emitted
  if (matchedItems.length === 0 && addedCatalogItems.length > 0) {
    matchedItems = addedCatalogItems;
  }

  // 4. Fallback [SHOW_CATALOG: category]
  const catMatch = text.match(/\[SHOW_CATALOG:?\s*(\w*)\]/i);
  if (catMatch) {
    const categoryTag = (catMatch[1] || 'all').toLowerCase();
    text = text.replace(/\[SHOW_CATALOG:?\s*\w*\]/gi, '').trim();

    if (matchedItems.length === 0 && catalog.length > 0) {
      matchedItems = catalog
        .filter((item) => {
          if (categoryTag === 'all') return true;
          const c = (item.category || '').toLowerCase();
          const t = (item.title || '').toLowerCase();
          return c.includes(categoryTag) || t.includes(categoryTag);
        })
        .slice(0, 4);
    }
  }

  // 5. Defensive Sanitizer: Convert leaked [slug] or SKU codes outside existing [label](url) links without corrupting URLs
  if (text) {
    const sanitizeSegment = (seg: string): string => {
      let s = seg.replace(/\s*\(\s*(?:Code:\s*)?(ALIF-[A-Z0-9-]+)\s*\)/gi, (full, codeTok) => {
        const m = findCatalogMatches(codeTok, catalog, 1)[0];
        return m ? '' : full;
      });
      s = s.replace(/\[([a-z0-9]+-[a-z0-9-]+)\](?!\s*\()/gi, (_m, idCandidate) => {
        const cleanMatch = findCatalogMatches(idCandidate, catalog, 1)[0];
        return cleanMatch ? `[${compactProductLabel(cleanMatch.title, cleanMatch.colour)}](${cleanMatch.url})` : '';
      });
      s = s.replace(/\b(ALIF-(?:SET|LC|LT|FB|PD|DP)-\d+[A-Z0-9]*)\b/gi, (codeTok) => {
        const cleanMatch = findCatalogMatches(codeTok, catalog, 1)[0];
        return cleanMatch ? `[${compactProductLabel(cleanMatch.title, cleanMatch.colour)}](${cleanMatch.url})` : codeTok;
      });
      return s;
    };

    const existingMdLinkRe = /\[[^\]]+\]\((?:\/|https?:\/\/)[^)\s]+\)/g;
    let out = '';
    let cursor = 0;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = existingMdLinkRe.exec(text)) !== null) {
      if (linkMatch.index > cursor) {
        out += sanitizeSegment(text.slice(cursor, linkMatch.index));
      }
      out += linkMatch[0];
      cursor = existingMdLinkRe.lastIndex;
    }
    if (cursor < text.length) {
      out += sanitizeSegment(text.slice(cursor));
    }
    text = out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  if (!text && (matchedItems.length > 0 || addedEntries.length > 0 || removedEntries.length > 0 || booking)) {
    text = 'Ye check karein — aapke liye best matching options nikaale hain:';
  }

  return {
    cleanText: text,
    matchedItems: matchedItems.length > 0 ? matchedItems : undefined,
    addedEntries,
    removedEntries,
    taskLockEntries,
    quickReplies: quickReplies.length > 0 ? quickReplies : undefined,
    booking,
  };
}

function linkifyPlainSegment(
  segment: string,
  candidates: CatalogItem[],
  onNavigate: () => void,
  keyPrefix: string
): React.ReactNode[] {
  if (!segment || candidates.length === 0) {
    return [segment];
  }

  const lower = segment.toLowerCase();
  let bestIdx = -1;
  let bestItem: CatalogItem | null = null;
  let bestLen = 0;

  for (const item of candidates) {
    const title = (item.title || '').trim();
    if (title.length < 10) continue;
    const tLower = title.toLowerCase();
    const idx = lower.indexOf(tLower);
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx || (idx === bestIdx && title.length > bestLen))) {
      bestIdx = idx;
      bestItem = item;
      bestLen = title.length;
    }
  }

  if (bestIdx === -1 || !bestItem) {
    return [segment];
  }

  const before = segment.slice(0, bestIdx);
  const after = segment.slice(bestIdx + bestLen);

  return [
    ...(before ? [before] : []),
    <a
      key={`${keyPrefix}-auto-${bestIdx}`}
      href={bestItem.url}
      className="chat-inline-link"
      target="_self"
      onClick={onNavigate}
    >
      {compactProductLabel(bestItem.title, bestItem.colour)}
    </a>,
    ...linkifyPlainSegment(after, candidates, onNavigate, `${keyPrefix}-n`),
  ];
}

function renderInlineNodes(
  text: string,
  catalog: CatalogItem[],
  autoCandidates: CatalogItem[],
  onNavigate: () => void,
  keyPrefix: string
): React.ReactNode[] {
  if (!text) return [];
  const tokenRegex = /\[([^\]]+)\]\(((?:\/|https?:\/\/)[^)\s]+)\)|\*\*([^*]+?)\*\*|\*([^*\n]+?)\*/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let segCount = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const plain = text.slice(lastIndex, match.index);
      nodes.push(...linkifyPlainSegment(plain, autoCandidates, onNavigate, `${keyPrefix}-p-${segCount++}`));
    }

    if (match[1] && match[2]) {
      let label = match[1].trim();
      const href = match[2].trim();
      const isInternal = href.startsWith('/');

      // Replace SKU codes, slugs, or verbose catalog titles inside [label](url) with compact names
      if (/^(?:ALIF-[A-Z0-9-]+|[a-z0-9]+(?:-[a-z0-9]+){2,})$/i.test(label)) {
        const matched = findCatalogMatches(href, catalog, 1)[0] || findCatalogMatches(label, catalog, 1)[0];
        if (matched?.title) {
          label = compactProductLabel(matched.title, matched.colour);
        }
      } else if (isInternal && (label.length > 40 || /\([^)]*\)/.test(label) || /-\s*\d+\s*(?:m|mtr|meter)/i.test(label))) {
        label = compactProductLabel(label);
      }

      nodes.push(
        <a
          key={`${keyPrefix}-lnk-${segCount++}`}
          href={href}
          className="chat-inline-link"
          target={isInternal ? '_self' : '_blank'}
          rel={isInternal ? undefined : 'noopener noreferrer'}
          onClick={isInternal ? onNavigate : undefined}
        >
          {label}
        </a>
      );
    } else if (match[3]) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${segCount++}`}>
          {renderInlineNodes(match[3], catalog, autoCandidates, onNavigate, `${keyPrefix}-bi-${segCount}`)}
        </strong>
      );
    } else if (match[4]) {
      nodes.push(
        <em key={`${keyPrefix}-em-${segCount++}`}>
          {renderInlineNodes(match[4], catalog, autoCandidates, onNavigate, `${keyPrefix}-emi-${segCount}`)}
        </em>
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    const tail = text.slice(lastIndex);
    nodes.push(...linkifyPlainSegment(tail, autoCandidates, onNavigate, `${keyPrefix}-p-${segCount++}`));
  }

  return nodes;
}

type MarkdownBlock =
  | { type: 'hr' }
  | { type: 'heading'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; lines: string[] };

const isTableRowLine = (line: string) => /^\s*\|.+\|\s*$/.test(line);
const isTableDividerLine = (line: string) =>
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?)?\s*\|?\s*$/.test(line);
const parseTableCells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

function parseMarkdownBlocks(rawText: string): MarkdownBlock[] {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const headingMatch = line.match(/^\s{0,3}#{2,4}\s+(.+?)\s*#*$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', text: headingMatch[1] });
      i++;
      continue;
    }

    // Markdown table (requires at least 2 pipe lines; divider row is optional/skipped cleanly)
    if (isTableRowLine(line) && i + 1 < lines.length && (isTableDividerLine(lines[i + 1]) || isTableRowLine(lines[i + 1]))) {
      const headers = parseTableCells(line);
      i++;
      if (i < lines.length && isTableDividerLine(lines[i])) {
        i++;
      }
      const rows: string[][] = [];
      while (i < lines.length && isTableRowLine(lines[i])) {
        if (!isTableDividerLine(lines[i])) {
          rows.push(parseTableCells(lines[i]));
        }
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, '').trim());
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines.filter(Boolean) });
      continue;
    }

    if (/^\s*(?:[-*•])\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*(?:[-*•])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*(?:[-*•])\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
      !/^\s{0,3}#{2,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*(?:[-*•])\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !(isTableRowLine(lines[i]) && i + 1 < lines.length && (isTableDividerLine(lines[i + 1]) || isTableRowLine(lines[i + 1])))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    }
  }

  return blocks;
}

function renderFormattedAiText(
  rawText: string,
  catalog: CatalogItem[],
  msgCatalog: CatalogItem[] | undefined,
  onNavigate: () => void
): React.ReactNode {
  if (!rawText) return null;

  // Prioritize active message cards + catalog products with long unambiguous names
  const rawLower = rawText.toLowerCase();
  const seenUrls = new Set<string>();
  const autoCandidates: CatalogItem[] = [];

  for (const src of [...(msgCatalog || []), ...catalog]) {
    if (!src?.url || !src?.title) continue;
    if (seenUrls.has(src.url)) continue;
    if (rawLower.includes(src.title.toLowerCase())) {
      seenUrls.add(src.url);
      autoCandidates.push(src);
    }
  }
  autoCandidates.sort((a, b) => (b.title?.length || 0) - (a.title?.length || 0));

  const blocks = parseMarkdownBlocks(rawText);
  return blocks.map((block, bIdx) => {
    const key = `blk-${bIdx}`;
    if (block.type === 'hr') {
      return <hr key={key} className="chat-md-hr" />;
    }
    if (block.type === 'heading') {
      return (
        <h4 key={key} className="chat-md-h">
          {renderInlineNodes(block.text, catalog, autoCandidates, onNavigate, key)}
        </h4>
      );
    }
    if (block.type === 'ul') {
      return (
        <ul key={key} className="chat-md-list">
          {block.items.map((itemText, liIdx) => (
            <li key={`${key}-li-${liIdx}`}>
              {renderInlineNodes(itemText, catalog, autoCandidates, onNavigate, `${key}-li-${liIdx}`)}
            </li>
          ))}
        </ul>
      );
    }
    if (block.type === 'ol') {
      return (
        <ol key={key} className="chat-md-ol">
          {block.items.map((itemText, liIdx) => (
            <li key={`${key}-li-${liIdx}`}>
              {renderInlineNodes(itemText, catalog, autoCandidates, onNavigate, `${key}-li-${liIdx}`)}
            </li>
          ))}
        </ol>
      );
    }
    if (block.type === 'blockquote') {
      return (
        <blockquote key={key} className="chat-md-callout">
          {block.lines.map((lineText, qIdx) => (
            <React.Fragment key={`${key}-q-${qIdx}`}>
              {qIdx > 0 && <br />}
              {renderInlineNodes(lineText, catalog, autoCandidates, onNavigate, `${key}-q-${qIdx}`)}
            </React.Fragment>
          ))}
        </blockquote>
      );
    }
    if (block.type === 'table') {
      return (
        <div key={key} className="chat-md-table-wrap">
          <table className="chat-md-table">
            <thead>
              <tr>
                {block.headers.map((h, hIdx) => (
                  <th key={`${key}-h-${hIdx}`}>
                    {renderInlineNodes(h, catalog, autoCandidates, onNavigate, `${key}-h-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            {block.rows.length > 0 && (
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr key={`${key}-r-${rIdx}`}>
                    {row.map((cell, cIdx) => (
                      <td key={`${key}-c-${rIdx}-${cIdx}`}>
                        {renderInlineNodes(cell, catalog, autoCandidates, onNavigate, `${key}-c-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
      );
    }
    return (
      <p key={key} className="chat-md-p">
        {block.lines.map((lineText, pIdx) => (
          <React.Fragment key={`${key}-l-${pIdx}`}>
            {pIdx > 0 && <br />}
            {renderInlineNodes(lineText, catalog, autoCandidates, onNavigate, `${key}-l-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  });
}

function hydrateThreadCatalogPrices(msgs: Message[], liveCatalog: CatalogItem[]): Message[] {
  if (!liveCatalog || liveCatalog.length === 0) return msgs;
  const byUrl = new Map<string, CatalogItem>();
  const byCode = new Map<string, CatalogItem>();
  for (const item of liveCatalog) {
    if (item.url) byUrl.set(item.url, item);
    if (item.code) byCode.set(item.code.toLowerCase(), item);
  }

  return msgs.map((msg) => {
    if (!Array.isArray(msg.catalog) || msg.catalog.length === 0) return msg;
    const updated = msg.catalog.map((oldItem) => {
      const live =
        (oldItem.url && byUrl.get(oldItem.url)) ||
        (oldItem.code && byCode.get(oldItem.code.toLowerCase()));
      return live || oldItem;
    });
    return { ...msg, catalog: updated };
  });
}

function getVisibleIntakeQuestions(
  questions: IntakeQuestion[],
  answers: Record<string, string>
): IntakeQuestion[] {
  return questions.filter((q) => {
    if (!q.showIf) return true;
    const parentVal = answers[q.showIf.questionId];
    if (!parentVal) return true;
    if (Array.isArray(q.showIf.equalsAny) && q.showIf.equalsAny.length > 0) {
      return q.showIf.equalsAny.includes(parentVal);
    }
    if (Array.isArray(q.showIf.notEquals) && q.showIf.notEquals.length > 0) {
      return !q.showIf.notEquals.includes(parentVal);
    }
    return true;
  });
}

function IntakeWizardCard({
  card,
  status,
  savedSummary,
  disabled,
  onSubmit,
  onSkip,
}: {
  card: IntakeCardData;
  status?: 'pending' | 'submitted' | 'dismissed';
  savedSummary?: IntakeAnswerPayload[];
  disabled?: boolean;
  onSubmit: (answers: IntakeAnswerPayload[]) => void;
  onSkip: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [customOpen, setCustomOpen] = useState<Record<string, boolean>>({});
  const [customInput, setCustomInput] = useState<Record<string, string>>({});

  if (status === 'submitted' && Array.isArray(savedSummary) && savedSummary.length > 0) {
    return (
      <div className="chat-intake-receipt">
        <div className="chat-intake-receipt-title">{card.title}</div>
        <div className="chat-intake-receipt-items">
          {savedSummary.map((entry) => (
            <span key={entry.id} className="chat-intake-receipt-line">
              <strong>{entry.header}:</strong> {entry.answer}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (status === 'dismissed') {
    return (
      <div className="chat-intake-skipped">
        {card.title} skipped — aap apni pasand seedha type kar sakte hain.
      </div>
    );
  }

  const visibleQuestions = getVisibleIntakeQuestions(card.questions, draftAnswers);
  if (visibleQuestions.length === 0) return null;

  const safeIdx = Math.min(stepIdx, visibleQuestions.length - 1);
  const activeQ = visibleQuestions[safeIdx];
  const currentVal = draftAnswers[activeQ.id] || '';
  const isCustomOpen = Boolean(customOpen[activeQ.id]);
  const isLastStep = safeIdx >= visibleQuestions.length - 1;

  const finalizeAnswers = (nextAnswers: Record<string, string>) => {
    const finalQs = getVisibleIntakeQuestions(card.questions, nextAnswers);
    const payload: IntakeAnswerPayload[] = finalQs
      .map((q) => ({
        id: q.id,
        header: q.header,
        prompt: q.prompt,
        answer: (nextAnswers[q.id] || '').trim(),
      }))
      .filter((x) => Boolean(x.answer));
    if (payload.length > 0) {
      onSubmit(payload);
    }
  };

  const commitStepValue = (val: string) => {
    if (disabled) return;
    const clean = val.trim();
    if (!clean) return;
    const nextAnswers = { ...draftAnswers, [activeQ.id]: clean };
    setDraftAnswers(nextAnswers);

    const nextVisible = getVisibleIntakeQuestions(card.questions, nextAnswers);
    const curPos = nextVisible.findIndex((q) => q.id === activeQ.id);
    const nextIdx = curPos !== -1 ? curPos + 1 : safeIdx + 1;

    setTimeout(() => {
      if (nextIdx < nextVisible.length) {
        setStepIdx(nextIdx);
      } else {
        finalizeAnswers(nextAnswers);
      }
    }, 150);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = (customInput[activeQ.id] || '').trim();
    if (!val || disabled) return;
    commitStepValue(val);
  };

  return (
    <div className="chat-intake-card" aria-label={card.title}>
      <div className="chat-intake-head">
        <div className="chat-intake-head-meta">
          <span className="chat-intake-title">{card.title}</span>
          <span className="chat-intake-step-badge">
            Step {safeIdx + 1} of {visibleQuestions.length}
          </span>
        </div>
        <button
          type="button"
          className="chat-intake-skip-btn"
          onClick={onSkip}
          disabled={disabled}
        >
          Skip
        </button>
      </div>

      <div className="chat-intake-progress" aria-hidden="true">
        {visibleQuestions.map((q, idx) => (
          <span
            key={q.id}
            className={`chat-intake-seg ${idx < safeIdx ? 'is-done' : idx === safeIdx ? 'is-active' : ''}`}
          />
        ))}
      </div>

      <div className="chat-intake-prompt">{activeQ.prompt}</div>

      <div className="chat-intake-options" role="radiogroup" aria-label={activeQ.header}>
        {activeQ.options.map((opt) => {
          const isSelected = currentVal === opt.label;
          return (
            <button
              key={opt.label}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`chat-intake-opt-row ${isSelected ? 'is-selected' : ''}`}
              onClick={() => {
                setCustomOpen((prev) => ({ ...prev, [activeQ.id]: false }));
                commitStepValue(opt.label);
              }}
              disabled={disabled}
            >
              <span className="chat-intake-radio" aria-hidden="true">
                {isSelected && <span className="chat-intake-radio-dot" />}
              </span>
              <span className="chat-intake-opt-text">
                <span className="chat-intake-opt-label">{opt.label}</span>
                {opt.hint && <span className="chat-intake-opt-hint">{opt.hint}</span>}
              </span>
            </button>
          );
        })}

        {activeQ.allowCustom !== false && (
          <div className="chat-intake-custom-wrap">
            {!isCustomOpen ? (
              <button
                type="button"
                className="chat-intake-opt-row chat-intake-custom-trigger"
                onClick={() => setCustomOpen((prev) => ({ ...prev, [activeQ.id]: true }))}
                disabled={disabled}
              >
                <span className="chat-intake-radio" aria-hidden="true" />
                <span className="chat-intake-opt-text">
                  <span className="chat-intake-opt-label">Kuch aur / Apna detail likhein...</span>
                  {activeQ.customPlaceholder && (
                    <span className="chat-intake-opt-hint">{activeQ.customPlaceholder}</span>
                  )}
                </span>
              </button>
            ) : (
              <form className="chat-intake-custom-form" onSubmit={handleCustomSubmit}>
                <input
                  type="text"
                  className="chat-intake-custom-input"
                  value={customInput[activeQ.id] || ''}
                  onChange={(e) => setCustomInput((prev) => ({ ...prev, [activeQ.id]: e.target.value }))}
                  placeholder={activeQ.customPlaceholder || 'Apni preference yahan likhein...'}
                  autoFocus
                  disabled={disabled}
                />
                <button
                  type="submit"
                  className="chat-intake-custom-go"
                  disabled={disabled || !(customInput[activeQ.id] || '').trim()}
                >
                  {isLastStep ? 'See Matches' : 'Next'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {safeIdx > 0 && (
        <div className="chat-intake-foot">
          <button
            type="button"
            className="chat-intake-back-btn"
            onClick={() => setStepIdx((prev) => Math.max(0, prev - 1))}
            disabled={disabled}
          >
            Back
          </button>
        </div>
      )}
    </div>
  );
}

export default function AIChatWidget({
  initialOpen = false,
  initialMessage = '',
  isPageMode = false,
  initialStudioMode = false,
}: {
  initialOpen?: boolean;
  initialMessage?: string;
  isPageMode?: boolean;
  initialStudioMode?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(isPageMode ? true : initialOpen);
  const [isHiddenOnChatRoute, setIsHiddenOnChatRoute] = useState(() =>
    typeof window !== 'undefined' &&
    !isPageMode &&
    (window.location.pathname.startsWith('/chat') || window.location.pathname.startsWith('/build'))
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showQuickDrawer, setShowQuickDrawer] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [threads, setThreads] = useState<StoredThread[]>([]);
  const [activeThreadId, setActiveThreadIdState] = useState<string | null>(null);
  const [searchCatalog, setSearchCatalog] = useState<CatalogItem[]>([]);
  const [pendingImage, setPendingImage] = useState<AttachedImage | null>(null);
  const [addedFeedbackMap, setAddedFeedbackMap] = useState<Record<string, boolean>>({});
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [curatedTask, setCuratedTask] = useState<any>(() =>
    initialStudioMode
      ? createCuratedTaskState({ occasion: 'festive', silhouette: 'salwar-suit', flairLevel: 'standard' })
      : null
  );
  const [studioView, setStudioView] = useState<'catalog' | 'copilot'>('catalog');
  const [studioBannerMsg, setStudioBannerMsg] = useState('');
  const [showTaskBriefSetup, setShowTaskBriefSetup] = useState(false);
  const [isTaskDrawerOpen, setIsTaskDrawerOpen] = useState(false);
  const [taskSwatchMap, setTaskSwatchMap] = useState<Record<string, string[]>>({});
  const [taskBagFeedback, setTaskBagFeedback] = useState('');

  const historyRef = useRef<GeminiHistoryItem[]>([]);
  const threadMetaRef = useRef<{ id: string; createdAt: number; title: string } | null>(null);
  const curatedTaskRef = useRef<any>(null);
  curatedTaskRef.current = curatedTask;
  const studioBannerTimerRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const isFetchingCatalogRef = useRef(false);

  const syncFloatingOpenState = (nextOpen: boolean) => {
    if (isPageMode) return;
    setIsOpen(nextOpen);
    try {
      if (nextOpen) {
        sessionStorage.setItem('alif_chat_open', '1');
      } else {
        sessionStorage.removeItem('alif_chat_open');
      }
    } catch {
      // Ignore sessionStorage errors
    }
  };

  const loadCatalog = () => {
    if (searchCatalog.length > 0 || isFetchingCatalogRef.current) return;
    isFetchingCatalogRef.current = true;
    fetch('/search.json')
      .then((res) => res.json())
      .then((data: CatalogItem[]) => {
        setSearchCatalog(data);
        setMessages((prev) => hydrateThreadCatalogPrices(prev, data));
      })
      .catch((err) => {
        isFetchingCatalogRef.current = false;
        console.warn('Could not load catalog index:', err);
      });
  };

  const refreshThreadsList = async () => {
    const list = await getAllThreads();
    setThreads(list);
  };

  // Restore last active conversation on mount & check browser Voice Speech support
  useEffect(() => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      setSpeechSupported(true);
    }

    if (!initialMessage) {
      const savedId = getActiveThreadId();
      if (savedId) {
        getThreadById(savedId).then((thr: StoredThread | null) => {
          if (!thr) return;
          if (initialStudioMode && !thr.curatedTask?.active) return;
          if ((Array.isArray(thr.messages) && thr.messages.length > 0) || thr.curatedTask?.active) {
            threadMetaRef.current = {
              id: thr.id,
              createdAt: thr.createdAt,
              title: thr.title,
            };
            setActiveThreadIdState(thr.id);
            setMessages(Array.isArray(thr.messages) ? thr.messages : []);
            historyRef.current = Array.isArray(thr.geminiHistory) ? thr.geminiHistory : [];
            if (thr.curatedTask?.active) {
              setCuratedTask(thr.curatedTask);
              curatedTaskRef.current = thr.curatedTask;
              setStudioView('catalog');
            }
          }
        });
      }
    }
    refreshThreadsList();
  }, []);

  // Automatically close floating modal when navigating to a product/service or /chat/ page
  useEffect(() => {
    if (isPageMode) return;

    const handleBeforePrep = () => {
      syncFloatingOpenState(false);
      setShowHistoryDrawer(false);
      setShowQuickDrawer(false);
      setShowPlusMenu(false);
    };

    const handlePageLoad = () => {
      const onChatPage =
        window.location.pathname.startsWith('/chat') ||
        window.location.pathname.startsWith('/build');
      setIsHiddenOnChatRoute(onChatPage);
      if (onChatPage) {
        syncFloatingOpenState(false);
      }
    };

    document.addEventListener('astro:before-preparation', handleBeforePrep);
    document.addEventListener('astro:page-load', handlePageLoad);
    return () => {
      document.removeEventListener('astro:before-preparation', handleBeforePrep);
      document.removeEventListener('astro:page-load', handlePageLoad);
    };
  }, [isPageMode]);

  useEffect(() => {
    if (isOpen || isPageMode) {
      loadCatalog();
      refreshThreadsList();
    }
  }, [isOpen, isPageMode]);

  useEffect(() => {
    if (!isPageMode && isOpen) {
      document.body.classList.add('chat-active');
      setTimeout(() => inputRef.current?.focus(), 150);
    } else {
      document.body.classList.remove('chat-active');
      if (!isPageMode) {
        setShowQuickDrawer(false);
        setShowPlusMenu(false);
        setShowHistoryDrawer(false);
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        if (showHistoryDrawer) {
          setShowHistoryDrawer(false);
        } else if (!isPageMode) {
          syncFloatingOpenState(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('chat-active');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isPageMode, showHistoryDrawer]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const persistThreadState = async (
    updatedMessages: Message[],
    updatedHistory: GeminiHistoryItem[],
    firstQueryText: string,
    hadImage: boolean,
    taskOverride?: any
  ) => {
    const activeTask = taskOverride !== undefined ? taskOverride : curatedTaskRef.current;
    if (updatedMessages.length === 0 && !activeTask?.active) return;

    const now = Date.now();
    const taskTitle = activeTask?.active
      ? `${activeTask.silhouetteLabel || 'Curated Set'} — ${activeTask.occasionLabel || 'Build'}`
      : null;

    if (!threadMetaRef.current) {
      const newId = createNewThreadId();
      threadMetaRef.current = {
        id: newId,
        createdAt: now,
        title: taskTitle || generateThreadTitle(firstQueryText, hadImage),
      };
      setActiveThreadId(newId);
      setActiveThreadIdState(newId);
    } else if (taskTitle && activeTask?.active) {
      threadMetaRef.current.title = taskTitle;
    }

    const shortlistedCodes: string[] = [];
    for (const m of updatedMessages) {
      if (Array.isArray(m.catalog)) {
        for (const item of m.catalog) {
          if (item.code && !shortlistedCodes.includes(item.code)) {
            shortlistedCodes.push(item.code);
          }
        }
      }
    }

    // Store lightweight copy in IndexedDB without holding giant raw base64 beyond preview
    await saveThread({
      id: threadMetaRef.current.id,
      title: threadMetaRef.current.title,
      createdAt: threadMetaRef.current.createdAt,
      updatedAt: now,
      messages: updatedMessages,
      geminiHistory: updatedHistory.slice(-14),
      shortlistedCodes,
      threadType: activeTask?.active ? 'curated-task' : 'chat',
      curatedTask: activeTask || undefined,
    });
    refreshThreadsList();
  };

  const handleOpen = (e?: React.MouseEvent) => {
    if ((window as any).__alifSuppressChatClick) {
      e?.preventDefault();
      return;
    }
    syncFloatingOpenState(true);
  };

  const handleClose = () => syncFloatingOpenState(false);

  const handleResetChat = () => {
    setMessages([]);
    historyRef.current = [];
    threadMetaRef.current = null;
    setActiveThreadId(null);
    setActiveThreadIdState(null);
    setPendingImage(null);
    setCuratedTask(null);
    curatedTaskRef.current = null;
    setShowTaskBriefSetup(false);
    setIsTaskDrawerOpen(false);
    setTaskBagFeedback('');
    setShowQuickDrawer(false);
    setShowPlusMenu(false);
    setShowHistoryDrawer(false);
    setTimeout(() => inputRef.current?.focus(), 80);
  };

  const handleResumeThread = (thr: StoredThread) => {
    threadMetaRef.current = {
      id: thr.id,
      createdAt: thr.createdAt,
      title: thr.title,
    };
    setActiveThreadId(thr.id);
    setActiveThreadIdState(thr.id);
    const refreshedMsgs = hydrateThreadCatalogPrices(thr.messages || [], searchCatalog);
    setMessages(refreshedMsgs);
    historyRef.current = Array.isArray(thr.geminiHistory) ? thr.geminiHistory : [];
    const restoredTask = thr.curatedTask?.active ? thr.curatedTask : null;
    setCuratedTask(restoredTask);
    curatedTaskRef.current = restoredTask;
    setStudioView('catalog');
    setStudioBannerMsg('');
    setShowTaskBriefSetup(false);
    setIsTaskDrawerOpen(false);
    setShowHistoryDrawer(false);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const handleDeleteThread = async (e: React.MouseEvent, threadId: string) => {
    e.stopPropagation();
    await deleteThreadById(threadId);
    if (threadMetaRef.current?.id === threadId) {
      handleResetChat();
    }
    refreshThreadsList();
  };

  const sendMessage = async (
    rawText: string,
    intakeAnswersPayload?: IntakeAnswerPayload[],
    messagesOverride?: Message[],
    taskOverride?: any
  ) => {
    const text = rawText.trim();
    const attached = pendingImage;
    // Block blind photo-only sends to save model cost and ensure clear shopping vs matching intent
    if (!text || (attached && text.length < 2) || isLoading) return;

    const activeTaskForTurn = taskOverride !== undefined ? taskOverride : curatedTaskRef.current;

    setShowQuickDrawer(false);
    setShowPlusMenu(false);
    setShowTaskBriefSetup(false);
    setPendingImage(null);

    const activeMsgs = messagesOverride || messages;
    const userMsgId = 'msg-' + Date.now();
    const displayUserText = text || 'Matching outfit/design suggestions for this photo';
    const nextUserMsg: Message = {
      id: userMsgId,
      role: 'user',
      text: displayUserText,
      imagePreview: attached?.previewUrl,
    };

    const nextMessages = [...activeMsgs, nextUserMsg];
    setMessages(nextMessages);

    const historyText = text || '[Uploaded outfit/design photo for boutique styling match]';
    const nextHistory: GeminiHistoryItem[] = [
      ...historyRef.current,
      { role: 'user', parts: [{ text: historyText }] },
    ];
    historyRef.current = nextHistory;

    setInput('');
    setIsLoading(true);

    const baseContext = collectClientChatContext();
    const shortlistedSlugs: string[] = [];
    for (const m of activeMsgs) {
      if (Array.isArray(m.catalog)) {
        for (const item of m.catalog) {
          const slug =
            item.id ||
            (item.url ? item.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
          if (slug && !shortlistedSlugs.includes(slug)) {
            shortlistedSlugs.push(slug);
          }
        }
      }
    }
    const clientContext = {
      ...baseContext,
      shortlistedSlugs: shortlistedSlugs.slice(-24),
      intakeCompleted:
        Boolean(intakeAnswersPayload && intakeAnswersPayload.length > 0) ||
        activeMsgs.some((m) => m.intakeStatus === 'submitted'),
      intakeDismissed: activeMsgs.some((m) => m.intakeStatus === 'dismissed'),
      ...(intakeAnswersPayload && intakeAnswersPayload.length > 0
        ? { intakeAnswers: intakeAnswersPayload }
        : {}),
      ...(activeTaskForTurn?.active ? { curatedTask: activeTaskForTurn } : {}),
    };

    try {
      const response = await fetch('/.netlify/functions/ask-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: nextHistory,
          image: attached
            ? {
                mimeType: attached.mimeType,
                data: attached.data,
                ...(attached.swatches ? { swatches: attached.swatches } : {}),
                ...(attached.textureScore !== undefined ? { textureScore: attached.textureScore } : {}),
              }
            : null,
          context: clientContext,
        }),
      });

      const rawText = await response.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }

      if (response.ok && typeof data.reply === 'string') {
        const { cleanText, matchedItems, addedEntries, removedEntries, taskLockEntries, quickReplies, booking } = extractTagsFromReply(
          data.reply || '',
          searchCatalog
        );

        let updatedTaskFromTurn = activeTaskForTurn;
        if (data.taskMeta?.swatchMap && typeof data.taskMeta.swatchMap === 'object') {
          setTaskSwatchMap((prev) => ({ ...prev, ...data.taskMeta.swatchMap }));
        }

        let verbalLockReceipt: TaskLockReceipt | undefined = undefined;
        if (updatedTaskFromTurn?.active && taskLockEntries.length > 0) {
          for (const tl of taskLockEntries) {
            if (!tl.item) continue;
            const targetStep =
              updatedTaskFromTurn.steps.find((s: any) => s.id === tl.stepId) ||
              updatedTaskFromTurn.steps.find((s: any) => s.id === updatedTaskFromTurn.activeStepId);
            if (!targetStep) continue;
            const itemSlug =
              tl.item.id ||
              (tl.item.url ? tl.item.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
            const swatches = data.taskMeta?.swatchMap?.[itemSlug] || taskSwatchMap[itemSlug] || [];
            updatedTaskFromTurn = lockPartIntoTask(updatedTaskFromTurn, targetStep.id, tl.item, tl.qty, swatches);
            const lockedPart = updatedTaskFromTurn.lockedParts?.[targetStep.id];
            if (lockedPart) {
              verbalLockReceipt = {
                stepId: targetStep.id,
                stepLabel: targetStep.label,
                itemTitle: lockedPart.title,
                qtyLabel: lockedPart.unit === 'service' ? 'Tailoring' : `${lockedPart.qty}${lockedPart.unit}`,
                lineTotal: lockedPart.lineTotal,
              };
            }
          }
          setCuratedTask(updatedTaskFromTurn);
          curatedTaskRef.current = updatedTaskFromTurn;
        }

        const removedNames: string[] = [];
        const feedbackUpdates: Record<string, boolean> = {};

        if (removedEntries.length > 0) {
          for (const remEntry of removedEntries) {
            const removedTitle = removeCatalogItemFromBag(remEntry.item || remEntry.rawToken);
            if (removedTitle) {
              removedNames.push(compactProductLabel(removedTitle));
              if (remEntry.item) {
                feedbackUpdates[remEntry.item.url || remEntry.item.title] = false;
              }
            }
          }
        }

        const autoAddedNames: string[] = [];
        if (addedEntries.length > 0) {
          for (const { item: itemToAdd, qty } of addedEntries) {
            if (!itemToAdd) continue;
            const pricing = resolveDisplayPricing(itemToAdd);
            const ok = addCatalogItemToBag(
              {
                ...itemToAdd,
                price: pricing.displayPrice || itemToAdd.price,
              },
              qty
            );
            if (ok) {
              const unitSuffix = isPerMeterItem(itemToAdd) ? 'm' : 'x';
              const shortTitle = compactProductLabel(itemToAdd.title);
              autoAddedNames.push(qty !== 1 ? `${shortTitle} (${qty}${unitSuffix})` : shortTitle);
              feedbackUpdates[itemToAdd.url || itemToAdd.title] = true;
            }
          }
        }

        if (Object.keys(feedbackUpdates).length > 0) {
          setAddedFeedbackMap((prev) => ({ ...prev, ...feedbackUpdates }));
        }

        const serverIntakeCard: IntakeCardData | undefined =
          data.intakeCard && Array.isArray(data.intakeCard.questions) && data.intakeCard.questions.length >= 2
            ? data.intakeCard
            : undefined;

        const serverVisualMatches =
          data.visualMatches && typeof data.visualMatches === 'object'
            ? (data.visualMatches as Record<string, VisualMatchInfo>)
            : undefined;

        const aiMsgId = 'ai-' + Date.now();
        const aiMsg: Message = {
          id: aiMsgId,
          role: 'ai',
          text: cleanText,
          catalog: matchedItems,
          visualMatches: serverVisualMatches,
          addedItems: autoAddedNames.length > 0 ? autoAddedNames : undefined,
          removedItems: removedNames.length > 0 ? removedNames : undefined,
          quickReplies: serverIntakeCard ? undefined : quickReplies,
          booking,
          intakeCard: serverIntakeCard,
          intakeStatus: serverIntakeCard ? 'pending' : undefined,
          taskReceipt: verbalLockReceipt,
        };

        const finalMessages = [...nextMessages, aiMsg];
        const finalHistory: GeminiHistoryItem[] = [
          ...nextHistory,
          { role: 'model', parts: [{ text: cleanText }] },
        ];

        setMessages(finalMessages);
        historyRef.current = finalHistory;
        await persistThreadState(finalMessages, finalHistory, text, Boolean(attached), updatedTaskFromTurn);

        // Anonymized PostHog demand telemetry (strictly zero PII / zero raw text stored)
        try {
          if ((window as any).posthog && typeof (window as any).posthog.capture === 'function') {
            (window as any).posthog.capture('alif_ai_query', {
              page_path: clientContext.page?.path || '/',
              page_type: clientContext.page?.type || 'home',
              has_image: Boolean(attached),
              matched_items_count: matchedItems?.length || 0,
              auto_added_count: autoAddedNames.length,
              has_booking_card: Boolean(booking),
              in_sahibganj: clientContext.location?.in_sahibganj ?? null,
              cart_items_count: clientContext.cart?.length || 0,
            });
          }
        } catch {
          // Ignore telemetry issues
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: 'err-' + Date.now(),
            role: 'ai',
            text: data.error || 'AI abhi thoda busy hai — ek baar fir try karein ya WhatsApp 7250740009 par seedha message kar lein.',
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: 'err-' + Date.now(),
          role: 'ai',
          text: 'Network thoda slow lag raha hai — ek baar fir try karein ya WhatsApp 7250740009 par message bhej dein.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const sendMessageRef = useRef<(rawText: string) => Promise<void>>((t) => sendMessage(t));
  sendMessageRef.current = (t: string) => sendMessage(t);

  const handleIntakeSubmit = async (msgId: string, answers: IntakeAnswerPayload[]) => {
    const targetMsg = messages.find((m) => m.id === msgId);
    const updatedMsgs = messages.map((m) =>
      m.id === msgId
        ? { ...m, intakeStatus: 'submitted' as const, intakeSummary: answers }
        : m
    );
    setMessages(updatedMsgs);
    const prefix = targetMsg?.intakeCard?.title ? `${targetMsg.intakeCard.title}: ` : '';
    const summaryText = prefix + answers.map((a) => `${a.header}: ${a.answer}`).join(' | ');
    await sendMessage(summaryText, answers, updatedMsgs);
  };

  const handleIntakeSkip = async (msgId: string) => {
    const updatedMsgs = messages.map((m) =>
      m.id === msgId ? { ...m, intakeStatus: 'dismissed' as const } : m
    );
    setMessages(updatedMsgs);
    const firstUserText = updatedMsgs.find((m) => m.role === 'user')?.text || '';
    const hadImg = updatedMsgs.some((m) => Boolean(m.imagePreview));
    await persistThreadState(updatedMsgs, historyRef.current, firstUserText, hadImg);
  };

  // --- Curated Set Task Studio Handlers (Manual Catalog Primary + Secondary AI Co-Pilot) ---
  const showTransientStudioBanner = (msg: string) => {
    setStudioBannerMsg(msg);
    if (studioBannerTimerRef.current) clearTimeout(studioBannerTimerRef.current);
    studioBannerTimerRef.current = setTimeout(() => setStudioBannerMsg(''), 3000);
  };

  const persistTaskOnlyChange = async (nextTask: any, msgsOverride?: Message[]) => {
    setCuratedTask(nextTask);
    curatedTaskRef.current = nextTask;
    const activeMsgs = msgsOverride || messages;
    const firstUserText = activeMsgs.find((m) => m.role === 'user')?.text || '';
    const hadImg = activeMsgs.some((m) => Boolean(m.imagePreview));
    await persistThreadState(activeMsgs, historyRef.current, firstUserText, hadImg, nextTask);
  };

  const handleEnterCuratedTaskMode = () => {
    loadCatalog();
    setShowPlusMenu(false);
    setShowQuickDrawer(false);
    setShowTaskBriefSetup(false);
    if (curatedTaskRef.current?.active) {
      setStudioView('catalog');
      if (!isPageMode) syncFloatingOpenState(true);
      return;
    }
    if (messages.length > 0) {
      handleResetChat();
    }
    const starterTask = createCuratedTaskState({
      occasion: 'festive',
      silhouette: 'salwar-suit',
      flairLevel: 'standard',
    });
    setCuratedTask(starterTask);
    curatedTaskRef.current = starterTask;
    setStudioView('catalog');
    if (!isPageMode) {
      syncFloatingOpenState(true);
    }
    persistTaskOnlyChange(starterTask, []);
  };

  const handleLaunchCuratedTask = async (payload: CuratedBriefSubmitPayload) => {
    const newTask = createCuratedTaskState({
      occasion: payload.occasion,
      silhouette: payload.silhouette,
      flairLevel: payload.flairLevel,
      budgetTarget: payload.budgetTarget,
    });
    setCuratedTask(newTask);
    curatedTaskRef.current = newTask;
    setShowTaskBriefSetup(false);
    setStudioView('catalog');
    await persistTaskOnlyChange(newTask, []);
  };

  const handleUpdateTaskConfig = async (patch: { silhouette?: string; occasion?: string; flairLevel?: string }) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const nextTask = rebuildTaskConfiguration(currentTask, patch);
    await persistTaskOnlyChange(nextTask);
  };

  const handleSelectManualStepTab = async (stepId: string) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const nextTask = focusStepInTask(currentTask, stepId);
    await persistTaskOnlyChange(nextTask);
  };

  const handleLockTaskItem = async (stepId: string, item: CatalogItem, triggerAiNext: boolean = false) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active || (triggerAiNext && isLoading)) return;
    const targetStep = currentTask.steps.find((s: any) => s.id === stepId);
    if (!targetStep) return;

    const itemSlug =
      item.id ||
      (item.url ? item.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
    const swatches = taskSwatchMap[itemSlug] || [];
    const ripple = detectHarmonyRipple(currentTask, stepId, item);
    const nextTask = lockPartIntoTask(currentTask, stepId, item, null, swatches);

    const lockedPart = nextTask.lockedParts?.[stepId];
    if (!lockedPart) return;

    setCuratedTask(nextTask);
    curatedTaskRef.current = nextTask;
    setIsTaskDrawerOpen(false);

    const qtyLabel = lockedPart.unit === 'service' ? 'Tailoring' : `${lockedPart.qty}${lockedPart.unit}`;
    const receiptMsg: Message = {
      id: 'task-lock-' + Date.now(),
      role: 'ai',
      text: '',
      taskReceipt: {
        stepId: targetStep.id,
        stepLabel: targetStep.label,
        itemTitle: lockedPart.title,
        qtyLabel,
        lineTotal: lockedPart.lineTotal,
      },
    };
    const msgsWithReceipt = [...messages, receiptMsg];
    setMessages(msgsWithReceipt);

    const nextActiveStep = nextTask.steps.find((s: any) => s.id === nextTask.activeStepId);
    if (!triggerAiNext) {
      const nextMsg =
        nextTask.stage === 'review'
          ? `Locked ${lockedPart.title} — Complete set ready! Board check karein ya AI Review lein.`
          : `Locked ${lockedPart.title} (${qtyLabel}) -> Next: ${nextActiveStep?.label || 'Done'}`;
      showTransientStudioBanner(ripple ? `${nextMsg} (Tip: swap/review downstream shades)` : nextMsg);
      await persistTaskOnlyChange(nextTask, msgsWithReceipt);
      return;
    }

    const rippleNote = ripple ? ` Harmony check: ${ripple.message}` : '';
    if (nextTask.stage === 'review') {
      await sendMessage(
        `All steps confirmed! Last locked: ${lockedPart.title} for ${targetStep.label}.${rippleNote} Ab complete ${nextTask.silhouetteLabel} review + tailoring guarantee share karein.`,
        undefined,
        msgsWithReceipt,
        nextTask
      );
    } else if (nextActiveStep && nextActiveStep.id !== stepId) {
      await sendMessage(
        `Confirmed ${lockedPart.title} (${qtyLabel}) for ${targetStep.label}.${rippleNote} Ab next step "${nextActiveStep.label}" (${nextActiveStep.recommendedMeters}${nextActiveStep.unit}) ke designer matching options dikhao.`,
        undefined,
        msgsWithReceipt,
        nextTask
      );
    } else {
      await persistTaskOnlyChange(nextTask, msgsWithReceipt);
    }
  };

  const handleTogglePinCompare = (stepId: string, item: CatalogItem) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const existing = Array.isArray(currentTask.pinnedCompare?.[stepId])
      ? currentTask.pinnedCompare[stepId]
      : [];
    const itemSlug =
      item.id ||
      (item.url ? item.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
    const isAlreadyPinned = existing.some((p: any) => {
      const pSlug = p.id || (p.url ? p.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
      return pSlug === itemSlug;
    });

    const nextList = isAlreadyPinned
      ? existing.filter((p: any) => {
          const pSlug = p.id || (p.url ? p.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
          return pSlug !== itemSlug;
        })
      : [...existing.slice(-1), item];

    persistTaskOnlyChange({
      ...currentTask,
      pinnedCompare: {
        ...currentTask.pinnedCompare,
        [stepId]: nextList,
      },
    });
  };

  const handleAskAiForStep = async (stepId: string) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active || isLoading) return;
    const nextTask = focusStepInTask(currentTask, stepId);
    setCuratedTask(nextTask);
    curatedTaskRef.current = nextTask;
    setStudioView('copilot');
    setIsTaskDrawerOpen(false);
    const stepObj = nextTask.steps.find((s: any) => s.id === stepId);
    const targetText = stepObj
      ? `"${stepObj.label}" (${stepObj.recommendedMeters}${stepObj.unit}) ke liye mere locked items ke hisab se best matching designer options aur styling reason batayein.`
      : 'Current step ke best matching designer options suggest karein.';
    await sendMessage(targetText, undefined, messages, nextTask);
  };

  const handleAskAiReviewSet = async () => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active || isLoading) return;
    setStudioView('copilot');
    setIsTaskDrawerOpen(false);
    await sendMessage(
      `Mere selected ${currentTask.silhouetteLabel} parts ka designer review karein — color harmony, sheer/astar need, meterage sufficiency aur best finishing tip batayein.`,
      undefined,
      messages,
      currentTask
    );
  };

  const handleTaskFocusStep = async (stepId: string) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const nextTask = focusStepInTask(currentTask, stepId);
    await persistTaskOnlyChange(nextTask);
    setIsTaskDrawerOpen(false);
    if (studioView === 'copilot' && !isLoading) {
      const stepObj = nextTask.steps.find((s: any) => s.id === stepId);
      if (stepObj) {
        await sendMessage(
          `"${stepObj.label}" step par focus karein aur current look ke hisab se best options dikhao.`,
          undefined,
          messages,
          nextTask
        );
      }
    }
  };

  const handleTaskSkipStep = async (stepId: string) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const skippedStep = currentTask.steps.find((s: any) => s.id === stepId);
    const nextTask = skipStepInTask(currentTask, stepId);
    setCuratedTask(nextTask);
    curatedTaskRef.current = nextTask;

    const nextActive = nextTask.steps.find((s: any) => s.id === nextTask.activeStepId);
    if (studioView === 'catalog') {
      showTransientStudioBanner(
        nextTask.stage === 'review'
          ? `Skipped ${skippedStep?.label || stepId} — Set review ready!`
          : `Skipped ${skippedStep?.label || stepId} -> Next: ${nextActive?.label || ''}`
      );
      await persistTaskOnlyChange(nextTask);
      return;
    }

    if (isLoading) return;
    if (nextTask.stage === 'review') {
      await sendMessage(
        `${skippedStep?.label || stepId} skip kiya hai. Ab complete outfit blueprint review karein.`,
        undefined,
        messages,
        nextTask
      );
    } else if (nextActive && nextActive.id !== stepId) {
      await sendMessage(
        `${skippedStep?.label || stepId} skip kiya hai (own arrangement). Ab next step "${nextActive.label}" ke options dikhao.`,
        undefined,
        messages,
        nextTask
      );
    } else {
      await persistTaskOnlyChange(nextTask);
    }
  };

  const handleTaskClearStep = (stepId: string) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const nextLocked = { ...currentTask.lockedParts };
    delete nextLocked[stepId];
    const nextSteps = currentTask.steps.map((s: any) => {
      if (s.id === stepId) return { ...s, status: 'active' };
      if (!nextLocked[s.id] && s.status === 'active') return { ...s, status: 'pending' };
      return s;
    });
    persistTaskOnlyChange({
      ...currentTask,
      stage: 'building',
      activeStepId: stepId,
      steps: nextSteps,
      lockedParts: nextLocked,
    });
  };

  const handleTaskAdjustQty = (stepId: string, delta: number) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const nextTask = adjustLockedPartQty(currentTask, stepId, delta);
    persistTaskOnlyChange(nextTask);
  };

  const handleTaskUpdateSpec = (patch: Record<string, any>) => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    persistTaskOnlyChange({
      ...currentTask,
      tailoringSpec: {
        ...(currentTask.tailoringSpec || {}),
        ...patch,
      },
    });
  };

  const handleTaskAddFullSetToBag = () => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    let addedCount = 0;
    for (const step of currentTask.steps || []) {
      const part = currentTask.lockedParts?.[step.id];
      if (!part || part.unit === 'service') continue;
      const ok = addCatalogItemToBag(
        {
          id: part.slug,
          title: part.title,
          price: String(part.unitPrice || 0),
          image: part.image,
          code: part.code,
        },
        part.qty
      );
      if (ok) addedCount++;
    }
    if (addedCount > 0) {
      setTaskBagFeedback(`Added ${addedCount} Parts to Bag`);
      setTimeout(() => setTaskBagFeedback(''), 2600);
    }
  };

  const handleTaskSendWhatsApp = () => {
    const currentTask = curatedTaskRef.current;
    if (!currentTask?.active) return;
    const ctx = collectClientChatContext();
    const waText = buildMasterJiSpecWhatsApp(currentTask, ctx.location);
    openWhatsAppWithText(waText);
  };

  const handleExitCuratedTask = () => {
    setCuratedTask(null);
    curatedTaskRef.current = null;
    setShowTaskBriefSetup(false);
    setIsTaskDrawerOpen(false);
    persistTaskOnlyChange(null);
  };

  useEffect(() => {
    if (!isPageMode && initialOpen) {
      syncFloatingOpenState(true);
    }

    const triggerOpen = (msg?: string, autoSend: boolean = false) => {
      if (!isPageMode) {
        syncFloatingOpenState(true);
      } else {
        setIsOpen(true);
      }
      if (msg && msg.trim()) {
        const text = msg.trim();
        if (autoSend) {
          handleResetChat();
          setTimeout(() => {
            sendMessageRef.current?.(text);
          }, 150);
        } else {
          setInput(text);
          setTimeout(() => inputRef.current?.focus(), 150);
        }
      }
    };

    const handleCustomEvent = (e: Event) => {
      const customEvt = e as CustomEvent<{ message?: string; autoSend?: boolean }>;
      triggerOpen(customEvt.detail?.message, customEvt.detail?.autoSend ?? false);
    };

    (window as any).openALiFChat = triggerOpen;
    window.addEventListener('open-alif-chat', handleCustomEvent);

    if (initialOpen && initialMessage) {
      triggerOpen(initialMessage, true);
    }

    return () => {
      window.removeEventListener('open-alif-chat', handleCustomEvent);
      if ((window as any).openALiFChat === triggerOpen) {
        delete (window as any).openALiFChat;
      }
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const minLen = pendingImage ? 2 : 1;
    if (input.trim().length >= minLen) {
      sendMessage(input);
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowPlusMenu(false);
    if (!file) return;

    try {
      const compressed = await compressOutfitImage(file);
      setPendingImage(compressed);
      setTimeout(() => inputRef.current?.focus(), 80);
    } catch (err) {
      console.warn('Image upload error:', err);
    }
  };

  const handleCardAddToBag = (e: React.MouseEvent, item: CatalogItem) => {
    e.preventDefault();
    e.stopPropagation();
    const pricing = resolveDisplayPricing(item);
    const added = addCatalogItemToBag({
      ...item,
      price: pricing.displayPrice || item.price,
    });
    if (added) {
      const key = item.url || item.title;
      setAddedFeedbackMap((prev) => ({ ...prev, [key]: true }));
      setTimeout(() => {
        setAddedFeedbackMap((prev) => ({ ...prev, [key]: false }));
      }, 1800);
    }
  };

  const handleBookingWhatsApp = (booking: WhatsAppBooking) => {
    const ctx = collectClientChatContext();
    const resolvedLabels = (booking.items || []).map((raw) =>
      resolveBookingItemLabel(raw, searchCatalog)
    );
    const lines = [
      `*alif.ai BOOKING REQUEST — ${booking.title}*`,
      resolvedLabels.length > 0 ? `*Selected Items:*\n${resolvedLabels.map((l) => `- ${l}`).join('\n')}` : '',
      booking.notes ? `*Requirements:* ${booking.notes}` : '',
      ctx.location?.shared && ctx.location.city ? `*Customer City:* ${ctx.location.city}` : '',
      'Please share confirmation and next steps.',
    ].filter(Boolean);
    openWhatsAppWithText(lines.join('\n'));
  };

  const handleShareShortlist = () => {
    const ctx = collectClientChatContext();
    const msg = buildShortlistWhatsAppMessage(messages, ctx.location);
    openWhatsAppWithText(msg);
  };

  const toggleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => setIsListening(true);
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);
      recognition.onresult = (evt: any) => {
        const transcript = evt.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
          setTimeout(() => inputRef.current?.focus(), 60);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleCatalogNavigate = () => {
    if (!isPageMode) {
      syncFloatingOpenState(false);
    }
    setShowHistoryDrawer(false);
  };

  const groupedThreads = useMemo(() => groupThreadsByDate(threads), [threads]);
  const activeTaskStep = useMemo(
    () =>
      curatedTask?.active
        ? curatedTask.steps?.find((s: any) => s.id === curatedTask.activeStepId) || null
        : null,
    [curatedTask]
  );
  const taskTotalsSummary = useMemo(
    () => (curatedTask?.active ? computeTaskTotals(curatedTask) : null),
    [curatedTask]
  );
  const isSendActive = input.trim().length >= (pendingImage ? 2 : 1);
  const isEmptyWelcome = messages.length === 0 && !isLoading && !showTaskBriefSetup;

  if (isHiddenOnChatRoute && !isPageMode) {
    return null;
  }

  return (
    <>
      {/* Backdrop Blur Overlay (Floating Mode Only) */}
      {!isPageMode && (
        <div
          id="chat-backdrop"
          className={isOpen ? 'is-open' : ''}
          onClick={handleClose}
          aria-hidden="true"
        />
      )}

      {/* Floating Widget Wrapper OR Dedicated Full-Page Container */}
      <div
        id={isPageMode ? undefined : 'chat-widget'}
        className={isPageMode ? 'alif-chat-page-wrapper' : undefined}
      >
        {/* Draggable Executive AI Floating Trigger */}
        {!isPageMode && (
          <button
            id="chat-button"
            onClick={handleOpen}
            title="Chat with alif.ai"
            aria-label="Open Chat"
            style={{ display: isOpen ? 'none' : 'flex' }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
            >
              <path
                d="M12 3C6.9 3 3 6.55 3 11.1c0 2.05.84 3.92 2.24 5.34-.18 1.32-.66 2.55-1.24 3.46 1.58-.2 3.16-.73 4.46-1.45 1.12.35 2.31.55 3.54.55 5.1 0 9-3.55 9-7.9C21 6.55 17.1 3 12 3z"
                stroke="currentColor"
                strokeWidth="1.65"
                strokeLinejoin="round"
              />
              <path
                d="M12 7.4l.85 2.75 2.75.85-2.75.85L12 14.6l-.85-2.75-2.75-.85 2.75-.85L12 7.4z"
                fill="currentColor"
              />
            </svg>
          </button>
        )}

        {/* ChatGPT-Style Minimalist alif. Window */}
        <div
          id="chat-window"
          className={`mono-chat-window alif-gpt-window ${isOpen || isPageMode ? 'is-open' : ''} ${isPageMode ? 'is-page-mode' : ''} ${curatedTask?.active ? 'has-task-board' : ''}`}
          role={isPageMode ? 'region' : 'dialog'}
          aria-label="alif. AI Assistant"
        >
          {/* Minimalist ChatGPT Header */}
          <div id="chat-header">
            <div className="gpt-header-left">
              {isPageMode && (
                <a
                  href="/"
                  className="gpt-icon-btn"
                  onClick={(e) => {
                    if (window.history.length > 1) {
                      e.preventDefault();
                      window.history.back();
                    }
                  }}
                  title="Back"
                  aria-label="Back to store"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="19" y1="12" x2="5" y2="12" />
                    <polyline points="12 19 5 12 12 5" />
                  </svg>
                </a>
              )}
              <button
                type="button"
                id="history-toggle-btn"
                className="gpt-icon-btn"
                onClick={() => setShowHistoryDrawer((v) => !v)}
                title="Chat history"
                aria-label="Chat history"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="15" y2="12" />
                  <line x1="3" y1="18" x2="18" y2="18" />
                </svg>
              </button>
              <button
                type="button"
                id="new-chat-btn"
                className="gpt-icon-btn"
                onClick={handleResetChat}
                title="New conversation"
                aria-label="New conversation"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </button>
            </div>

            <div className="chat-header-title">
              <span className="brand-title">alif.ai</span>
              {curatedTask?.active && (
                <span className="ct-header-pill">
                  Task: {curatedTask.silhouetteLabel}
                </span>
              )}
            </div>

            <div className="gpt-header-right">
              {!isPageMode ? (
                <>
                  <a
                    href="/chat/"
                    className="gpt-icon-btn"
                    onClick={handleCatalogNavigate}
                    title="Open full page chat"
                    aria-label="Open full page chat"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="15 3 21 3 21 9" />
                      <polyline points="9 21 3 21 3 15" />
                      <line x1="21" y1="3" x2="14" y2="10" />
                      <line x1="3" y1="21" x2="10" y2="14" />
                    </svg>
                  </a>
                  <button
                    type="button"
                    id="close-chat"
                    className="gpt-icon-btn"
                    onClick={handleClose}
                    aria-label="Close Chat"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </>
              ) : (
                <a
                  href="/products/"
                  className="gpt-icon-btn"
                  title="Browse catalog"
                  aria-label="Browse catalog"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <path d="M16 10a4 4 0 0 1-8 0" />
                  </svg>
                </a>
              )}
            </div>
          </div>

          {/* Slide-In Chat History Drawer (IndexedDB Multi-Thread Store) */}
          {showHistoryDrawer && (
            <>
              <div
                className="history-drawer-backdrop"
                onClick={() => setShowHistoryDrawer(false)}
                aria-hidden="true"
              />
              <aside className="alif-history-drawer" aria-label="Saved Conversations">
                <div className="history-drawer-top">
                  <span className="history-drawer-heading">Chat History</span>
                  <button
                    type="button"
                    className="gpt-icon-btn"
                    onClick={() => setShowHistoryDrawer(false)}
                    aria-label="Close History"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>

                <div className="history-drawer-list">
                  {threads.length === 0 ? (
                    <p className="history-empty-note">No saved conversations yet. Start chatting to save threads automatically.</p>
                  ) : (
                    [
                      { label: 'Today', items: groupedThreads.today },
                      { label: 'Yesterday', items: groupedThreads.yesterday },
                      { label: 'Earlier', items: groupedThreads.previous },
                    ].map(
                      (grp) =>
                        grp.items.length > 0 && (
                          <div key={grp.label} className="history-group">
                            <div className="history-group-label">{grp.label}</div>
                            {grp.items.map((thr) => (
                              <div
                                key={thr.id}
                                role="button"
                                tabIndex={0}
                                className={`history-thread-row ${activeThreadId === thr.id ? 'is-active' : ''}`}
                                onClick={() => handleResumeThread(thr)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') handleResumeThread(thr);
                                }}
                              >
                                <span className="history-thread-title">
                                  {thr.threadType === 'curated-task' && (
                                    <span className="history-task-tag">TASK</span>
                                  )}
                                  {thr.title}
                                </span>
                                <button
                                  type="button"
                                  className="history-delete-btn"
                                  onClick={(e) => handleDeleteThread(e, thr.id)}
                                  title="Delete conversation"
                                  aria-label="Delete conversation"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                  </svg>
                                </button>
                              </div>
                            ))}
                          </div>
                        )
                    )
                  )}
                </div>

                {messages.length > 0 && (
                  <div className="history-drawer-footer">
                    <button
                      type="button"
                      className="history-whatsapp-btn"
                      onClick={handleShareShortlist}
                    >
                      Send Shortlist to WhatsApp
                    </button>
                  </div>
                )}
              </aside>
            </>
          )}

          {/* Mobile & Popup Sticky Progress Pill for Curated Task Studio */}
          {curatedTask?.active && taskTotalsSummary && (
            <div className="ct-sticky-bar">
              <div className="ct-sticky-info">
                <span className="ct-sticky-step">
                  {activeTaskStep ? `Step: ${activeTaskStep.label}` : 'Review Ready'}
                </span>
                <span className="ct-sticky-stats">
                  {taskTotalsSummary.lockedCount}/{taskTotalsSummary.totalSteps} Done • ₹{taskTotalsSummary.materialsSubtotal}
                </span>
              </div>
              <button
                type="button"
                className="ct-sticky-open-btn"
                onClick={() => setIsTaskDrawerOpen(true)}
              >
                Open Map &amp; Moodboard
              </button>
            </div>
          )}

          {/* Split Body: Focused Studio/Chat Main Column + Right/Drawer Task Blueprint Board */}
          <div className="gpt-chat-body-split">
            <div className="gpt-chat-main-col">
              {curatedTask?.active && (
                <div className="ct-studio-mode-bar" role="tablist" aria-label="Studio Mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={studioView === 'catalog'}
                    className={`ct-studio-mode-btn ${studioView === 'catalog' ? 'is-active' : ''}`}
                    onClick={() => setStudioView('catalog')}
                  >
                    Browse Catalog (Manual)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={studioView === 'copilot'}
                    className={`ct-studio-mode-btn ${studioView === 'copilot' ? 'is-active' : ''}`}
                    onClick={() => setStudioView('copilot')}
                  >
                    AI Co-Pilot {messages.length > 0 ? `(${messages.length})` : ''}
                  </button>
                </div>
              )}

              {curatedTask?.active && studioView === 'catalog' ? (
                <CuratedCatalogPicker
                  taskState={curatedTask}
                  searchCatalog={searchCatalog}
                  isLoadingCatalog={isFetchingCatalogRef.current && searchCatalog.length === 0}
                  onSelectStepTab={handleSelectManualStepTab}
                  onUpdateConfig={handleUpdateTaskConfig}
                  onLockManualItem={(sId, item) => handleLockTaskItem(sId, item, false)}
                  onTogglePinCompare={handleTogglePinCompare}
                  onSkipStep={handleTaskSkipStep}
                  onAskAiForStep={handleAskAiForStep}
                  onAskAiReviewSet={handleAskAiReviewSet}
                  onSwitchToCopilot={() => setStudioView('copilot')}
                  lastLockBanner={studioBannerMsg}
                />
              ) : (
              /* Messages / Empty Welcome Canvas */
              <div id="chat-messages" className={isEmptyWelcome ? 'is-empty-state' : ''}>
                {showTaskBriefSetup ? (
                  <div className="ct-brief-stage">
                    <CuratedBriefCard
                      disabled={isLoading}
                      onStartTask={handleLaunchCuratedTask}
                      onCancel={() => setShowTaskBriefSetup(false)}
                    />
                  </div>
                ) : curatedTask?.active && messages.length === 0 && !isLoading ? (
                  <div className="ct-copilot-empty">
                    <div className="ct-copilot-kicker">SECONDARY AI CO-PILOT</div>
                    <h3 className="ct-copilot-heading">
                      Designer Advice for {curatedTask.silhouetteLabel}
                    </h3>
                    <p className="ct-copilot-sub">
                      Aap manual catalog se parts add kar sakte hain, ya kisi bhi step par AI se color harmony, drape aur matching suggestions pooch sakte hain.
                    </p>
                    <div className="ct-copilot-starters">
                      <button
                        type="button"
                        className="ct-ai-pill-btn"
                        onClick={() => handleAskAiForStep(curatedTask.activeStepId)}
                      >
                        Suggest Best Match for {activeTaskStep?.label || 'Current Step'}
                      </button>
                      <button
                        type="button"
                        className="ct-ai-pill-btn is-outline"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Upload Saree / Reference Photo
                      </button>
                      <button
                        type="button"
                        className="ct-ai-pill-btn is-outline"
                        onClick={() => setStudioView('catalog')}
                      >
                        Back to Manual Catalog
                      </button>
                    </div>
                  </div>
                ) : isEmptyWelcome ? (
                  <div className="gpt-welcome-stage">
                    <div className="gpt-welcome-hero">
                      <img
                        src="/favicon.svg"
                        alt="alif"
                        className="gpt-welcome-logo"
                        width={54}
                        height={54}
                      />
                      <h2 className="gpt-welcome-heading">How can alif help today?</h2>
                    </div>

                    <button
                      type="button"
                      className="ct-welcome-task-launcher"
                      onClick={handleEnterCuratedTaskMode}
                    >
                      <span className="ct-welcome-task-badge">CURATED SET STUDIO</span>
                      <span className="ct-welcome-task-title">Build Custom Curated Set (Manual + AI Studio)</span>
                      <span className="ct-welcome-task-sub">
                        Har category se khud kapde, lace aur astar add karein — live Map, Moodboard &amp; AI Co-Pilot madad ke saath
                      </span>
                    </button>

                    <div className="gpt-prompt-list">
                  {PROMPT_SUGGESTIONS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="gpt-prompt-row"
                      onClick={() => sendMessage(item.msg)}
                    >
                      <span className="gpt-prompt-icon">
                        <PromptIcon type={item.icon} />
                      </span>
                      <span className="gpt-prompt-label">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg, mIdx) => (
                  <React.Fragment key={msg.id}>
                    {msg.role === 'user' ? (
                      <div className="gpt-user-turn">
                        {msg.imagePreview && (
                          <img
                            src={msg.imagePreview}
                            alt="Uploaded outfit"
                            className="chat-user-photo"
                          />
                        )}
                        {msg.text && <div className="message user-message">{msg.text}</div>}
                      </div>
                    ) : (
                      <div className="gpt-ai-turn">
                        <div className="gpt-ai-content">
                          {msg.taskReceipt && (
                            <div className="ct-inline-receipt">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                              <div>
                                <span className="ct-inline-receipt-kicker">Confirmed on Map • {msg.taskReceipt.stepLabel}</span>
                                <span className="ct-inline-receipt-main">
                                  {msg.taskReceipt.itemTitle} ({msg.taskReceipt.qtyLabel} • ₹{msg.taskReceipt.lineTotal})
                                </span>
                              </div>
                            </div>
                          )}

                          {msg.text && (
                            <div className="message ai-message">
                              {renderFormattedAiText(
                                msg.text,
                                searchCatalog,
                                msg.catalog,
                                handleCatalogNavigate
                              )}
                            </div>
                          )}

                          {msg.removedItems && msg.removedItems.length > 0 && (
                            <div className="chat-bag-toast chat-bag-toast-removed">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18" />
                                <line x1="6" y1="6" x2="18" y2="18" />
                              </svg>
                              <span>Removed from Bag: {msg.removedItems.join(', ')}</span>
                            </div>
                          )}

                          {msg.addedItems && msg.addedItems.length > 0 && (
                            <div className="chat-bag-toast">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                              <span>Added to Bag: {msg.addedItems.join(', ')}</span>
                            </div>
                          )}

                          {msg.catalog && msg.catalog.length > 0 && (
                            <div className="chat-catalog-slider">
                              {msg.catalog.map((item, cIdx) => {
                                const pricing = resolveDisplayPricing(item);
                                const itemKey = item.url || item.title;
                                const isAdded = Boolean(addedFeedbackMap[itemKey]);
                                const isProduct = !item.url.startsWith('/services/') && item.url !== '/works/';
                                const showMeterUnit = isProduct && Boolean(pricing.displayPrice) && isPerMeterItem(item);
                                const variantLabel =
                                  item.subtitle ||
                                  [item.colour, item.fabric].filter(Boolean).join(' • ') ||
                                  item.category;
                                const itemSlug =
                                  item.id ||
                                  (item.url ? item.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
                                const visualBadge = msg.visualMatches?.[itemSlug];
                                return (
                                  <div key={cIdx} className="chat-catalog-item">
                                    <a
                                      href={item.url}
                                      className="chat-catalog-link"
                                      target="_self"
                                      onClick={handleCatalogNavigate}
                                    >
                                      <div className="chat-catalog-img">
                                        {pricing.discountPct && (
                                          <span className="chat-discount-pill">-{pricing.discountPct}%</span>
                                        )}
                                        <img
                                          src={item.image || '/icons/icon-512x512.png'}
                                          alt={item.title}
                                          width={148}
                                          height={148}
                                          loading="lazy"
                                          decoding="async"
                                        />
                                      </div>
                                      <div className="chat-catalog-info">
                                        {visualBadge?.label && (
                                          <span className={`chat-visual-badge tier-${visualBadge.tier}`}>
                                            {visualBadge.label}
                                          </span>
                                        )}
                                        <span className="chat-catalog-title">{item.title}</span>
                                        {variantLabel && (
                                          <span className="chat-catalog-variant">{variantLabel}</span>
                                        )}
                                        {visualBadge?.note && (
                                          <span className="chat-visual-note" title={visualBadge.note}>
                                            {visualBadge.note}
                                          </span>
                                        )}
                                        <div className="chat-catalog-price-row">
                                          <span className="chat-catalog-price">
                                            {pricing.displayPrice ? `₹${pricing.displayPrice}` : 'View Item'}
                                          </span>
                                          {showMeterUnit && (
                                            <span className="chat-catalog-unit">/ mtr</span>
                                          )}
                                          {pricing.mrpPrice && (
                                            <del className="chat-catalog-mrp">₹{pricing.mrpPrice}</del>
                                          )}
                                        </div>
                                      </div>
                                    </a>
                                    {curatedTask?.active && activeTaskStep && (isProduct || (activeTaskStep.id === 'stitching' && item.url.startsWith('/services/'))) ? (
                                      <div className="ct-card-task-actions">
                                        {(() => {
                                          const alreadyLockedThis = curatedTask.lockedParts?.[activeTaskStep.id]?.slug === itemSlug;
                                          const estQty = resolveStepQuantityForItem(activeTaskStep, item);
                                          const estUnit = resolvePartUnitLabel(activeTaskStep, item);
                                          const estCost = Math.round(resolveItemUnitPriceNumber(item) * estQty * 100) / 100;
                                          const pinnedList = Array.isArray(curatedTask.pinnedCompare?.[activeTaskStep.id])
                                            ? curatedTask.pinnedCompare[activeTaskStep.id]
                                            : [];
                                          const isPinned = pinnedList.some((p: any) => (p.id || '') === itemSlug || (p.url || '').includes(`/${itemSlug}/`));
                                          return (
                                            <>
                                              <button
                                                type="button"
                                                className={`ct-card-lock-btn ${alreadyLockedThis ? 'is-locked' : ''}`}
                                                disabled={isLoading || alreadyLockedThis}
                                                onClick={(e) => {
                                                  e.preventDefault();
                                                  e.stopPropagation();
                                                  handleLockTaskItem(activeTaskStep.id, item, true);
                                                }}
                                              >
                                                {alreadyLockedThis
                                                  ? 'Locked in Map'
                                                  : estUnit === 'service'
                                                    ? 'Lock Stitching Plan'
                                                    : `Select • ${estQty}${estUnit} (₹${estCost})`}
                                              </button>
                                              <button
                                                type="button"
                                                className={`ct-card-pin-btn ${isPinned ? 'is-pinned' : ''}`}
                                                onClick={(e) => {
                                                  e.preventDefault();
                                                  e.stopPropagation();
                                                  handleTogglePinCompare(activeTaskStep.id, item);
                                                }}
                                              >
                                                {isPinned ? 'Pinned' : 'Compare'}
                                              </button>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    ) : isProduct ? (
                                      <button
                                        type="button"
                                        className={`chat-card-add-btn ${isAdded ? 'is-added' : ''}`}
                                        onClick={(e) => handleCardAddToBag(e, item)}
                                      >
                                        {isAdded ? 'Added' : '+ Add to Bag'}
                                      </button>
                                    ) : (
                                      <a
                                        href={item.url}
                                        className="chat-card-view-btn"
                                        target="_self"
                                        onClick={handleCatalogNavigate}
                                      >
                                        View Service
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {msg.booking && (
                            <div className="chat-booking-card">
                              <div className="chat-booking-kicker">
                                {msg.booking.type === 'product' ? 'ORDER SUMMARY' : 'TAILORING BOOKING'}
                              </div>
                              <div className="chat-booking-title">{msg.booking.title}</div>
                              {msg.booking.items && msg.booking.items.length > 0 && (
                                <div className="chat-booking-codes">
                                  {msg.booking.items
                                    .map((raw) => resolveBookingItemLabel(raw, searchCatalog))
                                    .join(' | ')}
                                </div>
                              )}
                              {msg.booking.notes && (
                                <div className="chat-booking-notes">{msg.booking.notes}</div>
                              )}
                              <button
                                type="button"
                                className="chat-booking-btn"
                                onClick={() => handleBookingWhatsApp(msg.booking!)}
                              >
                                Confirm on WhatsApp
                              </button>
                            </div>
                          )}

                          {msg.intakeCard && (
                            <IntakeWizardCard
                              card={msg.intakeCard}
                              status={msg.intakeStatus}
                              savedSummary={msg.intakeSummary}
                              disabled={isLoading}
                              onSubmit={(answers) => handleIntakeSubmit(msg.id, answers)}
                              onSkip={() => handleIntakeSkip(msg.id)}
                            />
                          )}

                          {mIdx === messages.length - 1 &&
                            !isLoading &&
                            !msg.intakeCard &&
                            msg.quickReplies &&
                            msg.quickReplies.length > 0 && (
                              <div
                                className="chat-quick-replies"
                                role="group"
                                aria-label="Suggested quick replies"
                              >
                                {msg.quickReplies.map((opt, qIdx) => (
                                  <button
                                    key={qIdx}
                                    type="button"
                                    className="chat-quick-reply-row"
                                    onClick={() => sendMessage(opt)}
                                  >
                                    <span>{opt}</span>
                                    <svg
                                      width="13"
                                      height="13"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.8"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      aria-hidden="true"
                                    >
                                      <line x1="5" y1="12" x2="19" y2="12" />
                                      <polyline points="12 5 19 12 12 19" />
                                    </svg>
                                  </button>
                                ))}
                              </div>
                            )}
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                ))}

                {isLoading && (
                  <div className="gpt-loading-row">
                    <img
                      src="/favicon.svg"
                      alt="alif"
                      className="gpt-loading-dot-logo"
                      width={22}
                      height={22}
                    />
                    <div className="message ai-message typing-indicator">
                      <span></span>
                      <span></span>
                      <span></span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </>
            )}
          </div>
              )}

          {/* Hidden Image File Picker for Photo Match (always mounted across Catalog/Chat modes) */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleImageFileChange}
          />

          {!(curatedTask?.active && studioView === 'catalog') && (
            <>
              {/* Optional Quick Prompts Popover */}
              {showQuickDrawer && !isEmptyWelcome && (
                <div className="gpt-quick-drawer">
                  {PROMPT_SUGGESTIONS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="chat-chip"
                      onClick={() => sendMessage(item.msg)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              {/* ChatGPT-Style Floating Rounded Composer */}
              <form id="chat-input-area" onSubmit={handleSubmit}>
            {pendingImage && (
              <>
                <div className={`gpt-composer-attachment ${input.trim().length < 2 ? 'needs-text' : ''}`}>
                  <img src={pendingImage.previewUrl} alt="Selected outfit" />
                  <span>
                    {input.trim().length < 2
                      ? 'Photo ready — batayein kya chahiye (same piece ya matching?)'
                      : 'Photo + message ready'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingImage(null)}
                    aria-label="Remove attached photo"
                  >
                    Remove
                  </button>
                </div>
                {input.trim().length === 0 && (
                  <div className="gpt-photo-intent-chips" aria-label="Quick photo options">
                    {PHOTO_INTENT_CHIPS.map((chipText) => (
                      <button
                        key={chipText}
                        type="button"
                        className="gpt-photo-intent-chip"
                        disabled={isLoading}
                        onClick={() => sendMessage(chipText)}
                      >
                        {chipText}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {showPlusMenu && (
              <div className="gpt-plus-menu">
                <button
                  type="button"
                  className="gpt-plus-menu-item"
                  onClick={handleEnterCuratedTaskMode}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" />
                    <rect x="14" y="3" width="7" height="7" />
                    <rect x="3" y="14" width="7" height="7" />
                    <path d="M14 17l2 2 4-4" />
                  </svg>
                  <span>Build Custom Curated Set (Task Mode)</span>
                </button>
                <button
                  type="button"
                  className="gpt-plus-menu-item"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                  <span>Upload Outfit / Design Photo</span>
                </button>
                <button
                  type="button"
                  className="gpt-plus-menu-item"
                  onClick={() => {
                    setShowPlusMenu(false);
                    if (isEmptyWelcome) {
                      inputRef.current?.focus();
                    } else {
                      setShowQuickDrawer((v) => !v);
                    }
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                  <span>Quick Boutique Questions</span>
                </button>
              </div>
            )}

            <div className="gpt-composer-pill">
              <input
                type="text"
                id="chat-input"
                ref={inputRef}
                placeholder={
                  isListening
                    ? 'Listening in Hinglish...'
                    : pendingImage
                      ? 'Likhein kya chahiye (e.g. aisa suit / matching lace)...'
                      : 'Ask alif.ai'
                }
                value={input}
                onChange={(e) => setInput(e.target.value)}
                autoComplete="off"
              />
              <div className="gpt-composer-controls">
                <button
                  type="button"
                  className={`gpt-plus-btn ${showPlusMenu ? 'is-active' : ''}`}
                  onClick={() => setShowPlusMenu((v) => !v)}
                  title="Attach photo or quick questions"
                  aria-label="Attach photo or quick questions"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>

                <div className="gpt-composer-right">
                  {speechSupported && (
                    <button
                      type="button"
                      className={`gpt-mic-btn ${isListening ? 'is-listening' : ''}`}
                      onClick={toggleVoiceInput}
                      title={isListening ? 'Stop listening' : 'Voice search (Hinglish)'}
                      aria-label="Voice input"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" y1="19" x2="12" y2="23" />
                        <line x1="8" y1="23" x2="16" y2="23" />
                      </svg>
                    </button>
                  )}

                  <button
                    type="submit"
                    id="chat-send"
                    aria-label="Send Message"
                    disabled={!isSendActive || isLoading}
                    className={isSendActive ? 'is-active' : ''}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="12" y1="19" x2="12" y2="5" />
                      <polyline points="5 12 12 5 19 12" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </form>
            </>
          )}
            </div>

            {curatedTask?.active && (
              <>
                {isTaskDrawerOpen && (
                  <div
                    className="ct-board-backdrop"
                    onClick={() => setIsTaskDrawerOpen(false)}
                    aria-hidden="true"
                  />
                )}
                <CuratedTaskBoard
                  taskState={curatedTask}
                  searchCatalog={searchCatalog}
                  isMobileDrawerOpen={isTaskDrawerOpen}
                  onCloseMobileDrawer={() => setIsTaskDrawerOpen(false)}
                  onFocusStep={handleTaskFocusStep}
                  onSkipStep={handleTaskSkipStep}
                  onAdjustQty={handleTaskAdjustQty}
                  onClearStep={handleTaskClearStep}
                  onLockPinned={(sId, pItem) => handleLockTaskItem(sId, pItem, studioView === 'copilot')}
                  onUnpinCandidate={(sId, slugTok) => {
                    const existing = Array.isArray(curatedTask.pinnedCompare?.[sId])
                      ? curatedTask.pinnedCompare[sId]
                      : [];
                    persistTaskOnlyChange({
                      ...curatedTask,
                      pinnedCompare: {
                        ...curatedTask.pinnedCompare,
                        [sId]: existing.filter((p: any) => {
                          const pSlug = p.id || (p.url ? p.url.replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
                          return pSlug !== slugTok;
                        }),
                      },
                    });
                  }}
                  onUpdateTailoringSpec={handleTaskUpdateSpec}
                  onAddFullSetToBag={handleTaskAddFullSetToBag}
                  onSendWhatsAppSpec={handleTaskSendWhatsApp}
                  onExitTask={handleExitCuratedTask}
                  bagAddedStatus={taskBagFeedback}
                  disabled={isLoading}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
