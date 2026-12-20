import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getRecipe } from "../api";

const STEPS = [
  { key: "UPLOADED", label: "Uploaded" },
  { key: "TRANSCRIBING", label: "Transcribing" },
  { key: "EXTRACTING", label: "Understanding" },
  { key: "READY", label: "Ready" },
];

function getStepIndex(status) {
  const idx = STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

export default function Processing({ lang = "en" }) {
  const { id } = useParams();
  const isHi = lang === "hi";
  const navigate = useNavigate();
  const [status, setStatus] = useState("UPLOADED");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let timer = null;

    async function poll() {
      try {
        const recipe = await getRecipe(id);
        if (!active) return;

        setStatus(recipe.status || "UPLOADED");

        if (recipe.status === "READY") {
          navigate(`/r/${id}`, { replace: true });
          return;
        }
        if (recipe.status === "FAILED") {
          setError(recipe.error || "Could not process this recording.");
          return;
        }
        timer = setTimeout(poll, 3000);
      } catch (err) {
        if (!active) return;
        setError(err.message);
      }
    }

    poll();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [id, navigate]);

  const currentIdx = getStepIndex(status);

  return (
    <div className="card">
      <h1>{isHi ? "दादी की रेसिपी तैयार हो रही है..." : <>Preparing dadi&rsquo;s recipe...</>}</h1>
      <p className="subtitle">
        {isHi ? "इसमें आमतौर पर 10–25 सेकंड लगते हैं।" : "This usually takes 10–25 seconds."}
      </p>

      <ul className="progress-list">
        {STEPS.map((step, idx) => {
          let cls = "progress-step";
          let badge = "○";
          if (!error && idx < currentIdx) {
            cls += " done";
            badge = "✓";
          } else if (!error && idx === currentIdx) {
            cls += " active";
            badge = "●";
          }
          return (
            <li key={step.key} className={cls}>
              <span>{badge}</span>
              <span>{step.label}</span>
            </li>
          );
        })}
      </ul>

      {error ? (
        <div className="error-box">
          <strong>Something went wrong:</strong> {error}
          <div className="row-gap" style={{ marginTop: "0.75rem" }}>
            <Link to="/r/sample-halwa" className="btn btn-secondary btn-small">
              Try the sample instead
            </Link>
            <Link to="/" className="btn btn-outline btn-small">
              Back to home
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
