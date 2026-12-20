import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { requestUploadUrl, startProcess, uploadAudioToS3 } from "../api";
import {
  loadSavedRecipes,
  removeSavedRecipe,
  saveRecipeEntry,
} from "../savedRecipes";

const MAX_RECORD_SEC = 300;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function formatTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export default function Home({ lang = "en" }) {
  const navigate = useNavigate();
  const isHi = lang === "hi";
  const [title, setTitle] = useState("");
  const [dadiName, setDadiName] = useState("");
  const [language, setLanguage] = useState("hi-IN");
  const [savedRecipes, setSavedRecipes] = useState(() => loadSavedRecipes());
  const [lookupId, setLookupId] = useState("");

  const [audioBlob, setAudioBlob] = useState(null);
  const [contentType, setContentType] = useState("audio/webm");
  const [audioLabel, setAudioLabel] = useState("");

  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  async function startRecording() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const mime = (recorder.mimeType || "audio/webm").split(";")[0].trim();
        const blob = new Blob(chunksRef.current, { type: mime });
        setAudioBlob(blob);
        setContentType(mime);
        setAudioLabel(`Recorded ${(blob.size / 1024).toFixed(0)} KB`);
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
      };

      recorder.start();
      setRecording(true);
      setElapsedSec(0);
      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => {
          if (prev + 1 >= MAX_RECORD_SEC) {
            stopRecording();
            return MAX_RECORD_SEC;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      setError(`Microphone access failed: ${err.message}`);
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
  }

  function handleFileChange(e) {
    setError("");
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError("Audio file is larger than 10 MB. Please choose a shorter clip.");
      return;
    }
    const mime = (file.type || "audio/webm").split(";")[0].trim();
    setAudioBlob(file);
    setContentType(mime);
    setAudioLabel(`${file.name} (${(file.size / 1024).toFixed(0)} KB)`);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!audioBlob) return;
    setSubmitting(true);
    setError("");
    try {
      const { recipeId, uploadUrl } = await requestUploadUrl({
        contentType,
        language,
        title: title.trim() || undefined,
        dadiName: dadiName.trim() || undefined,
      });
      saveRecipeEntry({
        recipeId,
        title: title.trim() || "Dadi's Recipe",
        dadiName: dadiName.trim() || "Dadi",
      });
      await uploadAudioToS3(uploadUrl, audioBlob, contentType);
      await startProcess(recipeId);
      navigate(`/p/${recipeId}`);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="card">
        <h1>
          {isHi
            ? "दादी की रेसिपी सहेजें, ईमानदारी से।"
            : <>Save dadi&rsquo;s recipe, honestly.</>}
        </h1>
        <p className="subtitle">
          {isHi
            ? "दादी की खाना बनाने की आवाज़ रिकॉर्ड करें। हम हर संकेत रखते हैं और बिना अनुमान लगाए हर 'थोड़ा सा' अलग दिखाते हैं।"
            : <>Record her cooking commentary. We keep every cue and mark every &ldquo;thoda sa&rdquo; instead of guessing numbers.</>}
        </p>

        <Link to="/r/sample-halwa" className="btn btn-secondary" style={{ width: "100%" }}>
          {isHi ? "सैंपल रेसिपी देखें" : "Try the sample recipe"}
        </Link>
      </div>

      {error ? <div className="error-box">{error}</div> : null}

      <form className="card" onSubmit={handleSubmit}>
        <h2>{isHi ? "ऑडियो रिकॉर्ड या अपलोड करें" : "Record or upload audio"}</h2>

        <div className="row-gap" style={{ marginBottom: "0.75rem" }}>
          {!recording ? (
            <button
              type="button"
              className="btn btn-outline"
              onClick={startRecording}
              disabled={submitting}
            >
              {isHi ? "दादी की आवाज़ रिकॉर्ड करें" : "Record dadi"}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "auto" }}
              onClick={stopRecording}
            >
              {isHi
                ? `रिकॉर्डिंग रोकें (${formatTime(elapsedSec)} / 05:00)`
                : `Stop recording (${formatTime(elapsedSec)} / 05:00)`}
            </button>
          )}
          {audioLabel && !recording ? (
            <span style={{ fontSize: "0.9rem", color: "#166534", fontWeight: 600 }}>
              {audioLabel}
            </span>
          ) : null}
        </div>

        <label htmlFor="audio-file">
          {isHi
            ? "या ऑडियो फ़ाइल अपलोड करें (अधिकतम 5 मिनट / 10 MB)"
            : "Or upload an audio file (max 5 min / 10 MB)"}
        </label>
        <input
          id="audio-file"
          type="file"
          accept="audio/*"
          onChange={handleFileChange}
          disabled={recording || submitting}
        />

        <label htmlFor="recipe-title">
          {isHi ? "रेसिपी का नाम (वैकल्पिक)" : "Recipe name (optional)"}
        </label>
        <input
          id="recipe-title"
          type="text"
          placeholder={isHi ? "जैसे: गाजर का हलवा" : "e.g. Gajar Ka Halwa"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={submitting}
        />

        <label htmlFor="dadi-name">
          {isHi ? "दादी / नानी का नाम (वैकल्पिक)" : "Dadi’s name (optional)"}
        </label>
        <input
          id="dadi-name"
          type="text"
          placeholder={isHi ? "जैसे: दादी / नानी" : "e.g. Dadi / Nani"}
          value={dadiName}
          onChange={(e) => setDadiName(e.target.value)}
          disabled={submitting}
        />

        <label htmlFor="language">{isHi ? "भाषा" : "Language"}</label>
        <select
          id="language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          disabled={submitting}
        >
          <option value="hi-IN">Hindi / Hinglish (hi-IN)</option>
          <option value="en-IN">English - India (en-IN)</option>
        </select>

        <div style={{ marginTop: "1.25rem" }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!audioBlob || recording || submitting}
          >
            {submitting
              ? isHi ? "अपलोड हो रहा है..." : "Uploading..."
              : isHi ? "रेसिपी बनाएं" : "Turn into recipe"}
          </button>
        </div>
      </form>

      <div className="card">
        <h2>{isHi ? "आपकी सहेजी गई रेसिपी" : "Your Saved Recipes"}</h2>

        {savedRecipes.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon" aria-hidden="true">📖</div>
            <p style={{ margin: 0 }}>
              {isHi
                ? "इस ब्राउज़र में अभी कोई रिकॉर्डिंग सहेजी नहीं गई है। ऊपर नई रिकॉर्डिंग बनाएं या नीचे रेसिपी ID से खोलें।"
                : "No saved recipes in this browser yet. Record one above, or open an existing recipe by ID below."}
            </p>
          </div>
        ) : (
          savedRecipes.map((rec) => (
            <div key={rec.recipeId} className="ingredient-item">
              <div>
                <Link
                  to={`/r/${rec.recipeId}`}
                  style={{
                    color: "#C4501B",
                    fontWeight: 600,
                    textDecoration: "none",
                  }}
                >
                  {rec.title}
                </Link>
                <div style={{ fontSize: "0.84rem", color: "#765847" }}>
                  {rec.dadiName || "Dadi"} · {rec.recipeId}
                </div>
              </div>
              <div className="row-gap">
                <Link to={`/r/${rec.recipeId}`} className="btn btn-outline btn-small">
                  {isHi ? "खोलें" : "Open"}
                </Link>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  aria-label={`Remove ${rec.title}`}
                  onClick={() => setSavedRecipes(removeSavedRecipe(rec.recipeId))}
                >
                  ✕
                </button>
              </div>
            </div>
          ))
        )}

        <form
          className="row-gap"
          style={{ marginTop: "0.9rem" }}
          onSubmit={(e) => {
            e.preventDefault();
            const clean = lookupId.trim();
            if (clean) navigate(`/r/${encodeURIComponent(clean)}`);
          }}
        >
          <input
            type="text"
            placeholder={isHi ? "पुरानी रेसिपी ID खोलें (जैसे r_5416ea2b)" : "Open existing recipe ID (e.g. r_5416ea2b)"}
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            style={{ flex: 1 }}
            aria-label="Open existing recipe by ID"
          />
          <button type="submit" className="btn btn-outline btn-small">
            {isHi ? "खोलें" : "Open ID"}
          </button>
        </form>
      </div>
    </div>
  );
}
