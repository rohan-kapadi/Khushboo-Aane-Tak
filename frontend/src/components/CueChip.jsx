const CUE_META = {
  look: { label: "Look", icon: "👀" },
  smell: { label: "Smell", icon: "👃" },
  sound: { label: "Sound", icon: "👂" },
  touch: { label: "Touch", icon: "✋" },
};

export default function CueChip({ cue }) {
  const type = CUE_META[cue?.type] ? cue.type : "look";
  const meta = CUE_META[type];
  return (
    <div className={`cue-card cue-${type}`}>
      <span className="cue-icon" aria-hidden="true">
        {meta.icon}
      </span>
      <div>
        <strong>{meta.label}:</strong> {cue.text}
      </div>
    </div>
  );
}
