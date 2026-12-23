"use client";

import { useEffect, useState } from "react";

const MAX_POKEMON = 1025;

const artworkUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

export function PokemonCounter() {
  const [count, setCount] = useState(1);
  const [info, setInfo] = useState<{ id: number; name: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`https://pokeapi.co/api/v2/pokemon-species/${count}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { name: string } | null) => {
        if (data) setInfo({ id: count, name: data.name });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [count]);

  const increment = () => setCount((c) => (c >= MAX_POKEMON ? 1 : c + 1));
  const name = info?.id === count ? info.name : "…";

  return (
    <section className="mx-auto flex min-h-[calc(100vh-80px)] max-w-xl flex-col items-center justify-center gap-8 px-4 py-12 text-center">
      <h1
        className="text-sm leading-relaxed text-[var(--ink-dim)] sm:text-base"
        style={{ fontFamily: "var(--pixel)" }}
      >
        Contador Pokémon
      </h1>

      <div className="pk-lens">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={count}
          src={artworkUrl(count)}
          alt={name === "…" ? `Pokémon #${count}` : name}
          width={240}
          height={240}
          className="pk-art"
        />
      </div>

      <div className="flex flex-col items-center gap-3">
        <output
          aria-live="polite"
          className="text-5xl text-[var(--yellow)] sm:text-6xl"
          style={{ fontFamily: "var(--pixel)" }}
        >
          {count}
        </output>
        <p className="text-lg capitalize text-[var(--ink)]">{name}</p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4">
        <button type="button" onClick={increment} className="pk-btn">
          Sumar uno
        </button>
        <button
          type="button"
          onClick={() => setCount(1)}
          className="text-[var(--ink-dim)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--cyan)]"
        >
          Reiniciar
        </button>
      </div>
    </section>
  );
}
