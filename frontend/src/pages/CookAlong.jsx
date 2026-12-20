import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getAudioUrl, getRecipe } from "../api";
import CueChip from "../components/CueChip";
import StepVisualizer from "../components/StepVisualizer";

const CUE_LABEL_HI = {
  look: "देखें",
  smell: "सूंघें",
  sound: "सुनें",
  touch: "छूकर देखें",
};

const CUE_LABEL_EN = {
  look: "Look",
  smell: "Smell",
  sound: "Sound",
  touch: "Touch",
};

function formatTimer(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.2;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // ignore audio context restrictions
  }
}

export default function CookAlong({ lang = "en" }) {
  const { id } = useParams();
  const isHi = lang === "hi";
  const [recipe, setRecipe] = useState(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [stage, setStage] = useState("instruction"); // "instruction" | "checks"
  const [checkedCues, setCheckedCues] = useState({});
  const [speaking, setSpeaking] = useState(false);
  const [autoRead, setAutoRead] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Voice commands state
  const [voiceActive, setVoiceActive] = useState(false);
  const [lastHeard, setLastHeard] = useState("");
  const [voiceHint, setVoiceHint] = useState("");

  // Timer state
  const [timerSec, setTimerSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  // Dadi clip audio state
  const [audioUrl, setAudioUrl] = useState("");
  const [playingDadi, setPlayingDadi] = useState(false);

  const audioRef = useRef(null);
  const stopAtRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceActiveRef = useRef(false);
  const lastCommandAtRef = useRef(0);
  const isSpeakingRef = useRef(false);
  const speakCooldownTimerRef = useRef(null);
  const speakSafetyTimerRef = useRef(null);
  const recRestartTimerRef = useRef(null);

  const steps = recipe?.steps || [];
  const step = stepIdx < steps.length ? steps[stepIdx] : null;
  const stepText = step
    ? isHi
      ? step.textHi || step.text
      : step.text
    : "";

  const cues = step?.cues || [];

  const checksSpeechText = (() => {
    if (cues.length === 0) return "";
    const prefix = isHi
      ? "आगे बढ़ने से पहले जांचें:"
      : "Check before moving on:";
    const cueLines = cues
      .map((c) => {
        const label = isHi
          ? CUE_LABEL_HI[c.type] || "देखें"
          : CUE_LABEL_EN[c.type] || "Look";
        const cText = isHi ? c.textHi || c.text : c.text;
        return `${label}: ${cText}`;
      })
      .join(". ");
    return `${prefix} ${cueLines}`;
  })();

  const activeSpeechText = stage === "checks" && checksSpeechText ? checksSpeechText : stepText;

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
      voiceActiveRef.current = false;
      if (speakCooldownTimerRef.current) clearTimeout(speakCooldownTimerRef.current);
      if (speakSafetyTimerRef.current) clearTimeout(speakSafetyTimerRef.current);
      if (recRestartTimerRef.current) clearTimeout(recRestartTimerRef.current);
      isSpeakingRef.current = false;
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [id]);

  // Reset timer and stage when step changes
  useEffect(() => {
    setStage("instruction");
    setTimerRunning(false);
    setTimerSec(step?.durationMin ? Math.round(Number(step.durationMin) * 60) : 0);
  }, [stepIdx, step?.durationMin]);

  // Countdown tick
  useEffect(() => {
    if (!timerRunning || timerSec <= 0) return;
    const interval = setInterval(() => {
      setTimerSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playBeep();
          if ("speechSynthesis" in window) {
            const msg = isHi ? "समय पूरा हुआ!" : "Time's up!";
            const u = new SpeechSynthesisUtterance(msg);
            u.lang = isHi ? "hi-IN" : "en-IN";
            window.speechSynthesis.speak(u);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning, timerSec, isHi]);

  const speakText = useCallback(
    (textToSpeak) => {
      if (!textToSpeak || !("speechSynthesis" in window)) return;
      if (speakCooldownTimerRef.current) {
        clearTimeout(speakCooldownTimerRef.current);
      }
      if (speakSafetyTimerRef.current) {
        clearTimeout(speakSafetyTimerRef.current);
      }
      isSpeakingRef.current = true;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(textToSpeak);
      const hasDevanagari = /[\u0900-\u097F]/.test(textToSpeak);
      const targetLang = isHi || hasDevanagari ? "hi-IN" : "en-IN";
      utter.lang = targetLang;
      const voices = window.speechSynthesis.getVoices();
      const match = voices.find((v) =>
        v.lang.toLowerCase().startsWith(targetLang.split("-")[0].toLowerCase())
      );
      if (match) utter.voice = match;
      const clearSpeaking = () => {
        if (speakSafetyTimerRef.current) clearTimeout(speakSafetyTimerRef.current);
        setSpeaking(false);
        speakCooldownTimerRef.current = setTimeout(() => {
          isSpeakingRef.current = false;
        }, 450);
      };
      utter.onend = clearSpeaking;
      utter.onerror = clearSpeaking;
      // Safety net in case Chrome speechSynthesis drops onend
      speakSafetyTimerRef.current = setTimeout(() => {
        isSpeakingRef.current = false;
        setSpeaking(false);
      }, 15000);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    },
    [isHi]
  );

  // Auto-read when moving to a new step, stage, or switching language
  useEffect(() => {
    if (autoRead && activeSpeechText) {
      speakText(activeSpeechText);
    }
  }, [autoRead, stepIdx, stage, lang, activeSpeechText, speakText]);

  const goToNextStep = useCallback(() => {
    if (speakCooldownTimerRef.current) clearTimeout(speakCooldownTimerRef.current);
    if (speakSafetyTimerRef.current) clearTimeout(speakSafetyTimerRef.current);
    isSpeakingRef.current = false;
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setPlayingDadi(false);
    setSpeaking(false);
    setVoiceHint("");
    setCheckedCues({});
    setStage("instruction");
    setStepIdx((prev) => prev + 1);
  }, []);

  const handleHoGaya = useCallback(() => {
    if (stage === "instruction" && cues.length > 0) {
      if (speakCooldownTimerRef.current) clearTimeout(speakCooldownTimerRef.current);
      if (speakSafetyTimerRef.current) clearTimeout(speakSafetyTimerRef.current);
      isSpeakingRef.current = false;
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setVoiceHint("");
      setStage("checks");
      return;
    }
    goToNextStep();
  }, [stage, cues.length, goToNextStep]);

  const handleHearDadi = useCallback(async () => {
    if (!step?.clip) return;
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        setSpeaking(false);
      }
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
            setPlayingDadi(false);
          }
        });
        audioRef.current.addEventListener("ended", () => {
          stopAtRef.current = null;
          setPlayingDadi(false);
        });
      }
      const audio = audioRef.current;
      audio.pause();
      audio.currentTime = Number(step.clip.start) || 0;
      stopAtRef.current = Number(step.clip.end) || null;
      setPlayingDadi(true);
      await audio.play();
    } catch (err) {
      setError(`Could not play audio clip: ${err.message}`);
    }
  }, [audioUrl, id, step]);

  const handlersRef = useRef({});
  handlersRef.current = {
    handleHoGaya,
    goToNextStep,
    speakText,
    activeSpeechText,
    handleHearDadi,
    stage,
    isHi,
  };

  function toggleVoiceCommands() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError(
        isHi
          ? "इस ब्राउज़र में वॉइस कमांड समर्थित नहीं हैं (Chrome/Edge आज़माएं)।"
          : "Voice commands are not supported in this browser (try Chrome/Edge)."
      );
      return;
    }

    if (voiceActive) {
      voiceActiveRef.current = false;
      setVoiceActive(false);
      setVoiceHint("");
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = isHi ? "hi-IN" : "en-IN";

    rec.onresult = (event) => {
      if (isSpeakingRef.current) return;
      const latest = event.results[event.results.length - 1];
      const transcript = (latest?.[0]?.transcript || "").trim().toLowerCase();
      if (!transcript) return;
      setLastHeard(transcript);

      const now = Date.now();
      if (now - lastCommandAtRef.current < 1200) return;

      const {
        handleHoGaya: hoGayaFn,
        goToNextStep: nextStepFn,
        speakText: speakFn,
        activeSpeechText: speechTxt,
        handleHearDadi: dadiFn,
        stage: curStage,
        isHi: hiMode,
      } = handlersRef.current;

      const saidYes =
        /\b(ha|haan|han|hanji|haanji|yes|yeah|yep|yup|ok|okay|ready)\b/.test(transcript) ||
        transcript.includes("हाँ") ||
        transcript.includes("हां");
      const saidNo =
        /\b(nahi|nahin|no|nope|wait|ruko)\b/.test(transcript) ||
        transcript.includes("नहीं");
      const saidHoGaya =
        transcript.includes("ho gaya") ||
        transcript.includes("हो गया") ||
        transcript.includes("next") ||
        transcript.includes("aage") ||
        transcript.includes("आगे") ||
        transcript.includes("done");
      const saidRepeat =
        transcript.includes("repeat") ||
        transcript.includes("phir se") ||
        transcript.includes("फिर से") ||
        transcript.includes("read") ||
        transcript.includes("again");
      const saidDadi =
        transcript.includes("dadi") ||
        transcript.includes("दादी") ||
        transcript.includes("clip");

      if (saidRepeat) {
        lastCommandAtRef.current = now;
        speakFn(speechTxt);
      } else if (saidDadi) {
        lastCommandAtRef.current = now;
        dadiFn();
      } else if (curStage === "instruction" && saidHoGaya) {
        lastCommandAtRef.current = now;
        hoGayaFn();
      } else if (curStage === "checks") {
        if (saidYes || saidHoGaya) {
          lastCommandAtRef.current = now;
          nextStepFn();
        } else if (saidNo) {
          lastCommandAtRef.current = now;
          const waitMsg = hiMode
            ? "ठीक है, समय लें। तैयार होने पर हाँ बोलें।"
            : "Okay, take your time. Say Yes or Haan when ready.";
          setVoiceHint(waitMsg);
          speakFn(waitMsg);
        }
      }
    };

    rec.onend = () => {
      if (voiceActiveRef.current) {
        if (recRestartTimerRef.current) clearTimeout(recRestartTimerRef.current);
        recRestartTimerRef.current = setTimeout(() => {
          if (!voiceActiveRef.current) return;
          try {
            rec.lang = handlersRef.current.isHi ? "hi-IN" : "en-IN";
            rec.start();
          } catch {
            // ignore if already started
          }
        }, 250);
      }
    };

    rec.onerror = (e) => {
      if (e?.error === "not-allowed" || e?.error === "service-not-allowed") {
        voiceActiveRef.current = false;
        setVoiceActive(false);
        setError(
          handlersRef.current.isHi
            ? "माइक्रोफ़ोन की अनुमति नहीं मिली।"
            : "Microphone permission denied for voice commands."
        );
      }
    };

    recognitionRef.current = rec;
    voiceActiveRef.current = true;
    setVoiceActive(true);
    rec.start();
  }

  function handleReadButton() {
    if (!("speechSynthesis" in window)) {
      setError(
        isHi
          ? "इस ब्राउज़र में पढ़कर सुनाना समर्थित नहीं है।"
          : "Read aloud is not supported in this browser."
      );
      return;
    }
    if (speaking) {
      if (speakCooldownTimerRef.current) clearTimeout(speakCooldownTimerRef.current);
      if (speakSafetyTimerRef.current) clearTimeout(speakSafetyTimerRef.current);
      isSpeakingRef.current = false;
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    speakText(activeSpeechText);
  }

  if (loading) {
    return (
      <div className="card" aria-busy="true" aria-label="Loading cook-along">
        <div className="skeleton-line skeleton-short" />
        <div className="skeleton-line skeleton-title" />
        <div className="skeleton-line skeleton-block" />
      </div>
    );
  }

  if (error && !recipe) {
    return (
      <div className="error-box">
        <div>{error || (isHi ? "रेसिपी नहीं मिली।" : "Recipe not found.")}</div>
        <div style={{ marginTop: "0.75rem" }}>
          <Link to={`/r/${id}`} className="btn btn-outline btn-small">
            {isHi ? "रेसिपी पर वापस जाएं" : "Back to recipe"}
          </Link>
        </div>
      </div>
    );
  }

  if (!recipe || stepIdx >= steps.length) {
    return (
      <div className="card" style={{ textAlign: "center", padding: "2rem 1.25rem" }}>
        <h1>{isHi ? "बन गया! मज़े से खाएं!" : "Enjoy!"}</h1>
        <p className="subtitle">
          {isHi ? (
            <>
              आपने <strong>{recipe?.title}</strong> बना ली है।
            </>
          ) : (
            <>
              You finished cooking <strong>{recipe?.title}</strong>.
            </>
          )}
        </p>
        <div className="row-gap" style={{ justifyContent: "center" }}>
          <Link to={`/r/${id}`} className="btn btn-primary" style={{ width: "auto" }}>
            {isHi ? "रेसिपी पर वापस जाएं" : "Back to recipe"}
          </Link>
          <Link to="/" className="btn btn-outline">
            {isHi ? "होम" : "Home"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      {error ? <div className="error-box">{error}</div> : null}

      <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: "0.75rem" }}>
        <span className="chip chip-calibrated">
          {isHi
            ? `चरण ${stepIdx + 1} / ${steps.length}`
            : `Step ${stepIdx + 1} of ${steps.length}`}
        </span>

        <Link to={`/r/${id}`} className="btn btn-outline btn-small">
          {isHi ? "बाहर निकलें" : "Exit"}
        </Link>
      </div>

      <h1 style={{ fontSize: "1.55rem", marginBottom: "1rem" }}>{stepText}</h1>

      <StepVisualizer
        key={stepIdx}
        step={step}
        stepIdx={stepIdx}
        totalSteps={steps.length}
        allSteps={steps}
        ingredients={recipe.ingredients || []}
        lang={lang}
      />

      <div className="row-gap" style={{ marginBottom: "0.9rem" }}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleReadButton}
        >
          {speaking
            ? isHi ? "रोकें" : "Stop reading"
            : isHi ? "पढ़कर सुनाएं" : "Read aloud"}
        </button>

        {step.clip ? (
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleHearDadi}
          >
            {playingDadi
              ? isHi ? "दादी बोल रही हैं..." : "Playing dadi..."
              : isHi ? "दादी की आवाज़" : "Hear dadi"}
          </button>
        ) : null}

        <button
          type="button"
          className={`btn btn-small ${voiceActive ? "btn-primary" : "btn-outline"}`}
          style={{ width: "auto" }}
          onClick={toggleVoiceCommands}
        >
          {voiceActive
            ? isHi ? "वॉइस: सुन रहा है..." : "Voice: Listening..."
            : isHi ? "बोलकर चलाएं" : "Hands-free voice"}
        </button>
      </div>

      <div className="row-gap" style={{ marginBottom: "1rem", fontSize: "0.88rem" }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", margin: 0, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={autoRead}
            onChange={(e) => setAutoRead(e.target.checked)}
            style={{ width: "18px", height: "18px" }}
          />
          {isHi ? "हर चरण अपने-आप पढ़ें" : "Auto-read each step"}
        </label>
        {voiceActive ? (
          <span className="voice-pill">
            {stage === "checks"
              ? isHi
                ? 'बोलें: "Haan / Yes" या "Nahi / No"'
                : 'Say "Haan / Yes" or "Nahi / No"'
              : isHi
                ? 'बोलें: "Ho gaya", "Repeat", या "Dadi"'
                : 'Say "Ho gaya", "Repeat", or "Dadi"'}
            {lastHeard ? ` · "${lastHeard}"` : ""}
          </span>
        ) : null}
      </div>

      {voiceHint ? (
        <div className="confirm-banner" role="status" style={{ background: "#FEF3C7", color: "#92400E", borderColor: "#FDE68A" }}>
          {voiceHint}
        </div>
      ) : null}

      <div className="timer-box">
        <div className="row-gap" style={{ justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: "0.82rem", color: "#765847", fontWeight: 600 }}>
              {isHi ? "स्टेप टाइमर" : "STEP TIMER"}
            </div>
            <div className="timer-display">{formatTimer(timerSec)}</div>
          </div>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => setTimerSec((s) => s + 120)}
            >
              {isHi ? "+2 मिनट" : "+2 min"}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => setTimerSec((s) => s + 300)}
            >
              {isHi ? "+5 मिनट" : "+5 min"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={timerSec === 0}
              onClick={() => setTimerRunning((r) => !r)}
            >
              {timerRunning
                ? isHi ? "रुकें" : "Pause"
                : isHi ? "शुरू" : "Start"}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => {
                setTimerRunning(false);
                setTimerSec(0);
              }}
            >
              {isHi ? "रीसेट" : "Reset"}
            </button>
          </div>
        </div>
      </div>

      {cues.length > 0 ? (
        <div
          style={{
            marginBottom: "1.25rem",
            padding: stage === "checks" ? "0.85rem" : "0",
            borderRadius: "12px",
            border: stage === "checks" ? "2px solid #E8912D" : "none",
            background: stage === "checks" ? "#FFFDF8" : "transparent",
          }}
        >
          <strong>
            {isHi ? "आगे बढ़ने से पहले जांचें:" : "Check before moving on:"}
          </strong>
          {cues.map((cue, idx) => (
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
                onChange={(e) => {
                  setVoiceHint("");
                  setCheckedCues((prev) => ({ ...prev, [idx]: e.target.checked }));
                }}
                style={{ width: "20px", height: "20px" }}
              />
              <CueChip cue={cue} lang={lang} />
            </label>
          ))}
        </div>
      ) : null}

      <button type="button" className="btn btn-primary" onClick={handleHoGaya}>
        {stage === "checks"
          ? isHi
            ? "हाँ, आगे बढ़ें"
            : "Yes, next step"
          : isHi
            ? "हो गया"
            : "Ho gaya"}
      </button>
    </div>
  );
}
