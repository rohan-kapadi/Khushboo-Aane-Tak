import { HashRouter, Link, Route, Routes } from "react-router-dom";
import CookAlong from "./pages/CookAlong";
import Home from "./pages/Home";
import Processing from "./pages/Processing";
import Recipe from "./pages/Recipe";

export default function App() {
  return (
    <HashRouter>
      <div className="app-shell">
        <header className="app-header">
          <Link to="/" className="brand-link">
            Andaaz Se
          </Link>
        </header>

        <main className="app-main">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/p/:id" element={<Processing />} />
            <Route path="/r/:id" element={<Recipe />} />
            <Route path="/cook/:id" element={<CookAlong />} />
          </Routes>
        </main>

        <footer className="app-footer">
          Quantities marked Estimated are guesses until you confirm with dadi.
        </footer>
      </div>
    </HashRouter>
  );
}
