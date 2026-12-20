import { useEffect, useState } from "react";
import { HashRouter, Link, Route, Routes } from "react-router-dom";
import CookAlong from "./pages/CookAlong";
import Home from "./pages/Home";
import Processing from "./pages/Processing";
import Recipe from "./pages/Recipe";

const LANG_KEY = "andaaz_lang";

export default function App() {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem(LANG_KEY) === "hi" ? "hi" : "en";
    } catch {
      return "en";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  return (
    <HashRouter>
      <div className="app-shell">
        <header className="app-header">
          <Link to="/" className="brand-link">
            Khusboo Aane Tak
          </Link>
          <div className="pill-group no-print" role="group" aria-label="App language">
            <button
              type="button"
              className={`pill-btn ${lang === "en" ? "active" : ""}`}
              onClick={() => setLang("en")}
            >
              English
            </button>
            <button
              type="button"
              className={`pill-btn ${lang === "hi" ? "active" : ""}`}
              onClick={() => setLang("hi")}
            >
              हिंदी
            </button>
          </div>
        </header>

        <main className="app-main">
          <Routes>
            <Route path="/" element={<Home lang={lang} />} />
            <Route path="/p/:id" element={<Processing lang={lang} />} />
            <Route path="/r/:id" element={<Recipe lang={lang} setLang={setLang} />} />
            <Route path="/cook/:id" element={<CookAlong lang={lang} setLang={setLang} />} />
          </Routes>
        </main>

        <footer className="app-footer">
          {lang === "hi"
            ? "‘अंदाज़’ (Estimated) लिखी मात्राएँ दादी से पुष्टि होने तक केवल अनुमान हैं।"
            : "Quantities marked Estimated are guesses until you confirm with dadi."}
        </footer>
      </div>
    </HashRouter>
  );
}
