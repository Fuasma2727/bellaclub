"use client";

import { useState } from "react";
import { filterPhoneDirectory, type PhoneContact } from "@/lib/publicPhoneDirectory";

export default function PublicPhoneDirectory({ contacts }: { contacts: PhoneContact[] }) {
  const [query, setQuery] = useState("");
  const matches = filterPhoneDirectory(contacts, query);

  return (
    <section
      id="telefonos"
      aria-labelledby="phone-directory-title"
      className="mt-7 scroll-mt-48 rounded-lg border border-white/10 bg-[#101012] p-4 sm:scroll-mt-36 sm:p-5"
    >
      <h2 id="phone-directory-title" className="text-lg font-semibold">
        Consultar un celular en BelaClub
      </h2>
      <p id="phone-help" className="mt-1 max-w-2xl text-sm leading-6 text-neutral-400">
        Busca un número con o sin +57 para ver dónde aparece publicado.
        Incluye asesores de soporte y perfiles públicos de todas las ciudades.
      </p>
      <div className="mt-4 flex max-w-lg items-center gap-2">
        <input
          type="tel"
          autoComplete="off"
          aria-label="Número de celular"
          aria-describedby="phone-help"
          placeholder="Número de celular"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-white/20 bg-black/40 px-3 py-2 text-base outline-none focus:border-blue-400"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} className="p-2 text-sm text-blue-300">
            Limpiar
          </button>
        )}
      </div>
      <p role="status" className="my-3 text-sm text-neutral-400">
        {matches.length === 0
          ? "No encontramos ese número entre los contactos publicados."
          : matches.length === 1 ? "1 coincidencia" : `${matches.length} números`}
      </p>
      {matches.length > 0 && (
        <ul className="grid max-h-72 gap-x-6 overflow-y-auto pr-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {matches.map(({ number, international, advisors, profiles }) => (
            <li key={international} className="min-w-0 break-words border-t border-white/10 py-3">
              <a
                href={advisors.length ? `tel:+${international}` : `/telefono/${number}`}
                className="font-semibold tabular-nums text-blue-200 underline underline-offset-4"
              >
                {number}
              </a>
              {advisors.length > 0 && (
                <p className="mt-1 text-neutral-300">Soporte · {advisors.join(", ")}</p>
              )}
              {profiles.map(({ name, city, href }) => (
                <a key={href} href={href} className="mt-1 block text-neutral-300 hover:underline">
                  Perfil · {name}{city && ` · ${city}`}
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
      <a href="#directory-title" className="mt-4 inline-block text-sm font-semibold text-blue-200 hover:underline">
        Volver a los perfiles de Rionegro ↑
      </a>
    </section>
  );
}
