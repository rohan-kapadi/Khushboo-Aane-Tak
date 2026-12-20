import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getAudioUrl, getRecipe } from "../api";
import AskDadiPanel from "../components/AskDadiPanel";
import ConfidenceChip from "../components/ConfidenceChip";
import CueChip from "../components/CueChip";
import { saveRecipeEntry } from "../savedRecipes";

function formatQuantity(q, scale = 1) {
  if (!q) return "";
  if (q.value !== null && q.value !== undefined) {
    const raw = Number(q.value) * scale;
    const rounded = Number.isFinite(raw) ? Math.round(raw * 100) / 100 : q.value;
    return `${rounded} ${q.unit || ""}`.trim();
  }
  return q.unit || "to taste";
}

export default function Recipe({ lang = "en" }) {
  const { id } = useParams();
  const [recipe, setRecipe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [playingStep, setPlayingStep] = useState(null);
  const [showHowWeDecide, setShowHowWeDecide] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [scale, setScale] = useState(1);

  const isHi = lang === "hi";

  const audioRef = useRef(null);
  const stopAtRef = useRef(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getRecipe(id)
      .then((data) => {
        if (!active) return;
        setRecipe(data);
        if (data?.recipeId && data.status === "READY") {
          saveRecipeEntry({
            recipeId: data.recipeId,
            title: data.title,
            dadiName: data.dadiName,
            createdAt: data.createdAt,
          });
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [id]);

  async function handleHearDadi(step) {
    if (!step.clip) return;
    try {
      let url = audioUrl;
      if (!url) {
        const res = await getAudioUrl(id);
        url = res.url;
        setAudioUrl(url);
      }

      if (!audioRef.current) {
        audioRef.current = new Audio(url);
        audioRef.current.addEventListener("timeupdate", () => {
          if (
            stopAtRef.current !== null &&
            audioRef.current.currentTime >= stopAtRef.current
          ) {
            audioRef.current.pause();
            stopAtRef.current = null;
            setPlayingStep(null);
          }
        });
        audioRef.current.addEventListener("ended", () => {
          stopAtRef.current = null;
          setPlayingStep(null);
        });
      }

      const audio = audioRef.current;
      audio.pause();
      audio.currentTime = Number(step.clip.start) || 0;
      stopAtRef.current = Number(step.clip.end) || null;
      setPlayingStep(step.n);
      await audio.play();
    } catch (err) {
      setError(`Could not play audio clip: ${err.message}`);
    }
  }

  function scrollToQuestion(phraseId) {
    const target =
      document.getElementById(`ask-phrase-${phraseId}`) ||
      document.getElementById("ask-dadi");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const input = document.getElementById(`ask-input-${phraseId}`);
    if (input) {
      setTimeout(() => input.focus({ preventScroll: true }), 300);
    }
  }

  async function handleShareRecipe() {
    const shareUrl = `${window.location.origin}${window.location.pathname}#/r/${id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch {
      setError("Could not copy link automatically—copy the URL from your browser bar.");
    }
  }

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Loading recipe">
        <div className="card">
          <div className="skeleton-line skeleton-title" />
          <div className="skeleton-line skeleton-short" />
          <div className="skeleton-line skeleton-block" />
        </div>
        <div className="card">
          <div className="skeleton-line skeleton-short" />
          <div className="skeleton-line" />
          <div className="skeleton-line" />
          <div className="skeleton-line" style={{ width: "80%" }} />
        </div>
      </div>
    );
  }

  if (error || !recipe) {
    return (
      <div className="error-box">
        <div>{error || "Recipe not found."}</div>
        <div className="row-gap" style={{ marginTop: "0.75rem" }}>
          <Link to="/r/sample-halwa" className="btn btn-secondary btn-small">
            Try the sample instead
          </Link>
          <Link to="/" className="btn btn-outline btn-small">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="card">
        <h1>{recipe.title || "Dadi's Recipe"}</h1>
        <p className="subtitle">
          By {recipe.dadiName || "Dadi"}
        </p>
        <div className="row-gap no-print">
          <Link to={`/cook/${id}`} className="btn btn-primary" style={{ width: "auto" }}>
            {isHi ? "खाना बनाना शुरू करें" : "Start cooking"}
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleShareRecipe}
          >
            {shareCopied
              ? isHi ? "लिंक कॉपी हो गया!" : "Link copied!"
              : isHi ? "रेसिपी शेयर करें" : "Share this recipe"}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => window.print()}
          >
            {isHi ? "प्रिंट करें" : "Print recipe card"}
          </button>
          <Link to="/" className="btn btn-outline">
            {isHi ? "नई रिकॉर्डिंग" : "New recording"}
          </Link>
        </div>
      </div>

      <div className="card">
        <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: "0.6rem" }}>
          <h2 style={{ marginBottom: 0 }}>{isHi ? "सामग्री" : "Ingredients"}</h2>
          <div className="row-gap no-print">
            <div className="pill-group" role="group" aria-label="Scale servings">
              {[0.5, 1, 2].map((factor) => (
                <button
                  key={factor}
                  type="button"
                  className={`pill-btn ${scale === factor ? "active" : ""}`}
                  onClick={() => setScale(factor)}
                >
                  {factor}×
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-outline btn-small"
              aria-expanded={showHowWeDecide}
              aria-controls="how-we-decide-popover"
              onClick={() => setShowHowWeDecide((prev) => !prev)}
            >
              How we decide
            </button>
          </div>
        </div>

        {showHowWeDecide ? (
          <div
            id="how-we-decide-popover"
            className="popover-box"
            role="region"
            aria-label="How we decide ingredient quantities"
          >
            <div className="row-gap" style={{ justifyContent: "space-between" }}>
              <strong>How we decide quantities</strong>
              <button
                type="button"
                className="btn btn-outline btn-small"
                onClick={() => setShowHowWeDecide(false)}
                aria-label="Close explanation"
              >
                Close
              </button>
            </div>
            <div className="popover-row">
              <ConfidenceChip basis="said" />
              <span>Dadi said an exact number in the recording.</span>
            </div>
            <div className="popover-row">
              <ConfidenceChip basis="calibrated" />
              <span>Confirmed with dadi and saved for this recipe.</span>
            </div>
            <div className="popover-row">
              <ConfidenceChip basis="estimated" />
              <span>Starter guess for a vague phrase until you ask dadi.</span>
            </div>
          </div>
        ) : null}

        {(recipe.ingredients || []).length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon" aria-hidden="true">🥣</div>
            <p style={{ margin: 0 }}>
              {isHi
                ? "इस रेसिपी में अभी कोई सामग्री नहीं है।"
                : "No ingredients were extracted for this recipe yet."}
            </p>
          </div>
        ) : null}

        {(recipe.ingredients || []).map((ing) => {
          const isEstimated = ing.quantity?.basis === "estimated";
          const linkedPhrase = (recipe.vaguePhrases || []).find(
            (vp) => vp.id === ing.phraseId
          );
          const isUnresolved = isEstimated || (linkedPhrase && !linkedPhrase.resolved);

          return (
            <div key={ing.id} className="ingredient-item">
              <div>
                <strong>{ing.name}</strong>
                {ing.said ? (
                  <div style={{ fontSize: "0.85rem", color: "#765847" }}>
                    Dadi said: &ldquo;{ing.said}&rdquo;
                  </div>
                ) : null}
              </div>
              <div className="row-gap" style={{ justifyContent: "flex-end" }}>
                <strong>{formatQuantity(ing.quantity, scale)}</strong>
                <ConfidenceChip basis={ing.quantity?.basis} />
                {isUnresolved ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => scrollToQuestion(ing.phraseId || "")}
                  >
                    Ask dadi
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <AskDadiPanel
        recipeId={id}
        recipeTitle={recipe.title}
        dadiName={recipe.dadiName}
        ingredients={recipe.ingredients}
        vaguePhrases={recipe.vaguePhrases}
        onResolved={(updated) => setRecipe(updated)}
      />

      <div className="card">
        <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: "0.6rem" }}>
          <h2 style={{ marginBottom: 0 }}>{isHi ? "बनाने की विधि" : "Steps"}</h2>
        </div>
        {(recipe.steps || []).map((step) => {
          const stepText = isHi ? step.textHi || step.text : step.text;
          return (
            <div key={step.n} className="step-card">
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <strong>{isHi ? `चरण ${step.n}` : `Step ${step.n}`}</strong>
                <div className="row-gap">
                  {step.heat ? (
                    <span className="chip chip-calibrated">
                      {isHi ? `आंच: ${step.heat}` : `Heat: ${step.heat}`}
                    </span>
                  ) : null}
                  {step.durationMin ? (
                    <span className="chip chip-said">
                      {step.durationMin} {isHi ? "मिनट" : "min"}
                    </span>
                  ) : null}
                </div>
              </div>

              <p style={{ margin: "0.45rem 0" }}>{stepText}</p>

              {step.originalQuote ? (
                <div style={{ fontSize: "0.85rem", color: "#765847" }}>
                  &ldquo;{step.originalQuote}&rdquo;
                </div>
              ) : null}

              {(step.cues || []).length > 0 ? (
                <div className="cue-list">
                  {(step.cues || []).map((cue, idx) => (
                    <CueChip key={idx} cue={cue} lang={lang} />
                  ))}
                </div>
              ) : null}

              {step.clip ? (
                <div className="no-print" style={{ marginTop: "0.65rem" }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-small"
                    onClick={() => handleHearDadi(step)}
                  >
                    {playingStep === step.n
                      ? isHi ? "चल रहा है..." : "Playing..."
                      : isHi ? "दादी की आवाज़ सुनें" : "Hear dadi"}
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
