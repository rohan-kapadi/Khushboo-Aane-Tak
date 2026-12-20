const STORAGE_KEY = "andaaz_my_recipes_v1";

export function loadSavedRecipes() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveRecipeEntry(entry) {
  if (!entry?.recipeId || entry.recipeId === "sample-halwa") return;
  try {
    const list = loadSavedRecipes().filter((r) => r.recipeId !== entry.recipeId);
    const next = [
      {
        recipeId: entry.recipeId,
        title: entry.title || "Dadi's Recipe",
        dadiName: entry.dadiName || "Dadi",
        createdAt: entry.createdAt || new Date().toISOString(),
      },
      ...list,
    ].slice(0, 20);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function removeSavedRecipe(recipeId) {
  try {
    const next = loadSavedRecipes().filter((r) => r.recipeId !== recipeId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
