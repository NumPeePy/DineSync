import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MenuItem } from '../../types/dinesync';

type FinishHandler = (
  score: number,
  didWin: boolean,
  outcomeLabel: string,
  detailNote: string
) => void;

export const GuessThePriceGame: React.FC<{
  menuItems: MenuItem[];
  onGameFinished: FinishHandler;
}> = ({ menuItems, onGameFinished }) => {
  const dishes = useMemo(() => menuItems.slice(0, 5), [menuItems]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [sliderValue, setSliderValue] = useState(300);
  const [totalScore, setTotalScore] = useState(0);
  const [revealText, setRevealText] = useState<string | null>(null);

  const currentDish = dishes[roundIdx];
  const guessedInr = Math.round(sliderValue / 10) * 10;

  const handleSubmit = () => {
    if (revealText === null) {
      const diff = Math.abs(guessedInr - currentDish.priceInr);
      const roundPts =
        diff === 0 ? 120 : diff <= 30 ? 95 : diff <= 70 ? 70 : diff <= 130 ? 40 : 15;
      setTotalScore((s) => s + roundPts);
      setRevealText(
        `Menu Price: ₹${currentDish.priceInr} (Off by ₹${diff}) · +${roundPts} pts!`
      );
    } else if (roundIdx + 1 >= dishes.length) {
      onGameFinished(
        totalScore,
        totalScore >= 280,
        `${totalScore} pts Accuracy!`,
        `Estimated ${dishes.length} Urban Fork dishes in INR.`
      );
    } else {
      setRoundIdx((r) => r + 1);
      setSliderValue(300);
      setRevealText(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-sm font-bold text-ink-primary">
        <span>
          Dish {roundIdx + 1} / {dishes.length}
        </span>
        <span className="text-coral-accent">Score: {totalScore}</span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-surface-border bg-surface-banner text-ink-banner">
        <img
          src={currentDish.imageSrc ?? '/assets/img_urban_fork_dish_1796134742516.jpg'}
          alt={currentDish.name}
          loading="lazy"
          className="aspect-[16/9] max-h-44 w-full object-cover"
        />
        <div className="p-4">
          <p className="text-xs font-semibold text-fresh-green">
            {currentDish.category} · {currentDish.portionSize}
          </p>
          <h4 className="mt-0.5 font-display text-lg font-bold">{currentDish.name}</h4>
          <p className="mt-1 text-xs text-ink-banner-muted">{currentDish.description}</p>
        </div>
      </div>

      <div className="flex flex-col items-center rounded-2xl border border-surface-border bg-surface-elevated p-4">
        <span className="text-xs font-semibold text-ink-muted">Your Price Estimate</span>
        <span className="mt-1 font-display text-3xl font-bold text-coral-accent">
          ₹{guessedInr}
        </span>
        <input
          type="range"
          min={100}
          max={750}
          step={10}
          value={sliderValue}
          disabled={revealText !== null}
          onChange={(e) => setSliderValue(Number(e.target.value))}
          className="mt-3 w-full accent-coral-orange"
        />
        <div className="mt-1 flex w-full justify-between text-[11px] text-ink-muted">
          <span>₹100</span>
          <span>₹750</span>
        </div>
      </div>

      {revealText && (
        <div className="rounded-xl bg-green-tint p-3 text-sm font-semibold text-green-accent">
          {revealText}
        </div>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        className="w-full rounded-xl bg-coral-orange py-3 text-sm font-bold text-white shadow-sm hover:bg-coral-orange/90"
      >
        {revealText === null
          ? `Lock In ₹${guessedInr}`
          : roundIdx + 1 >= dishes.length
          ? 'Finish & Claim DinePoints'
          : 'Next Dish'}
      </button>
    </div>
  );
};

export const MysteryPlateGame: React.FC<{
  menuItems: MenuItem[];
  onGameFinished: FinishHandler;
}> = ({ menuItems, onGameFinished }) => {
  const candidates = useMemo(() => menuItems.slice(0, 4), [menuItems]);
  const [round, setRound] = useState(0);
  const [clueStage, setClueStage] = useState(1);
  const [totalScore, setTotalScore] = useState(0);
  const [solvedRounds, setSolvedRounds] = useState(0);

  const target = candidates[round % candidates.length];
  const options = useMemo(
    () => [...candidates].sort(() => Math.random() - 0.5),
    [round, candidates]
  );

  const handleGuess = (dish: MenuItem) => {
    const isRight = dish.id === target.id;
    const pts = isRight ? (clueStage === 1 ? 150 : clueStage === 2 ? 100 : 60) : 0;
    const nextScore = totalScore + pts;
    const nextSolved = solvedRounds + (isRight ? 1 : 0);
    setTotalScore(nextScore);
    setSolvedRounds(nextSolved);

    if (round + 1 >= 3) {
      onGameFinished(
        nextScore,
        nextSolved >= 2,
        `${nextSolved} / 3 Dishes Identified!`,
        `Menu Detective score: ${nextScore} pts`
      );
    } else {
      setRound((r) => r + 1);
      setClueStage(1);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-sm font-bold text-ink-primary">
        <span>Mystery Plate {round + 1}/3</span>
        <span className="text-coral-accent">Score: {totalScore}</span>
      </div>

      <div className="space-y-2 rounded-2xl border border-surface-border bg-surface-banner p-4 text-sm text-ink-banner">
        <p className="text-xs font-bold text-gold-amber">
          Potential Reward: {clueStage === 1 ? '150 pts' : clueStage === 2 ? '100 pts' : '60 pts'}
        </p>
        <p>Clue 1 (Ingredients): {target.ingredients.slice(0, 3).join(', ')}</p>
        {clueStage >= 2 && (
          <p className="text-fresh-green">
            Clue 2 (Station &amp; Diet): {target.station} · {target.isVeg ? 'Vegetarian' : 'Non-Veg'} · Spice {target.spiceLevel}/3
          </p>
        )}
        {clueStage >= 3 && (
          <p className="text-soft-lavender">
            Clue 3 (Menu Price &amp; Portion): ₹{target.priceInr} · {target.portionSize}
          </p>
        )}
      </div>

      {clueStage < 3 && (
        <button
          type="button"
          onClick={() => setClueStage((c) => c + 1)}
          className="w-full rounded-xl border border-surface-border py-2 text-xs font-semibold text-ink-primary hover:bg-surface-muted"
        >
          Reveal Next Clue (Lower Points)
        </button>
      )}

      <p className="text-xs font-semibold text-ink-primary">Identify the Urban Fork dish:</p>

      <div className="flex flex-col gap-2">
        {options.map((dish) => (
          <button
            key={dish.id}
            type="button"
            onClick={() => handleGuess(dish)}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-elevated p-3 text-left text-sm transition hover:bg-surface-muted"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {dish.imageSrc && (
                <img
                  src={dish.imageSrc}
                  alt={dish.name}
                  loading="lazy"
                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                />
              )}
              <span className="truncate font-semibold text-ink-primary">{dish.name}</span>
            </div>
            <span className="shrink-0 text-xs font-semibold text-coral-accent">
              {dish.category}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

interface Stroke {
  points: { x: number; y: number }[];
  color: string;
  width: number;
}

export const SketchAndGuessGame: React.FC<{ onGameFinished: FinishHandler }> = ({
  onGameFinished,
}) => {
  const prompts = useMemo(() => ['Butter Naan', 'Samosa', 'Chai Cup', 'Pizza Slice', 'Ice Cream'], []);
  const prompt = useMemo(
    () => prompts[Math.floor(Math.random() * prompts.length)],
    [prompts]
  );
  const palette = ['#222522', '#FF795E', '#8BBF83', '#F4B840', '#D9C9F5', '#FFFFFF'];

  const [selectedColor, setSelectedColor] = useState('#222522');
  const [brushWidth, setBrushWidth] = useState(8);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const currentPointsRef = useRef<{ x: number; y: number }[]>([]);
  const drawingRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const botGuessText =
    strokes.length === 0
      ? 'Rohan (Demo Diner): Ready to guess your sketch!'
      : strokes.length < 3
      ? 'Ananya (Demo Diner): Hmm... looks interesting!'
      : strokes.length < 6
      ? 'Rohan (Demo Diner): Is it food from The Urban Fork?'
      : `Ananya (Demo Diner): Oh! Is that '${prompt}'?! 🎉`;

  const redraw = (allStrokes: Stroke[], livePoints: { x: number; y: number }[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const toDraw =
      livePoints.length > 0
        ? [...allStrokes, { points: livePoints, color: selectedColor, width: brushWidth }]
        : allStrokes;

    for (const s of toDraw) {
      if (s.points.length === 0) continue;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.arc(s.points[0].x, s.points[0].y, s.width / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      }
    }
  };

  useEffect(() => {
    redraw(strokes, []);
  }, [strokes]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between rounded-2xl border border-surface-border bg-surface-banner p-3.5 text-ink-banner">
        <div>
          <p className="text-[11px] font-semibold text-soft-lavender">Secret Prompt</p>
          <p className="font-display text-lg font-bold">{prompt}</p>
        </div>
        <span className="text-xs font-bold text-fresh-green">Strokes: {strokes.length}</span>
      </div>

      <div className="rounded-xl bg-lavender-tint px-3 py-2 text-xs font-medium text-lavender-accent">
        {botGuessText}
      </div>

      <canvas
        ref={canvasRef}
        width={640}
        height={360}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drawingRef.current = true;
          const pt = getPoint(e);
          currentPointsRef.current = [pt];
          redraw(strokes, currentPointsRef.current);
        }}
        onPointerMove={(e) => {
          if (!drawingRef.current) return;
          const pt = getPoint(e);
          currentPointsRef.current = [...currentPointsRef.current, pt];
          redraw(strokes, currentPointsRef.current);
        }}
        onPointerUp={() => {
          if (!drawingRef.current) return;
          drawingRef.current = false;
          if (currentPointsRef.current.length > 0) {
            const newStroke: Stroke = {
              points: currentPointsRef.current,
              color: selectedColor,
              width: brushWidth,
            };
            currentPointsRef.current = [];
            setStrokes((prev) => [...prev, newStroke]);
          }
        }}
        className="h-60 w-full touch-none rounded-2xl border-2 border-surface-border bg-white shadow-inner"
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {palette.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedColor(c)}
              aria-label={`Select color ${c}`}
              className={`h-7 w-7 rounded-full border-2 transition ${
                c === selectedColor ? 'scale-110 border-coral-orange' : 'border-surface-border'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { w: 6, lbl: 'S' },
            { w: 12, lbl: 'M' },
            { w: 20, lbl: 'L' },
          ].map((b) => (
            <button
              key={b.lbl}
              type="button"
              onClick={() => setBrushWidth(b.w)}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                brushWidth === b.w
                  ? 'bg-coral-orange text-white'
                  : 'bg-surface-muted text-ink-primary'
              }`}
            >
              {b.lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={() => setStrokes([])}
          className="flex-1 rounded-xl border border-surface-border py-2.5 text-sm font-semibold text-ink-primary hover:bg-surface-muted"
        >
          Clear Canvas
        </button>
        <button
          type="button"
          onClick={() => {
            const score = Math.max(80, Math.min(320, strokes.length * 35));
            onGameFinished(
              score,
              strokes.length >= 3,
              strokes.length >= 6 ? `Guessed '${prompt}'!` : 'Sketch Submitted',
              `Table guessed your ${prompt} sketch (${strokes.length} strokes).`
            );
          }}
          className="flex-[1.4] rounded-xl bg-coral-orange py-2.5 text-sm font-bold text-white hover:bg-coral-orange/90"
        >
          Submit Sketch
        </button>
      </div>
    </div>
  );
};
