import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Career,
  CareerAnalysis,
  FranceTravailCareerResponse,
} from '../models/career.models';

@Injectable({ providedIn: 'root' })
export class CareerApiService {
  private readonly http = inject(HttpClient);

  searchCareers(query: string): Observable<Career[]> {
    const url = environment.franceTravailSearchWebhookUrl;
    if (!url) {
      return throwError(
        () =>
          new Error(
            'Le webhook de recherche France Travail n’est pas configuré. Consultez le README pour le connecter.',
          ),
      );
    }

    return this.http
      .post<FranceTravailCareerResponse[]>(url, { title: query })
      .pipe(
        map((response) => {
          if (
            !Array.isArray(response) ||
            !response.every(
              (item) =>
                item &&
                typeof item.code === 'string' &&
                typeof item.metier?.code === 'string' &&
                typeof item.metier.libelle === 'string',
            )
          ) {
            throw new Error(
              'La réponse du webhook métiers est invalide : un tableau contenant code et metier.libelle est attendu.',
            );
          }

          return response.map((item) => ({
            codeRome: item.code,
            intitule: item.metier.libelle,
          }));
        }),
      );
  }

  analyzeResume(file: File, career: Career): Observable<CareerAnalysis> {
    const url = environment.resumeAnalysisWebhookUrl;
    if (!url) {
      return throwError(
        () =>
          new Error(
            'Le webhook d’analyse du CV n’est pas configuré. Consultez le README pour le connecter.',
          ),
      );
    }

    const payload = new FormData();
    payload.append('pdf', file, file.name);
    payload.append('code', career.codeRome);

    return this.http
      .post<unknown>(url, payload)
      .pipe(map((response) => this.parseAnalysisResponse(response)));
  }

  private parseAnalysisResponse(response: unknown): CareerAnalysis {
    if (
      !Array.isArray(response) ||
      typeof response[0]?.result !== 'string'
    ) {
      throw new Error(
        'La réponse du webhook d’analyse est invalide : le champ « result » est attendu dans un tableau.',
      );
    }

    let result: unknown;
    try {
      result = JSON.parse(response[0].result);
    } catch {
      throw new Error(
        'Le champ « result » du webhook d’analyse ne contient pas un JSON valide.',
      );
    }

    if (
      !isRecord(result) ||
      (!('competences_communes' in result) &&
        !('competenceCommune' in result)) ||
      !hasStringArrayIfPresent(result, [
        'competenceFournis',
        'competencesFournies',
        'competences_fournies',
      ])
    ) {
      throw new Error(
        'Le JSON d’analyse doit contenir les compétences communes et utiliser une liste de textes pour les compétences fournies.',
      );
    }

    const rawCommonCompetencies =
      result['competences_communes'] ?? result['competenceCommune'];
    const commonCompetencies = normalizeCompetencyCategories(rawCommonCompetencies);
    if (!commonCompetencies) {
      throw new Error(
        `Le format des compétences communes renvoyé par le webhook d’analyse est invalide. Structure reçue : ${describeCompetenciesShape(rawCommonCompetencies)}.`,
      );
    }

    const missingCompetencies =
      result['competences_manquantes'] ?? result['competenceManquante'];
    if (
      missingCompetencies !== undefined &&
      missingCompetencies !== null &&
      !isStringArray(missingCompetencies)
    ) {
      throw new Error(
        'Le format de « competences_manquantes » renvoyé par le webhook d’analyse est invalide.',
      );
    }

    return {
      competences_fournies:
        getFirstStringArray(result, [
          'competenceFournis',
          'competencesFournies',
          'competences_fournies',
        ]) ?? [],
      competences_communes: commonCompetencies,
      competences_manquantes: isStringArray(missingCompetencies)
        ? missingCompetencies
        : [],
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function getFirstStringArray(
  record: Record<string, unknown>,
  keys: string[],
): string[] | undefined {
  for (const key of keys) {
    if (isStringArray(record[key])) return record[key];
  }
  return undefined;
}

function hasStringArrayIfPresent(
  record: Record<string, unknown>,
  keys: string[],
): boolean {
  return keys.every(
    (key) => record[key] === undefined || record[key] === null || isStringArray(record[key]),
  );
}

function normalizeCompetencyCategories(
  value: unknown,
): CareerAnalysis['competences_communes'] | null {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }

  if (isRecord(value)) value = [value];
  if (!Array.isArray(value)) return null;

  const groupedCategories = new Map<
    string,
    CareerAnalysis['competences_communes'][number]
  >();

  const addCategory = (
    name: string,
    competencies: string[],
    note?: string,
  ): void => {
    const categoryName = name.trim() || 'Compétences communes';
    const key = categoryName.toLocaleLowerCase('fr');
    const existing = groupedCategories.get(key);

    if (!existing) {
      groupedCategories.set(key, {
        categorie: categoryName,
        competences_identifiees: [...new Set(competencies)],
        ...(note ? { note } : {}),
      });
      return;
    }

    existing.competences_identifiees = [
      ...new Set([...existing.competences_identifiees, ...competencies]),
    ];
    if (
      note &&
      note !== existing.note &&
      !existing.note?.split(' · ').includes(note)
    ) {
      existing.note = existing.note ? `${existing.note} ${note}` : note;
    }
  };

  for (const item of value) {
    let category: unknown = item;
    if (typeof item === 'string') {
      const parsedCategory = parseRecord(item);
      if (parsedCategory) {
        category = parsedCategory;
      } else {
        const trimmedItem = item.trim();
        if (!trimmedItem) continue;

        const separator = trimmedItem.indexOf(':');
        const name =
          separator === -1
            ? trimmedItem
            : trimmedItem.slice(0, separator).trim();
        const competency =
          separator === -1
            ? ''
            : trimmedItem.slice(separator + 1).trim();
        addCategory(name || 'Compétences communes', competency ? [competency] : []);
        continue;
      }
    }

    if (!isRecord(category)) return null;

    const name =
      typeof category['categorie'] === 'string'
        ? category['categorie']
        : category['competence'];
    const rawCompetencies = Array.isArray(category['competences_associees'])
      ? category['competences_associees']
      : Array.isArray(category['competences_identifiees'])
        ? category['competences_identifiees']
        : Array.isArray(category['indices'])
          ? category['indices']
          : category['elements_du_profil'];
    const note =
      typeof category['correspondance'] === 'string'
        ? category['correspondance']
        : typeof category['note'] === 'string'
          ? category['note']
          : undefined;
    const competencies =
      typeof rawCompetencies === 'string'
        ? parseJsonValue(rawCompetencies)
        : rawCompetencies === undefined && note
          ? []
          : rawCompetencies;

    if (typeof name !== 'string' || !isStringArray(competencies)) return null;

    addCategory(name, competencies, note);
  }

  return [...groupedCategories.values()];
}

function parseRecord(value: string): Record<string, unknown> | null {
  const parsed = parseJsonValue(value);
  return isRecord(parsed) ? parsed : null;
}

function parseJsonValue(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function describeCompetenciesShape(value: unknown): string {
  if (typeof value === 'string') return 'une chaîne JSON';
  if (Array.isArray(value)) {
    const firstItem = value[0];
    return firstItem && isRecord(firstItem)
      ? `un tableau dont le premier élément contient les champs ${Object.keys(firstItem).join(', ') || '(aucun)'}`
      : `un tableau avec un premier élément de type ${typeof firstItem}`;
  }
  return `une valeur de type ${value === null ? 'null' : typeof value}`;
}
