"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import PlayableVideo from "@/components/PlayableVideo";
import { useAuth } from "@/context/AuthContext";
import type { UnlockedContentItem, UnlockedContentPage } from "@/lib/unlockedContent";
import styles from "../page.module.css";
import Icon from "./ProfileIcon";

type OpenFile =
  | { item: UnlockedContentItem; status: "loading" }
  | { item: UnlockedContentItem; status: "ready"; url: string }
  | { item: UnlockedContentItem; status: "error"; message: string };

const dateFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" });
const fileType = (item: UnlockedContentItem) => item.type === "video" ? "Video" : item.type === "photo" ? "Foto" : "Archivo";

export default function UnlockedContentDialog({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pageRequest = useRef<AbortController | null>(null);
  const fileRequest = useRef<AbortController | null>(null);
  const [page, setPage] = useState<UnlockedContentPage>({ items: [], nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [file, setFile] = useState<OpenFile | null>(null);

  const readContent = useCallback(async <T,>(params: URLSearchParams, signal: AbortSignal): Promise<T> => {
    if (!user) throw new Error("Inicia sesión para ver tu contenido.");

    const query = params.toString();
    const response = await fetch(query ? `/api/unlocked-content?${query}` : "/api/unlocked-content", {
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      cache: "no-store",
      signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      throw new Error(result?.error || "No pudimos cargar tu contenido.");
    }
    return result as T;
  }, [user]);

  const loadPage = useCallback(async (cursor: string | null) => {
    pageRequest.current?.abort();
    const controller = new AbortController();
    pageRequest.current = controller;
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams();
      if (cursor) params.set("cursor", cursor);
      const result = await readContent<UnlockedContentPage>(params, controller.signal);
      if (!controller.signal.aborted) {
        setPage((current) => cursor
          ? { items: [...current.items, ...result.items], nextCursor: result.nextCursor }
          : result);
      }
    } catch (loadError) {
      if (!controller.signal.aborted) {
        setError(loadError instanceof Error ? loadError.message : "No pudimos cargar tu contenido.");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [readContent]);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      dialog?.close();
    };
  }, []);

  useEffect(() => {
    void loadPage(null);
    return () => {
      pageRequest.current?.abort();
      fileRequest.current?.abort();
    };
  }, [loadPage]);

  const openFile = async (item: UnlockedContentItem) => {
    fileRequest.current?.abort();
    const controller = new AbortController();
    fileRequest.current = controller;
    setFile({ item, status: "loading" });
    requestAnimationFrame(() => backRef.current?.focus());

    try {
      const params = new URLSearchParams({ sellerId: item.sellerId, mediaId: item.mediaId });
      const result = await readContent<{ url: string }>(params, controller.signal);
      if (!controller.signal.aborted) setFile({ item, status: "ready", url: result.url });
    } catch (loadError) {
      if (!controller.signal.aborted) {
        setFile({
          item,
          status: "error",
          message: loadError instanceof Error ? loadError.message : "No pudimos abrir el archivo.",
        });
      }
    }
  };

  const backToList = () => {
    fileRequest.current?.abort();
    setFile(null);
    requestAnimationFrame(() => closeRef.current?.focus());
  };

  const close = () => {
    dialogRef.current?.close();
    onClose();
  };

  const showPlaybackError = () => setFile((current) => current?.status === "ready"
    ? { item: current.item, status: "error", message: "No pudimos abrir el archivo. Intenta cargarlo de nuevo." }
    : current);

  return (
    <dialog
      ref={dialogRef}
      className={styles.library}
      aria-labelledby="unlocked-content-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
    >
      <div className={styles.libraryShell}>
        <header className={styles.libraryHeader}>
          <h2 id="unlocked-content-title">Contenido desbloqueado</h2>
          <button ref={closeRef} type="button" className={styles.secondaryButton} onClick={close} aria-label="Cerrar">
            <Icon name="close" />
          </button>
        </header>
        <div className={styles.libraryBody}>
          {file ? (
            <>
              <button ref={backRef} type="button" onClick={backToList} className={`${styles.secondaryButton} ${styles.libraryBack}`}>
                <Icon name="arrow" /> Volver al listado
              </button>
              <div className={styles.libraryFileTitle}>
                <h3>{file.item.description || fileType(file.item)}</h3>
                {file.item.sellerName && <p>{file.item.sellerName}</p>}
              </div>
              {file.status === "loading" && <p className={styles.libraryNotice} role="status">Abriendo archivo…</p>}
              {file.status === "error" && (
                <div className={styles.libraryNotice}>
                  <p role="alert">{file.message}</p>
                  <button type="button" className={styles.secondaryButton} onClick={() => void openFile(file.item)}>Volver a cargar</button>
                </div>
              )}
              {file.status === "ready" && (file.item.type === "video" ? (
                <PlayableVideo
                  src={file.url}
                  className={styles.libraryPlayer}
                  videoClassName={styles.libraryVideo}
                  controls
                  playsInline
                  preload="metadata"
                  showErrorOverlay={false}
                  onError={showPlaybackError}
                />
              ) : (
                <div className={styles.libraryPhoto}>
                  <Image src={file.url} alt={file.item.description || "Foto desbloqueada"} fill unoptimized sizes="(max-width: 720px) 94vw, 660px" className="object-contain" onError={showPlaybackError} />
                </div>
              ))}
            </>
          ) : (
            <>
              {page.items.length > 0 && (
                <ul className={styles.libraryList}>
                  {page.items.map((item) => (
                    <li key={JSON.stringify([item.sellerId, item.mediaId])}>
                      <button type="button" className={styles.libraryItem} disabled={!item.type} onClick={() => void openFile(item)}>
                        <span className={styles.libraryItemIcon}><Icon name={item.type === "video" ? "play" : "image"} /></span>
                        <span className={styles.libraryItemInfo}>
                          <strong>{item.description || fileType(item)}</strong>
                          <span>{[item.sellerName, item.purchasedAt && dateFormat.format(new Date(item.purchasedAt))].filter(Boolean).join(" · ")}</span>
                        </span>
                        {item.type ? <Icon name="arrow" /> : <small>No disponible</small>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {loading && <p className={styles.libraryNotice} role="status">Cargando tu contenido…</p>}
              {error && (
                <div className={styles.libraryNotice}>
                  <p role="alert">{error}</p>
                  <button type="button" className={styles.secondaryButton} onClick={() => void loadPage(page.nextCursor)}>Reintentar</button>
                </div>
              )}
              {!loading && !error && page.items.length === 0 && (
                <div className={styles.libraryNotice}>
                  <p>Aún no tienes contenido desbloqueado.</p>
                  <Link href="/escorts?highlightPrivate=1" className={styles.primaryButton}>Explorar contenido privado</Link>
                </div>
              )}
              {!loading && !error && page.nextCursor && (
                <button type="button" className={`${styles.secondaryButton} ${styles.libraryMore}`} onClick={() => void loadPage(page.nextCursor)}>
                  Ver más archivos
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
