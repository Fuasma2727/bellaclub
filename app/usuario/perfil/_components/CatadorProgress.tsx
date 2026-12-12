import Link from "next/link";
import Icon from "./ProfileIcon";
import styles from "../page.module.css";

export type UserProgress = {
  level: number;
  maxLevel: number;
  balance: number;
  unlockedContentCount: number;
  serviceDepositCount: number;
  premiumBalanceRequirement: number;
  latestUnlockedProvider?: { id: string; name?: string } | null;
};

const levels = [
  { number: 1, label: "Miembro", name: "Miembro BelaClub", icon: "user" },
  { number: 2, label: "Explorador", name: "Explorador privado", icon: "lock" },
  { number: 3, label: "Confianza", name: "Cliente de confianza", icon: "receipt" },
  { number: 4, label: "Premium", name: "Catador Premium", icon: "crown" },
] as const;

const privateListings = "/escorts?highlightPrivate=1";
export const userLevelName = (level: number) => levels.find((item) => item.number === level)?.name;
export const formatBalance = (value: number) => `$${value.toLocaleString("es-CO")}`;

const previouslyUnlockedPath = (progress: UserProgress | null) => {
  const providerId = progress?.latestUnlockedProvider?.id;
  return providerId ? `/?providerId=${encodeURIComponent(providerId)}` : null;
};

export default function CatadorProgress({ progress, onRecharge }: { progress: UserProgress; onRecharge: () => void }) {
  const { level } = progress;
  const next = levels.find((item) => item.number === level + 1);
  const lastProfile = previouslyUnlockedPath(progress);
  const premiumTarget = formatBalance(progress.premiumBalanceRequirement);

  return (
    <section className={styles.levelPanel} aria-labelledby="catador-level-title">
      <div className={styles.sectionHeading}>
        <h2 id="catador-level-title">Mi nivel</h2>
        <span>Nivel {level} de {progress.maxLevel}</span>
      </div>
      <ol className={styles.levelTrack} aria-label="Niveles de Catador">
        {levels.map((item) => {
          const reached = item.number <= level;
          const isNext = item.number === next?.number;

          return (
            <li key={item.number} aria-current={item.number === level ? "step" : undefined} data-next={isNext || undefined}>
              <span className={styles.levelIcon} data-completed={reached}>
                <Icon name={reached ? "check" : isNext ? "lock" : item.icon} />
              </span>
              <span>{item.label}</span>
              {reached && <span className="sr-only">Nivel alcanzado</span>}
              {isNext && <span className="sr-only">Próximo nivel pendiente</span>}
            </li>
          );
        })}
      </ol>

      <div className={styles.nextStep}>
        <span className={styles.nextIcon}><Icon name={next?.icon || "crown"} /></span>
        <div>
          <h3>
            {next?.number === 2 ? "Desbloquea contenido privado"
              : next?.number === 3 ? "Haz tu primer abono"
              : next?.number === 4 ? "Alcanza Catador Premium"
              : "Ya eres Catador Premium"}
          </h3>
          <p>
            {next?.number === 2 ? "Elige y desbloquea una foto o un video privado para pasar al nivel 2."
              : next?.number === 3 ? "Elige un perfil y haz un abono para pasar al nivel 3."
              : next?.number === 4 ? `Te faltan ${formatBalance(Math.max(0, progress.premiumBalanceRequirement - progress.balance))} COP de saldo para llegar a ${premiumTarget} COP.`
              : `Mantén ${premiumTarget} COP de saldo disponible para conservar Premium y optar a invitaciones a experiencias, según disponibilidad.`}
          </p>
          {next?.number === 3 && (
            <p>
              El abono es un anticipo. Antes de pagar, acuerda el servicio y el monto con quien lo presta para que ambos
              tengan claras las condiciones. Al confirmar, el importe se acredita al perfil, descontada la comisión.
            </p>
          )}
          {next?.number === 4 ? (
            <button type="button" className={styles.primaryButton} onClick={onRecharge}>
              Recargar saldo <Icon name="arrow" />
            </button>
          ) : (
            <Link
              href={next?.number === 3 ? "/escorts" : next ? privateListings : lastProfile || privateListings}
              className={styles.primaryButton}
            >
              {next?.number === 3 ? "Explorar perfiles"
                : !next && lastProfile ? "Ver último perfil" : "Explorar contenido privado"}
              <Icon name="arrow" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export function CatadorActivity({ progress }: { progress: UserProgress | null }) {
  const lastProfile = previouslyUnlockedPath(progress);
  const unlocked = progress?.unlockedContentCount ?? 0;
  const deposits = progress?.serviceDepositCount ?? 0;

  return (
    <section aria-labelledby="catador-activity-title" className={styles.activity}>
      <h2 id="catador-activity-title">Tu actividad</h2>
      <Link href={lastProfile || privateListings} className={styles.activityCard}>
        <span className={styles.activityIcon}><Icon name="lock" /></span>
        <span className={styles.activityInfo}>
          <strong>Contenido privado</strong>
          <span>
            {unlocked ? `${unlocked} ${unlocked === 1 ? "archivo desbloqueado" : "archivos desbloqueados"}.`
              : "Fotos y videos disponibles para desbloquear."}
            {lastProfile && progress?.latestUnlockedProvider?.name && (
              <> Último perfil · {progress.latestUnlockedProvider.name}</>
            )}
          </span>
          <span className={styles.activityAction}>{lastProfile ? "Ver último perfil" : "Explorar contenido privado"}</span>
        </span>
        <Icon name="arrow" className={styles.activityArrow} />
      </Link>
      <Link href="/escorts" className={`${styles.activityCard} ${styles.depositsCard}`}>
        <span className={styles.activityIcon}><Icon name="receipt" /></span>
        <span className={styles.activityInfo}>
          <strong>Abonos a perfiles</strong>
          <span>{deposits ? `${deposits} ${deposits === 1 ? "abono realizado" : "abonos realizados"}.` : "Puedes hacer un abono desde el perfil que elijas."}</span>
          <span className={styles.activityAction}>Explorar perfiles</span>
        </span>
        <Icon name="arrow" className={styles.activityArrow} />
      </Link>
    </section>
  );
}
