import type { CSSProperties } from "react";

// Fixed positions, so the snow looks scattered but doesn't jump when React redraws.
// [left %, size px, seconds to fall, seconds already fallen]
const FLAKES = [
  [4, 5, 13, 2], [12, 3, 17, 9], [21, 6, 12, 6], [30, 4, 16, 13], [39, 3, 19, 4],
  [47, 5, 14, 10], [56, 4, 18, 1], [64, 6, 13, 8], [73, 3, 16, 5], [81, 5, 15, 12],
  [89, 4, 17, 3], [96, 5, 12, 7],
] as const;

export function Masthead() {
  return (
    <header className="masthead">
      <div aria-hidden="true">
        {FLAKES.map(([left, size, fall, start]) => (
          <i
            key={left}
            className="flake"
            style={{
              left: `${left}%`,
              width: size,
              height: size,
              animationDuration: `${fall}s`,
              animationDelay: `-${start}s`,
              "--rest": `${(start / fall) * 100}%`,
            } as CSSProperties}
          />
        ))}
      </div>
      <a href="#/" className="brand">Santa Sorted</a>
      <p>Fair draws and private wishlists for your hostel.</p>
      <svg className="drift" viewBox="0 0 400 36" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 22C50 4 96 6 146 20s98 14 146-2 80-10 108 2v16H0z" />
      </svg>
    </header>
  );
}
