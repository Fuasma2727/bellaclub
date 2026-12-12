import Icon from "./ProfileIcon";
import styles from "../profile-dashboard.module.css";

type Props = {
  phase: "verify" | "review" | "retry" | "plan" | "paused" | "hidden";
  approved: boolean;
  onVerify: () => void;
  onPlan: () => void;
  onResume: () => void;
  canRequestVerification: boolean;
};

const phases = {
  verify: {
    title: "Verifica tu perfil",
    description: "Elige un nivel y envía tu solicitud. El equipo de BelaClub la revisará antes de aprobar tu perfil.",
    action: "Solicitar verificación",
  },
  review: {
    title: "Tu solicitud está en revisión",
    description: "El equipo de BelaClub está revisando tu solicitud. Mientras esperas, puedes preparar tu galería.",
    action: "Ir a mi galería",
  },
  retry: {
    title: "Revisa tu verificación",
    description: "Tu solicitud no fue aprobada. Revisa los requisitos del nivel y vuelve a enviar la evidencia.",
    action: "Volver a solicitar",
  },
  plan: {
    title: "Activa tu plan para aparecer",
    description: "Tu perfil ya está aprobado. Activa tu plan para aparecer en el listado de BelaClub.",
    action: "Activar plan",
  },
  paused: {
    title: "Tu perfil está pausado",
    description: "Reactívalo para volver a aparecer en BelaClub si tu plan está al día.",
    action: "Reactivar perfil",
  },
  hidden: {
    title: "Tu perfil está oculto",
    description: "Puedes seguir editando tus datos y preparando tu galería.",
    action: "Ir a mi galería",
  },
};

export default function ProfileLaunch({ phase, approved, onVerify, onPlan, onResume, canRequestVerification }: Props) {
  const { title, description, action } = phases[phase];
  const steps = [
    { label: "Datos y foto", detail: "Completados", icon: "check", done: true },
    {
      label: "Verificación",
      detail: approved ? "Perfil aprobado" : phase === "review" ? "En revisión" : phase === "retry" ? "Requiere atención" : "Por solicitar",
      icon: approved ? "check" : "shield",
      done: approved,
    },
    { label: "Publicación", detail: phase === "paused" ? "Pausada" : "Perfil oculto", icon: "eye", done: false },
  ] as const;

  return (
    <section className={styles.launch} aria-labelledby="profile-launch-title">
      <div className={styles.launchIntro}>
        <span className={styles.launchIcon}><Icon name={approved ? "eye" : "shield"} /></span>
        <div>
          <h2 id="profile-launch-title">{title}</h2>
          <p>{description}</p>
          {(phase === "review" || phase === "hidden") ? (
            <a className={styles.textAction} href="#galeria-perfil">{action} <Icon name="arrow" /></a>
          ) : (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={phase === "plan" ? onPlan : phase === "paused" ? onResume : onVerify}
              disabled={(phase === "verify" || phase === "retry") && !canRequestVerification}
            >
              {action} <Icon name="arrow" />
            </button>
          )}
        </div>
      </div>
      <ol className={styles.launchSteps} aria-label="Pasos para publicar">
        {steps.map((step, index) => (
          <li key={step.label} className={step.done ? styles.launchDone : undefined} aria-current={index === (approved ? 2 : 1) ? "step" : undefined}>
            <span><Icon name={step.icon} /></span>
            <div><strong>{step.label}</strong><small>{step.detail}</small></div>
          </li>
        ))}
      </ol>
    </section>
  );
}
