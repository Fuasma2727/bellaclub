"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import Header from "@/components/header";
import { useAuth } from "@/context/AuthContext";
import FiltersBar from "./_components/FiltersBar";
import ProviderCard from "./_components/ProviderCard";
import ScreenProtection from "./_components/ScreenProtection";
import { normalizeLocationValue } from "@/lib/providerZones";
import { phoneDirectoryPath } from "@/lib/publicPhoneDirectory";
import {
  ApiResponse,
  CitySeoLink,
  MediaItem,
  PendingPurchase,
  Prestador,
} from "./_components/types";

const PlayableVideo = dynamic(() => import("@/components/PlayableVideo"));
const AuthRequiredModal = dynamic(
  () => import("./_components/AuthRequiredModal")
);
const DepositModal = dynamic(() => import("./_components/DepositModal"));
const ExpandedMediaModal = dynamic(
  () => import("./_components/ExpandedMediaModal")
);
const ProviderProfileModal = dynamic(
  () => import("./_components/ProviderProfileModal")
);
const PurchaseModal = dynamic(() => import("./_components/PurchaseModal"));
const ReportModal = dynamic(() => import("./_components/ReportModal"));

export type PrestadoresPageProps = {
  supportContent?: ReactNode;
  phoneDirectory?: ReactNode;
  signupInvite?: ReactNode;
  initialCity?: string;
  initialDepartment?: string;
  pageTitle?: string;
  pageEyebrow?: string;
  pageDescription?: string;
  seoCityLinks?: CitySeoLink[];
  filtersFirst?: boolean;
  showPageIntro?: boolean;
  showZoneShortcuts?: boolean;
  initialProviders?: Prestador[];
  seoContent?: {
    heading: string;
    paragraphs: string[];
    zones?: string[];
    searchTerms?: string[];
    faqs?: {
      question: string;
      answer: string;
    }[];
    relatedLinks?: CitySeoLink[];
  };
};

