"use client";

import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import Header from "@/components/header";
import { useAuth } from "@/context/AuthContext";
import { db } from "@/lib/firebase";
import { IMAGE_UPLOAD_CONTENT_TYPES, inferUploadContentType } from "@/lib/mediaCompatibility";
import CatadorProgress, { CatadorActivity, formatBalance, userLevelName, type UserProgress } from "./_components/CatadorProgress";
import Icon from "./_components/ProfileIcon";
import styles from "./page.module.css";

const UnlockedContentDialog = dynamic(() => import("./_components/UnlockedContentDialog"), { ssr: false });

type AccountProfile = {
  name: string;
  whatsapp: string;
  photoUrl: string | null;
};

type PendingPhoto = {
  file: File;
  preview: string;
  uploadedUrl?: string;
};

type ProfileDraft = Pick<AccountProfile, "name" | "whatsapp"> & { photo: PendingPhoto | null };

const maxPhotoBytes = 12 * 1024 * 1024;

async function uploadProfilePhoto(file: File, token: string) {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch("/api/upload-profile-photo", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const result = await response.json().catch(() => null) as { url?: string; error?: string } | null;
  if (!response.ok || !result?.url) {
    throw new Error(result?.error || "No pudimos subir tu foto. Intenta de nuevo.");
  }
  return result.url;
}

export default function PerfilUsuario() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [progress, setProgress] = useState<UserProgress | null>(null);
  const [pageLoading, setPageLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [contentOpen, setContentOpen] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const photoPreview = draft?.photo?.preview;

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (loading || !user) return;

    const controller = new AbortController();
    const loadProgress = async () => {
      const response = await fetch("/api/user-progress", {
        headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("No pudimos cargar tu progreso");
      return (await response.json()) as UserProgress;
    };

    const load = async () => {
      const [account, activity] = await Promise.allSettled([
        getDoc(doc(db, "users", user.uid)),
        loadProgress(),
      ]);
      if (controller.signal.aborted) return;

      if (account.status === "fulfilled" && account.value.exists()) {
        const data = account.value.data();
        setProfile({ name: data.name || "", whatsapp: data.whatsapp || "", photoUrl: data.photoUrl || null });
      } else {
        setProfile(null);
      }

      if (activity.status === "fulfilled") setProgress(activity.value);
      else setProgress(null);

      setLoadError(account.status === "rejected" || !account.value.exists()
        ? "No pudimos cargar tus datos."
        : activity.status === "rejected" ? "No pudimos cargar tu saldo y tu progreso." : "");
      setPageLoading(false);
    };

    void load();
    return () => controller.abort();
  }, [user, loading, loadAttempt]);

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const closeEditor = () => {
    setDraft(null);
    setFormError("");
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const startEditing = () => {
    if (!profile) return;
    setDraft({ name: profile.name, whatsapp: profile.whatsapp, photo: null });
    setMessage("");
    requestAnimationFrame(() => nameInputRef.current?.focus());
  };

  const selectPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !draft) return;

    const type = inferUploadContentType(file.type, file.name);
    if (!IMAGE_UPLOAD_CONTENT_TYPES.some((allowed) => allowed === type)) {
      setFormError("Elige una imagen JPG, PNG, WEBP o GIF.");
      return;
    }
    if (!file.size || file.size > maxPhotoBytes) {
      setFormError("Elige una imagen de hasta 12 MB.");
      return;
    }

    setFormError("");
    setDraft({ ...draft, photo: { file, preview: URL.createObjectURL(file) } });
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !profile || !draft || saving) return;

    const name = draft.name.trim();
    const whatsapp = draft.whatsapp.trim();
    let photoUrl = profile.photoUrl;
    setSaving(true);
    setFormError("");

    try {
      if (draft.photo) {
        try {
          photoUrl = draft.photo.uploadedUrl || await uploadProfilePhoto(draft.photo.file, await user.getIdToken());
          setDraft({ ...draft, photo: { ...draft.photo, uploadedUrl: photoUrl } });
        } catch (error) {
          setFormError(error instanceof Error ? error.message : "No pudimos subir tu foto. Intenta de nuevo.");
          return;
        }
      }

      await setDoc(doc(db, "users", user.uid), {
        name,
        whatsapp,
        ...(draft.photo ? { photoUrl } : {}),
        profileUpdatedAt: serverTimestamp(),
      }, { merge: true });
      setProfile({ name, whatsapp, photoUrl });
      setMessage("Cambios guardados.");
      closeEditor();
    } catch {
      setFormError("No pudimos guardar los cambios. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  const openRecharge = () => {
    window.dispatchEvent(new CustomEvent("belaclub:open-balance-modal", { detail: { mode: "recharge" } }));
  };
  const openContent = () => setContentOpen(true);

  return (
    <div className={`${styles.dashboard} min-h-screen pt-14 text-white sm:pt-16`}>
      <Header />
      <main className={styles.main}>
        <header className={styles.pageHeading}>
          <h1>Mi perfil</h1>
          <Link href="/escorts" className={styles.secondaryButton}><Icon name="compass" /> Explorar perfiles</Link>
        </header>

        {loading || pageLoading || !user ? (
          <p className={styles.loading} role="status">Cargando tu perfil…</p>
        ) : (
          <>
            {message && <p className={styles.success} role="status">{message}</p>}
            {loadError && (
              <div className={styles.notice}>
                <p role="alert">{loadError}</p>
                <button type="button" className={styles.secondaryButton} disabled={saving} onClick={() => {
                  setPageLoading(true);
                  setLoadAttempt((attempt) => attempt + 1);
                }}>Reintentar</button>
              </div>
            )}

            <section className={styles.overview} aria-label="Resumen de la cuenta">
              <div className={styles.account}>
                <div className={styles.identity}>
                  <div className={styles.avatar}>
                    {profile?.photoUrl ? (
                      <Image src={profile.photoUrl} alt="" fill unoptimized sizes="72px" className="object-cover" />
                    ) : <Icon name="user" />}
                  </div>
                  <div className={styles.identityDetails}>
                    <h2>{profile?.name || "Catador"}</h2>
                    {progress && (
                      <span className={styles.memberBadge}>
                        <Icon name={progress.level === 4 ? "crown" : "user"} />
                        {userLevelName(progress.level)}
                      </span>
                    )}
                    {profile?.whatsapp && <p>WhatsApp · {profile.whatsapp}</p>}
                  </div>
                </div>
                <button
                  ref={editButtonRef}
                  type="button"
                  className={styles.secondaryButton}
                  aria-expanded={Boolean(draft)}
                  aria-controls={draft ? "datos-catador" : undefined}
                  disabled={!profile || saving}
                  onClick={draft ? closeEditor : startEditing}
                >
                  <Icon name="edit" /> {draft ? "Cerrar edición" : "Editar perfil"}
                </button>
              </div>

              <button type="button" className={styles.wallet} onClick={openRecharge}>
                <span className={styles.walletIcon}><Icon name="wallet" /></span>
                <span className={styles.walletInfo}>
                  <span>Saldo disponible</span>
                  <strong>{progress ? formatBalance(progress.balance) : "—"} {progress && <small>COP</small>}</strong>
                </span>
                <span className={styles.walletAction}>Recargar <Icon name="arrow" /></span>
              </button>

              {draft && (
                <form id="datos-catador" className={styles.editor} onSubmit={saveProfile} aria-labelledby="editar-catador-title">
                  <h2 id="editar-catador-title">Tus datos</h2>
                  <fieldset disabled={saving} className={styles.editFields}>
                    <div className={styles.photoField}>
                      <div className={styles.photoPreview}>
                        {photoPreview || profile?.photoUrl ? (
                          <Image src={photoPreview || profile?.photoUrl || ""} alt="Vista previa de tu foto" fill unoptimized sizes="64px" className="object-cover" />
                        ) : <Icon name="image" />}
                      </div>
                      <label className={styles.photoPicker}>
                        <Icon name="image" /> {photoPreview || profile?.photoUrl ? "Cambiar foto" : "Elegir foto"}
                        <input type="file" accept={IMAGE_UPLOAD_CONTENT_TYPES.join(",")} onChange={selectPhoto} className="sr-only" />
                      </label>
                    </div>
                    <label className={styles.field}>
                      Nombre
                      <input ref={nameInputRef} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Tu nombre" autoComplete="name" />
                    </label>
                    <label className={styles.field}>
                      WhatsApp
                      <input type="tel" value={draft.whatsapp} onChange={(event) => setDraft({ ...draft, whatsapp: event.target.value })} placeholder="300 123 4567" autoComplete="tel" />
                    </label>
                  </fieldset>
                  {formError && <p className={styles.error} role="alert">{formError}</p>}
                  <div className={styles.formActions}>
                    <button type="button" className={styles.secondaryButton} onClick={closeEditor} disabled={saving}>Cancelar</button>
                    <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? "Guardando…" : "Guardar cambios"}</button>
                  </div>
                </form>
              )}
            </section>

            <div className={styles.workspace}>
              {progress && <CatadorProgress progress={progress} onRecharge={openRecharge} onOpenContent={openContent} />}
              <CatadorActivity progress={progress} onOpenContent={openContent} />
            </div>
            {contentOpen && <UnlockedContentDialog key={user.uid} onClose={() => setContentOpen(false)} />}
          </>
        )}
      </main>
    </div>
  );
}
