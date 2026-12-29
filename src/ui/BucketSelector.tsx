import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  AGGRESSIVE_WEIGHTS,
  BUCKETS,
  CATEGORIES,
  CONSERVATIVE_WEIGHTS,
  CUSTOM_BUCKET_NAME,
} from "../../shared/buckets";
import {
  addKnownCategory,
  addNamedCategory,
  availableKnownCategories,
  removeCategory,
  validateCustomDrafts,
} from "../../shared/customBucket";
import type { BucketId, CustomBucket, CustomCategoryDraft, KnownCategoryId, TargetWeights } from "../../shared/types";

const ORDER: BucketId[] = ["conservative", "aggressive", "custom"];

export function BucketSelector(props: {
  bucket: BucketId;
  customBucket: CustomBucket;
  drafts: CustomCategoryDraft[];
  editing: boolean;
  savedNote: boolean;
  addError: string | null;
  onSelect: (bucket: BucketId) => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onDraftsChange: (drafts: CustomCategoryDraft[]) => void;
  onSave: () => void;
  onAddError: (error: string | null) => void;
}) {
  const groupId = useId();
  const cards = useRef<Array<HTMLDivElement | null>>([]);
  const check = validateCustomDrafts(props.drafts);
  const [knownToAdd, setKnownToAdd] = useState("");
  const [customName, setCustomName] = useState("");
  const [customTickers, setCustomTickers] = useState("");
  const unusedKnown = availableKnownCategories(props.drafts);

  function select(next: BucketId, focus = false): void {
    props.onSelect(next);
    if (focus) {
      const index = ORDER.indexOf(next);
      cards.current[index]?.focus();
    }
  }

  function onGroupKey(event: KeyboardEvent<HTMLDivElement>): void {
    const index = ORDER.indexOf(props.bucket);
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      select(ORDER[(index + 1) % ORDER.length]!, true);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      select(ORDER[(index - 1 + ORDER.length) % ORDER.length]!, true);
    } else if (event.key === "Home") {
      event.preventDefault();
      select(ORDER[0]!, true);
    } else if (event.key === "End") {
      event.preventDefault();
      select(ORDER[ORDER.length - 1]!, true);
    }
  }

  return (
    <div
      className="bucket-cards"
      role="radiogroup"
      aria-labelledby={`${groupId}-label`}
      onKeyDown={onGroupKey}
    >
      <span id={`${groupId}-label`} className="sr-only">
        Allocation bucket
      </span>
      <BucketCard
        cardRef={(node) => {
          cards.current[0] = node;
        }}
        name={BUCKETS.conservative.name}
        selected={props.bucket === "conservative"}
        rows={rowsFromWeights(CONSERVATIVE_WEIGHTS)}
        onSelect={() => select("conservative")}
      />
      <BucketCard
        cardRef={(node) => {
          cards.current[1] = node;
        }}
        name={BUCKETS.aggressive.name}
        selected={props.bucket === "aggressive"}
        rows={rowsFromWeights(AGGRESSIVE_WEIGHTS)}
        onSelect={() => select("aggressive")}
      />
      <BucketCard
        cardRef={(node) => {
          cards.current[2] = node;
        }}
        name={CUSTOM_BUCKET_NAME}
        selected={props.bucket === "custom"}
        rows={
          props.editing
            ? props.drafts.map((draft) => ({
                id: draft.id,
                name: draft.name,
                percentLabel: draft.percentRaw.trim() === "" ? "—" : `${draft.percentRaw}%`,
              }))
            : props.customBucket.categories.map((category) => ({
                id: category.id,
                name: category.name,
                percentLabel: `${category.targetPct}%`,
              }))
        }
        totalLabel={
          props.editing
            ? `${check.sum}%`
            : `${props.customBucket.categories.reduce((sum, category) => sum + category.targetPct, 0)}%`
        }
        onSelect={() => select("custom")}
        actions={
          props.bucket === "custom" && !props.editing ? (
            <button
              type="button"
              className="card-edit"
              onClick={(event) => {
                event.stopPropagation();
                props.onEdit();
              }}
            >
              Edit
            </button>
          ) : null
        }
      >
        {props.bucket === "custom" && props.editing ? (
          <div
            className="custom-edit"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <p>Positive integers only. The total must equal 100 before you can save. Saved in this browser only.</p>
            <ul className="edit-list">
              {props.drafts.map((draft) => (
                <li key={draft.id}>
                  <label>
                    <span>
                      {draft.name}
                      <small>{draft.tickers.join(" · ")}</small>
                    </span>
                    <input
                      inputMode="numeric"
                      pattern="[1-9][0-9]*"
                      aria-label={`${draft.name} percent`}
                      value={draft.percentRaw}
                      onChange={(event) =>
                        props.onDraftsChange(
                          props.drafts.map((row) =>
                            row.id === draft.id ? { ...row, percentRaw: event.target.value } : row,
                          ),
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => props.onDraftsChange(removeCategory(props.drafts, draft.id))}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <div className="add-row">
              <label>
                Add a known category
                <select value={knownToAdd} onChange={(event) => setKnownToAdd(event.target.value)}>
                  <option value="">Choose…</option>
                  {unusedKnown.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={!knownToAdd}
                onClick={() => {
                  props.onDraftsChange(addKnownCategory(props.drafts, knownToAdd as KnownCategoryId));
                  setKnownToAdd("");
                  props.onAddError(null);
                }}
              >
                Add
              </button>
            </div>
            <div className="add-row">
              <label>
                Custom name
                <input value={customName} onChange={(event) => setCustomName(event.target.value)} />
              </label>
              <label>
                Tickers
                <input
                  value={customTickers}
                  placeholder="VNQ, SCHH"
                  onChange={(event) => setCustomTickers(event.target.value)}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const result = addNamedCategory(props.drafts, customName, customTickers);
                  props.onAddError(result.error);
                  if (!result.error) {
                    props.onDraftsChange(result.drafts);
                    setCustomName("");
                    setCustomTickers("");
                  }
                }}
              >
                Add named category
              </button>
            </div>
            {props.addError ? <p className="banner danger">{props.addError}</p> : null}
            <div className="custom-actions">
              <span className={check.ok ? "sum ok" : "sum bad"}>Total {check.sum}%</span>
              <button type="button" onClick={props.onSave} disabled={!check.ok}>
                Save custom targets
              </button>
              <button type="button" className="text-button" onClick={props.onCancelEdit}>
                Cancel
              </button>
            </div>
            {!check.ok ? (
              <p className="banner danger" role="alert">
                {check.errors[0]}
              </p>
            ) : props.savedNote ? (
              <p className="ok-note">Custom targets saved in this browser.</p>
            ) : (
              <p className="ok-note">Custom targets are valid. Save to keep them after reload.</p>
            )}
          </div>
        ) : null}
      </BucketCard>
    </div>
  );
}

function BucketCard(props: {
  cardRef: (node: HTMLDivElement | null) => void;
  name: string;
  selected: boolean;
  rows: Array<{ id: string; name: string; percentLabel: string }>;
  totalLabel?: string;
  onSelect: () => void;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const total =
    props.totalLabel ??
    `${props.rows.reduce((sum, row) => sum + Number.parseInt(row.percentLabel, 10) || 0, 0)}%`;
  return (
    <div
      ref={props.cardRef}
      className={props.selected ? "bucket-card selected" : "bucket-card"}
      role="radio"
      aria-checked={props.selected}
      tabIndex={props.selected ? 0 : -1}
      onClick={props.onSelect}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          props.onSelect();
        }
      }}
    >
      <div className="bucket-card-head">
        <span className={props.selected ? "radio-mark on" : "radio-mark"} aria-hidden="true" />
        <strong>{props.name}</strong>
        {props.actions}
      </div>
      <ul className="bucket-alloc">
        {props.rows.map((row) => (
          <li key={row.id}>
            <span>{row.name}</span>
            <span>{row.percentLabel}</span>
          </li>
        ))}
      </ul>
      <div className="bucket-total">
        <span>Total</span>
        <span>{total}</span>
      </div>
      {props.children}
    </div>
  );
}

function rowsFromWeights(weights: TargetWeights): Array<{ id: string; name: string; percentLabel: string }> {
  return CATEGORIES.map((category) => ({
    id: category.id,
    name: category.name,
    percentLabel: `${weights[category.id] ?? 0}%`,
  }));
}
