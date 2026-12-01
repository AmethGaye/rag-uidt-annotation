import { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eraser,
  HelpCircle,
  X,
} from 'lucide-react';
import {
  ALL_ANNOTATION_KEYS,
  findCriterionDescription,
  getRowFilledCount,
  getRowWarnings,
  isValueFilled,
} from '../lib/annotationSchema';
import type {
  AnnotationColumnKey,
  AnnotationFieldSpec,
  AnnotationRow,
  CriterionGuideline,
} from '../types/annotation';

interface ScoringPanelProps {
  row: AnnotationRow;
  fieldSpecs: AnnotationFieldSpec[];
  criteria: CriterionGuideline[];
  canGoPrev: boolean;
  canGoNext: boolean;
  hasNextIncomplete: boolean;
  onChangeValue: (
    key: AnnotationColumnKey,
    value: string | number | null,
  ) => void;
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

  const filledCount = getRowFilledCount(row.values);
  const warnings = getRowWarnings(row);

  const toggleHelp = (key: string) => {
    setOpenHelpKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <aside className="scoring-pane" aria-label="Grille de notation">
      <div className="scoring-header">
        <div>
          <h2 className="scoring-header-title">Grille de notation</h2>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {filledCount} / {ALL_ANNOTATION_KEYS.length} critères renseignés
          </span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onClearRow}
          disabled={filledCount === 0}
          title="Vider toutes les notes de cette réponse"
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
          const currentValue = row.values[spec.key];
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
                  htmlFor={spec.kind === 'integer' ? `field-${spec.key}` : undefined}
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
                  {isFilled && (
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

              {spec.kind === 'integer' ? (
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
                    {row.expectedElementsCount !== null && (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        / {row.expectedElementsCount} attendus
                      </span>
                    )}
                  </div>

                  {row.expectedElementsCount !== null &&
                    row.expectedElementsCount >= 0 &&
                    row.expectedElementsCount <= 8 && (
                      <div className="choice-group" role="group" aria-label={`Raccourcis ${spec.header}`}>
                        {Array.from(
                          { length: row.expectedElementsCount + 1 },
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
