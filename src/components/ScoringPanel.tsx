import { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eraser,
  HelpCircle,
  Lock,
  X,
} from 'lucide-react';
import {
  getFieldLockReason,
  getRequiredFieldCount,
  findCriterionDescription,
  getRowFilledCount,
  getRowWarnings,
  isValueFilled,
} from '../lib/annotationSchema';
import type {
  AnnotationFieldSpec,
  WorkbookRow,
  CriterionGuideline,
} from '../types/annotation';

interface ScoringPanelProps {
  row: WorkbookRow;
  fieldSpecs: AnnotationFieldSpec[];
  criteria: CriterionGuideline[];
  canGoPrev: boolean;
  canGoNext: boolean;
  hasNextIncomplete: boolean;
  onChangeValue: (key: string, value: string | number | null) => void;
  onClearRow: () => void;
  onPrev: () => void;
  onNext: () => void;
  onNextIncomplete: () => void;
}

export function ScoringPanel({
  row,
  fieldSpecs,
  criteria,
  canGoPrev,
  canGoNext,
  hasNextIncomplete,
  onChangeValue,
  onClearRow,
  onPrev,
  onNext,
  onNextIncomplete,
}: ScoringPanelProps) {
  const [openHelpKeys, setOpenHelpKeys] = useState<Record<string, boolean>>({});

  const filledCount = getRowFilledCount(row);
  const total = getRequiredFieldCount(row);
  const expectedCount = row.schemaId === 'annotation' ? row.expectedElementsCount : null;
  const title = row.schemaId === 'relecture' ? 'Grille de relecture' : 'Grille de notation';
  const canClear = fieldSpecs.some(({ key }) => isValueFilled(row.values[key]) && !getFieldLockReason(row, key));
  const warnings = getRowWarnings(row);

  const toggleHelp = (key: string) => {
    setOpenHelpKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <aside className="scoring-pane" aria-label={title}>
      <div className="scoring-header">
        <div>
          <h2 className="scoring-header-title">{title}</h2>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {filledCount} / {total} critères renseignés
          </span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onClearRow}
          disabled={!canClear}
          title="Vider les champs modifiables de cette ligne"
        >
          <Eraser size={13} /> Vider
        </button>
      </div>

      <div className="scoring-scroll">
        {warnings.length > 0 && (
          <div className="alert alert-warning" style={{ marginTop: 0 }} role="status">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              {warnings.map((w, idx) => (
                <div key={idx}>{w}</div>
              ))}
            </div>
          </div>
        )}

        {fieldSpecs.map((spec) => {
          const currentValue = row.values[spec.key] ?? null;
          const lockReason = getFieldLockReason(row, spec.key);
          const initialValue = row.initialValues[spec.key];
          const isFilled = isValueFilled(currentValue);
          const isModified = currentValue !== initialValue;
          const description = findCriterionDescription(spec.header, criteria);
          const showHelp = Boolean(openHelpKeys[spec.key]);

          return (
            <div
              key={spec.key}
              className={`score-field ${isFilled ? 'is-filled' : ''}`}
            >
              <div className="score-field-top">
                <label
                  className="score-field-label"
                  htmlFor={!lockReason && spec.kind !== 'choice' ? `field-${spec.key}` : undefined}
                >
                  {spec.header}
                </label>

                <div className="score-field-actions">
                  {!isModified && isFilled && initialValue !== null && (
                    <span className="badge" style={{ fontSize: 11 }}>
                      Initial
                    </span>
                  )}
                  {isModified && (
                    <span className="badge badge-accent" style={{ fontSize: 11 }}>
                      Modifié
                    </span>
                  )}
                  {isFilled && !lockReason && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Effacer ${spec.header}`}
                      title="Laisser vide"
                      onClick={() => onChangeValue(spec.key, null)}
                    >
                      <X size={14} />
                    </button>
                  )}
                  {description && (
                    <button
                      type="button"
                      className={`icon-btn ${showHelp ? 'is-active' : ''}`}
                      aria-label={`Aide pour ${spec.header}`}
                      aria-expanded={showHelp}
                      title="Voir le barème"
                      onClick={() => toggleHelp(spec.key)}
                    >
                      <HelpCircle size={15} />
                    </button>
                  )}
                </div>
              </div>

              {showHelp && description && (
                <div className="score-help-box">{description}</div>
              )}

              {lockReason ? (
                <div className="locked-field" title={lockReason}>
                  <Lock size={14} aria-hidden="true" />
                  <span>{currentValue ?? 'NA'} · {lockReason}</span>
                </div>
              ) : spec.kind === 'text' ? (
                <textarea
                  id={`field-${spec.key}`}
                  className="score-textarea"
                  rows={3}
                  value={currentValue ?? ''}
                  onChange={(e) => onChangeValue(spec.key, e.target.value || null)}
                />
              ) : spec.kind === 'integer' ? (
                <div className="integer-row">
                  <div className="integer-controls">
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Diminuer ${spec.header}`}
                      disabled={
                        currentValue === null ||
                        (typeof currentValue === 'number' &&
                          currentValue <= (spec.min ?? 0))
                      }
                      onClick={() => {
                        if (typeof currentValue === 'number') {
                          onChangeValue(
                            spec.key,
                            Math.max(spec.min ?? 0, currentValue - 1),
                          );
                        }
                      }}
                    >
                      −
                    </button>
                    <input
                      id={`field-${spec.key}`}
                      type="number"
                      className="integer-input"
                      min={spec.min ?? 0}
                      step={1}
                      placeholder="Vide"
                      value={currentValue === null ? '' : String(currentValue)}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (raw === '') {
                          onChangeValue(spec.key, null);
                          return;
                        }
                        const num = Number(raw);
                        if (Number.isInteger(num) && num >= (spec.min ?? 0)) {
                          onChangeValue(spec.key, num);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Augmenter ${spec.header}`}
                      onClick={() => {
                        const next =
                          typeof currentValue === 'number'
                            ? currentValue + 1
                            : spec.min ?? 0;
                        onChangeValue(spec.key, next);
                      }}
                    >
                      +
                    </button>
                    {expectedCount !== null && (
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        / {expectedCount} attendus
                      </span>
                    )}
                  </div>

                  {expectedCount !== null &&
                    expectedCount >= 0 &&
                    expectedCount <= 8 && (
                      <div className="choice-group" role="group" aria-label={`Raccourcis ${spec.header}`}>
                        {Array.from(
                          { length: expectedCount + 1 },
                          (_, n) => (
                            <button
                              key={n}
                              type="button"
                              className={`choice-pill ${
                                currentValue === n ? 'is-selected' : ''
                              }`}
                              aria-pressed={currentValue === n}
                              onClick={() =>
                                onChangeValue(
                                  spec.key,
                                  currentValue === n ? null : n,
                                )
                              }
                            >
                              {n}
                            </button>
                          ),
                        )}
                      </div>
                    )}
                </div>
              ) : (
                <div className="choice-group" role="group" aria-label={spec.header}>
                  {(spec.options ?? []).map((opt) => {
                    const isSelected = currentValue === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        className={`choice-pill ${isSelected ? 'is-selected' : ''}`}
                        aria-pressed={isSelected}
                        onClick={() =>
                          onChangeValue(spec.key, isSelected ? null : opt)
                        }
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="scoring-footer">
        <button
          type="button"
          className="btn btn-sm"
          onClick={onPrev}
          disabled={!canGoPrev}
        >
          <ChevronLeft size={14} /> Précédente
        </button>

        {hasNextIncomplete && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={onNextIncomplete}
            title="Aller à la prochaine réponse incomplète"
          >
            Prochaine à faire
          </button>
        )}

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onNext}
          disabled={!canGoNext}
        >
          Suivante <ChevronRight size={14} />
        </button>
      </div>
    </aside>
  );
}
