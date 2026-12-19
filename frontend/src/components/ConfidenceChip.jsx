const LABELS = {
  said: "Said",
  calibrated: "Calibrated",
  estimated: "Estimated",
};

export default function ConfidenceChip({ basis }) {
  const key = LABELS[basis] ? basis : "estimated";
  return <span className={`chip chip-${key}`}>{LABELS[key]}</span>;
}
