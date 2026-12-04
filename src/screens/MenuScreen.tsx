import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Flame,
  Heart,
  Leaf,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
} from 'lucide-react';
import { DineSyncUiState } from '../state/useDineSyncStore';
import { MenuCategory, MenuItem } from '../types/dinesync';

interface MenuScreenProps {
  uiState: DineSyncUiState;
  onUpdateFilters: (
    search?: string,
    category?: MenuCategory,
    vegOnly?: boolean,
    favoritesOnly?: boolean
  ) => void;
  onToggleFavoriteDish: (dishId: string) => void;
  onSetCartOwnerTag: (owner: string) => void;
  onAddToCart: (item: MenuItem, customNote: string) => void;
  onAnalyzeDishWithAi: (dish: MenuItem, question?: string) => void;
  onResetIngredientAi: () => void;
}

export const MenuScreen: React.FC<MenuScreenProps> = ({
  uiState,
  onUpdateFilters,
  onToggleFavoriteDish,
  onSetCartOwnerTag,
  onAddToCart,
  onAnalyzeDishWithAi,
  onResetIngredientAi,
}) => {
  const [selectedDish, setSelectedDish] = useState<MenuItem | null>(null);
  const [customNote, setCustomNote] = useState('');
  const [aiQuestion, setAiQuestion] = useState('');

  const ownerChoices = useMemo(() => {
    const names = new Set<string>(['You']);
    for (const member of uiState.sessionMembers) {
      if (member.guestId !== uiState.guestId && member.nickname) {
        names.add(member.nickname);
      }
    }
    return Array.from(names);
  }, [uiState.sessionMembers, uiState.guestId]);

  const filteredItems = useMemo(() => {
    const q = uiState.menuSearch.trim().toLowerCase();
    return uiState.menuItems.filter((item) => {
      if (
        uiState.selectedMenuCategory !== MenuCategory.ALL &&
        item.category !== uiState.selectedMenuCategory
      ) {
        return false;
      }
      if (uiState.vegOnlyFilter && !item.isVeg) return false;
      if (uiState.favoritesOnlyFilter && !uiState.favoriteDishIds.has(item.id)) return false;
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.ingredients.some((ing) => ing.toLowerCase().includes(q)) ||
          item.allergens.some((al) => al.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [
    uiState.menuItems,
    uiState.menuSearch,
    uiState.selectedMenuCategory,
    uiState.vegOnlyFilter,
    uiState.favoritesOnlyFilter,
    uiState.favoriteDishIds,
  ]);

  return (
    <div className="space-y-4">
      {/* Collaborative Table Cart Owner Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-surface-border bg-surface-banner p-3.5 text-ink-banner">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold text-fresh-green">
              Shared Table {uiState.tableCode} Cart
            </p>
            <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-ink-banner-muted">
              <Clock className="h-3 w-3 text-gold-amber" />
              Indicative kitchen wait: ~{uiState.indicativeWaitMinutes}m
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-ink-banner-muted">
            Adding items as:{' '}
            {uiState.cartOwnerTag === 'You' ? `${uiState.nickname} (You)` : uiState.cartOwnerTag}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ownerChoices.map((diner) => {
            const active = uiState.cartOwnerTag === diner;
            return (
              <button
                key={diner}
                type="button"
                onClick={() => onSetCartOwnerTag(diner)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-coral-orange text-white'
                    : 'bg-white/15 text-ink-banner hover:bg-white/25'
                }`}
              >
                {diner}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          type="text"
          value={uiState.menuSearch}
          onChange={(e) => onUpdateFilters(e.target.value, undefined, undefined, undefined)}
          placeholder="Search dishes, paneer, truffle, allergies..."
          className="w-full rounded-2xl border border-surface-border bg-surface-input py-2.5 pl-10 pr-4 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
        />
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() =>
            onUpdateFilters(undefined, undefined, !uiState.vegOnlyFilter, undefined)
          }
          className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            uiState.vegOnlyFilter
              ? 'bg-fresh-green text-deep-charcoal'
              : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
          }`}
        >
          <Leaf className="h-3.5 w-3.5" />
          <span>Veg Only</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters(undefined, undefined, undefined, !uiState.favoritesOnlyFilter)
          }
          className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            uiState.favoritesOnlyFilter
              ? 'bg-coral-orange text-white'
              : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${uiState.favoritesOnlyFilter ? 'fill-white' : ''}`} />
          <span>Saved ({uiState.favoriteDishIds.size})</span>
        </button>
      </div>

      {/* Visual Restaurant Category Strip */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {Object.values(MenuCategory).map((cat) => {
          const selected = cat === uiState.selectedMenuCategory;
          const catCount =
            cat === MenuCategory.ALL
              ? uiState.menuItems.length
              : uiState.menuItems.filter((m) => m.category === cat).length;
          const catThumb: Record<MenuCategory, string> = {
            [MenuCategory.ALL]: '/assets/menu/m6_butter_chicken.jpg',
            [MenuCategory.SMALL_PLATES]: '/assets/menu/m2_thecha_paneer.jpg',
            [MenuCategory.TANDOOR_MAINS]: '/assets/menu/m6_butter_chicken.jpg',
            [MenuCategory.ARTISAN_BOWLS]: '/assets/menu/m14_khow_suey.jpg',
            [MenuCategory.BREADS_SIDES]: '/assets/menu/m16_garlic_naan.jpg',
            [MenuCategory.DESSERTS]: '/assets/menu/m21_gulab_cheesecake.jpg',
            [MenuCategory.BEVERAGES]: '/assets/menu/m23_kokum_sparkler.jpg',
          };
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onUpdateFilters(undefined, cat, undefined, undefined)}
              className={`flex shrink-0 items-center gap-2.5 rounded-2xl border p-1.5 pr-3 text-left transition ${
                selected
                  ? 'border-coral-orange bg-coral-orange text-white shadow-sm'
                  : 'border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
              }`}
            >
              <img
                src={catThumb[cat]}
                alt={cat}
                loading="lazy"
                className="h-9 w-9 shrink-0 rounded-xl object-cover"
              />
              <div>
                <p className="whitespace-nowrap text-xs font-bold leading-tight">{cat}</p>
                <p
                  className={`text-[10px] font-medium ${
                    selected ? 'text-white/85' : 'text-ink-muted'
                  }`}
                >
                  {catCount} {catCount === 1 ? 'dish' : 'dishes'}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-surface-border bg-surface-card p-6 text-center text-xs text-ink-muted">
          No dishes match your active filters. Try clearing &quot;Saved&quot; or your search term.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {filteredItems.map((dish) => {
            const isFav = uiState.favoriteDishIds.has(dish.id);
            const stockQty = dish.stockQty ?? 25;
            const lowThreshold = dish.lowStockThreshold ?? 5;
            const outOfStock = !dish.isAvailable || stockQty <= 0;
            const lowStock = !outOfStock && stockQty <= lowThreshold;

            return (
              <div
                key={dish.id}
                onClick={() => {
                  setSelectedDish(dish);
                  setCustomNote('');
                  setAiQuestion('');
                  onResetIngredientAi();
                }}
                className="flex cursor-pointer flex-col justify-between gap-2.5 rounded-[18px] border border-surface-border bg-surface-card p-3.5 shadow-xs transition hover:border-coral-orange/45 hover:shadow-md"
              >
                <div className="space-y-2">
                  <div className="relative overflow-hidden rounded-xl bg-surface-muted">
                    <img
                      src={dish.imageSrc || '/assets/img_urban_fork_dish_1796134742516.jpg'}
                      alt={dish.name}
                      loading="lazy"
                      className={`aspect-[4/3] w-full object-cover transition ${
                        outOfStock ? 'opacity-50 grayscale' : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavoriteDish(dish.id);
                      }}
                      aria-label={isFav ? `Remove ${dish.name} from saved` : `Save ${dish.name}`}
                      className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-deep-charcoal/75 text-white backdrop-blur-xs transition hover:bg-deep-charcoal"
                    >
                      <Heart
                        className={`h-4 w-4 ${
                          isFav ? 'fill-coral-orange text-coral-orange' : 'text-white'
                        }`}
                      />
                    </button>
                    {lowStock && (
                      <span className="absolute bottom-2 left-2 rounded-md bg-deep-charcoal/85 px-2 py-0.5 text-[10px] font-bold text-gold-amber">
                        Only {stockQty} left
                      </span>
                    )}
                    {outOfStock && (
                      <span className="absolute bottom-2 left-2 rounded-md bg-deep-charcoal/90 px-2 py-0.5 text-[10px] font-bold text-coral-orange">
                        Sold Out Today
                      </span>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            dish.isVeg ? 'bg-fresh-green' : 'bg-coral-orange'
                          }`}
                          title={dish.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                        />
                        {dish.isChefSpecial && (
                          <span className="rounded-md bg-amber-tint px-1.5 py-0.5 text-[10px] font-bold text-amber-accent">
                            Chef&apos;s Pick
                          </span>
                        )}
                        <span className="text-[11px] text-ink-muted">
                          ~{dish.prepMinutes}m · {dish.portionSize}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-ink-primary">
                        {dish.name}
                      </h3>
                    </div>
                    <span className="shrink-0 font-display text-lg font-bold text-coral-accent">
                      ₹{dish.priceInr}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-ink-secondary">{dish.description}</p>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="flex items-center gap-0.5 font-semibold text-ink-primary">
                      <Star className="h-3.5 w-3.5 fill-gold-amber text-gold-amber" />
                      {dish.rating}
                    </span>
                    {dish.spiceLevel > 0 && (
                      <span className="flex items-center gap-0.5 font-semibold text-coral-accent">
                        <Flame className="h-3.5 w-3.5" />
                        Spice {dish.spiceLevel}/3
                      </span>
                    )}
                    {dish.allergens.length > 0 && (
                      <span className="font-semibold text-coral-accent">
                        Allergens: {dish.allergens.join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDish(dish);
                      setCustomNote('');
                      setAiQuestion('');
                      onResetIngredientAi();
                      onAnalyzeDishWithAi(dish);
                    }}
                    className="flex min-h-[36px] items-center gap-1 rounded-xl border border-surface-border bg-surface-muted/70 px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-muted"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-coral-orange" />
                    <span>What&apos;s Inside?</span>
                  </button>

                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToCart(dish, '');
                    }}
                    className="flex min-h-[36px] items-center gap-1 rounded-xl bg-coral-orange px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-coral-orange/90 disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{outOfStock ? 'Sold Out' : 'Add'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedDish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs sm:p-4">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-surface-border bg-surface-card p-5 text-ink-primary shadow-2xl sm:p-6">
            {selectedDish.imageSrc && (
              <img
                src={selectedDish.imageSrc}
                alt={selectedDish.name}
                className="mb-3 aspect-[16/9] w-full rounded-2xl object-cover"
              />
            )}

            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-ink-primary">
                  {selectedDish.name}
                </h2>
                <p className="mt-1 text-xs font-bold text-coral-accent">
                  ₹{selectedDish.priceInr} · {selectedDish.portionSize} · ~{selectedDish.prepMinutes}{' '}
                  mins · {selectedDish.stockQty ?? 25} in stock
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavoriteDish(selectedDish.id)}
                aria-label="Toggle favorite dish"
                className="rounded-full border border-surface-border bg-surface-muted p-2 text-ink-primary hover:bg-surface-elevated"
              >
                <Heart
                  className={`h-4 w-4 ${
                    uiState.favoriteDishIds.has(selectedDish.id)
                      ? 'fill-coral-orange text-coral-orange'
                      : 'text-ink-muted'
                  }`}
                />
              </button>
            </div>

            <p className="mt-2.5 text-sm text-ink-secondary">{selectedDish.description}</p>
            <p className="mt-2 text-xs font-semibold text-ink-primary">
              Listed Ingredients: {selectedDish.ingredients.join(', ')}
            </p>

            {selectedDish.allergens.length > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-coral-tint p-2.5 text-xs font-semibold text-coral-accent">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Listed Allergens: {selectedDish.allergens.join(', ')}</span>
              </div>
            )}

            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Customization (e.g. No peanuts, extra spicy)
              </label>
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Optional kitchen note..."
                className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
              />
            </div>

            <div className="mt-4 space-y-2.5 rounded-2xl border border-soft-lavender/40 bg-lavender-tint p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink-primary">
                <Sparkles className="h-4 w-4 text-coral-orange" />
                <span>What&apos;s Inside My Food? (Grounded AI)</span>
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="Optional question (e.g. Is dairy optional?)"
                  className="min-w-0 flex-1 rounded-xl border border-surface-border bg-surface-input px-2.5 py-1.5 text-xs text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
                />
                <button
                  type="button"
                  onClick={() => onAnalyzeDishWithAi(selectedDish, aiQuestion)}
                  className="shrink-0 rounded-xl bg-surface-banner-elevated px-3 py-1.5 text-xs font-bold text-ink-banner hover:bg-coral-orange hover:text-white"
                >
                  Ask
                </button>
              </div>

              <div>
                {uiState.ingredientAiState.status === 'idle' && (
                  <button
                    type="button"
                    onClick={() => onAnalyzeDishWithAi(selectedDish, aiQuestion)}
                    className="w-full rounded-xl bg-surface-banner-elevated py-2 text-xs font-bold text-ink-banner hover:bg-coral-orange hover:text-white"
                  >
                    Analyze Verified Menu Data
                  </button>
                )}

                {(uiState.ingredientAiState.status === 'loading' ||
                  uiState.ingredientAiState.status === 'streaming') && (
                  <div className="flex items-center gap-2 text-xs text-ink-secondary">
                    <Loader2 className="h-4 w-4 animate-spin text-coral-orange" />
                    <span>Checking verified dish record with Gemini...</span>
                  </div>
                )}

                {uiState.ingredientAiState.status === 'success' && (
                  <div className="space-y-2.5 text-xs">
                    <div className="space-y-1 rounded-xl border border-surface-border bg-surface-card p-2.5">
                      <p className="font-bold text-ink-primary">Restaurant-Verified Record</p>
                      <p className="text-ink-secondary">
                        <span className="font-semibold text-ink-primary">Ingredients:</span>{' '}
                        {uiState.ingredientAiState.data.verifiedData.ingredients.join(', ')}
                      </p>
                      <p className="font-semibold text-coral-accent">
                        <span className="font-semibold text-ink-primary">Allergens:</span>{' '}
                        {uiState.ingredientAiState.data.verifiedData.allergenStatusLabel}
                      </p>
                      <p className="text-ink-secondary">
                        <span className="font-semibold text-ink-primary">
                          Calories / Nutrition:
                        </span>{' '}
                        {uiState.ingredientAiState.data.verifiedData.nutritionStatus}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="font-bold text-ink-primary">AI Culinary Guidance</p>
                      <p className="text-ink-secondary">
                        {uiState.ingredientAiState.data.aiGuidance.explanation}
                      </p>
                      {uiState.ingredientAiState.data.aiGuidance.dietarySwaps.length > 0 && (
                        <p className="text-ink-secondary">
                          <span className="font-semibold text-ink-primary">Ask Kitchen About:</span>{' '}
                          {uiState.ingredientAiState.data.aiGuidance.dietarySwaps.join(' · ')}
                        </p>
                      )}
                      <p className="font-semibold text-green-accent">
                        Pairing: {uiState.ingredientAiState.data.aiGuidance.pairingSuggestion}
                      </p>
                    </div>

                    <div className="flex items-start gap-1.5 rounded-xl bg-amber-tint p-2 text-[11px] font-medium text-amber-accent">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{uiState.ingredientAiState.data.verifiedData.safetyDisclaimer}</span>
                    </div>
                  </div>
                )}

                {uiState.ingredientAiState.status === 'error' && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-coral-accent">
                      {uiState.ingredientAiState.message}
                    </p>
                    <button
                      type="button"
                      onClick={() => onAnalyzeDishWithAi(selectedDish, aiQuestion)}
                      className="text-xs font-bold text-coral-accent underline"
                    >
                      Retry Analysis
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedDish(null)}
                className="min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-surface-muted"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!selectedDish.isAvailable || (selectedDish.stockQty ?? 25) <= 0}
                onClick={() => {
                  onAddToCart(selectedDish, customNote);
                  setSelectedDish(null);
                }}
                className="min-h-[40px] rounded-xl bg-coral-orange px-4 py-2 text-sm font-bold text-white hover:bg-coral-orange/90 disabled:opacity-45"
              >
                Add to Cart · ₹{selectedDish.priceInr}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
