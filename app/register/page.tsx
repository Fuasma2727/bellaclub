"use client";

import { useEffect, useState } from "react";
import { registerUser, UserRole } from "@/lib/auth";
import { normalizeReferralCode } from "@/lib/referralCodes";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";

export default function RegisterPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("cliente");
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [referralCode, setReferralCode] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlReferralCode = normalizeReferralCode(params.get("ref"));
    const storedReferralCode = normalizeReferralCode(
      window.localStorage.getItem("belaclub_ref")
    );
    const nextReferralCode = urlReferralCode || storedReferralCode;

    if (!nextReferralCode) return;

    window.localStorage.setItem("belaclub_ref", nextReferralCode);
    setReferralCode(nextReferralCode);
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");

    if (!acceptedLegal) {
      setMessage(
        "Debes confirmar que eres mayor de edad y aceptar las reglas de BelaClub."
      );
      return;
    }

    setLoading(true);

    try {
      const providerReferralCode =
        role === "prestador" ? referralCode : "";

      await registerUser(
        email,
        password,
        role,
        undefined,
        providerReferralCode || undefined
      );
      if (referralCode) {
        window.localStorage.removeItem("belaclub_ref");
      }
      router.push(
        role === "prestador" ? "/prestador/perfil" : "/usuario/perfil"
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "No pudimos crear la cuenta";
      setMessage(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-black text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl items-center px-4 py-6 sm:px-6 sm:py-10">
        <div className="grid w-full gap-10 lg:grid-cols-[1fr_1fr] lg:items-center">
          <section className="hidden lg:block">
            <Link
              href="/escorts"
              className="mb-14 inline-flex items-center gap-3"
            >
              <Image
                src="/logofinal.svg"
                alt="BelaClub"
                width={44}
                height={44}
                priority
              />
              <span className="text-2xl font-semibold">BelaClub</span>
            </Link>

            <h1 className="max-w-xl text-4xl font-semibold leading-tight xl:text-5xl">
              {role === "prestador" ? "Crea tu perfil en BelaClub" : "Únete a BelaClub"}
            </h1>
          </section>

          <section className="mx-auto w-full max-w-md">
            <Link
              href="/escorts"
              className="mb-8 flex items-center justify-center gap-3 lg:hidden"
            >
              <Image
                src="/logofinal.svg"
                alt="BelaClub"
                width={40}
                height={40}
                priority
              />
              <span className="text-xl font-semibold">BelaClub</span>
            </Link>

            <div className="rounded-lg border border-white/10 bg-neutral-950 p-5 shadow-2xl shadow-blue-950/20 sm:p-8">
              <div className="mb-6 sm:mb-8">
                <h2 className="text-2xl font-semibold text-white sm:text-3xl">
                  {role === "prestador" ? "Crear cuenta de escort" : "Crear cuenta"}
                </h2>
              </div>

              <form onSubmit={handleRegister} className="space-y-5">
                <div>
                  <p className="mb-2 text-sm font-medium text-neutral-300">
                    Tipo de cuenta
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={role === "cliente"}
                      onClick={() => setRole("cliente")}
                      className={`rounded-lg border px-4 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                        role === "cliente"
                          ? "border-blue-500 bg-blue-500/15 text-white"
                          : "border-zinc-700 bg-zinc-900 text-neutral-400 hover:border-zinc-500"
                      }`}
                    >
                      <span className="block text-sm font-semibold">
                        Catador
                      </span>
                      <span className="mt-1 block text-xs">
                        Explorar servicios
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-pressed={role === "prestador"}
                      onClick={() => setRole("prestador")}
                      className={`rounded-lg border px-4 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                        role === "prestador"
                          ? "border-rose-400 bg-rose-400/15 text-white"
                          : "border-zinc-700 bg-zinc-900 text-neutral-400 hover:border-zinc-500"
                      }`}
                    >
                      <span className="block text-sm font-semibold">
                        Escort
                      </span>
                      <span className="mt-1 block text-xs">
                        Crear perfil
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block text-sm font-medium text-neutral-300"
                  >
                    Email
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-white outline-none transition placeholder:text-zinc-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                    placeholder="correo@ejemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-1.5 block text-sm font-medium text-neutral-300"
                  >
                    Contraseña
                  </label>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    minLength={6}
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-white outline-none transition placeholder:text-zinc-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                {referralCode && role === "prestador" && (
                  <div className="rounded-lg border border-emerald-400/25 bg-emerald-400/10 p-4">
                    <p className="text-sm font-semibold text-emerald-100">
                      Invitación aplicada
                    </p>
                    <p className="mt-1 text-xs leading-5 text-neutral-300">
                      La invitación genera un bono a partir del nivel Bronce.
                    </p>
                  </div>
                )}

                {referralCode && role === "cliente" && (
                  <div className="rounded-lg border border-blue-400/30 bg-blue-500/10 p-4 shadow-lg shadow-blue-950/20">
                    <p className="text-sm font-semibold text-blue-100">
                      Conviertete en Catador
                    </p>
                    <p className="mt-1 text-xs leading-5 text-neutral-300">
                      Explora perfiles al instante, guarda tus favoritos y
                      desbloquea contenido dentro de BelaClub. Si prefieres
                      crear un perfil de escort, este enlace puede activar bono
                      al alcanzar minimo nivel bronce.
                    </p>
                  </div>
                )}

                {message && (
                  <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-200">
                    {message}
                  </div>
                )}

                <label className="flex gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm leading-6 text-neutral-300">
                  <input
                    type="checkbox"
                    checked={acceptedLegal}
                    onChange={(event) => setAcceptedLegal(event.target.checked)}
                    className="mt-1 h-4 w-4 accent-blue-500"
                  />
                  <span>
                    Confirmo que soy mayor de edad y acepto los{" "}
                    <Link
                      href="/terminos"
                      className="font-medium text-blue-300 hover:text-blue-200"
                    >
                      términos
                    </Link>
                    , la{" "}
                    <Link
                      href="/privacidad"
                      className="font-medium text-blue-300 hover:text-blue-200"
                    >
                      privacidad
                    </Link>{" "}
                    y las{" "}
                    <Link
                      href="/seguridad"
                      className="font-medium text-blue-300 hover:text-blue-200"
                    >
                      reglas de seguridad
                    </Link>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full rounded-lg py-3 font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-neutral-950 disabled:cursor-not-allowed disabled:opacity-60 ${role === "prestador"
                    ? "bg-rose-400 text-[#210a10] hover:bg-rose-300 focus:ring-rose-400"
                    : "bg-blue-600 text-white hover:bg-blue-500 focus:ring-blue-400"
                  }`}
                >
                  {loading ? "Creando cuenta..." : "Crear cuenta"}
                </button>
                {role === "prestador" && (
                  <p className="text-center text-xs leading-5 text-neutral-400">
                    Después del registro, completa tu perfil y solicita la verificación desde tu panel.
                  </p>
                )}
              </form>

              <p className="mt-6 text-center text-sm text-neutral-400">
                ¿Ya tienes cuenta?{" "}
                <Link
                  href="/login"
                  className="font-medium text-blue-300 hover:text-blue-200 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-400"
                >
                  Inicia sesión
                </Link>
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
