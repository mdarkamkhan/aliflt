import React, { useState, useMemo } from 'react';
import {
  OCCASION_OPTIONS,
  SILHOUETTE_OPTIONS,
  FLAIR_OPTIONS,
  computeTaskTotals,
  resolveItemUnitPriceNumber,
} from '../scripts/curatedTaskClient.js';

export interface CuratedBriefSubmitPayload {
  occasion: string;
  silhouette: string;
  flairLevel: 'standard' | 'heavy-flare';
  budgetTarget: number | null;
  colourPreference: string;
}

export function CuratedBriefCard({
  disabled,
  onStartTask,
  onCancel,
}: {
  disabled?: boolean;
  onStartTask: (payload: CuratedBriefSubmitPayload) => void;
  onCancel: () => void;
}) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [occasion, setOccasion] = useState('festive');
  const [silhouette, setSilhouette] = useState('lehenga');
  const [flairLevel, setFlairLevel] = useState<'standard' | 'heavy-flare'>('standard');
  const [budgetTarget, setBudgetTarget] = useState('');
  const [colourPreference, setColourPreference] = useState('');

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const parsedBudget = Number(budgetTarget.replace(/[^0-9]/g, ''));
    onStartTask({
      occasion,
      silhouette,
      flairLevel,
      budgetTarget: Number.isFinite(parsedBudget) && parsedBudget >= 300 ? parsedBudget : null,
      colourPreference: colourPreference.trim(),
    });
  };

  return (
    <div className="ct-brief-card" aria-label="Custom Curated Set Designer Setup">
      <div className="ct-brief-head">
        <div>
          <div className="ct-brief-kicker">CURATED SET TASK STUDIO</div>
          <h3 className="ct-brief-title">Apna Custom Outfit Blueprint Banayein</h3>
        </div>
        <button
          type="button"
          className="ct-brief-close"
          onClick={onCancel}
          disabled={disabled}
        >
          Cancel
        </button>
      </div>

      <div className="ct-brief-progress" aria-hidden="true">
        {[0, 1, 2].map((idx) => (
          <span key={idx} className={`ct-brief-seg ${idx <= step ? 'is-active' : ''}`} />
        ))}
      </div>

      {step === 0 && (
        <div className="ct-brief-body">
          <div className="ct-brief-prompt">1. Kis occasion ke liye outfit design kar rahi hain?</div>
          <div className="ct-brief-grid">
            {OCCASION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ct-brief-opt ${occasion === opt.id ? 'is-selected' : ''}`}
                onClick={() => {
                  setOccasion(opt.id);
                  setStep(1);
                }}
                disabled={disabled}
              >
                <span className="ct-brief-opt-title">{opt.label}</span>
                <span className="ct-brief-opt-hint">{opt.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="ct-brief-body">
          <div className="ct-brief-prompt">2. Kaunsa silhouette banana hai? (Map iske hisab se banega)</div>
          <div className="ct-brief-grid">
            {SILHOUETTE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ct-brief-opt ${silhouette === opt.id ? 'is-selected' : ''}`}
                onClick={() => {
                  setSilhouette(opt.id);
                  setStep(2);
                }}
                disabled={disabled}
              >
                <span className="ct-brief-opt-title">{opt.label}</span>
                <span className="ct-brief-opt-hint">{opt.hint}</span>
              </button>
            ))}
          </div>
          <div className="ct-brief-foot">
            <button type="button" className="ct-brief-back" onClick={() => setStep(0)}>
              Back
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <form className="ct-brief-body" onSubmit={handleLaunch}>
          <div className="ct-brief-prompt">3. Look direction aur koi shade preference batayein:</div>
          <div className="ct-brief-flair-row">
            {FLAIR_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ct-brief-opt ${flairLevel === opt.id ? 'is-selected' : ''}`}
                onClick={() => setFlairLevel(opt.id as 'standard' | 'heavy-flare')}
                disabled={disabled}
              >
                <span className="ct-brief-opt-title">{opt.label}</span>
                <span className="ct-brief-opt-hint">{opt.hint}</span>
              </button>
            ))}
          </div>

          <div className="ct-brief-inputs">
            <label className="ct-brief-field">
              <span>Pasandida Colour / Fabric (optional)</span>
              <input
                type="text"
                value={colourPreference}
                onChange={(e) => setColourPreference(e.target.value)}
                placeholder="e.g. Wine Maroon, Emerald, Haldi Yellow, Crush Silk"
                disabled={disabled}
              />
            </label>
            <label className="ct-brief-field">
              <span>Approx Budget Limit in ₹ (optional)</span>
              <input
                type="text"
                inputMode="numeric"
                value={budgetTarget}
                onChange={(e) => setBudgetTarget(e.target.value)}
                placeholder="e.g. 2500"
                disabled={disabled}
              />
            </label>
          </div>

          <div className="ct-brief-foot">
            <button type="button" className="ct-brief-back" onClick={() => setStep(1)}>
              Back
            </button>
            <button type="submit" className="ct-brief-launch" disabled={disabled}>
              Start Blueprint & See Step 1
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

const NECK_OPTIONS = ['Boat Neck', 'Sweetheart', 'Deep Back + Dori', 'Round / Keyhole', 'Collar / High Neck'];
const SLEEVE_OPTIONS = ['Sleeveless', 'Half Sleeve', '3/4th Sleeve', 'Full / Churidar', 'Ruffle / Bell'];

export default function CuratedTaskBoard({
  taskState,
  searchCatalog,
  isMobileDrawerOpen,
  onCloseMobileDrawer,
  onFocusStep,
  onSkipStep,
  onAdjustQty,
  onClearStep,
  onLockPinned,
  onUnpinCandidate,
  onUpdateTailoringSpec,
  onAddFullSetToBag,
  onSendWhatsAppSpec,
  onExitTask,
  bagAddedStatus,
  disabled,
}: {
  taskState: any;
  searchCatalog: any[];
  isMobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onFocusStep: (stepId: string) => void;
  onSkipStep: (stepId: string) => void;
  onAdjustQty: (stepId: string, delta: number) => void;
  onClearStep: (stepId: string) => void;
  onLockPinned: (stepId: string, item: any) => void;
  onUnpinCandidate: (stepId: string, slug: string) => void;
  onUpdateTailoringSpec: (patch: Record<string, any>) => void;
  onAddFullSetToBag: () => void;
  onSendWhatsAppSpec: () => void;
  onExitTask: () => void;
  bagAddedStatus?: string;
  disabled?: boolean;
}) {
  const [specOpen, setSpecOpen] = useState(false);

  const totals = useMemo(() => computeTaskTotals(taskState), [taskState]);
  const steps = Array.isArray(taskState?.steps) ? taskState.steps : [];
  const lockedParts = taskState?.lockedParts || {};
  const activeStepId = taskState?.activeStepId || '';
  const pinnedForActive = Array.isArray(taskState?.pinnedCompare?.[activeStepId])
    ? taskState.pinnedCompare[activeStepId]
    : [];

  // Visual moodboard excludes tailoring-service step so customer sees pure layered textiles + trims
  const moodboardSteps = steps.filter((s: any) => s.unit !== 'service');
  const combinedPaletteHex = useMemo(() => {
    const out: string[] = [];
    for (const s of moodboardSteps) {
      const part = lockedParts[s.id];
      if (Array.isArray(part?.swatches)) {
        for (const hex of part.swatches) {
          if (hex && !out.includes(hex)) out.push(hex);
          if (out.length >= 8) break;
        }
      }
      if (out.length >= 8) break;
    }
    return out;
  }, [moodboardSteps, lockedParts]);

  // Matched real stitched work examples from /works/ catalog items
  const matchedWorks = useMemo(() => {
    const works = (searchCatalog || []).filter((item) => item?.type === 'work');
    if (works.length === 0) return [];
    const silTokens = `${taskState?.silhouette || ''} ${taskState?.silhouetteLabel || ''}`
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((t) => t.length >= 3);
    const prioritized = works
      .map((w) => {
        const blob = `${w.title || ''} ${w.category || ''}`.toLowerCase();
        const hits = silTokens.filter((t) => blob.includes(t)).length;
        return { w, hits };
      })
      .sort((a, b) => b.hits - a.hits)
      .map((x) => x.w);
    return prioritized.slice(0, 3);
  }, [searchCatalog, taskState?.silhouette, taskState?.silhouetteLabel]);

  if (!taskState?.active) return null;

  const spec = taskState.tailoringSpec || {};

  return (
    <aside
      className={`ct-board ${isMobileDrawerOpen ? 'is-mobile-open' : ''}`}
      aria-label="Curated Outfit Blueprint Board"
    >
      <div className="ct-board-header">
        <div className="ct-board-title-group">
          <div className="ct-board-kicker">CURATED BLUEPRINT</div>
          <h3 className="ct-board-title">{taskState.silhouetteLabel}</h3>
          <div className="ct-board-sub">
            {taskState.occasionLabel} • {totals.lockedCount}/{totals.totalSteps} Done
          </div>
        </div>
        <div className="ct-board-head-actions">
          <button
            type="button"
            className="ct-board-exit-btn"
            onClick={onExitTask}
            title="Switch to normal chat"
          >
            End Task
          </button>
          <button
            type="button"
            className="ct-board-mobile-close"
            onClick={onCloseMobileDrawer}
            aria-label="Close Blueprint Board"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      <div className="ct-board-scroll">
        {/* 1. Live Outfit Moodboard Swatch Strip */}
        <section className="ct-section" aria-label="Live Outfit Moodboard">
          <div className="ct-section-head">
            <span>Outfit Moodboard</span>
            {combinedPaletteHex.length > 0 && (
              <div className="ct-palette-dots" aria-label="Combined colour palette">
                {combinedPaletteHex.map((hex) => (
                  <span
                    key={hex}
                    className="ct-palette-dot"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="ct-moodboard-strip">
            {moodboardSteps.map((s: any) => {
              const part = lockedParts[s.id];
              const isActive = s.id === activeStepId;
              const isSkipped = s.status === 'skipped';
              const shortLbl = s.label.split(' ')[0];
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`ct-mood-slot ${part ? 'is-locked' : ''} ${isActive ? 'is-active' : ''} ${isSkipped ? 'is-skipped' : ''}`}
                  onClick={() => onFocusStep(s.id)}
                  title={`${s.label}${part ? `: ${part.title}` : ''}`}
                >
                  {part ? (
                    <img src={part.image} alt={part.title} width={52} height={52} />
                  ) : (
                    <span className="ct-mood-empty">{isSkipped ? 'Skip' : '+'}</span>
                  )}
                  <span className="ct-mood-label">{shortLbl}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Stepped Blueprint Map Checklist */}
        <section className="ct-section" aria-label="Outfit Blueprint Map">
          <div className="ct-section-head">
            <span>Design Map</span>
            <span className="ct-section-meta">
              {taskState.flairLevel === 'heavy-flare' ? 'Royal Ghera Cut' : 'Standard Fit Cut'}
            </span>
          </div>
          <div className="ct-map-list">
            {steps.map((step: any, idx: number) => {
              const part = lockedParts[step.id];
              const isActive = step.id === activeStepId && !part && step.status !== 'skipped';
              const isFocusedLocked = step.id === activeStepId && Boolean(part);
              const isSkipped = step.status === 'skipped';

              return (
                <div
                  key={step.id}
                  className={`ct-map-node ${part ? 'is-locked' : ''} ${isActive || isFocusedLocked ? 'is-active' : ''} ${isSkipped ? 'is-skipped' : ''}`}
                >
                  <div className="ct-map-rail" aria-hidden="true">
                    <span className="ct-map-icon">
                      {part ? (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      ) : isSkipped ? (
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                          <line x1="6" y1="12" x2="18" y2="12" />
                        </svg>
                      ) : (
                        <span>{idx + 1}</span>
                      )}
                    </span>
                    {idx < steps.length - 1 && <span className="ct-map-line" />}
                  </div>

                  <div className="ct-map-body">
                    <div className="ct-map-top">
                      <button
                        type="button"
                        className="ct-map-title-btn"
                        onClick={() => onFocusStep(step.id)}
                        disabled={disabled}
                      >
                        {step.label}
                      </button>
                      <span className="ct-map-est">
                        {part
                          ? `₹${part.lineTotal}`
                          : isSkipped
                            ? 'Skipped'
                            : step.unit === 'service'
                              ? 'Service'
                              : `${step.recommendedMeters}${step.unit}`}
                      </span>
                    </div>

                    {part ? (
                      <div className="ct-locked-card">
                        <img src={part.image} alt={part.title} width={40} height={40} />
                        <div className="ct-locked-info">
                          <a href={part.url} className="ct-locked-name" target="_self">
                            {part.title}
                          </a>
                          <div className="ct-locked-sub">
                            <span>
                              ₹{part.unitPrice}{part.unit === 'm' ? '/m' : ''}
                            </span>
                            {part.unit !== 'service' && (
                              <span className="ct-qty-pill">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity for ${step.label}`}
                                  onClick={() => onAdjustQty(step.id, part.unit === 'm' ? -0.25 : -1)}
                                  disabled={disabled}
                                >
                                  -
                                </button>
                                <span>{part.qty}{part.unit}</span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity for ${step.label}`}
                                  onClick={() => onAdjustQty(step.id, part.unit === 'm' ? 0.25 : 1)}
                                  disabled={disabled}
                                >
                                  +
                                </button>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="ct-locked-actions">
                          <button
                            type="button"
                            className="ct-mini-link"
                            onClick={() => onFocusStep(step.id)}
                            disabled={disabled}
                          >
                            Swap
                          </button>
                          <button
                            type="button"
                            className="ct-mini-link is-muted"
                            onClick={() => onClearStep(step.id)}
                            disabled={disabled}
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="ct-pending-meta">
                        <span className="ct-pending-note">{step.placementNote}</span>
                        <div className="ct-pending-actions">
                          {!isActive && (
                            <button
                              type="button"
                              className="ct-mini-btn"
                              onClick={() => onFocusStep(step.id)}
                              disabled={disabled}
                            >
                              {isSkipped ? 'Include' : 'Pick Now'}
                            </button>
                          )}
                          {!isSkipped && (
                            <button
                              type="button"
                              className="ct-mini-link is-muted"
                              onClick={() => onSkipStep(step.id)}
                              disabled={disabled}
                            >
                              Skip / Have Own
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Compare Pinboard (A vs B on active step) */}
        {pinnedForActive.length > 0 && (
          <section className="ct-section" aria-label="Compare Shortlisted Options">
            <div className="ct-section-head">
              <span>Compare Pinned ({pinnedForActive.length}/2)</span>
            </div>
            <div className="ct-compare-grid">
              {pinnedForActive.map((cItem: any) => {
                const cPrice = resolveItemUnitPriceNumber(cItem);
                const cSlug =
                  cItem.id ||
                  cItem.slug ||
                  (cItem.url ? String(cItem.url).replace(/^\/?(products|services)\//, '').replace(/\/$/, '') : '');
                return (
                  <div key={cSlug} className="ct-compare-card">
                    <img src={cItem.image || '/icons/icon-512x512.png'} alt={cItem.title} width={44} height={44} />
                    <div className="ct-compare-info">
                      <div className="ct-compare-title">{cItem.title}</div>
                      <div className="ct-compare-price">₹{cPrice}</div>
                    </div>
                    <div className="ct-compare-btns">
                      <button
                        type="button"
                        className="ct-mini-btn"
                        onClick={() => onLockPinned(activeStepId, cItem)}
                        disabled={disabled}
                      >
                        Lock
                      </button>
                      <button
                        type="button"
                        className="ct-mini-link is-muted"
                        onClick={() => onUnpinCandidate(activeStepId, cSlug)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 4. Master-Ji Tailoring Specifications (Expandable) */}
        <section className="ct-section">
          <button
            type="button"
            className="ct-spec-toggle"
            onClick={() => setSpecOpen((v) => !v)}
            aria-expanded={specOpen}
          >
            <span>Tailoring Cut & Finishing Notes</span>
            <span>{specOpen ? 'Hide' : 'Customize'}</span>
          </button>

          {specOpen && (
            <div className="ct-spec-panel">
              <div className="ct-spec-group">
                <span className="ct-spec-label">Neckline Style</span>
                <div className="ct-spec-chips">
                  {NECK_OPTIONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`ct-spec-chip ${spec.neckStyle === n ? 'is-active' : ''}`}
                      onClick={() => onUpdateTailoringSpec({ neckStyle: spec.neckStyle === n ? '' : n })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ct-spec-group">
                <span className="ct-spec-label">Sleeve Finish</span>
                <div className="ct-spec-chips">
                  {SLEEVE_OPTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`ct-spec-chip ${spec.sleeveStyle === s ? 'is-active' : ''}`}
                      onClick={() => onUpdateTailoringSpec({ sleeveStyle: spec.sleeveStyle === s ? '' : s })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ct-spec-group">
                <span className="ct-spec-label">Stitching Timeline (Sahibganj)</span>
                <div className="ct-spec-chips">
                  <button
                    type="button"
                    className={`ct-spec-chip ${spec.deadlineMode !== 'urgent-48h' ? 'is-active' : ''}`}
                    onClick={() => onUpdateTailoringSpec({ deadlineMode: 'normal' })}
                  >
                    Normal (7-10 Days)
                  </button>
                  <button
                    type="button"
                    className={`ct-spec-chip ${spec.deadlineMode === 'urgent-48h' ? 'is-active' : ''}`}
                    onClick={() => onUpdateTailoringSpec({ deadlineMode: 'urgent-48h' })}
                  >
                    Urgent 24-48h (₹0 Fee)
                  </button>
                </div>
              </div>

              <label className="ct-spec-notes">
                <span>Extra Tailor Instructions</span>
                <input
                  type="text"
                  value={spec.customNotes || ''}
                  onChange={(e) => onUpdateTailoringSpec({ customNotes: e.target.value })}
                  placeholder="e.g. Side zip chahiye, padded choli, pocket add karein"
                />
              </label>
            </div>
          )}
        </section>

        {/* 5. Real Stitched Reference Examples (/works/) */}
        {matchedWorks.length > 0 && (
          <section className="ct-section" aria-label="alif Stitched Portfolio References">
            <div className="ct-section-head">
              <span>alif. Stitched Craft Reference</span>
              <a href="/works/" className="ct-section-link" target="_self">
                All Works
              </a>
            </div>
            <div className="ct-works-strip">
              {matchedWorks.map((w: any, idx: number) => (
                <a key={w.id || idx} href={w.url || '/works/'} className="ct-work-thumb" target="_self">
                  <img src={w.image} alt={w.title} width={76} height={76} loading="lazy" />
                  <span>{w.title}</span>
                </a>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* 6. Live Cost Receipt & 1-Click Bag / WhatsApp Handoff */}
      <div className="ct-board-footer">
        <div className="ct-receipt">
          <div className="ct-receipt-row">
            <span>Fabrics & Dupatta</span>
            <span>₹{totals.fabricTotal}</span>
          </div>
          {totals.liningTotal > 0 && (
            <div className="ct-receipt-row">
              <span>Lining (Astar)</span>
              <span>₹{totals.liningTotal}</span>
            </div>
          )}
          {totals.trimsTotal > 0 && (
            <div className="ct-receipt-row">
              <span>Lace & Latkan</span>
              <span>₹{totals.trimsTotal}</span>
            </div>
          )}
          <div className="ct-receipt-row is-subtle">
            <span>Est. Stitching ({taskState.silhouetteLabel})</span>
            <span>₹{totals.fallbackStitchEstimate}+</span>
          </div>
          <div className="ct-receipt-total">
            <span>Materials Subtotal ({totals.bagItemsCount} pcs)</span>
            <span>₹{totals.materialsSubtotal}</span>
          </div>
          {totals.freeDeliveryRemaining > 0 ? (
            <div className="ct-receipt-note">
              Add ₹{totals.freeDeliveryRemaining} more for Free Sahibganj Delivery.
            </div>
          ) : totals.materialsSubtotal >= 199 ? (
            <div className="ct-receipt-note is-good">
              Free Sahibganj Delivery unlocked (&gt;=₹199).
            </div>
          ) : null}
          {totals.exceedsUpiLimit && (
            <div className="ct-receipt-note">
              Note: ₹1,950+ par UPI max ₹1,950 + remaining cash at store/delivery.
            </div>
          )}
        </div>

        <div className="ct-handoff-actions">
          <button
            type="button"
            className="ct-handoff-bag-btn"
            onClick={onAddFullSetToBag}
            disabled={totals.bagItemsCount === 0}
          >
            {bagAddedStatus || `Add Set Materials to Bag (${totals.bagItemsCount})`}
          </button>
          <button
            type="button"
            className="ct-handoff-wa-btn"
            onClick={onSendWhatsAppSpec}
            disabled={totals.lockedCount === 0}
          >
            Send Master-Ji Brief on WhatsApp
          </button>
        </div>
      </div>
    </aside>
  );
}
