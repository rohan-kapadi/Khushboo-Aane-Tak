import { useEffect, useMemo, useState } from "react";

const ALIAS_GROUPS = [
  ["carrot", "carrots", "gajar", "गाजर"],
  ["ghee", "घी", "butter", "oil", "तेल"],
  ["milk", "doodh", "doot", "दूध", "दूट", "दूड"],
  ["sugar", "cheeni", "chini", "चीनी", "jaggery", "gud", "गुड़"],
  ["cashew", "cashews", "almond", "almonds", "kaju", "badam", "nut", "nuts", "काजू", "बादाम", "बदाम"],
  ["cardamom", "elaichi", "इलायची", "spice"],
  ["khoya", "mawa", "मावा", "खोया"],
  ["water", "paani", "pani", "पानी"],
  ["salt", "namak", "नमक"],
];

const VISUAL_STYLE = {
  produce: { stream: "#E04E1A", bowl: "#E5E7EB", rim: "#9CA3AF", mode: "particles", labelColor: "#1F2937" },
  fat: { stream: "#F59E0B", bowl: "#FDE68A", rim: "#D97706", mode: "liquid", labelColor: "#78350F" },
  liquid: { stream: "#FFFDF7", bowl: "#CBD5E1", rim: "#64748B", mode: "liquid", labelColor: "#0F172A" },
  sweetener: { stream: "#F8FAFC", bowl: "#FDE2E4", rim: "#C08497", mode: "particles", labelColor: "#4A1D2C" },
  grain: { stream: "#D4A373", bowl: "#E6CCB2", rim: "#9C6644", mode: "particles", labelColor: "#3B2418" },
  spice: { stream: "#A3B18A", bowl: "#E9C46A", rim: "#B0892F", mode: "pinch", labelColor: "#3B2418" },
  salt: { stream: "#F8FAFC", bowl: "#E2E8F0", rim: "#94A3B8", mode: "pinch", labelColor: "#1E293B" },
  other: { stream: "#E8912D", bowl: "#F3E8D8", rim: "#B08968", mode: "particles", labelColor: "#3B2418" },
};

const BASIS_COLOR = {
  said: "#16A34A",
  calibrated: "#D97706",
  estimated: "#6B7280",
};

const HINDI_NAME_MAP = [
  { keys: ["carrot", "gajar", "गाजर"], hi: "गाजर", en: "Carrots" },
  { keys: ["ghee", "घी"], hi: "घी", en: "Ghee" },
  { keys: ["milk", "doodh", "doot", "दूध"], hi: "दूध", en: "Milk" },
  { keys: ["sugar", "cheeni", "chini", "चीनी"], hi: "चीनी", en: "Sugar" },
  { keys: ["cashew", "almond", "kaju", "badam", "काजू", "बादाम"], hi: "काजू-बादाम", en: "Cashews & Almonds" },
  { keys: ["cardamom", "elaichi", "इलायची"], hi: "इलायची", en: "Cardamom" },
  { keys: ["khoya", "mawa", "मावा", "खोया"], hi: "खोया", en: "Khoya" },
  { keys: ["water", "paani", "pani", "पानी"], hi: "पानी", en: "Water" },
  { keys: ["salt", "namak", "नमक"], hi: "नमक", en: "Salt" },
];

function getIngredientLabel(ing, isHi) {
  if (!ing) return "";
  if (isHi && ing.nameHi) return ing.nameHi;
  const raw = (ing.name || "").trim();
  const lower = raw.toLowerCase();
  for (const entry of HINDI_NAME_MAP) {
    if (entry.keys.some((k) => lower.includes(k))) {
      return isHi ? entry.hi : entry.en;
    }
  }
  return raw.replace(/\([^)]*\)/g, "").trim() || raw;
}

function formatBowlQuantity(q) {
  if (!q) return "";
  if (q.value !== null && q.value !== undefined) {
    const val = Number(q.value);
    const numStr = Number.isFinite(val) ? String(Math.round(val * 100) / 100) : String(q.value);
    return `${numStr} ${q.unit || ""}`.trim();
  }
  return q.unit || "to taste";
}

