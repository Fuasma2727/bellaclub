import { useId } from "react";
import { colombia } from "@/lib/colombia";
import { getProviderZoneOptions } from "@/lib/providerZones";
import styles from "../profile-dashboard.module.css";

export type ProfileDetails = {
  name: string;
  whatsapp: string;
  description: string;
  price: string;
  department: string;
  city: string;
  zone: string;
};

export const emptyProfileDetails: ProfileDetails = {
  name: "",
  whatsapp: "",
  description: "",
  price: "",
  department: "",
  city: "",
  zone: "",
};

export function getProfileDetailsProgress(details: ProfileDetails, photoUrl: string) {
  const price = Number(details.price);

  return [
    details.name.trim().length >= 2 && details.whatsapp.replace(/\D/g, "").length >= 10,
    Boolean(details.department && details.city && Number.isFinite(price) && price > 0),
    Boolean(photoUrl),
  ];
}

type Props = {
  group: "identity" | "location" | "all";
  details: ProfileDetails;
  onChange: (changes: Partial<ProfileDetails>) => void;
};

export default function ProfileFields({ group, details, onChange }: Props) {
  const id = useId();
  const cities = colombia.departments.find((item) => item.name === details.department)?.cities ?? [];
  const zones = getProviderZoneOptions(details.city);

  return (
    <div className={styles.fieldGrid}>
      {group !== "location" && (
        <>
          <label>
            <span>Nombre público</span>
            <input
              value={details.name}
              onChange={(event) => onChange({ name: event.target.value })}
              placeholder="Tu nombre artístico"
              minLength={2}
              required
            />
          </label>
          <label>
            <span>WhatsApp</span>
            <input
              type="tel"
              autoComplete="tel"
              value={details.whatsapp}
              onChange={(event) => onChange({ whatsapp: event.target.value })}
              placeholder="300 123 4567"
              required
            />
          </label>
        </>
      )}
      {group !== "identity" && (
        <>
          <label>
            <span id={`${id}-department`}>Departamento</span>
            <select
              aria-labelledby={`${id}-department`}
              value={details.department}
              onChange={(event) => onChange({ department: event.target.value, city: "", zone: "" })}
              required
            >
              <option value="">Selecciona un departamento</option>
              {colombia.departments.map((item) => (
                <option key={item.name} value={item.name}>{item.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span id={`${id}-city`}>Ciudad</span>
            <select
              aria-labelledby={`${id}-city`}
              value={details.city}
              onChange={(event) => onChange({ city: event.target.value, zone: "" })}
              disabled={!details.department}
              required
            >
              <option value="">{details.department ? "Selecciona una ciudad" : "Elige primero un departamento"}</option>
              {cities.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
          </label>
          {zones.length > 0 && (
            <label>
              <span id={`${id}-zone`}>Zona <small>Opcional</small></span>
              <select aria-labelledby={`${id}-zone`} value={details.zone} onChange={(event) => onChange({ zone: event.target.value })}>
                <option value="">Selecciona una zona</option>
                {zones.map((zone) => (
                  <option key={zone} value={zone}>{zone}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span>Precio base <small>COP</small></span>
            <input
              type="number"
              min="1"
              step="any"
              inputMode="numeric"
              value={details.price}
              onChange={(event) => onChange({ price: event.target.value })}
              placeholder="50000"
              required
            />
          </label>
        </>
      )}
      {group !== "location" && (
        <label className={styles.fullField}>
          <span>Descripción <small>Opcional</small></span>
          <textarea
            value={details.description}
            onChange={(event) => onChange({ description: event.target.value })}
            rows={3}
            placeholder="Cuéntales un poco sobre ti a quienes visiten tu perfil."
          />
        </label>
      )}
    </div>
  );
}
