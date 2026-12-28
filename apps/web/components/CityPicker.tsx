"use client";

import { useEffect, useId, useRef, useState } from "react";

export type City = { name: string; country: string; lat: number; lon: number };

type Row = [name: string, country: string, lat: number, lon: number];

// The gazetteer (~350 KB gzipped) is fetched once, on first interaction, and
// shared across every CityPicker via this module-level promise. It never sits
// in the main bundle, and the request is the only one this feature makes.
let cache: Promise<Row[]> | null = null;
export function loadCities(): Promise<Row[]> {
  if (!cache) {
    cache = fetch("/gazetteer.json")
      .then((r) => (r.ok ? r.json() : { cities: [] }))
      .then((d: { cities?: Row[] }) => d.cities ?? [])
      .catch(() => []);
  }
  return cache;
}

/** The country's English name, from its two-letter code. */
let regions: Intl.DisplayNames | null = null;
function countryName(code: string): string {
  try {
    regions ??= new Intl.DisplayNames("en", { type: "region" });
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

const latText = (v: number) => `${Math.abs(v).toFixed(1)}° ${v < 0 ? "S" : "N"}`;
const lonText = (v: number) => `${Math.abs(v).toFixed(1)}° ${v < 0 ? "W" : "E"}`;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Prefix matches first (ranked by population via array order), then substring. */
function search(rows: Row[], query: string, limit = 8): Row[] {
  const q = norm(query.trim());
  if (!q) return [];
  const starts: Row[] = [];
  const contains: Row[] = [];
  for (const row of rows) {
    const n = norm(row[0]);
    if (n.startsWith(q)) starts.push(row);
    else if (n.includes(q)) contains.push(row);
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

export default function CityPicker({
  onSelect,
  placeholder = "Search for a city",
  width,
  value,
  label = "City",
  id,
}: {
  onSelect: (city: City) => void;
  placeholder?: string;
  width?: string | number;
  /** Name of the current place, shown until the reader types. */
  value?: string;
  label?: string;
  id?: string;
}) {
  const listId = useId();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [query, setQuery] = useState(value ?? "");
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);

  // A place chosen elsewhere (an example, a link, the map) replaces the text.
  useEffect(() => {
    if (value === undefined) return;
    setQuery(value);
    setTyped(false);
  }, [value]);

  // Close when focus leaves the whole widget (input + list).
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  const results = rows ? search(rows, query) : [];

  /** Two places in one country can share a name; their coordinates tell them apart. */
  const twin = (row: Row) => results.some((r) => r !== row && r[0] === row[0] && r[1] === row[1]);

  function choose(row: Row) {
    onSelect({ name: row[0], country: row[1], lat: row[2], lon: row[3] });
    setQuery(`${row[0]}, ${row[1]}`);
    setTyped(false);
    setOpen(false);
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && open && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={boxRef} className="city-picker" style={width != null ? { width } : undefined}>
      <input
        id={id}
        className="control"
        type="text"
        value={query}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        aria-autocomplete="list"
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        onFocus={(e) => {
          if (!rows) loadCities().then(setRows);
          if (!typed) e.target.select();
          else if (query.trim()) setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
          // Nothing was chosen, so the field goes back to the current place.
          if (value !== undefined && typed) {
            setQuery(value);
            setTyped(false);
          }
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setTyped(true);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={onKey}
      />
      {open && typed && query.trim() && (
        <div className="city-results">
          {results.length > 0 && (
            <ul id={listId} role="listbox" aria-label="City matches" className="city-listbox">
              {results.map((row, i) => (
                <li
                  key={`${row[0]}-${row[2]}-${row[3]}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="city-option"
                  data-active={i === active || undefined}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(row);
                  }}
                >
                  <span>{row[0]}</span>{" "}
                  <span className="mute">
                    {countryName(row[1])}
                    {twin(row) ? `, ${latText(row[2])}, ${lonText(row[3])}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {/* Escape hatch for towns below the gazetteer's population cutoff:
              look the place up on OpenStreetMap and paste the coordinates into
              the lat/lon fields. A user-initiated link-out — we send nothing. */}
          <a
            className="city-osm"
            href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(query.trim())}`}
            target="_blank"
            rel="noreferrer"
            onMouseDown={(e) => e.preventDefault()}
          >
            Look up “{query.trim()}” on OpenStreetMap, then enter its latitude and longitude
          </a>
        </div>
      )}
    </div>
  );
}