function tokenize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[,.;:!?()"'—\-।/]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function ingredientMatchesStep(ing, stepTextCombined) {
  const haystack = (stepTextCombined || "").toLowerCase();
  const ingText = `${ing.name || ""} ${ing.said || ""}`.toLowerCase();

  // Check semantic alias groups (works across English, Hinglish, and Devanagari)
  for (const group of ALIAS_GROUPS) {
    const ingInGroup = group.some((kw) => ingText.includes(kw));
    if (ingInGroup && group.some((kw) => haystack.includes(kw))) {
      return true;
    }
  }

  // Fallback: match significant words from ingredient name
  const stopWords = new Set(["red", "winter", "fresh", "chopped", "grated", "full", "cream", "desi", "powder", "and", "of", "the", "ek", "thoda", "thodi", "sa", "si", "kilo", "katori", "mutthi", "chutki", "bhar"]);
  const words = tokenize(ing.name).filter((w) => !stopWords.has(w));
  return words.some((w) => w.length >= 3 && haystack.includes(w));
}

function isPrepGrateStep(step) {
  const combined = `${step?.text || ""} ${step?.textHi || ""} ${step?.originalQuote || ""}`.toLowerCase();
  const isCookingInKadhai =
    combined.includes("kadhai") ||
    combined.includes("कढ़ाई") ||
    combined.includes("कड़ाही") ||
    combined.includes("roast") ||
    combined.includes("simmer") ||
    combined.includes("boil") ||
    combined.includes("fry") ||
    combined.includes("bhuno") ||
    combined.includes("भूनें") ||
    combined.includes("पकाएं") ||
    Boolean(step?.heat);
  if (isCookingInKadhai) return false;

  return (
    /\bgrate\b|\bgrating\b/.test(combined) ||
    combined.includes("kaddukas") ||
    combined.includes("कद्दूकस") ||
    combined.includes("कडू कस")
  );
}

function getKadhaiFill(stepIdx, totalSteps) {
  if (totalSteps <= 1) return { color: "#C4501B", height: 42 };
  const ratio = stepIdx / (totalSteps - 1);
  if (ratio < 0.35) return { color: "#E05A2B", height: 34 };
  if (ratio < 0.65) return { color: "#E89B62", height: 46 };
  if (ratio < 0.9) return { color: "#C94A18", height: 50 };
  return { color: "#B13B12", height: 52 };
}

