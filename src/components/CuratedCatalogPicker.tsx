import React, { useState, useMemo, useEffect } from 'react';
import {
  OCCASION_OPTIONS,
  SILHOUETTE_OPTIONS,
  STUDIO_COLOR_FILTERS,
  getStepFilterSubcategories,
  getCatalogItemsForStep,
  resolveStepQuantityForItem,
  resolvePartUnitLabel,
} from '../scripts/curatedTaskClient.js';

export default function CuratedCatalogPicker({
  taskState,
  searchCatalog,
  isLoadingCatalog,
  onSelectStepTab,
  onUpdateConfig,
  onLockManualItem,
  onTogglePinCompare,
  onSkipStep,
  onAskAiForStep,
  onAskAiReviewSet,
  onSwitchToCopilot,
  lastLockBanner,
}: {
  taskState: any;
  searchCatalog: any[];
  isLoadingCatalog?: boolean;
  onSelectStepTab: (stepId: string) => void;
  onUpdateConfig: (patch: { silhouette?: string; occasion?: string; flairLevel?: string }) => void;
  onLockManualItem: (stepId: string, item: any) => void;
  onTogglePinCompare: (stepId: string, item: any) => void;
  onSkipStep: (stepId: string) => void;
  onAskAiForStep: (stepId: string) => void;
  onAskAiReviewSet: () => void;
  onSwitchToCopilot: () => void;
  lastLockBanner?: string;
}) {
  const activeStepId = taskState?.activeStepId || taskState?.steps?.[0]?.id || 'top';
  const [subFilter, setSubFilter] = useState('all');
  const [colorFilter, setColorFilter] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [offerOnly, setOfferOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'harmony' | 'price-asc' | 'price-desc' | 'discount'>('harmony');
  const [visibleCount, setVisibleCount] = useState(24);
  const [showColorRow, setShowColorRow] = useState(false);

  // Reset step-scoped filters smoothly when user switches category tab
  useEffect(() => {
    setSubFilter('all');
    setSearchText('');
    setVisibleCount(24);
  }, [activeStepId]);

  const steps = Array.isArray(taskState?.steps) ? taskState.steps : [];
  const lockedParts = taskState?.lockedParts || {};
  const activeStep = steps.find((s: any) => s.id === activeStepId) || steps[0];
  const subCategories = useMemo(() => getStepFilterSubcategories(activeStepId), [activeStepId]);

  const filteredEntries = useMemo(
    () =>
      getCatalogItemsForStep({
        searchCatalog,
        taskState,
        stepId: activeStepId,
        subFilter,
        colorFilter,
        searchText,
        offerOnly,
        sortBy,
      }),
    [searchCatalog, taskState, activeStepId, subFilter, colorFilter, searchText, offerOnly, sortBy]
  );

  const visibleEntries = filteredEntries.slice(0, visibleCount);
  const lockedCount = Object.keys(lockedParts).length;
  const hideColorChips = activeStepId === 'lining' || activeStepId === 'stitching';

  return (
    <div className="ct-picker-root">
      {/* 1. Non-Blocking Outfit Config Bar (Change Silhouette / Occasion / Fit Anytime) */}
      <div className="ct-picker-config">
        <label className="ct-config-field">
          <span>Outfit</span>
          <select
            value={taskState.silhouette}
            onChange={(e) => onUpdateConfig({ silhouette: e.target.value })}
            aria-label="Outfit Silhouette"
          >
            {SILHOUETTE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="ct-config-field">
          <span>Occasion</span>
          <select
            value={taskState.occasion}
            onChange={(e) => onUpdateConfig({ occasion: e.target.value })}
            aria-label="Occasion"
          >
            {OCCASION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className={`ct-config-flair-btn ${taskState.flairLevel === 'heavy-flare' ? 'is-heavy' : ''}`}
          onClick={() =>
            onUpdateConfig({
              flairLevel: taskState.flairLevel === 'heavy-flare' ? 'standard' : 'heavy-flare',
            })
          }
          title="Toggle meterage preset between Balanced Fit and Grand Royal Ghera"
        >
          {taskState.flairLevel === 'heavy-flare' ? 'Cut: Royal Ghera' : 'Cut: Standard'}
        </button>
      </div>

      {/* 2. Horizontal Category-Divided Step Tabs */}
      <div className="ct-picker-tabs" role="tablist" aria-label="Outfit Part Categories">
        {steps.map((s: any, idx: number) => {
          const isLocked = Boolean(lockedParts[s.id]);
          const isSkipped = s.status === 'skipped';
          const isActive = s.id === activeStepId;
          const shortName = s.label.replace(/\s*\([^)]*\)/g, '').split('/')[0].trim();
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`ct-picker-tab ${isActive ? 'is-active' : ''} ${isLocked ? 'is-locked' : ''} ${isSkipped ? 'is-skipped' : ''}`}
              onClick={() => onSelectStepTab(s.id)}
            >
              <span className="ct-tab-num">
                {isLocked ? (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : isSkipped ? (
                  '-'
                ) : (
                  idx + 1
                )}
              </span>
              <span>{shortName}</span>
            </button>
          );
        })}
      </div>

      {lastLockBanner && (
        <div className="ct-picker-lock-toast" role="status">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>{lastLockBanner}</span>
        </div>
      )}

      {/* 3. Local Zero-Cost Filter & Search Bar */}
      <div className="ct-picker-controls">
        <div className="ct-picker-search-row">
          <div className="ct-search-input-wrap">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={`Search in ${activeStep?.label || 'category'} (e.g. wine, zari, gota)...`}
            />
          </div>

          <select
            className="ct-sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            aria-label="Sort items"
          >
            <option value="harmony">Best Match</option>
            <option value="price-asc">Price: Low-High</option>
            <option value="price-desc">Price: High-Low</option>
            <option value="discount">Top Offers</option>
          </select>
        </div>

        <div className="ct-subfilter-row">
          {subCategories.map((sub: any) => (
            <button
              key={sub.id}
              type="button"
              className={`ct-filter-chip ${subFilter === sub.id ? 'is-active' : ''}`}
              onClick={() => setSubFilter(sub.id)}
            >
              {sub.label}
            </button>
          ))}

          {!hideColorChips && (
            <button
              type="button"
              className={`ct-filter-chip ${showColorRow || colorFilter !== 'all' ? 'is-active' : ''}`}
              onClick={() => setShowColorRow((v) => !v)}
            >
              {colorFilter === 'all'
                ? 'Shade Filter'
                : `Shade: ${STUDIO_COLOR_FILTERS.find((c) => c.id === colorFilter)?.label || colorFilter}`}
            </button>
          )}

          {activeStepId !== 'stitching' && activeStepId !== 'lining' && (
            <button
              type="button"
              className={`ct-filter-chip ${offerOnly ? 'is-active' : ''}`}
              onClick={() => setOfferOnly((v) => !v)}
            >
              Offers Only
            </button>
          )}
        </div>

        {!hideColorChips && (showColorRow || colorFilter !== 'all') && (
          <div className="ct-color-row">
            {STUDIO_COLOR_FILTERS.map((col) => (
              <button
                key={col.id}
                type="button"
                className={`ct-color-chip ${colorFilter === col.id ? 'is-active' : ''}`}
                onClick={() => setColorFilter(col.id)}
              >
                {col.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 4. Secondary AI Stylist Strip (On-Demand Only) */}
      <div className="ct-picker-ai-bar">
        <div className="ct-step-guide-text">
          <strong>{activeStep?.label}</strong>
          <span>
            {activeStep?.unit === 'service'
              ? 'Tailoring plan & measurement consultation'
              : `Est. Cut: ${activeStep?.recommendedMeters}${activeStep?.unit} • ${activeStep?.placementNote}`}
          </span>
        </div>

        <div className="ct-ai-helper-btns">
          <button
            type="button"
            className="ct-ai-pill-btn"
            onClick={() => onAskAiForStep(activeStepId)}
            title="Ask AI Stylist for color & fabric recommendations on this step"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" />
            </svg>
            <span>AI: Suggest Match</span>
          </button>

          {lockedCount >= 1 && (
            <button
              type="button"
              className="ct-ai-pill-btn is-outline"
              onClick={onAskAiReviewSet}
            >
              AI: Review Set ({lockedCount})
            </button>
          )}

          {activeStep && activeStep.status !== 'skipped' && (
            <button
              type="button"
              className="ct-skip-pill-btn"
              onClick={() => onSkipStep(activeStepId)}
            >
              Skip
            </button>
          )}
        </div>
      </div>

      {/* 5. Category Product Grid */}
      <div className="ct-picker-scroll">
        <div className="ct-picker-count-row">
          <span>
            {filteredEntries.length} options in {activeStep?.label}
          </span>
          <button
            type="button"
            className="ct-copilot-text-link"
            onClick={onSwitchToCopilot}
          >
            Open AI Chat / Photo Match
          </button>
        </div>

        {isLoadingCatalog && searchCatalog.length === 0 ? (
          <div className="ct-picker-empty">Catalog load ho raha hai...</div>
        ) : filteredEntries.length === 0 ? (
          <div className="ct-picker-empty">
            <p>Is filter ke saath koi online match nahi mila.</p>
            <div className="ct-empty-actions">
              {(colorFilter !== 'all' || subFilter !== 'all' || searchText || offerOnly) && (
                <button
                  type="button"
                  className="ct-mini-btn"
                  onClick={() => {
                    setSubFilter('all');
                    setColorFilter('all');
                    setSearchText('');
                    setOfferOnly(false);
                  }}
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                className="ct-ai-pill-btn"
                onClick={() => onAskAiForStep(activeStepId)}
              >
                Ask AI / Custom Option
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="ct-picker-grid">
              {visibleEntries.map(({ item, unitPrice, harmonyBadge }) => {
                const itemSlug =
                  item.id ||
                  (item.url ? String(item.url).replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
                const alreadyLockedThis = lockedParts?.[activeStepId]?.slug === itemSlug;
                const estQty = activeStep ? resolveStepQuantityForItem(activeStep, item) : 1;
                const estUnit = activeStep ? resolvePartUnitLabel(activeStep, item) : 'm';
                const estCost = Math.round(unitPrice * estQty * 100) / 100;
                const isMeter = item.type === 'product' && /\b(?:1\s*m(?:eter|tr)?|per\s*m(?:eter|tr)?)\b/i.test(`${item.size || ''} ${item.title || ''}`);
                const pinnedList = Array.isArray(taskState?.pinnedCompare?.[activeStepId])
                  ? taskState.pinnedCompare[activeStepId]
                  : [];
                const isPinned = pinnedList.some((p: any) => (p.id || '') === itemSlug || (p.url || '').includes(`/${itemSlug}/`));
                const subtitleText =
                  item.subtitle ||
                  [item.colour, item.fabric || item.category].filter(Boolean).join(' • ');

                return (
                  <div
                    key={itemSlug || item.title}
                    className={`ct-picker-card ${alreadyLockedThis ? 'is-selected' : ''}`}
                  >
                    <a href={item.url} target="_self" className="ct-picker-card-link">
                      <div className="ct-picker-img-wrap">
                        {item.discount_percent && item.offer_price && (
                          <span className="chat-discount-pill">-{item.discount_percent}%</span>
                        )}
                        {harmonyBadge && (
                          <span className={`ct-harmony-pill ${harmonyBadge === 'Shade Match' ? 'is-tone' : ''}`}>
                            {harmonyBadge}
                          </span>
                        )}
                        <img
                          src={item.image || '/icons/icon-512x512.png'}
                          alt={item.title}
                          width={160}
                          height={160}
                          loading="lazy"
                          decoding="async"
                        />
                      </div>

                      <div className="ct-picker-card-meta">
                        <div className="ct-picker-card-title">{item.title}</div>
                        {subtitleText && (
                          <div className="ct-picker-card-sub">{subtitleText}</div>
                        )}
                        {item.size && (
                          <div className="ct-picker-card-size">{item.size}</div>
                        )}
                        <div className="ct-picker-price-row">
                          <span className="chat-catalog-price">₹{unitPrice}</span>
                          {isMeter && <span className="chat-catalog-unit">/ mtr</span>}
                          {item.offer_price && item.orig_price && Number(item.offer_price) < Number(item.orig_price) && (
                            <del className="chat-catalog-mrp">₹{item.orig_price}</del>
                          )}
                        </div>
                      </div>
                    </a>

                    <div className="ct-picker-card-actions">
                      <button
                        type="button"
                        className={`ct-card-lock-btn ${alreadyLockedThis ? 'is-locked' : ''}`}
                        onClick={() => onLockManualItem(activeStepId, item)}
                      >
                        {alreadyLockedThis
                          ? 'Selected'
                          : estUnit === 'service'
                            ? 'Select Plan'
                            : `Select • ${estQty}${estUnit} (₹${estCost})`}
                      </button>

                      {item.type === 'product' && (
                        <button
                          type="button"
                          className={`ct-card-pin-btn ${isPinned ? 'is-pinned' : ''}`}
                          onClick={() => onTogglePinCompare(activeStepId, item)}
                          title="Pin to Compare A vs B"
                        >
                          {isPinned ? 'Pinned' : 'Pin'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {visibleEntries.length < filteredEntries.length && (
              <div className="ct-load-more-wrap">
                <button
                  type="button"
                  className="ct-load-more-btn"
                  onClick={() => setVisibleCount((c) => c + 24)}
                >
                  Show More ({visibleEntries.length} / {filteredEntries.length})
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
