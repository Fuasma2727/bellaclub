import type { ReactNode } from "react";
import { DAILY_VIDEO_DURATION_HOURS, DAILY_VIDEO_MAX_SECONDS } from "@/lib/providerDailyVideo";
import Icon from "./ProfileIcon";
import styles from "../profile-dashboard.module.css";

export type GalleryFilter = "all" | "public" | "private";

type Props = {
  filter: GalleryFilter;
  onFilter: (filter: GalleryFilter) => void;
  counts: Record<GalleryFilter, number>;
  videoUsed: string;
  videoLimit: string;
  videoPercent: number;
  videoTimeAction: ReactNode;
  dailyVideoActive: boolean;
  dailyVideoUploading: boolean;
  dailyVideoRequirement: string;
  onDailyVideo: () => void;
  onViewDailyVideo: () => void;
  onPublicUpload: () => void;
  onPrivateUpload: () => void;
  uploading: boolean;
  children: ReactNode;
};

const galleryOptions = [
  { label: "Contenido público", text: "Fotos y videos que cualquiera puede ver en tu perfil.", icon: "image", action: "Subir al perfil", kind: "public" },
  { label: "Contenido privado", text: "Fotos y videos que solo ven quienes pagan para desbloquearlos. Tú eliges el precio.", icon: "lock", action: "Subir en privado", kind: "private" },
] as const;

export default function GalleryPanel(props: Props) {
  const canPublishDailyVideo = !props.dailyVideoRequirement && !props.dailyVideoUploading;

  return (
    <section id="galeria-perfil" className={styles.gallery} aria-labelledby="gallery-title" tabIndex={-1}>
      <div className={styles.galleryHeading}>
        <h2 id="gallery-title">Tu contenido</h2>
      </div>
      <div className={styles.contentOptions}>
        {galleryOptions.map((option) => (
          <article className={`${styles.contentOption} ${styles[option.kind]}`} key={option.kind}>
            <span className={styles.contentIcon}><Icon name={option.icon} /></span>
            <h3>{option.label}</h3>
            <p>{option.text}</p>
            <button
              type="button"
              className={`${styles.textAction} ${styles.cardAction}`}
              onClick={option.kind === "public" ? props.onPublicUpload : props.onPrivateUpload}
              disabled={props.uploading}
            >
              {option.action} <Icon name="arrow" />
            </button>
          </article>
        ))}
        <article className={`${styles.contentOption} ${styles.daily}`} aria-labelledby="video-del-dia-title">
          <div className={styles.contentIconRow}>
            <span className={styles.contentIcon}><Icon name="play" /></span>
            {props.dailyVideoActive && <span className={styles.liveLabel}>Activo</span>}
          </div>
          <h3 id="video-del-dia-title">Video del día</h3>
          <p>Destaca un clip de hasta {DAILY_VIDEO_MAX_SECONDS} s en tu tarjeta del listado durante {DAILY_VIDEO_DURATION_HOURS} h. Recibes dinero a partir del Nivel Plata de Verificación</p>
          <div className={styles.dailyActions}>
            {props.dailyVideoRequirement ? (
              <span id="video-del-dia" className={styles.contentRequirement} tabIndex={-1}>
                <Icon name="lock" /> {props.dailyVideoRequirement}
              </span>
            ) : (
              <button
                id="video-del-dia"
                type="button"
                className={`${styles.textAction} ${styles.cardAction}`}
                onClick={props.onDailyVideo}
                disabled={props.dailyVideoUploading}
              >
                {props.dailyVideoUploading ? "Subiendo…" : props.dailyVideoActive ? "Reemplazar" : "Publicar video"} <Icon name="arrow" />
              </button>
            )}
            {props.dailyVideoActive && (
              <button
                type="button"
                className={`${styles.textAction} ${canPublishDailyVideo ? styles.cardSecondaryAction : styles.cardAction}`}
                onClick={props.onViewDailyVideo}
              >
                Ver video
              </button>
            )}
          </div>
        </article>
      </div>
      <div className={styles.galleryControls}>
        <div className={styles.filters} role="group" aria-label="Filtrar galería">
          {([["all", "Todo"], ["public", "Público"], ["private", "Privado"]] as const).map(([filter, label]) => (
            <button
              key={filter}
              type="button"
              onClick={() => props.onFilter(filter)}
              aria-pressed={props.filter === filter}
              className={props.filter === filter ? styles.selectedFilter : ""}
            >
              {label} <span>{props.counts[filter]}</span>
            </button>
          ))}
        </div>
        <div className={styles.videoQuota}>
          <Icon name="play" />
          <span>Espacio de video <strong>{props.videoUsed} / {props.videoLimit} min</strong></span>
          <span className={styles.quotaTrack} aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.max(0, props.videoPercent))}%` }} />
          </span>
          {props.videoTimeAction}
        </div>
      </div>
      {props.children}
    </section>
  );
}