export default function StepVisualizer({
  step,
  stepIdx,
  totalSteps,
  allSteps = [],
  ingredients = [],
  lang = "en",
}) {
  const isHi = lang === "hi";
  const isGrating = useMemo(() => isPrepGrateStep(step), [step]);

  const stepIngredients = useMemo(() => {
    if (!step) return [];
    const combined = `${step.text || ""} ${step.textHi || ""} ${step.originalQuote || ""}`;
    const matchedHere = ingredients.filter((ing) => ingredientMatchesStep(ing, combined));

    // Exclude ingredients already introduced in earlier steps so later steps
    // only animate the NEW ingredient(s) being added in the current step.
    const earlierIds = new Set();
    for (let i = 0; i < stepIdx; i += 1) {
      const prev = allSteps[i];
      if (!prev) continue;
      const prevCombined = `${prev.text || ""} ${prev.textHi || ""} ${prev.originalQuote || ""}`;
      for (const ing of ingredients) {
        if (ingredientMatchesStep(ing, prevCombined)) {
          earlierIds.add(ing.id);
        }
      }
    }

    const newlyAdded = matchedHere.filter((ing) => !earlierIds.has(ing.id));
    if (newlyAdded.length > 0) return newlyAdded;

    // On Step 1 (or if step has no new ingredient), fall back to showing matched ingredients only on Step 1
    return stepIdx === 0 ? matchedHere : [];
  }, [step, stepIdx, allSteps, ingredients]);

  const [activeIdx, setActiveIdx] = useState(0);

  // Reset to first ingredient whenever the step changes
  useEffect(() => {
    setActiveIdx(0);
  }, [stepIdx]);

  // Cycle through step ingredients one by one
  useEffect(() => {
    if (stepIngredients.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % stepIngredients.length);
    }, 3200);
    return () => clearInterval(timer);
  }, [stepIdx, stepIngredients.length]);

  if (!step) return null;

  const activeIng = stepIngredients[activeIdx] || null;
  const style = VISUAL_STYLE[activeIng?.category] || VISUAL_STYLE.other;
  const qtyText = formatBowlQuantity(activeIng?.quantity);
  const ingLabel = getIngredientLabel(activeIng, isHi);
  const basisColor = BASIS_COLOR[activeIng?.quantity?.basis] || BASIS_COLOR.estimated;
  const fill = getKadhaiFill(stepIdx, totalSteps);
  const heat = step.heat || null;
  const flameScale = heat === "high" ? 1.25 : heat === "medium" ? 0.95 : heat === "low" ? 0.65 : 0;

  return (
    <div className="visualizer-wrap" aria-label="2D step cooking visualizer">
      <div className="visualizer-header">
        <span className="visualizer-badge">
          {isHi ? `चरण ${stepIdx + 1} दृश्य` : `Step ${stepIdx + 1} Visual`}
        </span>
        {activeIng ? (
          <span className="visualizer-caption">
            <span
              className="basis-dot"
              style={{ backgroundColor: basisColor }}
              aria-hidden="true"
            />
            {isGrating
              ? isHi
                ? `कद्दूकस: ${ingLabel} (${qtyText})`
                : `Grating: ${ingLabel} (${qtyText})`
              : isHi
                ? `डाल रहे हैं: ${ingLabel} (${qtyText})`
                : `Adding: ${ingLabel} (${qtyText})`}
          </span>
        ) : (
          <span className="visualizer-caption">
            {isHi ? "कड़ाही में चलाते हुए पकाएं" : "Stirring & cooking in kadhai"}
          </span>
        )}
      </div>

      <svg
        viewBox="0 0 420 230"
        className="visualizer-svg"
        role="img"
        aria-label={
          activeIng
            ? `${activeIng.name}, ${qtyText} being added into the kadhai`
            : "Hand stirring halwa in the kadhai"
        }
      >
        {/* Warm kitchen counter & backdrop */}
        <rect x="0" y="0" width="420" height="230" rx="14" fill="#FFF3DC" />
        <rect x="0" y="192" width="420" height="38" fill="#E8D2B0" />
        <line x1="0" y1="192" x2="420" y2="192" stroke="#D2B48C" strokeWidth="2" />

        {/* Stove burner stand */}
        {!isGrating ? (
          <g>
            <rect x="132" y="182" width="156" height="10" rx="4" fill="#4A3F35" />
            <rect x="150" y="176" width="120" height="6" rx="2" fill="#2D2620" />
            {/* Flame under kadhai */}
            {flameScale > 0 ? (
              <g
                className="viz-flame"
                style={{ transformOrigin: "210px 176px" }}
              >
                <path
                  d={`M 178 176 Q 186 ${176 - 18 * flameScale} 194 176 Q 202 ${176 - 24 * flameScale} 210 176 Q 218 ${176 - 24 * flameScale} 226 176 Q 234 ${176 - 18 * flameScale} 242 176 Z`}
                  fill="#F97316"
                />
                <path
                  d={`M 188 176 Q 196 ${176 - 11 * flameScale} 204 176 Q 210 ${176 - 14 * flameScale} 216 176 Q 224 ${176 - 11 * flameScale} 232 176 Z`}
                  fill="#60A5FA"
                  opacity="0.85"
                />
              </g>
            ) : null}
          </g>
        ) : null}

        {/* Steam wisps when cooking */}
        {!isGrating && heat ? (
          <g className="viz-steam" opacity="0.55" fill="none" stroke="#9C8470" strokeWidth="2.5" strokeLinecap="round">
            <path d="M 180 112 Q 174 96 182 82" />
            <path d="M 210 108 Q 216 90 208 74" />
            <path d="M 240 112 Q 234 96 242 82" />
          </g>
        ) : null}

        {/* Container: Mixing bowl (grating) OR Kadhai (cooking) */}
        {isGrating ? (
          <g>
            {/* Steel prep bowl with quantity written on it */}
            <path
              d="M 118 128 Q 124 190 210 190 Q 296 190 302 128 Z"
              fill="#CBD5E1"
              stroke="#64748B"
              strokeWidth="3"
            />
            <ellipse cx="210" cy="128" rx="92" ry="12" fill="#E2E8F0" stroke="#64748B" strokeWidth="2.5" />
            {/* Grated carrot pile inside bowl */}
            <path
              d="M 135 128 Q 210 92 285 128 Q 210 138 135 128 Z"
              fill="#EA580C"
            />
            {/* Quantity & product name printed right on the prep bowl */}
            {qtyText || ingLabel ? (
              <g>
                <rect x="156" y="142" width="108" height="38" rx="9" fill="#FFFFFF" stroke={basisColor} strokeWidth="2" />
                <text
                  x="210"
                  y="159"
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="700"
                  fill="#3B2418"
                >
                  {qtyText}
                </text>
                <text
                  x="210"
                  y="174"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="600"
                  fill="#765847"
                >
                  {ingLabel}
                </text>
              </g>
            ) : null}
            {/* Animated hand grating a carrot */}
            <g className="viz-grate-hand">
              <ellipse cx="242" cy="70" rx="14" ry="30" transform="rotate(-24 242 70)" fill="#EA580C" />
              <path d="M 225 46 Q 230 34 240 42" stroke="#16A34A" strokeWidth="3.5" fill="none" strokeLinecap="round" />
              {/* Stylized hand */}
              <path
                d="M 248 44 Q 268 38 292 48 L 320 56 L 316 74 L 272 68 Q 250 70 242 58 Z"
                fill="#E0AC89"
                stroke="#B07D5B"
                strokeWidth="2"
              />
            </g>
            {/* Falling grated shreds */}
            <g className="viz-pour-particles" fill="#EA580C">
              <rect x="200" y="90" width="3" height="10" rx="1.5" />
              <rect x="212" y="95" width="3" height="11" rx="1.5" transform="rotate(14 212 95)" />
              <rect x="222" y="88" width="3" height="10" rx="1.5" transform="rotate(-12 222 88)" />
            </g>
          </g>
        ) : (
          <g>
            {/* Kadhai side handles */}
            <path d="M 110 124 Q 90 112 104 102 Q 116 98 122 116" fill="none" stroke="#3B2418" strokeWidth="6" strokeLinecap="round" />
            <path d="M 310 124 Q 330 112 316 102 Q 304 98 298 116" fill="none" stroke="#3B2418" strokeWidth="6" strokeLinecap="round" />
            {/* Kadhai body */}
            <path
              d="M 110 118 Q 116 180 210 180 Q 304 180 310 118 Z"
              fill="#3F3F46"
              stroke="#18181B"
              strokeWidth="3"
            />
            <ellipse cx="210" cy="118" rx="100" ry="14" fill="#27272A" stroke="#18181B" strokeWidth="2.5" />
            {/* Halwa fill inside kadhai (progresses with step) */}
            <ellipse
              cx="210"
              cy={124 - (fill.height - 34) * 0.22}
              rx="86"
              ry={11 + (fill.height - 34) * 0.08}
              fill={fill.color}
            />
            {/* Highlight shimmer */}
            <ellipse cx="185" cy="118" rx="22" ry="3.5" fill="#FDE68A" opacity="0.35" />

            {/* Pouring hand + bowl when step adds an ingredient */}
            {activeIng ? (
              <g key={`${stepIdx}-${activeIng.id}`}>
                {/* Pour stream / particles into kadhai */}
                {style.mode === "liquid" ? (
                  <path
                    className="viz-pour-stream"
                    d="M 224 72 Q 214 96 210 122"
                    stroke={style.stream}
                    strokeWidth="7"
                    strokeLinecap="round"
                    fill="none"
                  />
                ) : style.mode === "pinch" ? (
                  <g className="viz-pour-particles" fill={style.stream}>
                    <circle cx="210" cy="84" r="2.6" />
                    <circle cx="218" cy="94" r="2.2" />
                    <circle cx="204" cy="100" r="2.4" />
                    <circle cx="214" cy="110" r="2" />
                  </g>
                ) : (
                  <g className="viz-pour-particles" fill={style.stream} stroke="#B45309" strokeWidth="0.6">
                    <circle cx="218" cy="82" r="4" />
                    <circle cx="208" cy="94" r="3.5" />
                    <circle cx="216" cy="106" r="4" />
                    <circle cx="204" cy="114" r="3.2" />
                  </g>
                )}

                {/* Tilted bowl + hand pouring */}
                <g className="viz-tilt-bowl" style={{ transformOrigin: "268px 54px" }}>
                  {/* Bowl / Katori */}
                  <path
                    d="M 212 46 Q 216 94 265 94 Q 314 94 318 46 Z"
                    fill={style.bowl}
                    stroke={style.rim}
                    strokeWidth="2.5"
                  />
                  <ellipse cx="265" cy="46" rx="53" ry="9" fill="#FFFFFF" opacity="0.55" stroke={style.rim} strokeWidth="2" />
                  {/* Dynamic quantity & product name written right on the bowl */}
                  <text
                    x="265"
                    y="68"
                    textAnchor="middle"
                    fontSize="13.5"
                    fontWeight="700"
                    fill={style.labelColor}
                  >
                    {qtyText || ingLabel}
                  </text>
                  {qtyText && ingLabel ? (
                    <text
                      x="265"
                      y="84"
                      textAnchor="middle"
                      fontSize="10.2"
                      fontWeight="600"
                      fill={style.labelColor}
                      opacity="0.9"
                    >
                      {ingLabel}
                    </text>
                  ) : null}
                  {/* Stylized hand holding the bowl */}
                  <path
                    d="M 304 42 Q 332 34 364 42 L 398 46 L 394 68 L 330 66 Q 306 66 300 54 Z"
                    fill="#E0AC89"
                    stroke="#B07D5B"
                    strokeWidth="2"
                  />
                </g>
              </g>
            ) : (
              /* Hand stirring kadhai with ladle when no new ingredient */
              <g className="viz-stir-hand" style={{ transformOrigin: "210px 120px" }}>
                <line x1="212" y1="118" x2="292" y2="54" stroke="#8B5A2B" strokeWidth="7" strokeLinecap="round" />
                <ellipse cx="208" cy="120" rx="14" ry="5" fill="#6B7280" />
                <path
                  d="M 278 46 Q 304 34 336 44 L 368 50 L 364 68 L 306 62 Q 282 62 276 54 Z"
                  fill="#E0AC89"
                  stroke="#B07D5B"
                  strokeWidth="2"
                />
              </g>
            )}
          </g>
        )}
      </svg>

      {/* Clickable ingredient switcher when a step adds multiple NEW ingredients */}
      {stepIngredients.length > 1 ? (
        <div className="viz-ing-pills" role="group" aria-label="Ingredients in this step">
          {stepIngredients.map((ing, idx) => (
            <button
              key={ing.id}
              type="button"
              className={`pill-btn ${idx === activeIdx ? "active" : ""}`}
              onClick={() => setActiveIdx(idx)}
            >
              {getIngredientLabel(ing, isHi)} ({formatBowlQuantity(ing.quantity)})
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
