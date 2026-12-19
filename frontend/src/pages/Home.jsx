import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { requestUploadUrl, startProcess, uploadAudioToS3 } from "../api";

const MAX_RECORD_SEC = 300;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function formatTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export default function Home() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [dadiName, setDadiName] = useState("");
  const [language, setLanguage] = useState("hi-IN");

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
        <h1>Save dadi&rsquo;s recipe, honestly.</h1>
        <p className="subtitle">
          Record her cooking commentary. We keep every cue and mark every &ldquo;thoda sa&rdquo; instead of guessing numbers.
        </p>

        <Link to="/r/sample-halwa" className="btn btn-secondary" style={{ width: "100%" }}>
          Try the sample recipe
        </Link>
      </div>

      {error ? <div className="error-box">{error}</div> : null}

      <form className="card" onSubmit={handleSubmit}>
        <h2>Record or upload audio</h2>

        <div className="row-gap" style={{ marginBottom: "0.75rem" }}>
          {!recording ? (
            <button
              type="button"
              className="btn btn-outline"
              onClick={startRecording}
              disabled={submitting}
            >
              Record dadi
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "auto" }}
              onClick={stopRecording}
            >
              Stop recording ({formatTime(elapsedSec)} / 05:00)
            </button>
          )}
          {audioLabel && !recording ? (
            <span style={{ fontSize: "0.9rem", color: "#166534", fontWeight: 600 }}>
              {audioLabel}
            </span>
          ) : null}
        </div>

        <label htmlFor="audio-file">Or upload an audio file (max 5 min / 10 MB)</label>
        <input
          id="audio-file"
          type="file"
          accept="audio/*"
          onChange={handleFileChange}
          disabled={recording || submitting}
        />

        <label htmlFor="recipe-title">Recipe name (optional)</label>
        <input
          id="recipe-title"
          type="text"
          placeholder="e.g. Gajar Ka Halwa"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={submitting}
        />

        <label htmlFor="dadi-name">Dadi&rsquo;s name (optional)</label>
        <input
          id="dadi-name"
          type="text"
          placeholder="e.g. Dadi / Nani"
          value={dadiName}
          onChange={(e) => setDadiName(e.target.value)}
          disabled={submitting}
        />

        <label htmlFor="language">Language</label>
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
            {submitting ? "Uploading..." : "Turn into recipe"}
          </button>
        </div>
      </form>
    </div>
  );
}
