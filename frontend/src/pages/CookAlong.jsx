import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getRecipe } from "../api";
import CueChip from "../components/CueChip";

export default function CookAlong() {
  const { id } = useParams();
  const [recipe, setRecipe] = useState(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [checkedCues, setCheckedCues] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getRecipe(id)
      .then((data) => {
        if (active) setRecipe(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [id]);

  function speakStep(text) {
    if (!("speechSynthesis" in window)) {
      setError("Read aloud is not supported in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const hasDevanagari = /[\u0900-\u097F]/.test(text);
    utter.lang = hasDevanagari ? "hi-IN" : recipe?.language || "en-IN";
    window.speechSynthesis.speak(utter);
  }

  function handleNext() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setCheckedCues({});
    setStepIdx((prev) => prev + 1);
  }

  if (loading) {
    return (
      <div className="card">
        <p>Loading cook-along...</p>
      </div>
    );
  }

  if (error || !recipe) {
    return (
      <div className="error-box">
        <div>{error || "Recipe not found."}</div>
        <div style={{ marginTop: "0.75rem" }}>
          <Link to={`/r/${id}`} className="btn btn-outline btn-small">
            Back to recipe
          </Link>
        </div>
      </div>
    );
  }

  const steps = recipe.steps || [];
  if (stepIdx >= steps.length) {
    return (
      <div className="card" style={{ textAlign: "center", padding: "2rem 1.25rem" }}>
        <h1>Enjoy!</h1>
        <p className="subtitle">
          You finished cooking <strong>{recipe.title}</strong>.
        </p>
        <div className="row-gap" style={{ justifyContent: "center" }}>
          <Link to={`/r/${id}`} className="btn btn-primary" style={{ width: "auto" }}>
            Back to recipe
          </Link>
          <Link to="/" className="btn btn-outline">
            Home
          </Link>
        </div>
      </div>
    );
  }

  const step = steps[stepIdx];

  return (
    <div className="card">
      <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: "0.75rem" }}>
        <span className="chip chip-calibrated">
          Step {stepIdx + 1} of {steps.length}
        </span>
        <Link to={`/r/${id}`} className="btn btn-outline btn-small">
          Exit cook-along
        </Link>
      </div>

      <h1 style={{ fontSize: "1.5rem", marginBottom: "1rem" }}>{step.text}</h1>

      <div className="row-gap" style={{ marginBottom: "1rem" }}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => speakStep(step.text)}
        >
          Read aloud
        </button>
      </div>

      {(step.cues || []).length > 0 ? (
        <div style={{ marginBottom: "1.25rem" }}>
          <strong>Check before moving on:</strong>
          {(step.cues || []).map((cue, idx) => (
            <label
              key={idx}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.6rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={!!checkedCues[idx]}
                onChange={(e) =>
                  setCheckedCues((prev) => ({ ...prev, [idx]: e.target.checked }))
                }
                style={{ width: "20px", height: "20px" }}
              />
              <CueChip cue={cue} />
            </label>
          ))}
        </div>
      ) : null}

      <button type="button" className="btn btn-primary" onClick={handleNext}>
        Ho gaya
      </button>
    </div>
  );
}