const citySlugValue = (value: string) => {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

const footerSeoLinks: CitySeoLink[] = [
  { href: "/", label: "Inicio" },
  { href: "/escorts", label: "Escorts en Colombia" },
  { href: "/prepagos", label: "Prepagos en Colombia" },
  { href: "/escorts/rionegro", label: "Escorts Rionegro" },
  { href: "/prepagos/rionegro", label: "Prepagos Rionegro" },
  { href: "/putas/rionegro", label: "Putas Rionegro" },
  { href: "/escorts/medellin", label: "Escorts en Medellin" },
  { href: "/prepagos/medellin", label: "Prepagos en Medellin" },
  { href: "/escorts/la-ceja", label: "Escorts en La Ceja" },
  { href: "/prepagos/la-ceja", label: "Prepagos en La Ceja" },
  { href: "/escorts/bello", label: "Escorts en Bello" },
  { href: "/prepagos/bello", label: "Prepagos en Bello" },
  { href: "/escorts/zipaquira", label: "Escorts en Zipaquirá" },
  { href: "/escorts/bogota", label: "Escorts en Bogotá" },
];

const readApiJson = async <T extends { error?: string }>(
  res: Response,
  fallbackMessage: string
) => {
  const text = await res.text();

  if (!text) {
    return (res.ok ? {} : { error: fallbackMessage }) as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    return { error: fallbackMessage } as T;
  }
};

export default function PrestadoresPage({
  initialCity = "",
  initialDepartment = "",
  pageTitle,
  pageEyebrow = "Escorts por ciudad",
  pageDescription,
  seoCityLinks = [],
  filtersFirst = false,
  showPageIntro = true,
  showZoneShortcuts = false,
  initialProviders,
  seoContent,
  supportContent,
  phoneDirectory,
  signupInvite,
}: PrestadoresPageProps = {}) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const profileModalHistoryRef = useRef(false);
  const autoOpenProfileRequestRef = useRef<string | null>(null);

  const [prestadores, setPrestadores] = useState<Prestador[]>(
    initialProviders || []
  );
  const [loading, setLoading] = useState(!initialProviders?.length);
  const [providersRetry, setProvidersRetry] = useState(0);
  const [pageError, setPageError] = useState("");
  const [profileError, setProfileError] = useState("");

  const [modalData, setModalData] = useState<Prestador | null>(null);
  const [dailyVideoProvider, setDailyVideoProvider] =
    useState<Prestador | null>(null);
  const [expandedMedia, setExpandedMedia] = useState<MediaItem | null>(null);
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [openingProfileId, setOpeningProfileId] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportMessage, setReportMessage] = useState("");
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportBalance, setReportBalance] = useState<number | null>(null);
  const [reportEligibilityLoading, setReportEligibilityLoading] =
    useState(false);

  const [departmentFilter, setDepartmentFilter] = useState(initialDepartment);
  const [cityFilter, setCityFilter] = useState(initialCity);
  const [zoneFilter, setZoneFilter] = useState("");

  const [showDepositModal, setShowDepositModal] = useState(false);
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositMessage, setDepositMessage] = useState("");

  const [showAuthRequiredModal, setShowAuthRequiredModal] = useState(false);
  const [pendingPurchase, setPendingPurchase] =
    useState<PendingPurchase | null>(null);
  const [purchaseLoading, setPurchaseLoading] = useState(false);
  const [purchaseError, setPurchaseError] = useState("");
  const [highlightPrivateBadges, setHighlightPrivateBadges] = useState(false);
  const hasPageIntroContent = Boolean(initialCity || pageTitle);
  const visibleSignupInvite = !user && signupInvite;
  const showIntroAfterResults = filtersFirst || (Boolean(signupInvite) && !showPageIntro);
  const resolvedPageTitle = pageTitle || `Escorts en ${initialCity}`;
  const resolvedPageDescription =
    pageDescription ||
    (showPageIntro
      ? `Explora perfiles aprobados en ${initialCity}${
          initialDepartment ? `, ${initialDepartment}` : ""
        }, revisa galerias publicas y contacta directamente por WhatsApp.`
      : `Perfiles aprobados en ${initialCity}${
          initialDepartment ? `, ${initialDepartment}` : ""
        }, con galerias publicas y contacto directo por WhatsApp.`);

  const departments = useMemo(() => {
    return Array.from(
      new Set(
        prestadores
          .map((provider) => provider.department?.trim())
          .filter((value): value is string => Boolean(value))
      )
    ).sort((a, b) => a.localeCompare(b, "es"));
  }, [prestadores]);

  const cities = useMemo(() => {
    return Array.from(
      new Set(
        prestadores
          .filter(
            (provider) =>
              !departmentFilter || provider.department === departmentFilter
          )
          .map((provider) => provider.city?.trim())
          .filter((value): value is string => Boolean(value))
      )
    ).sort((a, b) => a.localeCompare(b, "es"));
  }, [departmentFilter, prestadores]);

  const zones = useMemo(() => {
    if (filtersFirst || !cityFilter) return [];

    const selectedCity = normalizeLocationValue(cityFilter);

    return Array.from(
      new Set(
        prestadores
          .filter((provider) => {
            const matchesDepartment =
              !departmentFilter || provider.department === departmentFilter;
            const matchesCity =
              normalizeLocationValue(provider.city || "") === selectedCity;

            return matchesDepartment && matchesCity;
          })
          .map((provider) => provider.zone?.trim())
          .filter((value): value is string => Boolean(value))
      )
    ).sort((a, b) => a.localeCompare(b, "es"));
  }, [cityFilter, departmentFilter, filtersFirst, prestadores]);

  const filtered = useMemo(() => {
    let results = [...prestadores];

    if (departmentFilter) {
      results = results.filter(
        (provider) => provider.department === departmentFilter
      );
    }

    if (cityFilter) {
      const selectedCitySlug = citySlugValue(cityFilter);
      results = results.filter(
        (provider) => citySlugValue(provider.city || "") === selectedCitySlug
      );
    }

    if (zoneFilter) {
      results = results.filter((provider) => provider.zone?.trim() === zoneFilter);
    }

    return results;
  }, [departmentFilter, cityFilter, zoneFilter, prestadores]);

  const hasPurchased = useCallback((item: MediaItem) => {
    return !item.private || Boolean(item.url) || Boolean(item.purchased);
  }, []);

  const canViewMedia = useCallback(
    (item?: MediaItem) => {
      if (!item) return false;
      return (
        hasPurchased(item) &&
        Boolean(item.url) &&
        !item.unavailable
      );
    },
    [hasPurchased]
  );

  const getNextViewableIndex = useCallback(
    (startIndex: number, direction: 1 | -1) => {
      if (mediaList.length === 0) return startIndex;

      for (let step = 1; step <= mediaList.length; step += 1) {
        const nextIndex =
          (startIndex + direction * step + mediaList.length) %
          mediaList.length;

        if (canViewMedia(mediaList[nextIndex])) {
          return nextIndex;
        }
      }

      return startIndex;
    },
    [canViewMedia, mediaList]
  );

  const moveExpandedMedia = useCallback(
    (direction: 1 | -1) => {
      if (mediaList.length === 0) return;

      setCurrentIndex((index) => {
        const nextIndex = getNextViewableIndex(index, direction);
        setExpandedMedia(mediaList[nextIndex]);
        return nextIndex;
      });
    },
    [getNextViewableIndex, mediaList]
  );

  const resetModalState = useCallback(() => {
    setModalData(null);
    setExpandedMedia(null);
    setShowDepositModal(false);
    setSelectedAmount(null);
    setDepositMessage("");
    setPendingPurchase(null);
    setPurchaseError("");
    setReportMessage("");
    setShowReportModal(false);
    setReportReason("");
    setReportBalance(null);
  }, []);

  const pushProfileModalHistory = useCallback((providerId: string) => {
    if (typeof window === "undefined" || profileModalHistoryRef.current) {
      return;
    }

    const currentState =
      window.history.state && typeof window.history.state === "object"
        ? window.history.state
        : {};

    window.history.pushState(
      {
        ...currentState,
        belaclubModal: "provider-profile",
        providerId,
      },
      "",
      window.location.href
    );
    profileModalHistoryRef.current = true;
  }, []);

  const closeModal = useCallback(() => {
    const shouldStepBack =
      typeof window !== "undefined" && profileModalHistoryRef.current;

    profileModalHistoryRef.current = false;
    resetModalState();

    if (shouldStepBack) {
      window.history.back();
    }
  }, [resetModalState]);

  const closeModalForNavigation = useCallback(() => {
    profileModalHistoryRef.current = false;
    resetModalState();
  }, [resetModalState]);

  useEffect(() => {
    const closeProfileModalOnBack = () => {
      if (!profileModalHistoryRef.current) return;

      profileModalHistoryRef.current = false;
      resetModalState();
    };

    window.addEventListener("popstate", closeProfileModalOnBack);

    return () => {
      window.removeEventListener("popstate", closeProfileModalOnBack);
    };
  }, [resetModalState]);

  useEffect(() => {
    const isAnyModalOpen =
      !!modalData ||
      !!expandedMedia ||
      !!showDepositModal ||
      !!showAuthRequiredModal ||
      !!showReportModal ||
      !!pendingPurchase ||
      !!dailyVideoProvider;

    document.body.style.overflow = isAnyModalOpen ? "hidden" : "auto";

    return () => {
      document.body.style.overflow = "auto";
    };
  }, [
    modalData,
    expandedMedia,
    showDepositModal,
    showAuthRequiredModal,
    showReportModal,
    pendingPurchase,
    dailyVideoProvider,
  ]);

  useEffect(() => {
    if (initialCity) return;

    if (departmentFilter && !departments.includes(departmentFilter)) {
      setDepartmentFilter("");
      setCityFilter("");
      setZoneFilter("");
      return;
    }

    if (cityFilter && !cities.includes(cityFilter)) {
      setCityFilter("");
      setZoneFilter("");
      return;
    }

    if (zoneFilter && !zones.includes(zoneFilter)) {
      setZoneFilter("");
    }
  }, [
    cityFilter,
    cities,
    departmentFilter,
    departments,
    initialCity,
    zoneFilter,
    zones,
  ]);

  useEffect(() => {
    if (!expandedMedia || mediaList.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        moveExpandedMedia(1);
      }

      if (e.key === "ArrowLeft") {
        moveExpandedMedia(-1);
      }

      if (e.key === "Escape") {
        setExpandedMedia(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [expandedMedia, mediaList.length, moveExpandedMedia]);

  useEffect(() => {
    const shouldFetchProviders = !initialProviders?.length;

    if (!shouldFetchProviders) return;

    let cancelled = false;
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const fetchPrestadores = async (attempt = 0) => {
      setLoading(true);
      setPageError("");

      try {
        const res = await fetch("/api/providers", {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await readApiJson<{
          providers?: Prestador[];
          error?: string;
        }>(res, "No pudimos cargar los perfiles");

        if (cancelled) return;

        if (!res.ok) {
          if (res.status === 503 && attempt < 2) {
            retryTimer = setTimeout(() => {
              retryTimer = undefined;
              void fetchPrestadores(attempt + 1);
            }, 5000);
            return;
          }

          throw new Error(payload.error || "No pudimos cargar los perfiles");
        }

        if (!cancelled) {
          setPrestadores(payload.providers || []);
          setProfileError("");
        }
      } catch (error) {
        if (cancelled) return;

        const message =
          error instanceof Error
            ? error.message
            : "No pudimos cargar los perfiles";
        setPageError(message);
      } finally {
        if (!cancelled && !retryTimer) {
          setLoading(false);
        }
      }
    };

    void fetchPrestadores();

    return () => {
      cancelled = true;
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [initialCity, initialProviders, providersRetry]);

  const openModal = useCallback(async (id: string) => {
    setOpeningProfileId(id);
    setProfileError("");

    try {
      const headers: HeadersInit = {};

      if (user) {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      }

      const res = await fetch(`/api/providers/${id}`, { headers });
      const payload = await readApiJson<{
        provider?: Prestador;
        error?: string;
      }>(res, "No pudimos abrir el perfil");

      if (!res.ok || !payload.provider) {
        if (res.status === 404) {
          setPrestadores((current) =>
            current.filter((provider) => provider.id !== id)
          );
        }
        throw new Error(payload.error || "No pudimos abrir el perfil");
      }

      const data = payload.provider;
      const allMedia: MediaItem[] = [
        { type: "photo", url: data.photoUrl || "/default-avatar.png" },
        ...(Array.isArray(data.media) ? data.media : []),
      ];

      pushProfileModalHistory(data.id);
      setModalData(data);
      setMediaList(allMedia);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "No pudimos abrir el perfil";
      setProfileError(message);
    } finally {
      setOpeningProfileId(null);
    }
  }, [pushProfileModalHistory, user]);

  const reportPlaybackFailure = useCallback(
    (body: { providerId: string; kind: "dailyVideo" | "media"; mediaId?: string }) => {
      void fetch("/api/media-playback-failure", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }).catch(() => {});
    },
    []
  );

  const hidePublicDailyVideo = useCallback(
    (providerId: string) => {
      setDailyVideoProvider(null);
      setPrestadores((current) =>
        current.map((provider) =>
          provider.id === providerId ? { ...provider, dailyVideo: null } : provider
        )
      );
      setModalData((current) =>
        current?.id === providerId ? { ...current, dailyVideo: null } : current
      );
      reportPlaybackFailure({ providerId, kind: "dailyVideo" });
    },
    [reportPlaybackFailure]
  );

  const hidePublicMedia = useCallback(
    (item: MediaItem) => {
      const providerId = modalData?.id;

      if (!providerId) return;

      const matchesItem = (candidate: MediaItem) =>
        item.id
          ? candidate.id === item.id
          : Boolean(item.url && candidate.url === item.url);

      if (item.private) {
        setExpandedMedia(null);
        setProfileError(
          "No pudimos reproducir este video en este momento. Tu desbloqueo sigue activo."
        );

        if (item.id) {
          reportPlaybackFailure({ providerId, kind: "media", mediaId: item.id });
        }

        return;
      }

      setExpandedMedia(null);
      setCurrentIndex(0);
      setMediaList((current) =>
        current.filter((candidate, index) => index === 0 || !matchesItem(candidate))
      );
      setModalData((current) =>
        current?.id === providerId
          ? {
              ...current,
              media: (current.media || []).filter((candidate) => !matchesItem(candidate)),
            }
          : current
      );
      setPrestadores((current) =>
        current.map((provider) =>
          provider.id === providerId
            ? {
                ...provider,
                media: (provider.media || []).filter(
                  (candidate) => !matchesItem(candidate)
                ),
                hasProfileVideo: (modalData?.media || provider.media || []).some(
                  (candidate) => candidate.type === "video" && !matchesItem(candidate)
                ),
              }
            : provider
        )
      );

      if (item.id) {
        reportPlaybackFailure({ providerId, kind: "media", mediaId: item.id });
      }
    },
    [modalData?.id, modalData?.media, reportPlaybackFailure]
  );

  useEffect(() => {
    if (typeof window === "undefined" || loading || authLoading) return;

    const params = new URLSearchParams(window.location.search);
    const providerId = params.get("providerId")?.trim() || "";
    const shouldHighlightPrivate =
      params.get("highlightPrivate") === "1" ||
      params.get("unlockPrivate") === "1";

    setHighlightPrivateBadges(shouldHighlightPrivate);

    if (!providerId || autoOpenProfileRequestRef.current === providerId) {
      return;
    }

    autoOpenProfileRequestRef.current = providerId;
    params.delete("providerId");

    const cleanSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${
      cleanSearch ? `?${cleanSearch}` : ""
    }${window.location.hash}`;

    window.history.replaceState(window.history.state, "", cleanUrl);

    void openModal(providerId).catch((error) => {
      console.error("Error auto opening provider:", error);
    });
  }, [authLoading, loading, openModal]);

  const openExpandedMedia = (index: number) => {
    if (!canViewMedia(mediaList[index])) return;

    setCurrentIndex(index);
    setExpandedMedia(mediaList[index]);
  };

  const resetFilters = () => {
    setDepartmentFilter("");
    setCityFilter("");
    setZoneFilter("");
  };

  const requestAuth = () => {
    setPendingPurchase(null);
    setShowDepositModal(false);
    setShowAuthRequiredModal(true);
  };

  const handleMediaClick = (item: MediaItem, index: number) => {
    if (item.unavailable) {
      setProfileError(
        item.unavailableReason ||
          "Este video no esta disponible por formato incompatible."
      );
      return;
    }

    const isPrivate = item.private && !hasPurchased(item);

    if (!isPrivate) {
      openExpandedMedia(index);
      return;
    }

    if (!user) {
      requestAuth();
      return;
    }

    setPurchaseError("");
    setPendingPurchase({ item, index });
  };

  const handlePurchase = async () => {
    if (!user || !modalData || !pendingPurchase) return;

    setPurchaseLoading(true);
    setPurchaseError("");

    try {
      const res = await fetch("/api/pay-content", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await user.getIdToken()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sellerId: modalData.id,
          mediaId: pendingPurchase.item.id,
        }),
      });
      const data = (await res.json()) as ApiResponse & {
        mediaUrl?: string;
        mediaId?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "No pudimos desbloquear el contenido");
      }

      const targetIndex = pendingPurchase.index;
      const unlockedUrl = data.mediaUrl || "";

      setMediaList((current) =>
        current.map((item, index) =>
          index === targetIndex
            ? { ...item, url: unlockedUrl, purchased: true }
            : item
        )
      );
      setPendingPurchase(null);
      setCurrentIndex(targetIndex);
      setExpandedMedia({
        ...pendingPurchase.item,
        url: unlockedUrl,
        purchased: true,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "No pudimos desbloquear el contenido";
      setPurchaseError(message);
    } finally {
      setPurchaseLoading(false);
    }
  };

  const handleDeposit = async () => {
    if (!user) {
      requestAuth();
      return;
    }

    if (!modalData || !selectedAmount) return;

    setDepositLoading(true);
    setDepositMessage("");

    try {
      const res = await fetch("/api/deposit-service", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await user.getIdToken()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sellerId: modalData.id,
          amount: selectedAmount,
        }),
      });
      const data = (await res.json()) as ApiResponse & { code?: string };

      if (!res.ok) {
        throw new Error(data.error || "Error al procesar el abono");
      }

      setDepositMessage(
        data.code
          ? `Abono realizado con éxito. Código: ${data.code}`
          : "Abono realizado con éxito"
      );
      setSelectedAmount(null);
      window.setTimeout(() => setShowDepositModal(false), 1200);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Error al conectar con el servidor";
      setDepositMessage(message);
    } finally {
      setDepositLoading(false);
    }
  };

  const openReportModal = async () => {
    if (!user || !modalData) {
      requestAuth();
      return;
    }

    setShowReportModal(true);
    setReportReason("");
    setReportMessage("");
    setReportBalance(null);
    setReportEligibilityLoading(true);

    try {
      const [{ doc, getDoc }, { db }] = await Promise.all([
        import("firebase/firestore"),
        import("@/lib/firebase"),
      ]);
      const userSnap = await getDoc(doc(db, "users", user.uid));

      if (!userSnap.exists()) {
        setReportMessage(
          "Debes tener una cuenta registrada en BelaClub para reportar perfiles."
        );
        return;
      }

      const balance = Number(userSnap.data().balance || 0);
      setReportBalance(balance);

      if (balance < 500000) {
        setReportMessage(
          "Para reportar un perfil debes tener al menos $500.000 de saldo en BelaClub."
        );
      }
    } catch {
      setReportMessage(
        "No pudimos verificar tu saldo. Intentalo de nuevo en un momento."
      );
    } finally {
      setReportEligibilityLoading(false);
    }
  };

  const handleReport = async () => {
    if (!user || !modalData) {
      requestAuth();
      return;
    }

    const reason = reportReason.trim();

    if (Number(reportBalance || 0) < 500000) {
      setReportMessage(
        "Para reportar un perfil debes tener al menos $500.000 de saldo en BelaClub."
      );
      return;
    }

    if (reason.length < 8) {
      setReportMessage("Cuentanos un poco mas sobre lo que debemos revisar.");
      return;
    }

    setReporting(true);
    setReportMessage("");

    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await user.getIdToken()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          providerId: modalData.id,
          reason,
        }),
      });
      const data = (await res.json()) as ApiResponse;

      if (!res.ok) {
        throw new Error(data.error || "No pudimos enviar el reporte");
      }

      setReportMessage("Reporte enviado para revision.");
      window.setTimeout(() => {
        setShowReportModal(false);
        setReportReason("");
        setReportMessage("");
      }, 1200);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "No pudimos enviar el reporte";
      setReportMessage(message);
    } finally {
      setReporting(false);
    }
  };

  const pageIntro = hasPageIntroContent && (
    <>
      <div className="max-w-4xl">
        {!filtersFirst && pageEyebrow && (
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-blue-300">
            {pageEyebrow}
          </p>
        )}
        <h1 id="directory-title" className="scroll-mt-20 text-2xl font-semibold text-white sm:text-3xl">
          {resolvedPageTitle}
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-neutral-400">
          {resolvedPageDescription}
        </p>
      </div>
      {seoCityLinks.length > 0 && (
        <nav aria-label="Ciudades populares" className="mt-4 flex flex-wrap gap-2">
          {phoneDirectory && (
            <a
              href="#telefonos"
              className="rounded-full border border-blue-400/40 bg-blue-400/10 px-3 py-1.5 text-xs font-semibold text-blue-200 transition hover:bg-blue-400/20 sm:text-sm"
            >
              Consultar un celular
            </a>
          )}
          {seoCityLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-neutral-200 transition hover:border-blue-300/35 hover:bg-blue-400/10 hover:text-blue-100"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );

  return (
    <div
      className="min-h-screen bg-[#050505] pb-16 pt-14 text-white sm:pt-16"
      suppressHydrationWarning
      onDragStart={(event) => event.preventDefault()}
    >
      <ScreenProtection active />
      <Header showSearchLinks={!filtersFirst} />

      <main>
        {!showIntroAfterResults && pageIntro && (
          <section className="mx-auto w-full max-w-7xl px-3 pb-3 pt-4 sm:px-6 sm:pb-4 sm:pt-5 lg:px-8">
            {pageIntro}
          </section>
        )}

        {visibleSignupInvite && (
          <div className="mx-auto w-full max-w-7xl px-3 pt-4 sm:px-6 sm:pt-5 lg:px-8">
            {visibleSignupInvite}
          </div>
        )}

        <FiltersBar
          departmentFilter={departmentFilter}
          cityFilter={cityFilter}
          zoneFilter={zoneFilter}
          departments={departments}
          cities={cities}
          zones={zones}
          resultCount={filtersFirst ? undefined : filtered.length}
          onDepartmentChange={(value) => {
            setDepartmentFilter(value);
            if (
              value &&
              cityFilter &&
              !prestadores.some(
                (provider) => provider.department === value && provider.city?.trim() === cityFilter
              )
            ) {
              setCityFilter("");
            }
            setZoneFilter("");
          }}
          onCityChange={(value) => {
            setCityFilter(value);
            setZoneFilter("");
          }}
          onZoneChange={setZoneFilter}
          onReset={resetFilters}
        />

        <section className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-5 lg:px-8">
          {supportContent && (
            <Link
              href={phoneDirectoryPath}
              prefetch={false}
              className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-blue-200 hover:underline"
            >
              Consultar un celular en BelaClub · Rionegro <span aria-hidden="true">→</span>
            </Link>
          )}
          {showZoneShortcuts && !loading && !pageError && zones.length > 0 && (
            <div role="group" aria-label="Filtrar por zona" className="mb-4 flex flex-wrap gap-2">
              {zones.slice(0, 6).map((zone) => (
                <button
                  key={zone}
                  type="button"
                  aria-pressed={zone === zoneFilter}
                  onClick={() => setZoneFilter(zone === zoneFilter ? "" : zone)}
                  className="min-h-9 rounded-full border border-white/10 bg-white/[0.04] px-3 text-sm text-neutral-200 hover:border-blue-300/50 aria-pressed:border-blue-300/60 aria-pressed:bg-blue-400/15 aria-pressed:text-blue-100"
                >
                  {zone}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <div className="rounded-md border border-white/[0.08] bg-[#101012] p-8 text-center text-sm text-neutral-400">
              Cargando perfiles...
            </div>
          )}

          {!loading && pageError && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
              <p>{pageError}</p>
              <button
                type="button"
                onClick={() => setProvidersRetry((attempt) => attempt + 1)}
                className="mt-3 rounded-md border border-rose-300/30 px-3 py-2 font-semibold transition hover:bg-rose-400/10"
              >
                Reintentar
              </button>
            </div>
          )}

          {!loading && !pageError && profileError && (
            <div className="mb-3 rounded-md border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
              {profileError}
            </div>
          )}

          {!loading && !pageError && filtered.length === 0 && (
            <div className="rounded-md border border-dashed border-white/[0.08] bg-[#101012] p-10 text-center">
              <h2 className="text-xl font-semibold">No hay resultados</h2>
              <p className="mt-2 text-sm text-neutral-400">
                Prueba limpiando los filtros o seleccionando otra ciudad.
              </p>
            </div>
          )}

          {!loading && !pageError && filtered.length > 0 && (
            <>
              {highlightPrivateBadges && (
                <div className="mb-3 rounded-md border border-emerald-300/20 bg-emerald-400/[0.08] px-4 py-3 text-sm text-emerald-100">
                  Busca las etiquetas iluminadas de contenido privado y abre un
                  perfil para desbloquear tu primer contenido.
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4 xl:grid-cols-5">
                {filtered.map((provider, index) => (
                  <ProviderCard
                    key={provider.id}
                    provider={provider}
                    isOpening={openingProfileId === provider.id}
                    imagePriority={index < 2}
                    highlightPrivateCount={highlightPrivateBadges}
                    profileHref={provider.profilePath}
                    onOpen={(id) => void openModal(id)}
                    onOpenDailyVideo={setDailyVideoProvider}
                  />
                ))}
              </div>
            </>
          )}

          {phoneDirectory}
          {showIntroAfterResults && pageIntro && (
            <section aria-labelledby="directory-title" className="mt-8 border-t border-white/[0.08] pt-6 sm:mt-10 sm:pt-8">
              {pageIntro}
            </section>
          )}

          {seoContent && !loading && !pageError && (
            <section className="mt-6 border-t border-white/[0.08] pt-5">
              <div className="max-w-4xl">
                <h2 className="text-base font-semibold text-white">
                  {seoContent.heading}
                </h2>
                <div className="mt-2 space-y-2 text-sm leading-6 text-neutral-400">
                  {seoContent.paragraphs.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </div>

              {seoContent.zones && seoContent.zones.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">
                    Zonas populares
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {seoContent.zones.map((zone) => (
                      <span
                        key={zone}
                        className="rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-neutral-200"
                      >
                        {zone}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {seoContent.searchTerms &&
                seoContent.searchTerms.length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">
                      Busquedas frecuentes
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {seoContent.searchTerms.map((term) => (
                        <span
                          key={term}
                          className="rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-neutral-200"
                        >
                          {term}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

              {seoContent.faqs && seoContent.faqs.length > 0 && (
                <div className="mt-5 grid gap-3 md:grid-cols-3">
                  {seoContent.faqs.map((faq) => (
                    <article
                      key={faq.question}
                      className="rounded-md border border-white/[0.08] bg-white/[0.03] p-4"
                    >
                      <h3 className="text-sm font-semibold text-neutral-100">
                        {faq.question}
                      </h3>
                      <p className="mt-2 text-sm leading-6 text-neutral-400">
                        {faq.answer}
                      </p>
                    </article>
                  ))}
                </div>
              )}

              {seoContent.relatedLinks &&
                seoContent.relatedLinks.length > 0 && (
                  <nav
                    aria-label="Mas busquedas"
                    className="mt-4 flex flex-wrap gap-2"
                  >
                    {seoContent.relatedLinks.map((link) => (
                      <Link
                        key={link.href}
                        href={link.href}
                        className="rounded-full border border-blue-300/20 bg-blue-400/10 px-3 py-1.5 text-xs font-semibold text-blue-100 transition hover:border-blue-200/35 hover:bg-blue-400/15"
                      >
                        {link.label}
                      </Link>
                    ))}
                  </nav>
                )}
            </section>
          )}
        </section>
      </main>

      <footer className="border-t border-white/[0.08] px-4 py-8 text-sm text-neutral-400 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <p>BelaClub · Plataforma para mayores de edad.</p>
          <div className="flex flex-col gap-3 lg:items-end">
            <nav
              aria-label="Busquedas populares"
              className="flex flex-wrap gap-x-4 gap-y-2"
            >
              {footerSeoLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="transition hover:text-white"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <nav className="flex flex-wrap gap-x-4 gap-y-2">
              <Link href="/terminos" className="transition hover:text-white">
                Terminos
              </Link>
              <Link href="/privacidad" className="transition hover:text-white">
                Privacidad
              </Link>
              <Link href="/seguridad" className="transition hover:text-white">
                Seguridad
              </Link>
              <Link href="/reembolsos" className="transition hover:text-white">
                Reembolsos
              </Link>
              {!supportContent && (
                <Link id="soporte" href="/soporte" prefetch={false} className="transition hover:text-white">
                  Soporte
                </Link>
              )}
            </nav>
            {supportContent}
          </div>
        </div>
      </footer>

      {modalData && (
        <ProviderProfileModal
          provider={modalData}
          mediaList={mediaList}
          userLoggedIn={Boolean(user)}
          hasPurchased={hasPurchased}
          onClose={closeModal}
          onRequestAuth={requestAuth}
          onOpenDeposit={() => {
            setSelectedAmount(null);
            setDepositMessage("");
            setShowDepositModal(true);
          }}
          onReport={() => void openReportModal()}
          onOpenMedia={openExpandedMedia}
          onMediaClick={handleMediaClick}
          onMediaPlaybackError={hidePublicMedia}
        />
      )}

      {dailyVideoProvider?.dailyVideo?.url && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setDailyVideoProvider(null)}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden rounded-xl border border-white/10 bg-black text-white shadow-2xl shadow-black/60"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDailyVideoProvider(null)}
              className="absolute right-3 top-3 z-30 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/60 text-neutral-200 shadow-lg shadow-black/40 backdrop-blur transition hover:bg-white/10 hover:text-white"
              aria-label="Cerrar video"
            >
              X
            </button>
            <PlayableVideo
              src={dailyVideoProvider.dailyVideo.url}
              controls
              autoPlay
              playsInline
              controlsList="nodownload noplaybackrate"
              disablePictureInPicture
              showErrorOverlay={false}
              onContextMenu={(event) => event.preventDefault()}
              onError={() => hidePublicDailyVideo(dailyVideoProvider.id)}
              className="min-h-[220px] w-full bg-black"
              videoClassName="max-h-[82vh] w-full bg-black object-contain"
            />
          </div>
        </div>
      )}

      {pendingPurchase && (
        <PurchaseModal
          pendingPurchase={pendingPurchase}
          purchaseError={purchaseError}
          purchaseLoading={purchaseLoading}
          onClose={() => setPendingPurchase(null)}
          onPurchase={() => void handlePurchase()}
        />
      )}

      {showDepositModal && modalData && (
        <DepositModal
          selectedAmount={selectedAmount}
          depositMessage={depositMessage}
          depositLoading={depositLoading}
          onSelectAmount={setSelectedAmount}
          onDeposit={() => void handleDeposit()}
          onClose={() => setShowDepositModal(false)}
        />
      )}

      {showAuthRequiredModal && (
        <AuthRequiredModal
          onClose={() => setShowAuthRequiredModal(false)}
          onLogin={() => {
            setShowAuthRequiredModal(false);
            closeModalForNavigation();
            router.push("/login");
          }}
          onRegister={() => {
            setShowAuthRequiredModal(false);
            closeModalForNavigation();
            router.push("/register");
          }}
        />
      )}

      {showReportModal && modalData && (
        <ReportModal
          providerName={modalData.name || "este perfil"}
          reason={reportReason}
          balance={reportBalance}
          eligibilityLoading={reportEligibilityLoading}
          message={reportMessage}
          reporting={reporting}
          canSubmit={
            Number(reportBalance || 0) >= 500000 &&
            reportReason.trim().length >= 8 &&
            !reportEligibilityLoading
          }
          onReasonChange={setReportReason}
          onSubmit={() => void handleReport()}
          onClose={() => {
            setShowReportModal(false);
            setReportReason("");
            setReportMessage("");
            setReportBalance(null);
          }}
        />
      )}

      {expandedMedia && (
        <ExpandedMediaModal
          item={mediaList[currentIndex]}
          canGoNext={mediaList.length > 1}
          canGoPrevious={mediaList.length > 1}
          onNext={() => moveExpandedMedia(1)}
          onPrevious={() => moveExpandedMedia(-1)}
          onPlaybackError={hidePublicMedia}
          onClose={() => setExpandedMedia(null)}
        />
      )}
    </div>
  );
}
