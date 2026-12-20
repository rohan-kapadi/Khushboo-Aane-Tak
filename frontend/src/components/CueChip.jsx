const CUE_META = {
  look: { en: "Look", hi: "देखें", icon: "👀" },
  smell: { en: "Smell", hi: "सूंघें", icon: "👃" },
  sound: { en: "Sound", hi: "सुनें", icon: "👂" },
  touch: { en: "Touch", hi: "छूकर देखें", icon: "✋" },
};

export default function CueChip({ cue, lang = "en" }) {
  const type = CUE_META[cue?.type] ? cue.type : "look";
  const meta = CUE_META[type];
  const label = lang === "hi" ? meta.hi : meta.en;
  const text = lang === "hi" ? cue?.textHi || cue?.text : cue?.text;

  return (
    <div className={`cue-card cue-${type}`}>
      <span className="cue-icon" aria-hidden="true">
        {meta.icon}
      </span>
      <div>
        <strong>{label}:</strong> {text}
      </div>
    </div>
  );
}
