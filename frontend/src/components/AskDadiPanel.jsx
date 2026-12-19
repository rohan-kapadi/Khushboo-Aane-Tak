import { useState } from "react";
import { resolvePhrase } from "../api";

const UNITS = ["tbsp", "tsp", "g", "kg", "ml", "l", "cup", "pinch"];

function phraseShortName(phrase) {
  return (phrase || "this")
    .trim()
    .replace(/^(ek|a|one)\s+/i, "");
}

function AskDadiRow({ recipeId, phrase, onResolved }) {
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState("tbsp");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSave(e) {
    e.preventDefault();
    const num = parseFloat(value);
    if (Number.isNaN(num) || num <= 0) {
      setError("Enter a positive number.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await resolvePhrase({
        recipeId,
        phraseId: phrase.id,
        value: num,
        unit,
      });
      onResolved(updated, {
        phrase: phraseShortName(phrase.phrase),
        value: num,
        unit,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="ask-item" id={`ask-phrase-${phrase.id}`} onSubmit={handleSave}>
      <div>
        <strong>{phrase.question}</strong>
        {phrase.phrase ? (
          <div style={{ fontSize: "0.88rem", color: "#765847" }}>
            Dadi said: &ldquo;{phrase.phrase}&rdquo;
          </div>
        ) : null}
      </div>
      <div className="ask-inputs">
        <input
          id={`ask-input-${phrase.id}`}
          type="number"
          step="any"
          min="0"
          placeholder="Amount"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Amount for ${phrase.phrase || phrase.question}`}
        />
        <select
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          aria-label={`Unit for ${phrase.phrase || phrase.question}`}
        >
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-secondary btn-small" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
      {error ? (
        <div role="alert" style={{ color: "#991B1B", fontSize: "0.88rem", marginTop: "0.4rem" }}>
          {error}
        </div>
      ) : null}
    </form>
  );
}

export default function AskDadiPanel({
  recipeId,
  recipeTitle,
  dadiName,
  ingredients,
  vaguePhrases,
  onResolved,
}) {
  const [confirmation, setConfirmation] = useState("");
  const [copied, setCopied] = useState(false);

  const unresolved = (vaguePhrases || []).filter(
    (vp) => !vp.resolved && (!vp.kind || vp.kind === "quantity")
  );

  function handlePhraseResolved(updatedRecipe, details) {
    const prevIngs = ingredients || [];
    const nextIngs = updatedRecipe.ingredients || [];
    let updatedCount = 0;

    nextIngs.forEach((nextIng, idx) => {
      const prevIng = prevIngs[idx];
      if (
        prevIng &&
        prevIng.quantity?.basis !== "calibrated" &&
        nextIng.quantity?.basis === "calibrated"
      ) {
        updatedCount += 1;
      }
    });

    const countLabel =
      updatedCount === 1 ? "1 ingredient" : `${updatedCount || 1} ingredients`;
    setConfirmation(
      `${dadiName || "Dadi"}'s ${details.phrase} = ${details.value} ${details.unit}. Updated ${countLabel}.`
    );
    onResolved(updatedRecipe);
  }

  async function handleShareQuestions() {
    const lines = [
      `Hi ${dadiName || "Dadi"}! Quick questions for ${recipeTitle || "your recipe"}:`,
      "",
      ...unresolved.map((vp, idx) => `${idx + 1}. ${vp.question}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setConfirmation("Could not copy automatically—please select and copy the questions.");
    }
  }

  return (
    <div className="card" id="ask-dadi">
      <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: "0.4rem" }}>
        <h2 style={{ marginBottom: 0 }}>
          Ask Dadi {unresolved.length > 0 ? `(${unresolved.length} open)` : ""}
        </h2>
        {unresolved.length > 0 ? (
          <button
            type="button"
            className="btn btn-outline btn-small"
            onClick={handleShareQuestions}
          >
            {copied ? "Copied for WhatsApp!" : "Share questions"}
          </button>
        ) : null}
      </div>

      {confirmation ? (
        <div className="confirm-banner" role="status">
          {confirmation}
        </div>
      ) : null}

      {unresolved.length === 0 ? (
        <p className="subtitle" style={{ marginBottom: 0 }}>
          All quantities are confirmed!
        </p>
      ) : (
        <>
          <p className="subtitle">
            Confirm dadi&rsquo;s &ldquo;thoda sa&rdquo; once and we&rsquo;ll calibrate the recipe.
          </p>
          {unresolved.map((vp) => (
            <AskDadiRow
              key={vp.id}
              recipeId={recipeId}
              phrase={vp}
              onResolved={handlePhraseResolved}
            />
          ))}
        </>
      )}
    </div>
  );
}
