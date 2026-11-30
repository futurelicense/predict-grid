import { Link } from "@tanstack/react-router";
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      to="/"
      className={`pg-brand ${light ? "pg-brand-light" : ""}`}
      aria-label="PREDICT-GRID home"
    >
      <span className="pg-brand-mark" aria-hidden="true">
        ⌁
      </span>
      <span>
        PREDICT<span className="pg-brand-dot">·</span>GRID
        <small>DELIVERY INTELLIGENCE</small>
      </span>
    </Link>
  );
}
export function GridDiagram() {
  return (
    <svg
      className="pg-grid-diagram"
      viewBox="0 0 600 280"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="grid-pattern"
          width="30"
          height="30"
          patternUnits="userSpaceOnUse"
        >
          <path d="M30 0H0V30" stroke="currentColor" strokeOpacity=".09" />
        </pattern>
      </defs>
      <path fill="url(#grid-pattern)" d="M0 0h600v280H0z" />
      <g stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M78 229 118 44l40 185M90 172h56M98 133h40M105 94h26M78 229l68-57-48-39 33-39-13-50M158 229l-68-57 48-39-33-39M75 94h86M65 133h105M450 229l32-143 32 143M460 184h44M468 145h28M450 229l54-45-36-39 14-59M514 229l-54-45 36-39M452 145h60" />
        <path
          d="M66 133q190 100 386 12M161 94q160 85 291 51"
          strokeOpacity=".6"
        />
        <path d="M215 229v-55h148v55M229 174v-27h24v27M324 174v-27h24v27M239 147v-22m95 22v-22M225 229v-22h128v22M258 207v-33m31 33v-33m31 33v-33M185 229h210M48 230h504" />
      </g>
      <g fill="currentColor">
        <circle cx="66" cy="133" r="4" />
        <circle cx="452" cy="145" r="4" />
        <circle cx="239" cy="125" r="4" />
        <circle cx="334" cy="125" r="4" />
      </g>
    </svg>
  );
}
