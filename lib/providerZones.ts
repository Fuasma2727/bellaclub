const cityZoneMap: Record<string, string[]> = {
  bogota: [
    "Antonio Nariño",
    "Barrios Unidos",
    "Bosa",
    "Chapinero",
    "Ciudad Bolívar",
    "Engativá",
    "Fontibón",
    "Kennedy",
    "La Candelaria",
    "Los Mártires",
    "Puente Aranda",
    "Rafael Uribe Uribe",
    "San Cristóbal",
    "Santa Fe",
    "Suba",
    "Sumapaz",
    "Teusaquillo",
    "Tunjuelito",
    "Usaquén",
    "Usme",
  ],
  "la ceja": [
    "Centro",
    "Cuatro Esquinas",
    "El Hipódromo",
    "El Tambo",
    "Fátima",
    "Fray Eugenio",
    "La Floresta",
    "María Auxiliadora",
    "Ofir",
    "Payuco",
    "San Cayetano",
    "San José",
    "Tahamí",
  ],
  medellin: [
    "Laureles",
    "Belen",
    "Estadio",
    "Poblado",
    "Sur",
    "Centro",
    "Ciudad del Rio",
  ],
  rionegro: ["San Antonio", "Centro"],
};

export const normalizeLocationValue = (value: string) => {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
};

export const getProviderZoneOptions = (city: string) => {
  return cityZoneMap[normalizeLocationValue(city)] || [];
};
