"use client";

import { db } from '@/lib/firebase';
import { collection, doc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { fetchWithCache } from './serviceOrderCache';
import {
  IDIOMA_NONE,
  canonicalIdioma,
  getBuiltinIdiomaOptions,
  idiomaColor,
  normalizeIdioma,
} from './idioma';

export interface IdiomaOption {
  value: string;
  label: string;
  color: string;
  isCustom?: boolean;
}

interface StoredIdioma {
  name: string;
  normalized: string;
}

const IDIOMAS_CACHE_KEY = 'serviceOrderIdiomas';
const DECISIONS_CACHE_KEY = 'serviceOrderIdiomaDecisions';
const LOCAL_CUSTOM_KEY = 'tourfile_custom_idiomas';
const LOCAL_IGNORED_KEY = 'tourfile_ignored_idiomas';
const SESSION_CACHE_PREFIX = 'tourfile_cache_';

function readLocalArray(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocalArray(key: string, value: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage puede estar lleno o bloqueado; el valor sigue en memoria.
  }
}

function invalidateIdiomaCache(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(`${SESSION_CACHE_PREFIX}${IDIOMAS_CACHE_KEY}`);
  sessionStorage.removeItem(`${SESSION_CACHE_PREFIX}${DECISIONS_CACHE_KEY}`);
}

async function fetchCustomIdiomas(): Promise<StoredIdioma[]> {
  if (!db) return [];
  try {
    const snapshot = await getDocs(collection(db, 'serviceOrderIdiomas'));
    return snapshot.docs
      .map((docSnap) => {
        const data = docSnap.data() as { name?: string; normalized?: string };
        const name = (data.name || docSnap.id || '').trim();
        return {
          name,
          normalized: data.normalized || normalizeIdioma(name),
        };
      })
      .filter((item) => item.name.length > 0);
  } catch {
    // Reglas sin desplegar o sin conexión: se usan los idiomas locales.
    return [];
  }
}

async function fetchIgnoredIdiomas(): Promise<string[]> {
  if (!db) return [];
  try {
    const snapshot = await getDocs(collection(db, 'serviceOrderIdiomaDecisions'));
    return snapshot.docs.map((docSnap) => docSnap.id).filter(Boolean);
  } catch {
    return [];
  }
}

async function loadCustomIdiomas(forceRefresh = false): Promise<StoredIdioma[]> {
  try {
    return await fetchWithCache<StoredIdioma>(IDIOMAS_CACHE_KEY, fetchCustomIdiomas, forceRefresh);
  } catch {
    return [];
  }
}

async function loadIgnoredIdiomas(forceRefresh = false): Promise<string[]> {
  try {
    return await fetchWithCache<string>(DECISIONS_CACHE_KEY, fetchIgnoredIdiomas, forceRefresh);
  } catch {
    return [];
  }
}

/**
 * Catálogo completo: 7 idiomas base + personalizados de Firestore + los que se
 * hayan agregado localmente (fallback si las reglas todavía no están desplegadas).
 */
export async function getIdiomaOptions(forceRefresh = false): Promise<IdiomaOption[]> {
  const [custom, localCustom] = await Promise.all([
    loadCustomIdiomas(forceRefresh),
    Promise.resolve(readLocalArray(LOCAL_CUSTOM_KEY)),
  ]);

  const options: IdiomaOption[] = [...getBuiltinIdiomaOptions()];
  const seen = new Set(options.map((option) => normalizeIdioma(option.value)));

  for (const item of [...custom.map((c) => c.name), ...localCustom]) {
    const name = item.trim();
    if (!name) continue;

    const key = normalizeIdioma(name);
    if (seen.has(key)) continue;
    seen.add(key);

    // Si coincide con un idioma base (aunque venga con otro acento), no duplicar.
    const canonical = canonicalIdioma(name);
    if (canonical) continue;

    options.push({
      value: name,
      label: name,
      color: idiomaColor(name),
      isCustom: true,
    });
  }

  return options;
}

/**
 * Resuelve un idioma detectado en el Excel:
 * - `value`: valor listo para guardar (canónico o personalizado, '' si no hay).
 * - `unknown`: true si no está en el catálogo.
 * - `ignored`: true si el usuario ya decidió no agregarlo.
 */
export async function resolveDetectedIdioma(raw: string): Promise<{
  value: string;
  unknown: boolean;
  ignored: boolean;
}> {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { value: '', unknown: false, ignored: false };

  const canonical = canonicalIdioma(trimmed);
  if (canonical) return { value: canonical, unknown: false, ignored: false };

  const key = normalizeIdioma(trimmed);
  const [options, ignoredRemote] = await Promise.all([getIdiomaOptions(), loadIgnoredIdiomas()]);
  const custom = options.find((option) => normalizeIdioma(option.value) === key);
  if (custom) return { value: custom.value, unknown: false, ignored: false };

  const ignoredLocal = readLocalArray(LOCAL_IGNORED_KEY).map(normalizeIdioma);
  return {
    value: trimmed,
    unknown: true,
    ignored: ignoredRemote.includes(key) || ignoredLocal.includes(key),
  };
}

/** Agrega un idioma personalizado y devuelve el valor a guardar en la orden. */
export async function addServiceOrderIdioma(raw: string): Promise<string> {
  const trimmed = (raw || '').trim();
  if (!trimmed) return IDIOMA_NONE;

  const canonical = canonicalIdioma(trimmed);
  if (canonical) return canonical;

  const normalized = normalizeIdioma(trimmed);
  if (!normalized) return IDIOMA_NONE;

  if (db) {
    try {
      await setDoc(
        doc(db, 'serviceOrderIdiomas', normalized),
        { name: trimmed, normalized, createdAt: serverTimestamp() },
        { merge: true }
      );
    } catch {
      // Sin permisos o sin red: se guarda localmente abajo.
    }
  }

  const local = readLocalArray(LOCAL_CUSTOM_KEY);
  if (!local.some((name) => normalizeIdioma(name) === normalized)) {
    writeLocalArray(LOCAL_CUSTOM_KEY, [...local, trimmed]);
  }

  invalidateIdiomaCache();
  return trimmed;
}

/** Recuerda que el usuario no quiere agregar ese idioma. */
export async function ignoreServiceOrderIdioma(raw: string): Promise<void> {
  const normalized = normalizeIdioma(raw);
  if (!normalized) return;

  if (db) {
    try {
      await setDoc(
        doc(db, 'serviceOrderIdiomaDecisions', normalized),
        { normalized, status: 'ignored', createdAt: serverTimestamp() },
        { merge: true }
      );
    } catch {
      // Fallback local abajo.
    }
  }

  const local = readLocalArray(LOCAL_IGNORED_KEY);
  if (!local.includes(normalized)) {
    writeLocalArray(LOCAL_IGNORED_KEY, [...local, normalized]);
  }

  invalidateIdiomaCache();
}
